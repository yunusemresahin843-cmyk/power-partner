# Extend the draft's music bed to 20 s with one beat-aligned 8-beat jump, then fade out.
import numpy as np, wave, sys
src, out = sys.argv[1], sys.argv[2]
J, L, DUR, XF = 14.133, 3.632, 20.0, 0.025
w = wave.open(src); sr = w.getframerate(); n = w.getnframes()
x = np.frombuffer(w.readframes(n), np.int16).reshape(-1, 2).astype(np.float32) / 32768
j = int(round((J - 0.035) * sr))          # finish the crossfade just before the beat
b = j - int(round(L * sr)); xf = int(XF * sr)
u = np.linspace(0, 1, xf)[:, None]
g_out, g_in = np.cos(u * np.pi / 2), np.sin(u * np.pi / 2)  # equal-power
y = np.concatenate([x[:j], x[j:j + xf] * g_out + x[b:b + xf] * g_in, x[b + xf:]])
N = int(DUR * sr); y = y[:N]
assert len(y) == N, (len(y), N)
fo = int(1.4 * sr); t = np.linspace(0, 1, fo)[:, None]
y[-fo:] *= (np.cos(t * np.pi / 2) ** 1.6)
fi = int(0.01 * sr); y[:fi] *= np.linspace(0, 1, fi)[:, None]
o = wave.open(out, 'wb'); o.setnchannels(2); o.setsampwidth(2); o.setframerate(sr)
o.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes()); o.close()
print('wrote', out, len(y) / sr, 's')
