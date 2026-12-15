const express = require('express');
const db = require('../db');
const { requireAdmin, requireManager, requireRoles } = require('../auth');
const { helpers } = require('./ops');
const { syncAppointmentTask } = require('./prospects');

const { todayTR, nowTR, addDays, toDate, toInt, str } = helpers;
const router = express.Router();

// ==========================================
// AYARLAR: şehir, ilçeler, Google anahtarı
// ==========================================
const DEFAULT_CITY = 'Samsun';
const DEFAULT_DISTRICTS = {
  samsun: ['Atakum', 'İlkadım', 'Canik', 'Tekkeköy', 'Bafra', 'Çarşamba', 'Terme', '19 Mayıs', 'Havza', 'Vezirköprü', 'Kavak', 'Ladik', 'Alaçam', 'Asarcık', 'Ayvacık', 'Salıpazarı', 'Yakakent']
};

// Taranacak mekan türleri (Google'da birkaç farklı kelimeyle aranır)
const CATEGORIES = {
  kafe: { label: 'Kafe', queries: ['kafe', 'cafe', 'kahve'] },
  restoran: { label: 'Restoran', queries: ['restoran', 'lokanta', 'restaurant'] },
  bar: { label: 'Bar & Meyhane', queries: ['bar', 'meyhane', 'pub'] }
};

const CALL_RESULTS = {
  ulasilamadi: 'Ulaşılamadı / açmadı',
  tekrar: 'Tekrar aranacak',
  randevu: 'Randevu alındı',
  olumsuz: 'İlgilenmiyor',
  gecersiz: 'Numara geçersiz'
};

async function getSetting(key, fallback = null) {
  const row = await db.get('SELECT value FROM settings WHERE key = ?', key);
  return row?.value ?? fallback;
}
const setSetting = (key, value) => db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);

const fold = (v) => String(v || '').toLocaleLowerCase('tr')
  .replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u')
  .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

async function searchConfig() {
  const city = (await getSetting('search_city')) || DEFAULT_CITY;
  let districts = [];
  try { districts = JSON.parse((await getSetting('search_districts')) || '[]'); } catch { districts = []; }
  if (!districts.length) districts = DEFAULT_DISTRICTS[fold(city)] || [];
  const envKey = (process.env.GOOGLE_MAPS_API_KEY || '').trim();
  const panelKey = ((await getSetting('google_maps_api_key')) || '').trim();
  // Telefondan yapıştırırken araya giren görünmez karakterleri temizle
  const key = (envKey || panelKey).replace(/[^\x21-\x7E]/g, '');
  return { city, districts, key, keySource: envKey ? 'env' : panelKey ? 'panel' : null };
}

router.get('/settings', requireAdmin, async (req, res, next) => {
  try {
    const c = await searchConfig();
    res.json({ city: c.city, districts: c.districts, hasKey: Boolean(c.key), keySource: c.keySource, keyHint: c.key ? `…${c.key.slice(-4)}` : null });
  } catch (err) { next(err); }
});

router.put('/settings', requireAdmin, async (req, res, next) => {
  try {
    const b = req.body || {};
    if (b.city !== undefined) await setSetting('search_city', str(b.city, 60) || DEFAULT_CITY);
    if (Array.isArray(b.districts)) {
      const list = [...new Set(b.districts.map(d => str(d, 60)).filter(Boolean))].slice(0, 80);
      await setSetting('search_districts', JSON.stringify(list));
    }
    if (typeof b.google_api_key === 'string') await setSetting('google_maps_api_key', b.google_api_key.replace(/[^\x21-\x7E]/g, '').slice(0, 200));
    res.json({ success: true, message: 'Ayarlar kaydedildi.' });
  } catch (err) { next(err); }
});

