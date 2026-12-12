# Per-frame face detection (Haar) linked into short tracks -> c/CLIP/faces.json  (run with the OpenCV-4 venv)
#   detect.py CLIP [minNeighbors] [minsize]
import os, sys, json, glob
import numpy as np, cv2
HERE = os.path.dirname(os.path.abspath(__file__))
clip = sys.argv[1]; MN = int(sys.argv[2]) if len(sys.argv) > 2 else 4; MS = int(sys.argv[3]) if len(sys.argv) > 3 else 18
fs = sorted(glob.glob(os.path.join(HERE, 'c', clip, 'raw', '*.jpg'))); n = len(fs)
S = .5
cas = [cv2.CascadeClassifier(os.path.join(cv2.data.haarcascades, f)) for f in ('haarcascade_frontalface_alt2.xml', 'haarcascade_frontalface_default.xml')]
def iou(a, b):
    ix = max(0, min(a[2], b[2]) - max(a[0], b[0])); iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    i = ix * iy; u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i
    return i / u if u > 0 else 0
dets = []
for p in fs:
    g = cv2.cvtColor(cv2.resize(cv2.imread(p), None, fx=S, fy=S, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
    g = cv2.createCLAHE(2.0, (8, 8)).apply(g)
    found = []
    for c in cas:
        for (x, y, w, h) in c.detectMultiScale(g, 1.08, MN, minSize=(MS, MS)):
            b = [x / S, y / S, (x + w) / S, (y + h) / S]
            found.append(b)
    dets.append(found)
# dedupe within frame
for k, found in enumerate(dets):
    keep = []
    for b in sorted(found, key=lambda b: -(b[2] - b[0])):
        if all(iou(b, q) < .3 for q in keep): keep.append(b)
    dets[k] = keep
# link into tracks
tracks = []   # dict(id, boxes{f:b}, last, hits)
nid = 0
for f, found in enumerate(dets, 1):
    used = set()
    for t in tracks:
        if f - t['last'] > 6: continue
        lb = t['boxes'][t['last']]
        best, bi = 0, None
        for j, b in enumerate(found):
            if j in used: continue
            v = iou(lb, b)
            cx = abs((lb[0] + lb[2]) / 2 - (b[0] + b[2]) / 2) < (lb[2] - lb[0]) * .8 and abs((lb[1] + lb[3]) / 2 - (b[1] + b[3]) / 2) < (lb[3] - lb[1]) * .8
            if (v > best or (v == 0 and cx and best == 0)) and (v > .1 or cx): best, bi = max(v, 1e-3), j
        if bi is not None:
            used.add(bi); t['boxes'][f] = found[bi]; t['last'] = f; t['hits'] += 1
    for j, b in enumerate(found):
        if j not in used:
            tracks.append({'id': nid, 'boxes': {f: b}, 'last': f, 'hits': 1}); nid += 1
out = {str(f): [] for f in range(1, n + 1)}
kept = 0
for t in tracks:
    if t['hits'] < 6: continue
    kept += 1
    fsorted = sorted(t['boxes']); a, z = fsorted[0], fsorted[-1]
    arr = {}
    for f in range(a, min(n, z + 4) + 1):          # fill gaps by holding, hold 3 frames after loss
        prev = max(q for q in fsorted if q <= f); arr[f] = t['boxes'][prev]
    ks = sorted(arr); A = np.array([arr[q] for q in ks], float)
    for i, f in enumerate(ks):
        b = A[max(0, i - 2):i + 3].mean(0)
        out[str(f)].append([int(v) for v in b] + [t['id'], round(min(.99, .55 + t['hits'] / n), 2)])
json.dump(out, open(os.path.join(HERE, 'c', clip, 'faces.json'), 'w'))
cells = []
for f in range(1, n + 1, max(1, n // 12)):
    im = cv2.imread(fs[f - 1])
    for b in out[str(f)]: cv2.rectangle(im, (b[0], b[1]), (b[2], b[3]), (0, 0, 255), 5); cv2.putText(im, str(b[4]), (b[0], b[1] - 8), 0, 1.4, (0, 0, 255), 4)
    cv2.putText(im, 'f%d' % f, (30, 100), 0, 3, (255, 255, 255), 8)
    cells.append(cv2.resize(im, (270, 480), interpolation=cv2.INTER_AREA))
while len(cells) % 6: cells.append(np.zeros_like(cells[0]))
cv2.imwrite(os.path.join(HERE, 'c', clip, 'faces.jpg'), np.vstack([np.hstack(cells[i:i + 6]) for i in range(0, len(cells), 6)]), [cv2.IMWRITE_JPEG_QUALITY, 78])
print('faces', clip, 'tracks kept', kept, 'of', len(tracks))
