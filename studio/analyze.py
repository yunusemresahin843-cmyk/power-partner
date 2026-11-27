"""Klip analizi: çekim tarihi + kadrajda kim var + görüntü kalitesi.

Her klip için <analiz_klasoru>/<klip>.json yazar:
{
  "clip": "0537", "file": "...", "recorded_at": "2026-11-23T19:10:15", "shoot_date": "2026-11-23",
  "duration": 985.5,
  "frames": [{"t": 0.0, "faces": 1, "face_area": 0.031, "sharp": 210.4, "bright": 0.52}, ...]
}

Kullanım: python analyze.py <video_klasoru> <analiz_klasoru>
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from datetime import datetime, timedelta
from pathlib import Path

import cv2
import numpy as np

AW, AH = 270, 480  # analiz çözünürlüğü (9:16)
_cascades = None


def _detectors():
    global _cascades
    if _cascades is None:
        base = Path(cv2.data.haarcascades)
        _cascades = (cv2.CascadeClassifier(str(base / "haarcascade_frontalface_default.xml")),
                     cv2.CascadeClassifier(str(base / "haarcascade_profileface.xml")))
    return _cascades


def probe(path: Path) -> dict:
    out = subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams",
                          str(path)], capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def recorded_at(path: Path, info: dict) -> datetime | None:
    """Kayıt zamanı: önce dosya adındaki DJI/telefon zaman damgası, sonra metadata."""
    m = re.search(r"(20\d{6})[_-]?(\d{6})", path.stem)
    if m:
        try:
            return datetime.strptime(m.group(1) + m.group(2), "%Y%m%d%H%M%S")
        except ValueError:
            pass
    ct = info.get("format", {}).get("tags", {}).get("creation_time")
    if ct:
        try:
            # Metadata UTC; Türkiye UTC+3
            return datetime.fromisoformat(ct.replace("Z", "+00:00")).replace(tzinfo=None) + timedelta(hours=3)
        except ValueError:
            pass
    return None


def keyframes(path: Path, color: bool = False):
    """Sadece anahtar kareleri çözer (DJI'da 0,5 sn'de bir) -> (t, gri veya RGB görüntü)."""
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "info", "-nostats", "-skip_frame", "nokey", "-i", str(path), "-map", "0:v:0",
           "-vsync", "vfr", "-vf", f"scale={AW}:{AH}:force_original_aspect_ratio=increase,crop={AW}:{AH},"
           "showinfo", "-f", "rawvideo", "-pix_fmt", "rgb24" if color else "gray", "-"]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    size = AW * AH * (3 if color else 1)
    times = []
    import threading

    def read_err():
        for line in p.stderr:
            m = re.search(rb"pts_time:([0-9.]+)", line)
            if m:
                times.append(float(m.group(1)))
    th = threading.Thread(target=read_err, daemon=True)
    th.start()
    i = 0
    while True:
        buf = p.stdout.read(size)
        if len(buf) < size:
            break
        img = np.frombuffer(buf, np.uint8).reshape((AH, AW, 3) if color else (AH, AW))
        while len(times) <= i and th.is_alive():
            th.join(0.01)
        t = times[i] if i < len(times) else i * 0.5
        yield t, img
        i += 1
    p.wait()


_seg = None


def person_area(gray_or_rgb: np.ndarray) -> float:
    """Kadrajdaki en büyük insanın kapladığı alan (0-1). Yakın/orta planda konuşan kişi büyük çıkar,
    uzaktan çekilmiş kalabalık/halay sahnelerinde küçük kalır."""
    global _seg
    from PIL import Image
    from rembg import new_session, remove
    if _seg is None:
        _seg = new_session("u2net_human_seg")
    img = gray_or_rgb if gray_or_rgb.ndim == 3 else np.stack([gray_or_rgb] * 3, -1)
    small = Image.fromarray(img).resize((180, 320))
    m = (np.array(remove(small, session=_seg, only_mask=True)) > 128).astype(np.uint8)
    n, _, st, _ = cv2.connectedComponentsWithStats(m)
    return round(float(st[1:, cv2.CC_STAT_AREA].max()) / m.size, 3) if n > 1 else 0.0


def add_person_area(path: Path, analysis: dict, every: float = 1.0) -> dict:
    """Mevcut analize saniyede bir insan alanı ölçümü ekler (renkli anahtar kareler)."""
    want = {}
    last = -1e9
    for f in analysis["frames"]:
        if f["t"] - last >= every - 1e-3:
            want[round(f["t"], 3)] = f
            last = f["t"]
    for t, rgb in keyframes(path, color=True):
        f = want.get(round(t, 3))
        if f is not None and "person_area" not in f:
            f["person_area"] = person_area(rgb)
    analysis["has_person_area"] = True
    return analysis


def analyze_frame(img: np.ndarray) -> dict:
    front, profile = _detectors()
    faces = list(front.detectMultiScale(img, 1.15, 5, minSize=(18, 18)))
    faces += list(profile.detectMultiScale(img, 1.15, 5, minSize=(18, 18)))
    faces += [(AW - x - w, y, w, h) for x, y, w, h in profile.detectMultiScale(cv2.flip(img, 1), 1.15, 5, minSize=(18, 18))]
    area = max((w * h for _, _, w, h in faces), default=0) / (AW * AH)
    return {
        "faces": len(faces),
        "face_area": round(area, 4),
        "sharp": round(float(cv2.Laplacian(img, cv2.CV_64F).var()), 1),
        "bright": round(float(img.mean()) / 255, 3),
    }


def analyze_clip(path: Path) -> dict:
    info = probe(path)
    rec = recorded_at(path, info)
    frames = [{"t": round(t, 3), **analyze_frame(img)} for t, img in keyframes(path)]
    return {
        "clip": path.stem,
        "file": path.name,
        "recorded_at": rec.isoformat() if rec else None,
        "shoot_date": rec.date().isoformat() if rec else None,
        "duration": float(info["format"]["duration"]),
        "frames": frames,
    }


FACE_MIN = 0.008     # kadrajın %0,8'i kadar yüz
PERSON_MIN = 0.15    # ya da kadrajın %15'ini kaplayan bir insan (yakın/orta plan)


def on_camera(analysis: dict, t: float, win: float = 0.8) -> bool:
    """t anında kadrajda konuşan kişi görünüyor mu: belirgin yüz VEYA yakın/orta planda bir insan."""
    for f in analysis["frames"]:
        if abs(f["t"] - t) <= win and (f["face_area"] >= FACE_MIN or f.get("person_area", 0) >= PERSON_MIN):
            return True
    return False


def annotate_words(analysis: dict, transcript: list[dict]) -> list[dict]:
    """Transkriptteki her kelimeye on_camera bayrağı ekler."""
    for s in transcript:
        flags = []
        for w in s["words"]:
            w["on_camera"] = on_camera(analysis, (w["start"] + w["end"]) / 2)
            flags.append(w["on_camera"])
        s["on_camera_ratio"] = round(sum(flags) / len(flags), 2) if flags else 0.0
    return transcript


if __name__ == "__main__":
    src, dst = Path(sys.argv[1]), Path(sys.argv[2])
    dst.mkdir(parents=True, exist_ok=True)
    for f in sorted(src.glob("*.mp4")):
        out = dst / f"{f.stem}.json"
        if out.exists():
            a = json.loads(out.read_text())
            if a.get("has_person_area"):
                continue
        else:
            a = analyze_clip(f)
        a = add_person_area(f, a)
        out.write_text(json.dumps(a, ensure_ascii=False))
        fc = sum(1 for x in a["frames"] if x["face_area"] >= 0.008)
        print(f"{f.name}: {a['shoot_date']} {a['duration']:.0f}s, {len(a['frames'])} kare, yüzlü {fc}", flush=True)
