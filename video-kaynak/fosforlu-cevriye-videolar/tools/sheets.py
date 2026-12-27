# Rank analysed clips and lay their thumbnail strips out as labelled contact sheets.
# usage: sheets.py <anadir> <outprefix> [rows_per_sheet]
import json, glob, sys, numpy as np, cv2
AD, OP = sys.argv[1], sys.argv[2]; RPS = int(sys.argv[3]) if len(sys.argv) > 3 else 12
C = []
for f in sorted(glob.glob(AD + '/*.json')):
    j = json.load(open(f)); n = len(j['res'])
    if n < 4: continue
    res = np.array(j['res']); cam = np.array(j['cam']); lu = np.array(j['luma']); co = np.array(j['colf'])
    rms = np.array(j['rms']) if j['rms'] else np.array([-60.0])
    w = 12  # 3 s window at 4 fps
    roll = np.convolve(res, np.ones(w) / w, 'valid') if n > w else np.array([res.mean()])
    bi = int(np.argmax(roll))
    C.append(dict(name=j['name'], dur=j['dur'], vert=j['h'] > j['w'], res=float(np.percentile(res, 75)), best=float(roll[bi]), best_t=bi / 4.0,
                  cam=float(np.median(cam)), jit=float(np.median(np.abs(np.diff(cam)))) if n > 2 else 0, luma=float(np.median(lu)),
                  colf=float(np.median(co)), rms=float(np.median(rms))))
def z(k):
    v = np.array([c[k] for c in C]); return (v - v.mean()) / (v.std() + 1e-6)
fun = z('res') + 0.5 * z('colf') + 0.4 * z('rms') + 0.3 * z('luma')
for c, s in zip(C, fun): c['fun'] = float(s)
C.sort(key=(lambda c: c['name']) if (len(sys.argv) > 4 and sys.argv[4] == 'name') else (lambda c: -c['fun']))
json.dump(C, open(OP + '_rank.json', 'w'), indent=1)
rows = []
for c in C:
    p = f"{AD}/{c['name']}_strip.jpg"; im = cv2.imread(p)
    if im is None: continue
    h = 128; im = cv2.resize(im, (int(im.shape[1] * h / im.shape[0]), h), interpolation=cv2.INTER_AREA)
    lab = np.zeros((h, 300, 3), np.uint8)
    t = [c['name'][4:12] + ' ' + c['name'].split('_')[2] if c['name'].startswith('DJI') else c['name'],
         f"{c['dur']:.0f}s fun {c['fun']:+.1f}", f"res {c['res']:.1f} cam {c['cam']:.1f}", f"lum {c['luma']:.0f} col {c['colf']:.0f} dB {c['rms']:.0f}",
         f"best3s @{c['best_t']:.0f}s {c['best']:.1f}"]
    for i, s in enumerate(t): cv2.putText(lab, s, (6, 22 + i * 24), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 255, 255) if i == 0 else (230, 230, 230), 1)
    W = 1280
    row = np.zeros((h, W, 3), np.uint8); row[:, :300] = lab; ww = min(W - 300, im.shape[1]); row[:, 300:300 + ww] = im[:, :ww]
    rows.append(row)
for s in range(0, len(rows), RPS):
    cv2.imwrite(f'{OP}_{s // RPS:02d}.jpg', np.vstack(rows[s:s + RPS]), [cv2.IMWRITE_JPEG_QUALITY, 82])
print(len(C), 'clips ranked;', (len(rows) + RPS - 1) // RPS, 'sheets')
for c in C[:15]: print(f"{c['name']:32s} fun {c['fun']:+.2f} dur {c['dur']:5.1f} res {c['res']:.1f} cam {c['cam']:.1f} lum {c['luma']:.0f} best@{c['best_t']:.0f}")
