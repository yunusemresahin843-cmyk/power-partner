# Synthesised trailer score + sound design, laid on the HTML composite's timeline (seg.json from segdump.js).
#   usage: sfx.py seg.json out.wav
import sys, json, numpy as np
import scipy.signal as ss
SR = 48000
seg = json.load(open(sys.argv[1])); DUR = seg['DUR']; SEG = seg['SEG']
N = int((DUR + .2) * SR)
BUS = {k: np.zeros((N, 2), np.float32) for k in ('music', 'sfx', 'verb', 'party')}
rng = np.random.default_rng(7)

# ------------------------------------------------------------------ dsp helpers
def tt(n): return np.arange(n) / SR
def sos(kind, f, order=2):
    return ss.butter(order, f, kind, fs=SR, output='sos')
def lp(x, f, o=2): return ss.sosfilt(sos('lowpass', f, o), x, axis=0)
def hp(x, f, o=2): return ss.sosfilt(sos('highpass', f, o), x, axis=0)
def bp(x, lo, hi, o=2): return ss.sosfilt(sos('bandpass', [lo, hi], o), x, axis=0)
def noise(n, seed=None):
    r = np.random.default_rng(seed) if seed is not None else rng
    return r.standard_normal(n).astype(np.float32)
def saw(f, n, ph=0.):
    """band-limited-ish sawtooth from an instantaneous frequency (scalar or array)."""
    f = np.broadcast_to(np.asarray(f, np.float64), (n,))
    phase = (np.cumsum(f) / SR + ph) % 1.
    s = 2 * phase - 1
    # polyBLEP
    dt = f / SR
    m1 = phase < dt; t1 = phase[m1] / dt[m1]; s[m1] -= t1 + t1 - t1 * t1 - 1
    m2 = phase > 1 - dt; t2 = (phase[m2] - 1) / dt[m2]; s[m2] -= t2 * t2 + t2 + t2 + 1
    return s.astype(np.float32)
def sine(f, n, ph=0.):
    f = np.broadcast_to(np.asarray(f, np.float64), (n,))
    return np.sin(2 * np.pi * (np.cumsum(f) / SR + ph)).astype(np.float32)
def square(f, n):
    return np.sign(sine(f, n)).astype(np.float32)
def expdec(n, tau): return np.exp(-tt(n) / tau).astype(np.float32)
def env_ad(n, a, tau):
    e = expdec(n, tau); na = max(1, int(a * SR)); e[:na] *= np.linspace(0, 1, na); return e
def fade(x, fi=.005, fo=.01):
    x = x.copy(); n = len(x); a = min(n // 2, int(fi * SR)); b = min(n // 2, int(fo * SR))
    if a: x[:a] *= np.linspace(0, 1, a)[:, None] if x.ndim == 2 else np.linspace(0, 1, a)
    if b: x[-b:] *= np.linspace(1, 0, b)[:, None] if x.ndim == 2 else np.linspace(1, 0, b)
    return x
def sweep_filter(x, f0, f1, kind='lowpass', q=.9, block=256, curve='exp'):
    """time-varying 2-pole filter (block-wise coefficient update, state carried through)."""
    n = len(x); out = np.zeros_like(x); zi = None
    nb = (n + block - 1) // block
    for b in range(nb):
        k = b / max(1, nb - 1)
        f = f0 * (f1 / f0) ** k if curve == 'exp' else f0 + (f1 - f0) * k
        f = min(max(f, 20), SR / 2 * .95)
        if kind == 'bandpass':
            bw = f / (2 * q); s_ = ss.butter(1, [max(20, f - bw), min(SR / 2 * .95, f + bw)], 'bandpass', fs=SR, output='sos')
        else:
            s_ = ss.butter(2, f, kind, fs=SR, output='sos')
        if zi is None: zi = np.zeros((s_.shape[0], 2) + x.shape[1:])
        seg_ = x[b * block:(b + 1) * block]
        y, zi = ss.sosfilt(s_, seg_, axis=0, zi=zi)
        out[b * block:(b + 1) * block] = y
    return out
def pan2(x, p=0.):
    """constant power pan, p -1..1 (scalar or array)."""
    a = (np.asarray(p) + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)], 1).astype(np.float32)
def put(bus, x, t, g=1., p=0., verb=0.):
    if x.ndim == 1: x = pan2(x, p)
    i = int(round(t * SR))
    if i >= N: return
    if i < 0: x = x[-i:]; i = 0
    m = min(len(x), N - i)
    BUS[bus][i:i + m] += x[:m] * g
    if verb: BUS['verb'][i:i + m] += x[:m] * g * verb

