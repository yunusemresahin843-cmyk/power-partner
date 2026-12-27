// node astills.js <abs html> <outdir> <layer> t1,t2,...  -> <outdir>/s_<t>.png
const { chromium } = require('playwright');
const [,, html, out, layer, ts] = process.argv;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  p.on('pageerror', e => console.log('ERR', e.message));
  p.on('console', m => console.log('LOG', m.text()));
  await p.goto('file://' + html);
  await p.evaluate(async () => { await window.ready; });
  await p.evaluate(L => window.setLayer(L), layer);
  for (const t of ts.split(',').map(Number)) {
    await p.evaluate(t => window.render(t), t);
    await p.screenshot({ path: `${out}/s_${t.toFixed(2)}.png`, omitBackground: layer !== 'all' });
  }
  await b.close();
})();
