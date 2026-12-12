# index.html (v7) -> index_v8.html: beat-timed segments from v8tl.js, faster footage, slower text.
S='/tmp/claude-0/s/508744731057/scratchpad/clip'
h=open(S+'/index.html').read()
def rep(a,b):
    global h; assert h.count(a)==1,(h.count(a),a[:80]); h=h.replace(a,b)
rep('<script>\nconst $=id=>','<script src="v8tl.js"></script>\n<script>\nconst $=id=>')
i=h.index('const SEG=[{g:0,len:3}'); j=h.index('const DUR=acc;')+len('const DUR=acc;')
h=h[:i]+'''// v8: segment lengths and cuts on the beat grid of the song (see v8tl.js); interlude shots play at 2x
const SEG=TL.SEG;
const DUR=TL.END;'''+h[j:]
rep('const INTRO=1.6;','const INTRO=1.6;\nconst KT=1.25,K0=1.1,KI=1.15; // text animation slow-down: cards, intro card, interlude overlays\nconst PC={pol1:252,pol2:246,pol3:252};')
rep("{const bi=$('bgimg');const src=`bgv2/${String(Math.min(1056,Math.floor(t*30+1e-6)+1)).padStart(4,'0')}.jpg`;",
    "{const bi=$('bgimg');let j=0;for(let q=0;q<TL.BG.length;q++)if(t>=TL.BG[q].t-1e-9)j=q;const c=TL.BG[j];"
    "const src=`bgv4/${c.dir}/${String(Math.min(c.n,Math.floor((t-c.t)*30+1e-6)+1)).padStart(3,'0')}.jpg`;")
rep('''    const fi=Math.min(seg.frames.length-1,Math.floor(lt*30+1e-6));
    const img=$('fimg');const src=seg.frames[fi];''','''    let si=0;seg.shots.forEach((x,q)=>{if(t>=x.t-1e-9)si=q});const sh=seg.shots[si];
    const fi=Math.min(80,Math.floor((t-sh.t)*60+1e-6)+1);
    const img=$('fimg');const src=`foot4/${sh.dir}/${String(fi).padStart(3,'0')}.jpg`;''')
rep('''    const cs=seg.cuts.filter(c=>c<=fi).pop()||0, ct=(lt*30-cs)/30;
    const punch=cs>0?''','''    const cs=si, ct=t-sh.t;
    const punch=cs>0?''')
rep('''    [...ov.querySelectorAll('.r')].forEach((el,i)=>{const s=.05+i*.12;if(el.classList.contains('eb'))ebAnim(el,lt,s);else reveal(el,lt,s,.6,40)});
    shine(ov,lt,.35);''','''    const lk=lt/KI;
    [...ov.querySelectorAll('.r')].forEach((el,i)=>{const s=.05+i*.12;if(el.classList.contains('eb'))ebAnim(el,lk,s);else reveal(el,lk,s,.6,40)});
    shine(ov,lk,.35);''')
rep('''  if(sc===0){
    const l0=lt;lt=lt-INTRO;''','''  const ltR=lt;if(sc>=1)lt=lt/KT;
  if(sc===0){
    const l0=lt;lt=(lt-INTRO)/K0;''')
rep('window._spark1=lt-1.7;','window._spark1=(lt-1.7)*KT;')
rep('''{const pf=Math.min(143,Math.floor(lt*30+1e-6));
     for(const [id,f] of POLS){const im=$(id+'img');const src=`foot2/${f}/${String(pf+1).padStart(3,'0')}.jpg`;''',
    '''{const pf=Math.floor(ltR*45+1e-6);
     for(const [id,f] of POLS){const im=$(id+'img');const src=`foot4/${f}/${String(Math.min(PC[f],pf+1)).padStart(3,'0')}.jpg`;''')
open(S+'/index_v8.html','w').write(h); print('ok',len(h))
