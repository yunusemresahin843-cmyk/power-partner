// Saha Ziyaret motoru: veri yükleme (OpenStreetMap/Overpass + CRM), bölge ataması,
// ziyaret kayıtları (ekip senkronlu) ve günlük rota planlayıcı.
// React bileşenleri `subscribe` ile değişiklikleri dinler.

const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
];
const CACHE_DAYS = 14;
const API = '/api/saha';
// Power Media oturum anahtarı her istekle gönderilir
const authHeaders = (extra = {}) => ({ ...extra, 'X-Session-Token': localStorage.getItem('pm_session_token') || '' });

export const DEFAULT_START = { lat: 41.3356, lng: 36.2655, label: 'Atakum' };
export const SAMSUN_VIEW = [[40.75, 34.95], [41.75, 37.15]];

export const CATS = {
  cafe: 'Kafe', restaurant: 'Restoran', fast_food: 'Fast food / Dönerci', pastane: 'Pastane',
  bar: 'Bar / Pub', ice_cream: 'Dondurmacı', coffee: 'Kahve dükkanı', firin: 'Fırın', crm: 'CRM kaydı', manual: 'Elle eklenen'
};
const DEFAULT_CATS = ['cafe', 'restaurant', 'fast_food', 'pastane', 'bar', 'ice_cream', 'coffee', 'crm', 'manual'];

