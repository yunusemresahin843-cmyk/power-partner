const { chromium } = require('playwright');
const { spawn } = require('child_process');
const [,, html, out, mode, fpsArg] = process.argv;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  p.on('console', m => console.log('console:', m.text()));
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto('file://' + html);
  await p.evaluate(async () => { await Promise.all(['Anton','italic 900 20px "Playfair Display"','800 20px Montserrat','600 20px Montserrat'].map(f=>document.fonts.load(f.includes('px')?f:'20px '+f,'ĞİŞÇÖÜğışçöü₺'))); await document.fonts.ready; });
  const dur = await p.evaluate(() => window.DUR);
  if (mode === 'stills') {
    const ts = fpsArg.split(',').map(Number);
    for (const t of ts) { await p.evaluate(t => render(t), t); await p.screenshot({ path: `${out}/still_${t}.jpg`, quality: 80, type: 'jpeg' }); }
  } else {
    const fps = +fpsArg || 30, n = Math.round(dur * fps);
    const ff = spawn('ffmpeg', ['-y','-v','error','-f','image2pipe','-framerate',String(fps),'-i','-','-c:v','libx264','-pix_fmt','yuv420p','-crf','17','-preset','medium','-movflags','+faststart', out], { stdio: ['pipe','inherit','inherit'] });
    for (let i = 0; i < n; i++) {
      await p.evaluate(t => render(t), i / fps);
      const buf = await p.screenshot({ type: 'jpeg', quality: 95 });
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
      if (i % 90 === 0) console.log('frame', i, '/', n);
    }
    ff.stdin.end(); await new Promise(r => ff.on('close', r));
  }
  await b.close();
})();
