# Per-frame compositor for the animated story. Same look as comp_poster.py, precomputed + fast blurs.
# usage: comp_anim.py <cfg json> <layers dir> <out dir> <worker> <nworkers>
import cv2, numpy as np, json, sys, os
A = json.load(open(sys.argv[1])); LD, OD = sys.argv[2], sys.argv[3]
WK, NW = int(sys.argv[4]), int(sys.argv[5])
W, H, FPS, NF = A['W'], A['H'], A['fps'], A['frames']
os.makedirs(OD, exist_ok=True)

def s2l(x): return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4).astype(np.float32)
LUT = (np.clip(np.where(np.linspace(0, 1, 65536) <= 0.0031308, np.linspace(0, 1, 65536) * 12.92,
       1.055 * np.power(np.linspace(0, 1, 65536), 1 / 2.4) - 0.055), 0, 1)).astype(np.float32)
def l2s(x): return LUT[(np.clip(x, 0, 1) * 65535 + 0.5).astype(np.uint16)]
S2L8 = s2l(np.arange(256, dtype=np.float32) / 255.0)
def blur(x, s):
    if s <= 0: return x
    one = x.ndim == 3 and x.shape[2] == 1
    src = x[..., 0] if one else x
    if s > 10:  # wide glows: blur at quarter resolution
        f = 4
        sm = cv2.resize(src, (W // f, H // f), interpolation=cv2.INTER_AREA)
        sm = cv2.GaussianBlur(sm, (0, 0), s / f, borderType=cv2.BORDER_REPLICATE)
        r = cv2.resize(sm, (W, H), interpolation=cv2.INTER_LINEAR)
    else:
        r = cv2.GaussianBlur(src, (0, 0), s, borderType=cv2.BORDER_REPLICATE)
    return r[..., None] if one else r
def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)
def sm1(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t)
def eIO(u):
    u = min(1.0, max(0.0, u)); return 4 * u ** 3 if u < .5 else 1 - (-2 * u + 2) ** 3 / 2
def eOut3(u):
    u = min(1.0, max(0.0, u)); return 1 - (1 - u) ** 3
def load_layer(p):
    im = cv2.imread(p, cv2.IMREAD_UNCHANGED)
    a = im[..., 3:4].astype(np.float32) / 255.0
    lin = S2L8[im[..., 2::-1]]
    return lin, a

yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
rng0 = np.random.default_rng(11)
# ---- background base + haze texture (drifts slowly) ----
bgc = A['bg']
r = np.sqrt(((xx - bgc['cx']) / (W * 0.62)) ** 2 + ((yy - bgc['cy']) / (H * 0.42)) ** 2)
inner = s2l(np.array(bgc['inner'], np.float32) / 255); outer = s2l(np.array(bgc['outer'], np.float32) / 255)
K = np.exp(-(r ** 2) * 1.6)[..., None].astype(np.float32)
BG0 = (outer + (inner - outer) * K).astype(np.float32)
HZ = cv2.resize(cv2.GaussianBlur(rng0.standard_normal((H // 16 + 40, W // 16 + 40)).astype(np.float32), (0, 0), 1.2),
                ((W // 16 + 40) * 16, (H // 16 + 40) * 16), interpolation=cv2.INTER_CUBIC)
HZ2 = cv2.resize(cv2.GaussianBlur(rng0.standard_normal((H // 5 + 2, W // 5 + 2)).astype(np.float32), (0, 0), 1.0), (W, H), interpolation=cv2.INTER_CUBIC)
VIG = (1 - A['vig'] * smooth(0.55, 1.25, np.sqrt(((xx - W / 2) / (W * 0.75)) ** 2 + ((yy - H / 2) / (H * 0.68)) ** 2)))[..., None].astype(np.float32)
SC = A['scrim']; SCM = np.exp(-(((xx - SC['x']) / SC['rx']) ** 2 + ((yy - SC['y']) / SC['ry']) ** 2))[..., None].astype(np.float32)

# ---- singer, prepared once at its base placement (graded, relit, legibility fade) ----
P = A['place']; s, fx, fy = P['s'], P['fx'], P['fy']; FCX, FCY = 722, 404
raw = cv2.imread(A['sila'], cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535.0
frgb = raw[..., 2::-1].copy(); fa = raw[..., 3]
f8 = cv2.fastNlMeansDenoisingColored((np.clip(frgb, 0, 1) * 255).astype(np.uint8), None, A['dn'], A['dn'], 5, 15)
frgb = f8.astype(np.float32) / 255.0
sw, sh = int(round(frgb.shape[1] * s)), int(round(frgb.shape[0] * s))
prem = cv2.resize(frgb * fa[..., None], (sw, sh), interpolation=cv2.INTER_CUBIC)
al = np.clip(cv2.resize(fa, (sw, sh), interpolation=cv2.INTER_CUBIC), 0, 1)
ox, oy = int(round(fx - FCX * s)), int(round(fy - FCY * s))
cp = np.zeros((H, W, 3), np.float32); ca = np.zeros((H, W), np.float32)
x0, y0 = max(0, ox), max(0, oy); x1, y1 = min(W, ox + sw), min(H, oy + sh)
cp[y0:y1, x0:x1] = prem[y0 - oy:y1 - oy, x0 - ox:x1 - ox]; ca[y0:y1, x0:x1] = al[y0 - oy:y1 - oy, x0 - ox:x1 - ox]
a = ca[..., None]
lo_, hi_, ylim = A['achoke']
aa = np.clip((a - lo_) / (hi_ - lo_), 0, 1); wy = (1 - smooth(ylim - 60, ylim + 60, yy))[..., None]
a = a * (1 - wy) + aa * wy
col = np.clip(np.where(a > 1e-4, cp / np.maximum(ca[..., None], 1e-4), 0), 0, 1)
g = A['grade']
con = g['con']; col = np.clip((col - 0.42) * con + 0.42, 0, 1)
m = np.clip(col @ np.array([0.42, 0.46, 0.12], np.float32), 0, 1)
m = np.clip((m - 0.45) * g['bwcon'] + 0.45, 0, 1)
sh_t = np.array(g['bwShadow'], np.float32); hi_t = np.array(g['bwHigh'], np.float32)
col = m[..., None] * (sh_t + (hi_t - sh_t) * m[..., None])
lin = s2l(np.clip(col, 0, 1)) * g['exp']
rl = A['relight']
v = 1 - (1 - rl['low']) * smooth(rl['y0'], rl['y1'], yy)
hx = 1 - rl['side'] * smooth(120, 330, np.abs(xx - rl['cx']))
lin = lin * (v * hx)[..., None]
fd = A['fade']; lin = lin * (1 - (1 - fd['to']) * smooth(fd['y0'], fd['y1'], yy))[..., None]
S_PREM = (lin * a).astype(np.float32); S_A = a.astype(np.float32)
del raw, frgb, f8, prem, al, cp, ca, col, m, lin
RIMC = s2l(np.array(A['rimCol'], np.float32) / 255)
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)

for f in range(WK, NF, NW):
    t = f / FPS
    outp = f'{OD}/{f:05d}.jpg'
    if os.path.exists(outp): continue
    rng = np.random.default_rng(1000 + f)
    # background with drifting haze, brightening as the numerals strike
    bgk = 0.25 + 0.75 * sm1(0.45, 1.45, t)
    kick = float(np.exp(-(t - A['tDrop']) / 0.22)) if t >= A['tDrop'] else 0.0      # light hit on the drop
    pulse = float(np.exp(-((t - A['beat0']) % A['beat']) / 0.14)) if A['beat0'] <= t < 9.95 else 0.0
    dip = sm1(9.94, 10.08, t) * (1 - sm1(10.3, 11.2, t))                              # lights out, then the room comes back
    bgk *= (1 + 0.10 * pulse) * (1 - 0.35 * dip)
    dx, dy = int(t * 9) % 320, int(t * 5) % 320
    hz = HZ[dy:dy + H, dx:dx + W]
    bg = BG0 * (1 + (0.22 * hz + 0.08 * HZ2)[..., None] * K) * bgk
    comp = bg.copy()
    blin, ba = load_layer(f'{LD}/back/{f:05d}.png')
    comp = comp * (1 - ba) + blin * ba
    src = blin * ba
    for sg, gg in A['glow']:
        comp += blur(src, sg) * gg * (1 + 1.1 * kick)
    # singer: silhouette first, then the front light comes up; push-in; exits with the numerals
    E = sm1(1.0, 2.1, t) * (1 - sm1(9.96, 10.1, t))
    Aout = 1 - sm1(10.1, 10.7, t)
    if Aout > 0.001:
        kk = 1 + 0.03 * eIO((t - 1.0) / 8.8)
        dyy = 22 * (1 - eOut3((t - 0.8) / 1.6))
        M = np.array([[kk, 0, fx - kk * fx], [0, kk, fy - kk * fy + dyy]], np.float32)
        sp = cv2.warpAffine(S_PREM, M, (W, H), flags=cv2.INTER_LINEAR, borderValue=0)
        sa = cv2.warpAffine(S_A[..., 0], M, (W, H), flags=cv2.INTER_LINEAR, borderValue=0)[..., None]
        sa = sa * Aout
        sp = sp * E * Aout
        inner_edge = np.clip(sa - blur(sa, A['wrapR']), 0, 1)
        sp = sp + blur(comp, A['wrapB']) * inner_edge * A['wrap']
        near = np.clip(blur(ba, 40) * 1.2, 0, 1)
        sp = sp + np.clip(sa - blur(sa, 3.5), 0, 1) * near * RIMC * A['rim']
        comp = comp * (1 - sa) + sp
    # scrim behind the info block (main page only)
    sk = SC['k'] * (1 - sm1(9.8, 10.4, t))
    comp = comp * (1 - sk * SCM)
    # front type
    flin, fa2 = load_layer(f'{LD}/front/{f:05d}.png')
    comp = comp * (1 - blur(fa2, A['shB']) * A['shK'])
    comp = comp * (1 - fa2) + flin * fa2
    fs8 = np.clip((flin - flin[..., 2:3]) * 3.0, 0, 1)[..., 0:1]  # yellow-ish parts
    ylw = flin * fa2 * fs8
    for sg, gg in A['glowF']:
        comp += blur(ylw, sg) * gg * (1 + 0.6 * kick)
    comp *= 1 + 0.05 * kick
    # finishing
    lum = comp @ LUM
    br = np.clip(lum - A['bthr'], 0, None)[..., None] * comp / np.maximum(lum[..., None], 1e-4)
    for sg, gg in A['bloom']:
        comp += blur(br, sg) * gg
    comp *= VIG
    out = l2s(comp)
    gr = cv2.GaussianBlur(rng.standard_normal((H, W)).astype(np.float32), (0, 0), A['grainS'])
    gr /= gr.std() + 1e-6
    lo = out @ LUM
    out = np.clip(out + (gr * (A['grain'] * (0.55 + 0.9 * lo * (1 - lo) * 2.5)))[..., None], 0, 1)
    cv2.imwrite(outp, (out[..., ::-1] * 255 + 0.5).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 97])
    if f % 40 == WK: print('w', WK, 'frame', f, flush=True)
print('worker', WK, 'done')
