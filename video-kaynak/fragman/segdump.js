const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + process.argv[2]);
  const j = await p.evaluate(() => JSON.stringify({DUR, SEG: SEG.map(s => ({k: s.k, a: s.a, b: s.b, i: s.i, ts0: s.s ? s.s.ts0 : null, t0: s.s ? s.s.t0 : null}))}));
  require('fs').writeFileSync(process.argv[3], j); await b.close(); })();
