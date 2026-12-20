/* Saha Planlama · Samsun
 * İlçe > Mahalle > Sokak kırılımında kafe/restoran yoğunluğu, ziyaret takibi
 * ve tek araçla çok personelli günlük rota planlayıcı.
 * Veri: OpenStreetMap (Overpass API) + CRM'deki konumlu lead'ler + elle eklenenler.
 */
(() => {
'use strict';

// ---------------------------------------------------------------- sabitler
const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
];
const CACHE_DAYS = 14;
const DEFAULT_START = { lat: 41.3356, lng: 36.2655, label: 'Atakum (varsayılan)' };
const SAMSUN_VIEW = [[40.75, 34.95], [41.75, 37.15]];

const CATS = {
  cafe:       { label: 'Kafe',              on: true },
  restaurant: { label: 'Restoran',          on: true },
  fast_food:  { label: 'Fast food / Dönerci', on: true },
  pastane:    { label: 'Pastane',           on: true },
  bar:        { label: 'Bar / Pub',         on: true },
  ice_cream:  { label: 'Dondurmacı',        on: true },
  coffee:     { label: 'Kahve dükkanı',     on: true },
  firin:      { label: 'Fırın',             on: false },
  crm:        { label: 'CRM kaydı (diğer)', on: true },
  manual:     { label: 'Elle eklenen',      on: true }
};

const STATUS = {
  yeni:    { label: 'Ziyaret edilmedi', c: '#64748B', visited: false },
  planli:  { label: 'Planlandı',        c: '#3B82F6', visited: false },
  ziyaret: { label: 'Sunum yapıldı',    c: '#EAB308', visited: true },
  tekrar:  { label: 'Tekrar gelinecek', c: '#A855F7', visited: true },
  satis:   { label: 'Satış ✓',          c: '#22C55E', visited: true },
  red:     { label: 'İlgilenmedi',      c: '#EF4444', visited: true },
  kapali:  { label: 'Kapalı / Yok',     c: '#334155', visited: true }
};

const PERSON_COLORS = ['#3B82F6', '#A855F7', '#FF6A1A', '#14B8A6', '#EC4899', '#84CC16'];
const DEFAULT_STAFF = [
  { id: 'p1', name: 'Saha Personeli 1', quota: 15, driver: false },
  { id: 'p2', name: 'Saha Personeli 2', quota: 15, driver: false },
  { id: 'p3', name: 'Saha Direktörü (Müdür Yrd.)', quota: 10, driver: true }
];

const WALK_FACTOR = 1.3;   // kuş uçuşu -> yürüme
const DRIVE_FACTOR = 1.45; // kuş uçuşu -> araç
const WALK_KMH = 4.5;
const DRIVE_KMH = 24;

// ---------------------------------------------------------------- yardımcılar
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const trLower = (s) => String(s || '').toLocaleLowerCase('tr-TR');
const fmtInt = (n) => Number(n || 0).toLocaleString('tr-TR');
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const todayStr = (off = 0) => { const d = new Date(); d.setDate(d.getDate() + off); return d.toISOString().slice(0, 10); };
const fmtDate = (s) => { if (!s) return ''; const d = new Date(s + 'T12:00:00'); return d.toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' }); };
const fmtTime = (min) => { const m = Math.round(min); const h = Math.floor(m / 60) % 24; return String(h).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const parseTime = (s) => { const [h, m] = String(s || '09:30').split(':').map(Number); return (h || 0) * 60 + (m || 0); };

function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), ms);
}
function loading(on, txt) { $('#loading').classList.toggle('on', !!on); if (txt) $('#loadingTxt').textContent = txt; }

// Hızlı yerel düzlem mesafesi (metre) – şehir ölçeğinde yeterince hassas
const KY = 110540;
function dist(a, b) {
  const kx = 111320 * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  const dx = (a.lng - b.lng) * kx, dy = (a.lat - b.lat) * KY;
  return Math.sqrt(dx * dx + dy * dy);
}
function segDist(p, a, b) { // p,a,b: {lat,lng}
  const kx = 111320 * Math.cos(p.lat * Math.PI / 180);
  const ax = (a.lng - p.lng) * kx, ay = (a.lat - p.lat) * KY;
  const bx = (b.lng - p.lng) * kx, by = (b.lat - p.lat) * KY;
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 ? -(ax * dx + ay * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx, y = ay + t * dy; return Math.sqrt(x * x + y * y);
}

// ---------------------------------------------------------------- geometri
function samePt(a, b) { return Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7; }
function assembleRings(ways) {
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
function relToArea(el) {
  const outerWays = [], innerWays = [];
  for (const m of el.members || []) {
    if (m.type !== 'way' || !m.geometry) continue;
    const pts = m.geometry.filter(Boolean).map((g) => [g.lat, g.lon]);
    (m.role === 'inner' ? innerWays : outerWays).push(pts);
  }
  const outers = assembleRings(outerWays), inners = assembleRings(innerWays);
  if (!outers.length) return null;
  const rings = outers.concat(inners);
  const bbox = ringsBBox(outers);
  const t = el.tags || {};
  return {
    id: 'r' + el.id, osmId: el.id, name: t['name:tr'] || t.name || ('#' + el.id),
    adminLevel: Number(t.admin_level) || 0, rings, outers, bbox, label: labelPoint(outers, rings)
  };
}
function ringsBBox(rings) {
  let s = 90, w = 180, n = -90, e = -180;
  for (const r of rings) for (const [la, lo] of r) { if (la < s) s = la; if (la > n) n = la; if (lo < w) w = lo; if (lo > e) e = lo; }
  return { s, w, n, e };
}
function inBBox(p, b, pad = 0) { return p.lat >= b.s - pad && p.lat <= b.n + pad && p.lng >= b.w - pad && p.lng <= b.e + pad; }
function pointInRings(lat, lng, rings) {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const yi = r[i][0], xi = r[i][1], yj = r[j][0], xj = r[j][1];
      if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}
function inArea(p, a) { return a.rings ? inBBox(p, a.bbox) && pointInRings(p.lat, p.lng, a.rings) : false; }
function ringArea(r) { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][1] + r[i][1]) * (r[j][0] - r[i][0]); return Math.abs(s / 2); }
function labelPoint(outers, rings) {
  const big = outers.slice().sort((a, b) => ringArea(b) - ringArea(a))[0];
  let cy = 0, cx = 0; for (const [la, lo] of big) { cy += la; cx += lo; } cy /= big.length; cx /= big.length;
  if (pointInRings(cy, cx, rings)) return { lat: cy, lng: cx };
  // yatay tarama çizgisinde en geniş iç aralığın ortası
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

// ---------------------------------------------------------------- IndexedDB önbellek
const idb = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('saha-cache', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('kv', mode); const st = t.objectStore('kv'); const q = fn(st); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  return {
    get: (k) => tx('readonly', (s) => s.get(k)).catch(() => null),
    set: (k, v) => tx('readwrite', (s) => s.put(v, k)).catch(() => null),
    clear: () => tx('readwrite', (s) => s.clear()).catch(() => null)
  };
})();

async function overpass(query, cacheKey, label) {
  if (cacheKey) {
    const c = await idb.get(cacheKey);
    if (c && Date.now() - c.t < CACHE_DAYS * 864e5) return c.d;
  }
  let lastErr;
  for (const ep of OVERPASS) {
    try {
      loading(true, (label || 'OpenStreetMap verisi çekiliyor') + '…');
      const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(query), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      if (cacheKey) await idb.set(cacheKey, { t: Date.now(), d });
      return d;
    } catch (e) { lastErr = e; }
  }
  throw new Error('Overpass sunucularına ulaşılamadı (' + (lastErr?.message || '?') + '). Birkaç dakika sonra tekrar deneyin.');
}

// ---------------------------------------------------------------- kayıt deposu + senkron
const Store = (() => {
  const LS = 'saha_records_v1', LSP = 'saha_pending_v1', LSS = 'saha_since_v1';
  const recs = new Map(Object.entries(JSON.parse(localStorage.getItem(LS) || '{}')));
  const pending = new Set(JSON.parse(localStorage.getItem(LSP) || '[]'));
  let since = Number(localStorage.getItem(LSS) || 0);
  let online = false, timer = null, listeners = [];
  const persist = () => {
    localStorage.setItem(LS, JSON.stringify(Object.fromEntries(recs)));
    localStorage.setItem(LSP, JSON.stringify([...pending]));
    localStorage.setItem(LSS, String(since));
  };
  const setBadge = (cls, txt) => { const b = $('#sync'); b.className = 'sync ' + cls; b.textContent = txt; };
  async function sync() {
    if (!online) return;
    try {
      if (pending.size) {
        const records = [...pending].map((id) => recs.get(id)).filter(Boolean);
        const r = await fetch('../api/saha/records', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ records }) });
        if (!r.ok) throw new Error('yazma');
        pending.clear();
      }
      const r = await fetch('../api/saha/records?since=' + since);
      if (!r.ok) throw new Error('okuma');
      const d = await r.json();
      let changed = false;
      for (const rec of d.records) {
        const cur = recs.get(rec.id);
        if (!cur || rec.updated_at > cur.updated_at) { recs.set(rec.id, rec); changed = true; }
        if (rec.updated_at > since) since = rec.updated_at;
      }
      persist();
      setBadge('on', 'ekip senkron ✓');
      if (changed) listeners.forEach((f) => f());
    } catch (e) {
      setBadge('err', 'senkron hatası');
    }
  }
  return {
    async init() {
      try {
        const r = await fetch('../api/saha/records?since=0&probe=1', { method: 'GET' });
        online = r.ok && (r.headers.get('content-type') || '').includes('json');
      } catch { online = false; }
      if (online) { await sync(); setInterval(sync, 20000); window.addEventListener('focus', sync); }
      else setBadge('', 'yalnız bu cihaz');
      return online;
    },
    get online() { return online; },
    get: (id) => { const r = recs.get(id); return r && !r.deleted ? r : null; },
    all: (kind) => [...recs.values()].filter((r) => !r.deleted && (!kind || r.kind === kind)),
    put(id, kind, data, opts = {}) {
      const rec = { id, kind, data, deleted: !!opts.deleted, updated_at: Date.now() };
      recs.set(id, rec); pending.add(id); persist();
      clearTimeout(timer); timer = setTimeout(sync, 1200);
      return rec;
    },
    del(id) { const r = recs.get(id); if (r) this.put(id, r.kind, r.data, { deleted: true }); },
    onChange(f) { listeners.push(f); },
    dump: () => Object.fromEntries(recs),
    load(obj) { for (const [id, rec] of Object.entries(obj || {})) { const cur = recs.get(id); if (!cur || rec.updated_at > cur.updated_at) { recs.set(id, rec); pending.add(id); } } persist(); sync(); }
  };
})();

