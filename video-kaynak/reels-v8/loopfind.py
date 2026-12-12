import numpy as np, scipy.io.wavfile as w, scipy.signal as ss
S='/tmp/claude-0/s/508744731057/scratchpad'
sr,x=w.read(S+'/v8a/song48.wav'); x=x.astype(np.float32).mean(1)/32768
bpm,ph=np.load(S+'/v8a/grid.npy'); P=60/bpm
f,t,Z=ss.stft(x,sr,nperseg=4096,noverlap=4096-480); A=np.abs(Z)
# chroma
fm=f>40; pc=np.zeros((12,A.shape[1]))
midi=69+12*np.log2(np.maximum(f[fm],1)/440); cls=np.round(midi).astype(int)%12
for c in range(12): pc[c]=A[fm][cls==c].sum(0)
# log-mel-ish bands
edges=np.geomspace(40,16000,25); mel=np.array([A[(f>=edges[i])&(f<edges[i+1])].sum(0) for i in range(24)]); mel=np.log1p(mel*10)
nb=int((len(x)/sr-ph)/P)
def bsync(F):
    out=[]
    for k in range(nb):
        m=(t>=ph+k*P)&(t<ph+(k+1)*P); out.append(F[:,m].mean(1))
    return np.array(out)
C=bsync(pc); C/=np.linalg.norm(C,axis=1,keepdims=True)+1e-9
M=bsync(mel); M=(M-M.mean(0))/(M.std(0)+1e-9); M/=np.linalg.norm(M,axis=1,keepdims=True)+1e-9
print('beats',nb)
res=[]
for L in (24,32):
    for b in range(10+L,nb-1):
        a=b-L
        if a<10: continue
        wdw=6
        sc=np.mean([C[a-i]@C[b-i] for i in range(1,wdw+1)])*.5+np.mean([M[a-i]@M[b-i] for i in range(1,wdw+1)])*.5
        sa=np.mean([C[a+i]@C[b+i] for i in range(0,4) if b+i<nb])*.5+np.mean([M[a+i]@M[b+i] for i in range(0,4) if b+i<nb])*.5
        res.append((sc,sa,L,a,b,(a-10)%4))
res.sort(key=lambda r:-(r[0]+r[1]))
for r in [r for r in res if r[5]==0][:16]: print('pre-sim %.3f post-sim %.3f L=%d a=%d b=%d bar-phase %d  (a=%.2fs b=%.2fs)'%(r+(ph+r[3]*P,ph+r[4]*P)))