# ------------------------------------------------------------------ instruments
def static(dur, seed=1):
    n = int(dur * SR); w = noise(n, seed)
    s = bp(w, 700, 9000) * .8 + hp(w, 5000) * .3
    crack = (np.random.default_rng(seed).random(n) < .002).astype(np.float32) * 3
    s += hp(crack, 2000)
    hum = lp(square(100, n) * .35 + square(50, n) * .2, 1500)
    am = .6 + .4 * np.abs(np.sin(tt(n) * 2 * np.pi * 7))
    return fade((s * am + hum).astype(np.float32), .002, .03)
def glitch(dur, seed=3):
    r = np.random.default_rng(seed); n = int(dur * SR); out = np.zeros(n, np.float32); i = 0
    while i < n:
        L = int(r.uniform(.008, .045) * SR); L = min(L, n - i); kind = r.integers(0, 4)
        if kind == 0: x = square(r.uniform(180, 2400), L) * .55
        elif kind == 1: x = noise(L, int(r.integers(1e6))) * .6
        elif kind == 2:
            x = sine(np.linspace(r.uniform(300, 3000), r.uniform(100, 4000), L), L) * .6
        else: x = np.zeros(L, np.float32)
        hold = int(r.integers(4, 40)); x = np.repeat(x[::hold], hold)[:L]          # sample-rate reduction
        x = np.round(x * 6) / 6                                                  # bit crush
        out[i:i + L] = fade(x, .001, .002); i += L
    return hp(out, 120).astype(np.float32)
def beep(f, dur=.07, harm=.15):
    n = int(dur * SR); x = sine(f, n) + harm * square(f, n) * .5
    return fade(x * env_ad(n, .002, dur * .7), .002, .01)
def alarm(n_pulses=4, f1=1180, f2=880, d=.11):
    xs = []
    for k in range(n_pulses):
        n = int(d * SR); f = f1 if k % 2 == 0 else f2
        xs.append(fade(lp(square(f, n) * .5 + sine(f, n) * .5, 4500), .003, .01))
    return np.concatenate(xs).astype(np.float32)
def buzz(dur=.36):
    n = int(dur * SR)
    x = saw(220, n) + saw(233, n) * .8 + saw(110, n) * .6
    x = lp(np.tanh(x * 1.6), 2600)
    return fade(x * .5, .004, .04)
def servo(dur, f0=170, f1=330):
    n = int(dur * SR); f = np.linspace(f0, f1, n) + 6 * np.sin(tt(n) * 2 * np.pi * 9)
    x = bp(saw(f, n), 250, 3500) * .6 + bp(noise(n), 2200, 6500) * .15 + sine(f * 4.02, n) * .06
    e = np.minimum(1, tt(n) / .08) * np.minimum(1, (dur - tt(n)) / .12)
    return (x * e).astype(np.float32)
def click(seed=0, f=1300):
    n = int(.018 * SR); x = bp(noise(n, seed), 1800, 7000) * expdec(n, .0015) * 1.5
    x += sine(f, n) * expdec(n, .004) * .35
    return x.astype(np.float32)
def tick(f=3600, g=1.):
    n = int(.03 * SR); x = (sine(f, n) * .5 + hp(noise(n), 5000) * .5) * expdec(n, .004)
    return (x * g).astype(np.float32)
def whoosh(dur, f0=250, f1=5000, seed=5, peak=.7):
    n = int(dur * SR); w = noise(n, seed)
    x = sweep_filter(w, f0, f1, 'bandpass', q=1.2)
    t = tt(n) / dur; e = np.where(t < peak, (t / peak) ** 2.2, ((1 - t) / (1 - peak)) ** 1.4)
    return (x * e * 1.6).astype(np.float32)
def riser(dur, f0=110, f1=880, seed=9):
    n = int(dur * SR); t = tt(n) / dur
    f = f0 * (f1 / f0) ** (t ** 1.6)
    x = saw(f, n) * .35 + saw(f * 1.5, n) * .2 + saw(f * 2.01, n) * .15
    x = sweep_filter(x, 300, 7000, 'lowpass')
    w = sweep_filter(noise(n, seed), 400, 9000, 'bandpass', q=.9) * 1.2
    e = t ** 2.4
    return ((x + w) * e).astype(np.float32)
