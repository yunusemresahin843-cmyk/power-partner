"""Editör yardımcıları: bir aralıktaki kelimeleri ve kareleri gösterir.
python inspect_clip.py words <transkript.json> <bas> <son>
python inspect_clip.py frames <video.mp4> <bas> <son> <cikti.jpg> [adet]
"""
import json, subprocess, sys

cmd = sys.argv[1]
if cmd == "words":
    d = json.load(open(sys.argv[2])); a, b = float(sys.argv[3]), float(sys.argv[4])
    out = []
    for s in d:
        for w in s["words"]:
            if a <= w["start"] <= b:
                out.append(f"{w['start']:.2f}:{w['word']}")
    print(" ".join(out))
elif cmd == "frames":
    v, a, b, o = sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), sys.argv[5]
    n = int(sys.argv[6]) if len(sys.argv) > 6 else 12
    cols = min(n, 12)
    rows = (n + cols - 1) // cols
    step = (b - a) / n
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(a), "-t", str(b - a), "-i", v,
                    "-vf", f"fps={1/step},scale=150:-1,tile={cols}x{rows}", "-frames:v", "1", o], check=True)
