// node rl.js <abs html> <query> <outdir> <fps> <f0> <f1> [step] -> <outdir>/back/%05d.png, <outdir>/front/%05d.png (transparent)
const { chromium } = require('playwright');
const fs = require('fs');
const [,, html, q, out, fps, f0, f1, step] = process.argv;
(async () => {
  fs.mkdirSync(out + '/back', { recursive: true }); fs.mkdirSync(out + '/front', { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  p.on('pageerror', e => console.log('ERR', e.message));
  p.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  await p.goto('file://' + html + (q && q !== '-' ? '?' + q : ''));
  await p.evaluate(async () => { await window.ready; });
  const PH = await p.evaluate(() => window.PAGEH || 1920);
  if (PH !== 1920) await p.setViewportSize({ width: 1080, height: PH });
  await p.evaluate(async () => { const ims = [...document.querySelectorAll('image')]; await Promise.all(ims.map(i => i.decode ? i.decode().catch(() => {}) : 0)); });
  await p.waitForTimeout(300);
  const t0 = Date.now(), st = +(step || 1);
  for (let f = +f0; f < +f1; f += st) {
    await p.evaluate(t => window.render(t), f / +fps);
    for (const L of ['back', 'front']) {
      await p.evaluate(L => window.setLayer(L), L);
      await p.screenshot({ path: `${out}/${L}/${String(f).padStart(5, '0')}.png`, omitBackground: true });
    }
    if (f % 60 === 0) console.log('frame', f, ((Date.now() - t0) / 1000).toFixed(1) + 's');
  }
  await b.close();
})();