// ---------------------------------------------------------------- durum
const S = {
  districts: [], distById: new Map(),
  pois: new Map(),
  mahByDist: new Map(),   // distId -> [mah]
  mahById: new Map(),
  streetsByMah: new Map(),// mahId -> {ways, byKey}
  level: 'il', dist: null, mah: null, street: null,
  metric: 'count',
  cats: new Set(Object.entries(JSON.parse(localStorage.getItem('saha_cats') || 'null') || Object.fromEntries(Object.entries(CATS).map(([k, v]) => [k, v.on]))).filter(([, v]) => v).map(([k]) => k)),
  me: localStorage.getItem('saha_me') || '',
  start: JSON.parse(localStorage.getItem('saha_start') || 'null') || DEFAULT_START,
  plan: null, picking: null
};

const staffList = () => Store.get('staff:list')?.data.list || DEFAULT_STAFF;
const saveStaff = (list) => Store.put('staff:list', 'staff', { list });
const bizRec = (pid) => Store.get('biz:' + pid);
const statusOf = (pid) => bizRec(pid)?.data.status || 'yeni';
const areaRec = (key) => Store.get('area:' + key);
const visible = (p) => S.cats.has(p.cat);

// ---------------------------------------------------------------- harita
const map = L.map('map', { zoomControl: true, preferCanvas: true }).fitBounds(SAMSUN_VIEW);
const canvas = L.canvas({ padding: 0.3 });
const baseLight = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', { maxZoom: 20, subdomains: 'abcd', attribution: '&copy; OpenStreetMap katkıcıları &copy; CARTO' }).addTo(map);
const baseDark = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { maxZoom: 20, subdomains: 'abcd', attribution: '&copy; OpenStreetMap katkıcıları &copy; CARTO' });
const baseOsm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap katkıcıları' });
L.control.layers({ 'Açık': baseLight, 'Koyu': baseDark, 'OSM': baseOsm }, null, { position: 'topleft' }).addTo(map);

const L_area = L.layerGroup().addTo(map);
const L_mask = L.layerGroup().addTo(map);
const L_street = L.layerGroup().addTo(map);
const L_poi = L.layerGroup().addTo(map);
const L_plan = L.layerGroup().addTo(map);
const L_start = L.layerGroup().addTo(map);

function drawStart() {
  L_start.clearLayers();
  L.marker([S.start.lat, S.start.lng], { icon: L.divIcon({ className: 'pico', html: '🏁', iconSize: [24, 24] }), zIndexOffset: 1000 })
    .bindTooltip('Başlangıç: ' + esc(S.start.label)).addTo(L_start);
  $('#startLbl').textContent = S.start.label;
}

function drawMask(area) {
  L_mask.clearLayers();
  if (!area || !area.outers) return;
  const world = [[-85, -179.9], [-85, 179.9], [85, 179.9], [85, -179.9]];
  L.polygon([world, ...area.outers], { renderer: canvas, stroke: false, fillColor: '#060912', fillOpacity: 0.72, interactive: false }).addTo(L_mask);
  L.polygon(area.outers, { renderer: canvas, color: '#FF6A1A', weight: 3, fill: false, interactive: false }).addTo(L_mask);
}

const seqCount = ['#1e3a5f', '#2f6b8f', '#e0a43a', '#f07a2a', '#e5381e'];
const seqCov = ['#3a2430', '#7a3b2c', '#b57b23', '#7fb33a', '#22C55E'];
function colorFor(v, max) {
  if (S.metric === 'coverage') return v <= 0 ? '#3a3f52' : seqCov[Math.min(4, Math.floor((v / 100) * 4.999))];
  if (!v) return '#3a3f52';
  const t = Math.sqrt(v / Math.max(1, max));
  return seqCount[Math.min(4, Math.floor(t * 4.999))];
}

// ---------------------------------------------------------------- istatistik
function statsOf(pois) {
  const s = { total: 0, visited: 0, sale: 0, planned: 0, revisit: 0 };
  for (const p of pois) {
    if (!visible(p)) continue;
    s.total++;
    const st = statusOf(p.id);
    if (STATUS[st]?.visited) s.visited++;
    if (st === 'satis') s.sale++;
    if (st === 'planli') s.planned++;
    if (st === 'tekrar') s.revisit++;
  }
  s.cov = pct(s.visited, s.total);
  return s;
}
const poisOfDist = (d) => [...S.pois.values()].filter((p) => p.distId === d.id);
const poisOfMah = (m) => [...S.pois.values()].filter((p) => p.mahId === m.id);
const poisOfStreet = (m, key) => poisOfMah(m).filter((p) => p.streetKey === key);

