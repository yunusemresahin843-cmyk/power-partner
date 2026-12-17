# Look/finishing operations for the Liverpool promo compositor. Images are float32 RGB in 0..1 (display space).
import numpy as np, cv2

def to_f(bgr): return cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
def to_u8(rgb): return (np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8)

def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def luma(rgb): return rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722

def gradient_map(y, stops):
    """y: HxW in 0..1; stops: list of (pos, (r,g,b)) -> HxWx3"""
    pos = np.array([s[0] for s in stops], np.float32); col = np.array([s[1] for s in stops], np.float32)
    out = np.empty(y.shape + (3,), np.float32)
    for c in range(3): out[..., c] = np.interp(y, pos, col[:, c])
    return out

RED_MAP = [(0.00, (0.010, 0.002, 0.003)), (0.10, (0.060, 0.006, 0.010)), (0.32, (0.36, 0.035, 0.045)),
           (0.58, (0.80, 0.20, 0.15)), (0.80, (1.00, 0.62, 0.50)), (1.00, (1.00, 0.95, 0.90))]

def grade_red(rgb, keep=0.22, exposure=1.0, contrast=1.12, pivot=0.32):
    """brand look: deep red monochrome with warm highlights; keeps a little of the real colour"""
    y = luma(rgb) * exposure
    y = np.clip(pivot * (y / pivot) ** contrast, 0, 1.2)  # contrast around pivot (power curve)
    y = np.clip(y, 0, 1)
    duo = gradient_map(y, RED_MAP)
    nat = rgb * exposure
    nat_l = luma(nat)[..., None]
    nat = nat_l + (nat - nat_l) * 0.75             # slightly desaturated original
    return np.clip(duo * (1 - keep) + nat * keep * (duo.mean(-1, keepdims=True) / (nat_l + 1e-3)).clip(0, 3), 0, 1)

def grade_cine(rgb, exposure=1.0):
    """natural-colour cinematic look: crushed blacks, warm highs, cooled/desaturated greens, reds kept"""
    x = np.clip(rgb * exposure, 0, 1)
    hsv = cv2.cvtColor(x, cv2.COLOR_RGB2HSV)  # H 0..360
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    red = np.maximum(smooth(np.minimum(h, 360 - h), 40, 15), 0)   # 1 near red/orange
    green = smooth(np.abs(h - 120), 50, 20)
    s = s * (0.62 + 0.45 * red) * (1 - 0.6 * green)
    hsv[..., 1] = np.clip(s, 0, 1)
    x = cv2.cvtColor(hsv, cv2.COLOR_HSV2RGB)
    x = np.clip((x - 0.025) / 0.975, 0, 1)
    x = x ** np.array([0.98, 1.04, 1.10], np.float32)                 # warm highs / cool-ish shadows balance
    l = luma(x)[..., None]
    x = l + (x - l) * 1.05
    return np.clip(0.5 + (x - 0.5) * 1.1, 0, 1)

