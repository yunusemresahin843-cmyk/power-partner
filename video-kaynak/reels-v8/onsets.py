# per-beat onset deviation from the fitted grid (hi-band and low-band envelopes), to pick a splice pair
# whose beats sit at the same micro-timing
import numpy as np, scipy.io.wavfile as w, scipy.signal as ss
S='/tmp/claude-0/s/508744731057/scratchpad'
sr,x=w.read(S+'/v8a/song48.wav'); x=x.astype(np.float64).mean(1)/32768
bpm,ph=np.load(S+'/v8a/grid.npy'); P=60/bpm; T=lambda k: ph+k*P
hp=ss.sosfilt(ss.butter(2,2000,'hp',fs=sr,output='sos'),x); eh=np.convolve(np.abs(hp),np.ones(96)/96,'same')
lo=ss.sosfilt(ss.butter(4,120,'lp',fs=sr,output='sos'),x); el=np.sqrt(np.convolve(lo**2,np.ones(480)/480,'same'))
def dev(env,k,win=.07):
    c=int(T(k)*sr); a=c-int(win*sr); seg=env[a:c+int(win*sr)]; d=np.diff(seg); i=np.argmax(d); return (a+i-c)/sr*1000, d[i]
nb=96
H=np.array([dev(eh,k) for k in range(nb)]); L=np.array([dev(el,k) for k in range(nb)])
np.save(S+'/v8a/onsets.npy',np.stack([H,L]))
print('beat: hi-dev(ms) lo-dev(ms) lo-strength')
for k in range(8,nb):
    print(f'{k:3d} {T(k):6.2f}s hi {H[k,0]:+6.1f} lo {L[k,0]:+6.1f} {L[k,1]*1e4:6.2f}', end='   ' if k%3!=2 else '\n')
