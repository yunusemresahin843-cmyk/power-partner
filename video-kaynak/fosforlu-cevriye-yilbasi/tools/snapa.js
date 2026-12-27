// node snapa.js <abs html#hash> <out.png> <w> <h> [transparent=1]  — waits for fonts + window.ready, screenshots
const { chromium } = require('playwright');
const [,, html, out, w, h, tr] = process.argv;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  p.on('pageerror', e => console.log('ERR', e.message));
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'log') console.log('LOG', m.text()); });
  await p.goto('file://' + html);
  await p.evaluate(async () => { await document.fonts.ready; if (window.ready) await window.ready; });
  // wait for images
  await p.evaluate(async () => { const ims = [...document.querySelectorAll('image,img')]; await Promise.all(ims.map(i => i.decode ? i.decode().catch(() => {}) : 0)); });
  await p.waitForTimeout(250);
  await p.screenshot({ path: out, omitBackground: tr !== '0' });
  await b.close();
})();
