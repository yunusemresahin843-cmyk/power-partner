# Minimal ray-cast renderer for textured 3D type in tracked footage: planes and cylindrical rings, mip-mapped.
# Conventions: camera X_c = R X_w + t, centre C = -R^T t; pixel (x,y) -> ray d_c = ((x-cx)/f, (y-cy)/f, 1).
import numpy as np, cv2, json
def s2l(x): return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4).astype(np.float32)
S2L8 = s2l(np.arange(256, dtype=np.float32) / 255.0)

def quat2R(q):
    w, x, y, z = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
def R2quat(R):
    t = np.trace(R)
    if t > 0:
        s = np.sqrt(t + 1) * 2; return np.array([0.25 * s, (R[2, 1] - R[1, 2]) / s, (R[0, 2] - R[2, 0]) / s, (R[1, 0] - R[0, 1]) / s])
    i = int(np.argmax(np.diag(R)))
    if i == 0:
        s = np.sqrt(1 + R[0, 0] - R[1, 1] - R[2, 2]) * 2; return np.array([(R[2, 1] - R[1, 2]) / s, 0.25 * s, (R[0, 1] + R[1, 0]) / s, (R[0, 2] + R[2, 0]) / s])
    if i == 1:
        s = np.sqrt(1 + R[1, 1] - R[0, 0] - R[2, 2]) * 2; return np.array([(R[0, 2] - R[2, 0]) / s, (R[0, 1] + R[1, 0]) / s, 0.25 * s, (R[1, 2] + R[2, 1]) / s])
    s = np.sqrt(1 + R[2, 2] - R[0, 0] - R[1, 1]) * 2; return np.array([(R[1, 0] - R[0, 1]) / s, (R[0, 2] + R[2, 0]) / s, (R[1, 2] + R[2, 1]) / s, 0.25 * s])
def slerp(q0, q1, u):
    q0 = q0 / np.linalg.norm(q0); q1 = q1 / np.linalg.norm(q1)
    d = float(np.dot(q0, q1))
    if d < 0: q1, d = -q1, -d
    if d > 0.9995: q = q0 + u * (q1 - q0); return q / np.linalg.norm(q)
    th = np.arccos(d); return (np.sin((1 - u) * th) * q0 + np.sin(u * th) * q1) / np.sin(th)

