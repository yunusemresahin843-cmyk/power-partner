# Compositor for the Liverpool Concert promo (pro cut).
# footage (graded, time-remapped, lens/camera fx)  +  graphics layer (browser-rendered RGBA)  ->  finishing  ->  frames
import sys, os, json, math
import numpy as np, cv2
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import fx, remap

ROOT = '/tmp/claude-0/s/508744731057/scratchpad/pro'
D = json.load(open(os.path.join(HERE, 'edl.json')))
P, FPS = D['P'], D['FPS']
NF = int(round(D['DUR'] * FPS))
W, H = 1080, 1920
cv2.setNumThreads(1)

def B(b): return b * P
def clamp(x, a=0.0, b=1.0): return min(b, max(a, x))
def smooth(u): u = clamp(u); return u * u * (3 - 2 * u)
def e_out(u): u = clamp(u); return 1 - (1 - u) ** 5
def e_in(u): u = clamp(u); return u ** 3
def e_expo(u): u = clamp(u); return 1.0 if u >= 1 else 1 - 2 ** (-10 * u)

def keys(ks, b):
    return float(np.interp(b, [k[0] for k in ks], [k[1] for k in ks]))

# ------------------------------------------------------------------ source frames
class Shot:
    def __init__(self, s):
        self.s = s
        self.dir = os.path.join(ROOT, 'frames', s['id'])
        self.times = np.array(json.load(open(os.path.join(self.dir, 'times.json')))['t'])
        self.cache = {}
    def graded(self, i):
        i = int(clamp(i, 0, len(self.times) - 1))
        if i in self.cache: return self.cache[i]
        im = fx.to_f(cv2.imread(os.path.join(self.dir, '%04d.jpg' % (i + 1))))
        s = self.s
        if s.get('grade') == 'red': g = fx.grade_red(im, keep=0.20, exposure=s.get('exp', 1.0) * 1.15)
        else: g = fx.grade_house2(im, exposure=s.get('exp', 1.0), sat=s.get('sat', 0.95))
        if len(self.cache) > 8: self.cache.pop(next(iter(self.cache)))
        self.cache[i] = g
        return g
    def at(self, tsrc, speed):
        x = float(np.interp(tsrc, self.times, np.arange(len(self.times))))
        def one(x):
            i0 = int(math.floor(x)); f = x - i0
            a = self.graded(i0)
            if f < 0.02 or i0 + 1 >= len(self.times): return a
            if f > 0.98: return self.graded(i0 + 1)
            return a * (1 - f) + self.graded(i0 + 1) * f
        if speed >= 1.35:   # shutter: average along the motion
            return 0.5 * (one(x) + one(x - 0.5 * speed))
        return one(x)

SHOTS = [Shot(s) for s in D['shots']]
def shot_at(t):
    for s in SHOTS:
        if s.s['t0'] - 1e-6 <= t < s.s['t1'] - 1e-6: return s
    return SHOTS[-1]

# ------------------------------------------------------------------ lens / camera
_DISK = {}
def disk(r):
    r = max(1, int(round(r)))
    if r not in _DISK:
        k = np.zeros((2 * r + 1, 2 * r + 1), np.float32)
        cv2.circle(k, (r, r), r, 1.0, -1, lineType=cv2.LINE_AA)
        _DISK[r] = k / k.sum()
    return _DISK[r]

