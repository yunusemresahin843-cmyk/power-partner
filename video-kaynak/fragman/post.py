# CCTV look: barrel distortion, selective red (everything else desaturated + cold tint), source-res JPEG compression,
# upscale to 1080x1920, sharpening halos, sensor noise, vignette.   usage: post.py MODE IN_DIR OUT_DIR [opts]
import sys, os, glob, cv2, numpy as np

def barrel_maps(w, h, k=.07):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx, cy = (w - 1) / 2, (h - 1) / 2; R = np.hypot(cx, cy)
    nx, ny = (xx - cx) / R, (yy - cy) / R; r2 = nx * nx + ny * ny
    s = (1 + k * r2) / (1 + k)                 # corners map to corners (no black borders)
    return (cx + nx * s * R).astype(np.float32), (cy + ny * s * R).astype(np.float32)

_M = {}
def cctv(img, idx, keep_red=True, sat=.14, tint=(1.0, 1.04, .97), q=38, out_size=(1080, 1920), noise=.026, k=.07, red_boost=1.15, gamma=1.0, lift=0.):
    h, w = img.shape[:2]
    key = (w, h, k)
    if key not in _M: _M[key] = barrel_maps(w, h, k)
    mx, my = _M[key]
    img = cv2.remap(img, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    f = img.astype(np.float32) / 255.
    hsv = cv2.cvtColor(f, cv2.COLOR_BGR2HSV)          # H 0..360, S,V 0..1
    H, Sa, V = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    lum = f[..., 0] * .114 + f[..., 1] * .587 + f[..., 2] * .299
    gray = np.repeat(lum[..., None], 3, 2)
    des = gray + (f - gray) * sat
    des = des * np.array(tint[::-1], np.float32)[None, None, :]       # BGR order
    if keep_red:
        dh = np.minimum(np.abs(H), np.abs(360 - H))
        m = np.clip(1 - (dh - 10) / 14, 0, 1) * np.clip((Sa - .38) / .22, 0, 1) * np.clip((V - .03) / .05, 0, 1)
        m = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.0)[..., None]
        red = gray + (f - gray) * red_boost
        out = des * (1 - m) + red * m
    else:
        out = des
    out = np.clip((out + lift) / (1 + lift), 0, 1) ** gamma
    # source-resolution compression (CCTV stream)
    ok, enc = cv2.imencode('.jpg', (out * 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, q])
    out = cv2.imdecode(enc, cv2.IMREAD_COLOR).astype(np.float32) / 255.
    out = cv2.resize(out, out_size, interpolation=cv2.INTER_CUBIC)
    bl = cv2.GaussianBlur(out, (0, 0), 2.2); out = out + (out - bl) * .55             # cheap sharpening halos
    rng = np.random.default_rng(1000 + idx)
    n = rng.normal(0, noise, out.shape[:2]).astype(np.float32)
    n = cv2.GaussianBlur(n, (0, 0), .7) * 1.6
    out = out + n[..., None] * (.6 + .8 * (1 - np.clip(out.mean(2, keepdims=True) * 2, 0, 1)))
    cn = rng.normal(0, noise * .35, out.shape).astype(np.float32); out = out + cv2.GaussianBlur(cn, (0, 0), 1.5)
    H2, W2 = out.shape[:2]; yy, xx = np.mgrid[0:H2, 0:W2].astype(np.float32)
    vg = 1 - .38 * (((xx - W2 / 2) / (W2 / 2)) ** 2 * .6 + ((yy - H2 / 2) / (H2 / 2)) ** 2 * .5)
    out = out * vg[..., None]
    return np.clip(out * 255, 0, 255).astype(np.uint8)

def cine(img, idx, out_size=(1080, 1920), grain=.018, teal=.10):
    """cinematic close-up grade: teal shadows / warm highlights, grain, vignette."""
    f = img.astype(np.float32) / 255.
    f = cv2.resize(f, out_size, interpolation=cv2.INTER_CUBIC) if (f.shape[1], f.shape[0]) != out_size else f
    lum = f.mean(2, keepdims=True)
    sh = np.clip(1 - lum * 2.2, 0, 1); hi = np.clip(lum * 1.6 - .4, 0, 1)
    f = f + sh * np.array([teal, teal * .55, -teal * .3], np.float32) * .25 + hi * np.array([-.02, .0, .035], np.float32)
    f = np.clip(f, 0, 1) ** .95
    rng = np.random.default_rng(5000 + idx); g = rng.normal(0, grain, f.shape[:2]).astype(np.float32)
    f = f + cv2.GaussianBlur(g, (0, 0), .8)[..., None] * 1.4
    H2, W2 = f.shape[:2]; yy, xx = np.mgrid[0:H2, 0:W2].astype(np.float32)
    vg = 1 - .45 * (((xx - W2 / 2) / (W2 / 2)) ** 2 * .55 + ((yy - H2 / 2) / (H2 / 2)) ** 2 * .45)
    return np.clip(f * vg[..., None] * 255, 0, 255).astype(np.uint8)

if __name__ == '__main__':
    mode, src, dst = sys.argv[1:4]; opts = dict(a.split('=') for a in sys.argv[4:])
    os.makedirs(dst, exist_ok=True)
    files = sorted(glob.glob(os.path.join(src, '*.png')))
    for i, p in enumerate(files):
        o = os.path.join(dst, os.path.splitext(os.path.basename(p))[0] + '.jpg')
        if os.path.exists(o) and opts.get('force') != '1': continue
        img = cv2.imread(p, cv2.IMREAD_COLOR)
        if img is None: continue
        idx = int(''.join(c for c in os.path.basename(p) if c.isdigit()) or i)
        if mode == 'cctv': r = cctv(img, idx, keep_red=opts.get('red', '1') == '1', sat=float(opts.get('sat', .14)))
        elif mode == 'full': r = cctv(img, idx, keep_red=False, sat=float(opts.get('sat', .92)), tint=(1., 1., 1.), q=45, noise=.022, gamma=.97)
        else: r = cine(img, idx)
        cv2.imwrite(o, r, [cv2.IMWRITE_JPEG_QUALITY, 90])
    print('post', mode, len(files), '->', dst)
