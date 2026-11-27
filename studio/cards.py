"""Kişi tanıtım kartı ("Lütfi Usta" animasyonu) ve yırtık kâğıt geçişi.

Gerçek çekimden alınan donmuş kare kullanılır; kişi segmentasyonla kesilip
beyaz "sticker" çerçevesiyle öne alınır, yanına fırça yazıyla isim yazılır.
Hiçbir görsel üretilmez, her şey çekimin kendisinden gelir.
"""
from __future__ import annotations

import math
import random
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

W, H = 1080, 1920
_session = None


def _rembg_session():
    global _session
    if _session is None:
        from rembg import new_session
        _session = new_session("u2net_human_seg")
    return _session


def grab_frame(video: str, t: float) -> Image.Image:
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", video, "-frames:v", "1",
         "-vf", f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}",
         "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    return Image.frombytes("RGB", (W, H), raw)


def cutout(frame: Image.Image, region: tuple[float, float, float, float] | None = None) -> Image.Image:
    """Kişiyi arka plandan ayırır (RGBA). region: (x0,y0,x1,y1) 0-1 arası, sadece o bölge."""
    from rembg import remove
    src = frame
    if region:
        x0, y0, x1, y1 = (int(region[0] * W), int(region[1] * H), int(region[2] * W), int(region[3] * H))
        src = frame.crop((x0, y0, x1, y1))
    cut = remove(src, session=_rembg_session(), post_process_mask=True)
    a = np.array(cut.split()[3])
    # En büyük bağlı bileşeni tut (yan masadaki kişileri at)
    import cv2
    n, lab, stats, _ = cv2.connectedComponentsWithStats((a > 128).astype(np.uint8))
    if n > 1:
        big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        a = np.where(lab == big, a, 0).astype(np.uint8)
    cut.putalpha(Image.fromarray(a))
    full = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    full.paste(cut, (x0, y0) if region else (0, 0))
    return full


def sticker(cut: Image.Image, border: int = 9) -> Image.Image:
    """Beyaz kenarlık + yumuşak gölge ekler."""
    a = cut.split()[3]
    grown = a.filter(ImageFilter.MaxFilter(border * 2 + 1))
    out = Image.new("RGBA", cut.size, (0, 0, 0, 0))
    shadow = Image.new("RGBA", cut.size, (0, 0, 0, 0))
    shadow.putalpha(grown.point(lambda v: int(v * 0.55)))
    shadow = shadow.filter(ImageFilter.GaussianBlur(14))
    out.alpha_composite(shadow, (10, 14))
    white = Image.new("RGBA", cut.size, (255, 255, 255, 255))
    white.putalpha(grown)
    out.alpha_composite(white)
    out.alpha_composite(cut)
    return out


def torn_polygon(rng: random.Random, x_base: float, amp: float, step: int = 18):
    """Dikey yırtık kâğıt kenarı (x koordinatları)."""
    pts, x = [], x_base
    for y in range(-step, H + step * 2, step):
        x += rng.uniform(-amp, amp)
        x = min(max(x, x_base - amp * 3), x_base + amp * 3)
        pts.append((x + rng.uniform(-amp * 0.6, amp * 0.6), y))
    return pts


