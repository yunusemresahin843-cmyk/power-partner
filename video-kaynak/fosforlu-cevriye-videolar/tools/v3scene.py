# Scene facts for video 3: s0109b -> s0109 similarity, flight basis, sign wall location.
import sys, json, numpy as np
sys.path.insert(0, '/tmp/claude-0/s/508744731057/scratchpad/v3/tools')
import r3d
TA = r3d.Track('sfm/s0109/solve.json'); TB = r3d.Track('sfm/s0109b/solve.json')
Bm = np.load('sfm/s0109/basis.npy'); B, C0 = Bm[:3], Bm[3]; rt, fh, up = B
ov = TB.T[(TB.T > 11.1) & (TB.T < 13.9)]
Qs = []
for s in ov:
    RA, _ = TA.at(s); RB, _ = TB.at(s); Qs.append(RA.T @ RB)
M = np.sum(Qs, axis=0); U, S, Vt = np.linalg.svd(M); Q = U @ Vt
if np.linalg.det(Q) < 0: U[:, -1] *= -1; Q = U @ Vt
CA = np.array([TA.at(s)[1] for s in ov]); CB = np.array([TB.at(s)[1] for s in ov])
muA, muB = CA.mean(0), CB.mean(0); XB = (CB - muB) @ Q.T; XA = CA - muA
sig = float(np.sum(XA * XB) / np.sum(XB * XB)); tau = muA - sig * Q @ muB
res_p = np.linalg.norm(CA - (sig * CB @ Q.T + tau), axis=1)
res_r = [np.degrees(np.arccos(np.clip((np.trace(TA.at(s)[0].T @ (TB.at(s)[0] @ Q.T)) - 1) / 2, -1, 1))) for s in ov]
print('overlap frames', len(ov), 'scale', round(sig, 4), 'pos resid mean/max', res_p.mean().round(4), res_p.max().round(4), 'rot resid deg mean/max', np.mean(res_r).round(3), np.max(res_r).round(3))
# points agreement: transform TB points into TA frame and compare reprojection at an overlap time
s = 12.5; RA, CAc = TA.at(s)
PB = sig * TB.pts[:, :3] @ Q.T + tau
u1, v1, z1 = r3d.proj(RA, CAc, TA.f, TA.cx, TA.cy, PB)
RBt, CBt = TB.at(s); u2, v2, z2 = r3d.proj(RBt, CBt, TB.f, TB.cx, TB.cy, TB.pts[:, :3])
ok = (z1 > 0.3) & (z2 > 0.3) & (u2 > 0) & (u2 < 1080) & (v2 > 0) & (v2 < 1920)
print('TB points reprojected through TA camera vs TB camera at 12.5: median px diff', np.median(np.hypot(u1[ok] - u2[ok], v1[ok] - v2[ok])).round(2))
# sign: bright points on the wall plane F ~ 3.9
P = TA.pts[:, :3]; Pb = (P - C0) @ B.T; lum = TA.pts[:, 3:6] @ np.array([0.3, 0.6, 0.1])
w = (np.abs(Pb[:, 1] - 3.9) < 0.35) & (lum > 170) & (np.abs(Pb[:, 0]) < 4)
print('sign pts', w.sum(), 'R pct 2/50/98', np.percentile(Pb[w, 0], [2, 50, 98]).round(2), 'U pct 2/50/98', np.percentile(Pb[w, 2], [2, 50, 98]).round(2))
wall = (np.abs(Pb[:, 1] - 3.9) < 0.25) & (np.abs(Pb[:, 0]) < 4)
print('wall pts', wall.sum(), 'U pct 2/50/98', np.percentile(Pb[wall, 2], [2, 50, 98]).round(2))
for s in [0.5, 1.5, 2.5, 3.5]:
    R, C = TA.at(s); c = (C - C0) @ B.T
    # where does the sign centre project
    pc = C0 + rt * np.median(Pb[w, 0]) + fh * 3.9 + up * np.median(Pb[w, 2])
    u, v, z = r3d.proj(R, C, TA.f, TA.cx, TA.cy, pc)
    print('t', s, 'cam', c.round(2), 'sign centre at px', u.round(0), v.round(0), 'depth', z.round(2))
json.dump(dict(Q=Q.tolist(), sig=sig, tau=tau.tolist(), rt=rt.tolist(), fh=fh.tolist(), up=up.tolist(), C0=C0.tolist(),
               sign=dict(R=float(np.median(Pb[w, 0])), U=float(np.median(Pb[w, 2])), Rlo=float(np.percentile(Pb[w, 0], 2)), Rhi=float(np.percentile(Pb[w, 0], 98)),
                         Ulo=float(np.percentile(Pb[w, 2], 2)), Uhi=float(np.percentile(Pb[w, 2], 98)), F=3.9)), open('edl/v3scene.json', 'w'), indent=1)
