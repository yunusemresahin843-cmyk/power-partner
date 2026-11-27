"""Kelime takipli hareketli altyazı (örnek videolardaki stil).

- Büyük harf, kalın beyaz yazı + koyu gölge
- Konuşulan kelimenin arkasında turuncu yuvarlak köşeli kutu
- Her ekranda en fazla 2 kelime (kısa kelimelerde 3)

Çıktı: şeffaf PNG kareleri + ffmpeg concat listesi (zaman çizelgesine göre).
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1080, 1920


def tr_upper(s: str) -> str:
    return s.replace("i", "İ").replace("ı", "I").upper()


@dataclass
class Word:
    start: float  # çıktı zaman çizelgesinde (sn)
    end: float
    text: str
    seg: int = 0  # hangi kurgu parçasından geldiği (gruplar kesimi aşmasın)


@dataclass
class CaptionStyle:
    font: str
    size: int = 76
    box_color: tuple = (254, 98, 0, 255)
    text_color: tuple = (255, 255, 255, 255)
    shadow_color: tuple = (20, 12, 8, 200)
    center_y: int = 1560
    pad_x: int = 22
    pad_y: int = 12
    radius: int = 14
    gap: int = 22
    max_chars: int = 15
    max_width: int = 960


def clean_word(w: str) -> str:
    w = re.sub(r"[\.,!\?;:\"“”…]+", "", w).strip()
    w = w.replace("’", "'").strip("'") if not w.startswith("'") else w.replace("’", "'")
    return tr_upper(w)


def group_words(words: list[Word], style: CaptionStyle) -> list[list[Word]]:
    """Kelimeleri ekranda birlikte görünecek küçük gruplara ayırır."""
    groups: list[list[Word]] = []
    cur: list[Word] = []
    for w in words:
        if not w.text:
            continue
        joined = " ".join(x.text for x in cur + [w])
        pause = cur and (w.start - cur[-1].end) > 0.45
        too_long = len(joined) > style.max_chars or len(cur) >= (3 if len(joined) <= 10 else 2)
        new_shot = cur and w.seg != cur[-1].seg
        if cur and (pause or too_long or new_shot):
            groups.append(cur)
            cur = []
        cur.append(w)
    if cur:
        groups.append(cur)
    return groups


class CaptionRenderer:
    def __init__(self, style: CaptionStyle):
        self.s = style
        self.font = ImageFont.truetype(style.font, style.size)
        asc, desc = self.font.getmetrics()
        self.cap_h = self.font.getbbox("ÇĞİ")[3] - self.font.getbbox("H")[1]
        self.line_h = int(style.size * 1.25)

    def _layout(self, texts: list[str]):
        """Kelimeleri satırlara yerleştirir; (x, y, w) listesi döndürür."""
        s = self.s
        widths = [self.font.getlength(t) for t in texts]
        lines, cur, cur_w = [], [], 0.0
        for i, w in enumerate(widths):
            add = w + (s.gap if cur else 0)
            if cur and cur_w + add > s.max_width:
                lines.append((cur, cur_w))
                cur, cur_w = [], 0.0
                add = w
            cur.append(i)
            cur_w += add
        lines.append((cur, cur_w))
        total_h = len(lines) * self.line_h
        pos = [None] * len(texts)
        y0 = s.center_y - total_h / 2
        for li, (idxs, lw) in enumerate(lines):
            x = (W - lw) / 2
            for i in idxs:
                pos[i] = (x, y0 + li * self.line_h, widths[i])
                x += widths[i] + s.gap
        return pos

    def render(self, texts: list[str], active: int | None, pop: float = 1.0) -> Image.Image:
        s = self.s
        img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        pos = self._layout(texts)
        top_off = self.font.getbbox("H")[1]
        # Kutu
        if active is not None:
            x, y, w = pos[active]
            cx, cy = x + w / 2, y + top_off + self.cap_h / 2
            bw = (w + 2 * s.pad_x) * pop
            bh = (self.cap_h + 2 * s.pad_y + 8) * pop
            box = ImageDraw.Draw(img)
            box.rounded_rectangle([cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2],
                                  radius=s.radius, fill=s.box_color)
        # Gölge
        sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(sh)
        for t, (x, y, _) in zip(texts, pos):
            d.text((x + 4, y + 5), t, font=self.font, fill=s.shadow_color)
        sh = sh.filter(ImageFilter.GaussianBlur(3))
        img = Image.alpha_composite(img, sh)
        d = ImageDraw.Draw(img)
        for t, (x, y, _) in zip(texts, pos):
            d.text((x, y), t, font=self.font, fill=s.text_color,
                   stroke_width=2, stroke_fill=(30, 20, 15, 255))
        return img


def build_caption_track(words: list[Word], duration: float, style: CaptionStyle,
                        out_dir: Path, fps: int = 30, hide: list[tuple[float, float]] = ()) -> Path:
    """Altyazı PNG'lerini üretir ve ffmpeg concat listesini döndürür."""
    out_dir.mkdir(parents=True, exist_ok=True)
    r = CaptionRenderer(style)
    blank = out_dir / "blank.png"
    Image.new("RGBA", (W, H), (0, 0, 0, 0)).save(blank)

    merged: list[Word] = []
    for w in words:
        t = clean_word(w.text)
        # "Allah" + "'a" gibi kopan ekleri önceki kelimeye yapıştır
        if t.startswith("'") and merged and merged[-1].seg == w.seg:
            merged[-1].text += t
            merged[-1].end = w.end
            continue
        merged.append(Word(w.start, w.end, t, w.seg))
    words = merged
    words = [w for w in words if w.text and not any(a <= w.start < b for a, b in hide)]
    events: list[tuple[float, float, Path]] = []
    n = 0
    for g in group_words(words, style):
        texts = [w.text for w in g]
        g_end = min(g[-1].end + 0.25, duration)
        for i, w in enumerate(g):
            seg_start = w.start
            seg_end = g[i + 1].start if i + 1 < len(g) else g_end
            # Kutunun "pop" animasyonu: ilk 2 kare biraz küçük
            for k, scale in enumerate((0.86, 0.95)):
                p = out_dir / f"c{n:05d}.png"; n += 1
                r.render(texts, i, scale).save(p, compress_level=1)
                t0 = seg_start + k / fps
                events.append((t0, t0 + 1 / fps, p))
            p = out_dir / f"c{n:05d}.png"; n += 1
            r.render(texts, i).save(p, compress_level=1)
            events.append((seg_start + 2 / fps, seg_end, p))

    # Zaman çizelgesini boşluklarla birlikte concat listesine çevir
    events.sort(key=lambda e: e[0])
    lines, t = [], 0.0
    for a, b, p in events:
        a = max(a, t)
        if b <= a:
            continue
        if a - t > 1e-3:
            lines += [f"file '{blank}'", f"duration {a - t:.4f}"]
        lines += [f"file '{p}'", f"duration {b - a:.4f}"]
        t = b
    if duration - t > 1e-3:
        lines += [f"file '{blank}'", f"duration {duration - t:.4f}"]
    lines.append(f"file '{blank}'")
    lst = out_dir / "captions.txt"
    lst.write_text("\n".join(lines) + "\n")
    return lst
