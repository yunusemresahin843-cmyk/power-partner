"""Video Stüdyosu render makinesi (worker).

Sürekli çalışır:
  1. Drive'daki işletme klasörlerini tarar, yeni çekimleri gün gün panele bildirir.
  2. Panelin iş kuyruğundan iş alır:
       process_shoot -> indir, transkript, analiz, plan (Claude), kural denetimi, render, Drive'a yükle
       revise_reel   -> personelin revize notuyla o videoyu yeniden kurgula
  3. Her adımı panele raporlar (çekim durumu, hazır videolar, kalp atışı).

Ortam değişkenleri (.env.worker dosyasından da okunur):
  STUDIO_API_URL        Panel adresi, örn. https://power-partner.onrender.com
  STUDIO_WORKER_TOKEN   Paneldeki STUDIO_WORKER_TOKEN ile aynı
  DRIVE_ROOT_FOLDER_ID  "Sosyal Medya Tüm İşletmeler" klasör ID'si
  GOOGLE_CLIENT_SECRET  client_secret.json yolu (varsayılan: ./client_secret.json)
  ANTHROPIC_API_KEY     Kurgu planlayıcı için
  STUDIO_DATA_DIR       Çalışma klasörü (varsayılan: ~/studio_data)
"""
from __future__ import annotations

import json
import os
import shutil
import socket
import subprocess
import sys
import time
import traceback
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))


def load_env():
    f = ROOT / ".env.worker"
    if f.exists():
        for line in f.read_text().splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())


load_env()
API = os.environ.get("STUDIO_API_URL", "http://localhost:5000").rstrip("/") + "/api/studio"
TOKEN = os.environ.get("STUDIO_WORKER_TOKEN", "")
DATA = Path(os.environ.get("STUDIO_DATA_DIR", Path.home() / "studio_data"))
SETTLE_HOURS = float(os.environ.get("STUDIO_SETTLE_HOURS", "3"))  # son yüklemeden sonra bu kadar bekle
SYNC_EVERY = int(os.environ.get("STUDIO_SYNC_MINUTES", "15")) * 60
KEEP_DAYS = int(os.environ.get("STUDIO_KEEP_RAW_DAYS", "21"))


# ---------------- Panel API ----------------
def api(method: str, path: str, **kw):
    r = requests.request(method, API + path, headers={"Authorization": f"Bearer {TOKEN}"}, timeout=60, **kw)
    r.raise_for_status()
    return r.json()


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


# ---------------- Yardımcılar ----------------
def biz_dirs(slug: str, shoot_date: str) -> dict:
    base = DATA / slug / shoot_date
    d = {k: base / k for k in ("ham", "ses", "transkript", "analiz", "work", "cikti", "planlar")}
    for p in d.values():
        p.mkdir(parents=True, exist_ok=True)
    return {"source_dir": str(d["ham"]), "transcript_dir": str(d["transkript"]), "analysis_dir": str(d["analiz"]),
            "work_dir": str(d["work"]), "out_dir": str(d["cikti"]), "plan_dir": str(d["planlar"]),
            "audio_dir": str(d["ses"])}


def ensure_brand(slug: str, name: str):
    p = ROOT / "brands" / f"{slug}.json"
    if not p.exists():
        default = json.loads((ROOT / "brands" / "_default.json").read_text())
        default["name"] = name.strip()
        p.write_text(json.dumps(default, ensure_ascii=False, indent=1))


def clip_code(name: str) -> str:
    return Path(name).stem.replace(" ", "_")


# ---------------- 1) Drive taraması ----------------
def sync_drive(drive):
    root = os.environ.get("DRIVE_ROOT_FOLDER_ID")
    if root:
        folders = drive.subfolders(root)
        api("POST", "/worker/businesses/sync", json={"folders": folders})
    from datetime import datetime, timezone
    from drive import shoot_date_of
    now = datetime.now(timezone.utc)
    for biz in api("GET", "/worker/businesses")["data"]:
        if not biz.get("drive_folder_id"):
            continue
        groups: dict[str, list] = {}
        newest: dict[str, datetime] = {}
        for f in drive.videos(biz["drive_folder_id"]):
            day, rec = shoot_date_of(f)
            up = datetime.fromisoformat(f["createdTime"].replace("Z", "+00:00"))
            newest[day] = max(newest.get(day, up), up)
            meta = f.get("videoMediaMetadata") or {}
            groups.setdefault(day, []).append({
                "drive_file_id": f["id"], "name": f["name"], "recorded_at": rec,
                "duration": (int(meta["durationMillis"]) / 1000) if meta.get("durationMillis") else None,
                "size_bytes": int(f.get("size") or 0)})
        for day, clips in sorted(groups.items()):
            if (now - newest[day]).total_seconds() < SETTLE_HOURS * 3600:
                continue  # yükleme sürüyor olabilir, çekim tamamlanınca işlenecek
            r = api("POST", "/worker/shoots", json={"business_id": biz["id"], "shoot_date": day, "clips": clips})
            if r.get("new_clips"):
                log(f"{biz['name']} {day}: {r['new_clips']} yeni klip")


