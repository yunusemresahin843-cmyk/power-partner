const { chromium } = require('playwright');
const fs=require('fs');
const [,, html, outdir, mode, times] = process.argv;
(async()=>{
  const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const p=await b.newPage({viewport:{width:1080,height:1920}});
  p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>{if(m.type()==='error')console.log('console',m.text())});
  await p.goto('file://'+html);await p.waitForFunction(()=>window.renderAt);
  fs.mkdirSync(outdir,{recursive:true});
  let ts;
  if(times.startsWith('seq:')){const [,dur,fps]=times.split(':');const n=Math.round(+dur*+fps);ts=[...Array(n)].map((_,i)=>i/+fps)}else ts=times.split(',').map(Number);
  let i=0;const t0=Date.now();
  for(const t of ts){await p.evaluate(([t,m])=>window.renderAt(t,m),[t,mode]);
    await p.locator('canvas').screenshot({path:`${outdir}/${times.startsWith('seq:')?String(++i).padStart(4,'0'):'t_'+t}.jpg`,type:'jpeg',quality:92});
    if(i%30===1)console.log('frame',i,((Date.now()-t0)/1000).toFixed(1)+'s');}
  await b.close();
})();
