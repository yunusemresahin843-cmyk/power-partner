// Saha Ziyaret harita verisi: OpenStreetMap (Overpass) sorgularını sunucu adına çalıştırır ve önbellekler.
// Böylece ekipteki herkes aynı veriyi paylaşır, telefonlar ağır sorguyu tekrar tekrar beklemez.
// Yalnızca queries.mjs içindeki sabit sorgular çalışır (serbest sorgu yok); veri herkese açık OSM verisidir.
const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const router = express.Router();
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];
const TTL = 14 * 864e5;
const DIR = path.join(os.tmpdir(), 'saha-geo');
try { fs.mkdirSync(DIR, { recursive: true }); } catch { /* yoksay */ }

let Q = null;
const queries = () => Q || (Q = import('../../client/src/saha/queries.mjs'));
const mem = new Map(); // key -> { t, buf (gzip json) }
const inflight = new Map();
const fileOf = (key) => path.join(DIR, Buffer.from(key).toString('base64url') + '.json.gz');

function readCache(key) {
  const m = mem.get(key);
  if (m && Date.now() - m.t < TTL) return m;
  try {
    const f = fileOf(key); const st = fs.statSync(f);
    if (Date.now() - st.mtimeMs < TTL) { const c = { t: st.mtimeMs, buf: fs.readFileSync(f) }; mem.set(key, c); return c; }
  } catch { /* yok */ }
  return null;
}

async function runOverpass(query) {
  let last;
  // ana sunucu ara sıra 502/504 verir: tüm sunucular iki tur denenir
  for (const ep of [...ENDPOINTS, ...ENDPOINTS]) {
    try {
      const r = await fetch(ep, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'PowerMediaPanel-Saha/1.0' },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(250000)
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const text = await r.text();
      const d = JSON.parse(text);
      if (d.remark && /error|timed out|runtime/i.test(d.remark) && !d.elements?.length) throw new Error(d.remark.slice(0, 120));
      return { text, count: d.elements?.length || 0 };
    } catch (e) { last = e; console.warn('⚠️ Overpass', ep, e.message); await new Promise((r) => setTimeout(r, 1500)); }
  }
  throw new Error('Harita sunucularına ulaşılamadı: ' + (last?.message || '?'));
}

router.get('/:kind', async (req, res, next) => {
  try {
    const { buildQuery, geoKey } = await queries();
    const params = { ...req.query }; const fresh = params.fresh === '1'; delete params.fresh;
    let query;
    try { query = buildQuery(req.params.kind, params); } catch (e) { return res.status(400).json({ error: e.message }); }
    const key = geoKey(req.params.kind, params);
    let c = fresh ? null : readCache(key);
    if (!c) {
      if (!inflight.has(key)) {
        inflight.set(key, (async () => {
          const { text, count } = await runOverpass(query);
          const buf = zlib.gzipSync(text);
          const entry = { t: Date.now(), buf };
          if (count) { mem.set(key, entry); fs.writeFile(fileOf(key), buf, () => {}); }
          return entry;
        })().finally(() => inflight.delete(key)));
      }
      c = await inflight.get(key);
    }
    res.set('Content-Type', 'application/json; charset=utf-8');
    res.set('Content-Encoding', 'gzip');
    res.set('Cache-Control', 'no-store');
    res.set('X-Geo-Cached-At', new Date(c.t).toISOString());
    res.end(c.buf);
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

module.exports = router;
