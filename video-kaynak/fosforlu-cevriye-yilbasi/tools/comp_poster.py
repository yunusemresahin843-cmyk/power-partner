# Poster compositor: procedural stage background -> back type (with phosphor glow) -> relit singer
# (light wrap + rim) -> legibility fade -> front type (soft shadow) -> bloom, vignette, grain.
import cv2, numpy as np, json, sys, os
A = json.loads(sys.argv[1])
W, H = A['W'], A['H']
OUT = A['out']
rng = np.random.default_rng(A.get('seed', 7))

def s2l(x): return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)
def l2s(x): x = np.clip(x, 0, None); return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)
def load_rgba8(p):
    im = cv2.imread(p, cv2.IMREAD_UNCHANGED).astype(np.float32) / 255.0
    return im[..., 2::-1].copy(), im[..., 3:4].copy()
def blur(x, s):
    if s <= 0: return x
    if x.ndim == 3 and x.shape[2] == 1:
        return cv2.GaussianBlur(x[..., 0], (0, 0), s, borderType=cv2.BORDER_REPLICATE)[..., None]
    return cv2.GaussianBlur(x, (0, 0), s, borderType=cv2.BORDER_REPLICATE)
def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)

yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
# ---- 1. background (linear light) ----
bgc = A.get('bg', {})
cx, cy = bgc.get('cx', W / 2), bgc.get('cy', H * 0.42)
r = np.sqrt(((xx - cx) / (W * 0.62)) ** 2 + ((yy - cy) / (H * 0.42)) ** 2)
inner = s2l(np.array(bgc.get('inner', [40, 26, 17]), np.float32) / 255)
outer = s2l(np.array(bgc.get('outer', [7, 5, 4]), np.float32) / 255)
k = np.exp(-(r ** 2) * 1.6)[..., None]
bg = outer + (inner - outer) * k
# haze: soft large-scale noise, stronger where light is
hz = rng.standard_normal((H // 16 + 2, W // 16 + 2)).astype(np.float32)
hz = cv2.resize(blur(hz, 1.2), (W, H), interpolation=cv2.INTER_CUBIC)
hz2 = cv2.resize(blur(rng.standard_normal((H // 5 + 2, W // 5 + 2)).astype(np.float32), 1.0), (W, H), interpolation=cv2.INTER_CUBIC)
bg = bg * (1 + (0.22 * hz + 0.08 * hz2)[..., None] * k)
comp = bg.copy()

# ---- 2. back layer (type behind the singer) ----
if A.get('back'):
    brgb, ba = load_rgba8(A['back'])
    blin = s2l(brgb)
    comp = comp * (1 - ba) + blin * ba
    gl = A.get('glow', [[10, 0.22], [34, 0.16], [110, 0.10]])
    src = blin * ba
    for s, g in gl:
        comp += blur(src, s) * g

# ---- 3. singer ----
if A.get('sila'):
    P = A['place']; s, fx, fy = P['s'], P['fx'], P['fy']; FCX, FCY = 722, 404
    raw = cv2.imread(A['sila'], cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535.0
    frgb = raw[..., 2::-1].copy(); fa = raw[..., 3:4].copy()
    # mild JPEG clean-up on the photo colours (edge-preserving), before resampling
    f8 = (np.clip(frgb, 0, 1) * 255).astype(np.uint8)
    f8 = cv2.fastNlMeansDenoisingColored(f8, None, A.get('dn', 3), A.get('dn', 3), 5, 15)
    frgb = f8.astype(np.float32) / 255.0
    interp = cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC
    sw, sh = int(round(frgb.shape[1] * s)), int(round(frgb.shape[0] * s))
    prem = cv2.resize(frgb * fa, (sw, sh), interpolation=interp)
    al = np.clip(cv2.resize(fa[..., 0], (sw, sh), interpolation=interp), 0, 1)[..., None]
    ox, oy = int(round(fx - FCX * s)), int(round(fy - FCY * s))
    canvas_p = np.zeros((H, W, 3), np.float32); canvas_a = np.zeros((H, W, 1), np.float32)
    x0, y0 = max(0, ox), max(0, oy); x1, y1 = min(W, ox + sw), min(H, oy + sh)
    canvas_p[y0:y1, x0:x1] = prem[y0 - oy:y1 - oy, x0 - ox:x1 - ox]
    canvas_a[y0:y1, x0:x1] = al[y0 - oy:y1 - oy, x0 - ox:x1 - ox]
    a = np.clip(canvas_a, 0, 1)
    if A.get('achoke'):  # tighten the wispy hair skirt (hair region only)
        lo_, hi_, ylim = A['achoke']
        aa = np.clip((a - lo_) / (hi_ - lo_), 0, 1)
        wy = (1 - smooth(ylim - 60, ylim + 60, yy))[..., None]
        a = a * (1 - wy) + aa * wy
    col = np.where(a > 1e-4, canvas_p / np.maximum(a, 1e-4), 0)
    col = np.clip(col, 0, 1)
    # grade in display space: contrast curve, warm, slight desat of the grey cast
    g = A.get('grade', {})
    lum = col @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    sat = g.get('sat', 1.02)
    col = lum[..., None] + (col - lum[..., None]) * sat
    con = g.get('con', 1.12); piv = g.get('piv', 0.42)
    col = np.clip((col - piv) * con + piv, 0, 1)
    col = col * np.array(g.get('tint', [1.03, 1.0, 0.94]), np.float32)
    if g.get('bw'):
        # monochrome with a red-filter bias (smooth skin), warm toned shadows/highlights
        m = np.clip(col @ np.array(g.get('bwmix', [0.42, 0.46, 0.12]), np.float32), 0, 1)
        bc = g.get('bwcon', 1.18); m = np.clip((m - 0.45) * bc + 0.45, 0, 1)
        sl = g.get('bwLift', 0.0)   # shadow recovery: lifts the darks (hair texture) without greying the mids
        if sl: m = m + sl * (1 - m) * np.exp(-m / 0.12) * np.sqrt(np.clip(m, 0, 1) * 8)
        sh_t = np.array(g.get('bwShadow', [1.0, 0.93, 0.86]), np.float32); hi_t = np.array(g.get('bwHigh', [1.0, 0.98, 0.94]), np.float32)
        tone = sh_t + (hi_t - sh_t) * m[..., None]
        col = col * (1 - g['bw']) + (m[..., None] * tone) * g['bw']
    lin = s2l(np.clip(col, 0, 1)) * g.get('exp', 0.92)
    # relight: top spotlight falloff down the body, slight side falloff
    rl = A.get('relight', {})
    v = 1 - (1 - rl.get('low', 0.45)) * smooth(rl.get('y0', 900), rl.get('y1', 1500), yy)
    hx = 1 - rl.get('side', 0.18) * smooth(120, 330, np.abs(xx - rl.get('cx', fx)))
    lin = lin * (v * hx)[..., None]
    # light wrap from what is behind her + rim
    behind = comp.copy()
    inner_edge = np.clip(a - blur(a, A.get('wrapR', 9)), 0, 1)
    wrap = blur(behind, A.get('wrapB', 16))
    lin = lin + wrap * inner_edge * A.get('wrap', 1.4)
    rimc = s2l(np.array(A.get('rimCol', [255, 205, 60]), np.float32) / 255)
    near27 = blur(comp - bg, 40).mean(axis=2, keepdims=True)
    rim = np.clip(a - blur(a, 3.5), 0, 1) * np.clip(near27 * 6, 0, 1)
    lin = lin + rim * rimc * A.get('rim', 0.55)
    comp = comp * (1 - a) + lin * a
    # legibility: let her lower body sink into the dark
    fd = A.get('fade', {})
    fdm = 1 - (1 - fd.get('to', 0.16)) * smooth(fd.get('y0', 1150), fd.get('y1', 1520), yy)
    comp = comp * (1 - a) + comp * a * fdm[..., None]

# ---- 4. scrim behind the info block ----
for sc in A.get('scrims', []):
    m = np.exp(-(((xx - sc['x']) / sc['rx']) ** 2 + ((yy - sc['y']) / sc['ry']) ** 2))
    comp = comp * (1 - sc['k'] * m)[..., None]

# ---- 5. front type with soft shadow ----
if A.get('front'):
    frgb2, fa2 = load_rgba8(A['front'])
    sh = blur(fa2, A.get('shB', 9)) * A.get('shK', 0.6)
    comp = comp * (1 - sh)
    flin = s2l(frgb2)
    comp = comp * (1 - fa2) + flin * fa2
    gl2 = A.get('glowF', [[8, 0.10], [30, 0.06]])
    ylw = flin * fa2 * (np.clip((frgb2[..., 0:1] - frgb2[..., 2:3]) * 1.6, 0, 1))  # only the yellow parts glow
    for s_, g_ in gl2:
        comp += blur(ylw, s_) * g_

# ---- 6. finishing ----
lum = comp @ np.array([0.2126, 0.7152, 0.0722], np.float32)
br = np.clip(lum - A.get('bthr', 0.55), 0, None)[..., None] * comp / np.maximum(lum[..., None], 1e-4)
for s_, g_ in A.get('bloom', [[6, 0.10], [22, 0.07], [70, 0.05]]):
    comp += blur(br, s_) * g_
vr = np.sqrt(((xx - W / 2) / (W * 0.75)) ** 2 + ((yy - H / 2) / (H * 0.68)) ** 2)
comp *= (1 - A.get('vig', 0.32) * smooth(0.55, 1.25, vr))[..., None]
out = l2s(comp)
gr = rng.standard_normal((H, W)).astype(np.float32)
gr = blur(gr, A.get('grainS', 0.65))
gr /= gr.std() + 1e-6
lo = out @ np.array([0.2126, 0.7152, 0.0722], np.float32)
amt = A.get('grain', 0.028) * (0.55 + 0.9 * lo * (1 - lo) * 4 / 1.6)
out = np.clip(out + (gr * amt)[..., None], 0, 1)
cv2.imwrite(OUT, (out[..., ::-1] * 255 + 0.5).astype(np.uint8))
print('wrote', OUT)
