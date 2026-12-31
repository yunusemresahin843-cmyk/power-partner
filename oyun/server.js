// Şehrin Oyunu sunucusu: oyunlar, puan, ikram kodları ve kasiyer ekranı.
// CRM sunucusundan (../server) bilerek ayrıdır: orada giriş kontrolü yoktur, burası herkese açıktır.
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const express = require('express');
const { createClient } = require('@libsql/client');
const { OYUNLAR, Hatali } = require('./oyunlar');

const scrypt = promisify(crypto.scrypt);
const SAAT = 3600e3, GUN = 24 * SAAT;
const KOD_OMRU = 48 * SAAT;
const HARFLER = 'ABCDEFGHJKMNPRSTUVYZ23456789'; // karışan harfler (I, O, 0, 1, L) yok
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const token = () => crypto.randomBytes(32).toString('base64url');
const gunNo = (t) => Math.floor((t + 3 * SAAT) / GUN);      // Türkiye saati, UTC+3
const haftaNo = (t) => Math.floor((gunNo(t) + 3) / 7);       // pazartesi başlar
const yeniKod = () => Array.from({ length: 8 }, () => HARFLER[crypto.randomInt(HARFLER.length)]).join('');
async function sifrele(p) { const salt = crypto.randomBytes(16).toString('hex'); return salt + ':' + (await scrypt(p, salt, 32)).toString('hex'); }
async function sifreDogru(p, h) { const [salt, k] = h.split(':'); return crypto.timingSafeEqual(await scrypt(p, salt, 32), Buffer.from(k, 'hex')); }

const TABLOLAR = [
  `CREATE TABLE IF NOT EXISTS oyuncu (id INTEGER PRIMARY KEY, anahtar TEXT NOT NULL UNIQUE, bonus INTEGER NOT NULL DEFAULT 0, tarih INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS tur (oyuncu INTEGER NOT NULL, gun INTEGER NOT NULL, oyun INTEGER NOT NULL, durum TEXT NOT NULL, surum INTEGER NOT NULL DEFAULT 0, puan INTEGER, PRIMARY KEY (oyuncu, gun, oyun))`,
  `CREATE TABLE IF NOT EXISTS isletme (id INTEGER PRIMARY KEY, kullanici TEXT NOT NULL UNIQUE, ad TEXT NOT NULL, sifre TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ikram (id INTEGER PRIMARY KEY, isletme INTEGER NOT NULL REFERENCES isletme(id), ad TEXT NOT NULL, puan INTEGER NOT NULL, haftalik INTEGER NOT NULL, aktif INTEGER NOT NULL DEFAULT 1)`,
  `CREATE TABLE IF NOT EXISTS kod (kod TEXT PRIMARY KEY, oyuncu INTEGER NOT NULL, ikram INTEGER NOT NULL, isletme INTEGER NOT NULL, puan INTEGER NOT NULL, hafta INTEGER NOT NULL, tarih INTEGER NOT NULL, bitis INTEGER NOT NULL, kullanildi INTEGER)`,
  `CREATE INDEX IF NOT EXISTS kod_oyuncu ON kod(oyuncu)`,
  `CREATE INDEX IF NOT EXISTS kod_ikram ON kod(ikram, hafta)`,
  `CREATE INDEX IF NOT EXISTS kod_isletme ON kod(isletme, kullanildi)`,
  `CREATE TABLE IF NOT EXISTS kasa_oturum (anahtar TEXT PRIMARY KEY, isletme INTEGER NOT NULL, bitis INTEGER NOT NULL)`
];
const ORNEK = [
  ['ornek-pastane', 'Örnek Pastane', 'İki nokul alana bir çay ikram', 500, 50],
  ['ornek-kafe', 'Örnek Kafe', 'Tatlı alana filtre kahve ikram', 1000, 40],
  ['ornek-lahmacun', 'Örnek Lahmacun Salonu', 'Bir lahmacun ikram', 1500, 30],
  ['ornek-lokanta', 'Örnek Lokanta', 'İkinci menü yarı fiyatına', 2000, 20]
];

// Süresi dolan ve kullanılmayan kod geçersizdir: puanı oyuncuya, adedi işletmeye kendiliğinden döner.
const GECERLI = '(k.kullanildi IS NOT NULL OR k.bitis > ?)';
const BAKIYE = `((SELECT bonus FROM oyuncu WHERE id = ?) + (SELECT COALESCE(SUM(puan), 0) FROM tur WHERE oyuncu = ?)
  - (SELECT COALESCE(SUM(k.puan), 0) FROM kod k WHERE k.oyuncu = ? AND ${GECERLI}))`;

