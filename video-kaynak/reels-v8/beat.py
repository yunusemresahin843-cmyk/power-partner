import sys, numpy as np, scipy.io.wavfile as w, scipy.signal as ss
sr,x=w.read(sys.argv[1]); x=x.astype(np.float32).mean(1); x/=np.abs(x).max()
hop=240; fr=sr/hop  # 200 Hz
f,t,Z=ss.stft(x,sr,nperseg=2048,noverlap=2048-hop); A=np.abs(Z)
def flux(lo,hi):
    m=(f>=lo)&(f<hi); M=np.log1p(A[m]*100); d=np.maximum(0,np.diff(M,axis=1)).sum(0)
    d=ss.filtfilt(*ss.butter(2,20/(fr/2)),d); return (d-d.mean())/d.std()
full=flux(30,8000); kick=flux(30,150); hat=flux(5000,10000)
T=np.arange(len(full))/fr
def score(env,bpm,ph,t0=4.0,t1=38.3):
    P=60/bpm; k=np.arange(np.ceil((t0-ph)/P),np.floor((t1-ph)/P)+1); tt=ph+k*P
    return np.interp(tt,T,env).mean()
best=(-9,0,0)
for bpm in np.arange(148,156,0.01):
    P=60/bpm
    for ph in np.arange(0,P,0.004):
        s=score(full,bpm,ph)
        if s>best[0]: best=(s,bpm,ph)
print('full best',best)
s,bpm,ph=best; P=60/bpm
# refine phase per section to check drift
for a in range(4,38,6):
    bb=(-9,0)
    for d in np.arange(-0.06,0.061,0.002):
        sc=score(full,bpm,ph+d,a,a+6)
        if sc>bb[0]: bb=(sc,d)
    print(f'sect {a}-{a+6}: best phase offset {bb[1]*1000:+.0f} ms (score {bb[0]:.2f})')
# downbeat: which beat index mod 4 has strongest kick
k=np.arange(np.ceil((4-ph)/P),np.floor((38.3-ph)/P)+1); tt=ph+k*P
kv=np.interp(tt,T,kick)
for m in range(4): print('mod',m,'kick',kv[(k%4)==m].mean().round(2),'full',np.interp(tt,T,full)[(k%4)==m].mean().round(2))
# energy jump (drop) time
e=np.sqrt(ss.filtfilt(*ss.butter(2,4/(sr/2)),x**2).clip(0))
for tq in np.arange(2.8,4.6,0.1): print(f'{tq:.1f}:{e[int(tq*sr)]:.3f}',end='  ')
print()
np.save(sys.argv[2],np.array([bpm,ph]))