function statusBar(s) {
  const seg = (n, c) => (n ? `<i style="width:${(n / s.total) * 100}%;background:${c}"></i>` : '');
  if (!s.total) return '<div class="bar"></div>';
  return `<div class="bar">${seg(s.sale, STATUS.satis.c)}${seg(s.visited - s.sale, STATUS.ziyaret.c)}${seg(s.planned, STATUS.planli.c)}</div>`;
}
function kpis(s) {
  $('#kpis').innerHTML = [
    [fmtInt(s.total), 'işletme'], [s.cov + '%', 'ziyaret'], [fmtInt(s.sale), 'satış'], [fmtInt(s.planned), 'planlı']
  ].map(([v, k]) => `<div class="kpi"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('');
}

// ---------------------------------------------------------------- veri yükleme
async function loadDistricts(force) {
  const q = `[out:json][timeout:120];
area["boundary"="administrative"]["admin_level"="4"]["name"="Samsun"]->.il;
rel(area.il)["boundary"="administrative"]["admin_level"="6"];
out tags geom;`;
  const d = await overpass(q, force ? null : 'districts', 'Samsun ilçe sınırları yükleniyor');
  if (force) await idb.set('districts', { t: Date.now(), d });
  S.districts = d.elements.map(relToArea).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  S.distById = new Map(S.districts.map((x) => [x.id, x]));
}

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

async function loadPois(force) {
  const q = `[out:json][timeout:180];
area["boundary"="administrative"]["admin_level"="4"]["name"="Samsun"]->.il;
(
  nwr(area.il)["amenity"~"^(cafe|restaurant|fast_food|food_court|bar|pub|biergarten|ice_cream)$"];
  nwr(area.il)["shop"~"^(pastry|confectionery|coffee|bakery)$"];
);
out center tags;`;
  const d = await overpass(q, force ? null : 'pois', 'Samsun kafe & restoranları yükleniyor');
  if (force) await idb.set('pois', { t: Date.now(), d });
  S.pois.clear();
  for (const el of d.elements) {
    const t = el.tags || {};
    const cat = catOf(t); if (!cat) continue;
    const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon;
    if (lat == null) continue;
    const id = 'osm:' + el.type[0] + el.id;
    S.pois.set(id, {
      id, src: 'osm', cat, lat, lng, name: t.name || t['name:tr'] || '', tags: t,
      chain: !!(t.brand || t['brand:wikidata']),
      phone: t.phone || t['contact:phone'] || '', insta: t['contact:instagram'] || '', web: t.website || t['contact:website'] || '',
      addrStreet: t['addr:street'] || ''
    });
  }
}

const normName = (s) => trLower(s).replace(/[^a-zçğıöşü0-9 ]/g, ' ').replace(/\b(cafe|kafe|restaurant|restoran|lokanta|ve|&)\b/g, ' ').replace(/\s+/g, ' ').trim();
function similar(a, b) {
  a = normName(a); b = normName(b); if (!a || !b) return false;
  if (a.includes(b) || b.includes(a)) return true;
  const A = new Set(a.split(' ')), B = b.split(' ');
  const inter = B.filter((x) => A.has(x) && x.length > 2).length;
  return inter / Math.max(1, Math.min(A.size, B.length)) >= 0.5;
}

async function loadCrm() {
  if (!Store.online) return;
  try {
    const r = await fetch('../api/saha/crm-leads');
    if (!r.ok) return;
    const { leads } = await r.json();
    const osm = [...S.pois.values()].filter((p) => p.src === 'osm');
    for (const l of leads) {
      const lat = Number(l.lat), lng = Number(l.lng); if (!lat || !lng) continue;
      const pt = { lat, lng };
      const dup = osm.find((p) => Math.abs(p.lat - lat) < 0.0008 && Math.abs(p.lng - lng) < 0.001 && dist(p, pt) < 70 && similar(p.name, l.name));
      if (dup) { dup.crm = l; dup.phone = dup.phone || l.phone; dup.insta = dup.insta || l.instagram; continue; }
      const c = trLower(l.category);
      const cat = /kafe|cafe|kahve|coffee/.test(c) ? 'cafe' : /restoran|restaurant|lokanta|kebap|döner|pide|yemek/.test(c) ? 'restaurant'
        : /pastane|pasta|tatlı/.test(c) ? 'pastane' : /fast|burger|pizza/.test(c) ? 'fast_food' : 'crm';
      const id = 'crm:' + l.id;
      S.pois.set(id, { id, src: 'crm', cat, lat, lng, name: l.name, tags: {}, chain: false, phone: l.phone || '', insta: l.instagram || '', web: l.website || '', addrStreet: '', crm: l });
    }
  } catch { /* CRM opsiyonel */ }
}

function loadManual() {
  for (const r of Store.all('biz')) {
    const m = r.data.manual; if (!m) continue;
    const id = r.id.slice(4);
    S.pois.set(id, { id, src: 'manual', cat: 'manual', lat: m.lat, lng: m.lng, name: m.name, tags: {}, chain: false, phone: m.phone || '', insta: '', web: '', addrStreet: m.street || '' });
  }
}

function assignDistricts() {
  for (const p of S.pois.values()) {
    if (p.distId && S.distById.has(p.distId)) continue;
    p.distId = null;
    for (const d of S.districts) if (inArea(p, d)) { p.distId = d.id; break; }
  }
}

async function loadMahalle(dist) {
  if (S.mahByDist.has(dist.id)) return S.mahByDist.get(dist.id);
  const q = `[out:json][timeout:120];
area(${3600000000 + dist.osmId})->.d;
rel(area.d)["boundary"="administrative"]["admin_level"~"^(7|8|9|10)$"];
out tags geom;
node(area.d)["place"~"^(suburb|neighbourhood|quarter|village)$"];
out tags;`;
  const d = await overpass(q, 'mah:' + dist.osmId, dist.name + ' mahalleleri yükleniyor');
  const rels = d.elements.filter((e) => e.type === 'relation').map(relToArea).filter(Boolean).filter((a) => inArea(a.label, dist));
  // Mahalleyi en iyi temsil eden idari seviyeyi seç (en çok poligon veren)
  const byLvl = {};
  for (const a of rels) (byLvl[a.adminLevel] = byLvl[a.adminLevel] || []).push(a);
  const lvl = Object.keys(byLvl).sort((a, b) => byLvl[b].length - byLvl[a].length || b - a)[0];
  let mahs = lvl ? byLvl[lvl] : [];
  if (mahs.length < 3) {
    // Poligon yoksa yer düğümlerinden "yaklaşık mahalle" üret (en yakın merkeze göre)
    mahs = d.elements.filter((e) => e.type === 'node' && e.tags?.name).map((e) => ({
      id: 'n' + e.id, osmId: e.id, name: e.tags.name, pseudo: true, rings: null, outers: null, label: { lat: e.lat, lng: e.lon }
    }));
  }
  mahs.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  for (const m of mahs) { m.distId = dist.id; S.mahById.set(m.id, m); }
  S.mahByDist.set(dist.id, mahs);
  // işletmeleri mahallelere ata
  const pois = poisOfDist(dist);
  for (const p of pois) {
    p.mahId = null;
    if (mahs.length && !mahs[0].pseudo) { for (const m of mahs) if (inArea(p, m)) { p.mahId = m.id; break; } }
    else if (mahs.length) { let best = null, bd = Infinity; for (const m of mahs) { const dd = dist(p, m.label); if (dd < bd) { bd = dd; best = m; } } p.mahId = best?.id || null; }
  }
  for (const m of mahs) if (m.pseudo) {
    const ps = pois.filter((p) => p.mahId === m.id);
    if (ps.length) m.bbox = { s: Math.min(...ps.map((p) => p.lat)), n: Math.max(...ps.map((p) => p.lat)), w: Math.min(...ps.map((p) => p.lng)), e: Math.max(...ps.map((p) => p.lng)) };
  }
  loading(false);
  return mahs;
}

const normStreet = (s) => trLower(s)
  .replace(/\bcad(desi)?\.?\b|\bcd\.?(?=\s|$)/g, 'caddesi').replace(/\bsok(ağı|ak)?\.?\b|\bsk\.?(?=\s|$)/g, 'sokak')
  .replace(/\bblv\.?\b|\bbulv\.?\b|\bbulvar(ı)?\b/g, 'bulvarı').replace(/[^a-zçğıöşü0-9]/g, '');

async function loadStreets(mah) {
  if (S.streetsByMah.has(mah.id)) return S.streetsByMah.get(mah.id);
  const b = mah.bbox; if (!b) return { ways: [], byKey: new Map() };
  const pad = 0.0015;
  const q = `[out:json][timeout:90];
way["highway"~"^(primary|secondary|tertiary|residential|unclassified|living_street|pedestrian|trunk|primary_link|secondary_link|tertiary_link|service|footway)$"]["name"](${b.s - pad},${b.w - pad},${b.n + pad},${b.e + pad});
out tags geom;`;
  const d = await overpass(q, 'st:' + mah.id, mah.name + ' sokakları yükleniyor');
  loading(false);
  const ways = d.elements.filter((e) => e.geometry).map((e) => ({
    id: e.id, name: e.tags.name, key: normStreet(e.tags.name), hw: e.tags.highway,
    pts: e.geometry.map((g) => ({ lat: g.lat, lng: g.lon }))
  }));
  const byKey = new Map();
  for (const w of ways) { if (!byKey.has(w.key)) byKey.set(w.key, { key: w.key, name: w.name, ways: [] }); byKey.get(w.key).ways.push(w); }
  for (const p of poisOfMah(mah)) {
    const ak = p.addrStreet ? normStreet(p.addrStreet) : '';
    if (ak && byKey.has(ak)) { p.streetKey = ak; continue; }
    let best = null, bd = 90;
    for (const w of ways) for (let i = 1; i < w.pts.length; i++) {
      const dd = segDist(p, w.pts[i - 1], w.pts[i]); if (dd < bd) { bd = dd; best = w; }
    }
    if (best) p.streetKey = best.key;
    else if (ak) { p.streetKey = ak; if (!byKey.has(ak)) byKey.set(ak, { key: ak, name: p.addrStreet, ways: [] }); }
    else p.streetKey = '_';
  }
  // yalnızca mahalleye değen ya da işletme atanmış sokakları tut
  const used = new Set(poisOfMah(mah).map((p) => p.streetKey));
  for (const [k, v] of byKey) {
    v.ways = v.ways.filter((w) => !mah.rings || used.has(k) || w.pts.some((p) => inArea(p, mah)) ||
      w.pts.some((p, i) => i && inArea({ lat: (p.lat + w.pts[i - 1].lat) / 2, lng: (p.lng + w.pts[i - 1].lng) / 2 }, mah)));
    if (!v.ways.length && !used.has(k)) byKey.delete(k);
  }
  const res = { ways: [...byKey.values()].flatMap((v) => v.ways), byKey };
  S.streetsByMah.set(mah.id, res);
  return res;
}

// ---------------------------------------------------------------- işletme işaretleri ve popup
function poiMarker(p, r = 5) {
  const st = statusOf(p.id);
  const mk = L.circleMarker([p.lat, p.lng], {
    renderer: canvas, radius: r, weight: 1.5, color: '#fff', fillColor: STATUS[st].c, fillOpacity: 0.95
  });
  mk.bindPopup(() => popupHtml(p), { maxWidth: 300 });
  mk.on('popupopen', () => { S.openPoi = p.id; });
  return mk;
}
function popupHtml(p) {
  const rec = bizRec(p.id); const st = rec?.data.status || 'yeni';
  const nav = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=walking`;
  const mah = S.mahById.get(p.mahId)?.name;
  const street = p.streetKey && p.streetKey !== '_' ? (S.streetsByMah.get(p.mahId)?.byKey.get(p.streetKey)?.name || p.addrStreet) : p.addrStreet;
  const hist = (rec?.data.history || []).slice(-6).reverse().map((h) => `${esc(h.date)} · ${esc(STATUS[h.status]?.label || h.status)}${h.by ? ' · ' + esc(h.by) : ''}${h.note ? ' — ' + esc(h.note) : ''}`).join('<br>');
  return `<div class="pop" data-pid="${esc(p.id)}">
    <h3>${esc(p.name || '(isimsiz)')}</h3>
    <div class="m">${esc(CATS[p.cat]?.label || p.cat)}${p.chain ? ' · zincir' : ''}${street ? ' · ' + esc(street) : ''}${mah ? ' · ' + esc(mah) : ''}${p.crm ? ' · <b style="color:#FF8C42">CRM</b>' : ''}</div>
    ${rec?.data.plannedFor ? `<div class="m">📅 Planlı: ${esc(fmtDate(rec.data.plannedFor))}${rec.data.assignee ? ' · ' + esc(rec.data.assignee) : ''}</div>` : ''}
    <div class="st">${Object.entries(STATUS).map(([k, v]) => `<button data-act="status" data-st="${k}" style="--c:${v.c}" class="${k === st ? 'on' : ''}"><span class="sdot" style="background:${v.c}"></span>${v.label}</button>`).join('')}</div>
    <textarea placeholder="Not (ör. yetkili: Ahmet Bey, perşembe tekrar uğra)" data-note>${esc(rec?.data.note || '')}</textarea>
    <div class="acts">
      <button class="btn sm" data-act="note">Notu kaydet</button>
      <a class="btn sm ghost" target="_blank" rel="noopener" href="${nav}">Yol tarifi</a>
      ${p.phone ? `<a class="btn sm ghost" href="tel:${esc(p.phone.replace(/\s/g, ''))}">Ara</a>` : ''}
      ${p.src === 'manual' ? '<button class="btn sm ghost" data-act="delmanual">Sil</button>' : ''}
    </div>
    ${hist ? `<div class="hist">${hist}</div>` : ''}
  </div>`;
}
function setStatus(pid, st, note) {
  const old = bizRec(pid)?.data || {};
  const h = (old.history || []).concat([{ status: st, date: new Date().toLocaleString('tr-TR'), by: S.me, note: note || '' }]).slice(-30);
  const data = { ...old, status: st, history: h, updatedBy: S.me, updatedAt: Date.now() };
  if (note != null) data.note = note;
  if (STATUS[st].visited) data.visitedAt = todayStr();
  Store.put('biz:' + pid, 'biz', data);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const pop = b.closest('.pop'); if (!pop) return;
  const pid = pop.dataset.pid; const note = $('[data-note]', pop)?.value;
  if (b.dataset.act === 'status') { setStatus(pid, b.dataset.st, note); toast((S.pois.get(pid)?.name || 'İşletme') + ': ' + STATUS[b.dataset.st].label); map.closePopup(); render(); }
  if (b.dataset.act === 'note') { const r = bizRec(pid); Store.put('biz:' + pid, 'biz', { ...(r?.data || { status: 'yeni' }), note }); toast('Not kaydedildi'); }
  if (b.dataset.act === 'delmanual' && confirm('Bu işletme silinsin mi?')) { Store.del('biz:' + pid); S.pois.delete(pid); map.closePopup(); render(); }
});