// Google'ın Places API (New) hatasını Türkçe ve yapılacak işe çevirir
function explainGoogleError(err, key) {
  const hint = `…${String(key).slice(-4)}`;
  const raw = String(err.message || '').replace('Google yanıtı: ', '');
  const project = err.project ? ` (proje no: ${err.project.replace('projects/', '')})` : '';
  let why;
  switch (err.googleReason) {
    case 'SERVICE_DISABLED': why = `Bu anahtarın bağlı olduğu Google projesinde${project} "Places API (New)" kapalı. Ayarlar ekranındaki "Anahtarı test et" düğmesinin verdiği linke tıklayıp ETKİNLEŞTİR'e basın; açıldıktan sonra 2-3 dakika bekleyin.`; break;
    case 'API_KEY_SERVICE_BLOCKED': why = 'Anahtarın "API kısıtlamaları" bölümünde Places API (New) seçili değil. Google Cloud → Kimlik Bilgileri → anahtar → API kısıtlamaları: "Anahtarı kısıtlama" seçin veya listeye Places API (New) ekleyin.'; break;
    case 'BILLING_DISABLED': why = `Projede${project} faturalandırma (ödeme hesabı) bağlı değil. Google Cloud → Faturalandırma → projeyi ödeme hesabına bağlayın.`; break;
    case 'API_KEY_HTTP_REFERRER_BLOCKED':
    case 'API_KEY_IP_ADDRESS_BLOCKED':
    case 'API_KEY_ANDROID_APP_BLOCKED':
    case 'API_KEY_IOS_APP_BLOCKED': why = 'Anahtarda "Uygulama kısıtlaması" var ve sunucudan gelen istekleri engelliyor. Google Cloud → Kimlik Bilgileri → anahtar → Uygulama kısıtlamaları: "Yok" seçip kaydedin.'; break;
    case 'ACCESS_DENIED': why = 'Google bu anahtarla Places API (New)\'a erişim vermiyor. Google Cloud\'da anahtarın bulunduğu projede (1) Places API (New) etkin olmalı, (2) anahtarın "API kısıtlamaları"nda Places API (New) seçili olmalı veya "Anahtarı kısıtlama" seçilmeli, (3) "Uygulama kısıtlamaları" Yok olmalı.'; break;
    case 'API_KEY_INVALID': why = 'Anahtar geçersiz (yanlış/eksik kopyalanmış veya silinmiş). Yeniden kopyalayıp Ayarlar\'a yapıştırın.'; break;
    default:
      if (/API key not valid/i.test(raw)) why = 'Anahtar geçersiz (yanlış/eksik kopyalanmış veya silinmiş).';
      else if (/billing/i.test(raw)) why = 'Projede faturalandırma (ödeme hesabı) etkin değil.';
      else why = 'Places API (New) bu anahtarla kullanılamıyor (servis kapalı ya da anahtar kısıtlı).';
  }
  return { message: `Anahtar (${hint}) çalışmıyor. ${why}`, google: `${err.googleReason ? `[${err.googleReason}] ` : ''}${raw}`.slice(0, 300), activationUrl: err.activationUrl };
}

// Anahtarı tek bir küçük sorguyla dener ve Google'ın cevabını Türkçe açıklar
router.post('/settings/test', requireAdmin, async (req, res, next) => {
  try {
    const c = await searchConfig();
    if (!c.key) return res.json({ ok: false, message: 'Kayıtlı anahtar yok.' });
    try {
      const places = await googleTextSearch(`${c.city} kafe`, c.key, 1);
      return res.json({ ok: true, message: `Anahtar (…${c.key.slice(-4)}) çalışıyor. Places API (New) açık; deneme aramasında ${places.length} sonuç geldi.` });
    } catch (err) {
      if (!err.googleStatus) throw err;
      return res.json({ ok: false, ...explainGoogleError(err, c.key) });
    }
  } catch (err) { next(err); }
});

// ==========================================
// ARAMA EKRANI (pazarlama + yönetici/müdür)
// ==========================================
// Arama ekranı tüm personele açık (boş zamanlarında arama yapabilsinler)

