# Optical-flow box tracker for the real footage.
#   track_lk.py CLIP 'key:x0,y0,x1,y1;key2:...' [start_frame]
# Boxes are given in raw 1080x1920 pixels on start_frame; tracked forward and backward over the whole clip.
import os, sys, json, glob
import numpy as np, cv2
HERE = os.path.dirname(os.path.abspath(__file__))
clip = sys.argv[1]; spec = sys.argv[2]; f0 = int(sys.argv[3]) if len(sys.argv) > 3 else 1
fs = sorted(glob.glob(os.path.join(HERE, 'c', clip, 'raw', '*.jpg'))); n = len(fs)
S = .5
gray = [cv2.cvtColor(cv2.resize(cv2.imread(p), None, fx=S, fy=S, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY) for p in fs]
init = {}
for part in spec.split(';'):
    if part.strip():
        k, b = part.split(':'); init[k] = [float(v) * S for v in b.split(',')]

def seed(g, b):
    x0, y0, x1, y1 = [int(round(v)) for v in b]
    x0, y0 = max(0, x0), max(0, y0); x1, y1 = min(g.shape[1] - 1, x1), min(g.shape[0] - 1, y1)
    if x1 - x0 < 6 or y1 - y0 < 6: return None
    m = np.zeros_like(g); m[y0:y1, x0:x1] = 255
    p = cv2.goodFeaturesToTrack(g, 80, .01, 3, mask=m)
    return p

def run(order):
    out = {}
    for k, b0 in init.items():
        b = list(b0); pts = None; out.setdefault(k, {})[f0] = list(b)
        prev = f0
        for f in order:
            g0, g1 = gray[prev - 1], gray[f - 1]
            if pts is None or len(pts) < 12 or abs(f - f0) % 8 == 0: pts = seed(g0, b)
            if pts is not None and len(pts) >= 4:
                nxt, st, err = cv2.calcOpticalFlowPyrLK(g0, g1, pts, None, winSize=(21, 21), maxLevel=3)
                ok = st.ravel() == 1
                if ok.sum() >= 4:
                    d = (nxt[ok] - pts[ok]).reshape(-1, 2)
                    dx, dy = np.median(d[:, 0]), np.median(d[:, 1])
                    b = [b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy]
                    pts = nxt[ok].reshape(-1, 1, 2)
                else: pts = None
            out[k][f] = list(b); prev = f
    return out
fw = run(list(range(f0 + 1, n + 1)))
bw = run(list(range(f0 - 1, 0, -1)))
res = {}
for k in init:
    d = {}
    for f in range(1, n + 1):
        b = fw[k].get(f) or bw[k].get(f)
        d[str(f)] = [round(v / S) for v in b]
    # light temporal smoothing (3-frame) so boxes glide like tracking software
    keys = sorted(d, key=int); arr = np.array([d[q] for q in keys], float)
    sm = arr.copy()
    for i in range(len(arr)): sm[i] = arr[max(0, i - 2):i + 3].mean(0)
    res[k] = {q: [int(v) for v in sm[i]] for i, q in enumerate(keys)}
dst = os.path.join(HERE, 'c', clip, 'boxes.json')
old = json.load(open(dst)) if os.path.exists(dst) else {}
old.update(res); json.dump(old, open(dst, 'w'))
# check sheet
cells = []
for f in range(1, n + 1, max(1, n // 10)):
    im = cv2.imread(fs[f - 1])
    for k in old:
        b = old[k].get(str(f))
        if b: cv2.rectangle(im, (b[0], b[1]), (b[2], b[3]), (0, 0, 255), 6); cv2.putText(im, k, (b[0], b[1] - 10), 0, 1.6, (0, 0, 255), 4)
    cv2.putText(im, 'f%d' % f, (30, 100), 0, 3, (255, 255, 255), 8)
    cells.append(cv2.resize(im, (324, 576), interpolation=cv2.INTER_AREA))
while len(cells) % 6: cells.append(np.zeros_like(cells[0]))
rows = [np.hstack(cells[i:i + 6]) for i in range(0, len(cells), 6)]
cv2.imwrite(os.path.join(HERE, 'c', clip, 'track.jpg'), np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 80])
print('tracked', clip, list(res), n)
