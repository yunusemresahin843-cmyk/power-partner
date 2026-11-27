"""Kurgu planından (EDL JSON) bitmiş dikey video üretir.

Kullanım: python render.py plan.json
Plan formatı için studio/README.md'ye bakın.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

import cards
from captions import CaptionStyle, Word, build_caption_track, tr_upper

W, H, FPS = 1080, 1920, 30
ROOT = Path(__file__).resolve().parent


def run(cmd: list[str]):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"Komut başarısız: {' '.join(cmd[:6])}...\n{r.stderr[-2000:]}")


def load_brand(name: str) -> dict:
    p = ROOT / "brands" / f"{name}.json"
    return json.loads((p if p.exists() else ROOT / "brands" / "_default.json").read_text())


def font_path(brand: dict, key: str) -> str:
    p = Path(brand["fonts"][key])
    return str(p if p.is_absolute() else ROOT / p)


def src_path(cfg: dict, clip: str) -> str:
    return str(Path(cfg["source_dir"]) / f"{clip}.mp4")


def load_words(cfg: dict, clip: str) -> list[dict]:
    p = Path(cfg["transcript_dir"]) / f"{clip}.json"
    if not p.exists():
        return []
    return [w for s in json.loads(p.read_text()) for w in s["words"]]


def hook_image(lines: list[str], brand: dict) -> Image.Image:
    """Videonun ilk saniyelerinde üstte duran kanca başlığı."""
    font = ImageFont.truetype(font_path(brand, "caption"), 70)
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    y = 250
    box = tuple(brand["colors"]["box"]) + (255,)
    for i, line in enumerate(lines):
        t = tr_upper(line)
        w = font.getlength(t)
        x = (W - w) / 2
        top = font.getbbox("H")[1]
        cap = font.getbbox("H")[3] - top
        if i % 2 == 0:
            fill_box, fill_txt = (255, 255, 255, 255), (20, 14, 10, 255)
        else:
            fill_box, fill_txt = box, (255, 255, 255, 255)
        sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle([x - 28, y + top - 22, x + w + 28, y + top + cap + 22], 16, fill=(0, 0, 0, 120))
        img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(8)), (4, 8))
        d.rounded_rectangle([x - 28, y + top - 22, x + w + 28, y + top + cap + 22], 16, fill=fill_box)
        d.text((x, y), t, font=font, fill=fill_txt)
        y += cap + 56
    return img


def render(plan_path: Path, check: bool = True):
    plan = json.loads(plan_path.read_text())
    if check and plan["paths"].get("analysis_dir"):
        import rules
        rep = rules.validate(plan)          # kurala uymayan kurgu render edilmez
        if not rep.ok:
            raise ValueError(f"{plan['id']} kurallara uymuyor: " + "; ".join(rep.errors))
        plan_path.write_text(json.dumps(plan, ensure_ascii=False, indent=1))
    cfg = plan["paths"]
    brand = load_brand(plan["brand"])
    work = Path(cfg["work_dir"]) / plan["id"]
    work.mkdir(parents=True, exist_ok=True)
    grade = brand.get("grade", "eq=contrast=1.05:saturation=1.15,unsharp=5:5:0.4")

    cards_by_seg: dict[int, list[dict]] = {}
    for c in plan.get("cards", []):
        cards_by_seg.setdefault(c["segment"], []).append(c)

    seg_files, words_out, hide = [], [], []
    t_out = 0.0
    for i, seg in enumerate(plan["segments"]):
        src = src_path(cfg, seg["clip"])
        dur = seg["out"] - seg["in"]
        out = work / f"seg{i:02d}.mp4"
        inputs = ["-ss", f"{seg['in']:.3f}", "-t", f"{dur:.3f}", "-i", src]
        vf = (f"[0:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
              f"fps={FPS},{grade},setsar=1,format=yuv420p[v0]")
        last = "v0"
        for k, c in enumerate(cards_by_seg.get(i, [])):
            cpath = work / f"card{i:02d}_{k}.mp4"
            cards.render_card_clip(src_path(cfg, c.get("clip", seg["clip"])), c["frame_t"], c["line1"],
                                   c["line2"], cpath, font_path(brand, "script"),
                                   duration=c.get("duration", 2.0), fps=FPS, region=c.get("region"),
                                   seed=7 + k,
                                   bg=(src_path(cfg, c["bg_clip"]), c["bg_t"]) if c.get("bg_clip") else None)
            inputs += ["-i", str(cpath)]
            at = c.get("at", 0.0)
            vf += (f";[{k + 1}:v]setpts=PTS-STARTPTS+{at}/TB[c{k}];"
                   f"[{last}][c{k}]overlay=eof_action=pass:enable='between(t,{at},{at + c.get('duration', 2.0)})'[v{k + 1}]")
            last = f"v{k + 1}"
            hide.append((t_out + at, t_out + at + c.get("duration", 2.0)))
        n_in = 1 + len(cards_by_seg.get(i, []))
        for k, b in enumerate(seg.get("broll", [])):
            # Konuşma sürerken başka bir çekimden görüntü bindirme (sesi alınmaz)
            bdur = b["dur"]
            inputs += ["-ss", f"{b['in']:.3f}", "-t", f"{bdur:.3f}", "-i", src_path(cfg, b["clip"])]
            j = n_in + k
            vf += (f";[{j}:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={FPS},{grade},"
                   f"setsar=1,format=yuv420p,setpts=PTS-STARTPTS+{b['at']}/TB[b{k}];"
                   f"[{last}][b{k}]overlay=eof_action=pass:enable='between(t,{b['at']},{b['at'] + bdur})'[w{k}]")
            last = f"w{k}"
        af = (f"[0:a]aresample=48000,highpass=f=80,afade=t=in:d=0.03,"
              f"afade=t=out:st={max(0, dur - 0.04):.3f}:d=0.04[a]")
        run(["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", f"{vf};{af}",
             "-map", f"[{last}]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "17",
             "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", str(out)])
        seg_files.append(out)

        for w in load_words(cfg, seg["clip"]):
            allowed = seg.get("captions")  # [[bas, son], ...] kaynak saniyesi; yoksa hepsi
            if allowed is not None and not any(a0 <= w["start"] <= b0 for a0, b0 in allowed):
                continue
            if w["start"] >= seg["in"] - 0.05 and w["end"] <= seg["out"] + 0.15:
                a = t_out + max(0.0, w["start"] - seg["in"])
                b = t_out + min(dur, w["end"] - seg["in"])
                if b > a:
                    words_out.append(Word(a, b, w["word"], i))
        t_out += dur

    for w in words_out:
        for bad, good in plan.get("replace", {}).items():
            if w.text.strip(" .,!?").lower() == bad.lower():
                w.text = good

    lst = work / "concat.txt"
    lst.write_text("".join(f"file '{p}'\n" for p in seg_files))
    base = work / "base.mp4"
    run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(base)])

    style = CaptionStyle(font=font_path(brand, "caption"), box_color=tuple(brand["colors"]["box"]) + (255,),
                         center_y=plan.get("caption_y", brand.get("caption_y", 1560)))
    cap_list = build_caption_track(words_out, t_out, style, work / "caps", FPS, hide=hide)

    inputs = ["-i", str(base), "-f", "concat", "-safe", "0", "-i", str(cap_list)]
    fc = "[1:v]format=rgba[cap];[0:v][cap]overlay=0:0:eof_action=pass[v1]"
    last = "v1"
    if plan.get("hook_text"):
        hp = work / "hook.png"
        hook_image(plan["hook_text"], brand).save(hp)
        hd = plan.get("hook_duration", 3.0)
        inputs += ["-loop", "1", "-t", f"{hd}", "-i", str(hp)]
        fc += (f";[2:v]format=rgba,fade=t=in:st=0:d=0.15:alpha=1,fade=t=out:st={hd - 0.25}:d=0.25:alpha=1[hk];"
               f"[{last}][hk]overlay=0:0:eof_action=pass[v2]")
        last = "v2"
    fc += ";[0:a]loudnorm=I=-14:TP=-1.5:LRA=11[a]"
    final = Path(cfg["out_dir"]) / f"{plan['id']}.mp4"
    final.parent.mkdir(parents=True, exist_ok=True)
    run(["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", fc, "-map", f"[{last}]", "-map", "[a]",
         "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-maxrate", "8M", "-bufsize", "16M",
         "-pix_fmt", "yuv420p", "-r", str(FPS),
         "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", "-t", f"{t_out:.3f}", str(final)])
    print(f"{final}  ({t_out:.1f} sn)")
    return final


if __name__ == "__main__":
    for p in sys.argv[1:]:
        render(Path(p))