def boom(dur=1.3, f0=120, f1=34, drive=1.8):
    n = int(dur * SR); f = f1 + (f0 - f1) * np.exp(-tt(n) / .07)
    x = sine(f, n) * expdec(n, .45)
    x = np.tanh(x * drive) / np.tanh(drive)
    tr = lp(noise(int(.012 * SR), 11), 3000) * .6
    x[:len(tr)] += tr * np.linspace(1, 0, len(tr))
    return fade(x, .0005, .05).astype(np.float32)
def braam(dur=2.6, root=41.2, seed=21):
    n = int(dur * SR); t = tt(n)
    chord = [root, root * 1.4983, root * 2, root * 2.3784, root * 2.9966, root * 4]
    x = np.zeros(n, np.float32)
    for k, f in enumerate(chord):
        for d in (-.006, 0, .0055):
            x += saw(f * (1 + d) * (1 - .015 * np.exp(-t / .08)), n, ph=np.random.default_rng(seed + k).random()) * (.9 if k < 3 else .55)
    x = np.tanh(x * .55)
    # filter: snap open, then close slowly
    out = np.zeros_like(x); zi = None; blk = 256
    for b in range(0, n, blk):
        tb = b / SR
        fc = 150 + 2300 * (1 - np.exp(-tb / .03)) * np.exp(-tb / .55) + 180
        s_ = ss.butter(2, fc, 'lowpass', fs=SR, output='sos')
        if zi is None: zi = np.zeros((s_.shape[0], 2))
        out[b:b + blk], zi = ss.sosfilt(s_, x[b:b + blk], zi=zi)
    e = np.minimum(1, t / .012) * (np.exp(-t / .9) * .75 + .25 * np.exp(-t / 2.2))
    out = out * e
    st = np.stack([out, np.roll(out, 90) * .96], 1)       # widen
    return fade(st.astype(np.float32), .001, .3)
def crash(dur=2.2, seed=31):
    n = int(dur * SR); w = noise(n, seed)
    x = hp(w, 2500) * expdec(n, .7) * .5 + bp(w, 400, 4000) * expdec(n, .25) * .4
    return fade(x.astype(np.float32), .001, .2)
def thump(f=56, dur=.35, g=1.):
    n = int(dur * SR); fr = f + f * .8 * np.exp(-tt(n) / .02)
    return (sine(fr, n) * env_ad(n, .003, dur * .3) * g).astype(np.float32)
def pluck(f, dur=.2, bright=900):
    n = int(dur * SR)
    x = saw(f, n) + saw(f * 1.003, n) * .7 + sine(f / 2, n) * .6
    x = lp(x, bright) * env_ad(n, .002, .07)
    return fade(x.astype(np.float32), .001, .02)
def pad(freqs, dur, a=.9, r=1.2, cut=1100):
    n = int(dur * SR); t = tt(n); x = np.zeros(n, np.float32)
    for f in freqs:
        for d in (-.004, .0, .0045): x += saw(f * (1 + d), n, ph=rng.random())
    x = lp(x, cut, 2) * .2
    e = np.minimum(1, t / a) * np.minimum(1, (dur - t) / r)
    x = x * e
    return np.stack([x, np.roll(x, 200)], 1).astype(np.float32)
def tom(f=95, dur=.5):
    n = int(dur * SR); fr = f * (1 + .6 * np.exp(-tt(n) / .03))
    x = sine(fr, n) * expdec(n, .16) + bp(noise(n), 100, 900) * expdec(n, .03) * .35
    return np.tanh(x * 1.5).astype(np.float32)
def snare(g=1., dur=.22):
    n = int(dur * SR)
    x = hp(noise(n), 900) * expdec(n, .06) * .8 + sine(200 * (1 + .3 * np.exp(-tt(n) / .01)), n) * expdec(n, .04) * .6
    return (x * g).astype(np.float32)
# party kit
def kick(g=1.):
    n = int(.42 * SR); f = 46 + 110 * np.exp(-tt(n) / .028)
    x = sine(f, n) * env_ad(n, .001, .16)
    c = hp(noise(int(.004 * SR), 41), 1500) * .5; x[:len(c)] += c
    return (np.tanh(x * 1.7) * g).astype(np.float32)
def clap(g=1.):
    n = int(.3 * SR); w = bp(noise(n, 51), 900, 5200); e = np.zeros(n, np.float32)
    for k, d in enumerate((0, .011, .022)): i = int(d * SR); e[i:] += expdec(n - i, .006) * (.8 if k < 2 else 1)
    e += np.r_[np.zeros(int(.022 * SR)), expdec(n - int(.022 * SR), .07)] * .5
    return (w * e * g).astype(np.float32)
