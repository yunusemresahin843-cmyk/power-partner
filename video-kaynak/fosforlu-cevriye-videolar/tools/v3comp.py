# Video 3 compositor: a drone-like flight through the venue (real tracked footage) with 3D type locked into the
# scene, orbit rings around the camera and around the artists, and a tracked end card.
# usage: v3comp.py <worker> <nworkers> [frames csv]      (run from the v3 directory)
#        V3FMT=45 v3comp.py ...  -> 1080x1350 feed version (plates cropped, cameras' principal point shifted to match)
import cv2, numpy as np, json, sys, os
TL = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, TL)
import look, r3d
from r3d import Tex
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter1d

F45 = os.environ.get('V3FMT') == '45'
W, H, FPS = 1080, (1350 if F45 else 1920), 30
DUR = 24.6; NF = int(round(DUR * FPS))
DROP, BEAT0, BEAT = 6.25, 6.43, 0.4531
CUTS = [13.68, 17.31, 20.94]
OD = 'out45/v3' if F45 else 'out/v3'
SHUT = 0.5 / FPS; NMB = 3                           # 180 degree shutter, 3 sub-frame samples for the 3D type

def s2l(x): return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4).astype(np.float32)
_g = np.linspace(0, 1, 65536)
LUT = np.clip(np.where(_g <= 0.0031308, _g * 12.92, 1.055 * np.power(_g, 1 / 2.4) - 0.055), 0, 1).astype(np.float32)
def l2s(x): return LUT[(np.clip(x, 0, 1) * 65535 + 0.5).astype(np.uint16)]
def blur(x, s):
    if s <= 0.05: return x
    one = x.ndim == 3 and x.shape[2] == 1
    src = x[..., 0] if one else x
    if s > 10:
        f = 4; sm = cv2.resize(src, (src.shape[1] // f, src.shape[0] // f), interpolation=cv2.INTER_AREA)
        sm = cv2.GaussianBlur(sm, (0, 0), s / f, borderType=cv2.BORDER_REPLICATE)
        r = cv2.resize(sm, (src.shape[1], src.shape[0]), interpolation=cv2.INTER_LINEAR)
    else: r = cv2.GaussianBlur(src, (0, 0), s, borderType=cv2.BORDER_REPLICATE)
    return r[..., None] if one else r
def cl(u): return min(1.0, max(0.0, u))
def sm1(e0, e1, x): t = cl((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t)
def smooth(e0, e1, x): t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)
def eIO(u): u = cl(u); return 4 * u ** 3 if u < .5 else 1 - (-2 * u + 2) ** 3 / 2
def eOut3(u): u = cl(u); return 1 - (1 - u) ** 3
def eOutX(u): u = cl(u); return 1 - 2 ** (-10 * u) if u < 1 else 1.0
def eOut4(u): u = cl(u); return 1 - (1 - u) ** 4
def rotA(axis, ang):
    a = axis / np.linalg.norm(axis); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(ang) * K + (1 - np.cos(ang)) * K @ K
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
VIG = (1 - 0.30 * smooth(0.55, 1.25, np.sqrt(((xx - W / 2) / (W * 0.75)) ** 2 + ((yy - H / 2) / (H * 0.68)) ** 2)))[..., None].astype(np.float32)
def vprofile(ys, ks): return (1 - np.interp(yy[:, :1], ys, ks).astype(np.float32))[..., None] * np.ones((1, W, 1), np.float32)

# ---------------------------------------------------------------- tracks
SC = json.load(open('edl/v3scene.json'))
TA = r3d.Track('sfm/s0109/solve.json'); TB = r3d.Track('sfm/s0109b/solve.json'); TF = r3d.Track('sfm/s0100/solve.json')
rt, fh, up, C0 = [np.array(SC[k]) for k in ('rt', 'fh', 'up', 'C0')]
def WA(r, f, u): return C0 + rt * r + fh * f + up * u              # flight world point from (right, forward, up) metres
KB = 1 / SC['sig']                                                   # TA units -> TB units
class Smoothed:
    """low-passed camera pose of a track (for type that follows the camera with lag)"""
    def __init__(self, tr, sig_s):
        self.tr = tr; self.g = np.arange(tr.T[0], tr.T[-1], 1 / 120)
        P = [tr.at(s) for s in self.g]; Q = np.array([r3d.R2quat(R) for R, _ in P])
        for i in range(1, len(Q)):
            if np.dot(Q[i], Q[i - 1]) < 0: Q[i] = -Q[i]
        sg = sig_s * 120
        self.Q = gaussian_filter1d(Q, sg, axis=0, mode='nearest'); self.C = gaussian_filter1d(np.array([c for _, c in P]), sg, axis=0, mode='nearest')
    def at(self, s):
        i = int(np.clip(np.searchsorted(self.g, s) - 1, 0, len(self.g) - 2)); u = cl((s - self.g[i]) / (self.g[i + 1] - self.g[i]))
        q = self.Q[i] * (1 - u) + self.Q[i + 1] * u; return r3d.quat2R(q / np.linalg.norm(q)), self.C[i] * (1 - u) + self.C[i + 1] * u
SB = Smoothed(TB, 0.35); SFm = Smoothed(TF, 0.6)

# ---------------------------------------------------------------- time maps (output t -> source s)
SFL = PchipInterpolator([0, 2.8, 6.25, 10.05, 13.68], [0.0, 3.1, 9.7, 13.5, 18.45]); SFLd = SFL.derivative()
SEND = PchipInterpolator([20.94, 22.0, 24.6], [5.0, 5.85, 7.15]); SENDd = SEND.derivative()
def seg(t):
    if t < CUTS[0]: return 'flight'
    if t < CUTS[1]: return 'sila'
    if t < CUTS[2]: return 'dj'
    return 'end'
def src_time(sg, t):
    if sg == 'flight': return float(SFL(min(t, 13.679))), float(SFLd(min(t, 13.679)))
    if sg == 'sila': return 10.5 + (t - CUTS[0]), 1.0
    if sg == 'dj': return 11.0 + (t - CUTS[1]), 1.0
    return float(SEND(t)), float(SENDd(t))

# ---------------------------------------------------------------- 4:5 framing
# The 4:5 frame is a vertical window [oy, oy + H) into the 9:16 plate; tracked cameras get cy - oy so the 3D type stays
# locked to the footage. The window may move (a lens-shift tilt), keyed on output time per segment.
OYK = {'flight': ([0.0, 2.6, 4.6, 6.0, 13.68], [200, 200, 260, 400, 400]),
       'end': ([20.94, 24.6], [400, 400])}
OYA = 300                                                            # artist segments: window into the blurred backdrop
SYN = {'sila': (850.0, 620.0), 'dj': (800.0, 640.0)} if F45 else {'sila': (1040.0, 960.0), 'dj': (1040.0, 960.0)}
_OYI = {k: PchipInterpolator(*v) for k, v in OYK.items()}
def oy_at(sg, t):
    if not F45: return 0
    if sg in ('sila', 'dj'): return OYA
    return int(round(float(_OYI[sg](min(max(t, OYK[sg][0][0]), OYK[sg][0][-1])))))
CUR = {'oy': 0}

# ---------------------------------------------------------------- plates
TIMES = {}; CACHE = {}
def frame(sid, i):
    k = (sid, i)
    if k not in CACHE:
        if len(CACHE) > 16: CACHE.pop(next(iter(CACHE)))
        CACHE[k] = cv2.imread(f'frames/{sid}/{i + 1:04d}.jpg', cv2.IMREAD_COLOR)[..., ::-1].astype(np.float32) / 255.0
    return CACHE[k]
def plate(sid, s, speed, lk):
    if sid not in TIMES: TIMES[sid] = np.array(json.load(open(f'frames/{sid}/times.json'))['t'])
    ts = TIMES[sid]; span = 0.5 * speed / FPS
    idx = np.where(np.abs(ts - s) <= span / 2 + 1e-6)[0]
    if len(idx) == 0: idx = [int(np.argmin(np.abs(ts - s)))]
    oy = CUR['oy']
    im = np.mean([frame(sid, int(i))[oy:oy + H] for i in idx], axis=0) if len(idx) > 1 else frame(sid, int(idx[0]))[oy:oy + H]
    return s2l(look.grade_party(im, **lk))
def plate_id(sg, s):
    if sg == 'flight': return 'p0109' if s < 13.8 else 'p0109b'
    return {'sila': 'p0121', 'dj': 'p0108', 'end': 'p0100'}[sg]

# ---------------------------------------------------------------- textures
def T(n, gain=1.0, wrap=False): return Tex(f'tex/{n}.png', wrap=wrap, gain=gain)
TX = {}
def tex(n, gain=1.0, wrap=False):
    if n not in TX: TX[n] = T(n, gain, wrap)
    return TX[n]
YG, CG = 1.18, 1.0                                                  # emission gains: yellow type reads as lit signage

def prep_artist(path, dn, g, relight):
    raw = cv2.imread(path, cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535.0
    rgb = raw[..., 2::-1].copy(); a = raw[..., 3]
    if dn > 0:
        f8 = cv2.fastNlMeansDenoisingColored((np.clip(rgb, 0, 1) * 255).astype(np.uint8), None, dn, dn, 5, 15); rgb = f8.astype(np.float32) / 255.0
    col = np.clip((rgb - 0.42) * g['con'] + 0.42, 0, 1)
    m = np.clip(col @ np.array([0.42, 0.46, 0.12], np.float32), 0, 1); m = np.clip((m - 0.45) * g['bwcon'] + 0.45, 0, 1)
    sh_t = np.array(g['bwShadow'], np.float32); hi_t = np.array(g['bwHigh'], np.float32)
    lin = s2l(np.clip(m[..., None] * (sh_t + (hi_t - sh_t) * m[..., None]), 0, 1)) * g['exp']
    ay = np.arange(lin.shape[0], dtype=np.float32)[:, None, None]
    lin = lin * (1 - (1 - relight['low']) * smooth(relight['y0'], relight['y1'], ay))
    return np.concatenate([lin * a[..., None], a[..., None]], -1).astype(np.float32)
GRADE = dict(exp=1.0, con=1.06, bwcon=1.22, bwShadow=[1, .92, .84], bwHigh=[1, .985, .95])
ART = {}
def artist(k):
    if k not in ART:
        if k == 'sila': ART[k] = Tex(prep_artist('../fc/cut/sila_rgba16.png', 5, GRADE, dict(y0=1250, y1=2150, low=0.25)))
        else: ART[k] = Tex(prep_artist('cut/dj_profile_rgba16.png', 0, GRADE, dict(y0=1350, y1=2040, low=0.30)))
    return ART[k]

# ---------------------------------------------------------------- cameras
def cam_track(name, s):
    tr = {'A': TA, 'B': TB, 'F': TF}[name]; R, C = tr.at(s); return (R, C, tr.f, tr.cx, tr.cy - CUR['oy'], 1.0)
DA = 3.0                                                             # synthetic scene: artist card distance
def cam_syn(sg, t):
    t0 = CUTS[0] if sg == 'sila' else CUTS[1]; u = (t - t0) / 3.63
    dirn = 1 if sg == 'sila' else -1
    ph = np.radians(dirn * (-4.0 + 8.0 * eIO(0.15 + 0.7 * u)))      # small orbit around the artist
    dist = DA - 0.22 * u                                             # slow push in
    sh = np.array([np.sin(2 * np.pi * 0.9 * t + 1.3) + 0.5 * np.sin(2 * np.pi * 2.1 * t), np.sin(2 * np.pi * 0.7 * t + 0.4) + 0.4 * np.sin(2 * np.pi * 1.7 * t + 2)])
    C = np.array([dist * np.sin(ph), 0.004 * sh[1], DA - dist * np.cos(ph)])
    yaw = ph + np.radians(0.10) * sh[0]; pit = np.radians(0.08) * sh[1]
    R = rotA(np.array([1.0, 0, 0]), pit) @ rotA(np.array([0, 1.0, 0]), yaw)    # world->camera (y down, z forward)
    fs, cys = SYN[sg]
    return (R, C, fs, 540.0, cys, 1.0), ph, dist

# ---------------------------------------------------------------- objects
# plane: dict(tex, cam, P(t)->pos, UV(t)->(U,V), w, op(t), layer, ...)
def follow_frame(sm, s, k, sref):
    """anchor frame that follows the low-passed camera by fraction k (rotation and position) from its pose at sref"""
    R1, C1 = sm.at(s); R0, C0_ = sm.at(sref)
    q = r3d.slerp(r3d.R2quat(R0), r3d.R2quat(R1), k); Rm = r3d.quat2R(q)
    return Rm, C0_ + k * (C1 - C0_)
def fpos(Rm, Cm, x, y, d):
    """point at screen-ish offset (x right, y down, metres at depth d) in an anchor frame"""
    return Cm + Rm.T @ np.array([x, y, d])

def objects(sg, t, s):
    """list of renderables for this instant: ('plane'|'ring', layer, params)"""
    L = []
    if sg == 'flight':
        # --- A: title block in front of the sign wall (slides in from the sides, then locked in the world)
        S = SC['sign']; rc = S['R']
        def slide(t0, dur, dx, yaw0, base, w, name, gain, fade=0.35):
            u = (t - t0) / dur
            if u <= 0: return
            e = eOut4(u); off = dx * (1 - e); ang = np.radians(yaw0) * (1 - e)
            Rz = rotA(up, ang); U = Rz @ rt; V = up
            L.append(('plane', 'front', dict(tex=tex(name, gain), cam='A', P=base + rt * off, U=U, V=V, w=w, op=sm1(0, fade, (t - t0)))))
        if s < 6.0:
            slide(0.30, 1.25, -1.6, -30, WA(rc, 3.0, 3.0), 2.35, 'ozel', YG)
            slide(0.55, 1.35, 2.0, 32, WA(rc, 3.0, 1.9), 2.7, 'n2027', YG)
        # --- A: the venue logo hanging over the path before the door (approached and passed under)
        if 2.8 < s < 9.2:
            Pl = WA(-3.62, 4.25, -0.80); d = WA(-3.65, 4.3, 0) - WA(-2.72, 1.46, 0); d /= np.linalg.norm(d)
            U = np.cross(d, up); U /= np.linalg.norm(U)
            if np.dot(U, rt) < 0: U = -U
            u = (t - 3.65) / 0.9
            if u > 0:
                e = eOut4(u); off = 1.5 * (1 - e)
                L.append(('plane', 'front', dict(tex=tex('logo', YG), cam='A', P=Pl + U * off, U=rotA(up, np.radians(30) * (1 - e)) @ U, V=up, w=1.55, op=sm1(0, 0.3, t - 3.65))))
        # --- B: two orbit rings around the camera path in the hall (ignite on the drop, rise away before the shows)
        if 6.2 <= t < 10.2:
            Oc = TA.at(11.2)[1]
            k = sm1(DROP, DROP + 0.18, t); ex = eOutX((t - DROP) / 0.7); lift = 1.4 * eIO((t - 9.5) / 0.6); fo = 1 - sm1(9.55, 10.0, t)
            for name, hh, r, om, th0, gain in (('ringA', 0.62, 2.6, 0.24, 0.5, YG), ('ringB', 1.32, 3.25, -0.17, 2.2, CG)):
                tx_ = tex(name, gain, wrap=True); units = 2
                rr = r * (0.86 + 0.14 * ex); band = 2 * np.pi * rr / units * tx_.H / tx_.W
                O = Oc + up * (hh + lift - 0.25 * (1 - ex))
                L.append(('ring', 'front', dict(tex=tx_, cam='A', O=O, A=up, E1=fh, r=rr, s0=-band / 2, s1=band / 2,
                                                 th=th0 + om * (t - DROP), units=units, op=k * fo, inside=True, backdim=1.0)))
        # --- E: the shows, floating in the hall and drifting with the camera (lagged), from the left and the right
        if t >= 9.95:
            sref = 15.9
            Rm, Cm = follow_frame(SB, s, 0.86, sref); kb = KB
            def show(t0, dur, dx, name, x, y, d, w, gain, yaw0):
                u = (t - t0) / dur
                if u <= 0: return
                e = eOut4(u); off = dx * (1 - e)
                P = fpos(Rm, Cm, (x + off) * kb, y * kb, d * kb)
                U0 = Rm.T @ np.array([1.0, 0, 0]); V0 = Rm.T @ np.array([0, -1.0, 0])
                Rr = rotA(V0, np.radians(yaw0) * (1 - e))
                op = sm1(0, 0.3, t - t0) * (1 - sm1(13.25, 13.62, t))
                L.append(('plane', 'front', dict(tex=tex(name, gain), cam='B', P=P, U=Rr @ U0, V=V0, w=w * kb, op=op)))
            show(10.05, 0.9, 0.0, 'vgb', 0.0, -1.20, 3.4, 1.40, CG, 0)
            show(10.15, 1.15, -1.5, 'oryantal', 0.0, -0.86, 3.4, 2.55, YG, -30)
            show(10.60, 1.15, 1.6, 'perkusyon', 0.0, -0.38, 3.4, 2.75, YG, 30)
    elif sg in ('sila', 'dj'):
        t0 = CUTS[0] if sg == 'sila' else CUTS[1]; lt = t - t0
        X, Y, Z = np.array([1.0, 0, 0]), np.array([0, 1.0, 0]), np.array([0, 0, 1.0])
        def card(name, x, y, z, w, layer, t_in, dur, dx, yaw0, gain, op_end=None):
            u = (lt - t_in) / dur
            if u <= 0: return
            e = eOut4(u); Ry = rotA(-Y, np.radians(yaw0) * (1 - e))
            L.append(('plane', layer, dict(tex=tex(name, gain), cam='syn', P=np.array([x + dx * (1 - e), y, z]), U=Ry @ X, V=Ry @ (-Y), w=w, op=sm1(0, 0.3, lt - t_in))))
        if sg == 'sila':
            card('silaY', 0.0, -1.62, 4.65, 3.95, 'back', 0.0, 1.2, -2.6, -30, YG)
            card('silatag', 0.0, 1.50, 2.25, 1.95, 'front', 0.45, 1.2, 1.7, 30, CG)
            A_ = rotA(X, np.radians(13)) @ (-Y); ringname, ry, rr, om, th0, units = 'ringS', 0.50, 1.12, 0.42, 1.9, 2
        else:
            card('fckY', 0.0, -2.80 if F45 else -2.96, 4.85, 4.3, 'back', 0.0, 1.2, -2.6, -30, YG)
            card('bugune', 0.0, 1.52, 2.25, 1.45, 'front', 0.45, 1.2, 1.7, 30, CG)
            A_ = rotA(X, np.radians(13)) @ (-Y); ringname, ry, rr, om, th0, units = 'ringD2', 0.55, 1.12, -0.42, 0.6, 2
        tx_ = tex(ringname, CG, wrap=True); band = 2 * np.pi * rr / units * tx_.H / tx_.W
        k = sm1(0.0, 0.25, lt); ex = eOutX(lt / 0.8)
        E1 = np.cross(A_, X); E1 /= np.linalg.norm(E1)
        L.append(('ring', 'split', dict(tex=tx_, cam='syn', O=np.array([0, ry + 0.25 * (1 - ex), DA]), A=A_, E1=E1, r=rr * (0.8 + 0.2 * ex),
                                        s0=-band / 2, s1=band / 2, th=th0 + om * lt + 1.2 * (1 - ex) * np.sign(om), units=units, op=k, inside=False, backdim=0.42)))
    else:  # end card: follows the low-passed camera (lagged lock), elements arrive from the sides
        Rm, Cm = follow_frame(SFm, s, 1.0, s)
        def endc(name, t_in, dur, dx, x, y, d, w, gain, yaw0, layer='front'):
            u = (t - t_in) / dur
            if u <= 0: return
            e = eOut4(u); P = fpos(Rm, Cm, x + dx * (1 - e), y, d)
            U0 = Rm.T @ np.array([1.0, 0, 0]); V0 = Rm.T @ np.array([0, -1.0, 0]); Rr = rotA(V0, np.radians(yaw0) * (1 - e))
            L.append(('plane', layer, dict(tex=tex(name, gain), cam='F', P=P, U=Rr @ U0, V=V0, w=w, op=sm1(0, 0.3, t - t_in))))
        EY = END45 if F45 else END916
        endc('logo', 21.05, 1.2, 1.5, 0.0, EY['logo'], 3.4, 2.35, YG, 30)
        endc('date', 21.50, 1.1, -1.2, 0.0, EY['date'], 3.0, 2.40, YG, -30)
        endc('kisibasi', 21.85, 0.8, 0.0, 0.0, EY['kisibasi'], 3.0, 0.62, CG, 0)
        endc('prices', 21.85, 1.1, 1.2, 0.0, EY['prices'], 3.0, 1.95, YG, 30)
        endc('rez', 22.15, 0.8, 0.0, 0.0, EY['rez'], 3.0, 0.74, CG, 0)
        endc('phones', 22.20, 1.1, -1.2, 0.0, EY['phones'], 3.0, 2.45, CG, -30)
        endc('venue', 22.6, 0.8, 0.0, 0.0, EY['venue'], 3.0, 0.80, CG, 0)
    return L

END916 = dict(logo=-0.08, date=0.93, kisibasi=1.17, prices=1.40, rez=1.74, phones=1.95, venue=2.45)
def _ey(ysc, d, cy=560.0): return (ysc - cy) / 1040.0 * d        # 4:5 screen y (with the window's cy) -> anchor-frame y
END45 = dict(logo=_ey(392, 3.4), date=_ey(668, 3.0), kisibasi=_ey(742, 3.0), prices=_ey(818, 3.0), rez=_ey(912, 3.0),
             phones=_ey(978, 3.0), venue=_ey(1100, 3.0))

def render_obj(kind, p, cam):
    """-> list of (layer, rgba, bbox)"""
    out = []
    if kind == 'plane':
        tx_ = p['tex']; w = p['w']; h = w * tx_.H / tx_.W
        res = r3d.plane(cam, tx_, p['P'], p['U'], p['V'], w, h, W=W, H=H, backdim=0.5)
        if res is not None:
            rgba, bb, md = res
            out.append((p['layer'], rgba * p['op'] if p['op'] < 0.999 else rgba, bb))
    else:
        rg = r3d.ring(cam, p['tex'], p['O'], p['A'], p['E1'], p['r'], p['s0'], p['s1'], p['th'], p['units'], W=W, H=H, inside_flip=p['inside'], backdim=p['backdim'])
        for part in ('back', 'front'):
            if part in rg:
                rgba, bb, md = rg[part]
                out.append(('back' if (p.get('split') and part == 'back') else 'front', rgba * p['op'] if p['op'] < 0.999 else rgba, bb))
    return out

def cam_for(sg, cname, tk, s):
    if cname == 'syn': return cam_syn(sg, tk)[0]
    return cam_track(cname, s)

def objs_at(sg, tk):
    s, _ = src_time(sg, tk); L = objects(sg, tk, s); D = {}
    for i, (kind, layer, p) in enumerate(L):
        p['layer'] = 'back' if layer == 'back' else 'front'
        if layer == 'split': p['split'] = True
        D[(kind, id(p['tex']))] = (kind, p)
    return D, s

def corners(kind, p):
    if kind == 'plane':
        tx_ = p['tex']; w = p['w']; h = w * tx_.H / tx_.W; U = p['U'] / np.linalg.norm(p['U']); V = p['V'] / np.linalg.norm(p['V'])
        return np.array([p['P'] + U * w / 2 * a + V * h / 2 * b for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    return None

def layers(sg, t):
    """per-object motion blur (sub-samples chosen from its screen speed over a 180 degree shutter)"""
    acc = {'front': np.zeros((H, W, 4), np.float32), 'back': np.zeros((H, W, 4), np.float32)}
    art = np.zeros((H, W, 4), np.float32)
    ta, tb = t - SHUT / 2, t + SHUT / 2
    Dc, sc_ = objs_at(sg, t); Da_, sa_ = objs_at(sg, ta); Db_, sb_ = objs_at(sg, tb)
    for key, (kind, p) in Dc.items():
        n = 6
        if kind == 'plane' and key in Da_ and key in Db_:
            ca, cb = corners(kind, Da_[key][1]), corners(kind, Db_[key][1])
            ua, va, za = r3d.proj(*cam_for(sg, p['cam'], ta, sa_)[:5], ca, W=W, H=H); ub, vb, zb = r3d.proj(*cam_for(sg, p['cam'], tb, sb_)[:5], cb, W=W, H=H)
            if np.all(za > 0.1) and np.all(zb > 0.1): n = int(np.clip(np.ceil(np.max(np.hypot(ub - ua, vb - va)) / 3.0), 2, 40))
            else: n = 12
        elif kind == 'ring':
            n = 10
        bufs = {}
        for k in range(n):
            tk = t + ((k + 0.5) / n - 0.5) * SHUT
            Dk, sk = objs_at(sg, tk)
            if key not in Dk: continue
            kk, pk = Dk[key]
            for layer, rgba, bb in render_obj(kk, pk, cam_for(sg, pk['cam'], tk, sk)):
                if layer not in bufs: bufs[layer] = np.zeros((H, W, 4), np.float32)
                x0, y0, x1, y1 = bb; bufs[layer][y0:y1, x0:x1] += rgba / n
        for layer, bfr in bufs.items():
            acc[layer] = bfr + acc[layer] * (1 - bfr[..., 3:4])
    if sg in ('sila', 'dj'):
        at = artist(sg)
        for k in range(NMB):
            tk = t + ((k + 0.5) / NMB - 0.5) * SHUT
            cs = cam_syn(sg, tk)[0]
            if sg == 'sila': hpx, top_px, fx_img, sc, y_top_screen = 2352, 217, 743, 0.82, 380
            else: hpx, top_px, fx_img, sc, y_top_screen = 2048, 462, 553, 1.0, (470 if F45 else 430)
            wpx = DA / 1040.0; h_w = hpx * sc * wpx; w_w = h_w * at.W / at.H
            yc = (y_top_screen - 960) * wpx + (h_w / 2 - top_px * sc * wpx); xc = (at.W / 2 - fx_img) * sc * wpx
            lt = tk - (CUTS[0] if sg == 'sila' else CUTS[1]); rise = 0.06 * (1 - eOutX(lt / 0.9))
            res = r3d.plane(cs, at, np.array([xc, yc + rise, DA]), np.array([1.0, 0, 0]), np.array([0, -1.0, 0]), w_w, h_w, W=W, H=H, backdim=1.0)
            if res is not None:
                rgba, bb, md = res; x0, y0, x1, y1 = bb; art[y0:y1, x0:x1] += rgba / NMB
    return acc['front'], acc['back'], art

def bg_transform(img, sg, t):
    """synthetic-camera parallax for the 2D background plate in the artist segments (far plane at ~8 m)"""
    cs, ph, dist = cam_syn(sg, t)
    zb = 8.0; sc = (zb) / (zb - (DA - dist)); dx = SYN[sg][0] * ph * (1 - DA / zb) * -1
    M = np.float32([[sc, 0, W / 2 - sc * W / 2 + dx], [0, sc, H / 2 - sc * H / 2]])
    return cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)

LOOK = {'flight': dict(sat=0.88, mid=1.0), 'sila': dict(sat=0.78, mid=1.05), 'dj': dict(sat=0.78, mid=1.05), 'end': dict(sat=0.85, mid=1.02)}
if F45:
    SCR_ART = vprofile([0, 80, 410, 735, 1020, 1350], [0.53, 0.42, 0.18, 0.18, 0.52, 0.71])
    SCR_END = vprofile([0, 200, 400, 600, 900, 1350], [0.25, 0.10, 0.18, 0.55, 0.66, 0.74])
    SCR_FL = vprofile([0, 250, 640, 1100, 1350], [0.18, 0.10, 0.05, 0.12, 0.25])
else:
    SCR_ART = vprofile([0, 300, 700, 1100, 1450, 1920], [0.55, 0.42, 0.18, 0.18, 0.52, 0.72])
    SCR_END = vprofile([0, 500, 760, 1150, 1500, 1920], [0.25, 0.10, 0.18, 0.55, 0.66, 0.74])
    SCR_FL = vprofile([0, 400, 900, 1500, 1920], [0.18, 0.10, 0.05, 0.12, 0.25])
RIMC = s2l(np.array([255, 205, 60], np.float32) / 255)

def render(f):
    t = f / FPS; sg = seg(t); rng = np.random.default_rng(5000 + f)
    CUR['oy'] = oy_at(sg, t)
    s, sp = src_time(sg, t)
    bg = plate(plate_id(sg, s), s, max(sp, 0.05), LOOK[sg])
    # light envelope
    fin = sm1(0.0, 0.45, t)
    kick = float(np.exp(-(t - DROP) / 0.22)) if t >= DROP else 0.0
    pre = 1 - 0.28 * sm1(DROP - 0.6, DROP - 0.05, t) * (t < DROP)
    tc = max([c for c in [0.0] + CUTS if c <= t]); cutf = float(np.exp(-(t - tc) / 0.07)) if tc > 0 else 0.0
    beat = float(np.exp(-((t - BEAT0) % BEAT) / 0.10)) if t >= BEAT0 else 0.0
    fo = 1 - sm1(DUR - 0.65, DUR - 0.03, t)
    if sg in ('sila', 'dj'):
        bg = blur(bg_transform(bg, sg, t), 6.5) * SCR_ART * 0.66
    elif sg == 'end':
        bg = bg * SCR_END
    else:
        bg = bg * SCR_FL
    env = fin * pre * (1 + 0.38 * kick + 0.14 * cutf + 0.035 * beat)
    comp = bg * env
    af, ab, art = layers(sg, t)
    # back type (behind the artist): soft shadow + type + glow
    if ab[..., 3].max() > 0.002:
        comp = comp * (1 - blur(ab[..., 3:4], 14) * 0.35)
        comp = comp * (1 - ab[..., 3:4]) + ab[..., :3] * (1 + 0.5 * kick)
        for sgm, gg in ((6, .06), (24, .035), (80, .02)): comp += blur(ab[..., :3], sgm) * gg
    if art[..., 3].max() > 0.002:
        sa = art[..., 3:4]; spm = art[..., :3] * (1 + 0.10 * kick + 0.06 * cutf)
        inner = np.clip(sa - blur(sa, 5), 0, 1); spm = spm + blur(comp, 8) * inner * 0.5
        near = np.clip(blur(ab[..., 3:4], 40) * 1.2 + 0.25, 0, 1)
        spm = spm + np.clip(sa - blur(sa, 3.5), 0, 1) * near * RIMC * 0.14
        comp = comp * (1 - sa) + spm
    if af[..., 3].max() > 0.002:
        comp = comp * (1 - blur(af[..., 3:4], 9) * 0.45)
        comp = comp * (1 - af[..., 3:4]) + af[..., :3] * (1 + 0.35 * kick)
        ylw = af[..., :3] * np.clip((af[..., 0:1] - af[..., 2:3]) * 2.5, 0, 1)
        for sgm, gg in ((5, .06), (18, .04), (60, .025)): comp += blur(ylw, sgm) * gg * (1 + kick)
    lum = comp @ LUM
    br = np.clip(lum - 0.62, 0, None)[..., None] * comp / np.maximum(lum[..., None], 1e-4)
    for sgm, gg in ((6, .05), (22, .035), (70, .02)): comp += blur(br, sgm) * gg
    # punch zoom on the drop, whip pans across the cuts
    z = 1 + 0.045 * kick
    wx = 0.0; wl = 0
    for c in CUTS:
        d = t - c
        if -0.1 < d < 0: q = 1 + d / 0.1; wx = -260 * q * q; wl = int(30 + 190 * q)
        elif 0 <= d < 0.1: q = 1 - d / 0.1; wx = 260 * q * q; wl = int(30 + 190 * q)
    if abs(z - 1) > 1e-4 or wx != 0:
        M = np.float32([[z, 0, W / 2 - z * W / 2 + wx], [0, z, H / 2 - z * H / 2]])
        comp = cv2.warpAffine(comp, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    if wl > 1: comp = cv2.blur(comp, (wl, 1), borderType=cv2.BORDER_REFLECT)
    comp *= VIG * fo
    # slight lateral chromatic aberration
    ca = 1.0012; Mr = np.float32([[ca, 0, W / 2 - ca * W / 2], [0, ca, H / 2 - ca * H / 2]])
    comp[..., 0] = cv2.warpAffine(np.ascontiguousarray(comp[..., 0]), Mr, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    out = l2s(comp)
    gr = cv2.GaussianBlur(rng.standard_normal((H, W)).astype(np.float32), (0, 0), 0.65); gr /= gr.std() + 1e-6
    lo = out @ LUM
    out = np.clip(out + (gr * (0.022 * (0.55 + 0.9 * lo * (1 - lo) * 2.5)))[..., None], 0, 1)
    cv2.imwrite(f'{OD}/{f:05d}.jpg', (out[..., ::-1] * 255 + 0.5).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 96])

if __name__ == '__main__':
    WK, NW = int(sys.argv[1]), int(sys.argv[2])
    only = [int(v) for v in sys.argv[3].split(',')] if len(sys.argv) > 3 else None
    os.makedirs(OD, exist_ok=True)
    for f in (only if only is not None else range(WK, NF, NW)):
        if only is None and os.path.exists(f'{OD}/{f:05d}.jpg'): continue
        render(f)
        if f % 30 == WK: print('w', WK, 'frame', f, flush=True)
    print('worker', WK, 'done')
