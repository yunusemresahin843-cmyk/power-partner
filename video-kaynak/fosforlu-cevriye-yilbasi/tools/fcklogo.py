# Extract the white-on-black DJ logotype from the phone screenshot as a crisp alpha matte (2x upsampled)
import cv2, numpy as np, sys
src, out = sys.argv[1], sys.argv[2]
im = cv2.imread(src, cv2.IMREAD_GRAYSCALE).astype(np.float32) / 255.0
reg = im[1040:1280, :]
ys, xs = np.where(reg > 0.5)
y0, y1, x0, x1 = ys.min() + 1040 - 6, ys.max() + 1040 + 7, xs.min() - 6, xs.max() + 7
print('bbox', x0, x1, y0, y1)
crop = im[y0:y1, x0:x1]
S = 3
up = cv2.resize(crop, None, fx=S, fy=S, interpolation=cv2.INTER_CUBIC)
up = cv2.GaussianBlur(up, (0, 0), 0.9)
# smoothstep threshold around the mid level -> crisp anti-aliased edges
lo, hi = 0.40, 0.60
a = np.clip((up - lo) / (hi - lo), 0, 1); a = a * a * (3 - 2 * a)
a = cv2.resize(a, None, fx=2 / S, fy=2 / S, interpolation=cv2.INTER_AREA)
rgba = np.dstack([np.ones_like(a), np.ones_like(a), np.ones_like(a), a])
cv2.imwrite(out, (rgba * 255 + 0.5).astype(np.uint8))
print('size', a.shape[::-1])