def hat(open_=False, g=1., seed=61):
    n = int((.18 if open_ else .05) * SR); x = hp(noise(n, seed), 7000, 4)
    return (x * expdec(n, .06 if open_ else .012) * g).astype(np.float32)
def supersaw(freqs, dur, cut=2600):
    n = int(dur * SR); x = np.zeros(n, np.float32)
    for f in freqs:
        for d in (-.011, -.005, 0, .005, .011): x += saw(f * (1 + d), n, ph=rng.random())
    x = lp(x, cut, 2) * .12
    st = np.stack([x, np.roll(x, 330)], 1)
    return st.astype(np.float32)

# ------------------------------------------------------------------ helpers on the timeline
def seg_of(k, i=None):
    return [s for s in SEG if s['k'] == k and (i is None or s.get('i') == i)]
music_gain = np.ones(N, np.float32)
def duck(t0, t1, ramp=.03):
    a, b = int(t0 * SR), int(t1 * SR); r = int(ramp * SR)
    music_gain[a:b] = 0
    music_gain[max(0, a - r):a] = np.minimum(music_gain[max(0, a - r):a], np.linspace(1, 0, a - max(0, a - r)))
    music_gain[b:b + r] = np.minimum(music_gain[b:b + r], np.linspace(0, 1, len(music_gain[b:b + r])))

E = {'E1': 41.20, 'G1': 49.0, 'A1': 55.0, 'B1': 61.74, 'C2': 65.41, 'D2': 73.42, 'E2': 82.41, 'F#2': 92.5, 'G2': 98.0, 'A2': 110.0, 'A#2': 116.54, 'B2': 123.47, 'C3': 130.81, 'D3': 146.83, 'E3': 164.81, 'G3': 196.0, 'B3': 246.94}

# ------------------------------------------------------------------ COLD OPEN
op = seg_of('open')[0]
put('sfx', static(.34, 1), 0, .55)
put('sfx', boom(1.4, 90, 32), .32, .85, verb=.25)
put('music', np.stack([sine(E['E1'], int(2.7 * SR)) * np.minimum(1, tt(int(2.7 * SR)) / .6)] * 2, 1) * .5, .32, 1.)
for k, tb in enumerate((.6, .85, 1.1, 1.35)): put('sfx', beep(1500 + 180 * k, .06), tb, .22, p=(-.6, .6, -.6, .6)[k])
for hb in (.45, 1.35, 2.25): put('music', thump(52, .35), hb, .9); put('music', thump(48, .3, .6), hb + .2, .9)
L1, L2 = 16, 24
for c in range(L1):
    tc = .6 + .7 * c / L1
    if c % 1 == 0: put('sfx', click(c, 1200 + 40 * (c % 3)), tc, .32, p=.1)
for c in range(0, L2, 2): put('sfx', click(100 + c, 1350), 1.7 + .6 * c / L2, .3, p=-.1)
put('sfx', whoosh(.55, 300, 7000, 8, .9), 2.47, .35, verb=.2)
put('sfx', riser(1.0, 80, 600, 4), 2.0, .25)

