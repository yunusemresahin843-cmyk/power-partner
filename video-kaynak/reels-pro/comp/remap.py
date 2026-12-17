import numpy as np
U = '/root/.claude/uploads/aa7d5bfc-f60e-56cd-9fdd-cd79ce1487ac/'
SRC = {'A': dict(path=U + '2e029d8d-1000201457.mp4', fps=30000 / 1001, crop='crop=720:1280:0:140,'),
       'B': dict(path=U + '221d947f-1000201329.mp4', fps=30.0, crop='')}

def speed_at(shot, b):
    ks = shot['speed']; bs = [k[0] for k in ks]; vs = [k[1] for k in ks]
    return float(np.interp(b, bs, vs))

def src_time(shot, t, P):
    """source seconds at video time t (integrates the speed curve over beats)"""
    b0 = shot['b0']; b = t / P
    if b <= b0: return shot['tin'] + (b - b0) * P * speed_at(shot, b0)
    n = max(2, int((b - b0) * 64) + 1)
    xs = np.linspace(b0, b, n); vs = np.array([speed_at(shot, x) for x in xs])
    return shot['tin'] + float(np.trapezoid(vs, xs)) * P

def src_range(shot, P):
    a = src_time(shot, shot['t0'], P); b = src_time(shot, shot['t1'], P)
    return a, b