router.get('/meta', async (req, res, next) => {
  try {
    const c = await searchConfig();
    const today = todayTR();
    const [counts, scans, myCalls] = await Promise.all([
      db.all(`SELECT district,
                SUM(CASE WHEN status IN ('yeni','arandi') AND (next_call_date IS NULL OR next_call_date <= ?) THEN 1 ELSE 0 END) AS toCall,
                SUM(CASE WHEN status = 'randevu' THEN 1 ELSE 0 END) AS appointments,
                COUNT(*) AS total
              FROM prospects GROUP BY district`, today),
      db.all(`SELECT key, value FROM settings WHERE key LIKE 'scan:%'`),
      db.get(`SELECT COUNT(*) AS calls, SUM(CASE WHEN result = 'randevu' THEN 1 ELSE 0 END) AS appts
              FROM call_logs WHERE user_id = ? AND call_date = ?`, req.user.id, today)
    ]);
    const lastScan = {};
    scans.forEach(s => { lastScan[s.key.slice(5)] = s.value; });
    res.json({
      city: c.city,
      districts: c.districts,
      categories: Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, v.label])),
      callResults: CALL_RESULTS,
      hasKey: Boolean(c.key),
      counts: Object.fromEntries(counts.map(r => [r.district || '', { toCall: Number(r.toCall || 0), appointments: Number(r.appointments || 0), total: Number(r.total || 0) }])),
      lastScan,
      myToday: { calls: Number(myCalls?.calls || 0), appointments: Number(myCalls?.appts || 0) }
    });
  } catch (err) { next(err); }
});

