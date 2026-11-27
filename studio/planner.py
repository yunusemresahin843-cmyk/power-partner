"""Otomatik kurgu planlayıcı (Claude API).

Bir çekim gününün kliplerini (transkript + kadraj analizi + kare önizlemeleri) okur ve
en az N adet Reels kurgu planı üretir. Her plan rules.validate'ten geçer; kuralı
bozan planlar hatalarıyla birlikte modele geri gönderilip düzeltilir.

Kullanım: python planner.py <cekim.json> [adet]
cekim.json: {"business": "lutfi_usta", "shoot_date": "2026-11-23", "clips": ["0519", ...],
             "paths": {...}, "previous_titles": [...]}
Gerekli: ANTHROPIC_API_KEY (veya `ant auth login`).
"""
from __future__ import annotations

import base64
import io
import json
import subprocess
import sys
from pathlib import Path
from typing import Optional

import anthropic
from PIL import Image, ImageDraw
from pydantic import BaseModel, Field

import rules
from analyze import on_camera

MODEL = "claude-opus-5-5"
ROOT = Path(__file__).resolve().parent


# ---------- Çıktı şeması ----------
class PlanSegment(BaseModel):
    clip: str = Field(description="Klip kodu, örn. 0537")
    start: float = Field(description="Klipteki başlangıç saniyesi")
    end: float = Field(description="Klipteki bitiş saniyesi")
    offcam_punchline: bool = Field(description="Konuşan kadrajda değil ama komik/vurucu kısa söz (en fazla 4 sn)")
    caption_from: Optional[float] = Field(default=None, description="Altyazı sadece bu saniyeden sonra (gürültülü giriş için), yoksa null")


class PlanCard(BaseModel):
    segment: int = Field(description="Kartın bineceği parça sırası (0'dan). Konuşmanın başlamadığı 2 sn'lik bir anda olmalı")
    clip: str = Field(description="Kişinin net, orta planda, tek başına göründüğü klip")
    frame_t: float = Field(description="O kare saniyesi")
    line1: str
    line2: str


class TextFix(BaseModel):
    wrong: str
    right: str


class ReelPlan(BaseModel):
    slug: str = Field(description="kisa_ascii_ad")
    title: str = Field(description="Panelde görünecek başlık")
    content_type: str = Field(description="komik | hikaye | urun | usta_sozu | kamera_arkasi | musteri | atmosfer")
    hook_text: list[str] = Field(description="Videonun ilk 3 sn'sinde üstte duran 2 satırlık kanca başlığı, her satır en fazla 18 karakter")
    post_caption: str = Field(description="Instagram açıklaması (2-4 cümle, samimi, emoji yok)")
    hashtags: list[str]
    segments: list[PlanSegment]
    card: Optional[PlanCard] = None
    text_fixes: list[TextFix] = Field(description="Transkriptte yanlış duyulmuş kelimelerin düzeltmesi (tek kelime -> doğru yazım)")
    strength: int = Field(description="1-10 izlenme potansiyeli tahmini")


class ShootPlan(BaseModel):
    reels: list[ReelPlan]


SYSTEM = """Sen yerel işletmeler için sosyal medya videoları kurgulayan deneyimli bir video editörüsün.
Çekimler gerçek; hiçbir görsel üretilmez, sadece ham kliplerden kesit seçersin.

STİL (işletme sahibinin onayladığı referans):
- Doğal, samimi vlog/sohbet tadı; 30-60 sn dikey Reels.
- İlk 3 sn güçlü bir KANCA: ya en çarpıcı/komik an başa alınır ya da merak uyandıran bir söz.
- Altyazı otomatik eklenir (kelime takipli), sen sadece kesitleri seçersin.
- İşletme sahibi tanıtım kartı (isim animasyonu) her videoda bir kez, konuşmanın olmadığı kısa bir anda.

KESİN KURALLAR (bozan plan reddedilir):
1. Bir video yalnızca verilen çekim gününün klipleriyle yapılır.
2. Ses ile görüntü aynı andan gelir. Konuşan kişi kadrajda olmalı. Satırların başındaki
   "kadrajda %X" oranı düşük (<60) olan konuşmalar kameramanın başka yeri çektiği dış seslerdir;
   bunları sadece çok kısa (<=4 sn) ve gerçekten komik/vurucu ise offcam_punchline=true ile kullan.
3. Çekimden sonra kendi aralarında yapılan özel sohbetler, telefon konuşmaları, sipariş/iş
   konuşmaları, "kırparız", "sıkıntı yok" gibi çekim yönetimi lafları ve kimin ne söylediği belli
   olmayan kalabalık uğultusu videoya girmez.
4. Her video 30-60 sn. Kesitler cümle ortasında başlamaz/bitmez.
5. Videolar birbirini tekrar etmesin: aynı kesit en fazla 2 videoda, farklı açılardan kullanılabilir.
   Videolar farklı türlerde olsun (komik, hikaye, ustanın sözü, ürün/mutfak, atmosfer, kamera arkası).
6. Transkript otomatik ve gürültülü yerlerde hatalı olabilir; anlamı belirsiz kesitleri seçme.
   Yanlış yazılmış özel isimleri text_fixes ile düzelt."""


