# Upbeat 120 BPM house score for the fun reel (fun.html timeline: intro 0-3, day cards 3/7/11/15, end card 19-23).
#   usage: sfx_fun.py out.wav
import sys, wave, numpy as np
import scipy.signal as ss
SR = 48000; DUR = 23.0; N = int(DUR * SR)
BUS = {k: np.zeros((N, 2), np.float32) for k in ('drum', 'mus', 'arp', 'fx', 'verb', 'dly')}
rng = np.random.default_rng(11)

# ------------------------------------------------------------------ dsp helpers
def tt(n): return np.arange(n) / SR
def sos(kind, f, order=2): return ss.butter(order, f, kind, fs=SR, output='sos')
def lp(x, f, o=2): return ss.sosfilt(sos('lowpass', f, o), x, axis=0)
def hp(x, f, o=2): return ss.sosfilt(sos('highpass', f, o), x, axis=0)
def bp(x, lo, hi, o=2): return ss.sosfilt(sos('bandpass', [lo, hi], o), x, axis=0)
def noise(n, seed=None):
    r = np.random.default_rng(seed) if seed is not None else rng
    return r.standard_normal(n).astype(np.float32)
def saw(f, n, ph=0.):
    f = np.broadcast_to(np.asarray(f, np.float64), (n,))
    phase = (np.cumsum(f) / SR + ph) % 1.
    s = 2 * phase - 1; dt = f / SR
    m1 = phase < dt; t1 = phase[m1] / dt[m1]; s[m1] -= t1 + t1 - t1 * t1 - 1
    m2 = phase > 1 - dt; t2 = (phase[m2] - 1) / dt[m2]; s[m2] -= t2 * t2 + t2 + t2 + 1
    return s.astype(np.float32)
def sine(f, n, ph=0.):
    f = np.broadcast_to(np.asarray(f, np.float64), (n,))
    return np.sin(2 * np.pi * (np.cumsum(f) / SR + ph)).astype(np.float32)
def expdec(n, tau): return np.exp(-tt(n) / tau).astype(np.float32)
def env_ad(n, a, tau):
    e = expdec(n, tau); na = max(1, int(a * SR)); e[:na] *= np.linspace(0, 1, na); return e
def fade(x, fi=.003, fo=.01):
    x = x.copy(); n = len(x); a = min(n // 2, int(fi * SR)); b = min(n // 2, int(fo * SR))
    sh = (lambda v: v[:, None]) if x.ndim == 2 else (lambda v: v)
    if a: x[:a] *= sh(np.linspace(0, 1, a))
    if b: x[-b:] *= sh(np.linspace(1, 0, b))
    return x
def tv_filter(x, fc, kind='lowpass', block=128):
    """time-varying 2-pole filter; fc(t_seconds_array_of_block_starts) -> cutoff."""
    n = len(x); out = np.zeros_like(x); zi = None
    for b in range(0, n, block):
        f = float(min(max(fc(b / SR), 25), SR / 2 * .95))
        s_ = ss.butter(2, f, kind, fs=SR, output='sos')
        if zi is None: zi = np.zeros((s_.shape[0], 2) + x.shape[1:])
        out[b:b + block], zi = ss.sosfilt(s_, x[b:b + block], axis=0, zi=zi)
    return out
def sweep_bp(x, f0, f1, q=1.2, block=256):
    n = len(x); out = np.zeros_like(x); zi = None; nb = (n + block - 1) // block
    for b in range(nb):
        f = f0 * (f1 / f0) ** (b / max(1, nb - 1)); bw = f / (2 * q)
        s_ = ss.butter(1, [max(20, f - bw), min(SR / 2 * .95, f + bw)], 'bandpass', fs=SR, output='sos')
        if zi is None: zi = np.zeros((s_.shape[0], 2))
        out[b * block:(b + 1) * block], zi = ss.sosfilt(s_, x[b * block:(b + 1) * block], zi=zi)
    return out
def pan2(x, p=0.):
    a = (np.asarray(p) + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)], 1).astype(np.float32)
def put(bus, x, t, g=1., p=0., verb=0., dly=0.):
    if x.ndim == 1: x = pan2(x, p)
    i = int(round(t * SR))
    if i >= N: return
    if i < 0: x = x[-i:]; i = 0
    m = min(len(x), N - i)
    BUS[bus][i:i + m] += x[:m] * g
    if verb: BUS['verb'][i:i + m] += x[:m] * g * verb
    if dly: BUS['dly'][i:i + m] += x[:m] * g * dly
NOTE = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}
def nf(s): return 440. * 2 ** ((12 * (int(s[-1]) + 1) + NOTE[s[:-1]] - 69) / 12)

