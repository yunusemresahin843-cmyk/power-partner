# extract graded full-colour cuts (1 s of source each) for the fun reel; writes cuts.js
import subprocess, json, os, sys
from concurrent.futures import ThreadPoolExecutor
U = '/root/.claude/uploads/aa7d5bfc-f60e-56cd-9fdd-cd79ce1487ac/'
A, B = U + '2e029d8d-1000201457.mp4', U + '221d947f-1000201329.mp4'
BLOCKS = {
 'intro': [(A, 8.0), (A, 31.0), (A, 62.0), (A, 3.4), (B, 8.3), (A, 44.0)],
 'car':   [(A, 40.6), (A, 41.8), (A, 56.8), (A, 58.5), (A, 45.5), (A, 46.8), (A, 64.5), (A, 66.0)],
 'cuma':  [(B, 8.8), (A, 0.5), (B, 10.2), (A, 5.0), (B, 27.0), (A, 8.0), (A, 2.5), (A, 9.5)],
 'cmt':   [(A, 69.0), (A, 31.5), (A, 71.5), (A, 84.5), (A, 60.0), (A, 33.0), (A, 75.0), (A, 86.5)],
 'paz':   [(A, 17.6), (A, 21.5), (A, 23.6), (A, 19.0), (A, 26.0), (A, 24.6), (A, 18.3), (A, 22.5)],
}
VF = ('scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920,'
      'eq=contrast=1.08:saturation=1.32:brightness=0.015:gamma=0.97,unsharp=5:5:0.55')
jobs = []
for blk, L in BLOCKS.items():
    for i, (src, t) in enumerate(L):
        d = f'{blk}{i}'; os.makedirs(d, exist_ok=True); jobs.append((d, src, t))
def run(j):
    d, src, t = j
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(t), '-i', src, '-frames:v', '30', '-vf', 'fps=30,' + VF, '-q:v', '3', f'{d}/%03d.jpg'], check=True)
    return d
with ThreadPoolExecutor(4) as ex: done = list(ex.map(run, jobs))
cuts = {blk: [f'{blk}{i}' for i in range(len(L))] for blk, L in BLOCKS.items()}
open('cuts.js', 'w').write('window.CUTS=' + json.dumps(cuts) + ';\n')
print('cuts', len(done))
