const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const { kur, gunNo, haftaNo } = require('../server');
const { WORDS, QUIZ, ORDERS, ILCELER } = require('../icerik');
const SIFRE = 'deneme-sifresi';

async function ac(t, { deneme = true } = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'oyun-')), saat = { t: Date.UTC(2027, 0, 6, 9) }; // çarşamba 12:00
  const { app, db } = await kur({ dbUrl: 'file:' + path.join(d, 't.db'), deneme, ornekSifre: SIFRE, simdi: () => saat.t });
  const sv = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  t.after(() => { sv.close(); db.close(); fs.rmSync(d, { recursive: true, force: true }); });
  const kisi = () => { const c = {}; return async (yol, body, ek = {}) => {
    const r = await fetch(`http://localhost:${sv.address().port}${yol}`, { method: body === undefined ? 'GET' : 'POST', headers: { cookie: Object.entries(c).map((x) => x.join('=')).join('; '), ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...ek }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const x of r.headers.getSetCookie()) { const [k, v] = x.split(';')[0].split('='); c[k] = v; }
    return { s: r.status, ...(await r.json()) }; }; };
  const kasa = async (u) => { const k = kisi(); assert.equal((await k('/kasa/api/giris', { kullanici: u, sifre: SIFRE })).s, 200); return k; };
  const oyuncu = async (puan = 0) => { const o = kisi(); await o('/api/durum'); for (let i = 0; i < puan; i += 500) await o('/api/deneme-puani', {}); return o; };
  return { kisi, kasa, oyuncu, saat, db };
}
const hepsi = WORDS.flat(), cevap = Object.fromEntries(QUIZ.flat().map((q) => [q[0], q[1]]));
async function oyna(o, no) {
  let r = await o(`/api/tur/${no}/basla`, {}); const gun = r.gun, h = async (x) => { r = await o(`/api/tur/${no}/hamle`, { gun, hamle: x }); assert.equal(r.s, 200, JSON.stringify(r)); return r; };
  if (no === 6) while (!r.bitti) await h({ word: hepsi.find((w) => w[1] === r.gor.hint)[0] });
  if (no === 3) { const c = r.gor.cards, f = []; c.forEach((x, i) => { const j = c.indexOf(x, i + 1); if (j > 0) f.push(i, j); }); await h({ flips: f }); }
  if (no === 1 || no === 5) for (;;) { const g = r.gor, s = g.bill?.reduce((a, b) => a + b[1], 0); await h({ a: g.bill ? (/verdin/.test(g.t) ? parseInt(g.t) - s : s) + ' TL' : cevap[g.t] }); assert(r.ok); if (r.bitti) break; await h({ next: 1 }); }
  if (no === 2) while (!r.bitti) await h({ k: ILCELER.indexOf(r.gor.ask) });
  if (no === 4) { const L = ORDERS[gun % 7][1], it = r.gor.items; for (const x of L) await h({ k: it.findIndex((y) => y.t === x[0]) }); }
  return r.bitti.puan;
}