export const STATUS = {
  yeni:    { label: 'Gidilmedi',        c: '#94A3B8', cls: 'bg-slate-100 text-slate-600 border-slate-200', visited: false },
  planli:  { label: 'Planlandı',        c: '#3B82F6', cls: 'bg-blue-50 text-blue-700 border-blue-200', visited: false },
  ziyaret: { label: 'Sunum yapıldı',    c: '#EAB308', cls: 'bg-amber-50 text-amber-700 border-amber-200', visited: true },
  tekrar:  { label: 'Tekrar gidilecek', c: '#A855F7', cls: 'bg-purple-50 text-purple-700 border-purple-200', visited: true },
  satis:   { label: 'Satış yapıldı',    c: '#16A34A', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', visited: true },
  red:     { label: 'İlgilenmedi',      c: '#EF4444', cls: 'bg-rose-50 text-rose-700 border-rose-200', visited: true },
  kapali:  { label: 'Kapalı / Yok',     c: '#475569', cls: 'bg-slate-200 text-slate-700 border-slate-300', visited: true }
};

export const PERSON_COLORS = ['#2563EB', '#9333EA', '#EA580C', '#0D9488', '#DB2777', '#65A30D'];
export const DEFAULT_STAFF = [
  { name: 'Saha Personeli 1', quota: 15, driver: false },
  { name: 'Saha Personeli 2', quota: 15, driver: false },
  { name: 'Saha Direktörü', quota: 10, driver: true }
];

const WALK_FACTOR = 1.3, DRIVE_FACTOR = 1.45, WALK_KMH = 4.5, DRIVE_KMH = 24;

// ------------------------------------------------------------------ yardımcılar
export const trLower = (s) => String(s || '').toLocaleLowerCase('tr-TR');
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
export const todayStr = (off = 0) => { const d = new Date(); d.setDate(d.getDate() + off); const z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
export const fmtDate = (s) => (s ? new Date(s + 'T12:00:00').toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' }) : '');
export const fmtTime = (min) => { const m = Math.round(min); return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const parseTime = (s) => { const [h, m] = String(s || '09:30').split(':').map(Number); return (h || 0) * 60 + (m || 0); };

const KY = 110540;
export function dist(a, b) {
  const kx = 111320 * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  const dx = (a.lng - b.lng) * kx, dy = (a.lat - b.lat) * KY;
  return Math.sqrt(dx * dx + dy * dy);
}
function segDist(p, a, b) {
  const kx = 111320 * Math.cos(p.lat * Math.PI / 180);
  const ax = (a.lng - p.lng) * kx, ay = (a.lat - p.lat) * KY, bx = (b.lng - p.lng) * kx, by = (b.lat - p.lat) * KY;
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 ? -(ax * dx + ay * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx, y = ay + t * dy; return Math.sqrt(x * x + y * y);
}

// ------------------------------------------------------------------ geometri
const samePt = (a, b) => Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7;
export function assembleRings(ways) {
  const pool = ways.filter((w) => w.length > 1).map((w) => w.slice());
  const rings = [];
  while (pool.length) {
    let cur = pool.shift();
    for (let guard = 0; guard < 20000 && !samePt(cur[0], cur[cur.length - 1]); guard++) {
      let found = false;
      for (let i = 0; i < pool.length; i++) {
        const w = pool[i], end = cur[cur.length - 1];
        if (samePt(w[0], end)) cur = cur.concat(w.slice(1));
        else if (samePt(w[w.length - 1], end)) cur = cur.concat(w.slice().reverse().slice(1));
        else if (samePt(w[w.length - 1], cur[0])) cur = w.slice(0, -1).concat(cur);
        else if (samePt(w[0], cur[0])) cur = w.slice().reverse().slice(0, -1).concat(cur);
        else continue;
        pool.splice(i, 1); found = true; break;
      }
      if (!found) break;
    }
    if (cur.length >= 4) rings.push(cur);
  }
  return rings;
}
function ringsBBox(rings) {
  let s = 90, w = 180, n = -90, e = -180;
  for (const r of rings) for (const [la, lo] of r) { if (la < s) s = la; if (la > n) n = la; if (lo < w) w = lo; if (lo > e) e = lo; }
  return { s, w, n, e };
}
const inBBox = (p, b) => p.lat >= b.s && p.lat <= b.n && p.lng >= b.w && p.lng <= b.e;
function pointInRings(lat, lng, rings) {
  let inside = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const yi = r[i][0], xi = r[i][1], yj = r[j][0], xj = r[j][1];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export const inArea = (p, a) => (a?.rings ? inBBox(p, a.bbox) && pointInRings(p.lat, p.lng, a.rings) : false);
const ringArea = (r) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][1] + r[i][1]) * (r[j][0] - r[i][0]); return Math.abs(s / 2); };
function labelPoint(outers, rings) {
  const big = outers.slice().sort((a, b) => ringArea(b) - ringArea(a))[0];
  let cy = 0, cx = 0; for (const [la, lo] of big) { cy += la; cx += lo; } cy /= big.length; cx /= big.length;
  if (pointInRings(cy, cx, rings)) return { lat: cy, lng: cx };
  const xs = [];
  for (let i = 0, j = big.length - 1; i < big.length; j = i++) {
    const yi = big[i][0], xi = big[i][1], yj = big[j][0], xj = big[j][1];
    if ((yi > cy) !== (yj > cy)) xs.push(((xj - xi) * (cy - yi)) / (yj - yi) + xi);
  }
  xs.sort((a, b) => a - b);
  let best = null, bw = -1;
  for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > bw) { bw = xs[i + 1] - xs[i]; best = (xs[i] + xs[i + 1]) / 2; }
  return { lat: cy, lng: best ?? big[0][1] };
}
export function relToArea(el) {
  const ow = [], iw = [];
  for (const m of el.members || []) {
    if (m.type !== 'way' || !m.geometry) continue;
    (m.role === 'inner' ? iw : ow).push(m.geometry.filter(Boolean).map((g) => [g.lat, g.lon]));
  }
  const outers = assembleRings(ow), inners = assembleRings(iw);
  if (!outers.length) return null;
  const rings = outers.concat(inners); const t = el.tags || {};
  return { id: 'r' + el.id, osmId: el.id, name: t['name:tr'] || t.name || ('#' + el.id), adminLevel: Number(t.admin_level) || 0, rings, outers, bbox: ringsBBox(outers), label: labelPoint(outers, rings) };
}

// ------------------------------------------------------------------ önbellek
const idb = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('saha-cache', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('kv', mode); const q = fn(t.objectStore('kv')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  return { get: (k) => tx('readonly', (s) => s.get(k)).catch(() => null), set: (k, v) => tx('readwrite', (s) => s.put(v, k)).catch(() => null), clear: () => tx('readwrite', (s) => s.clear()).catch(() => null) };
})();

// ------------------------------------------------------------------ olay yayını
const listeners = new Set();
let version = 0;
export const subscribe = (f) => { listeners.add(f); return () => listeners.delete(f); };
export const getVersion = () => version;
const bump = () => { version++; listeners.forEach((f) => f()); };

export const S = {
  districts: [], distById: new Map(), pois: new Map(), mahByDist: new Map(), mahById: new Map(), streetsByMah: new Map(),
  cats: new Set(JSON.parse(localStorage.getItem('saha_cats2') || 'null') || DEFAULT_CATS),
  loading: '', error: '', ready: false, showExcluded: false, distMem: new Map(), online: false, syncState: 'yerel'
};
const setLoading = (t) => { S.loading = t || ''; bump(); };

async function overpass(query, cacheKey, label) {
  if (cacheKey) { const c = await idb.get(cacheKey); if (c && c.d?.elements?.length && Date.now() - c.t < CACHE_DAYS * 864e5) return c.d; }
  let lastErr;
  for (const ep of OVERPASS) {
    try {
      setLoading(label);
      const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(query), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      if (cacheKey && d.elements?.length) await idb.set(cacheKey, { t: Date.now(), d });
      return d;
    } catch (e) { lastErr = e; }
  }
  throw new Error('Harita verisi sunucusuna ulaşılamadı (' + (lastErr?.message || '?') + '). Birkaç dakika sonra tekrar deneyin.');
}

// ------------------------------------------------------------------ kayıtlar + ekip senkronu
const LS = 'saha_records_v1', LSP = 'saha_pending_v1', LSS = 'saha_since_v1';
const recs = new Map(Object.entries(JSON.parse(localStorage.getItem(LS) || '{}')));
const pending = new Set(JSON.parse(localStorage.getItem(LSP) || '[]'));
let since = Number(localStorage.getItem(LSS) || 0), syncTimer = null;
const persist = () => { localStorage.setItem(LS, JSON.stringify(Object.fromEntries(recs))); localStorage.setItem(LSP, JSON.stringify([...pending])); localStorage.setItem(LSS, String(since)); };

async function sync() {
  try {
    if (pending.size) {
      const records = [...pending].map((id) => recs.get(id)).filter(Boolean);
      const r = await fetch(API + '/records', { method: 'POST', headers: authHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ records }) });
      if (!r.ok) throw new Error('yazma');
      pending.clear();
    }
    const r = await fetch(API + '/records?since=' + since, { headers: authHeaders() });
    if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) throw new Error('okuma');
    const d = await r.json();
    // Sunucu sıfırlanmışsa (kimlik değişti ve sunucuda bizdekinden az kayıt var) tüm yerel kayıtları geri yükle
    const prevInst = localStorage.getItem('saha_instance');
    if (d.instance && prevInst && d.instance !== prevInst && d.total < recs.size) {
      for (const id of recs.keys()) pending.add(id);
      localStorage.setItem('saha_instance', d.instance);
      since = 0; persist();
      setTimeout(sync, 50);
    }
    if (d.instance) localStorage.setItem('saha_instance', d.instance);
    let changed = false;
    for (const rec of d.records) {
      const cur = recs.get(rec.id);
      if (!cur || rec.updated_at > cur.updated_at) { recs.set(rec.id, rec); changed = true; }
      if (rec.updated_at > since) since = rec.updated_at;
    }
    persist();
    S.online = true; S.syncState = 'ok';
    if (changed) { loadManual(); assignDistricts(); }
    bump();
  } catch {
    S.syncState = 'err'; bump();
  }
}
export const rec = (id) => { const r = recs.get(id); return r && !r.deleted ? r : null; };
export const recsOf = (kind) => [...recs.values()].filter((r) => !r.deleted && r.kind === kind);
export function putRec(id, kind, data, deleted = false) {
  recs.set(id, { id, kind, data, deleted, updated_at: Date.now() }); pending.add(id); persist();
  clearTimeout(syncTimer); syncTimer = setTimeout(sync, 1000); bump();
}
export const statusOf = (pid) => rec('biz:' + pid)?.data.status || 'yeni';
export const bizData = (pid) => rec('biz:' + pid)?.data || {};
export const areaData = (key) => rec('area:' + key)?.data || {};
// ---------------------------------------------------------------- hedef dışı işletmeler
// Zincir/franchise ve kamu işletmelerinde satın alma yetkilisi bulunmaz: sayılara, haritaya ve plana girmezler.
const CHAINS = [
  'kolombiya', 'colombia', 'columbia', 'kolombia', 'kahve dünyası', 'kahve dunyasi', 'starbucks', 'caribou', 'gloria jean', 'espresso lab', 'tchibo', 'caffè nero', 'caffe nero',
  'costa coffee', 'dunkin', 'krispy kreme', 'coffy', 'kahve diyarı', 'brew mood', 'arabica', 'walter', 'mackbear', 'cup of joy', 'petra roasting',
  'simit sarayı', 'mado', 'özsüt', 'saray muhallebicisi', 'pelit', 'tavuk dünyası', 'köfteci yusuf', 'baydöner', 'bay döner', 'usta dönerci',
  'komagene', 'hd iskender', 'bereket döner', 'dürümzade', 'mcdonald', 'burger king', 'kfc', 'popeyes', 'domino', 'pizza hut', 'little caesars',
  'sbarro', 'arby', 'subway', 'carl s jr', 'wendy', 'big chefs', 'bigchefs', 'midpoint', 'cookshop', 'günaydın', 'nusret', 'nusr et', 'develi',
  'pidem', 'çılgın dönerci', 'doyuyo', 'maydonoz', 'kasap döner', 'etiler köfte', 'sushico', 'wok to walk', 'chicken world', 'pasaport pizza',
  'pizza lazza', 'tostçu erol', 'bursa kebap evi', 'dominos', 'golden chicken', 'max burger', 'by döner', 'kahve durağı', 'mavi köşk',
  'öncü döner', 'sultanahmet köftecisi', 'tarihi sultanahmet', 'hacıoğlu', 'kebapçı iskender', 'damla künefe', 'elif künefe', 'hafız mustafa', 'koska',
  'cafe nero', 'starbucks coffee'
];
const PUBLIC_RE = /(^|[^0-9])153([^0-9]|$)|belediye|büyükşehir|valilik|kaymakamlık|üniversite|ünv\.|kyk|yurdu|öğretmenevi|ogretmenevi|polisevi|orduevi|askeri|jandarma|hastane|yemekhane|aşevi|kent lokantası|halk lokantası|sosyal tesis|dernek|vakfı|kızılay|sgk|tcdd|meslek yüksek|lisesi|okulu|kantin/i;
const normKey = (s) => trLower(s).replace(/[^a-zçğıöşü0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
// Eşleştirme anahtarı: büyük harfle yazılmış adlarda I→ı dönüşümü eşleşmeyi bozmasın diye ı ve i aynı sayılır
const foldKey = (s) => normKey(s).replace(/ı/g, 'i');
const CHAIN_KEYS = CHAINS.map(foldKey);
const GENERIC = new Set(['cafe', 'kafe', 'kafeterya', 'coffee', 'kahve', 'kahvesi', 'restaurant', 'restoran', 'lokanta', 'lokantası', 've', 'the', 'pastane', 'pastanesi', 'pastanesı', 'börek', 'döner', 'kebap', 'pide', 'şube', 'şubesi']);
function chainKey(name) {
  const toks = foldKey(name).split(' ').filter((x) => x && !GENERIC.has(x) && !GENERIC.has(x.replace(/i/g, 'ı')));
  return toks.length >= 2 ? toks.slice(0, 2).join(' ') : foldKey(name);
}
function classifyPois() {
  const cnt = new Map();
  for (const p of S.pois.values()) if (p.name) { const k = chainKey(p.name); cnt.set(k, (cnt.get(k) || 0) + 1); }
  for (const p of S.pois.values()) {
    const n = ' ' + foldKey(p.name) + ' ';
    p.exclReason = null;
    if (p.src === 'manual') continue;
    if (p.pub || PUBLIC_RE.test(trLower(p.name || '')) || PUBLIC_RE.test(n) || PUBLIC_RE.test(n.replace(/i/g, 'ı'))) p.exclReason = 'Kamu / kurum işletmesi';
    else if (p.foodCourt) p.exclReason = 'AVM yemek katı';
    else if (p.chain || CHAIN_KEYS.some((c) => n.includes(' ' + c + ' ') || (c.length >= 7 && n.includes(' ' + c)) || (c.length >= 8 && n.replace(/ /g, '').includes(c.replace(/ /g, ''))))) p.exclReason = 'Zincir / franchise';
    else if (p.name && cnt.get(chainKey(p.name)) >= 3) p.exclReason = `Zincir (Samsun'da ${cnt.get(chainKey(p.name))} şube)`;
  }
}
export function excluded(p) {
  const d = bizData(p.id);
  if (d.excluded) return true;
  return !!p.exclReason && !d.forceInclude;
}
export const exclReasonOf = (p) => (bizData(p.id).excluded ? 'Elle hedef dışı bırakıldı' : p.exclReason);
export function setExcluded(pid, on) { const d = bizData(pid); putRec('biz:' + pid, 'biz', { status: 'yeni', ...d, excluded: !!on, forceInclude: !on }); }
export function setShowExcluded(v) { S.showExcluded = !!v; bump(); }
export const excludedCount = () => [...S.pois.values()].filter((p) => p.distId && S.cats.has(p.cat) && excluded(p)).length;
export const visible = (p) => S.cats.has(p.cat) && (S.showExcluded || !excluded(p));
export function setCats(list) { S.cats = new Set(list); localStorage.setItem('saha_cats2', JSON.stringify(list)); bump(); }

export function setStatus(pid, st, { note, by } = {}) {
  const old = bizData(pid);
  const history = (old.history || []).concat([{ status: st, at: new Date().toLocaleString('tr-TR'), by: by || '', note: note || '' }]).slice(-30);
  const data = { ...old, status: st, history, updatedBy: by || '' };
  if (note != null) data.note = note;
  if (STATUS[st].visited) data.visitedAt = todayStr();
  putRec('biz:' + pid, 'biz', data);
}
export function setNote(pid, note) { putRec('biz:' + pid, 'biz', { status: 'yeni', ...bizData(pid), note }); }
export function setArea(key, patch) { putRec('area:' + key, 'area', { ...areaData(key), ...patch }); }
export function addManual({ name, lat, lng, by }) {
  const id = 'manual:' + Date.now().toString(36);
  putRec('biz:' + id, 'biz', { status: 'yeni', manual: { name, lat, lng }, history: [], updatedBy: by || '' });
  loadManual(); assignDistricts();
  const p = S.pois.get(id);
  if (p?.distId && S.mahByDist.has(p.distId)) for (const m of S.mahByDist.get(p.distId)) if (m.rings && inArea(p, m)) { p.mahId = m.id; S.streetsByMah.delete(m.id); }
  bump(); return id;
}
export function staffList() { return rec('staff:list')?.data.list || DEFAULT_STAFF; }
export function saveStaff(list) { putRec('staff:list', 'staff', { list }); }

// ------------------------------------------------------------------ veri yükleme
function catOf(t) {
  const a = t.amenity, sh = t.shop;
  if (a === 'cafe') return 'cafe';
  if (a === 'restaurant' || a === 'food_court') return 'restaurant';
  if (a === 'fast_food') return 'fast_food';
  if (a === 'bar' || a === 'pub' || a === 'biergarten') return 'bar';
  if (a === 'ice_cream') return 'ice_cream';
  if (sh === 'pastry' || sh === 'confectionery') return 'pastane';
  if (sh === 'coffee') return 'coffee';
  if (sh === 'bakery') return 'firin';
  return null;
}
const normName = (s) => trLower(s).replace(/[^a-zçğıöşü0-9 ]/g, ' ').replace(/\b(cafe|kafe|restaurant|restoran|lokanta|ve)\b/g, ' ').replace(/\s+/g, ' ').trim();
function similar(a, b) {
  a = normName(a); b = normName(b); if (!a || !b) return false;
  if (a.includes(b) || b.includes(a)) return true;
  const A = new Set(a.split(' ')), B = b.split(' ');
  return B.filter((x) => A.has(x) && x.length > 2).length / Math.max(1, Math.min(A.size, B.length)) >= 0.5;
}

async function loadDistricts(force) {
  const q = `[out:json][timeout:120];
(area["ISO3166-2"="TR-55"]; area["boundary"="administrative"]["admin_level"="4"]["name"="Samsun"];)->.il;
rel(area.il)["boundary"="administrative"]["admin_level"="6"];
out tags geom;`;
  const d = await overpass(q, force ? null : 'districts', 'Samsun ilçe sınırları indiriliyor');
  if (force && d.elements?.length) await idb.set('districts', { t: Date.now(), d });
  if (!d.elements?.length) throw new Error('Samsun ilçe sınırları harita sunucusundan boş geldi. "Veriyi yenile" ile tekrar deneyin.');
  S.districts = d.elements.map(relToArea).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  S.distById = new Map(S.districts.map((x) => [x.id, x]));
}
const POI_FILTER = `nwr(area.a)["amenity"~"^(cafe|restaurant|fast_food|food_court|bar|pub|biergarten|ice_cream)$"];
  nwr(area.a)["shop"~"^(pastry|confectionery|coffee|bakery)$"];`;
// Hangi işletmenin hangi bölgede olduğunu harita sunucusu hesaplar (sınır içi testi sunucuda yapılır)
function parseMembership(d) {
  const m = new Map(); let cur = null;
  for (const el of d.elements || []) {
    if (el.type === 'relation' && el.tags?.boundary) cur = 'r' + el.id;
    else if (cur) m.set('osm:' + el.type[0] + el.id, cur);
  }
  return m;
}
async function loadDistrictMembership(force) {
  const q = `[out:json][timeout:180];
(area["ISO3166-2"="TR-55"]; area["boundary"="administrative"]["admin_level"="4"]["name"="Samsun"];)->.il;
rel(area.il)["boundary"="administrative"]["admin_level"="6"]->.ds;
foreach.ds->.d(
  .d out tags;
  .d map_to_area->.a;
  (
  ${POI_FILTER}
  );
  out ids;
);`;
  try {
    const d = await overpass(q, force ? null : 'distmem2', 'İşletmeler ilçelere yerleştiriliyor');
    if (force && d.elements?.length) await idb.set('distmem2', { t: Date.now(), d });
    S.distMem = parseMembership(d);
  } catch { S.distMem = new Map(); }
}

async function loadPois(force) {
  const q = `[out:json][timeout:180];
(area["ISO3166-2"="TR-55"]; area["boundary"="administrative"]["admin_level"="4"]["name"="Samsun"];)->.il;
(
  nwr(area.il)["amenity"~"^(cafe|restaurant|fast_food|food_court|bar|pub|biergarten|ice_cream)$"];
  nwr(area.il)["shop"~"^(pastry|confectionery|coffee|bakery)$"];
);
out center tags;`;
  const d = await overpass(q, force ? null : 'pois', 'Samsun\'daki kafe ve restoranlar indiriliyor');
  if (force && d.elements?.length) await idb.set('pois', { t: Date.now(), d });
  for (const [k, p] of S.pois) if (p.src === 'osm') S.pois.delete(k);
  for (const el of d.elements) {
    const t = el.tags || {}; const cat = catOf(t); if (!cat) continue;
    const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon; if (lat == null) continue;
    const id = 'osm:' + el.type[0] + el.id;
    S.pois.set(id, { id, src: 'osm', cat, lat, lng, name: t.name || t['name:tr'] || '', chain: !!(t.brand || t['brand:wikidata']),
      pub: /belediye|büyükşehir|valilik|bakanlığ|müdürlüğ|üniversite|kamu/i.test(trLower(`${t.operator || ''} ${t['operator:type'] || ''}`)) || ['public', 'government'].includes(t['operator:type']),
      foodCourt: t.amenity === 'food_court',
      phone: t.phone || t['contact:phone'] || '', insta: t['contact:instagram'] || '', addrStreet: t['addr:street'] || '' });
  }
}
async function loadCrm() {
  try {
    const r = await fetch(API + '/crm-leads');
    if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) return;
    const { leads } = await r.json();
    const osm = [...S.pois.values()].filter((p) => p.src === 'osm');
    for (const l of leads) {
      const lat = Number(l.lat), lng = Number(l.lng); if (!lat || !lng) continue;
      const pt = { lat, lng };
      const dup = osm.find((p) => Math.abs(p.lat - lat) < 0.0008 && Math.abs(p.lng - lng) < 0.001 && dist(p, pt) < 70 && similar(p.name, l.name));
      if (dup) { dup.crm = l; dup.phone = dup.phone || l.phone; continue; }
      const c = trLower(l.category);
      const cat = /kafe|cafe|kahve|coffee/.test(c) ? 'cafe' : /restoran|restaurant|lokanta|kebap|döner|pide|yemek/.test(c) ? 'restaurant'
        : /pastane|pasta|tatlı/.test(c) ? 'pastane' : /fast|burger|pizza/.test(c) ? 'fast_food' : 'crm';
      S.pois.set('crm:' + l.id, { id: 'crm:' + l.id, src: 'crm', cat, lat, lng, name: l.name, chain: false, phone: l.phone || '', insta: l.instagram || '', addrStreet: '', crm: l });
    }
  } catch { /* CRM opsiyonel */ }
}
function loadManual() {
  for (const r of recsOf('biz')) {
    const m = r.data.manual; if (!m) continue;
    const id = r.id.slice(4);
    if (!S.pois.has(id)) S.pois.set(id, { id, src: 'manual', cat: 'manual', lat: m.lat, lng: m.lng, name: m.name, chain: false, phone: '', insta: '', addrStreet: '' });
  }
}
function assignDistricts() {
  for (const p of S.pois.values()) {
    if (p.distId) continue;
    const m = S.distMem?.get(p.id);
    if (m && S.distById.has(m)) { p.distId = m; continue; }
    for (const d of S.districts) if (inArea(p, d)) { p.distId = d.id; break; }
    if (!p.distId) { // son çare: en yakın ilçe merkezi (yalnız sınır kutusu içindeyse)
      let best = null, bd = Infinity;
      for (const d of S.districts) if (inBBox(p, d.bbox)) { const dd = dist(p, d.label); if (dd < bd) { bd = dd; best = d; } }
      if (best) p.distId = best.id;
    }
  }
}

let booted = null;
export function boot(force = false) {
  if (booted && !force) return booted;
  booted = (async () => {
    S.error = '';
    if (!S.online) { await sync(); if (S.online) { setInterval(sync, 20000); window.addEventListener('focus', sync); } }
    try {
      if (force) { await idb.clear(); S.mahByDist.clear(); S.mahById.clear(); S.streetsByMah.clear(); for (const p of S.pois.values()) { p.distId = null; p.mahId = null; } }
      await loadDistricts(force);
      await loadPois(force);
      await loadDistrictMembership(force);
      loadManual();
      classifyPois();
      assignDistricts();
      S.ready = true;
    } catch (e) {
      S.error = e.message; booted = null;
    }
    setLoading('');
  })();
  return booted;
}

export async function loadMahalle(dist) {
  if (!dist) return [];
  if (S.mahByDist.has(dist.id)) return S.mahByDist.get(dist.id);
  const q = `[out:json][timeout:120];
area(${3600000000 + dist.osmId})->.d;
rel(area.d)["boundary"="administrative"]["admin_level"~"^(7|8|9|10)$"];
out tags geom;
node(area.d)["place"~"^(suburb|neighbourhood|quarter|village)$"];
out tags;`;
  try {
    const d = await overpass(q, 'mah:' + dist.osmId, dist.name + ' mahalleleri indiriliyor');
    const rels = d.elements.filter((e) => e.type === 'relation').map(relToArea).filter(Boolean).filter((a) => inBBox(a.label, dist.bbox));
    const byLvl = {};
    for (const a of rels) (byLvl[a.adminLevel] = byLvl[a.adminLevel] || []).push(a);
    const lvl = Object.keys(byLvl).sort((a, b) => byLvl[b].length - byLvl[a].length || b - a)[0];
    let mahs = lvl ? byLvl[lvl] : [];
    if (mahs.length < 3) {
      mahs = d.elements.filter((e) => e.type === 'node' && e.tags?.name).map((e) => ({ id: 'n' + e.id, osmId: e.id, name: e.tags.name, pseudo: true, rings: null, outers: null, label: { lat: e.lat, lng: e.lon } }));
    }
    mahs.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    for (const m of mahs) { m.distId = dist.id; S.mahById.set(m.id, m); }
    S.mahByDist.set(dist.id, mahs);
    const pois = [...S.pois.values()].filter((p) => p.distId === dist.id);
    let mem = new Map();
    if (mahs.length && !mahs[0].pseudo) {
      const mq = `[out:json][timeout:180];
area(${3600000000 + dist.osmId})->.d;
rel(area.d)["boundary"="administrative"]["admin_level"="${lvl}"]->.ms;
foreach.ms->.m(
  .m out tags;
  .m map_to_area->.a;
  (
  ${POI_FILTER}
  );
  out ids;
);`;
      try { mem = parseMembership(await overpass(mq, 'mahmem2:' + dist.osmId + ':' + lvl, dist.name + ' işletmeleri mahallelere yerleştiriliyor')); } catch { /* sınır testine düş */ }
    }
    for (const p of pois) {
      p.mahId = null;
      const mm = mem.get(p.id);
      if (mm && S.mahById.has(mm)) { p.mahId = mm; continue; }
      if (mahs.length && !mahs[0].pseudo) { for (const m of mahs) if (inArea(p, m)) { p.mahId = m.id; break; } }
      else if (mahs.length) { let best = null, bd = Infinity; for (const m of mahs) { const dd = dist(p, m.label); if (dd < bd) { bd = dd; best = m; } } p.mahId = best?.id || null; }
    }
    for (const m of mahs) if (m.pseudo) {
      const ps = pois.filter((p) => p.mahId === m.id);
      if (ps.length) m.bbox = { s: Math.min(...ps.map((p) => p.lat)), n: Math.max(...ps.map((p) => p.lat)), w: Math.min(...ps.map((p) => p.lng)), e: Math.max(...ps.map((p) => p.lng)) };
    }
    return mahs;
  } finally { setLoading(''); }
}

const normStreet = (s) => trLower(s)
  .replace(/\bcad(desi)?\.?\b|\bcd\.?(?=\s|$)/g, 'caddesi').replace(/\bsok(ağı|ak)?\.?\b|\bsk\.?(?=\s|$)/g, 'sokak')
  .replace(/\bblv\.?\b|\bbulv\.?\b|\bbulvar(ı)?\b/g, 'bulvarı').replace(/[^a-zçğıöşü0-9]/g, '');

export async function loadStreets(mah) {
  if (!mah) return null;
  if (S.streetsByMah.has(mah.id)) return S.streetsByMah.get(mah.id);
  const b = mah.bbox; if (!b) return null;
  const pad = 0.0015;
  const q = `[out:json][timeout:90];
way["highway"~"^(primary|secondary|tertiary|residential|unclassified|living_street|pedestrian|trunk|primary_link|secondary_link|tertiary_link|service|footway)$"]["name"](${b.s - pad},${b.w - pad},${b.n + pad},${b.e + pad});
out tags geom;`;
  try {
    const d = await overpass(q, 'st:' + mah.id, mah.name + ' sokakları indiriliyor');
    const ways = d.elements.filter((e) => e.geometry).map((e) => ({ id: e.id, name: e.tags.name, key: normStreet(e.tags.name), pts: e.geometry.map((g) => ({ lat: g.lat, lng: g.lon })) }));
    const byKey = new Map();
    for (const w of ways) { if (!byKey.has(w.key)) byKey.set(w.key, { key: w.key, name: w.name, ways: [] }); byKey.get(w.key).ways.push(w); }
    const pois = [...S.pois.values()].filter((p) => p.mahId === mah.id);
    for (const p of pois) {
      const ak = p.addrStreet ? normStreet(p.addrStreet) : '';
      if (ak && byKey.has(ak)) { p.streetKey = ak; continue; }
      let best = null, bd = 90;
      for (const w of ways) for (let i = 1; i < w.pts.length; i++) { const dd = segDist(p, w.pts[i - 1], w.pts[i]); if (dd < bd) { bd = dd; best = w; } }
      if (best) p.streetKey = best.key;
      else if (ak) { p.streetKey = ak; if (!byKey.has(ak)) byKey.set(ak, { key: ak, name: p.addrStreet, ways: [] }); }
      else p.streetKey = '_';
    }
    const used = new Set(pois.map((p) => p.streetKey));
    for (const [k, v] of byKey) {
      v.ways = v.ways.filter((w) => !mah.rings || used.has(k) || w.pts.some((p) => inArea(p, mah)) ||
        w.pts.some((p, i) => i && inArea({ lat: (p.lat + w.pts[i - 1].lat) / 2, lng: (p.lng + w.pts[i - 1].lng) / 2 }, mah)));
      if (!v.ways.length && !used.has(k)) byKey.delete(k);
    }
    const res = { byKey };
    S.streetsByMah.set(mah.id, res);
    return res;
  } finally { setLoading(''); }
}

export function streetName(p) {
  if (p.streetKey && p.streetKey !== '_') return S.streetsByMah.get(p.mahId)?.byKey.get(p.streetKey)?.name || p.addrStreet;
  return p.addrStreet || '';
}
export const mahName = (p) => S.mahById.get(p.mahId)?.name || '';
export const distName = (p) => S.distById.get(p.distId)?.name || '';

// ------------------------------------------------------------------ istatistik
export function statsOf(pois) {
  const s = { total: 0, visited: 0, sale: 0, planned: 0, revisit: 0, rejected: 0 };
  for (const p of pois) {
    if (!visible(p)) continue;
    s.total++;
    const st = statusOf(p.id);
    if (STATUS[st]?.visited) s.visited++;
    if (st === 'satis') s.sale++;
    if (st === 'planli') s.planned++;
    if (st === 'tekrar') s.revisit++;
    if (st === 'red') s.rejected++;
  }
  s.cov = pct(s.visited, s.total);
  return s;
}
export const poisWhere = (f) => [...S.pois.values()].filter(f);

// ------------------------------------------------------------------ ROTA PLANLAYICI
function compactSet(pts, N, start) {
  if (pts.length <= N) return pts.slice();
  const n = pts.length, step = n > 2500 ? Math.ceil(n / 2500) : 1, d = new Float64Array(n);
  let best = 0, bestScore = Infinity;
  for (let i = 0; i < n; i += step) {
    for (let j = 0; j < n; j++) d[j] = dist(pts[i], pts[j]);
    const sorted = d.slice().sort(); let sum = 0; for (let k = 0; k < N; k++) sum += sorted[k];
    const score = sum / N + 0.008 * dist(pts[i], start);
    if (score < bestScore) { bestScore = score; best = i; }
  }
  for (let j = 0; j < n; j++) d[j] = dist(pts[best], pts[j]);
  return [...pts.keys()].sort((a, b) => d[a] - d[b]).slice(0, N).map((k) => pts[k]);
}
const centroid = (ps) => { let la = 0, lo = 0; for (const p of ps) { la += p.lat; lo += p.lng; } return { lat: la / ps.length, lng: lo / ps.length }; };
function capCluster(pts, caps, restarts = 40) {
  const K = caps.length; let best = null, bestCost = Infinity; let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let r = 0; r < restarts; r++) {
    let centers = [pts[Math.floor(rnd() * pts.length)]];
    while (centers.length < K) {
      const w = pts.map((p) => Math.min(...centers.map((c) => dist(p, c))) ** 2);
      let t = rnd() * w.reduce((a, b) => a + b, 0), i = 0;
      for (; i < w.length - 1 && t > w[i]; i++) t -= w[i];
      centers.push(pts[i]);
    }
    let assign = null;
    for (let it = 0; it < 25; it++) {
      const pairs = []; pts.forEach((p, i) => centers.forEach((c, k) => pairs.push([dist(p, c), i, k])));
      pairs.sort((a, b) => a[0] - b[0]);
      const a = new Array(pts.length).fill(-1), load = new Array(K).fill(0);
      for (const [, i, k] of pairs) if (a[i] < 0 && load[k] < caps[k]) { a[i] = k; load[k]++; }
      const nc = centers.map((c, k) => { const ps = pts.filter((_, i) => a[i] === k); return ps.length ? centroid(ps) : c; });
      const same = assign && a.every((v, i) => v === assign[i]); assign = a; centers = nc; if (same) break;
    }
    let improved = true, guard = 0;
    while (improved && guard++ < 50) {
      improved = false;
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const ki = assign[i], kj = assign[j]; if (ki === kj) continue;
        if (dist(pts[i], centers[kj]) + dist(pts[j], centers[ki]) + 1 < dist(pts[i], centers[ki]) + dist(pts[j], centers[kj])) { assign[i] = kj; assign[j] = ki; improved = true; }
      }
      centers = centers.map((c, k) => centroid(pts.filter((_, i) => assign[i] === k)));
    }
    const cost = pts.reduce((s, p, i) => s + dist(p, centers[assign[i]]), 0);
    if (cost < bestCost) { bestCost = cost; best = assign.slice(); }
  }
  return caps.map((_, k) => pts.filter((_, i) => best[i] === k));
}
const pathLen = (ps, closed) => { let s = 0; for (let i = 1; i < ps.length; i++) s += dist(ps[i - 1], ps[i]); if (closed && ps.length > 1) s += dist(ps[ps.length - 1], ps[0]); return s; };
function twoOpt(ps, closed) {
  let route = ps.slice(), improved = true, guard = 0;
  while (improved && guard++ < 200) {
    improved = false;
    for (let i = 0; i < route.length - 1; i++) for (let j = i + 1; j < route.length; j++) {
      const cand = route.slice(0, i).concat(route.slice(i, j + 1).reverse(), route.slice(j + 1));
      if (pathLen(cand, closed) + 0.5 < pathLen(route, closed)) { route = cand; improved = true; }
    }
  }
  return route;
}
function bestOpenPath(ps) {
  let best = null, bl = Infinity;
  for (let s = 0; s < ps.length; s++) {
    const left = ps.slice(); const route = [left.splice(s, 1)[0]];
    while (left.length) { const last = route[route.length - 1]; let bi = 0; for (let i = 1; i < left.length; i++) if (dist(last, left[i]) < dist(last, left[bi])) bi = i; route.push(left.splice(bi, 1)[0]); }
    const r = twoOpt(route, false); const l = pathLen(r, false);
    if (l < bl) { bl = l; best = r; }
  }
  return best;
}
const perms = (arr) => (arr.length <= 1 ? [arr.slice()] : arr.flatMap((x, i) => perms(arr.slice(0, i).concat(arr.slice(i + 1))).map((p) => [x, ...p])));

