# Ingest the user's AI-generated clips for the trailer composite.
#   clips.py ingest NAME SRC KIND      KIND: cctv (selective-red CCTV look) | full (colour CCTV) | cine (film grade)
#   clips.py sheet NAME [STEP]         contact sheet with frame numbers + 100px grid, for box keyframes
#   clips.py boxes NAME KEYS [snap]    KEYS 'f:x0,y0,x1,y1;f:...' in raw 1080x1920 px; snap=1 refines with the red mask
#   clips.py data                      writes data.js (frame lists + boxes mapped through the CCTV barrel warp)
import os, sys, json, glob, math, subprocess
import numpy as np, cv2
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.path.insert(1, os.path.join(HERE, '..', 'cctv'))
import post
C = os.path.join(HERE, 'c')
W, H = 1080, 1920; SW, SH = 576, 1024; K = .07

def inv_barrel(x, y):
    """raw output-pixel point -> output pixel after the post barrel warp (warp is applied at source res)."""
    cx, cy = (SW - 1) / 2, (SH - 1) / 2; R = math.hypot(cx, cy)
    sx, sy = (x * SW / W - cx) / R, (y * SH / H - cy) / R; rs = math.hypot(sx, sy)
    rd = rs
    for _ in range(8):
        f = rd * (1 + K * rd * rd) / (1 + K) - rs; df = (1 + 3 * K * rd * rd) / (1 + K); rd -= f / df
    k = rd / rs if rs > 1e-9 else 1.
    return (cx + sx * k * R) * W / SW, (cy + sy * k * R) * H / SH

def ingest(name, src, kind):
    raw = os.path.join(C, name, 'raw'); out = os.path.join(C, name, 'img')
    for d in (raw, out): os.makedirs(d, exist_ok=True)
    for p in glob.glob(raw + '/*.jpg') + glob.glob(out + '/*.jpg'): os.remove(p)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-vf',
                    'fps=30,scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920',
                    '-q:v', '2', os.path.join(raw, '%04d.jpg')], check=True)
    fs = sorted(glob.glob(raw + '/*.jpg'))
    for i, p in enumerate(fs):
        img = cv2.imread(p)
        if kind == 'cine':
            r = post.cine(img, i)
        else:
            small = cv2.resize(img, (SW, SH), interpolation=cv2.INTER_AREA)
            if kind == 'cctv': r = post.cctv(small, i, gamma=float(os.environ.get('GAMMA', 1.0)))
            else: r = post.cctv(small, i, keep_red=False, sat=.92, tint=(1., 1., 1.), q=45, noise=.022, gamma=.97)
        cv2.imwrite(os.path.join(out, os.path.basename(p)), r, [cv2.IMWRITE_JPEG_QUALITY, 90])
    meta = {'kind': kind, 'n': len(fs), 'src': os.path.basename(src)}
    json.dump(meta, open(os.path.join(C, name, 'meta.json'), 'w'))
    print('ingest', name, kind, len(fs), 'frames')

def sheet(name, step=8):
    fs = sorted(glob.glob(os.path.join(C, name, 'raw', '*.jpg')))[::step]
    cells = []
    for p in fs:
        im = cv2.imread(p)
        for x in range(100, W, 100): cv2.line(im, (x, 0), (x, H), (0, 255, 255) if x % 500 == 0 else (0, 160, 160), 2 if x % 500 == 0 else 1)
        for y in range(100, H, 100): cv2.line(im, (0, y), (W, y), (0, 255, 255) if y % 500 == 0 else (0, 160, 160), 2 if y % 500 == 0 else 1)
        for x in range(0, W, 200): cv2.putText(im, str(x), (x + 4, 40), 0, 1.1, (0, 255, 0), 3)
        for y in range(200, H, 200): cv2.putText(im, str(y), (6, y - 8), 0, 1.1, (0, 255, 0), 3)
        f = int(os.path.basename(p)[:4])
        cv2.putText(im, 'f%d  %.2fs' % (f, (f - 1) / 30), (300, 120), 0, 2.4, (255, 255, 255), 6)
        cells.append(cv2.resize(im, (360, 640), interpolation=cv2.INTER_AREA))
    while len(cells) % 5: cells.append(np.zeros_like(cells[0]))
    rows = [np.hstack(cells[i:i + 5]) for i in range(0, len(cells), 5)]
    out = os.path.join(C, name, 'sheet.jpg')
    cv2.imwrite(out, np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 82]); print(out)