def contact_sheet(video: Path, analysis: dict, n: int = 24) -> bytes:
    """Klipten zaman etiketli küçük kareler (modelin sahneyi görmesi için)."""
    dur = analysis["duration"]
    times = [dur * (i + 0.5) / n for i in range(n)]
    tiles = []
    for t in times:
        raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.2f}", "-i", str(video), "-frames:v", "1",
                              "-vf", "scale=135:240", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                             capture_output=True).stdout
        im = Image.frombytes("RGB", (135, 240), raw) if len(raw) == 135 * 240 * 3 else Image.new("RGB", (135, 240))
        d = ImageDraw.Draw(im)
        d.rectangle([0, 0, 54, 16], fill=(0, 0, 0))
        d.text((3, 2), f"{t:.0f}s", fill=(255, 255, 0))
        tiles.append(im)
    cols = 12
    sheet = Image.new("RGB", (135 * cols, 240 * ((n + cols - 1) // cols)))
    for i, im in enumerate(tiles):
        sheet.paste(im, ((i % cols) * 135, (i // cols) * 240))
    buf = io.BytesIO()
    sheet.save(buf, "JPEG", quality=70)
    return buf.getvalue()


def clip_text(clip: str, analysis: dict, transcript: list[dict]) -> str:
    lines = [f"### Klip {clip} | kayıt {analysis['recorded_at']} | süre {analysis['duration']:.1f} sn"]
    for s in transcript:
        ws = s["words"]
        if not ws:
            continue
        ratio = sum(on_camera(analysis, (w["start"] + w["end"]) / 2) for w in ws) / len(ws)
        lines.append(f"[{s['start']:.1f}-{s['end']:.1f}] (kadrajda %{ratio * 100:.0f}) {s['text']}")
    if len(lines) == 1:
        lines.append("(konuşma yok; sadece görüntü)")
    return "\n".join(lines)


def to_render_plan(r: ReelPlan, shoot: dict, brand_name: str) -> dict:
    segs = []
    for s in r.segments:
        seg = {"clip": s.clip, "in": s.start, "out": s.end}
        if s.offcam_punchline:
            seg["offcam_punchline"] = True
        if s.caption_from is not None:
            seg["captions"] = [[s.caption_from, s.end + 1]]
        segs.append(seg)
    plan = {
        "id": f"{shoot['business']}_{shoot['shoot_date'].replace('-', '')}_{r.slug}",
        "brand": shoot["business"],
        "paths": shoot["paths"],
        "title": r.title,
        "content_type": r.content_type,
        "hook_text": r.hook_text,
        "post_caption": r.post_caption,
        "hashtags": r.hashtags,
        "strength": r.strength,
        "replace": {f.wrong: f.right for f in r.text_fixes},
        "segments": segs,
    }
    if r.card:
        plan["cards"] = [{"segment": r.card.segment, "at": 0.0, "clip": r.card.clip, "frame_t": r.card.frame_t,
                          "line1": r.card.line1, "line2": r.card.line2, "duration": 2.0}]
    return plan


def plan_shoot(shoot: dict, count: int = 7, max_rounds: int = 2) -> list[dict]:
    cfg = shoot["paths"]
    from render import load_brand
    brand = load_brand(shoot["business"])
    content: list[dict] = []
    texts = []
    for clip in shoot["clips"]:
        analysis, transcript = rules.load_clip_data(cfg, clip)
        if not analysis or analysis.get("shoot_date") != shoot["shoot_date"]:
            continue
        texts.append(clip_text(clip, analysis, transcript))
        img = contact_sheet(Path(cfg["source_dir"]) / f"{clip}.mp4", analysis)
        content.append({"type": "text", "text": f"Klip {clip} kareleri (üstteki etiket saniye):"})
        content.append({"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                                     "data": base64.standard_b64encode(img).decode()}})
    prev = "\n".join(f"- {t}" for t in shoot.get("previous_titles", [])) or "(yok)"
    content.append({"type": "text", "text": (
        f"İşletme: {brand['name']}. Çekim günü: {shoot['shoot_date']}.\n"
        f"İşletme notları: {brand.get('notes', '')}\n"
        f"Daha önce yayınlanan videolar (tekrar etme):\n{prev}\n\n"
        "TRANSKRİPTLER:\n\n" + "\n\n".join(texts) +
        f"\n\nBu çekimden en az {count} adet birbirinden farklı Reels planı çıkar. "
        "En güçlüden zayıfa sırala.")})

    client = anthropic.Anthropic()
    messages = [{"role": "user", "content": content}]
    accepted: list[dict] = []
    for _ in range(max_rounds):
        resp = client.beta.messages.parse(
            model=MODEL,
            max_tokens=16000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            output_config={"effort": "high"},
            system=SYSTEM,
            messages=messages,
            output_format=ShootPlan,
        )
        if resp.stop_reason == "refusal" or resp.parsed_output is None:
            raise RuntimeError(f"Planlayıcı yanıt vermedi: {resp.stop_reason}")
        rejected = []
        for r in resp.parsed_output.reels:
            plan = to_render_plan(r, shoot, brand["name"])
            rep = rules.validate(plan)
            if rep.ok and plan["id"] not in {p["id"] for p in accepted}:
                accepted.append(plan)
            elif not rep.ok:
                rejected.append(f"{r.slug}: " + "; ".join(rep.errors))
        if len(accepted) >= count or not rejected:
            break
        messages += [
            {"role": "assistant", "content": resp.content},
            {"role": "user", "content": "Şu planlar kurallara takıldı, düzeltip sadece bunları yeniden ver:\n"
                                        + "\n".join(rejected)},
        ]
    return accepted


def revise_plan(plan: dict, note: str) -> dict:
    """Personelin revize notuna göre tek bir videoyu yeniden planlar (aynı plan_id korunur)."""
    cfg = plan["paths"]
    clips = sorted({s["clip"] for s in plan["segments"]})
    texts = []
    for clip in clips:
        analysis, transcript = rules.load_clip_data(cfg, clip)
        if analysis:
            texts.append(clip_text(clip, analysis, transcript))
    current = {k: plan.get(k) for k in ("title", "content_type", "hook_text", "segments", "cards", "post_caption")}
    prompt = (f"Mevcut video planı:\n{json.dumps(current, ensure_ascii=False)}\n\n"
              f"Personelin revize isteği: {note}\n\nİlgili kliplerin transkriptleri:\n\n" + "\n\n".join(texts) +
              "\n\nİsteğe göre düzeltilmiş TEK bir plan ver (reels listesinde tek eleman). "
              "Başka kliplere ihtiyaç varsa aynı çekim gününün kliplerinden kullanabilirsin.")
    client = anthropic.Anthropic()
    resp = client.beta.messages.parse(
        model=MODEL, max_tokens=16000, betas=["server-side-fallback-2026-07-01"], fallbacks="default",
        output_config={"effort": "high"}, system=SYSTEM,
        messages=[{"role": "user", "content": prompt}], output_format=ShootPlan)
    if resp.stop_reason == "refusal" or not resp.parsed_output or not resp.parsed_output.reels:
        raise RuntimeError("Revize planı alınamadı")
    new = to_render_plan(resp.parsed_output.reels[0], {"business": plan["brand"], "shoot_date": plan.get("shoot_date", ""),
                                                       "paths": cfg}, "")
    new["id"] = plan["id"]
    rep = rules.validate(new)
    if not rep.ok:
        raise ValueError("Revize planı kurallara uymuyor: " + "; ".join(rep.errors))
    return new


if __name__ == "__main__":
    shoot = json.loads(Path(sys.argv[1]).read_text())
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 7
    out = Path(shoot["paths"].get("plan_dir", "planlar"))
    out.mkdir(parents=True, exist_ok=True)
    for p in plan_shoot(shoot, n):
        (out / f"{p['id']}.json").write_text(json.dumps(p, ensure_ascii=False, indent=1))
        print(p["id"], p["duration"], "sn")