def bloom(rgb, thr=0.72, strength=0.55, tint=(1.0, 0.55, 0.42), sigmas=(6, 18, 48)):
    l = luma(rgb); m = smooth(l, thr, 1.0)[..., None] * rgb
    small = cv2.resize(m, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
    acc = np.zeros_like(small)
    for sg in sigmas: acc += cv2.GaussianBlur(small, (0, 0), sg / 4)
    acc = cv2.resize(acc / len(sigmas), (rgb.shape[1], rgb.shape[0]), interpolation=cv2.INTER_LINEAR)
    return 1 - (1 - rgb) * (1 - np.clip(acc * np.array(tint, np.float32) * strength, 0, 1))

_GR = {}
def grain(rgb, seed, amount=0.045, size=1.3):
    H, W = rgb.shape[:2]
    key = (H, W, size)
    if key not in _GR:
        rs = np.random.RandomState(7); bank = []
        for i in range(12):
            n = rs.randn(int(H / size) + 2, int(W / size) + 2).astype(np.float32)
            n = cv2.resize(n, (W, H), interpolation=cv2.INTER_CUBIC); bank.append(n / n.std())
        _GR[key] = bank
    n = _GR[key][seed % 12]
    l = luma(rgb)[..., None]
    w = amount * (0.35 + 1.3 * l * (1 - l) * 2)        # mid-tones get most grain, like film
    return np.clip(rgb + n[..., None] * w, 0, 1)

_VG = {}
def vignette(rgb, strength=0.35, round_=1.0):
    H, W = rgb.shape[:2]
    key = (H, W, round_)
    if key not in _VG:
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        d = np.sqrt(((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2 * round_)) ** 2)
        _VG[key] = smooth(d, 0.55, 1.45)[..., None]
    return rgb * (1 - strength * _VG[key])

def chroma_ab(rgb, amount=1.5):
    """radial lateral CA: R scaled out, B scaled in by `amount` px at the corners"""
    if amount <= 0.05: return rgb
    H, W = rgb.shape[:2]; out = rgb.copy()
    for c, k in ((0, 1), (2, -1)):
        s = 1 + k * amount / (W / 2)
        M = np.float32([[s, 0, (1 - s) * W / 2], [0, s, (1 - s) * H / 2]])
        out[..., c] = cv2.warpAffine(rgb[..., c], M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    return out

def grade_house(rgb, exposure=1.0, sat=0.85, pull=0.22, contrast=1.18, lift=0.0):
    """house look: every hue pulled toward the brand red band (teal/blue beams become red light),
    luminance + saturation structure kept so whites stay white and skin stays skin; crushed blacks,
    warm highlights."""
    x = np.clip(rgb * exposure, 0, 1)
    l0 = luma(x)
    hsv = cv2.cvtColor(x, cv2.COLOR_RGB2HSV)
    h = hsv[..., 0]; s = hsv[..., 1]
    target = 356.0
    d = ((h - target + 180) % 360) - 180              # signed distance to target hue
    skin = smooth(np.abs(((h - 25 + 180) % 360) - 180), 30, 12)   # 1 near skin/orange hues
    k = pull + (1 - pull) * 0.0
    d2 = d * (k + (0.85 - k) * skin)                  # keep skin/orange closer to its own hue
    hsv[..., 0] = (target + d2) % 360
    hsv[..., 1] = np.clip(s * sat * (1 - 0.25 * skin), 0, 1)
    y = cv2.cvtColor(hsv, cv2.COLOR_HSV2RGB)
    l1 = luma(y)[..., None]
    y = y * (l0[..., None] / (l1 + 1e-4))             # restore original luminance
    y = np.clip(y, 0, 1)
    # tone: black crush + s-curve + warm highs / red shadows split-tone
    l = luma(y)
    lt = np.clip((l - 0.02) / 0.98, 0, 1)
    lt = 0.5 + (lt - 0.5) * contrast
    lt = np.clip(lt, 0, 1); lt = lt * lt * (3 - 2 * lt) * 0.35 + lt * 0.65
    y = y * (lt / (l + 1e-4))[..., None]
    sh = (1 - smooth(lt, 0.0, 0.45))[..., None]; hi = smooth(lt, 0.55, 1.0)[..., None]
    y = y + sh * np.array([0.020, -0.004, -0.002], np.float32) + hi * np.array([0.02, 0.0, -0.03], np.float32)
    return np.clip(y + lift, 0, 1)

def grade_house2(rgb, exposure=1.0, sat=0.95, contrast=1.16, target=352.0, skin_keep=0.9, tone=True):
    """every non-skin hue recoloured to the brand crimson (teal/blue beams -> red light); skin tones kept;
    luminance + saturation structure kept; crushed blacks, red shadows, warm highs"""
    x = np.clip(rgb * exposure, 0, 1)
    l0 = luma(x)
    hsv = cv2.cvtColor(x, cv2.COLOR_RGB2HSV)
    h = np.deg2rad(hsv[..., 0]); s = hsv[..., 1]
    hd = np.abs(((hsv[..., 0] - 28 + 180) % 360) - 180)
    w = skin_keep * smooth(hd, 38, 14)                 # 1 near skin/orange
    tb = np.deg2rad(target)
    cx = w * np.cos(h) + (1 - w) * np.cos(tb); cy = w * np.sin(h) + (1 - w) * np.sin(tb)
    hsv[..., 0] = np.rad2deg(np.arctan2(cy, cx)) % 360
    hsv[..., 1] = np.clip(s * sat * (0.78 + 0.22 * (1 - w)), 0, 1)
    y = cv2.cvtColor(hsv, cv2.COLOR_HSV2RGB)
    y = np.clip(y * (l0 / (luma(y) + 1e-4))[..., None], 0, 1)
    if not tone: return y
    l = luma(y)
    lt = np.clip((l - 0.02) / 0.98, 0, 1)
    lt = np.clip(0.5 + (lt - 0.5) * contrast, 0, 1); lt = lt * lt * (3 - 2 * lt) * 0.35 + lt * 0.65
    y = y * (lt / (l + 1e-4))[..., None]
    sh = (1 - smooth(lt, 0.0, 0.45))[..., None]; hi = smooth(lt, 0.55, 1.0)[..., None]
    y = y + sh * np.array([0.022, -0.003, -0.001], np.float32) + hi * np.array([0.02, 0.0, -0.03], np.float32)
    return np.clip(y, 0, 1)