# ------------------------------------------------------------------ CCTV SCENES
OST = [['E2', 'E2', 'E3', 'E2', 'E2', 'G2', 'E2', 'A#2', 'E2', 'E2', 'E3', 'E2', 'D3', 'E2', 'B2', 'G2']]
STEP = .125                                                              # 16ths @ 120 BPM
for sc in seg_of('scene'):
    a, b, i = sc['a'], sc['b'], sc['i']; ts0, t0 = sc['ts0'], sc['t0']
    T = lambda u: a + (t0 + u - ts0)                                     # flip-relative -> global time
    dur = b - a
    # music bed (intensity grows scene by scene)
    k = 0; tt_ = a
    while tt_ < b - .28:
        note = OST[0][k % 16]
        put('music', pluck(E[note], .2, 700 + 140 * i), tt_, .42 + .04 * i, p=(-.25 if k % 2 else .25))
        if k % 2 == 0: put('music', tick(3400 if (k // 2) % 2 else 2700, .5), tt_, .22, p=(.5 if (k // 2) % 2 else -.5))
        if k % 8 == 0: put('music', thump(44, .4, .8), tt_, .55)
        if i >= 1 and k % 16 == 8: put('music', snare(.55), tt_, .45, verb=.35)
        if i >= 2 and k % 16 in (0, 3, 6): put('music', tom(92 if k % 16 else 78), tt_, .32, verb=.2)
        if i >= 3 and k % 4 == 2: put('music', hat(False, .5), tt_, .5, p=.3)
        k += 1; tt_ = a + k * STEP
    put('music', np.stack([sine(E['E1'], int(dur * SR)) * .5 + sine(E['B1'], int(dur * SR)) * .18] * 2, 1) * np.minimum(1, tt(int(dur * SR)) / .3)[:, None], a, .33)
    if i >= 2: put('music', pad([E['E2'], E['G2'], E['B2'], E['E3']], dur - .2, .7, .3, 900 + 200 * i), a, .55, verb=.3)
    # sfx
    put('sfx', glitch(.14, 40 + i), a, .5)
    put('sfx', beep(1900, .05), a + .18, .3); put('sfx', beep(1900, .05), a + .28, .3)
    put('sfx', beep(2400, .1), a + .45, .32)
    put('sfx', servo(.9, 160, 300), a + .35, .22, p=.2)
    put('sfx', alarm(4), T(.3), .2, p=-.15)
    put('sfx', servo(.5, 220, 420), T(1.0), .2, p=.2)
    put('sfx', glitch(.09, 60 + i), T(1.3), .45)
    put('sfx', whoosh(.3, 600, 6000, 70 + i, .85), T(1.3) - .22, .3)
    for q in range(6): put('sfx', beep(2600 + 400 * ((q * 7) % 3), .025, 0), T(1.38) + q * .1, .12, p=(-.4 if q % 2 else .4))
    put('sfx', glitch(.09, 80 + i), T(1.96), .45)
    for q, f in enumerate((1400, 1250, 1100, 950)): put('sfx', beep(f, .09, .3), T(2.2) + q * .38, .18)
    put('sfx', buzz(.34), T(3.6), .32); put('sfx', buzz(.34), T(3.6) + .42, .28)
    put('sfx', boom(1.0, 80, 30, 1.2), T(3.6), .45)
    put('sfx', glitch(.28, 90 + i), b - .28, .55)
    duck(b - .28, b + 2.2)
    put('sfx', riser(.9, 120, 700, 3 + i), b - 1.15, .18)

# ------------------------------------------------------------------ STINGS (logo + day card)
for st in seg_of('sting'):
    a, b, i = st['a'], st['b'], st['i']; d = b - a
    put('sfx', glitch(.1, 200 + i), a, .45)
    put('sfx', whoosh(.5, 200, 3500, 210 + i, .85), a - .05, .55, verb=.2)
    put('sfx', braam(2.4, E['E1'] * (1, 1, 2 ** (3 / 12), 2 ** (5 / 12))[i]), a + .42, .55, verb=.35)
    put('sfx', boom(1.6, 110, 30, 2.2), a + .42, .8)
    put('sfx', crash(2.0, 300 + i), a + .42, .32, verb=.3)
    put('sfx', tick(2200, 1.), a + .62, .25); put('sfx', tick(2600, 1.), a + .75, .25)
    put('sfx', whoosh(.45, 4000, 300, 220 + i, .25), b - .45, .45, verb=.2)

# ------------------------------------------------------------------ FINALE (entrance) -> drop
fin = seg_of('fin')[0]; a, b = fin['a'], fin['b']; FTS0 = .5
F = lambda ts: a + (ts - FTS0)
put('sfx', glitch(.14, 400), a, .5)
put('sfx', beep(1900, .05), a + .45, .3); put('sfx', beep(2400, .1), a + .6, .3)
for q in range(4): put('sfx', beep(2000 + 250 * q, .06), a + 1.0 + q * .12, .22, p=(-.5, .5, -.5, .5)[q])
k = 0; tt_ = a
wave0, wave1 = F(3.95), F(5.2)
while tt_ < b - .3:
    in_wave = wave0 - .05 < tt_ < wave1
    note = OST[0][k % 16]
    if not in_wave:
        put('music', pluck(E[note], .2, 1100), tt_, .5, p=(-.25 if k % 2 else .25))
        if k % 4 == 0: put('music', kick(.55), tt_, .6)
        if k % 8 == 4: put('music', snare(.6), tt_, .45, verb=.3)
    if k % 2 == 0: put('music', tick(3400 if (k // 2) % 2 else 2700, .5), tt_, .22, p=(.5 if (k // 2) % 2 else -.5))
    k += 1; tt_ = a + k * STEP
put('music', pad([E['E2'], E['B2'], E['E3'], E['G3']], wave0 - a, .5, .2, 1300), a, .5, verb=.3)
put('sfx', beep(880, .12, .4), wave0 + .05, .3); put('sfx', beep(1320, .16, .4), wave0 + .2, .3)        # "boop-beep" on the wave
put('music', pad([E['A2'], E['C3'], E['E3']], wave1 - wave0, .2, .2, 900), wave0, .35, verb=.4)
# build-up to the drop
rise = b - wave1
put('sfx', riser(rise + .05, 90, 1200, 77), wave1, .65)
nr = 0; tr = wave1
while tr < b - .32:
    put('music', snare(.35 + .75 * (tr - wave1) / rise), tr, .6, p=(-.2 if nr % 2 else .2))
    gap = .25 * (1 - .75 * (tr - wave1) / rise); tr += max(.0625, gap); nr += 1
put('sfx', alarm(2, 1500, 1000, .09), F(6.7), .18)
put('sfx', static(.3, 9), b - .3, .45)
duck(b - .32, b)

# ------------------------------------------------------------------ PARTY DROP + END CARD (120 BPM house)
pa = seg_of('party')[0]['a']; en = seg_of('end')[0]; END_T = en['b']
BEAT = .5
put('party', boom(1.6, 120, 32, 2.5), pa, .9); put('party', crash(2.6, 777), pa, .45, verb=.3)
PROG = [['E2', 'G2', 'B2', 'E3'], ['C2', 'G2', 'C3', 'E3'], ['G1', 'D2', 'G2', 'B2'], ['D2', 'A2', 'D3', 'F#2']]
nb = int((END_T - pa) / BEAT) + 1
pump = np.ones(N, np.float32)
for bt in range(nb):
    t = pa + bt * BEAT
    if t > END_T - .9: break
    put('party', kick(1.), t, .95)
    i0 = int(t * SR); L = int(.32 * SR); pump[i0:i0 + L] = np.minimum(pump[i0:i0 + L], .35 + .65 * (np.arange(min(L, N - i0)) / L) ** .6)
    if bt % 2 == 1: put('party', clap(1.), t, .55, verb=.25)
    put('party', hat(True, .55, 61 + bt), t + BEAT / 2, .5, p=.25)
    for q in (1, 3): put('party', hat(False, .35, 90 + bt * 4 + q), t + q * BEAT / 4, .4, p=-.3)
    chord = PROG[(bt // 4) % 4]
    put('party', pluck(E[chord[0]] / 2 * 2, .22, 500), t + BEAT / 2, .7)                        # off-beat bass
    if bt % 2 == 0:
        st = supersaw([E[c] * 2 for c in chord], BEAT * 2 - .02, 3200)
        put('party', st, t, .55, verb=.2)
put('party', riser(1.0, 200, 1600, 501), pa + 3.0, .25)
put('party', boom(1.8, 110, 30, 2.2), en['a'], .7); put('party', crash(2.8, 778), en['a'], .4, verb=.4)
ring_t = END_T - .9
put('party', braam(1.6, E['E1']), ring_t, .25, verb=.5); put('party', crash(1.2, 779), ring_t, .3, verb=.5)
for ch in range(2): BUS['party'][:, ch] *= pump if True else 1
# end fade
fo0, fo1 = int((END_T - .35) * SR), int(END_T * SR)
# ------------------------------------------------------------------ mix
BUS['music'] *= music_gain[:, None]
mix = BUS['music'] * .7 + BUS['sfx'] * 1. + BUS['party'] * 1.3
# reverb send
n_ir = int(2.2 * SR); ir = np.stack([noise(n_ir, 900), noise(n_ir, 901)], 1) * expdec(n_ir, .38)[:, None]
ir = lp(ir, 5000) * .06
wet = np.stack([ss.fftconvolve(BUS['verb'][:, c], ir[:, c])[:N] for c in range(2)], 1)
mix = mix + wet
mix[fo0:fo1] *= np.linspace(1, 0, fo1 - fo0)[:, None]; mix[fo1:] = 0
mix = hp(mix, 25)
pk = np.abs(mix).max(); mix = mix / pk * 1.6
mix = np.tanh(mix) / np.tanh(1.6) * .89
import wave
w = wave.open(sys.argv[2], 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
w.writeframes((np.clip(mix, -1, 1) * 32767).astype('<i2').tobytes()); w.close()
print('wrote', sys.argv[2], round(len(mix) / SR, 2), 's')