# ------------------------------------------------------------------ instruments
def kick(g=1.):
    n = int(.36 * SR); t = tt(n); f = 50 + 135 * np.exp(-t / .021) + 22 * np.exp(-t / .1)
    x = sine(f, n) * env_ad(n, .0008, .14)
    c = hp(noise(int(.005 * SR), 41), 1800) * .55; x[:len(c)] += c * np.linspace(1, 0, len(c))
    return (np.tanh(x * 2.) / np.tanh(2.) * g).astype(np.float32)
def clap(g=1., seed=51):
    n = int(.32 * SR); w = bp(noise(n, seed), 850, 5600); e = np.zeros(n, np.float32)
    for k, d in enumerate((0, .010, .021)): i = int(d * SR); e[i:] += expdec(n - i, .0055) * (.75 if k < 2 else 1)
    j = int(.021 * SR); e[j:] += expdec(n - j, .085) * .55
    body = sine(np.full(n, 210.), n) * expdec(n, .03) * .25
    return ((w * e + body) * g).astype(np.float32)
def hat(open_=False, g=1., seed=61):
    n = int((.2 if open_ else .045) * SR); x = hp(noise(n, seed), 7500, 4)
    return (x * env_ad(n, .001, .07 if open_ else .011) * g).astype(np.float32)
def shaker(g=1., seed=0):
    n = int(.07 * SR); x = bp(noise(n, seed), 4800, 11000)
    return (x * env_ad(n, .012, .02) * g).astype(np.float32)
def snare(g=1., pitch=1., seed=0):
    n = int(.2 * SR); t = tt(n)
    x = hp(noise(n, seed), 1200) * expdec(n, .055) * .75 + sine(200 * pitch * (1 + .35 * np.exp(-t / .01)), n) * expdec(n, .045) * .55
    return (x * g).astype(np.float32)
def crash(dur=2.4, seed=31):
    n = int(dur * SR); w = noise(n, seed)
    x = hp(w, 3000) * expdec(n, .8) * .5 + bp(w, 500, 5000) * expdec(n, .22) * .35
    return fade(x.astype(np.float32), .001, .25)
def boom(dur=1.4, f0=120, f1=36, drive=2.):
    n = int(dur * SR); f = f1 + (f0 - f1) * np.exp(-tt(n) / .07)
    x = sine(f, n) * expdec(n, .42); x = np.tanh(x * drive) / np.tanh(drive)
    return fade(x.astype(np.float32), .0005, .06)
def whoosh(dur, f0=300, f1=7000, seed=5, peak=.85):
    n = int(dur * SR); x = sweep_bp(noise(n, seed), f0, f1)
    t = tt(n) / dur; e = np.where(t < peak, (t / peak) ** 2, ((1 - t) / (1 - peak)) ** 1.2)
    return (x * e * 1.5).astype(np.float32)
def riser(dur, f0=160, f1=1300, seed=9):
    n = int(dur * SR); t = tt(n) / dur; f = f0 * (f1 / f0) ** (t ** 1.5)
    x = saw(f, n) * .3 + saw(f * 1.5, n) * .18 + saw(f * 2.003, n) * .14
    x = tv_filter(x, lambda s: 400 * (9000 / 400) ** min(1, s / dur))
    w = sweep_bp(noise(n, seed), 500, 9500, .9) * 1.1
    return ((x + w) * t ** 2.2).astype(np.float32)
def revcym(dur=.6, seed=7):
    x = crash(dur + .1, seed)[::-1][-int(dur * SR):].copy()
    return fade(x, .02, .004)
def stab(freqs, dur=.26, top=6200, seed=0):
    n = int(dur * SR); t = tt(n); x = np.zeros(n, np.float32); r = np.random.default_rng(seed)
    for f in freqs:
        for d in (-.013, -.0065, 0, .0065, .013): x += saw(f * (1 + d), n, ph=r.random())
    x = tv_filter(x, lambda s: 650 + (top - 650) * np.exp(-s / .085))
    e = np.minimum(1, t / .002) * (np.exp(-t / .11) * .8 + np.exp(-t / .35) * .2)
    x = x * e * .085
    return fade(np.stack([x, np.roll(x, 260)], 1).astype(np.float32), .001, .02)
def pad(freqs, dur, cut=1500, seed=0):
    n = int(dur * SR); t = tt(n); x = np.zeros(n, np.float32); r = np.random.default_rng(seed)
    for f in freqs:
        for d in (-.005, 0, .005): x += saw(f * (1 + d), n, ph=r.random())
    x = lp(x, cut) * .05 * np.minimum(1, t / .08) * np.minimum(1, (dur - t) / .1)
    return np.stack([x, np.roll(x, 420)], 1).astype(np.float32)