class Track:
    """camera path from a COLMAP solve (exact source times), interpolated: slerp rotation, Catmull-Rom centre."""
    def __init__(self, path, smooth_win=0):
        S = json.load(open(path)); fr = S['frames']
        self.T = np.array([d['t'] for d in fr]); self.Q = np.array([d['q'] for d in fr], float)
        for i in range(1, len(self.Q)):
            if np.dot(self.Q[i], self.Q[i - 1]) < 0: self.Q[i] = -self.Q[i]
        Rs = [quat2R(q) for q in self.Q]
        self.Cc = np.array([-R.T @ np.array(d['tvec']) for R, d in zip(Rs, fr)])
        if smooth_win > 1:   # light positional smoothing (keeps rotations exact)
            k = np.ones(smooth_win) / smooth_win; P = np.pad(self.Cc, ((smooth_win // 2, smooth_win // 2), (0, 0)), mode='edge')
            self.Cc = np.stack([np.convolve(P[:, i], k, 'valid') for i in range(3)], 1)[:len(self.T)]
        self.f, self.cx, self.cy = S['f'], S['cx'], S['cy']
        ys = np.array([R.T @ np.array([0, 1.0, 0]) for R in Rs]); xs = np.array([R.T @ np.array([1.0, 0, 0]) for R in Rs])
        ev, V = np.linalg.eigh(xs.T @ xs); self.up = V[:, 0]          # gimbal keeps roll ~0: up is orthogonal to every camera x axis
        if np.dot(self.up, -ys.mean(0)) < 0: self.up = -self.up
        self.pts = np.array(S['pts'])
    def at(self, s):
        T = self.T; s = float(np.clip(s, T[0], T[-1] - 1e-6))
        i = int(np.searchsorted(T, s, side='right') - 1); i = min(max(i, 0), len(T) - 2)
        u = (s - T[i]) / (T[i + 1] - T[i])
        R = quat2R(slerp(self.Q[i], self.Q[i + 1], u))
        p0, p1, p2, p3 = self.Cc[max(i - 1, 0)], self.Cc[i], self.Cc[i + 1], self.Cc[min(i + 2, len(T) - 1)]
        C = 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3)
        return R, C

class Tex:
    """premultiplied linear RGBA texture + mip pyramid; wrap=True pads columns circularly (ring strips)."""
    def __init__(self, img, wrap=False, gain=1.0, pad=8):
        if isinstance(img, str):
            im = cv2.imread(img, cv2.IMREAD_UNCHANGED)
            if im.dtype == np.uint16:
                a = im[..., 3:4].astype(np.float32) / 65535; rgb = s2l(im[..., 2::-1].astype(np.float32) / 65535)
            else:
                a = im[..., 3:4].astype(np.float32) / 255; rgb = S2L8[im[..., 2::-1]]
            img = np.concatenate([rgb * a * gain, a], -1).astype(np.float32)
        self.wrap = wrap; self.pad = pad if wrap else 0
        if wrap: img = np.concatenate([img[:, -pad:], img, img[:, :pad]], 1)
        self.W = img.shape[1] - 2 * self.pad; self.H = img.shape[0]
        self.pyr = [img]
        while min(self.pyr[-1].shape[:2]) > 8 and len(self.pyr) < 9: self.pyr.append(cv2.pyrDown(self.pyr[-1]))
    def sample(self, mx, my, valid=None):
        """mx,my: texel coords at level 0 (edge convention, unpadded). trilinear across two mip levels chosen per pixel."""
        dxx = np.diff(mx, axis=1, append=mx[:, -1:]); dxy = np.diff(my, axis=1, append=my[:, -1:])
        dyx = np.diff(mx, axis=0, append=mx[-1:, :]); dyy = np.diff(my, axis=0, append=my[-1:, :])
        if self.wrap:
            dxx = (dxx + self.W / 2) % self.W - self.W / 2; dyx = (dyx + self.W / 2) % self.W - self.W / 2
        rho = np.maximum(np.hypot(dxx, dxy), np.hypot(dyx, dyy))
        lev = np.clip(np.log2(np.maximum(rho, 1e-6)), 0, len(self.pyr) - 1.001)
        v = lev[valid] if valid is not None and valid.any() else lev
        L0 = min(int(np.floor(np.percentile(v, 25))), len(self.pyr) - 2)
        res = []
        for L in (L0, L0 + 1):
            sc = 0.5 ** L
            res.append(cv2.remap(self.pyr[L], ((mx + self.pad) * sc - 0.5).astype(np.float32), (my * sc - 0.5).astype(np.float32),
                                 cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0))
        w = np.clip(lev - L0, 0, 1)[..., None]
        return res[0] * (1 - w) + res[1] * w

def rays(R, f, cx, cy, x0, y0, x1, y1, zoom=1.0, W=1080, H=1920):
    xs = np.arange(x0, x1, dtype=np.float32) + 0.5; ys = np.arange(y0, y1, dtype=np.float32) + 0.5
    X, Y = np.meshgrid(xs, ys)
    fz = f * zoom
    d = np.stack([(X - W / 2) / fz + (W / 2 - cx) / f, (Y - H / 2) / fz + (H / 2 - cy) / f, np.ones_like(X)], -1)
    return d @ R    # == (R^T d)^T  : world directions, shape (h,w,3)

def proj(R, C, f, cx, cy, P, zoom=1.0, W=1080, H=1920):
    Xc = (np.atleast_2d(P) - C) @ R.T
    z = Xc[:, 2]; fz = f * zoom
    u = (Xc[:, 0] / np.maximum(z, 1e-6)) * fz + W / 2 + (cx - W / 2) * zoom
    v = (Xc[:, 1] / np.maximum(z, 1e-6)) * fz + H / 2 + (cy - H / 2) * zoom
    return u, v, z

def plane(cam, tex, P, U, V, w, h, W=1080, H=1920, backdim=0.45, near=0.05):
    """render a textured plane (centre P, unit right U, unit up V, size w x h). returns (rgba premult, bbox, mean depth) or None"""
    R, C, f, cx, cy, zoom = cam
    U = U / np.linalg.norm(U); V = V / np.linalg.norm(V); N = np.cross(U, V)
    cs = np.array([P + U * w / 2 * a + V * h / 2 * b for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    u, v, z = proj(R, C, f, cx, cy, cs, zoom, W, H)
    if np.all(z < near): return None
    if np.all(z > near):
        x0, x1 = int(max(0, np.floor(u.min()) - 2)), int(min(W, np.ceil(u.max()) + 2))
        y0, y1 = int(max(0, np.floor(v.min()) - 2)), int(min(H, np.ceil(v.max()) + 2))
    else: x0, y0, x1, y1 = 0, 0, W, H
    if x1 - x0 < 2 or y1 - y0 < 2: return None
    D = rays(R, f, cx, cy, x0, y0, x1, y1, zoom, W, H)
    den = D @ N; num = float(np.dot(P - C, N))
    with np.errstate(divide='ignore', invalid='ignore'): lam = num / den
    ok = (lam > near) & np.isfinite(lam)
    X = C + D * lam[..., None]
    a = ((X - P) @ U) / w + 0.5; b = 0.5 - ((X - P) @ V) / h
    mx = np.where(ok, a * tex.W, -10).astype(np.float32); my = np.where(ok, b * tex.H, -10).astype(np.float32)
    rgba = tex.sample(mx, my, ok)
    if backdim < 1 and num > 0:   # camera behind the plane (N = U x V faces the intended viewer): seen mirrored, dimmer
        rgba[..., :3] *= backdim
    vis = rgba[..., 3] > 0.02
    md = float(np.median(lam[vis])) if vis.any() else 0.0
    return rgba, (x0, y0, x1, y1), md

def ring(cam, tex, O, A, E1, r, s0, s1, theta0, units, W=1080, H=1920, which='both', inside_flip=False, backdim=0.42):
    """cylinder of radius r around axis O + s A (s in [s0,s1]); strip texture repeated `units` times; rotates by theta0.
    returns dict layer->(rgba, bbox) for 'front' (near hit) and 'back' (far hit)."""
    R, C, f, cx, cy, zoom = cam
    A = A / np.linalg.norm(A); E1 = E1 - A * np.dot(E1, A); E1 /= np.linalg.norm(E1); E2 = np.cross(A, E1)
    # screen bbox from sampled points on the band
    th = np.linspace(0, 2 * np.pi, 48, endpoint=False)
    pts = np.concatenate([O + A * s + r * (np.cos(th)[:, None] * E1 + np.sin(th)[:, None] * E2) for s in (s0, s1)])
    u, v, z = proj(R, C, f, cx, cy, pts, zoom, W, H)
    if np.all(z > 0.05):
        x0, x1 = int(max(0, np.floor(u.min()) - 2)), int(min(W, np.ceil(u.max()) + 2))
        y0, y1 = int(max(0, np.floor(v.min()) - 2)), int(min(H, np.ceil(v.max()) + 2))
    else: x0, y0, x1, y1 = 0, 0, W, H
    if x1 - x0 < 2 or y1 - y0 < 2: return {}
    D = rays(R, f, cx, cy, x0, y0, x1, y1, zoom, W, H)
    Dl = C - O
    Dp = D - (D @ A)[..., None] * A; Lp = Dl - np.dot(Dl, A) * A
    qa = np.sum(Dp * Dp, -1); qb = 2 * (Dp @ Lp); qc = float(np.dot(Lp, Lp) - r * r)
    disc = qb * qb - 4 * qa * qc
    okd = disc > 0; sq = np.sqrt(np.maximum(disc, 0))
    sm = 0.5 * (s0 + s1)
    # reference point where the type must read left-to-right: the near arc seen from outside, the arc ahead seen from inside
    if inside_flip:
        fw = R[2] - A * np.dot(R[2], A); hd = fw / (np.linalg.norm(fw) + 1e-9)
    else:
        hd = Lp / (np.linalg.norm(Lp) + 1e-9)
    P0 = O + A * sm + r * hd; Tg = np.cross(A, hd)
    ua, _, za = proj(R, C, f, cx, cy, np.array([P0, P0 + 0.01 * r * Tg]), zoom, W, H)
    sg = 1.0 if ua[1] > ua[0] else -1.0
    out = {}
    roots = (('front', (-qb - sq) / (2 * qa + 1e-12)), ('back', (-qb + sq) / (2 * qa + 1e-12)))
    for name, lam in roots:
        if which != 'both' and which != name: continue
        ok = okd & (lam > 0.05)
        X = C + D * lam[..., None]; rel = X - O
        s = rel @ A
        ok &= (s >= s0) & (s <= s1)
        if not ok.any(): continue
        ang = np.arctan2(rel @ E2, rel @ E1)
        uu = sg * ((ang - theta0) / (2 * np.pi)) * units
        mx = np.where(ok, (uu % 1.0) * tex.W, -10).astype(np.float32)
        my = np.where(ok, (s1 - s) / (s1 - s0) * tex.H, -10).astype(np.float32)
        rgba = tex.sample(mx, my, ok)
        if name == 'back': rgba[..., :3] *= backdim
        out[name] = (rgba, (x0, y0, x1, y1), float(np.median(lam[ok])))
    return out

def put(acc, rgba, bb, op=1.0):
    """premultiplied 'over' into an accumulation layer"""
    x0, y0, x1, y1 = bb
    dst = acc[y0:y1, x0:x1]
    dst[...] = rgba * op + dst * (1 - rgba[..., 3:4] * op)