async function kur({ dbUrl, dbToken, deneme = false, ornekSifre, ipBasligi, simdi = Date.now } = {}) {
  const db = createClient({ url: dbUrl, authToken: dbToken || undefined });
  const all = async (sql, ...args) => (await db.execute({ sql, args })).rows;
  const get = async (...a) => (await all(...a))[0];
  const run = async (sql, ...args) => (await db.execute({ sql, args })).rowsAffected;
  await db.batch(TABLOLAR, 'write');

  if (ornekSifre) {
    for (const [kullanici, ad, ikram, puan, haftalik] of ORNEK) {
      const h = await sifrele(ornekSifre);
      await run('INSERT INTO isletme (kullanici, ad, sifre) VALUES (?, ?, ?) ON CONFLICT(kullanici) DO UPDATE SET sifre = excluded.sifre', kullanici, ad, h);
      await run('INSERT INTO ikram (isletme, ad, puan, haftalik) SELECT id, ?, ?, ? FROM isletme i WHERE kullanici = ? AND NOT EXISTS (SELECT 1 FROM ikram WHERE isletme = i.id)', ikram, puan, haftalik, kullanici);
    }
  }

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer'
    });
    next();
  });
  app.use(express.json({ limit: '20kb' }));

  // Bellekte basit sayaç: tek sunucu için yeterli
  const sayac = new Map();
  const temizlik = setInterval(() => { for (const [k, v] of sayac) if (v.bitis < simdi()) sayac.delete(k); }, 60e3); temizlik.unref();
  const say = (k, sure) => { let v = sayac.get(k); if (!v || v.bitis < simdi()) sayac.set(k, v = { n: 0, bitis: simdi() + sure }); return ++v.n; };
  const dolu = (k, n) => { const v = sayac.get(k); return !!v && v.bitis >= simdi() && v.n >= n; };

  const cerez = (req, ad) => (req.headers.cookie || '').split(/; */).find((c) => c.startsWith(ad + '='))?.slice(ad.length + 1);
  const cerezYaz = (req, res, ad, v, gun, yol) => res.cookie(ad, v, { httpOnly: true, sameSite: 'strict', secure: req.secure, maxAge: gun * GUN, path: yol });
  const ipOf = (req) => (ipBasligi && req.get(ipBasligi)) || req.ip; // Render gibi yerlerde req.ip ara sunucunun adresi olabilir
  const yol = (f) => (req, res, next) => f(req, res, next).catch(next);
  const hata = (res, kod, mesaj) => res.status(kod).json({ hata: mesaj });

  app.get('/api/saglik', (req, res) => res.json({ durum: 'ok' }));
  app.use(['/api', '/kasa/api'], (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (say('ip:' + ipOf(req), 60e3) > 600) return hata(res, 429, 'Çok hızlı gittin, bir dakika bekle');
    // JSON zorunluluğu, başka sitelerden form gönderilmesini de engeller
    if (req.method === 'POST' && !req.is('json')) return hata(res, 415, 'Geçersiz istek');
    next();
  });

  // ---------------------------------------------------------------- oyuncu
  const oyuncuBul = async (req) => { const t = cerez(req, 'oyuncu'); return t && get('SELECT id FROM oyuncu WHERE anahtar = ?', sha(t)); };
  const oyuncuGerek = yol(async (req, res, next) => { const o = await oyuncuBul(req); if (!o) return hata(res, 401, 'Sayfayı yenile'); req.oyuncu = Number(o.id); next(); });

  async function durum(id) {
    const t = simdi(), gun = gunNo(t), hafta = haftaNo(t);
    const [b, turlar, gunler, ikramlar, kodlar] = await Promise.all([
      get(`SELECT ${BAKIYE} AS n`, id, id, id, t),
      all('SELECT oyun, puan FROM tur WHERE oyuncu = ? AND gun = ? AND puan IS NOT NULL', id, gun),
      all('SELECT DISTINCT gun FROM tur WHERE oyuncu = ? AND puan IS NOT NULL ORDER BY gun DESC LIMIT 1000', id),
      all(`SELECT i.id, i.ad, i.puan, s.ad AS isletme,
             i.haftalik - (SELECT COUNT(*) FROM kod k WHERE k.ikram = i.id AND k.hafta = ? AND ${GECERLI}) AS kalan,
             EXISTS (SELECT 1 FROM kod k WHERE k.ikram = i.id AND k.hafta = ? AND k.oyuncu = ? AND ${GECERLI}) AS alindi
           FROM ikram i JOIN isletme s ON s.id = i.isletme WHERE i.aktif = 1 ORDER BY i.puan`, hafta, t, hafta, id, t),
      all('SELECT k.kod, k.bitis, k.kullanildi, i.ad, s.ad AS isletme FROM kod k JOIN ikram i ON i.id = k.ikram JOIN isletme s ON s.id = k.isletme WHERE k.oyuncu = ? ORDER BY k.tarih DESC LIMIT 20', id)
    ]);
    let seri = 0, bek = Number(gunler[0]?.gun) >= gun - 1 ? Number(gunler[0].gun) : -1;
    for (const g of gunler) { if (Number(g.gun) !== bek) break; seri++; bek--; }
    return {
      deneme, puan: Number(b.n), seri, bugun: Object.fromEntries(turlar.map((x) => [x.oyun, Number(x.puan)])),
      ikramlar: ikramlar.map((x) => ({ id: Number(x.id), ad: x.ad, isletme: x.isletme, puan: Number(x.puan), kalan: Math.max(0, Number(x.kalan)), alindi: !!Number(x.alindi) })),
      kodlar: kodlar.map((x) => ({ kod: x.kod, ad: x.ad, isletme: x.isletme, bitis: Number(x.bitis), hal: x.kullanildi ? 'kullanildi' : Number(x.bitis) > t ? 'gecerli' : 'suresi' }))
    };
  }

  app.get('/api/durum', yol(async (req, res) => {
    let o = await oyuncuBul(req);
    if (!o) {
      if (say('yeni:' + ipOf(req), SAAT) > 100) return hata(res, 429, 'Bu ağdan çok fazla yeni oyuncu geldi, biraz sonra dene');
      const t = token();
      o = await get('INSERT INTO oyuncu (anahtar, tarih) VALUES (?, ?) RETURNING id', sha(t), simdi());
      cerezYaz(req, res, 'oyuncu', t, 400, '/');
    }
    res.json(await durum(Number(o.id)));
  }));

  const turCevap = (st, oyun, ek = {}) => ({ ...ek, bitti: st.done ? { puan: st.p, txt: st.txt, res: st.res || [] } : null, gor: st.done ? null : oyun.view(st, simdi()) });
  const turKaydet = (st, tur, id) => run('UPDATE tur SET durum = ?, puan = ?, surum = surum + 1 WHERE oyuncu = ? AND gun = ? AND oyun = ? AND surum = ?', JSON.stringify(st), st.done ? st.p : null, id, tur.gun, tur.oyun, tur.surum);

  app.post('/api/tur/:oyun/basla', oyuncuGerek, yol(async (req, res) => {
    const no = Number(req.params.oyun), oyun = Object.hasOwn(OYUNLAR, no) && OYUNLAR[no];
    if (!oyun) return hata(res, 404, 'Böyle bir oyun yok');
    const gun = gunNo(simdi());
    const ilk = oyun.init(gun); oyun.open?.(ilk, simdi());
    await run('INSERT OR IGNORE INTO tur (oyuncu, gun, oyun, durum) VALUES (?, ?, ?, ?)', req.oyuncu, gun, no, JSON.stringify(ilk));
    const tur = await get('SELECT * FROM tur WHERE oyuncu = ? AND gun = ? AND oyun = ?', req.oyuncu, gun, no);
    const st = JSON.parse(tur.durum);
    if (!st.done && oyun.open && !st.t0) { oyun.open(st, simdi()); if (!await turKaydet(st, tur, req.oyuncu)) return hata(res, 409, 'Tekrar dene'); }
    res.json({ gun, ...turCevap(st, oyun) });
  }));

  // Hamle, turun başladığı güne yazılır; böylece gece yarısını geçen oyun yarım kalmaz
  app.post('/api/tur/:oyun/hamle', oyuncuGerek, yol(async (req, res) => {
    const no = Number(req.params.oyun), oyun = Object.hasOwn(OYUNLAR, no) && OYUNLAR[no], gun = Number(req.body?.gun), bugun = gunNo(simdi());
    if (!oyun || (gun !== bugun && gun !== bugun - 1)) return hata(res, 400, 'Bu tur kapandı');
    const tur = await get('SELECT * FROM tur WHERE oyuncu = ? AND gun = ? AND oyun = ?', req.oyuncu, gun, no);
    if (!tur || tur.puan !== null) return hata(res, 409, 'Bu tur zaten bitti');
    const st = JSON.parse(tur.durum), ek = oyun.move(st, req.body.hamle || {}, simdi());
    // Aynı anda gelen iki hamleden yalnızca biri sayılır
    if (!await turKaydet(st, tur, req.oyuncu)) return hata(res, 409, 'Tekrar dene');
    res.json(turCevap(st, oyun, ek));
  }));

  app.post('/api/ikram/:id', oyuncuGerek, yol(async (req, res) => {
    const t = simdi(), h = haftaNo(t), id = req.oyuncu, ik = Number(req.params.id), kod = yeniKod();
    // Puan, haftalık adet ve kişi sınırı tek komutta denetlenir: aynı anda iki istek gelse de aşılamaz
    const n = await run(`INSERT INTO kod (kod, oyuncu, ikram, isletme, puan, hafta, tarih, bitis)
      SELECT ?, ?, i.id, i.isletme, i.puan, ?, ?, ? FROM ikram i WHERE i.id = ? AND i.aktif = 1
        AND ${BAKIYE} >= i.puan
        AND (SELECT COUNT(*) FROM kod k WHERE k.ikram = i.id AND k.hafta = ? AND ${GECERLI}) < i.haftalik
        AND NOT EXISTS (SELECT 1 FROM kod k WHERE k.ikram = i.id AND k.hafta = ? AND k.oyuncu = ? AND ${GECERLI})`,
      kod, id, h, t, t + KOD_OMRU, ik, id, id, id, t, h, t, h, id, t);
    const d = await durum(id);
    if (n) return res.json({ kod, durum: d });
    const i = d.ikramlar.find((x) => x.id === ik);
    hata(res, 409, !i ? 'Bu ikram artık yok' : i.alindi ? 'Bu ikramı bu hafta aldın' : i.kalan < 1 ? 'Bu haftanın ikramları bitti' : 'Puanın yetmiyor');
  }));

  if (deneme) {
    app.post('/api/deneme-puani', oyuncuGerek, yol(async (req, res) => { await run('UPDATE oyuncu SET bonus = bonus + 500 WHERE id = ?', req.oyuncu); res.json(await durum(req.oyuncu)); }));
  }

  // ---------------------------------------------------------------- kasiyer
  const kasaGerek = yol(async (req, res, next) => {
    const t = cerez(req, 'kasa');
    const o = t && await get('SELECT o.isletme AS id, i.ad FROM kasa_oturum o JOIN isletme i ON i.id = o.isletme WHERE o.anahtar = ? AND o.bitis > ?', sha(t), simdi());
    if (!o) return hata(res, 401, 'Giriş yap');
    req.isletme = { id: Number(o.id), ad: o.ad }; next();
  });
  async function kasaDurum(s) {
    const t = simdi(), gunBasi = gunNo(t) * GUN - 3 * SAAT, haftaBasi = (haftaNo(t) * 7 - 3) * GUN - 3 * SAAT;
    const [n, son] = await Promise.all([
      get('SELECT COALESCE(SUM(kullanildi >= ?), 0) AS bugun, COALESCE(SUM(kullanildi >= ?), 0) AS hafta FROM kod WHERE isletme = ? AND kullanildi IS NOT NULL', gunBasi, haftaBasi, s.id),
      all('SELECT k.kod, k.kullanildi, i.ad FROM kod k JOIN ikram i ON i.id = k.ikram WHERE k.isletme = ? AND k.kullanildi IS NOT NULL ORDER BY k.kullanildi DESC LIMIT 10', s.id)
    ]);
    return { deneme, ad: s.ad, bugun: Number(n.bugun), hafta: Number(n.hafta), son: son.map((x) => ({ kod: x.kod, ad: x.ad, zaman: Number(x.kullanildi) })) };
  }
  let sahteSifre; // olmayan kullanıcıda da aynı süre geçsin
  app.post('/kasa/api/giris', yol(async (req, res) => {
    const u = String(req.body?.kullanici || '').trim().toLowerCase().slice(0, 60), p = String(req.body?.sifre || '').slice(0, 200), a = `giris:${ipOf(req)}:${u}`, b = 'giris:' + ipOf(req);
    if (dolu(a, 5) || dolu(b, 30)) return hata(res, 429, 'Çok fazla yanlış deneme. 15 dakika sonra tekrar dene');
    const s = await get('SELECT * FROM isletme WHERE kullanici = ?', u);
    sahteSifre ??= await sifrele(token());
    if (!await sifreDogru(p, s ? s.sifre : sahteSifre) || !s) { say(a, 15 * 60e3); say(b, 15 * 60e3); return hata(res, 401, 'Kullanıcı adı veya şifre yanlış'); }
    sayac.delete(a);
    const t = token();
    await run('INSERT INTO kasa_oturum (anahtar, isletme, bitis) VALUES (?, ?, ?)', sha(t), s.id, simdi() + 30 * GUN);
    cerezYaz(req, res, 'kasa', t, 30, '/kasa');
    res.json(await kasaDurum({ id: Number(s.id), ad: s.ad }));
  }));
  app.post('/kasa/api/cikis', yol(async (req, res) => { const t = cerez(req, 'kasa'); if (t) await run('DELETE FROM kasa_oturum WHERE anahtar = ?', sha(t)); res.clearCookie('kasa', { path: '/kasa' }); res.json({}); }));
  app.get('/kasa/api/durum', kasaGerek, yol(async (req, res) => res.json(await kasaDurum(req.isletme))));
  app.post('/kasa/api/onay', kasaGerek, yol(async (req, res) => {
    const s = req.isletme, t = simdi(), kod = String(req.body?.kod || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20), k = 'kod:' + s.id;
    if (dolu(k, 15)) return hata(res, 429, 'Çok fazla yanlış kod. 5 dakika sonra tekrar dene');
    // Kod yalnızca bir kez kapanabilir: iki kasa aynı anda okutsa biri kazanır
    const n = await run('UPDATE kod SET kullanildi = ? WHERE kod = ? AND isletme = ? AND kullanildi IS NULL AND bitis > ?', t, kod, s.id, t);
    const c = await get('SELECT k.*, i.ad FROM kod k JOIN ikram i ON i.id = k.ikram WHERE k.kod = ?', kod);
    let sonuc;
    if (n) sonuc = { gecerli: true, ad: c.ad };
    else if (!c) { say(k, 5 * 60e3); sonuc = { gecerli: false, neden: 'yok' }; }
    else if (Number(c.isletme) !== s.id) sonuc = { gecerli: false, neden: 'baska' };
    else if (c.kullanildi) sonuc = { gecerli: false, neden: 'kullanildi', zaman: Number(c.kullanildi) };
    else sonuc = { gecerli: false, neden: 'suresi' };
    res.json({ sonuc, durum: await kasaDurum(s) });
  }));

  // ---------------------------------------------------------------- sayfalar
  app.use(['/api', '/kasa/api'], (req, res) => hata(res, 404, 'Bulunamadı'));
  app.get('/kasa', (req, res) => res.sendFile(path.join(__dirname, 'public/kasa.html')));
  app.get('/qrcode.js', (req, res) => res.sendFile(require.resolve('qrcode-generator')));
  app.get('/jsqr.js', (req, res) => res.sendFile(require.resolve('jsqr')));
  app.use(express.static(path.join(__dirname, 'public')));
  app.use((err, req, res, next) => {
    if (err instanceof Hatali) return hata(res, 400, err.message);
    if (err.status && err.status < 500) return hata(res, err.status, 'Geçersiz istek');
    console.error(err); hata(res, 500, 'Bir sorun çıktı, tekrar dene');
  });
  return { app, db };
}
module.exports = { kur, gunNo, haftaNo };

if (require.main === module) {
  const { OYUN_DB_URL, OYUN_DB_TOKEN, OYUN_DENEME, ORNEK_KASA_SIFRE, IP_BASLIGI, NODE_ENV, PORT = 5100 } = process.env;
  if (!OYUN_DB_URL && NODE_ENV === 'production') { console.error('OYUN_DB_URL tanımlı değil. Kodlar ve puanlar kaybolmasın diye sunucu başlatılmadı.'); process.exit(1); }
  if (ORNEK_KASA_SIFRE && ORNEK_KASA_SIFRE.length < 8) { console.error('ORNEK_KASA_SIFRE en az 8 karakter olmalı.'); process.exit(1); }
  kur({ dbUrl: OYUN_DB_URL || 'file:oyun.db', dbToken: OYUN_DB_TOKEN, deneme: OYUN_DENEME === '1', ornekSifre: ORNEK_KASA_SIFRE, ipBasligi: IP_BASLIGI })
    .then(({ app }) => app.listen(PORT, () => console.log(`Şehrin Oyunu: http://localhost:${PORT}  Kasa: /kasa`)))
    .catch((e) => { console.error(e); process.exit(1); });
}