def red_box(img, near):
    """bbox of the red garment closest to `near` (x0,y0,x1,y1) or None."""
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    m = (((hsv[..., 0] < 9) | (hsv[..., 0] > 170)) & (hsv[..., 1] > 110) & (hsv[..., 2] > 40)).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    n, lab, st, cen = cv2.connectedComponentsWithStats(m)
    best, bd = None, 1e9
    nx, ny = (near[0] + near[2]) / 2, (near[1] + near[3]) / 2
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if a < 120: continue
        d = math.hypot(cen[i][0] - nx, cen[i][1] - ny)
        if d < bd and d < max(near[2] - near[0], near[3] - near[1]) * 1.2: best, bd = (x, y, x + w, y + h), d
    return best

def boxes(name, keys, snap=False):
    fs = sorted(glob.glob(os.path.join(C, name, 'raw', '*.jpg'))); n = len(fs)
    kf = {}
    for part in keys.split(';'):
        part = part.strip()
        if not part: continue
        f, b = part.split(':'); kf[int(f)] = [float(v) for v in b.split(',')]
    ks = sorted(kf)
    out = {}
    for f in range(ks[0], min(n, ks[-1]) + 1):
        j = max(i for i in range(len(ks)) if ks[i] <= f); a = ks[j]
        if f == a or j == len(ks) - 1: b = kf[a]
        else:
            c = ks[j + 1]; u = (f - a) / (c - a); u = u * u * (3 - 2 * u)
            b = [kf[a][q] + (kf[c][q] - kf[a][q]) * u for q in range(4)]
        if snap and kf[a][0] >= 0:
            img = cv2.imread(fs[f - 1]); rb = red_box(img, b)
            if rb:   # keep the keyframed body box, re-centre it horizontally on the red garment
                dx = (rb[0] + rb[2]) / 2 - (b[0] + b[2]) / 2
                b = [b[0] + dx * .7, b[1], b[2] + dx * .7, b[3]]
        out[f] = [round(v) for v in b]
    json.dump(out, open(os.path.join(C, name, 'box.json'), 'w'))
    # preview: every 6th frame with the box
    cells = []
    for f in list(out)[::6][:40]:
        im = cv2.imread(fs[f - 1]); x0, y0, x1, y1 = out[f]
        cv2.rectangle(im, (x0, y0), (x1, y1), (0, 0, 255), 5)
        cv2.putText(im, 'f%d' % f, (30, 90), 0, 2.4, (255, 255, 255), 6)
        cells.append(cv2.resize(im, (270, 480), interpolation=cv2.INTER_AREA))
    while len(cells) % 8: cells.append(np.zeros_like(cells[0]))
    rows = [np.hstack(cells[i:i + 8]) for i in range(0, len(cells), 8)]
    cv2.imwrite(os.path.join(C, name, 'boxcheck.jpg'), np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 80])
    print('boxes', name, len(out), '->', os.path.join(C, name, 'boxcheck.jpg'))

def data():
    D = {}
    for d in sorted(glob.glob(os.path.join(C, '*', 'meta.json'))):
        name = os.path.basename(os.path.dirname(d)); meta = json.load(open(d))
        e = {'n': meta['n'], 'kind': meta['kind'], 'box': {}}
        bj = os.path.join(C, name, 'box.json')
        if os.path.exists(bj):
            for f, b in json.load(open(bj)).items():
                if meta['kind'] == 'cine': e['box'][f] = b; continue
                x0, y0 = inv_barrel(b[0], b[1]); x1, y1 = inv_barrel(b[2], b[3])
                e['box'][f] = [round(x0), round(y0), round(x1), round(y1)]
        mp = (lambda b: b) if meta['kind'] == 'cine' else (lambda b: [round(v) for v in (inv_barrel(b[0], b[1]) + inv_barrel(b[2], b[3]))])
        fj = os.path.join(C, name, 'faces.json')
        if os.path.exists(fj):
            e['faces'] = {f: [mp(b[:4]) + b[4:] for b in L] for f, L in json.load(open(fj)).items()}
        mj = os.path.join(C, name, 'boxes.json')
        if os.path.exists(mj):
            e['bx'] = {k: {f: mp(b) for f, b in d.items()} for k, d in json.load(open(mj)).items()}
        D[name] = e
    open(os.path.join(HERE, 'clips.js'), 'w').write('window.CL=' + json.dumps(D, separators=(',', ':')) + ';\n')
    print('clips.js', {k: v['n'] for k, v in D.items()})

if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'ingest': ingest(sys.argv[2], sys.argv[3], sys.argv[4])
    elif cmd == 'sheet': sheet(sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 8)
    elif cmd == 'boxes': boxes(sys.argv[2], sys.argv[3], len(sys.argv) > 4 and sys.argv[4] == '1')
    elif cmd == 'data': data()
