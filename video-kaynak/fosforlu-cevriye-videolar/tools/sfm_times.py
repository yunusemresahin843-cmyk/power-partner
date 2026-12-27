# Recover the exact source timestamp of every image a solve used (the fps filter picks the nearest source frame).
# usage: sfm_times.py <video> <solve dir>   -> rewrites solve.json frames[].t with exact source pts, adds 'n_src'
import sys, json, subprocess, os, re, numpy as np, cv2
vid, sd = sys.argv[1], sys.argv[2]
S = json.load(open(os.path.join(sd, 'solve.json'))); t0, t1 = S['t0'], S['t1']
w, h = 270, 480
cmd = ['ffmpeg', '-v', 'info', '-ss', f'{t0:.3f}', '-i', vid, '-t', f'{t1 - t0 + 0.2:.3f}', '-vf', f'scale={w}:{h}:flags=area,format=gray,showinfo',
       '-f', 'rawvideo', '-pix_fmt', 'gray', '-']
r = subprocess.run(cmd, capture_output=True)
buf = np.frombuffer(r.stdout, np.uint8); N = len(buf) // (w * h); F = buf[:N * w * h].reshape(N, h, w).astype(np.float32)
pts = np.array([t0 + float(m) for m in re.findall(r'pts_time:([-0-9.]+)', r.stderr.decode())])[:N]
fixed = 0; out = []
names = sorted(os.listdir(os.path.join(sd, 'img')))
tmap = {}
for k, nm in enumerate(names):
    im = cv2.imread(os.path.join(sd, 'img', nm), cv2.IMREAD_GRAYSCALE)
    im = cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32)
    tn = t0 + k / S['fps']; c = int(np.argmin(np.abs(pts - tn)))
    cand = range(max(0, c - 3), min(N, c + 4))
    e = [np.mean((F[i] - im) ** 2) for i in cand]
    best = list(cand)[int(np.argmin(e))]
    tmap[k] = float(pts[best])
for fr in S['frames']:
    k = int(round((fr['t'] - t0) * S['fps']))
    tn = tmap[k]; fixed += abs(tn - fr['t']) > 1e-4; fr['t_nom'] = fr['t']; fr['t'] = tn
S['frames'].sort(key=lambda d: d['t'])
json.dump(S, open(os.path.join(sd, 'solve.json'), 'w'))
d = np.array([fr['t'] - fr['t_nom'] for fr in S['frames']])
print('frames', len(S['frames']), 'adjusted', fixed, 'offset ms min/med/max', (d.min() * 1e3).round(1), (np.median(d) * 1e3).round(1), (d.max() * 1e3).round(1))
