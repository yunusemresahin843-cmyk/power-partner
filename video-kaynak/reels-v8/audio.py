# Sesli v8: the user's own song (from their re-edit), lengthened bar-aligned to the v8 length.
# One splice: at beat 42 (phrase boundary) jump back 32 beats to beat 10 (the drop), sample-aligned by
# envelope cross-correlation: groove-continuous lag +28..+38 ms (hats/mids over 0.6-3.2 s), 10 ms equal-power crossfade just before the beat; fade-out at the end.
import json, numpy as np, scipy.io.wavfile as w, scipy.signal as ss
S='/tmp/claude-0/s/508744731057/scratchpad'
sr,x=w.read(S+'/v8a/song48.wav'); x=x.astype(np.float64)/32768
bpm,ph=np.load(S+'/v8a/grid.npy'); P=60/bpm; T=lambda k: ph+k*P
END=json.loads(open(S+'/clip/v8tl.js').read()[len('window.TL='):-1])['END']
sb=int(round(T(42)*sr)); sa0=int(round(T(10)*sr))
hp=ss.sosfilt(ss.butter(2,2000,'hp',fs=sr,output='sos'),x.mean(1)); env=np.convolve(np.abs(hp),np.ones(48)/48,'same')
lo=ss.sosfilt(ss.butter(2,150,'lp',fs=sr,output='sos'),x.mean(1)); envl=np.convolve(np.abs(lo),np.ones(96)/96,'same')
W=int(.6*sr); best=None
for lag in range(int(.028*sr),int(.038*sr)+1,2):
    a=sa0+lag
    c=np.corrcoef(env[sb-2400:sb+W],env[a-2400:a+W])[0,1]+np.corrcoef(envl[sb-2400:sb+W],envl[a-2400:a+W])[0,1]
    if best is None or c>best[0]: best=(c,lag)
for lag in range(best[1]-4,best[1]+5):
    a=sa0+lag; c=np.corrcoef(env[sb-2400:sb+W],env[a-2400:a+W])[0,1]+np.corrcoef(envl[sb-2400:sb+W],envl[a-2400:a+W])[0,1]
    if c>best[0]: best=(c,lag)
print('align score %.3f lag %.1f ms'%(best[0],best[1]/sr*1000))
sa=sa0+best[1]; D=sb-sa
d=np.diff(env[sb-int(.06*sr):sb+int(.04*sr)]); on=sb-int(.06*sr)+int(np.argmax(d))
print('onset at T42 %+.1f ms from grid'%((on-sb)/sr*1000))
J=on-int(.010*sr); X=int(.010*sr)  # just before the original's (early) phrase hit, so no double hit
fo=np.cos(np.linspace(0,np.pi/2,X))[:,None]; fi=np.sin(np.linspace(0,np.pi/2,X))[:,None]
seam=x[J-X:J]*fo+x[J-X-D:J-D]*fi
y=np.concatenate([x[:J-X],seam,x[J-D:]])
# whole track 20 ms later: centres the song's own micro-timing (phrase 1 ~+20 ms, after the seam ~-25 ms) on the cuts
SH=int(.020*sr); y=np.concatenate([np.zeros((SH,2)),y]); J+=SH
n=int(round(END*sr)); y=y[:n]; print('len',len(y)/sr,'need',END)
F=int(2.6*sr); g=np.ones(len(y)); g[-F:]=np.cos(np.linspace(0,np.pi/2,F))**1.6; y*=g[:,None]
print('peak',np.abs(y).max())
w.write(S+'/v8a/song_v8.wav',sr,(np.clip(y,-1,1)*32767).astype(np.int16))
json.dump({'SEG':[{'a':J/sr,'k':'seam'},{'a':T(10),'k':'drop'},{'a':END-2.6,'k':'fade'}]},open(S+'/v8a/marks.json','w'))
