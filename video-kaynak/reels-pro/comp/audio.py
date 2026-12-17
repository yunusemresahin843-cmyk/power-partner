# Sound for the Liverpool Concert promo: the client's song on the edit's beat grid + restrained, designed SFX.
import json, os, wave
import numpy as np
from scipy import signal

HERE = os.path.dirname(os.path.abspath(__file__))
S = '/tmp/claude-0/s/508744731057/scratchpad/'
D = json.load(open(os.path.join(HERE, 'edl.json')))
P = D['P']; DUR = D['DUR']; SR = 48000
DELAY = 0.020                       # audio sits 20 ms behind picture (cuts land on frame boundaries after the beat)
def B(b): return b * P
rs = np.random.RandomState(11)

def read_wav(p):
    w = wave.open(p); n = w.getnframes(); ch = w.getnchannels()
    x = np.frombuffer(w.readframes(n), np.int16).reshape(-1, ch).astype(np.float32) / 32768
    return x if ch == 2 else np.repeat(x, 2, 1)
def write_wav(p, x):
    y = (np.clip(x, -1, 1) * 32767).astype(np.int16)
    w = wave.open(p, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(y.tobytes()); w.close()
def db(v): return 10 ** (v / 20)
def bp(x, lo, hi, order=4):
    sos = signal.butter(order, [lo, hi], btype='band', fs=SR, output='sos'); return signal.sosfilt(sos, x, axis=0)
def lp(x, f, order=4):
    sos = signal.butter(order, f, btype='low', fs=SR, output='sos'); return signal.sosfilt(sos, x, axis=0)
def hp(x, f, order=4):
    sos = signal.butter(order, f, btype='high', fs=SR, output='sos'); return signal.sosfilt(sos, x, axis=0)
def st(m, width=0.0):
    """mono -> stereo, optional decorrelated width"""
    if width <= 0: return np.stack([m, m], 1)
    d = int(0.011 * SR); r = np.concatenate([np.zeros(d), m[:-d]])
    return np.stack([m * (1 - width * 0.3) + r * width * 0.3, m * (1 - width * 0.3) - r * width * 0.3 + r * width * 0.3], 1)
def room(x, rt=0.35, mix=0.25, seed=3):
    n = int(rt * SR * 1.2); t = np.arange(n) / SR
    r = np.random.RandomState(seed)
    ir = np.stack([r.randn(n), r.randn(n)], 1) * np.exp(-6.9 * t / rt)[:, None]
    ir = lp(ir, 6000); ir /= np.sqrt((ir ** 2).sum(0, keepdims=True))
    wet = np.stack([signal.fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in range(2)], 1)
    return x * (1 - mix) + wet * mix

N = int(round(DUR * SR))
out = np.zeros((N, 2), np.float32)
def place(x, t, gain_db):
    i = int(round((t + DELAY) * SR)); x = x * db(gain_db)
    if i < 0: x = x[-i:]; i = 0
    j = min(N, i + len(x))
    if j > i: out[i:j] += x[:j - i]

# ------------------------------------------------------------------ music
song = read_wav(S + 'v8a/song48.wav')
s0 = 0.216 + D['K0'] * P - DELAY                 # song time heard at video t=0
t_hit = B(72)                                     # end hit (song k74) in video time
stop = t_hit + 0.30                               # music stops just before the next kick
i0 = int(round(s0 * SR)); n_mus = int(round((stop + DELAY) * SR))
mus = song[i0:i0 + n_mus].copy()

# break filter: the music drops to a muffled low-pass during the slow-motion break (b36-b40), opens on the slam
def tv_lowpass(x, cut_fn):
    f, tt, Z = signal.stft(x.T, fs=SR, nperseg=2048, noverlap=1536)
    tv = tt - DELAY
    cut = np.array([cut_fn(v) for v in tv])
    mask = 1 / (1 + (f[:, None] / cut[None, :]) ** 4)
    _, y = signal.istft(Z * mask[None], fs=SR, nperseg=2048, noverlap=1536)
    return y.T[:len(x)]
def cut_fn(t):
    a, b1, b2, c = B(36) - 0.03, B(36) + 0.18, B(39.0), B(40) - 0.01
    if t < a or t > c + 0.02: return 20000.0
    if t < b1: u = (t - a) / (b1 - a); return 20000 * (750 / 20000) ** u
    if t < b2: return 750.0
    u = min(1, (t - b2) / (c - b2)); return 750 * (20000 / 750) ** (u ** 2)
mus = tv_lowpass(mus, cut_fn).astype(np.float32)

# ring-out: fade the music right after the end hit and throw the hit into a long dark reverb
fade_n = int(0.07 * SR)
mus[-fade_n:] *= np.cos(np.linspace(0, np.pi / 2, fade_n))[:, None] ** 2
out[:len(mus)] += mus * db(-1.0)
seg0 = int(round((t_hit + DELAY - 0.05) * SR)); seg = out[seg0:seg0 + int(0.40 * SR)].copy()
seg *= np.hanning(len(seg) * 2)[len(seg):][:, None] ** 0.5
rt = 2.4; n_ir = int(rt * SR); tir = np.arange(n_ir) / SR
ir = np.stack([rs.randn(n_ir), rs.randn(n_ir)], 1) * np.exp(-6.9 * tir / rt)[:, None]
ir = lp(hp(ir, 120), 3800); ir /= np.sqrt((ir ** 2).sum(0, keepdims=True))
tail = np.stack([signal.fftconvolve(seg[:, c], ir[:, c]) for c in range(2)], 1)
tail = tail / (np.abs(tail).max() + 1e-9) * 0.45
place(tail, t_hit - 0.05, 0.0)

# ------------------------------------------------------------------ sfx
def env(n, a, tau):
    t = np.arange(n) / SR; return (1 - np.exp(-t / max(a, 1e-4))) * np.exp(-t / tau)
def sine_sweep(f0, f1, dur, tau_f):
    t = np.arange(int(dur * SR)) / SR; f = f1 + (f0 - f1) * np.exp(-t / tau_f)
    return np.sin(2 * np.pi * np.cumsum(f) / SR)
def relay_click(seed):
    r = np.random.RandomState(seed); n = int(0.18 * SR)
    hi = bp(r.randn(n), 1800, 7500) * env(n, 0.0004, 0.006)
    mid = bp(r.randn(n), 280, 1100) * env(n, 0.0006, 0.016) * 0.6
    body = np.sin(2 * np.pi * 150 * np.arange(n) / SR) * env(n, 0.001, 0.022) * 0.35
    x = hi + mid + body; return room(st(x / np.abs(x).max()), 0.3, 0.3, seed)
def thunk():
    n = int(0.5 * SR); x = sine_sweep(95, 48, 0.5, 0.05) * env(n, 0.002, 0.09) + bp(rs.randn(n), 200, 900) * env(n, 0.0005, 0.02) * 0.4
    return room(st(x / np.abs(x).max()), 0.4, 0.25)
def tick(seed, lo=3000, hi=9000):
    r = np.random.RandomState(seed); n = int(0.05 * SR)
    x = bp(r.randn(n), lo, hi) * env(n, 0.0003, 0.004); return st(x / np.abs(x).max())
def riser(dur, f0, f1, shape=2.2, seed=5):
    r = np.random.RandomState(seed); n = int(dur * SR); t = np.arange(n) / n
    x = r.randn(n); y = np.zeros(n)
    hop = 1024
    for k in range(0, n, hop):           # moving band-pass in blocks
        fc = f0 * (f1 / f0) ** t[min(k + hop // 2, n - 1)]
        blk = bp(x[max(0, k - 4096):k + hop], fc * 0.6, min(fc * 1.6, 20000), 2)[-min(hop, n - k):]
        y[k:k + hop] = blk
    y *= t ** shape
    y /= np.abs(y).max() + 1e-9
    return st(y, 1.0)
def impact(sub_f0=58, sub_f1=33, dur=1.1, crack=0.5):
    n = int(dur * SR)
    sub = sine_sweep(sub_f0, sub_f1, dur, 0.12) * env(n, 0.003, 0.42)
    cr = lp(rs.randn(n), 2400) * env(n, 0.0005, 0.035) * crack
    x = sub + cr; return room(st(x / np.abs(x).max()), 0.6, 0.18)
def whoosh(dur=0.42, peak=0.55, seed=9):
    r = np.random.RandomState(seed); n = int(dur * SR); t = np.arange(n) / n
    e = np.exp(-((t - peak) / 0.2) ** 2) * (t < peak) + np.exp(-((t - peak) / 0.13) ** 2) * (t >= peak)
    x = r.randn(n); y = np.zeros(n); hop = 512
    for k in range(0, n, hop):
        tk = t[min(k + hop // 2, n - 1)]; fc = 500 + 2600 * np.exp(-((tk - peak) / 0.22) ** 2)
        y[k:k + hop] = bp(x[max(0, k - 4096):k + hop], fc * 0.5, fc * 1.8, 2)[-min(hop, n - k):]
    y *= e; y /= np.abs(y).max() + 1e-9
    return st(y, 0.8)
def thud():
    n = int(0.25 * SR); x = sine_sweep(120, 70, 0.25, 0.03) * env(n, 0.001, 0.05) + bp(rs.randn(n), 900, 4000) * env(n, 0.0003, 0.006) * 0.5
    return room(st(x / np.abs(x).max()), 0.3, 0.2)

# opener: the marquee powers up (three circuits on the 8ths), the script flickers on
place(thunk(), B(0.5) - 0.004, -21)
for k, b in enumerate([0.5, 1.0, 1.5]): place(relay_click(20 + k), B(b) - 0.003, -19)
for k, tb in enumerate([B(2.0), B(2.0) + 0.05, B(2.25), B(2.25) + 0.035, B(2.5)]): place(tick(40 + k), tb, -33)
# build into the drop
r1 = riser(B(8) - B(4.5), 250, 6500, 2.6); place(r1, B(4.5), -23)
place(impact(), B(8) - 0.006, -13)
place(thud(), B(10) - 0.004, -24)
# whips
for b in (12, 24, 48):
    w = whoosh(0.42, 0.5, 60 + b); place(w, B(b) - 0.21, -19)
# box slams
for b in (16, 28, 44, 52): place(thud(), B(b) - 0.004, -25)
# break: muffled music, riser into the phrase-2 slam
r2 = riser(B(40) - B(38.0), 300, 7000, 2.4, seed=8); place(r2, B(38.0), -22)
place(impact(62, 36, 1.0, 0.6), B(40) - 0.006, -14)
# into the final: reverse swell, table ticks
w = whoosh(0.5, 0.8, 77); place(w, B(60) - 0.4, -21)
for i in range(7): place(tick(90 + i, 2500, 7000), B(61.75 + i * 0.5), -34)
# end hit weight
place(impact(52, 34, 1.6, 0.35), t_hit - 0.006, -15)

# ------------------------------------------------------------------ master: fades, soft limit
n_fo = int(0.5 * SR); out[-n_fo:] *= np.cos(np.linspace(0, np.pi / 2, n_fo))[:, None] ** 1.5
n_fi = int(0.012 * SR); out[:n_fi] *= np.linspace(0, 1, n_fi)[:, None]
pk = np.abs(out).max(); print('pre-limit peak dB %.2f' % (20 * np.log10(pk)))
th = db(-3.0)
def soft(x):
    a = np.abs(x); over = a > th
    y = x.copy(); y[over] = np.sign(x[over]) * (th + (1 - th) * np.tanh((a[over] - th) / (1 - th)))
    return y
out = soft(out)
pk2 = np.abs(out).max()
if pk2 > db(-1.0): out *= db(-1.0) / pk2
print('final peak dB %.2f' % (20 * np.log10(np.abs(out).max())))
write_wav(S + 'pro/audio_pro.wav', out)
print('wrote', len(out) / SR, 's')