def brush_stroke(size: tuple[int, int], rng: random.Random, color=(22, 14, 10)) -> Image.Image:
    """Yazının arkasındaki koyu, kuru fırça darbesi (yırtık kenarlı)."""
    w, h = size
    pad = 60
    img = Image.new("RGBA", (w + 2 * pad, h + 2 * pad), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # Ana gövde: kenarları titrek bir şerit
    top, bot = [], []
    n = 40
    for i in range(n + 1):
        x = pad + w * i / n
        top.append((x, pad + rng.uniform(0, h * 0.10)))
        bot.append((x, pad + h - rng.uniform(0, h * 0.10)))
    d.polygon(top + bot[::-1], fill=color + (225,))
    # Kuru fırça lifleri: uçlarda dağılan ince çizgiler
    for _ in range(90):
        y = pad + rng.uniform(0.02, 0.98) * h
        side = rng.choice((-1, 1))
        x0 = pad + (w if side > 0 else 0) - side * rng.uniform(0, w * 0.15)
        x1 = x0 + side * rng.uniform(20, pad + 40)
        d.line([(x0, y), (x1, y + rng.uniform(-6, 6))], fill=color + (rng.randint(120, 230),),
               width=rng.randint(3, 9))
    # İçte açık lekeler (kuru fırça dokusu)
    for _ in range(35):
        y = pad + rng.uniform(0.05, 0.95) * h
        x0 = pad + rng.uniform(0, w * 0.8)
        d.line([(x0, y), (x0 + rng.uniform(30, 160), y)], fill=color + (rng.randint(150, 200),), width=2)
    img = img.rotate(-7, resample=Image.BICUBIC, expand=True)
    return img.filter(ImageFilter.GaussianBlur(0.9))


def draw_arrow(d: ImageDraw.ImageDraw, x: float, y: float, s: float = 1.0):
    """Kişiyi gösteren kıvrık ok (sağdan sola): (x, y) okun ucu."""
    pts = []
    for i in range(25):
        t = i / 24
        pts.append((x + 130 * s * (1 - t), y - 45 * s * math.sin(math.pi * t) + 25 * s * (1 - t)))
    d.line(pts, fill=(255, 255, 255, 255), width=int(10 * s), joint="curve")
    tx, ty = pts[-1]
    d.line([(tx - 2, ty), (tx + 36 * s, ty - 24 * s)], fill=(255, 255, 255, 255), width=int(10 * s))
    d.line([(tx - 2, ty), (tx + 30 * s, ty + 26 * s)], fill=(255, 255, 255, 255), width=int(10 * s))


def make_card(frame: Image.Image, cut: Image.Image, line1: str, line2: str,
              script_font: str, seed: int = 7, accent=(255, 201, 23, 255),
              bg_frame: Image.Image | None = None) -> Image.Image:
    rng = random.Random(seed)
    # Arka plan: mekanın kendisi, kişi karışmasın diye bulanık ve hafif koyu
    bgsrc = bg_frame or frame
    bg = ImageEnhance.Contrast(ImageEnhance.Color(bgsrc).enhance(1.3)).enhance(1.1)
    bg = bg.filter(ImageFilter.GaussianBlur(4 if bg_frame else 22))
    bg = ImageEnhance.Brightness(bg).enhance(0.72).convert("RGBA")
    card = bg.copy()

    # Kişiyi büyüt, sola yasla, alt kenarı kadrajın altından taşsın
    bbox = cut.getbbox() or (0, 0, W, H)
    person = sticker(cut.crop(bbox))
    scale = min((H * 0.66) / person.height, (W * 0.62) / person.width, 2.2)
    person = person.resize((int(person.width * scale), int(person.height * scale)), Image.LANCZOS)
    px = -int(person.width * 0.10)
    py = H - person.height + 40

    # Kafanın sağ kenarını bul (yazı ve ok onun sağında kalsın)
    a = np.array(person.split()[3])
    head_rows = a[: max(1, int(a.shape[0] * 0.22))]
    cols = np.where(head_rows.max(axis=0) > 128)[0]
    head_right = px + (cols.max() if len(cols) else person.width // 2)
    head_y = py + int(person.height * 0.12)

    # İsim yazısı: kafanın sağındaki boşluğa sığacak boyut
    arrow_w = 150
    avail = W - 95 - (head_right + arrow_w)
    size = 190
    while size > 110:
        f1 = ImageFont.truetype(script_font, size)
        f2 = ImageFont.truetype(script_font, int(size * 1.1))
        w1, w2 = f1.getlength(line1), f2.getlength(line2)
        tw = max(w1, w2 + 40)
        if tw <= avail:
            break
        size -= 10
    tx = int(min(max(head_right + arrow_w, W * 0.42), W - 95 - tw))
    ty = int(max(head_y - 140, 300))
    lh = int(size * 1.1)
    stroke = brush_stroke((int(tw + 60), int(lh * 2.1)), rng)
    card.alpha_composite(stroke, (tx - 80, ty - 70))
    # Kişi fırça darbesinin önünde
    card.alpha_composite(person, (px, py))
    d = ImageDraw.Draw(card)
    x1, x2 = tx, tx + 40
    d.text((x1 + 7, ty + 9), line1, font=f1, fill=(0, 0, 0, 170))
    d.text((x1, ty), line1, font=f1, fill=(255, 255, 255, 255))
    d.text((x2 + 7, ty + lh + 9), line2, font=f2, fill=(0, 0, 0, 170))
    d.text((x2, ty + lh), line2, font=f2, fill=accent)
    # Fırça alt çizgi (sivrilen)
    uy = ty + int(lh * 2.35)
    for k in range(12):
        t0 = k / 12
        xa = x2 - 10 + (w2 + 40) * t0
        xb = x2 - 10 + (w2 + 40) * (k + 1) / 12
        d.line([(xa, uy - 14 * t0), (xb, uy - 14 * (k + 1) / 12)], fill=accent, width=max(4, int(18 - 12 * t0)))
    draw_arrow(d, max(head_right + 10, tx - arrow_w - 15), ty + int(size * 0.55))

    # Sağ kenarda yırtık beyaz kâğıt
    poly = torn_polygon(rng, W - 34, 10)
    edge = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(edge).polygon(poly + [(W + 50, H + 50), (W + 50, -50)], fill=(250, 250, 248, 255))
    card.alpha_composite(edge.filter(ImageFilter.GaussianBlur(0.8)))
    return card.convert("RGB")


def wipe_frames(under: Image.Image, over: Image.Image, n: int, seed: int = 3) -> list[Image.Image]:
    """Beyaz yırtık kâğıdın çapraz süpürmesiyle geçiş (under -> over)."""
    rng = random.Random(seed)
    jag = [rng.uniform(-28, 28) for _ in range(140)]
    frames = []
    diag = W + H
    for i in range(n):
        t = (i + 1) / (n + 1)
        t = t * t * (3 - 2 * t)
        front = -400 + t * (diag + 800)      # beyaz bandın ön kenarı
        back = front - 520                   # arkasından yeni görüntü gelir
        mask_white = Image.new("L", (W, H), 0)
        mask_new = Image.new("L", (W, H), 0)
        for m, edge in ((mask_white, front), (mask_new, back)):
            pts = []
            for k in range(len(jag)):
                u = k / (len(jag) - 1)
                # çapraz çizgi: x + y*0.6 = edge
                y = -200 + u * (H + 400)
                x = edge - y * 0.6 + jag[k]
                pts.append((x, y))
            ImageDraw.Draw(m).polygon(pts + [(-3000, H + 200), (-3000, -200)], fill=255)
        f = under.copy()
        f.paste(Image.new("RGB", (W, H), (250, 250, 248)), (0, 0), mask_white)
        f.paste(over, (0, 0), mask_new)
        frames.append(f)
    return frames


def render_card_clip(video: str, t: float, line1: str, line2: str, out: Path, script_font: str,
                     duration: float = 2.0, fps: int = 30, region=None, seed: int = 7,
                     bg: tuple[str, float] | None = None) -> Path:
    """Kart klibini (sessiz) üretir: geçiş + hafif zoom ile bekleme."""
    frame = grab_frame(video, t)
    cut = cutout(frame, region)
    bg_frame = grab_frame(*bg) if bg else None
    card = make_card(frame, cut, line1, line2, script_font, seed=seed, bg_frame=bg_frame)
    tmp = out.with_suffix("")
    tmp.mkdir(parents=True, exist_ok=True)
    n_wipe = 8
    frames = wipe_frames(frame, card, n_wipe, seed)
    total = int(duration * fps)
    for i in range(total - n_wipe):
        z = 1.0 + 0.035 * i / max(1, total - n_wipe)
        cw, ch = int(W / z), int(H / z)
        frames.append(card.crop(((W - cw) // 2, (H - ch) // 2, (W + cw) // 2, (H + ch) // 2)).resize((W, H), Image.BICUBIC))
    for i, f in enumerate(frames):
        f.save(tmp / f"k{i:04d}.jpg", quality=93)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(fps), "-i", str(tmp / "k%04d.jpg"),
                    "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", str(out)], check=True)
    return out
