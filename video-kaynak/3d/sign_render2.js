const { chromium } = require('playwright');const fs=require('fs');
const [,, html, outdir, mode, n, dur] = process.argv;
(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:1080,height:1920}});p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('file://'+html);await p.waitForFunction(()=>window.renderAt);fs.mkdirSync(outdir,{recursive:true});
const N=+n;for(let i=0;i<N;i++){const t=mode==='flip'?i/(N-1):i/30;await p.evaluate(([t,m])=>window.renderAt(t,m),[t,mode]);
 await p.locator('canvas').screenshot({path:`${outdir}/${String(i+1).padStart(4,'0')}.${mode==='flip'?'png':'jpg'}`,omitBackground:mode==='flip',type:mode==='flip'?'png':'jpeg',...(mode==='flip'?{}:{quality:92})});}
await b.close();})();
