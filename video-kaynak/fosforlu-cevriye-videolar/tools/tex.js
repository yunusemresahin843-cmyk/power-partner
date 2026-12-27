// node tex.js <abs tex.html> <outdir> name1 name2 ...  -> <outdir>/<name>.png (transparent, ink box + pad)
const { chromium } = require('playwright');
const [,, html, out, ...names] = process.argv;
(async () => {
  const b = await chromium.launch();
  for (const n of names) {
    const p = await b.newPage({ viewport: { width: 1000, height: 1000 }, deviceScaleFactor: 1 });
    p.on('pageerror', e => console.log('ERR', n, e.message));
    await p.goto('file://' + html + '#' + n);
    await p.evaluate(async () => { await window.ready; });
    const [w, h] = await p.evaluate(() => window.TEXSIZE);
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(150);
    await p.screenshot({ path: `${out}/${n}.png`, omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } });
    console.log(n, w, h); await p.close();
  }
  await b.close();
})();