export function candidates(o) {
  return poisWhere((p) => {
    if (!visible(p)) return false;
    const st = statusOf(p.id);
    if (!(st === 'yeni' || (o.revisit && st === 'tekrar'))) return false;
    if (excluded(p)) return false;
    if (o.noUnnamed && !p.name) return false;
    if (o.distId && p.distId !== o.distId) return false;
    if (o.mahId && p.mahId !== o.mahId) return false;
    if (!o.distId && !o.mahId && dist(p, o.start) * DRIVE_FACTOR > o.maxKm * 1000) return false;
    return true;
  });
}

export function buildPlan(o) {
  const staff = o.staff.filter((s) => s.quota > 0);
  if (!staff.length) throw new Error('En az bir personelin kotası 0\'dan büyük olmalı.');
  const N = staff.reduce((s, x) => s + x.quota, 0);
  const pts = candidates(o);
  if (pts.length < staff.length) throw new Error('Seçilen kapsamda gidilmemiş işletme bulunamadı. Kapsamı genişletin.');
  const chosen = compactSet(pts, N, o.start);
  let caps = staff.map((s) => s.quota);
  if (chosen.length < N) {
    const f = chosen.length / N; caps = caps.map((c) => Math.max(1, Math.floor(c * f)));
    let rem = chosen.length - caps.reduce((a, b) => a + b, 0); for (let i = 0; rem > 0; i = (i + 1) % caps.length, rem--) caps[i]++;
  }
  const clusters = capCluster(chosen, caps);
  let di = staff.findIndex((s) => s.driver); if (di < 0) di = staff.length - 1;
  const paths = clusters.map((c, k) => (k === di ? twoOpt(bestOpenPath(c), true) : bestOpenPath(c)));
  const others = staff.map((_, k) => k).filter((k) => k !== di);
  const center = centroid(chosen), loop = paths[di];
  const parkCands = loop.slice().sort((a, b) => dist(a, center) - dist(b, center)).slice(0, 6);
  const t0 = parseTime(o.startTime);
  const driveMin = (m) => (m * DRIVE_FACTOR / 1000) / DRIVE_KMH * 60 + (m > 30 ? 2 : 0);
  const walkMin = (ps, closed) => (pathLen(ps, closed) * WALK_FACTOR / 1000) / WALK_KMH * 60;
  const pickPerms = perms(others);
  let best = null;
  for (const park of parkCands) {
    const pi = loop.indexOf(park); const loopFromPark = loop.slice(pi).concat(loop.slice(0, pi));
    for (const order of pickPerms) for (let mask = 0; mask < (1 << others.length); mask++) {
      let pos = o.start, t = t0, driveM = 0; const legs = {};
      order.forEach((k, idx) => {
        const path = (mask >> idx) & 1 ? paths[k].slice().reverse() : paths[k];
        const dm = dist(pos, path[0]); driveM += dm; t += driveMin(dm);
        legs[k] = { path, dropT: t }; t += 1; pos = path[0];
      });
      const dmP = dist(pos, park); driveM += dmP; t += driveMin(dmP);
      const parkT = t, finish = {};
      for (const k of others) finish[k] = legs[k].dropT + caps[k] * o.visitMin + walkMin(legs[k].path, false);
      const driverEnd = parkT + caps[di] * o.visitMin + walkMin(loopFromPark, true);
      let bp = null;
      for (const po of pickPerms) {
        let p2 = park, tt = driverEnd, dm2 = 0; const pickT = {};
        for (const k of po) { const pk = legs[k].path[legs[k].path.length - 1]; const d = dist(p2, pk); dm2 += d; tt += driveMin(d); if (tt < finish[k]) tt = finish[k]; pickT[k] = tt; p2 = pk; }
        const dh = dist(p2, o.start); dm2 += dh; const home = tt + driveMin(dh);
        const idle = po.reduce((s, k) => s + Math.max(0, pickT[k] - finish[k]), 0);
        const score = home + idle * 0.5;
        if (!bp || score < bp.score) bp = { score, po, dm2, home, pickT };
      }
      const score = bp.score + (driveM / 1000) * 0.5;
      if (!best || score < best.score) best = { score, park, loopFromPark, order, legs, parkT, finish, driverEnd, driveM, bp };
    }
  }
  const persons = staff.map((s, k) => {
    const isDriver = k === di; const path = isDriver ? best.loopFromPark : best.legs[k].path;
    return {
      name: s.name, color: PERSON_COLORS[k % PERSON_COLORS.length], isDriver, ids: path.map((p) => p.id),
      walkKm: (pathLen(path, isDriver) * WALK_FACTOR) / 1000,
      startT: isDriver ? best.parkT : best.legs[k].dropT, endT: isDriver ? best.driverEnd : best.finish[k],
      pickT: isDriver ? null : best.bp.pickT[k]
    };
  });
  const xs = chosen.map((p) => p.lng), ys = chosen.map((p) => p.lat);
  const kx = 111320 * Math.cos(center.lat * Math.PI / 180);
  return {
    date: o.date, start: { ...o.start }, persons, driverIdx: di, parkId: best.park.id,
    dropOrder: best.order, pickOrder: best.bp.po, homeT: best.bp.home, t0,
    driveKm: ((best.driveM + best.bp.dm2) * DRIVE_FACTOR) / 1000,
    areaKm2: ((Math.max(...xs) - Math.min(...xs)) * kx / 1000) * ((Math.max(...ys) - Math.min(...ys)) * KY / 1000),
    total: chosen.length, candidates: pts.length, visitMin: o.visitMin
  };
}