// ---------------------------------------------------------------- görünüm (render)
function setCrumbs() {
  const parts = [`<a data-go="il">Samsun</a>`];
  if (S.dist) parts.push(`<span class="sep">›</span>` + (S.level === 'ilce' ? `<b>${esc(S.dist.name)}</b>` : `<a data-go="ilce">${esc(S.dist.name)}</a>`));
  if (S.mah) parts.push(`<span class="sep">›</span>` + (S.street ? `<a data-go="mahalle">${esc(S.mah.name)}</a>` : `<b>${esc(S.mah.name)}</b>`));
  if (S.street) parts.push(`<span class="sep">›</span><b>${esc(S.street.name)}</b>`);
  if (S.level === 'il') parts[0] = '<b>Samsun</b>';
  $('#crumbs').innerHTML = parts.join(' ');
}
$('#crumbs').addEventListener('click', (e) => {
  const g = e.target.closest('[data-go]')?.dataset.go; if (!g) return;
  if (g === 'il') goIl(); else if (g === 'ilce') goIlce(S.dist); else if (g === 'mahalle') { S.street = null; render(); fitArea(S.mah); }
});

function areaBox(key, name, s) {
  const r = areaRec(key)?.data || {};
  const done = r.done || (s.total > 0 && s.visited === s.total);
  return `<div class="areaCard" data-area="${esc(key)}">
    <div class="row"><b>${esc(name)}</b>${done ? '<span class="tag done">tamamlandı</span>' : ''}</div>
    <div class="row gap wrap" style="margin-top:8px">
      <label class="mini" style="margin:0">Çalışılacak gün <input type="date" data-areadate value="${esc(r.plannedDate || '')}"></label>
      <label class="chk" style="margin:0"><input type="checkbox" data-areadone ${r.done ? 'checked' : ''}> Bitti</label>
    </div>
    ${statusBar(s)}
  </div>`;
}
$('#areaBox').addEventListener('change', (e) => {
  const card = e.target.closest('[data-area]'); if (!card) return;
  const key = card.dataset.area; const old = areaRec(key)?.data || {};
  const name = S.street ? S.street.name : S.mah ? S.mah.name : S.dist?.name;
  const data = { ...old, name, distName: S.dist?.name, mahName: S.mah?.name };
  if (e.target.matches('[data-areadate]')) data.plannedDate = e.target.value;
  if (e.target.matches('[data-areadone]')) data.done = e.target.checked;
  Store.put('area:' + key, 'area', data); toast('Kaydedildi'); render();
});

function listItem({ key, name, s, sub, date, done, hl }) {
  return `<div class="item${hl ? ' hl' : ''}" data-key="${esc(key)}">
    <div class="top"><span class="nm">${esc(name)}</span><span class="ct">${fmtInt(s.total)}</span></div>
    <div class="meta">${sub ? `<span>${sub}</span>` : ''}<span>%${s.cov} ziyaret</span>${s.sale ? `<span style="color:${STATUS.satis.c}">${s.sale} satış</span>` : ''}${date ? `<span class="tag date">${esc(fmtDate(date))}</span>` : ''}${done ? '<span class="tag done">bitti</span>' : ''}</div>
    ${statusBar(s)}
  </div>`;
}

function render() {
  setCrumbs();
  L_area.clearLayers(); L_street.clearLayers(); L_poi.clearLayers();
  $('#areaBox').innerHTML = '';
  if (S.level === 'il') renderIl();
  else if (S.level === 'ilce') renderIlce();
  else renderMahalle();
  if (S.plan) drawPlan(S.plan);
  renderCalendar();
}

function renderIl() {
  drawMask(null);
  const rows = S.districts.map((d) => ({ d, s: statsOf(poisOfDist(d)) }));
  const max = Math.max(1, ...rows.map((r) => r.s.total));
  kpis(statsOf([...S.pois.values()].filter((p) => p.distId)));
  for (const { d, s } of rows) {
    const v = S.metric === 'coverage' ? s.cov : s.total;
    const pg = L.polygon(d.rings, { renderer: canvas, color: '#fff', weight: 1, opacity: 0.6, fillColor: colorFor(v, max), fillOpacity: 0.55 })
      .on('click', () => goIlce(d)).on('mouseover', () => pg.setStyle({ fillOpacity: 0.8 })).on('mouseout', () => pg.setStyle({ fillOpacity: 0.55 }));
    pg.addTo(L_area);
    L.tooltip({ permanent: true, direction: 'center', className: 'lbl-area', interactive: false })
      .setLatLng([d.label.lat, d.label.lng]).setContent(`${esc(d.name)}<br><b>${fmtInt(s.total)}</b>`).addTo(L_area);
  }
  rows.sort((a, b) => b.s.total - a.s.total);
  $('#listHead').innerHTML = `<span>${S.districts.length} ilçe</span><span>işletme</span>`;
  $('#list').innerHTML = rows.map(({ d, s }) => {
    const r = areaRec('ilce:' + d.id)?.data || {};
    return listItem({ key: d.id, name: d.name, s, date: r.plannedDate, done: r.done });
  }).join('');
  $('#list').onclick = (e) => { const k = e.target.closest('.item')?.dataset.key; if (k) goIlce(S.distById.get(k)); };
}

function renderIlce() {
  const d = S.dist; drawMask(d);
  const mahs = S.mahByDist.get(d.id) || [];
  const all = poisOfDist(d);
  const sAll = statsOf(all); kpis(sAll);
  $('#areaBox').innerHTML = areaBox('ilce:' + d.id, d.name + ' (ilçe)', sAll);
  const rows = mahs.map((m) => ({ m, s: statsOf(all.filter((p) => p.mahId === m.id)) }));
  const max = Math.max(1, ...rows.map((r) => r.s.total));
  for (const { m, s } of rows) {
    const v = S.metric === 'coverage' ? s.cov : s.total;
    if (m.rings) {
      const pg = L.polygon(m.rings, { renderer: canvas, color: '#fff', weight: 1, opacity: 0.7, fillColor: colorFor(v, max), fillOpacity: 0.45 })
        .on('click', () => goMahalle(m)).on('mouseover', () => pg.setStyle({ fillOpacity: 0.7 })).on('mouseout', () => pg.setStyle({ fillOpacity: 0.45 }));
      pg.addTo(L_area);
    }
    if (s.total || map.getZoom() >= 13) {
      L.tooltip({ permanent: true, direction: 'center', className: 'lbl-area', interactive: false })
        .setLatLng([m.label.lat, m.label.lng]).setContent(`${esc(m.name)}<br><b>${fmtInt(s.total)}</b>`).addTo(L_area);
    }
  }
  for (const p of all) if (visible(p)) poiMarker(p, 3.5).addTo(L_poi);
  rows.sort((a, b) => b.s.total - a.s.total || a.m.name.localeCompare(b.m.name, 'tr'));
  const unassigned = all.filter((p) => !p.mahId && visible(p)).length;
  $('#listHead').innerHTML = `<span>${mahs.length} mahalle${mahs[0]?.pseudo ? ' (yaklaşık)' : ''}${unassigned ? ' · ' + unassigned + ' atanamadı' : ''}</span><span>işletme</span>`;
  $('#list').innerHTML = rows.map(({ m, s }) => {
    const r = areaRec('mah:' + m.id)?.data || {};
    return listItem({ key: m.id, name: m.name, s, date: r.plannedDate, done: r.done || (s.total && s.visited === s.total) });
  }).join('') || '<p class="note">Bu ilçede mahalle sınırı bulunamadı.</p>';
  $('#list').onclick = (e) => { const k = e.target.closest('.item')?.dataset.key; if (k) goMahalle(S.mahById.get(k)); };
}