# ---------------- 2) Çekim işleme ----------------
def prepare_shoot(drive, shoot_id: int) -> tuple[dict, dict, list[str]]:
    info = api("GET", f"/worker/shoots/{shoot_id}")
    shoot, clips = info["shoot"], info["clips"]
    paths = biz_dirs(shoot["slug"], shoot["shoot_date"])
    ensure_brand(shoot["slug"], shoot["business_name"])
    codes = []
    for c in clips:
        code = clip_code(c["name"])
        dest = Path(paths["source_dir"]) / f"{code}.mp4"
        if not dest.exists():
            log("indiriliyor", c["name"])
            drive.download(c["drive_file_id"], dest)
        wav = Path(paths["audio_dir"]) / f"{code}.wav"
        if not wav.exists():
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(dest), "-vn", "-ac", "1", "-ar", "16000", str(wav)], check=True)
        codes.append(code)

    from transcribe import transcribe_dir
    transcribe_dir(Path(paths["audio_dir"]), Path(paths["transcript_dir"]))
    subprocess.run([sys.executable, str(ROOT / "analyze.py"), paths["source_dir"], paths["analysis_dir"]], check=True)
    return {**info, "paths": paths}, shoot, codes


def render_and_publish(drive, plan: dict, shoot: dict, existing_file: str | None = None):
    from render import render
    plan_path = Path(plan["paths"]["plan_dir"]) / f"{plan['id']}.json"
    plan_path.write_text(json.dumps(plan, ensure_ascii=False, indent=1))
    out = render(plan_path)
    out_folder = drive.ensure_folder(shoot["drive_folder_id"])
    desc = "\n\n".join(x for x in [plan.get("post_caption"), " ".join(plan.get("hashtags", []))] if x)
    up = drive.upload(out, out_folder, name=f"{shoot['shoot_date']} - {plan['title']}.mp4", description=desc,
                      existing_id=existing_file)
    api("POST", "/worker/reels", json={
        "plan_id": plan["id"], "business_id": shoot["business_id"], "shoot_id": shoot["id"], "title": plan["title"],
        "content_type": plan.get("content_type"), "hook_text": plan.get("hook_text"),
        "post_caption": plan.get("post_caption"), "hashtags": plan.get("hashtags"),
        "duration": plan.get("duration"), "strength": plan.get("strength", 5), "drive_file_id": up["id"],
        "video_url": f"https://drive.google.com/file/d/{up['id']}/preview", "plan": plan})
    log("yayına hazır:", plan["title"])


def process_shoot(drive, payload: dict):
    from planner import plan_shoot
    sid = payload["shoot_id"]
    api("PUT", f"/worker/shoots/{sid}", json={"status": "isleniyor", "status_note": "indirme ve analiz"})
    info, shoot, codes = prepare_shoot(drive, sid)
    shoot["drive_folder_id"] = info["shoot"]["drive_folder_id"]
    count = payload.get("extra") or int(shoot.get("reels_per_shoot") or 7)
    api("PUT", f"/worker/shoots/{sid}", json={"status": "isleniyor", "status_note": "kurgu planlanıyor"})
    plans = plan_shoot({"business": shoot["slug"], "shoot_date": shoot["shoot_date"], "clips": codes,
                        "paths": info["paths"], "previous_titles": info["previous_titles"]}, count)
    if not plans:
        api("PUT", f"/worker/shoots/{sid}", json={"status": "hata", "status_note": "kurallara uyan kurgu çıkmadı"})
        return
    for i, plan in enumerate(plans, 1):
        api("PUT", f"/worker/shoots/{sid}", json={"status": "isleniyor", "status_note": f"render {i}/{len(plans)}"})
        render_and_publish(drive, plan, shoot)
    api("PUT", f"/worker/shoots/{sid}", json={"status": "hazir", "status_note": f"{len(plans)} video"})


def revise_reel(drive, payload: dict):
    from planner import revise_plan
    reel = api("GET", f"/worker/reels/{payload['reel_id']}")
    plan = reel["plan"]
    info, shoot, _ = prepare_shoot(drive, reel["shoot_id"])
    shoot["drive_folder_id"] = info["shoot"]["drive_folder_id"]
    plan["paths"] = info["paths"]
    new_plan = revise_plan(plan, payload.get("note", ""))
    render_and_publish(drive, new_plan, shoot, existing_file=reel.get("drive_file_id"))


def cleanup():
    """Eski ham dosyaları sil (Drive'da zaten duruyorlar), disk dolmasın."""
    cutoff = time.time() - KEEP_DAYS * 86400
    for d in DATA.glob("*/*/ham"):
        if d.stat().st_mtime < cutoff:
            shutil.rmtree(d, ignore_errors=True)


def main():
    from drive import Drive
    drive = Drive(Path(os.environ.get("GOOGLE_CLIENT_SECRET", ROOT / "client_secret.json")), ROOT / "token.json")
    host = socket.gethostname()
    last_sync = 0.0
    log("worker başladı ->", API)
    while True:
        try:
            api("POST", "/worker/heartbeat", json={"host": host})
            if time.time() - last_sync > SYNC_EVERY:
                sync_drive(drive)
                cleanup()
                last_sync = time.time()
            job = api("POST", "/worker/jobs/claim")["job"]
            if not job:
                time.sleep(30)
                continue
            log("iş:", job["type"], job["payload"])
            try:
                {"process_shoot": process_shoot, "revise_reel": revise_reel}[job["type"]](drive, job["payload"])
                api("PUT", f"/worker/jobs/{job['id']}", json={"status": "bitti"})
            except Exception:
                err = traceback.format_exc()
                log(err)
                api("PUT", f"/worker/jobs/{job['id']}", json={"status": "hata", "log": err})
                if job["type"] == "process_shoot":
                    api("PUT", f"/worker/shoots/{job['payload']['shoot_id']}",
                        json={"status": "hata", "status_note": err.strip().splitlines()[-1][:200]})
        except requests.RequestException as e:
            log("panele ulaşılamadı:", e)
            time.sleep(60)


if __name__ == "__main__":
    main()
