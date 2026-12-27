# Step 1: rough segmentation of the singer from the grey studio backdrop (GrabCut at half res)
import cv2, numpy as np, sys
src, out = sys.argv[1], sys.argv[2]
im = cv2.imread(src); H, W = im.shape[:2]
s = 0.5
sm = cv2.resize(im, (int(W*s), int(H*s)), interpolation=cv2.INTER_AREA)
h, w = sm.shape[:2]
hsv = cv2.cvtColor(sm, cv2.COLOR_BGR2HSV).astype(np.float32)
S, V = hsv[...,1], hsv[...,2]
mask = np.full((h, w), cv2.GC_PR_BGD, np.uint8)
# person bounding region (from inspection): x 440..1060, y 190..2210 at full res
x0, x1, y0, y1 = int(440*s), int(1065*s), int(185*s), int(2215*s)
mask[y0:y1, x0:x1] = cv2.GC_PR_FGD
# definite background: outside a padded box
pad = int(60*s)
bgbox = np.ones((h, w), bool); bgbox[y0-pad:y1+pad, x0-pad:x1+pad] = False
mask[bgbox] = cv2.GC_BGD
# neutral & bright pixels inside the box -> probable bg (helps GrabCut start)
neutral = (S < 22) & (V > 100)
inbox = ~bgbox
mask[inbox & neutral & (mask == cv2.GC_PR_FGD)] = cv2.GC_PR_BGD
# definite foreground seeds: very dark (dress/hair/boots) or clearly skin-colored, inside a tighter core
core = np.zeros((h, w), bool); core[int(230*s):int(2190*s), int(480*s):int(1030*s)] = True
dark = V < 55
b, g, r = [sm[...,i].astype(np.float32) for i in range(3)]
skin = (r > g + 18) & (r > b + 28) & (V > 90)
mask[core & (dark | skin)] = cv2.GC_FGD
bgd = np.zeros((1, 65), np.float64); fgd = np.zeros((1, 65), np.float64)
cv2.grabCut(sm, mask, None, bgd, fgd, 6, cv2.GC_INIT_WITH_MASK)
fg = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
# keep the largest connected component (+ anything touching it)
n, lab, st, _ = cv2.connectedComponentsWithStats(fg, 8)
big = 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])
fg = np.where(lab == big, 255, 0).astype(np.uint8)
# fill small holes
inv = 255 - fg
n2, lab2, st2, _ = cv2.connectedComponentsWithStats(inv, 4)
for i in range(1, n2):
    if st2[i, cv2.CC_STAT_AREA] < 400 and st2[i, cv2.CC_STAT_LEFT] > 0:
        fg[lab2 == i] = 255
fg = cv2.resize(fg, (W, H), interpolation=cv2.INTER_LINEAR)
cv2.imwrite(out, fg)
print('fg area frac', (fg > 127).mean())
