# Step 2: trimap from the GrabCut mask, closed-form alpha matting, foreground color estimation
import cv2, numpy as np, sys, time
from pymatting import estimate_alpha_cf, estimate_foreground_ml
src, grab, out = sys.argv[1], sys.argv[2], sys.argv[3]
im = cv2.imread(src); H, W = im.shape[:2]
fg = (cv2.imread(grab, 0) > 127).astype(np.uint8)
# fill enclosed holes that contain dark detail (pendant, chains) but keep smooth grey gaps (arm/body gap)
V = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)[..., 2]
inv = (1 - fg).astype(np.uint8)
n, lab, st, _ = cv2.connectedComponentsWithStats(inv, 4)
for i in range(1, n):
    x, y, w, h, a = st[i]
    if x == 0 or y == 0 or x + w >= W or y + h >= H:
        continue
    reg = lab == i
    darkfrac = (V[reg] < 95).mean()
    print('hole', i, (x, y, w, h), a, 'dark', round(float(darkfrac), 3))
    if darkfrac > 0.04 or a < 300:
        fg[reg] = 1
# carve the backdrop gap between her right arm and torso (neutral bright pixels)
HSV = cv2.cvtColor(im, cv2.COLOR_BGR2HSV).astype(int)
gx0, gy0, gx1, gy1 = 555, 815, 612, 928
gap = (HSV[gy0:gy1, gx0:gx1, 1] < 30) & (HSV[gy0:gy1, gx0:gx1, 2] > 100)
gap = cv2.dilate(gap.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
fg[gy0:gy1, gx0:gx1][gap] = 0
fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
# variable-width unknown band: wide around hair, medium at lace hem, narrow elsewhere
yy = np.arange(H)[:, None] * np.ones((1, W))
def band(r):
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    return cv2.dilate(fg, k) - cv2.erode(fg, k)
b_n, b_m, b_w = band(5), band(11), band(20)
unk = b_n.astype(bool)
hair = (yy > 180) & (yy < 820)
lace = (yy > 1230) & (yy < 1500)
unk |= b_w.astype(bool) & hair
unk |= b_m.astype(bool) & lace
tri = np.where(fg > 0, 1.0, 0.0)
tri[unk] = 0.5
# crop to figure bbox
ys, xs = np.where(fg > 0)
x0, x1 = max(0, xs.min() - 40), min(W, xs.max() + 40)
y0, y1 = max(0, ys.min() - 40), min(H, ys.max() + 40)
print('crop', x0, x1, y0, y1)
img = cv2.cvtColor(im, cv2.COLOR_BGR2RGB).astype(np.float64) / 255.0
ic, tc = img[y0:y1, x0:x1], tri[y0:y1, x0:x1]
t = time.time()
alpha_c = estimate_alpha_cf(ic, tc, laplacian_kwargs=dict(epsilon=1e-6), cg_kwargs=dict(maxiter=4000))
print('alpha', round(time.time() - t, 1), 's')
t = time.time()
fgc = estimate_foreground_ml(ic, alpha_c, n_big_iterations=3)
print('fg', round(time.time() - t, 1), 's')
alpha = np.zeros((H, W)); alpha[y0:y1, x0:x1] = np.clip(alpha_c, 0, 1)
fgi = img.copy(); fgi[y0:y1, x0:x1] = fgc
rgba = np.dstack([fgi, alpha])
out16 = (np.clip(rgba, 0, 1) * 65535 + 0.5).astype(np.uint16)
cv2.imwrite(out, cv2.cvtColor(out16, cv2.COLOR_RGBA2BGRA))
cv2.imwrite(out.replace('.png', '_tri.png'), (tri * 255).astype(np.uint8))
print('saved', out)
