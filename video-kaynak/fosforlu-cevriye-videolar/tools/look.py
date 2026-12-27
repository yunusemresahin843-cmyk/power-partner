# Party-footage look for the Fosforlu Cevriye videos. float32 RGB display-referred 0..1 in/out.
import numpy as np, cv2
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)
def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
# hue remap: lime/green lamp light -> warm gold (brand yellow ~50 deg), greens -> olive, magenta -> red
HIN = np.array([0, 30, 45, 60, 75, 95, 125, 160, 200, 260, 300, 340, 360], np.float32)
HOUT = np.array([0, 30, 40, 42, 45, 50, 64, 92, 200, 260, 322, 350, 360], np.float32)
SIN = np.array([0, 30, 45, 60, 80, 110, 150, 190, 240, 280, 320, 345, 360], np.float32)
SMUL = np.array([1.0, 1.0, 1.0, 0.96, 0.9, 0.55, 0.38, 0.16, 0.14, 0.28, 0.52, 0.9, 1.0], np.float32)
CDARK = np.array([0, 0, 0, 0, 0, 0.05, 0.12, 0.25, 0.25, 0.15, 0.05, 0, 0], np.float32)

def grade_party(rgb, exposure=1.0, sat=1.0, warm=1.0, contrast=1.14, black=0.02, mid=1.0):
    x = np.clip(rgb * exposure, 0, 1)
    l0 = x @ LUM
    hsv = cv2.cvtColor(x, cv2.COLOR_RGB2HSV)
    h, s = hsv[..., 0], hsv[..., 1]
    sm = smooth(0.04, 0.25, s)                        # leave near-neutral pixels alone
    hn = np.interp(h, HIN, HOUT)
    hsv[..., 0] = h + (hn - h) * sm
    hsv[..., 1] = np.clip(s * np.interp(h, SIN, SMUL) * sat, 0, 1)
    dk = (np.interp(h, SIN, CDARK) * smooth(0.12, 0.5, s)).astype(np.float32)
    y = cv2.cvtColor(hsv, cv2.COLOR_HSV2RGB)
    l1 = y @ LUM
    y = y * ((np.clip(l0, 0, 1) / np.maximum(l1, 1e-4)) * (1 - dk))[..., None]
    y = np.clip(y, 0, 1)
    # tone: black crush, contrast around a low pivot (night footage), soft shoulder, optional mid lift
    l = y @ LUM
    lt = np.clip((l - black) / (1 - black), 0, 1)
    lt = lt ** (1 / mid)
    p = 0.30
    lt = np.where(lt < p, p * (lt / p) ** contrast, 1 - (1 - p) * ((1 - lt) / (1 - p)) ** (1 / contrast ** 0.5))
    y = y * (lt / np.maximum(l, 1e-4))[..., None]
    # split tone: warm-brown shadows, golden highlights
    sh = (1 - smooth(0.0, 0.42, lt))[..., None]; hi = smooth(0.45, 1.0, lt)[..., None]
    y = y + warm * (sh * np.array([0.010, 0.003, -0.006], np.float32) + hi * np.array([0.034, 0.000, -0.040], np.float32))
    return np.clip(y, 0, 1).astype(np.float32)