def bass(f, dur=.21):
    n = int(dur * SR); t = tt(n)
    x = saw(f, n) * .55 + saw(f * 1.004, n) * .35 + sine(f, n) * .9
    x = tv_filter(x, lambda s: 320 + 1500 * np.exp(-s / .05))
    return fade((np.tanh(x * env_ad(n, .003, .12) * 1.4)).astype(np.float32), .002, .03)
def pluck(f, dur=.17):
    n = int(dur * SR); t = tt(n)
    x = saw(f, n) * .6 + saw(f * 2.002, n) * .2 + sine(f, n) * .4
    x = tv_filter(x, lambda s: 900 + 5200 * np.exp(-s / .04))
    return fade((x * env_ad(n, .001, .075)).astype(np.float32), .001, .02)

# ------------------------------------------------------------------ arrangement
BEAT = .5; S16 = BEAT / 4; DROP = 3.0; GEND = 21.0
BOUND = [7.0, 11.0, 15.0, 19.0]
CH = {'G': ['G3', 'B3', 'D4', 'G4'], 'D': ['F#3', 'A3', 'D4', 'F#4'], 'Em': ['G3', 'B3', 'E4', 'G4'], 'C': ['G3', 'C4', 'E4', 'G4']}
ROOT = {'G': 'G2', 'D': 'D2', 'Em': 'E2', 'C': 'C2'}
ARP = {'G': ['G4', 'B4', 'D5', 'G5'], 'D': ['F#4', 'A4', 'D5', 'F#5'], 'Em': ['E4', 'G4', 'B4', 'E5'], 'C': ['E4', 'G4', 'C5', 'E5']}
ARP_PAT = [[0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 1, 3, 2], [3, 2, 1, 2, 3, 2, 0, 2, 3, 2, 1, 2, 0, 1, 2, 3]]
BARS = [(-1., 'C'), (1., 'D')] + [(3. + 2 * k, c) for k, c in enumerate(['G', 'D', 'Em', 'C', 'G', 'D', 'Em', 'C', 'G'])]
STAB_STEPS = (0, 3, 6, 8, 11, 14)
pump_t = []
for bi, (b0, c) in enumerate(BARS):
    chord = [nf(s) for s in CH[c]]; root = nf(ROOT[c]); arp = [nf(s) for s in ARP[c]]
    if b0 >= DROP: put('mus', pad(chord[:3], 2.0, 1400, bi), b0, 1.0, verb=.35)
    elif b0 + 2 > 0: put('mus', pad(chord[:3], 2.0, 1400, bi), max(b0, 0.), .9, verb=.3)
    for s in range(16):
        t = b0 + s * S16
        if t < 0 or t >= GEND: continue
        intro = t < DROP; fillzone = any(B - BEAT <= t < B for B in BOUND)
        # drums
        if s % 4 == 0:
            put('drum', kick(1.), t, .95 if not intro else .85); pump_t.append(t)
        if s in (4, 12) and (t >= DROP or t < 2.0): put('drum', clap(1., 51 + s), t, .5 if not intro else .38, verb=.22)
        if s % 4 == 2 and t >= 1.0: put('drum', hat(True, .5, 61 + bi * 16 + s), t, .42 if not intro else .3, p=.22)
        if t >= DROP and s % 2 == 1: put('drum', hat(False, .35, 90 + bi * 16 + s), t, .3, p=-.28)
        if t >= DROP: put('drum', shaker(.22 + .1 * (s % 2), 200 + bi * 16 + s), t, .55, p=.35)
        # bass (off-beats + octave bounce)
        if s % 4 == 2 and t >= 1.0: put('mus', bass(root, .21), t, .62)
        if s in (7, 15) and t >= DROP and not fillzone: put('mus', bass(root * 2, .12), t, .28)
        # chord stabs
        if s in STAB_STEPS: put('mus', stab(chord, .26, 6400, bi * 31 + s), t, .9 if not intro else .75, verb=.18)
        # arp hook
        if t >= DROP:
            pat = ARP_PAT[bi % 2]; put('arp', pluck(arp[pat[s]]), t, .2 + .06 * (s % 4 == 0), p=(-.25 if s % 2 else .25), dly=.42)

# fills at block changes (snare roll + whoosh + reverse cymbal -> crash)
for B in BOUND:
    for k in range(4): put('fx', snare(.3 + .13 * k, 1 + .06 * k, 300 + k), B - BEAT + k * S16, .55, verb=.15)
    put('fx', whoosh(.5, 400, 7500, int(B * 10)), B - .44, .32, p=-.2)
    put('fx', revcym(.55, int(B)), B - .55, .32)
    put('fx', crash(2.2, int(B * 7)), B, .42, verb=.3)