test('altı oyun yedi gün boyunca oynanır, puan ve seri birikir', async (t) => {
  const { oyuncu, saat } = await ac(t), o = await oyuncu();
  for (let g = 0; g < 7; g++, saat.t += 864e5) for (const no of [1, 2, 3, 4, 5, 6]) assert.equal(await oyna(o, no), 100);
  saat.t -= 864e5;
  const d = await o('/api/durum'); assert.equal(d.puan, 4200); assert.equal(d.seri, 7);
  assert.equal((await o('/api/tur/1/hamle', { gun: gunNo(saat.t), hamle: { a: null } })).s, 409); // ikinci kez oynanmaz
  saat.t += 2 * 864e5; assert.equal((await o('/api/durum')).seri, 0);
});
test('cevaplar telefona gönderilmez', async (t) => {
  const { oyuncu } = await ac(t), o = await oyuncu();
  const q = await o('/api/tur/1/basla', {}); assert.deepEqual(Object.keys(q.gor).sort(), ['i', 'left', 'o', 'sec', 't']);
  assert(!('a' in (await o('/api/tur/5/basla', {})).gor));
  const w = await o('/api/tur/6/basla', {}); assert(!JSON.stringify(w).includes(hepsi.find((x) => x[1] === w.gor.hint)[0]));
});
test('süre ve hamle sınırları', async (t) => {
  const { oyuncu, saat } = await ac(t), o = await oyuncu();
  const q = await o('/api/tur/1/basla', {}); saat.t += 30e3;
  const r = await o('/api/tur/1/hamle', { gun: q.gun, hamle: { a: cevap[q.gor.t] } }); assert.equal(r.ok, false); assert.equal(r.late, true);
  const m = await o('/api/tur/3/basla', {});
  for (const f of [[], [0, 0], [0, 1], [0, 99], 'x', null]) assert.equal((await o('/api/tur/3/hamle', { gun: m.gun, hamle: { flips: f } })).s, 400);
  assert.equal((await o('/api/tur/constructor/basla', {})).s, 404);
  assert.equal((await o('/api/tur/3/hamle', { gun: m.gun - 5, hamle: {} })).s, 400);
});
test('aynı soruya aynı anda dört cevap gelirse biri sayılır', async (t) => {
  const { oyuncu } = await ac(t), o = await oyuncu(), q = await o('/api/tur/1/basla', {});
  const r = await Promise.all(q.gor.o.map((a) => o('/api/tur/1/hamle', { gun: q.gun, hamle: { a } })));
  assert.equal(r.filter((x) => x.s === 200).length, 1);
});
test('kod yalnızca doğru kasada ve bir kez geçer', async (t) => {
  const { oyuncu, kasa } = await ac(t), o = await oyuncu(500), d = await o('/api/durum');
  const r = await o('/api/ikram/' + d.ikramlar[0].id, {}); assert.equal(r.s, 200); assert.equal(r.durum.puan, 0); assert.equal(r.durum.ikramlar[0].kalan, 49);
  const pastane = await kasa('ornek-pastane'), kafe = await kasa('ornek-kafe');
  assert.equal((await kafe('/kasa/api/onay', { kod: r.kod })).sonuc.neden, 'baska');
  assert.equal((await pastane('/kasa/api/onay', { kod: 'ABCD2345' })).sonuc.neden, 'yok');
  const c = await Promise.all([1, 2, 3, 4, 5].map(() => pastane('/kasa/api/onay', { kod: r.kod.toLowerCase().slice(0, 4) + ' ' + r.kod.slice(4) })));
  assert.equal(c.filter((x) => x.sonuc.gecerli).length, 1); assert.equal(c.filter((x) => x.sonuc.neden === 'kullanildi').length, 4);
  const k = await pastane('/kasa/api/durum'); assert.equal(k.bugun, 1); assert.equal(k.hafta, 1);
  assert.equal((await kafe('/kasa/api/durum')).hafta, 0);
});
test('puan yetmeden, haftada iki kez ya da adet bitince kod çıkmaz', async (t) => {
  const { oyuncu, db, saat } = await ac(t), o = await oyuncu(), id = (await o('/api/durum')).ikramlar[0].id;
  assert.match((await o('/api/ikram/' + id, {})).hata, /yetmiyor/);
  for (let i = 0; i < 6; i++) await o('/api/deneme-puani', {});
  const r = await Promise.all([1, 2, 3, 4].map(() => o('/api/ikram/' + id, {}))); assert.equal(r.filter((x) => x.s === 200).length, 1);
  assert.equal((await o('/api/durum')).puan, 2500);
  await db.execute({ sql: 'UPDATE ikram SET haftalik = 3 WHERE id = ?', args: [id] });
  const ps = await Promise.all([1, 2, 3, 4, 5].map(() => oyuncu(500))), s = await Promise.all(ps.map((p) => p('/api/ikram/' + id, {})));
  assert.equal(s.filter((x) => x.s === 200).length, 2); assert.match(s.find((x) => x.s !== 200).hata, /bitti/);
  saat.t += 7 * 864e5; assert.equal((await o('/api/ikram/' + id, {})).s, 200); // yeni hafta
});
test('süresi dolan kod geçmez, puan ve adet geri döner', async (t) => {
  const { oyuncu, kasa, saat } = await ac(t), o = await oyuncu(500), id = (await o('/api/durum')).ikramlar[0].id, r = await o('/api/ikram/' + id, {}), k = await kasa('ornek-pastane');
  saat.t += 48 * 3600e3 + 1;
  assert.equal((await k('/kasa/api/onay', { kod: r.kod })).sonuc.neden, 'suresi');
  const d = await o('/api/durum'); assert.equal(d.puan, 500); assert.equal(d.ikramlar[0].kalan, 50); assert.equal(d.kodlar[0].hal, 'suresi');
});
test('giriş ve kod denemeleri kilitlenir, oturumsuz istek geçmez', async (t) => {
  const { kisi, kasa } = await ac(t), x = kisi();
  assert.equal((await x('/kasa/api/durum')).s, 401); assert.equal((await x('/kasa/api/onay', { kod: 'A' })).s, 401); assert.equal((await x('/api/ikram/1', {})).s, 401);
  const k = await kasa('ornek-kafe'); for (let i = 0; i < 15; i++) await k('/kasa/api/onay', { kod: 'YANLIS' + i }); assert.equal((await k('/kasa/api/onay', { kod: 'X' })).s, 429);
  for (let i = 0; i < 5; i++) assert.equal((await x('/kasa/api/giris', { kullanici: 'ornek-kafe', sifre: 'yanlis' })).s, 401);
  assert.equal((await x('/kasa/api/giris', { kullanici: 'ornek-kafe', sifre: SIFRE })).s, 429);
  await k('/kasa/api/cikis', {}); assert.equal((await k('/kasa/api/durum')).s, 401);
});
test('deneme kapalıyken bedava puan yok; hafta pazartesi başlar', async (t) => {
  const { oyuncu, kisi } = await ac(t, { deneme: false }), o = await oyuncu(); assert.equal((await o('/api/deneme-puani', {})).s, 404); assert.equal((await kisi()('/api/durum')).deneme, false);
  const pzt = Date.UTC(2027, 0, 3, 21); assert.equal(haftaNo(pzt), haftaNo(pzt - 1) + 1); // 4 Ocak 2027 pazartesi 00:00, Türkiye
});