def defocus(img, r):
    """lens blur with bokeh: work at half res in a linear-ish space, boost highlights so lights become discs"""
    if r < 0.6: return img
    sm = cv2.resize(img, (W // 2, H // 2), interpolation=cv2.INTER_AREA)
    lin = sm ** 2.2
    l = fx.luma(lin)[..., None]
    lin = lin * (1 + 5.0 * np.clip((l - 0.35) / 0.65, 0, 1) ** 2)
    rr = r / 2
    if rr < 1.2: bl = cv2.GaussianBlur(lin, (0, 0), max(0.5, rr * 0.7))
    else: bl = cv2.filter2D(lin, -1, disk(rr), borderType=cv2.BORDER_REFLECT)
    out = np.clip(bl, 0, None)
    out = out / (1 + 0.15 * out)            # soft shoulder for boosted highlights
    out = np.clip(out, 0, 1) ** (1 / 2.2)
    return cv2.resize(out, (W, H), interpolation=cv2.INTER_CUBIC)

def flash(img, k):
    if k <= 0.003: return img
    return 1 - (1 - np.clip(img, 0, 1)) ** (1 + 2.2 * k)

def affine(img, scale, dx=0.0, dy=0.0, rot=0.0, border=cv2.BORDER_REFLECT):
    if abs(scale - 1) < 1e-4 and abs(dx) < 0.01 and abs(dy) < 0.01 and abs(rot) < 1e-4: return img
    M = cv2.getRotationMatrix2D((W / 2, H / 2), rot, scale)
    M[0, 2] += dx; M[1, 2] += dy
    return cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=border)

def shake_xy(t, t0, amp, seed):
    """decaying hand-held impact: sum of a few sines with random phases"""
    u = t - t0
    if u < 0 or u > 0.7 or amp <= 0: return 0.0, 0.0, 0.0
    env = amp * math.exp(-u / 0.16) * (1 - math.exp(-u / 0.008))
    rs = np.random.RandomState(seed)
    ph = rs.rand(6) * 6.283
    x = math.sin(u * 2 * math.pi * 13 + ph[0]) + 0.5 * math.sin(u * 2 * math.pi * 23 + ph[1])
    y = math.sin(u * 2 * math.pi * 11 + ph[2]) + 0.5 * math.sin(u * 2 * math.pi * 29 + ph[3])
    r = math.sin(u * 2 * math.pi * 7 + ph[4])
    return 16 * env * x, 20 * env * y, 0.35 * env * r

def vblur(img, L):
    """vertical motion blur of length L px (box), done at quarter res when long"""
    if L < 1.5: return img
    if L < 24:
        k = np.ones((int(L) | 1, 1), np.float32) / (int(L) | 1)
        return cv2.filter2D(img, -1, k, borderType=cv2.BORDER_REPLICATE)
    sm = cv2.resize(img, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
    n = max(3, int(L / 4) | 1)
    sm = cv2.filter2D(sm, -1, np.ones((n, 1), np.float32) / n, borderType=cv2.BORDER_REPLICATE)
    return cv2.resize(sm, (W, H), interpolation=cv2.INTER_LINEAR)

def zoomblur(img, amount, n=7):
    """radial blur: average of n scaled copies up to (1+amount)"""
    if amount < 0.004: return img
    acc = np.zeros_like(img)
    for i in range(n):
        acc += affine(img, 1 + amount * i / (n - 1))
    return acc / n

# ------------------------------------------------------------------ footage for one shot at time t
def footage(sh, t, extra_scale=1.0):
    s = sh.s; b = t / P
    spd = remap.speed_at(s, b)
    tsrc = remap.src_time(s, t, P)
    img = sh.at(tsrc, spd)
    # defocus
    if 'dof' in s: img = defocus(img, keys(s['dof'], b))
    # flashes
    fk = 0.0
    if s.get('flash'): fk += s['flash'] * math.exp(-max(0, t - s['t0']) / 0.075)
    for (fb, a) in s.get('flash_at', []):
        if t >= B(fb): fk += a * math.exp(-(t - B(fb)) / 0.075)
    img = flash(img, fk)
    # camera: slow push + punch
    z0, z1 = s.get('zoom', (1.06, 1.06))
    u = (t - s['t0']) / max(1e-6, s['t1'] - s['t0'])
    sc = z0 + (z1 - z0) * (0.5 - 0.5 * math.cos(math.pi * clamp(u)))
    if s.get('punch'): sc *= 1 + s['punch'] * (1 - e_expo((t - s['t0']) / 0.42))
    sc *= extra_scale
    img = affine(img, sc, 0, s.get('dy', 0))
    return img, fk

# ------------------------------------------------------------------ graphics layer
def gfx(f):
    p = os.path.join(ROOT, 'gfx', '%05d.png' % f)
    g = cv2.imread(p, cv2.IMREAD_UNCHANGED)
    if g is None: return None, None
    a = g[..., 3:4].astype(np.float32) / 255.0
    rgb = cv2.cvtColor(g[..., :3], cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
    return rgb, a

def shot_shake(t):
    dx = dy = rot = 0.0
    for k, s in enumerate(SHOTS):
        ss = s.s
        if ss.get('shake'):
            x, y, r = shake_xy(t, ss['t0'], ss['shake'], 100 + k); dx += x; dy += y; rot += r
        for j, (sb, a) in enumerate(ss.get('shake_at', [])):
            x, y, r = shake_xy(t, B(sb), a, 300 + 7 * k + j); dx += x; dy += y; rot += r
    # end hit
    x, y, r = shake_xy(t, B(72), 0.45, 999); dx += x; dy += y; rot += r
    return dx, dy, rot

# ------------------------------------------------------------------ one output frame
def bed(sh, t):
    """graded, lens-finished footage for shot sh at time t (no graphics)"""
    img, fk = footage(sh, t)
    # zoom-through into the drop (b8): outgoing strobe shot pushes in hard with radial blur
    if B(8) - 0.14 <= t < B(8):
        u = (t - (B(8) - 0.14)) / 0.14
        img = zoomblur(affine(img, 1 + 0.45 * e_in(u)), 0.18 * e_in(u))
        img = flash(img, 1.2 * e_in(u))
    # dip into the break (b36): energy drops out
    if B(36) - 0.10 <= t < B(36) + 0.25:
        u = (t - (B(36) - 0.10)) / 0.35
        img = img * (1 - 0.8 * math.sin(math.pi * clamp(u)) ** 0.7)
    # blur-dip into the final (b60): outgoing shot defocuses and darkens, crossfade to the red bed
    if B(60) - 0.30 <= t < B(60):
        u = (t - (B(60) - 0.30)) / 0.30
        img = defocus(img, 22 * smooth(u)) * (1 - 0.35 * smooth(u))
        nxt, _ = footage(SHOTS[-1], B(60) + 1e-3)
        a = smooth((u - 0.35) / 0.65)
        img = img * (1 - a) + nxt * a
    endk = 0.0
    if t >= B(72):
        endk = math.exp(-(t - B(72)) / 0.22)
        img = flash(img, 0.55 * endk)
    img = fx.bloom(img, thr=0.70, strength=0.42 + 0.3 * min(1, fk), tint=(1.0, 0.52, 0.42))
    img = fx.vignette(img, 0.42)
    return img, endk

def with_gfx(img, f, t):
    g, a = gfx(f)
    dx, dy, rot = shot_shake(t)
    img = affine(img, 1.0 + 0.012 * (abs(dx) + abs(dy)) / 30, dx, dy, rot)
    if g is None: return img
    if abs(dx) + abs(dy) > 0.05:
        g = affine(g, 1.0, dx * 0.6, dy * 0.6, rot * 0.6, border=cv2.BORDER_CONSTANT)
        a = affine(a, 1.0, dx * 0.6, dy * 0.6, rot * 0.6, border=cv2.BORDER_CONSTANT)
        if a.ndim == 2: a = a[..., None]
    sm = cv2.resize(a, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
    sm = cv2.GaussianBlur(sm, (0, 0), 9)
    if sm.ndim == 2: sm = sm[..., None]
    sh_m = cv2.resize(sm, (W, H), interpolation=cv2.INTER_LINEAR)
    if sh_m.ndim == 2: sh_m = sh_m[..., None]
    img = img * (1 - 0.55 * np.clip(sh_m * 1.6, 0, 1))
    return img * (1 - a) + g * a

def shift_c(img, dy):
    M = np.float32([[1, 0, 0], [0, 1, dy]])
    return cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)

def render(f):
    t = f / FPS
    sh = shot_at(t)
    base, endk = bed(sh, t)
    img = with_gfx(base, f, t)
    # whip pan: the two shots ride one vertical strip, motion-blurred by the strip speed
    for tr in D['tr']:
        if tr['kind'] != 'whip': continue
        tc, d = tr['t'], tr['dur']
        if not (tc - d / 2 <= t < tc + d / 2): continue
        u = (t - (tc - d / 2)) / d
        e = 4 * u ** 3 if u < 0.5 else 1 - (-2 * u + 2) ** 3 / 2
        de = (12 * u ** 2 if u < 0.5 else 3 * (-2 * u + 2) ** 2) / d     # d(ease)/dt
        y = -H * e; v = H * de / 60.0
        if t < tc:
            top = img; bot, _ = bed(shot_at(tc + 1e-3), tc + 1e-3)
        else:
            top, _ = bed(shot_at(tc - 1.0 / FPS), tc - 1.0 / FPS); bot = img
        strip = shift_c(top, y) + shift_c(bot, y + H)
        img = vblur(strip, v)
        img = flash(img, 0.28 * math.sin(math.pi * u) ** 2)
    # global finishing: gentle bloom that also catches the type and bulbs, grain, CA, fades
    img = fx.bloom(img, thr=0.80, strength=0.16 + 0.25 * endk, tint=(1.0, 0.62, 0.5), sigmas=(4, 14))
    img = fx.chroma_ab(img, 1.3)
    img = fx.grain(img, f, amount=0.024, size=1.25)
    if t < 0.12: img = img * (t / 0.12)
    tend = D['DUR']
    if t > tend - 0.45: img = img * clamp((tend - t) / 0.45) ** 1.5
    return img

def run(f0, f1, out):
    os.makedirs(out, exist_ok=True)
    for f in range(f0, f1):
        img = render(f)
        cv2.imwrite(os.path.join(out, '%05d.jpg' % f), cv2.cvtColor(fx.to_u8(img), cv2.COLOR_RGB2BGR),
                    [cv2.IMWRITE_JPEG_QUALITY, 96])
        if f % 25 == 0: print('frame', f, flush=True)

if __name__ == '__main__':
    if sys.argv[1] == 'frames':
        out = sys.argv[2]
        for f in [int(x) for x in sys.argv[3].split(',')]:
            img = render(f)
            cv2.imwrite(os.path.join(out, 'c_%05d.jpg' % f), cv2.cvtColor(fx.to_u8(img), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 92])
    else:
        run(int(sys.argv[2]), int(sys.argv[3]), sys.argv[4])