function renderMahalle() {
  const m = S.mah; drawMask(m.rings ? m : S.dist);
  const st = S.streetsByMah.get(m.id) || { ways: [], byKey: new Map() };
  const pois = poisOfMah(m);
  const sAll = statsOf(pois); kpis(S.street ? statsOf(pois.filter((p) => p.streetKey === S.street.key)) : sAll);
  const key = S.street ? 'st:' + m.id + ':' + S.street.key : 'mah:' + m.id;
  $('#areaBox').innerHTML = areaBox(key, S.street ? S.street.name : m.name, S.street ? statsOf(pois.filter((p) => p.streetKey === S.street.key)) : sAll);

  // sokak bazında sayım
  const rows = [];
  const groups = new Map();
  for (const p of pois) { if (!visible(p)) continue; const k = p.streetKey || '_'; (groups.get(k) || groups.set(k, []).get(k)).push(p); }
  for (const [k, ps] of groups) rows.push({ key: k, name: k === '_' ? 'Sokak bilinmiyor' : (st.byKey.get(k)?.name || ps[0].addrStreet || k), s: statsOf(ps) });
  const max = Math.max(1, ...rows.map((r) => r.s.total));
  for (const sk of st.byKey.values()) {
    const s = rows.find((r) => r.key === sk.key)?.s;
    const v = s ? (S.metric === 'coverage' ? s.cov : s.total) : 0;
    const sel = S.street?.key === sk.key;
    for (const w of sk.ways) {
      L.polyline(w.pts.map((p) => [p.lat, p.lng]), {
        renderer: canvas, color: sel ? '#FFFFFF' : (v ? colorFor(v, max) : '#64748b'), weight: sel ? 7 : v ? 3 + Math.min(5, v) : 1.5, opacity: v || sel ? 0.95 : 0.35
      }).on('click', () => { S.street = rows.find((r) => r.key === sk.key) ? { key: sk.key, name: sk.name } : null; render(); })
        .bindTooltip(`${esc(sk.name)}${s ? ' · ' + s.total + ' işletme' : ''}`, { sticky: true }).addTo(L_street);
    }
  }
  for (const p of pois) if (visible(p)) poiMarker(p, S.street && p.streetKey !== S.street.key ? 4 : 6.5).addTo(L_poi);

  if (S.street) {
    const ps = pois.filter((p) => p.streetKey === S.street.key && visible(p));
    $('#listHead').innerHTML = `<span>${esc(S.street.name)} · ${ps.length} işletme</span><span>durum</span>`;
    $('#list').innerHTML = ps.map((p) => bizItem(p)).join('');
  } else {
    rows.sort((a, b) => b.s.total - a.s.total);
    $('#listHead').innerHTML = `<span>${rows.length} cadde/sokak · ${sAll.total} işletme</span><span>işletme</span>`;
    $('#list').innerHTML = rows.map((r) => {
      const ar = areaRec('st:' + m.id + ':' + r.key)?.data || {};
      return listItem({ key: 'S|' + r.key, name: r.name, s: r.s, date: ar.plannedDate, done: ar.done || (r.s.total && r.s.visited === r.s.total) });
    }).join('') + '<div class="listHead"><span>Tüm işletmeler</span><span></span></div>' + pois.filter(visible).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'tr')).map(bizItem).join('');
  }
  $('#list').onclick = (e) => {
    const it = e.target.closest('.item'); if (!it) return;
    const k = it.dataset.key;
    if (k.startsWith('S|')) { const key = k.slice(2); const r = rows.find((x) => x.key === key); S.street = { key, name: r?.name || key }; render(); }
    else if (k.startsWith('P|')) { const p = S.pois.get(k.slice(2)); if (p) { map.setView([p.lat, p.lng], 18); L.popup({ maxWidth: 300 }).setLatLng([p.lat, p.lng]).setContent(popupHtml(p)).openOn(map); } }
  };
}
function bizItem(p) {
  const st = statusOf(p.id);
  return `<div class="item" data-key="P|${esc(p.id)}"><div class="top"><span class="nm"><span class="sdot" style="background:${STATUS[st].c}"></span>${esc(p.name || '(isimsiz)')}</span><span class="tag">${esc(STATUS[st].label)}</span></div><div class="meta"><span>${esc(CATS[p.cat]?.label || '')}</span>${p.chain ? '<span>zincir</span>' : ''}${p.crm ? '<span>CRM</span>' : ''}</div></div>`;
}

function fitArea(a) {
  if (a?.bbox) map.fitBounds([[a.bbox.s, a.bbox.w], [a.bbox.n, a.bbox.e]], { padding: [20, 20] });
  else if (a?.label) map.setView([a.label.lat, a.label.lng], 16);
}
function goIl() { localStorage.removeItem('saha_lastDist'); S.level = 'il'; S.dist = S.mah = S.street = null; render(); map.fitBounds(SAMSUN_VIEW); }
async function goIlce(d) {
  if (!d) return;
  localStorage.setItem('saha_lastDist', d.id);
  S.level = 'ilce'; S.dist = d; S.mah = S.street = null;
  fitArea(d);
  try { await loadMahalle(d); } catch (e) { loading(false); toast(e.message, 5000); }
  render();
}
async function goMahalle(m) {
  if (!m) return;
  S.level = 'mahalle'; S.mah = m; S.street = null;
  fitArea(m);
  try { await loadStreets(m); } catch (e) { loading(false); toast(e.message, 5000); }
  render();
}

$('#metricSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  $$('#metricSeg button').forEach((x) => x.classList.toggle('on', x === b)); S.metric = b.dataset.metric; render();
});

// elle işletme ekleme
$('#addBizBtn').addEventListener('click', () => { S.picking = 'biz'; document.body.classList.add('picking'); toast('Haritada işletmenin yerine dokunun'); });
$('#pickStart').addEventListener('click', () => { S.picking = 'start'; document.body.classList.add('picking'); toast('Haritada başlangıç noktasına dokunun'); });
$('#geoStart').addEventListener('click', () => {
  navigator.geolocation?.getCurrentPosition((pos) => { setStart(pos.coords.latitude, pos.coords.longitude, 'Konumum'); }, () => toast('Konum alınamadı'));
});
function setStart(lat, lng, label) { S.start = { lat, lng, label: label || `${lat.toFixed(4)}, ${lng.toFixed(4)}` }; localStorage.setItem('saha_start', JSON.stringify(S.start)); drawStart(); }
map.on('click', async (e) => {
  if (!S.picking) return;
  const mode = S.picking; S.picking = null; document.body.classList.remove('picking');
  const { lat, lng } = e.latlng;
  if (mode === 'start') { setStart(lat, lng, prompt('Başlangıç noktası adı', 'Ofis / Atakum') || null); return; }
  const name = prompt('İşletme adı'); if (!name) return;
  const id = 'manual:' + Date.now().toString(36);
  Store.put('biz:' + id, 'biz', { status: 'yeni', manual: { name, lat, lng }, history: [], updatedBy: S.me });
  S.pois.set(id, { id, src: 'manual', cat: 'manual', lat, lng, name, tags: {}, chain: false, phone: '', insta: '', web: '', addrStreet: '' });
  assignDistricts();
  const p = S.pois.get(id);
  if (p.distId && S.mahByDist.has(p.distId)) { for (const m of S.mahByDist.get(p.distId)) if (m.rings && inArea(p, m)) p.mahId = m.id; }
  if (p.mahId) {
    S.streetsByMah.delete(p.mahId);
    if (S.mah && S.mah.id === p.mahId) { try { await loadStreets(S.mah); } catch { /* sokak verisi opsiyonel */ } }
  }
  toast('İşletme eklendi'); render();
});

// ---------------------------------------------------------------- ROTA PLANLAYICI
function candidates(opts) {
  const out = [];
  const b = map.getBounds();
  for (const p of S.pois.values()) {
    if (!visible(p)) continue;
    const st = statusOf(p.id);
    if (!(st === 'yeni' || (opts.revisit && st === 'tekrar'))) continue;
    if (opts.noChains && p.chain) continue;
    if (opts.noUnnamed && !p.name) continue;
    if (opts.scope === 'district' && (!S.dist || p.distId !== S.dist.id)) continue;
    if (opts.scope === 'mahalle' && (!S.mah || p.mahId !== S.mah.id)) continue;
    if (opts.scope === 'view' && !b.contains([p.lat, p.lng])) continue;
    if (opts.scope === 'all' && dist(p, S.start) * DRIVE_FACTOR > opts.maxKm * 1000) continue;
    out.push(p);
  }
  return out;
}

// 1) N işletmeyi en küçük alanda toplayan çekirdeği bul
function compactSet(pts, N, start) {
  if (pts.length <= N) return pts.slice();
  const n = pts.length;
  const step = n > 2500 ? Math.ceil(n / 2500) : 1;
  const d = new Float64Array(n);
  let best = null, bestScore = Infinity;
  for (let i = 0; i < n; i += step) {
    for (let j = 0; j < n; j++) d[j] = dist(pts[i], pts[j]);
    const sorted = d.slice().sort();
    let sum = 0; for (let k = 0; k < N; k++) sum += sorted[k];
    // ortalama yürüme yarıçapı + başlangıca uzaklık için küçük ceza (1 km araç ≈ 8 m yarıçap)
    const score = sum / N + 0.008 * dist(pts[i], start);
    if (score < bestScore) { bestScore = score; best = i; }
  }
  for (let j = 0; j < n; j++) d[j] = dist(pts[best], pts[j]);
  return [...pts.keys()].sort((a, b) => d[a] - d[b]).slice(0, N).map((k) => pts[k]);
}

// 2) Kapasiteli kümeleme (her personelin kotası kadar işletme)
function centroid(ps) { let la = 0, lo = 0; for (const p of ps) { la += p.lat; lo += p.lng; } return { lat: la / ps.length, lng: lo / ps.length }; }
function capCluster(pts, caps, restarts = 40) {
  const K = caps.length; let best = null, bestCost = Infinity;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let r = 0; r < restarts; r++) {
    // k-means++ başlangıç
    let centers = [pts[Math.floor(rnd() * pts.length)]];
    while (centers.length < K) {
      const w = pts.map((p) => Math.min(...centers.map((c) => dist(p, c))) ** 2);
      let t = rnd() * w.reduce((a, b) => a + b, 0), i = 0;
      for (; i < w.length - 1 && t > w[i]; i++) t -= w[i];
      centers.push(pts[i]);
    }
    let assign = null;
    for (let it = 0; it < 25; it++) {
      const pairs = [];
      pts.forEach((p, i) => centers.forEach((c, k) => pairs.push([dist(p, c), i, k])));
      pairs.sort((a, b) => a[0] - b[0]);
      const a = new Array(pts.length).fill(-1), load = new Array(K).fill(0);
      for (const [, i, k] of pairs) if (a[i] < 0 && load[k] < caps[k]) { a[i] = k; load[k]++; }
      const nc = centers.map((c, k) => { const ps = pts.filter((_, i) => a[i] === k); return ps.length ? centroid(ps) : c; });
      const same = assign && a.every((v, i) => v === assign[i]);
      assign = a; centers = nc; if (same) break;
    }
    // ikili takas iyileştirmesi
    let improved = true, guard = 0;
    while (improved && guard++ < 50) {
      improved = false;
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const ki = assign[i], kj = assign[j]; if (ki === kj) continue;
        const before = dist(pts[i], centers[ki]) + dist(pts[j], centers[kj]);
        const after = dist(pts[i], centers[kj]) + dist(pts[j], centers[ki]);
        if (after + 1 < before) { assign[i] = kj; assign[j] = ki; improved = true; }
      }
      centers = centers.map((c, k) => centroid(pts.filter((_, i) => assign[i] === k)));
    }
    const cost = pts.reduce((s, p, i) => s + dist(p, centers[assign[i]]), 0);
    if (cost < bestCost) { bestCost = cost; best = { assign: assign.slice(), centers }; }
  }
  return caps.map((_, k) => pts.filter((_, i) => best.assign[i] === k));
}