async function googleTextSearch(textQuery, key, maxPages = 3) {
  const out = [];
  let pageToken = null;
  for (let page = 0; page < maxPages; page++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    let data;
    try {
      const r = await fetch(`https://places.googleapis.com/v1/places:searchText?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': key,
          'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.rating,places.userRatingCount,places.nationalPhoneNumber,places.internationalPhoneNumber,places.websiteUri,places.googleMapsUri,places.businessStatus,nextPageToken'
        },
        body: JSON.stringify({ textQuery, languageCode: 'tr', regionCode: 'TR', pageSize: 20, ...(pageToken ? { pageToken } : {}) })
      });
      data = await r.json().catch(() => ({}));
      if (!r.ok) {
        const msg = data?.error?.message || `HTTP ${r.status}`;
        const info = (data?.error?.details || []).find(x => x.reason) || {};
        throw Object.assign(new Error(`Google yanıtı: ${msg}`), {
          status: 502, googleStatus: r.status, googleReason: info.reason || data?.error?.status || null,
          activationUrl: info.metadata?.activationUrl || null, project: info.metadata?.consumer || null
        });
      }
    } finally {
      clearTimeout(timer);
    }
    out.push(...(data.places || []));
    pageToken = data.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

// Eski (Legacy) Places API: yeni servis projede kapalıysa kullanılır
async function legacyGet(path, params) {
  const url = `https://maps.googleapis.com/maps/api/place/${path}/json?${new URLSearchParams({ language: 'tr', ...params })}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    return await r.json().catch(() => ({}));
  } finally {
    clearTimeout(timer);
  }
}

async function legacyTextSearch(textQuery, key, maxPages = 3) {
  const out = [];
  let pagetoken = null;
  for (let page = 0; page < maxPages; page++) {
    // Sonraki sayfa jetonu Google tarafında ~2 sn sonra geçerli olur
    if (pagetoken) await new Promise(r => setTimeout(r, 2000));
    const data = await legacyGet('textsearch', pagetoken ? { pagetoken, key } : { query: textQuery, region: 'tr', key });
    if (data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
      throw Object.assign(new Error(`Google yanıtı: ${data.error_message || data.status}`), { status: 502 });
    }
    (data.results || []).forEach(p => out.push({
      id: p.place_id, displayName: { text: p.name }, formattedAddress: p.formatted_address,
      rating: p.rating, userRatingCount: p.user_ratings_total, businessStatus: p.business_status, legacy: true
    }));
    pagetoken = data.next_page_token;
    if (!pagetoken) break;
  }
  return out;
}

// Eski API'de telefon ve web sitesi ayrı "detay" isteğiyle gelir (yalnızca yeni eklenecekler için)
async function legacyEnrich(places, key) {
  for (let i = 0; i < places.length; i += 8) {
    await Promise.all(places.slice(i, i + 8).map(async (p) => {
      try {
        const d = (await legacyGet('details', { place_id: p.id, fields: 'formatted_phone_number,international_phone_number,website,url', key })).result || {};
        p.nationalPhoneNumber = d.formatted_phone_number || d.international_phone_number || undefined;
        p.websiteUri = d.website || undefined;
        p.googleMapsUri = d.url || undefined;
      } catch { /* detay alınamazsa telefonsuz eklenir */ }
    }));
  }
}

// Seçilen ilçede kafe/restoran/bar tarar ve arama listesine ekler
router.post('/scan', async (req, res, next) => {
  try {
    const c = await searchConfig();
    const district = str(req.body.district, 60);
    const category = CATEGORIES[req.body.category] ? req.body.category : null;
    if (!district || !category) return res.status(400).json({ error: 'İlçe ve mekan türü seçin.' });
    if (!c.key) return res.status(400).json({ error: 'Google Maps API anahtarı girilmemiş. Yönetici "Ayarlar" ekranından ekleyebilir.' });

    const seen = new Map();
    let legacy = false;
    let v1Error = null;
    for (const q of CATEGORIES[category].queries) {
      const text = `${district} ${c.city} ${q}`;
      let places;
      if (!legacy) {
        try {
          places = await googleTextSearch(text, c.key);
        } catch (err) {
          // Places API (New) projede açık değilse eski API ile devam et
          if (err.googleStatus !== 403) throw err;
          legacy = true;
          v1Error = err;
        }
      }
      if (legacy) {
        try {
          places = await legacyTextSearch(text, c.key);
        } catch (err) {
          const ex = explainGoogleError(v1Error, c.key);
          throw Object.assign(new Error(`${ex.message} (Google: ${ex.google})`), { status: 502 });
        }
      }
      places.forEach(p => { if (p.id && !seen.has(p.id)) seen.set(p.id, p); });
    }
    let places = [...seen.values()].filter(p => p.businessStatus !== 'CLOSED_PERMANENTLY');
    // Sadece seçilen ilçedeki adresleri al (hiç eşleşme yoksa hepsini tut)
    const inDistrict = places.filter(p => fold(p.formattedAddress).includes(fold(district)));
    if (inDistrict.length) places = inDistrict;

    const clientNames = new Set((await db.all('SELECT name FROM clients')).map(r => fold(r.name)));
    const existing = new Set((await db.all('SELECT place_id FROM prospects WHERE place_id IS NOT NULL')).map(r => r.place_id));
    if (legacy) await legacyEnrich(places.filter(p => !existing.has(p.id) && !clientNames.has(fold(p.displayName?.text))), c.key);
    const stmts = [];
    let added = 0;
    let updated = 0;
    let skippedClients = 0;
    for (const p of places) {
      const name = p.displayName?.text || 'İşletme';
      const phone = p.nationalPhoneNumber || p.internationalPhoneNumber || null;
      const website = p.websiteUri || null;
      const instagram = website && /instagram\.com/i.test(website) ? website : null;
      if (existing.has(p.id)) {
        stmts.push({
          sql: `UPDATE prospects SET rating = ?, rating_count = ?, phone = COALESCE(phone, ?), website = COALESCE(website, ?),
                maps_url = COALESCE(?, maps_url), address = COALESCE(address, ?) WHERE place_id = ?`,
          args: [p.rating || null, p.userRatingCount || 0, phone, instagram ? null : website, p.googleMapsUri || null, p.formattedAddress || null, p.id]
        });
        updated++;
        continue;
      }
      if (clientNames.has(fold(name))) { skippedClients++; continue; }
      stmts.push({
        sql: `INSERT INTO prospects (name, sector, category, district, address, phone, instagram, website, maps_url, rating, rating_count, place_id, source, status, created_by)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'google', 'yeni', ?)`,
        args: [name, CATEGORIES[category].label, category, district, p.formattedAddress || null, phone, instagram, instagram ? null : website,
          p.googleMapsUri || null, p.rating || null, p.userRatingCount || 0, p.id, req.user.id]
      });
      added++;
    }
    for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
    await setSetting(`scan:${district}|${category}`, nowTR());
    res.json({
      success: true, added, updated, found: places.length,
      message: added
        ? `${district} için ${added} yeni ${CATEGORIES[category].label.toLocaleLowerCase('tr')} listeye eklendi.`
        : `Yeni işletme bulunamadı (${updated} kayıt güncellendi).`
    });
  } catch (err) {
    if (err.name === 'AbortError') return res.status(504).json({ error: 'Google zaman aşımına uğradı, tekrar deneyin.' });
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

// İlçedeki aranacak işletmeler
const FILTERS = {
  aranacak: `p.status IN ('yeni','arandi') AND (p.next_call_date IS NULL OR p.next_call_date <= ?)`,
  sonra: `p.status IN ('yeni','arandi') AND p.next_call_date > ?`,
  randevu: `p.status = 'randevu' AND ? IS NOT NULL`,
  olumsuz: `p.status = 'olumsuz' AND ? IS NOT NULL`,
  hepsi: `? IS NOT NULL`
};

router.get('/pool', async (req, res, next) => {
  try {
    const today = todayTR();
    const district = str(req.query.district, 60);
    const category = CATEGORIES[req.query.category] ? req.query.category : null;
    const filter = FILTERS[req.query.filter] ? req.query.filter : 'aranacak';
    const q = str(req.query.q, 80);
    const where = [];
    const args = [];
    if (district) { where.push('p.district = ?'); args.push(district); }
    if (category) { where.push('p.category = ?'); args.push(category); }
    if (q) { where.push('(p.name LIKE ? OR p.address LIKE ? OR p.phone LIKE ?)'); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
    const base = where.length ? `${where.join(' AND ')} AND ` : '';

    const countSql = Object.entries(FILTERS).map(([k, cond]) => `SUM(CASE WHEN ${cond} THEN 1 ELSE 0 END) AS ${k}`).join(', ');
    const [rows, counts] = await Promise.all([
      db.all(`SELECT p.*, u.name AS assigned_name, cu.name AS caller_name FROM prospects p
              LEFT JOIN users u ON u.id = p.assigned_user_id
              LEFT JOIN users cu ON cu.id = p.caller_user_id
              WHERE ${base}${FILTERS[filter]}
              ORDER BY ${filter === 'randevu' ? 'p.appointment_date, p.appointment_time' : filter === 'sonra' ? 'p.next_call_date' : 'COALESCE(p.call_count, 0) > 0, p.next_call_date IS NOT NULL, p.phone IS NULL, COALESCE(p.rating_count, 0) DESC'}, p.name COLLATE NOCASE
              LIMIT 300`, ...args, today),
      // SELECT içindeki parametreler WHERE'den önce gelir
      db.get(`SELECT ${countSql} FROM prospects p ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`,
        ...Object.keys(FILTERS).map(() => today), ...args)
    ]);
    res.json({ data: rows, counts: Object.fromEntries(Object.keys(FILTERS).map(k => [k, Number(counts?.[k] || 0)])) });
  } catch (err) { next(err); }
});

// Arama sonucu kaydı (tek dokunuş)
// "Ara" butonuna basıldı: sonuç girilmese de arama sayılır.
// Aynı kişi aynı gün aynı işletmeye bastığında ve henüz sonuç girmediyse tekrar sayılmaz.
const DIALED = 'arandi';
const pendingDial = (prospectId, userId, day) => db.get(
  `SELECT id FROM call_logs WHERE prospect_id = ? AND user_id = ? AND call_date = ? AND result = ? ORDER BY id DESC LIMIT 1`,
  prospectId, userId, day, DIALED);

router.post('/dial/:id', async (req, res, next) => {
  try {
    const p = await db.get('SELECT id, phone FROM prospects WHERE id = ?', req.params.id);
    if (!p) return res.status(404).json({ error: 'İşletme bulunamadı.' });
    if (!p.phone) return res.status(400).json({ error: 'Bu işletmenin telefonu yok.' });
    const today = todayTR();
    const now = nowTR();
    const time = now.slice(11, 16);
    const pending = await pendingDial(p.id, req.user.id, today);
    if (pending) {
      await db.run('UPDATE call_logs SET call_time = ? WHERE id = ?', time, pending.id);
    } else {
      await db.batch([
        { sql: 'INSERT INTO call_logs (prospect_id, user_id, result, call_date, call_time) VALUES (?, ?, ?, ?, ?)', args: [p.id, req.user.id, DIALED, today, time] },
        { sql: `UPDATE prospects SET last_call_at = ?, status = CASE WHEN status = 'yeni' THEN 'arandi' ELSE status END, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, args: [now, p.id] }
      ]);
    }
    res.json({ success: true, counted: !pending });
  } catch (err) { next(err); }
});

router.post('/call/:id', async (req, res, next) => {
  try {
    const p = await db.get('SELECT * FROM prospects WHERE id = ?', req.params.id);
    if (!p) return res.status(404).json({ error: 'İşletme bulunamadı.' });
    const result = CALL_RESULTS[req.body.result] ? req.body.result : null;
    if (!result) return res.status(400).json({ error: 'Arama sonucunu seçin.' });
    const today = todayTR();
    const now = nowTR();
    const note = str(req.body.note, 1000);
    const contactName = str(req.body.contact_name, 120);
    const updates = { call_count: (Number(p.call_count) || 0) + 1, last_call_at: now, last_call_result: result, last_contact_at: now };
    if (contactName) updates.contact_name = contactName;
    let newStatus = p.status === 'yeni' ? 'arandi' : p.status;

    if (result === 'ulasilamadi' || result === 'tekrar') {
      const next = toDate(req.body.next_call_date);
      updates.next_call_date = next && next > today ? next : addDays(today, 1);
      if (!['yeni', 'arandi'].includes(p.status)) newStatus = p.status;
    } else if (result === 'randevu') {
      const date = toDate(req.body.appointment_date);
      if (!date) return res.status(400).json({ error: 'Randevu tarihini seçin.' });
      updates.appointment_date = date;
      updates.appointment_time = /^\d{2}:\d{2}$/.test(req.body.appointment_time || '') ? req.body.appointment_time : null;
      updates.caller_user_id = req.user.id;
      updates.appointment_ok = req.user.is_manager ? 1 : 0;
      updates.next_call_date = null;
      if (!p.assigned_user_id) updates.assigned_user_id = toInt(req.body.assigned_user_id) || req.user.id;
      newStatus = 'randevu';
    } else {
      updates.next_call_date = null;
      newStatus = 'olumsuz';
    }
    updates.status = newStatus;

    const cols = Object.keys(updates);
    const [hh, mm] = now.slice(11, 16).split(':');
    const pending = await pendingDial(p.id, req.user.id, today);
    await db.batch([
      { sql: `UPDATE prospects SET ${cols.map(c => `${c} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, args: [...Object.values(updates), p.id] },
      // "Ara"ya basıldıktan sonra girilen sonuç aynı aramadır: o kaydı tamamla, yeni arama sayma
      pending
        ? { sql: 'UPDATE call_logs SET result = ?, note = ? WHERE id = ?', args: [result, note, pending.id] }
        : { sql: 'INSERT INTO call_logs (prospect_id, user_id, result, note, call_date, call_time) VALUES (?, ?, ?, ?, ?, ?)', args: [p.id, req.user.id, result, note, today, `${hh}:${mm}`] },
      {
        sql: 'INSERT INTO prospect_notes (prospect_id, user_id, text, status_change) VALUES (?, ?, ?, ?)',
        args: [p.id, req.user.id, `📞 ${CALL_RESULTS[result]}${result === 'randevu' ? ` — ${updates.appointment_date}${updates.appointment_time ? ` ${updates.appointment_time}` : ''}` : ''}${note ? `: ${note}` : ''}`, newStatus !== p.status ? newStatus : null]
      }
    ]);
    const fresh = await db.get('SELECT * FROM prospects WHERE id = ?', p.id);
    await syncAppointmentTask(fresh, req.user.id);
    res.json({ success: true, message: result === 'randevu' ? 'Randevu kaydedildi, yöneticiye iletildi.' : 'Arama kaydedildi.' });
  } catch (err) { next(err); }
});

// Elle işletme ekleme (Google'da olmayan yerler)
// Elle işletme ekleme yalnızca yöneticide: personel dışarıdan numara getiremez
router.post('/manual', requireAdmin, async (req, res, next) => {
  try {
    const name = str(req.body.name, 200);
    if (!name) return res.status(400).json({ error: 'İşletme adı zorunludur.' });
    const category = CATEGORIES[req.body.category] ? req.body.category : null;
    const r = await db.run(
      `INSERT INTO prospects (name, sector, category, district, address, phone, contact_name, instagram, source, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manuel', 'yeni', ?)`,
      name, category ? CATEGORIES[category].label : null, category, str(req.body.district, 60), str(req.body.address, 500),
      str(req.body.phone, 40), str(req.body.contact_name, 120), str(req.body.instagram, 200), req.user.id
    );
    await db.run(`INSERT INTO prospect_notes (prospect_id, user_id, text, status_change) VALUES (?, ?, 'Arama listesine elle eklendi.', 'yeni')`, r.lastInsertRowid, req.user.id);
    res.json({ success: true, id: r.lastInsertRowid, message: `${name} arama listesine eklendi.` });
  } catch (err) { next(err); }
});

// ==========================================
// RANDEVULAR (pazarlama kendi aldıklarını, müdür hepsini görür)
// ==========================================
router.get('/appointments', requireRoles('pazarlama'), async (req, res, next) => {
  try {
    const today = todayTR();
    const mine = !req.user.is_manager;
    const rows = await db.all(`
      SELECT p.*, u.name AS assigned_name, cu.name AS caller_name,
             (SELECT t.status FROM tasks t WHERE t.prospect_id = p.id AND t.type = 'satis' ORDER BY t.id DESC LIMIT 1) AS task_status
      FROM prospects p
      LEFT JOIN users u ON u.id = p.assigned_user_id
      LEFT JOIN users cu ON cu.id = COALESCE(p.caller_user_id, p.created_by)
      WHERE p.appointment_date IS NOT NULL
        AND (p.status IN ('randevu', 'gorusuldu', 'teklif') OR p.appointment_date >= ?)
        ${mine ? 'AND (p.caller_user_id = ? OR p.assigned_user_id = ?)' : ''}
      ORDER BY CASE WHEN p.status = 'randevu' THEN 0 ELSE 1 END, p.appointment_date, p.appointment_time IS NULL, p.appointment_time
      LIMIT 300`, addDays(today, -30), ...(mine ? [req.user.id, req.user.id] : []));

    const [callStats, weekStats] = await Promise.all([
      db.all(`SELECT l.user_id, u.name, COUNT(*) AS calls, SUM(CASE WHEN l.result = 'randevu' THEN 1 ELSE 0 END) AS appts
              FROM call_logs l LEFT JOIN users u ON u.id = l.user_id WHERE l.call_date = ? GROUP BY l.user_id`, today),
      db.all(`SELECT l.user_id, COUNT(*) AS calls, SUM(CASE WHEN l.result = 'randevu' THEN 1 ELSE 0 END) AS appts
              FROM call_logs l WHERE l.call_date >= ? GROUP BY l.user_id`, addDays(today, -6))
    ]);
    const visibleStats = mine ? callStats.filter(s => Number(s.user_id) === Number(req.user.id)) : callStats;
    res.json({
      today,
      data: rows,
      callStats: visibleStats.map(s => ({
        user_id: s.user_id, name: s.name, calls: Number(s.calls), appts: Number(s.appts || 0),
        weekCalls: Number(weekStats.find(w => Number(w.user_id) === Number(s.user_id))?.calls || 0),
        weekAppts: Number(weekStats.find(w => Number(w.user_id) === Number(s.user_id))?.appts || 0)
      }))
    });
  } catch (err) { next(err); }
});

// Personel arama performansı: kim, hangi gün kaç arama yaptı
router.get('/report', requireManager, async (req, res, next) => {
  try {
    const days = Math.min(90, Math.max(1, toInt(req.query.days) || 14));
    const today = todayTR();
    const from = addDays(today, -(days - 1));
    const [rows, users] = await Promise.all([
      db.all(`SELECT user_id, call_date, result, COUNT(*) AS n, MIN(call_time) AS first_at, MAX(call_time) AS last_at
              FROM call_logs WHERE call_date BETWEEN ? AND ? GROUP BY user_id, call_date, result`, from, today),
      db.all('SELECT id, name, panel_role, active FROM users ORDER BY name COLLATE NOCASE')
    ]);
    const dates = Array.from({ length: days }, (_, i) => addDays(today, -i));
    const byUser = {};
    for (const r of rows) {
      const u = (byUser[r.user_id] = byUser[r.user_id] || { days: {}, results: {}, calls: 0, appts: 0 });
      const d = (u.days[r.call_date] = u.days[r.call_date] || { calls: 0, appts: 0, first: null, last: null });
      const n = Number(r.n);
      d.calls += n; u.calls += n;
      if (r.result === 'randevu') { d.appts += n; u.appts += n; }
      u.results[r.result] = (u.results[r.result] || 0) + n;
      if (r.first_at && (!d.first || r.first_at < d.first)) d.first = r.first_at;
      if (r.last_at && (!d.last || r.last_at > d.last)) d.last = r.last_at;
    }
    // Arama yapan herkes + aktif pazarlama personeli (hiç aramasa da görünsün)
    const people = users
      .filter(u => byUser[u.id] || (u.active && u.panel_role === 'pazarlama'))
      .map(u => {
        const s = byUser[u.id] || { days: {}, results: {}, calls: 0, appts: 0 };
        const activeDays = Object.keys(s.days).length;
        return {
          id: u.id, name: u.name, panel_role: u.panel_role,
          calls: s.calls, appts: s.appts, results: s.results, activeDays,
          avgPerDay: activeDays ? Math.round((s.calls / activeDays) * 10) / 10 : 0,
          apptRate: s.calls ? Math.round((s.appts / s.calls) * 1000) / 10 : 0,
          today: s.days[today] || { calls: 0, appts: 0, first: null, last: null },
          days: s.days
        };
      })
      .sort((a, b) => b.calls - a.calls);
    res.json({ today, from, dates, people, resultLabels: { ...CALL_RESULTS, [DIALED]: 'Arandı, sonuç girilmedi' } });
  } catch (err) { next(err); }
});

// Müdür randevuyu planlar (tarih/saat/görüşmeye gidecek kişi)
router.post('/appointments/:id/plan', requireManager, async (req, res, next) => {
  try {
    const p = await db.get('SELECT * FROM prospects WHERE id = ?', req.params.id);
    if (!p) return res.status(404).json({ error: 'İşletme bulunamadı.' });
    const date = toDate(req.body.appointment_date) || p.appointment_date;
    if (!date) return res.status(400).json({ error: 'Randevu tarihi gerekli.' });
    const time = /^\d{2}:\d{2}$/.test(req.body.appointment_time || '') ? req.body.appointment_time : (req.body.appointment_time === '' ? null : p.appointment_time);
    const assignee = toInt(req.body.assigned_user_id) || p.assigned_user_id || req.user.id;
    const note = str(req.body.note, 1000);
    await db.run(`UPDATE prospects SET appointment_date = ?, appointment_time = ?, assigned_user_id = ?, appointment_ok = 1,
                  status = CASE WHEN status IN ('yeni','arandi') THEN 'randevu' ELSE status END, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      date, time, assignee, p.id);
    const who = await db.get('SELECT name FROM users WHERE id = ?', assignee);
    await db.run('INSERT INTO prospect_notes (prospect_id, user_id, text) VALUES (?, ?, ?)', p.id, req.user.id,
      `📅 Görüşme planlandı: ${date}${time ? ` ${time}` : ''} — ${who?.name || 'atanmadı'}${note ? ` (${note})` : ''}`);
    const fresh = await db.get('SELECT * FROM prospects WHERE id = ?', p.id);
    await syncAppointmentTask(fresh, req.user.id);
    res.json({ success: true, message: `Görüşme planlandı, ${who?.name || 'sorumlu'} görev listesine düştü.` });
  } catch (err) { next(err); }
});

module.exports = router;
module.exports.CATEGORIES = CATEGORIES;