// Plan içindeki işletmelerin bulunduğu ilçe/mahalle/sokak bilgisini yükle (özetler için)
export async function enrichPlan(plan) {
  const ps = plan.persons.flatMap((pr) => pr.ids).map((id) => S.pois.get(id)).filter(Boolean);
  for (const id of new Set(ps.map((p) => p.distId).filter(Boolean))) { try { await loadMahalle(S.distById.get(id)); } catch { /* opsiyonel */ } }
  for (const id of new Set(ps.map((p) => p.mahId).filter(Boolean))) { try { await loadStreets(S.mahById.get(id)); } catch { /* opsiyonel */ } }
  bump();
}

export const planPoi = (id) => S.pois.get(id);
export function mahSummary(ids) {
  const c = {};
  for (const id of ids) { const p = S.pois.get(id); if (!p) continue; const n = mahName(p) || distName(p) || '?'; c[n] = (c[n] || 0) + 1; }
  return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([n, k]) => `${n} (${k})`).join(', ');
}
export function placeName(p) { return p ? [p.name || '(isimsiz)', streetName(p), mahName(p)].filter(Boolean).join(' · ') : ''; }
export function gmapsDir(points, mode) {
  const f = (p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
  const w = points.slice(1, -1);
  return `https://www.google.com/maps/dir/?api=1&origin=${f(points[0])}&destination=${f(points[points.length - 1])}${w.length ? '&waypoints=' + w.map(f).join('%7C') : ''}&travelmode=${mode}`;
}
// Google Maps telefonda bir bağlantıda en fazla 3 ara durak kabul eder (başlangıç + 3 + varış = 5 nokta).
// Rota bu yüzden 5'er noktalık, birbirine bağlanan parçalara bölünür.
export function walkLinks(pts, closed) {
  const all = closed ? pts.concat([pts[0]]) : pts; const out = [];
  for (let i = 0; i < all.length - 1; i += 4) {
    const part = all.slice(i, i + 5);
    const n = pts.length;
    const from = i + 1, to = Math.min(i + part.length, closed ? n + 1 : n);
    out.push({ url: gmapsDir(part, 'walking'), label: closed && to > n ? `${from}. durak → araç` : `${from}–${to}. durak` });
  }
  return out;
}
export const navLink = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat.toFixed(6)},${p.lng.toFixed(6)}&travelmode=walking`;

// Spoke Route Planner için içe aktarma dosyası (CSV)
export function spokeCsv(pts, title) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Name', 'Address', 'Latitude', 'Longitude', 'Notes']];
  pts.forEach((p, i) => rows.push([
    `${i + 1}. ${p.name || 'İşletme'}`,
    [streetName(p), mahName(p) && mahName(p) + ' Mah.', distName(p), 'Samsun'].filter(Boolean).join(', '),
    p.lat.toFixed(6), p.lng.toFixed(6), CATS[p.cat] || ''
  ]));
  const csv = '\ufeff' + rows.map((r) => r.map(q).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = (title || 'rota') + '.csv'; a.click();
}
export const coordList = (pts) => pts.map((p, i) => `${i + 1}. ${p.name || 'İşletme'} — ${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`).join('\n');

export function personPlanText(plan, pr) {
  const pts = pr.ids.map(planPoi).filter(Boolean); const park = planPoi(plan.parkId);
  const L = [`📅 ${fmtDate(plan.date)} — ${pr.name} (${pts.length} ziyaret)`];
  L.push(pr.isDriver ? `🅿️ Aracı park et: ${placeName(park)}` : `⬇️ Bırakılış ~${fmtTime(pr.startT)}: ${placeName(pts[0])}`);
  pts.forEach((p, i) => L.push(`${i + 1}. ${placeName(p)}\n   📍 ${navLink(p)}`));
  L.push(pr.isDriver ? `🔁 Tur bitince (~${fmtTime(pr.endT)}) araca dön ve ekibi topla.` : `⬆️ Toplanma ~${fmtTime(pr.pickT)}: ${placeName(pts[pts.length - 1])}`);
  return L.join('\n');
}

export function savePlan(plan, by) {
  for (const pr of plan.persons) pr.ids.forEach((id, i) => {
    const old = bizData(id);
    putRec('biz:' + id, 'biz', { ...old, status: 'planli', plannedFor: plan.date, assignee: pr.name, order: i + 1,
      history: (old.history || []).concat([{ status: 'planli', at: new Date().toLocaleString('tr-TR'), by: by || '', note: plan.date + ' · ' + pr.name }]).slice(-30) });
  });
  const mahs = new Set(plan.persons.flatMap((pr) => pr.ids).map((id) => S.pois.get(id)?.mahId).filter(Boolean));
  for (const id of mahs) { const m = S.mahById.get(id); if (!areaData('mah:' + id).plannedDate) setArea('mah:' + id, { name: m.name, distName: S.distById.get(m.distId)?.name, plannedDate: plan.date }); }
  const id = 'plan:' + plan.date + ':' + Date.now().toString(36);
  putRec(id, 'plan', plan);
  return id;
}
export function deletePlan(id) {
  const r = rec(id); if (!r) return;
  for (const pr of r.data.persons) for (const pid of pr.ids) {
    const d = bizData(pid);
    if (d.status === 'planli' && d.plannedFor === r.data.date) putRec('biz:' + pid, 'biz', { ...d, status: 'yeni', plannedFor: '', assignee: '' });
  }
  putRec(id, 'plan', r.data, true);
}
