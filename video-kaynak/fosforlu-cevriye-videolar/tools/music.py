# Build a music bed of any length from the draft track: optional start offset, then beat-aligned 8-beat
# jumps back (each scored for spectral continuity) until the target length; fade out; -14 LUFS later.
# usage: music.py <draft.wav> <out.wav> <duration> [start_offset_s]
import numpy as np, wave, sys
src, out, DUR = sys.argv[1], sys.argv[2], float(sys.argv[3]); OFF = float(sys.argv[4]) if len(sys.argv) > 4 else 0.0
BEAT0, BEAT, L8 = 6.43, 0.4531, 3.632
w = wave.open(src); sr = w.getframerate()
x = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, 2).astype(np.float32) / 32768
m = x.mean(1); nfft, hop = 2048, 256; win = np.hanning(nfft)
F = np.array([np.abs(np.fft.rfft(m[i:i + nfft] * win))[:700] for i in range(0, len(m) - nfft, hop)])
F = np.log1p(F * 20); F -= F.mean(0); F /= np.linalg.norm(F, axis=1, keepdims=True) + 1e-9
ft = lambda t: int(round(t * sr / hop)); k = ft(0.45)
def score(J, L):
    a, b = ft(J), ft(J - L)
    if a + k >= len(F) or b - k < 0: return -1
    return 0.5 * (np.mean(np.sum(F[b:b + k] * F[a:a + k], 1)) + np.mean(np.sum(F[b - k:b] * F[a - k:a], 1)))
grid = BEAT0 + np.arange(0, 40) * BEAT
segs = []            # list of (src_start, src_end) in seconds
pos, cur = OFF, 0.0  # source position, output length
end_src = len(x) / sr - 0.05
while cur < DUR:
    room = end_src - pos
    if cur + room >= DUR:
        segs.append((pos, pos + (DUR - cur))); cur = DUR; break
    # jump before the source runs out: best beat J in (pos+2, end_src-0.6]
    cands = [J for J in grid if pos + 2.0 < J <= end_src - 0.6 and J - L8 > 6.5]
    J = max(cands, key=lambda J: score(J, L8))
    segs.append((pos, J - 0.035)); cur += (J - 0.035 - pos); pos = J - 0.035 - L8
print('segments', [(round(a, 3), round(b, 3)) for a, b in segs])
xf = int(0.025 * sr); y = None
for a, b in segs:
    s = x[int(a * sr):int(b * sr) + xf]
    if y is None: y = s
    else:
        u = np.linspace(0, 1, xf)[:, None]
        y = np.concatenate([y[:-xf], y[-xf:] * np.cos(u * np.pi / 2) + s[:xf] * np.sin(u * np.pi / 2), s[xf:]])
N = int(DUR * sr); y = y[:N]
if len(y) < N: y = np.concatenate([y, np.zeros((N - len(y), 2), np.float32)])
fo = int(min(1.4, DUR * 0.1) * sr); t = np.linspace(0, 1, fo)[:, None]; y[-fo:] *= np.cos(t * np.pi / 2) ** 1.6
fi = int(0.01 * sr); y[:fi] *= np.linspace(0, 1, fi)[:, None]
o = wave.open(out, 'wb'); o.setnchannels(2); o.setsampwidth(2); o.setframerate(sr)
o.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes()); o.close()
print('wrote', out, len(y) / sr)
