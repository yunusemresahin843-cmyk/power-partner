// node ralpha.js <abs html> <outdir> <fps> <f0> <f1>  -> transparent PNG frames %05d.png
const { chromium } = require('playwright');
const [,, html, out, fps, f0, f1] = process.argv;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto('file://' + html);
  await p.evaluate(async () => { await window.ready; });
  const t0 = Date.now();
  for (let f = +f0; f < +f1; f++) {
    await p.evaluate(t => window.render(t), f / +fps);
    await p.screenshot({ path: `${out}/${String(f).padStart(5, '0')}.png`, omitBackground: true });
    if (f % 50 === 0) console.log('frame', f, ((Date.now() - t0) / 1000).toFixed(1) + 's');
  }
  await b.close();
})();
