# Artist poster-video compositor: live party footage (EDL, beat cuts) + 2027 back layer + artist cutout + front type.
# usage: pvcomp.py <cfg.json> <worker> <nworkers> [frame list csv]
import cv2, numpy as np, json, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import look
A = json.load(open(sys.argv[1])); WK, NW = int(sys.argv[2]), int(sys.argv[3])
only = [int(v) for v in sys.argv[4].split(',')] if len(sys.argv) > 4 else None
W, H, FPS, NF = 1080, A.get('H', 1920), A['fps'], A['frames']   # H 1350 = 4:5 feed version (plates are cropped)
LD, OD, FD = A['layers'], A['out'], A['framesdir']; os.makedirs(OD, exist_ok=True)
E = json.load(open(A['edl']))['shots']

def s2l(x): return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4).astype(np.float32)
LUT = (np.clip(np.where(np.linspace(0, 1, 65536) <= 0.0031308, np.linspace(0, 1, 65536) * 12.92,
       1.055 * np.power(np.linspace(0, 1, 65536), 1 / 2.4) - 0.055), 0, 1)).astype(np.float32)
def l2s(x): return LUT[(np.clip(x, 0, 1) * 65535 + 0.5).astype(np.uint16)]
S2L8 = s2l(np.arange(256, dtype=np.float32) / 255.0)
def blur(x, s):
    if s <= 0: return x
    one = x.ndim == 3 and x.shape[2] == 1
    src = x[..., 0] if one else x
    if s > 10:
        f = 4; sm = cv2.resize(src, (W // f, H // f), interpolation=cv2.INTER_AREA)
        sm = cv2.GaussianBlur(sm, (0, 0), s / f, borderType=cv2.BORDER_REPLICATE)
        r = cv2.resize(sm, (W, H), interpolation=cv2.INTER_LINEAR)
    else: r = cv2.GaussianBlur(src, (0, 0), s, borderType=cv2.BORDER_REPLICATE)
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
    return S2L8[im[..., 2::-1]], im[..., 3:4].astype(np.float32) / 255.0

yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
VIG = (1 - A['vig'] * smooth(0.55, 1.25, np.sqrt(((xx - W / 2) / (W * 0.75)) ** 2 + ((yy - H / 2) / (H * 0.68)) ** 2)))[..., None].astype(np.float32)
SP = A['scrim']   # piecewise-linear vertical darkening profile {y:[...], k:[...]}
SCR = (1 - np.interp(yy[:, :1], SP['y'], SP['k']).astype(np.float32))[..., None] * np.ones((1, W, 1), np.float32)

# ---------------- artist prepared once (graded B&W warm, relit, lower-body falloff) ----------------
P = A['artist']; s, fx, fy, FCX, FCY = P['s'], P['fx'], P['fy'], P['fcx'], P['fcy']
raw = cv2.imread(P['path'], cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535.0
frgb = raw[..., 2::-1].copy(); fa = raw[..., 3]
if P.get('dn', 0) > 0:
    f8 = cv2.fastNlMeansDenoisingColored((np.clip(frgb, 0, 1) * 255).astype(np.uint8), None, P['dn'], P['dn'], 5, 15)
    frgb = f8.astype(np.float32) / 255.0
sw, sh = int(round(frgb.shape[1] * s)), int(round(frgb.shape[0] * s))
prem = cv2.resize(frgb * fa[..., None], (sw, sh), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
al = np.clip(cv2.resize(fa, (sw, sh), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC), 0, 1)
ox, oy = int(round(fx - FCX * s)), int(round(fy - FCY * s))
cp = np.zeros((H, W, 3), np.float32); ca = np.zeros((H, W), np.float32)
x0, y0 = max(0, ox), max(0, oy); x1, y1 = min(W, ox + sw), min(H, oy + sh)
cp[y0:y1, x0:x1] = prem[y0 - oy:y1 - oy, x0 - ox:x1 - ox]; ca[y0:y1, x0:x1] = al[y0 - oy:y1 - oy, x0 - ox:x1 - ox]
col = np.clip(np.where(ca[..., None] > 1e-4, cp / np.maximum(ca[..., None], 1e-4), 0), 0, 1)
g = P['grade']
col = np.clip((col - 0.42) * g['con'] + 0.42, 0, 1)
m = np.clip(col @ np.array([0.42, 0.46, 0.12], np.float32), 0, 1)
m = np.clip((m - 0.45) * g['bwcon'] + 0.45, 0, 1)
sh_t = np.array(g['bwShadow'], np.float32); hi_t = np.array(g['bwHigh'], np.float32)
col = m[..., None] * (sh_t + (hi_t - sh_t) * m[..., None])
lin = s2l(np.clip(col, 0, 1)) * g['exp']
rl = P['relight']
v = 1 - (1 - rl['low']) * smooth(rl['y0'], rl['y1'], yy)
hx = 1 - rl['side'] * smooth(rl['sx0'], rl['sx1'], np.abs(xx - rl['cx']))
lin = lin * (v * hx)[..., None]
a = ca[..., None]
af = P['afade']   # alpha falloff near the cut edge of the photo (hidden by the bottom scrim)
a = a * (1 - smooth(af['y0'], af['y1'], yy))[..., None]
S_PREM = (lin * a).astype(np.float32); S_A = a.astype(np.float32)
del raw, frgb, prem, al, cp, ca, col, m, lin
RIMC = s2l(np.array(A['rimCol'], np.float32) / 255)
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)

# ---------------- footage ----------------
TIMES = {}
def shot_at(t):
    for sh_ in E:
        if sh_['t0'] - 1e-6 <= t < sh_['t1'] - 1e-6: return sh_
    return E[-1]
CACHE = {}
def frame(sid, i):
    k = (sid, i)
    if k not in CACHE:
        if len(CACHE) > 24: CACHE.pop(next(iter(CACHE)))
        im = cv2.imread(f'{FD}/{sid}/{i + 1:04d}.jpg', cv2.IMREAD_COLOR)
        CACHE[k] = im[..., ::-1].astype(np.float32) / 255.0
    return CACHE[k]
def plate(t):
    sh_ = shot_at(t); sid = sh_['id']
    if sid not in TIMES: TIMES[sid] = np.array(json.load(open(f'{FD}/{sid}/times.json'))['t'])
    ts = TIMES[sid]; sp = sh_.get('speed', 1.0)
    st = sh_['in'] + (t - sh_['t0']) * sp
    span = 0.5 * sp / FPS                          # 180 degree shutter in source time
    idx = np.where(np.abs(ts - st) <= span / 2 + 1e-6)[0]
    if len(idx) == 0: idx = [int(np.argmin(np.abs(ts - st)))]
    im = np.mean([frame(sid, int(i)) for i in idx], axis=0) if len(idx) > 1 else frame(sid, int(idx[0]))
    lk = dict(A['look']); lk.update(sh_.get('look', {}))
    im = look.grade_party(im, **lk)
    # per-shot framing: zoom (ease from z0 to z1 over the shot) + punch on the cut
    u = (t - sh_['t0']) / max(1e-3, sh_['t1'] - sh_['t0'])
    z = sh_.get('z0', 1.0) + (sh_.get('z1', 1.0) - sh_.get('z0', 1.0)) * u
    pu = sh_.get('punch', A.get('punch', 0.0)) * np.exp(-(t - sh_['t0']) / 0.16)
    z = z * (1 + pu)
    cxz, cyz = sh_.get('cx', W / 2), sh_.get('cy', H / 2)
    if abs(z - 1) > 1e-4 or sh_.get('dx', 0) or sh_.get('dy', 0):
        M = np.float32([[z, 0, cxz - z * cxz + sh_.get('dx', 0) * u], [0, z, cyz - z * cyz + sh_.get('dy', 0) * u]])
        im = cv2.warpAffine(im, M, (W, im.shape[0]), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    if im.shape[0] != H:                           # 4:5: vertical window into the 9:16 plate, optionally panned over the shot
        oy = A.get('plateOyShot', {}).get(sid, A.get('plateOy', (im.shape[0] - H) // 2))
        if isinstance(oy, list): oy = oy[0] + (oy[1] - oy[0]) * eIO(u)
        oy = int(round(min(max(oy, 0), im.shape[0] - H)))
        im = im[oy:oy + H]
    return s2l(im), sh_

DR = A['drop']; BEAT0, BEAT = A['beat0'], A['beat']
for f in (only if only is not None else range(WK, NF, NW)):
    if only is None and f % NW != WK: continue
    t = f / FPS
    outp = f'{OD}/{f:05d}.jpg'
    if os.path.exists(outp) and only is None: continue
    rng = np.random.default_rng(1000 + f)
    bg, sh_ = plate(t)
    if A['dof'] > 0: bg = blur(bg, A['dof'])
    # light envelope: room fades up, lights "strike" with the numerals, kick on the drop, flash on cuts
    up = sm1(A['fadeIn'][0], A['fadeIn'][1], t)
    strike = 1 + A['strikeK'] * np.exp(-max(0.0, t - 0.47) / 0.12) * (t >= 0.47)
    kick = float(np.exp(-(t - DR) / 0.22)) if t >= DR else 0.0
    cutf = float(np.exp(-(t - sh_['t0']) / 0.07)) if sh_['t0'] >= DR - 1e-3 else 0.0
    pre = 1 - A['preDip'] * sm1(DR - 0.55, DR - 0.05, t) * (t < DR)
    fo = 1 - sm1(NF / FPS - A['fadeOut'], NF / FPS - 0.02, t)
    bgk = up * strike * pre * (1 + A['kickBg'] * kick + A['cutFlash'] * cutf)
    comp = bg * SCR * A['bgExp'] * bgk
    blin, ba = load_layer(f'{LD}/back/{f:05d}.png')
    comp = comp * (1 - blur(ba, A['nShB']) * A['nShK'])     # soft occlusion behind the lit numerals
    comp = comp * (1 - ba) + blin * ba
    src = blin * ba
    for sg, gg in A['glow']: comp += blur(src, sg) * gg * (1 + 1.1 * kick)
    # artist: rises in with the light, slow push-in, punch on the drop
    Ein = sm1(A['artIn'][0], A['artIn'][1], t)
    if Ein > 0.001:
        bb = float(np.exp(-((t - BEAT0) % BEAT) / 0.11)) if t >= BEAT0 else 0.0     # tiny pulse on every beat after the drop
        kk = 1 + A['push'] * eIO((t - 1.0) / (NF / FPS - 1.0)) + A['punchArt'] * kick + A.get('beatArt', 0.0) * bb
        dyy = A['rise'] * (1 - eOut3((t - A['artIn'][0]) / 1.6))
        M = np.array([[kk, 0, fx - kk * fx], [0, kk, fy - kk * fy + dyy]], np.float32)
        sp = cv2.warpAffine(S_PREM, M, (W, H), flags=cv2.INTER_LINEAR, borderValue=0)
        sa = cv2.warpAffine(S_A[..., 0], M, (W, H), flags=cv2.INTER_LINEAR, borderValue=0)[..., None]
        sa = sa * min(1.0, Ein * 1.6)
        sp = sp * Ein * (1 + A['artKick'] * kick)
        inner_edge = np.clip(sa - blur(sa, A['wrapR']), 0, 1)
        sp = sp + blur(comp, A['wrapB']) * inner_edge * A['wrap']
        near = np.clip(blur(ba, 40) * 1.2 + A['rimBase'], 0, 1)
        sp = sp + np.clip(sa - blur(sa, 3.5), 0, 1) * near * RIMC * A['rim'] * (1 + kick)
        comp = comp * (1 - sa) + sp
    flin, fa2 = load_layer(f'{LD}/front/{f:05d}.png')
    comp = comp * (1 - blur(fa2, A['shB']) * A['shK'])
    comp = comp * (1 - fa2) + flin * fa2
    fs8 = np.clip((flin - flin[..., 2:3]) * 3.0, 0, 1)[..., 0:1]
    ylw = flin * fa2 * fs8
    for sg, gg in A['glowF']: comp += blur(ylw, sg) * gg * (1 + 0.6 * kick)
    lum = comp @ LUM
    br = np.clip(lum - A['bthr'], 0, None)[..., None] * comp / np.maximum(lum[..., None], 1e-4)
    for sg, gg in A['bloom']: comp += blur(br, sg) * gg
    comp *= VIG * fo
    out = l2s(comp)
    gr = cv2.GaussianBlur(rng.standard_normal((H, W)).astype(np.float32), (0, 0), A['grainS'])
    gr /= gr.std() + 1e-6
    lo = out @ LUM
    out = np.clip(out + (gr * (A['grain'] * (0.55 + 0.9 * lo * (1 - lo) * 2.5)))[..., None], 0, 1)
    cv2.imwrite(outp, (out[..., ::-1] * 255 + 0.5).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 96])
    if f % 40 == WK: print('w', WK, 'frame', f, flush=True)
print('worker', WK, 'done')