// 3) Yürüme sırası: açık yol (bırakılan -> toplanan) veya kapalı tur (araca dönüş)
function pathLen(ps, closed) { let s = 0; for (let i = 1; i < ps.length; i++) s += dist(ps[i - 1], ps[i]); if (closed && ps.length > 1) s += dist(ps[ps.length - 1], ps[0]); return s; }
function twoOpt(ps, closed) {
  let route = ps.slice(), improved = true, guard = 0;
  while (improved && guard++ < 200) {
    improved = false;
    for (let i = closed ? 0 : 0; i < route.length - 1; i++) for (let j = i + 1; j < route.length; j++) {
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
function bestLoop(ps) { return twoOpt(bestOpenPath(ps), true); }
function permutations(arr) { if (arr.length <= 1) return [arr.slice()]; const out = []; arr.forEach((x, i) => { for (const p of permutations(arr.slice(0, i).concat(arr.slice(i + 1)))) out.push([x, ...p]); }); return out; }

function buildPlan(opts) {
  const staff = opts.staff.filter((s) => s.quota > 0);
  const N = staff.reduce((s, x) => s + x.quota, 0);
  let pts = candidates(opts);
  if (pts.length < staff.length) throw new Error('Kapsamda planlanabilir işletme yok. Kapsamı veya filtreleri genişletin.');
  const chosen = compactSet(pts, N, S.start);
  let caps = staff.map((s) => s.quota);
  if (chosen.length < N) { // yeterli işletme yoksa kotaları oransal küçült
    const f = chosen.length / N; caps = caps.map((c) => Math.max(1, Math.floor(c * f)));
    let rem = chosen.length - caps.reduce((a, b) => a + b, 0); for (let i = 0; rem > 0; i = (i + 1) % caps.length, rem--) caps[i]++;
  }
  const clusters = capCluster(chosen, caps);
  let driverIdx = staff.findIndex((s) => s.driver); if (driverIdx < 0) driverIdx = staff.length - 1;
  const paths = clusters.map((c, k) => (k === driverIdx ? bestLoop(c) : bestOpenPath(c)));
  const others = staff.map((_, k) => k).filter((k) => k !== driverIdx);
  const allCenter = centroid(chosen);
  const loop = paths[driverIdx];
  const parkCands = loop.slice().sort((a, b) => dist(a, allCenter) - dist(b, allCenter)).slice(0, 6);
  const t0 = parseTime(opts.startTime);
  const driveMin = (m) => (m * DRIVE_FACTOR / 1000) / DRIVE_KMH * 60 + (m > 30 ? 2 : 0);
  const walkMin = (ps, closed) => (pathLen(ps, closed) * WALK_FACTOR / 1000) / WALK_KMH * 60;

  let best = null;
  for (const park of parkCands) {
    const pi = loop.indexOf(park);
    const loopFromPark = loop.slice(pi).concat(loop.slice(0, pi));
    for (const order of permutations(others)) {
      for (let mask = 0; mask < (1 << others.length); mask++) {
        // bırakma turu
        let pos = S.start, t = t0, driveM = 0; const legs = {};
        order.forEach((k, idx) => {
          const flip = (mask >> idx) & 1; const path = flip ? paths[k].slice().reverse() : paths[k];
          const dm = dist(pos, path[0]); driveM += dm; t += driveMin(dm);
          legs[k] = { path, drop: path[0], pick: path[path.length - 1], dropT: t };
          t += 1; pos = path[0];
        });
        const dmP = dist(pos, park); driveM += dmP; t += driveMin(dmP);
        const parkT = t;
        const finish = {};
        for (const k of others) finish[k] = legs[k].dropT + caps[k] * opts.visitMin + walkMin(legs[k].path, false);
        const driverEnd = parkT + caps[driverIdx] * opts.visitMin + walkMin(loopFromPark, true);
        // toplama turu (tüm sıralar denenir)
        let bestPick = null;
        for (const po of permutations(others)) {
          let p2 = park, tt = driverEnd, dm2 = 0, wait = 0; const pickT = {};
          for (const k of po) { const d = dist(p2, legs[k].pick); dm2 += d; tt += driveMin(d); if (tt < finish[k]) { wait += finish[k] - tt; tt = finish[k]; } pickT[k] = tt; p2 = legs[k].pick; }
          const dHome = dist(p2, S.start); dm2 += dHome; const home = tt + driveMin(dHome);
          // personelin toplanmayı bekleme süresi de cezalandırılır
          const idle = po.reduce((s, k) => s + Math.max(0, pickT[k] - finish[k]), 0);
          const score = home + idle * 0.5;
          if (!bestPick || score < bestPick.score) bestPick = { score, po, dm2, home, pickT, wait };
        }
        const score = bestPick.score + (driveM / 1000) * 0.5;
        if (!best || score < best.score) best = { score, park, loopFromPark, order, legs, parkT, finish, driverEnd, driveM, pick: bestPick };
      }
    }
  }
  const persons = staff.map((s, k) => {
    const isDriver = k === driverIdx;
    const path = isDriver ? best.loopFromPark : best.legs[k].path;
    return {
      staff: s, color: PERSON_COLORS[k % PERSON_COLORS.length], isDriver, path,
      walkKm: (pathLen(path, isDriver) * WALK_FACTOR) / 1000,
      startT: isDriver ? best.parkT : best.legs[k].dropT,
      endT: isDriver ? best.driverEnd : best.finish[k],
      pickT: isDriver ? null : best.pick.pickT[k],
      drop: path[0], pick: isDriver ? path[0] : path[path.length - 1]
    };
  });
  const xs = chosen.map((p) => p.lng), ys = chosen.map((p) => p.lat);
  const kx = 111320 * Math.cos(allCenter.lat * Math.PI / 180);
  const areaKm2 = ((Math.max(...xs) - Math.min(...xs)) * kx / 1000) * ((Math.max(...ys) - Math.min(...ys)) * KY / 1000);
  return {
    date: opts.date, start: { ...S.start }, persons, driverIdx, park: best.park,
    dropOrder: best.order, pickOrder: best.pick.po, homeT: best.pick.home,
    driveKm: ((best.driveM + best.pick.dm2) * DRIVE_FACTOR) / 1000, areaKm2, total: chosen.length,
    candidates: pts.length, visitMin: opts.visitMin, t0
  };
}

function gmapsDir(points, mode) {
  const f = (p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
  const o = points[0], d = points[points.length - 1], w = points.slice(1, -1);
  return `https://www.google.com/maps/dir/?api=1&origin=${f(o)}&destination=${f(d)}${w.length ? '&waypoints=' + w.map(f).join('%7C') : ''}&travelmode=${mode}`;
}
function walkLinks(path, closed) {
  const pts = closed ? path.concat([path[0]]) : path;
  const links = []; const CH = 10; // Google Maps: başlangıç + 8 ara durak + varış
  for (let i = 0; i < pts.length - 1; i += CH - 1) links.push(gmapsDir(pts.slice(i, i + CH), 'walking'));
  return links;
}
function placeName(p) {
  const st = p.streetKey && p.streetKey !== '_' ? S.streetsByMah.get(p.mahId)?.byKey.get(p.streetKey)?.name : p.addrStreet;
  const mah = S.mahById.get(p.mahId)?.name;
  return [p.name || '(isimsiz)', st, mah].filter(Boolean).join(' · ');
}
function mahSummary(ps) {
  const c = {}; for (const p of ps) { const n = S.mahById.get(p.mahId)?.name || S.distById.get(p.distId)?.name || '?'; c[n] = (c[n] || 0) + 1; }
  return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([n, k]) => `${n} (${k})`).join(', ');
}

function drawPlan(plan) {
  L_plan.clearLayers();
  const ic = (html, cls = 'pico', size = 24) => L.divIcon({ className: cls, html, iconSize: [size, size] });
  // araç rotası
  const drive = [plan.start, ...plan.dropOrder.map((k) => plan.persons[k].drop), plan.park];
  L.polyline(drive.map((p) => [p.lat, p.lng]), { color: '#0f172a', weight: 5, opacity: 0.85 }).addTo(L_plan);
  L.polyline(drive.map((p) => [p.lat, p.lng]), { color: '#facc15', weight: 2.5, opacity: 1, dashArray: '8 6' }).bindTooltip('Araç: bırakma turu').addTo(L_plan);
  const pick = [plan.park, ...plan.pickOrder.map((k) => plan.persons[k].pick), plan.start];
  L.polyline(pick.map((p) => [p.lat, p.lng]), { color: '#22d3ee', weight: 2.5, opacity: 0.9, dashArray: '2 7' }).bindTooltip('Araç: toplama turu').addTo(L_plan);
  plan.persons.forEach((pr) => {
    const line = pr.path.map((p) => [p.lat, p.lng]); if (pr.isDriver) line.push(line[0]);
    L.polyline(line, { color: pr.color, weight: 4, opacity: 0.9 }).addTo(L_plan);
    pr.path.forEach((p, i) => {
      L.marker([p.lat, p.lng], { icon: L.divIcon({ className: 'pnumw', html: `<div class="pnum" style="--c:${pr.color}">${i + 1}</div>`, iconSize: [22, 22] }), zIndexOffset: 500 })
        .bindPopup(() => popupHtml(p), { maxWidth: 300 }).bindTooltip(`${esc(pr.staff.name)} · ${i + 1}. ${esc(p.name || '')}`).addTo(L_plan);
    });
    if (!pr.isDriver) {
      L.marker([pr.drop.lat, pr.drop.lng], { icon: ic('⬇️'), zIndexOffset: 800 }).bindTooltip('Bırakma: ' + esc(pr.staff.name)).addTo(L_plan);
      L.marker([pr.pick.lat, pr.pick.lng], { icon: ic('⬆️'), zIndexOffset: 800 }).bindTooltip('Toplama: ' + esc(pr.staff.name)).addTo(L_plan);
    }
  });
  L.marker([plan.park.lat, plan.park.lng], { icon: ic('🅿️', 'pico', 28), zIndexOffset: 900 }).bindTooltip('Araç park yeri').addTo(L_plan);
}

function planText(plan, pr) {
  const lines = [`📅 ${fmtDate(plan.date)} saha planı — ${pr.staff.name} (${pr.path.length} ziyaret)`];
  if (pr.isDriver) lines.push(`🅿️ Aracı park et: ${placeName(plan.park)}`);
  else lines.push(`⬇️ Bırakılış: ~${fmtTime(pr.startT)} · ${placeName(pr.drop)}`);
  pr.path.forEach((p, i) => lines.push(`${i + 1}. ${placeName(p)} — https://maps.google.com/?q=${p.lat.toFixed(6)},${p.lng.toFixed(6)}`));
  if (pr.isDriver) lines.push(`🔁 Tur bitince araca dön (~${fmtTime(pr.endT)}) ve ekibi topla.`);
  else lines.push(`⬆️ Toplanma: ~${fmtTime(pr.pickT)} · ${placeName(pr.pick)}`);
  lines.push('', 'Yürüme rotası: ' + walkLinks(pr.path, pr.isDriver).join(' '));
  return lines.join('\n');
}

function renderPlan(plan) {
  const P = plan.persons, drv = P[plan.driverIdx];
  const driveDrop = gmapsDir([plan.start, ...plan.dropOrder.map((k) => P[k].drop), plan.park], 'driving');
  const drivePick = gmapsDir([plan.park, ...plan.pickOrder.map((k) => P[k].pick), plan.start], 'driving');
  const all = P.flatMap((p) => p.path);
  $('#planOut').innerHTML = `
    <div class="summary">
      <h3>${esc(fmtDate(plan.date))} · ${plan.total} ziyaret</h3>
      <div class="g">
        <span>Bölge</span><b>${esc(mahSummary(all))}</b>
        <span>Alan</span><b>≈ ${plan.areaKm2.toFixed(2)} km²</b>
        <span>Araç toplam</span><b>≈ ${plan.driveKm.toFixed(1)} km</b>
        <span>Dönüş (tahmini)</span><b>${fmtTime(plan.homeT)}</b>
        <span>Aday işletme</span><b>${fmtInt(plan.candidates)}</b>
        <span>Ziyaret süresi</span><b>${plan.visitMin} dk / işletme</b>
      </div>
      <ol class="timeline">
        <li><b>${fmtTime(plan.t0)}</b> ${esc(plan.start.label)}'dan çıkış</li>
        ${plan.dropOrder.map((k) => `<li><b>${fmtTime(P[k].startT)}</b> ${esc(P[k].staff.name)} bırakılır — ${esc(placeName(P[k].drop))}</li>`).join('')}
        <li><b>${fmtTime(drv.startT)}</b> ${esc(drv.staff.name)} aracı park eder — ${esc(placeName(plan.park))}</li>
        <li><b>${fmtTime(drv.endT)}</b> ${esc(drv.staff.name)} turunu bitirip araca döner</li>
        ${plan.pickOrder.map((k) => `<li><b>${fmtTime(P[k].pickT)}</b> ${esc(P[k].staff.name)} toplanır — ${esc(placeName(P[k].pick))}</li>`).join('')}
        <li><b>${fmtTime(plan.homeT)}</b> ${esc(plan.start.label)}'a dönüş</li>
      </ol>
      <div class="links" style="margin-top:10px">
        <a class="btn sm" target="_blank" rel="noopener" href="${driveDrop}">🚗 Bırakma navigasyonu</a>
        <a class="btn sm" target="_blank" rel="noopener" href="${drivePick}">🚗 Toplama navigasyonu</a>
      </div>
    </div>
    ${P.map((pr, k) => `
      <div class="person" style="--c:${pr.color}">
        <h4><span>${esc(pr.staff.name)}${pr.isDriver ? ' 🚗' : ''}</span><span>${pr.path.length} ziyaret</span></h4>
        <div class="note" style="margin:0">${esc(mahSummary(pr.path))} · yürüme ≈ ${pr.walkKm.toFixed(1)} km · ${fmtTime(pr.startT)} → ${fmtTime(pr.endT)}</div>
        <ol>${pr.path.map((p) => `<li>${esc(p.name || '(isimsiz)')} <small>${esc([CATS[p.cat]?.label, (p.streetKey && p.streetKey !== '_' ? S.streetsByMah.get(p.mahId)?.byKey.get(p.streetKey)?.name : p.addrStreet)].filter(Boolean).join(' · '))}</small></li>`).join('')}</ol>
        <div class="links">
          ${walkLinks(pr.path, pr.isDriver).map((u, i, a) => `<a class="btn sm ghost" target="_blank" rel="noopener" href="${u}">🚶 Yürüme rotası${a.length > 1 ? ' ' + (i + 1) : ''}</a>`).join('')}
          <a class="btn sm ghost" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(planText(plan, pr))}">WhatsApp'la gönder</a>
          <button class="btn sm ghost" data-copy="${k}">Kopyala</button>
        </div>
      </div>`).join('')}
    <button class="btn primary full" id="savePlan">Planı kaydet · işletmeleri "Planlandı" yap</button>
    <div class="row gap" style="margin-top:8px"><button class="btn ghost sm" id="clearPlan">Planı haritadan kaldır</button><button class="btn ghost sm" onclick="window.print()">Yazdır</button></div>`;
  $('#planOut').querySelectorAll('[data-copy]').forEach((b) => b.onclick = () => { navigator.clipboard?.writeText(planText(plan, P[b.dataset.copy])); toast('Kopyalandı'); });
  $('#clearPlan').onclick = () => { S.plan = null; L_plan.clearLayers(); $('#planOut').innerHTML = ''; };
  $('#savePlan').onclick = () => savePlan(plan);
}

function savePlan(plan) {
  for (const pr of plan.persons) for (const p of pr.path) {
    const old = bizRec(p.id)?.data || {};
    Store.put('biz:' + p.id, 'biz', { ...old, status: 'planli', plannedFor: plan.date, assignee: pr.staff.name, history: (old.history || []).concat([{ status: 'planli', date: new Date().toLocaleString('tr-TR'), by: S.me, note: plan.date + ' · ' + pr.staff.name }]).slice(-30) });
  }
  // dokunulan mahallelere gün ata
  const mahs = new Set(plan.persons.flatMap((pr) => pr.path.map((p) => p.mahId)).filter(Boolean));
  for (const id of mahs) { const m = S.mahById.get(id); const old = areaRec('mah:' + id)?.data || {}; if (!old.plannedDate) Store.put('area:mah:' + id, 'area', { ...old, name: m.name, distName: S.distById.get(m.distId)?.name, plannedDate: plan.date }); }
  const slim = {
    date: plan.date, start: plan.start, homeT: plan.homeT, driveKm: plan.driveKm, total: plan.total, areaKm2: plan.areaKm2,
    park: { lat: plan.park.lat, lng: plan.park.lng, id: plan.park.id },
    persons: plan.persons.map((pr) => ({ name: pr.staff.name, color: pr.color, isDriver: pr.isDriver, ids: pr.path.map((p) => p.id), names: pr.path.map((p) => p.name), startT: pr.startT, endT: pr.endT, pickT: pr.pickT, walkKm: pr.walkKm, mah: mahSummary(pr.path) }))
  };
  Store.put('plan:' + plan.date + ':' + Date.now().toString(36), 'plan', slim);
  toast('Plan kaydedildi — ekip senkronlanıyor'); render();
}

// ---------------------------------------------------------------- takvim
function renderCalendar() {
  const days = new Map();
  const add = (d, html) => { if (!d) return; (days.get(d) || days.set(d, []).get(d)).push(html); };
  for (const r of Store.all('plan')) {
    const p = r.data;
    const done = p.persons.reduce((s, pr) => s + pr.ids.filter((id) => STATUS[statusOf(id)]?.visited).length, 0);
    const sales = p.persons.reduce((s, pr) => s + pr.ids.filter((id) => statusOf(id) === 'satis').length, 0);
    add(p.date, `<div class="item" data-plan="${esc(r.id)}"><div class="top"><span class="nm">Rota planı · ${p.total} ziyaret</span><span class="ct">${done}/${p.total}</span></div>
      <div class="meta"><span>${sales} satış</span><span>araç ≈ ${Number(p.driveKm).toFixed(1)} km</span></div>
      <div class="meta">${p.persons.map((pr) => `<span><span class="sdot" style="background:${pr.color}"></span>${esc(pr.name)}: ${esc(pr.mah)}</span>`).join('')}</div>
      <div class="bar"><i style="width:${pct(done, p.total)}%;background:${STATUS.satis.c}"></i></div></div>`);
  }
  for (const r of Store.all('area')) {
    const a = r.data; if (!a.plannedDate) continue;
    add(a.plannedDate, `<div class="item" data-areaid="${esc(r.id)}"><div class="top"><span class="nm">${esc(a.name || r.id)}</span>${a.done ? '<span class="tag done">bitti</span>' : '<span class="tag date">bölge</span>'}</div><div class="meta">${esc([a.mahName && a.mahName !== a.name ? a.mahName : '', a.distName].filter(Boolean).join(' · '))}</div></div>`);
  }
  const keys = [...days.keys()].sort();
  const today = todayStr();
  $('#calOut').innerHTML = keys.length ? keys.map((d) => `<div class="calDay"><h4>${esc(fmtDate(d))}${d === today ? ' · bugün' : d === todayStr(1) ? ' · yarın' : d < today ? ' · geçmiş' : ''}</h4><div class="list">${days.get(d).join('')}</div></div>`).join('')
    : '<p class="note">Henüz planlanmış gün yok. "Günlük Plan" sekmesinden rota oluşturup kaydedin ya da bir mahalle/sokak seçip "Çalışılacak gün" atayın.</p>';
  $('#calOut').onclick = (e) => {
    const it = e.target.closest('[data-plan]'); if (!it) return;
    const p = Store.get(it.dataset.plan)?.data; if (!p) return;
    const ids = p.persons.flatMap((pr) => pr.ids).map((id) => S.pois.get(id)).filter(Boolean);
    if (ids.length) map.fitBounds(ids.map((x) => [x.lat, x.lng]), { padding: [40, 40] });
  };
}

// ---------------------------------------------------------------- ayarlar / personel
function renderStaff() {
  const list = staffList();
  $('#staffEdit').innerHTML = list.map((s, i) => `<div class="staffRow" data-i="${i}">
      <input value="${esc(s.name)}" data-f="name">
      <input type="number" min="0" max="60" value="${s.quota}" data-f="quota" title="Günlük kota">
      <label><input type="radio" name="drv" ${s.driver ? 'checked' : ''} data-f="driver"> Sürücü</label>
      <button class="x" data-del="${i}" title="Sil">×</button></div>`).join('');
  $('#planStaff').innerHTML = list.map((s, i) => `<div class="planStaffRow"><span class="sw" style="background:${PERSON_COLORS[i % PERSON_COLORS.length]}"></span><span style="flex:1">${esc(s.name)}${s.driver ? ' 🚗' : ''}</span><input type="number" min="0" max="60" value="${s.quota}" data-pq="${i}"> ziyaret</div>`).join('')
    + `<div class="note" style="margin:6px 0 0">Toplam hedef: <b id="quotaSum">${list.reduce((a, b) => a + Number(b.quota || 0), 0)}</b> işletme. Sürücü aracı park edip kendi turunu park yerinden başlatıp bitirir, sonra ekibi toplar.</div>`;
  $('#meSel').innerHTML = '<option value="">— seçin —</option>' + list.map((s) => `<option ${s.name === S.me ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
}
$('#staffEdit').addEventListener('change', (e) => {
  const row = e.target.closest('.staffRow'); if (!row) return;
  const list = staffList().map((s) => ({ ...s })); const i = Number(row.dataset.i); const f = e.target.dataset.f;
  if (f === 'name') list[i].name = e.target.value.trim() || list[i].name;
  if (f === 'quota') list[i].quota = Math.max(0, Number(e.target.value) || 0);
  if (f === 'driver') list.forEach((s, j) => (s.driver = j === i));
  saveStaff(list); renderStaff();
});
$('#staffEdit').addEventListener('click', (e) => {
  const d = e.target.closest('[data-del]'); if (!d) return;
  const list = staffList().filter((_, j) => j !== Number(d.dataset.del)); if (!list.length) return;
  if (!list.some((s) => s.driver)) list[list.length - 1].driver = true; saveStaff(list); renderStaff();
});
$('#addStaff').addEventListener('click', () => { const list = staffList().concat([{ id: 'p' + Date.now().toString(36), name: 'Yeni personel', quota: 10, driver: false }]); saveStaff(list); renderStaff(); });
$('#planStaff').addEventListener('change', (e) => {
  const i = e.target.dataset.pq; if (i == null) return;
  const list = staffList().map((s) => ({ ...s })); list[i].quota = Math.max(0, Number(e.target.value) || 0); saveStaff(list); renderStaff();
});
$('#meSel').addEventListener('change', (e) => { S.me = e.target.value; localStorage.setItem('saha_me', S.me); });

function renderCats() {
  $('#catBox').innerHTML = Object.entries(CATS).map(([k, v]) => `<label class="chk"><input type="checkbox" data-cat="${k}" ${S.cats.has(k) ? 'checked' : ''}> ${v.label}</label>`).join('');
}
$('#catBox').addEventListener('change', (e) => {
  const k = e.target.dataset.cat; if (!k) return;
  e.target.checked ? S.cats.add(k) : S.cats.delete(k);
  localStorage.setItem('saha_cats', JSON.stringify(Object.fromEntries(Object.keys(CATS).map((c) => [c, S.cats.has(c)]))));
  render();
});

$('#refreshData').addEventListener('click', async () => {
  if (!confirm('OSM verisi yeniden indirilsin mi? (Ziyaret kayıtlarınız silinmez)')) return;
  await idb.clear(); S.mahByDist.clear(); S.mahById.clear(); S.streetsByMah.clear(); await boot(true);
});
$('#exportJson').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ v: 1, exportedAt: new Date().toISOString(), records: Store.dump() }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'saha-yedek-' + todayStr() + '.json'; a.click();
});
$('#importJson').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try { const d = JSON.parse(await f.text()); Store.load(d.records); loadManual(); assignDistricts(); render(); toast('Yedek yüklendi'); } catch { toast('Dosya okunamadı'); }
});
$('#exportCsv').addEventListener('click', () => {
  const rows = [['id', 'isim', 'tur', 'ilce', 'mahalle', 'sokak', 'durum', 'planli_gun', 'sorumlu', 'not', 'telefon', 'lat', 'lng']];
  for (const p of S.pois.values()) {
    const r = bizRec(p.id)?.data || {};
    rows.push([p.id, p.name, CATS[p.cat]?.label, S.distById.get(p.distId)?.name || '', S.mahById.get(p.mahId)?.name || '', p.addrStreet || (S.streetsByMah.get(p.mahId)?.byKey.get(p.streetKey)?.name || ''), STATUS[r.status || 'yeni'].label, r.plannedFor || '', r.assignee || '', r.note || '', p.phone, p.lat, p.lng]);
  }
  const csv = '\ufeff' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'saha-isletmeler-' + todayStr() + '.csv'; a.click();
});

// sekmeler + mobil panel
$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  $$('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
  $$('.tab').forEach((t) => t.classList.toggle('on', t.id === 'tab-' + b.dataset.tab));
});
$('#grip').addEventListener('click', () => {
  const p = $('#panel'); p.classList.contains('min') ? (p.classList.remove('min'), p.classList.add('max')) : p.classList.contains('max') ? p.classList.remove('max') : p.classList.add('min');
  setTimeout(() => map.invalidateSize(), 250);
});

$('#runPlan').addEventListener('click', async () => {
  const opts = {
    date: $('#planDate').value || todayStr(1), scope: $('#planScope').value, maxKm: Number($('#maxKm').value) || 25,
    visitMin: Number($('#visitMin').value) || 15, startTime: $('#startTime').value, revisit: $('#optRevisit').checked,
    noChains: $('#optChains').checked, noUnnamed: $('#optUnnamed').checked, staff: staffList()
  };
  loading(true, 'En kompakt 40 işletme ve rotalar hesaplanıyor…');
  await new Promise((r) => setTimeout(r, 30));
  try {
    let plan = buildPlan(opts);
    // İlgili ilçelerin mahallelerini yükleyip özetleri zenginleştir
    const dists = new Set(plan.persons.flatMap((pr) => pr.path.map((p) => p.distId)).filter(Boolean));
    for (const id of dists) { try { await loadMahalle(S.distById.get(id)); } catch { /* opsiyonel */ } }
    const mahs = new Set(plan.persons.flatMap((pr) => pr.path.map((p) => p.mahId)).filter(Boolean));
    for (const id of mahs) { try { await loadStreets(S.mahById.get(id)); } catch { /* opsiyonel */ } }
    S.plan = plan; loading(false);
    renderPlan(plan); render();
    map.fitBounds(plan.persons.flatMap((pr) => pr.path.map((p) => [p.lat, p.lng])), { padding: [40, 40] });
  } catch (e) { loading(false); toast(e.message, 5000); console.error(e); }
});

// ---------------------------------------------------------------- açılış
Store.onChange(() => { loadManual(); assignDistricts(); render(); });
async function boot(force) {
  try {
    await loadDistricts(force);
    await loadPois(force);
    await loadCrm();
    loadManual();
    assignDistricts();
    loading(false);
    render();
    if (!force) { const d = S.distById.get(localStorage.getItem('saha_lastDist')); if (d) goIlce(d); }
  } catch (e) {
    loading(false); console.error(e);
    $('#list').innerHTML = `<div class="card"><b>Veri yüklenemedi</b><p class="note">${esc(e.message)}</p><button class="btn primary sm" id="retry">Tekrar dene</button></div>`;
    $('#retry').onclick = () => boot(force);
  }
}

$('#planDate').value = todayStr(1);
drawStart(); renderStaff(); renderCats();
Store.init().finally(() => boot(false));

// test/otomasyon için
window.__saha = { S, Store, buildPlan, compactSet, capCluster, relToArea, assembleRings };
})();
