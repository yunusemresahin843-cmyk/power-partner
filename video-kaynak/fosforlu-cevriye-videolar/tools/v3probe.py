# Probe the 9:16 effects video: per frame, the screen extent of every visible 3D type object (for choosing a 4:5 window).
# usage: v3probe.py <t0> <t1> [step frames]    -> prints t, segment, name: y-range (x-range)
import os, sys, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.pop('V3FMT', None)
import v3comp as V, r3d
t0, t1 = float(sys.argv[1]), float(sys.argv[2]); st = int(sys.argv[3]) if len(sys.argv) > 3 else 3
for f in range(int(round(t0 * 30)), int(round(t1 * 30)), st):
    t = f / 30; sg = V.seg(t); V.CUR['oy'] = 0
    D, s = V.objs_at(sg, t); names = {id(v): k for k, v in V.TX.items()}; out = []
    for key, (kind, p) in D.items():
        if p['op'] < 0.05: continue
        cam = V.cam_for(sg, p['cam'], t, s); nm = names.get(id(p['tex']), '?')
        if kind == 'plane':
            u, v, z = r3d.proj(*cam[:5], V.corners(kind, p))
            if np.all(z > 0.1): out.append(f"{nm}:{v.min():.0f}..{v.max():.0f} x{u.min():.0f}..{u.max():.0f}")
        else:
            A = p['A'] / np.linalg.norm(p['A']); E1 = p['E1'] / np.linalg.norm(p['E1']); E2 = np.cross(A, E1)
            th = np.linspace(0, 2 * np.pi, 720, endpoint=False)
            P = np.concatenate([p['O'] + p['r'] * (np.cos(th)[:, None] * E1 + np.sin(th)[:, None] * E2) + sv * A for sv in (p['s0'], p['s1'])])
            u, v, z = r3d.proj(*cam[:5], P); m = (z > 0.1) & (u > 0) & (u < 1080)
            if m.any(): out.append(f"{nm}:{v[m].min():.0f}..{v[m].max():.0f}")
    print(f"{t:5.2f} {sg:6s} " + '  '.join(out), flush=True)