put('fx', boom(1.6, 125, 33, 2.3), 19.0, .75)

# intro: impact, filter build, snare roll, riser, pre-drop gap, DROP
put('fx', boom(1.2, 110, 40, 1.8), 0.0, .45); put('fx', crash(1.8, 5), 0.0, .28, verb=.3)
put('fx', riser(2.4, 160, 1300, 9), DROP - 2.4, .3)
for k in range(4): put('fx', snare(.25 + .06 * k, 1., 400 + k), 2.0 + k * S16, .55)
for k in range(6): put('fx', snare(.45 + .07 * k, 1 + .05 * k, 410 + k), 2.5 + k * S16 / 2, .55)
i0, i1 = int(0 * SR), int(DROP * SR)
BUS['mus'][i0:i1] = tv_filter(BUS['mus'][i0:i1], lambda s: 380 * (11000 / 380) ** min(1, (s / 2.9) ** 1.6))
g0, g1 = int((DROP - .125) * SR), int(DROP * SR)
for k in ('mus', 'drum'): BUS[k][g0:g1] *= 0.; BUS[k][g0 - 240:g0] *= np.linspace(1, 0, 240)[:, None]
put('fx', boom(1.6, 125, 32, 2.4), DROP, .8); put('fx', crash(2.6, 777), DROP, .45, verb=.35)

# ending: last fill into 21.0, then the final hit rings out
for k in range(4): put('fx', snare(.3 + .14 * k, 1 + .07 * k, 500 + k), GEND - BEAT + k * S16, .55, verb=.2)
put('fx', whoosh(.5, 400, 8000, 55), GEND - .44, .3)
put('drum', kick(1.), GEND, .95); put('fx', boom(2.0, 115, 30, 2.2), GEND, .8); put('fx', crash(2.0, 999), GEND, .45, verb=.45)
G = [nf(s) for s in ('G2', 'D3', 'G3', 'B3', 'D4', 'G4')]
fin = stab(G, 2.0, 7000, 77); n = len(fin); fin *= (np.exp(-tt(n) / .7) / (np.exp(-tt(n) / .11) * .8 + np.exp(-tt(n) / .35) * .2 + 1e-4) * .55)[:, None].clip(0, 4)
put('fx', fade(fin, .001, .4), GEND, .8, verb=.5)
put('fx', pluck(nf('G5'), .5), GEND, .3, dly=.6)

# sidechain pump on the music + arp buses
pump = np.ones(N, np.float32); L = int(.3 * SR)
for t in pump_t:
    i = int(t * SR); m = min(L, N - i)
    pump[i:i + m] = np.minimum(pump[i:i + m], .32 + .68 * (np.arange(m) / L) ** .65)
for k in ('mus', 'arp'): BUS[k] *= pump[:, None]

# ping-pong delay (dotted eighth) and reverb
D = int(.375 * SR); dl = BUS['dly']; wet_d = np.zeros_like(dl); src = lp(hp(dl, 400), 5000); fb = .42
for k in range(1, 6):
    sh = D * k
    if sh >= N: break
    ch = k % 2; wet_d[sh:, ch] += src[:N - sh, 0 if ch else 1] * fb ** (k - 1) * .55
n_ir = int(1.8 * SR); ir = np.stack([noise(n_ir, 900), noise(n_ir, 901)], 1) * expdec(n_ir, .32)[:, None]
ir = lp(hp(ir, 300), 6000) * .055
wet = np.stack([ss.fftconvolve(BUS['verb'][:, c], ir[:, c])[:N] for c in range(2)], 1)

mix = BUS['drum'] * 1.0 + BUS['mus'] * .95 + BUS['arp'] * .9 + BUS['fx'] * .95 + wet + wet_d * .8
fo0, fo1 = int((DUR - .38) * SR), int((DUR - .02) * SR)
mix[fo0:fo1] *= np.linspace(1, 0, fo1 - fo0)[:, None]; mix[fo1:] = 0
mix = hp(mix, 28)
pk = np.abs(mix).max(); mix = mix / pk * 1.7
mix = np.tanh(mix) / np.tanh(1.7) * .89
w = wave.open(sys.argv[1], 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
w.writeframes((np.clip(mix, -1, 1) * 32767).astype('<i2').tobytes()); w.close()
rms = lambda a, b: 20 * np.log10(np.sqrt((mix[int(a * SR):int(b * SR)] ** 2).mean()) + 1e-9)
print('wrote', sys.argv[1], round(len(mix) / SR, 2), 's |', ' '.join(f'{a}-{b}:{rms(a, b):.1f}dB' for a, b in ((0, 3), (3, 7), (7, 11), (11, 15), (15, 19), (19, 21), (21, 23))))
