# Reels v8 timeline on the beat grid of the user's song (151.23 BPM): writes clip/v8tl.js for the page
# and v8s/tl.json for the footage extraction. Segment boundaries, interlude cuts and background cuts land on beats.
import json, numpy as np
S='/tmp/claude-0/s/508744731057/scratchpad'
bpm,ph=np.load(S+'/v8a/grid.npy'); P=60/bpm
T=lambda k: ph+k*P
segs=[('g0',None),('i1',4),('i2',4),('g1',14),('i3',4),('g2',14),('i4',4),('g3',16),('i5',5),('g4',15),('i6',4),('g5',22)]
shots={'i1':[('i1a',11.75,2),('i1b',3.30,2)], 'i2':[('i2a',39.10,2),('i2b',78.20,2)],
       'i3':[('i3a',46.90,2),('i3b',7.00,2)], 'i4':[('i4a',31.70,1),('i4b',86.20,1),('i4c',61.90,2)],
       'i5':[('i5a',20.90,3),('i5b',25.50,2)], 'i6':[('i6a',54.10,1),('i6b',67.90,1),('i6c',73.70,2)]}
k=10; out=[]; tl_shots=[]
for name,nb in segs:
    if name=='g0': out.append(dict(g=0,start=0.0,len=T(10))); continue
    st=T(k); seg=dict(start=st,len=nb*P)
    if name[0]=='g': seg['g']=int(name[1])
    else:
        seg['f']=name; seg['shots']=[]; kk=k
        for sh,a,b in shots[name]:
            seg['shots'].append(dict(dir=sh,t=T(kk),n=b)); tl_shots.append(dict(dir=sh,src=a)); kk+=b
        assert kk==k+nb
    out.append(seg); k+=nb
END=T(k); print('END',END,'beats to',k)
# background chunks: [k_start, k_end) -> (src, a); 2x speed, red-glass grade
bgk=[(0,'A',1.0),(10,'B',7.6),(18,'A',56.0),(25,'A',30.5),(32,'A',62.0),(43,'A',17.5),(50,'A',72.0),
     (62,'A',82.0),(70,'A',36.0),(82,'B',24.5),(90,'A',44.0),(101,'A',11.0),(108,'A',24.0)]
bg=[]
for i,(kb,src,a) in enumerate(bgk):
    t0=0.0 if kb==0 else T(kb); t1=T(bgk[i+1][0]) if i+1<len(bgk) else END
    n=int(np.ceil((t1-t0)*30))+2; bg.append(dict(dir='c%02d'%i,t=t0,src=src,a=a,n=n,srcend=a+2*(t1-t0)))
    print(bg[-1]['dir'],src,f'{t0:6.3f}-{t1:6.3f} src {a}-{a+2*(t1-t0):.2f}')
js='window.TL='+json.dumps(dict(SEG=out,BG=[dict(dir=b['dir'],t=b['t'],n=b['n']) for b in bg],END=END,P=P,PH=ph))+';'
open(S+'/clip/v8tl.js','w').write(js)
json.dump(dict(bg=bg,shots=tl_shots),open(S+'/v8s/tl.json','w'),indent=1)
for s in out: print(s.get('f',s.get('g')), f"{s['start']:.3f} len {s['len']:.3f}")
