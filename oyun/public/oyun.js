// Şehrin Oyunu, oyuncu ekranı. Cevap ve puan bilgisi burada yoktur; hepsini sunucu verir.
'use strict';
const $ = (s) => document.querySelector(s), app = $('#app');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let S = null, timer = 0, ekran = 0, mesgul = false;
const bg=(c,x)=>`<rect width="58" height="58" rx="14" fill="${c}"/>${x}`;
const ICON={
6:bg('#ffd04d','<rect x="8" y="19" width="20" height="22" rx="5" fill="#fff"/><rect x="31" y="15" width="20" height="22" rx="5" fill="#d91e36" transform="rotate(9 41 26)"/><path d="M13 36l5-12 5 12M15 32h6" stroke="#0a3340" stroke-width="3" fill="none"/><path d="M36 32l10-11M36 20l10 13" stroke="#fff" stroke-width="3"/>'),
3:bg('#f08a6c','<rect x="9" y="13" width="19" height="32" rx="5" fill="#fff"/><rect x="31" y="13" width="19" height="32" rx="5" fill="#fff"/><circle cx="18.500" cy="29" r="6" fill="#d91e36"/><circle cx="40.500" cy="29" r="6" fill="#d91e36"/>'),
1:bg('#5cc0d0','<path d="M10 12h38a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H30l-10 9v-9H10a4 4 0 0 1-4-4V16a4 4 0 0 1 4-4z" fill="#fff"/><path d="M24 21q5-6 10 0c2 5-5 5-5 9" stroke="#0a4b5d" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="29" cy="35.500" r="2.500" fill="#0a4b5d"/>'),
5:bg('#a9dcc6','<path d="M14 9h30v40l-5-4-5 4-5-4-5 4-5-4-5 4z" fill="#fff"/><path d="M20 18h18M20 25h12M20 34h18" stroke="#0a4b5d" stroke-width="3"/>'),
2:bg('#e9d9a8','<path d="M0 34l20-8 16 8 22-10v20a14 14 0 0 1-14 14H14A14 14 0 0 1 0 44z" fill="#c9b271"/><path d="M29 44c-9-11-12-15-12-21a12 12 0 0 1 24 0c0 6-3 10-12 21z" fill="#d91e36"/><circle cx="29" cy="23" r="5" fill="#fff"/>'),
4:bg('#8f8bd8','<rect x="10" y="38" width="38" height="8" rx="4" fill="#fff"/><rect x="10" y="25" width="27" height="8" rx="4" fill="#ffd04d"/><rect x="10" y="12" width="16" height="8" rx="4" fill="#fff"/>')};
// Eşini bul kartları: çay, balık, vapur, pide, çapa, güneş
const CARDS=[["Çay",'<path d="M20 12h18c0 12-5 12-5 17s6 7 4 17H21c-2-10 4-12 4-17s-5-5-5-17z" fill="#c4442a"/><path d="M20 12h18l-1 6H21z" fill="#cfe6e6"/><ellipse cx="29" cy="48" rx="17" ry="4" fill="#0f6577"/>'],
["Balık",'<path d="M8 29q14-17 32 0l10-9v18l-10-9Q22 46 8 29z" fill="#2f7fb5"/><circle cx="18" cy="27" r="2.500" fill="#fff"/>'],
["Vapur",'<path d="M25 13h8v12h-8z" fill="#d91e36"/><path d="M18 24h22v9H18z" fill="#8fb3b8"/><path d="M8 33h42l-6 12H14z" fill="#1d1a22"/>'],
["Pide",'<path d="M5 29q24-22 48 0-24 22-48 0z" fill="#d99a4e"/><path d="M13 29q16-13 32 0-16 13-32 0z" fill="#a8391f"/><circle cx="24" cy="28" r="3" fill="#ffd04d"/><circle cx="34" cy="30" r="3" fill="#ffd04d"/>'],
["Çapa",'<path d="M29 17v30M20 23h18M12 34q3 13 17 13t17-13" stroke="#073c4d" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="29" cy="12" r="4.500" stroke="#073c4d" stroke-width="4" fill="none"/>'],
["Güneş",'<circle cx="29" cy="29" r="11" fill="#f2a900"/><path d="M29 7v6M29 45v6M7 29h6M45 29h6M13.500 13.500l4 4M40.500 40.500l4 4M44.500 13.500l-4 4M17.500 40.500l-4 4" stroke="#f2a900" stroke-width="4" stroke-linecap="round"/>']];
// [kimlik, ad, kısa anlatım, işlev]. Kimlikler sunucudakilerle aynıdır.
const GAMES = [[6, 'Harfleri diz', 'İpucunu oku, karışık harfleri sırala', word], [3, 'Eşini bul', 'Kartları çevir, aynı resimleri bul', memory], [1, "Samsun'u bil", 'Beş soru, soru başına 20 saniye', quiz], [5, 'Çarşı hesabı', 'Fişi topla, doğru tutarı seç', quiz], [2, 'İlçeyi bul', 'Beş ilçeyi haritada göster', map], [4, 'Sıraya diz', 'Beş şeyi doğru sırayla seç', order]];

async function api(url, body) {
  let r, j;
  try {
    r = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    j = await r.json();
  } catch { throw new Error('Bağlantı kurulamadı, internetini kontrol et'); }
  if (!r.ok) throw Object.assign(new Error(j.hata || 'Bir sorun çıktı'), { kod: r.status });
  return j;
}
const uyar = (e) => { const m = $('#m'); if (m) m.textContent = e.message; };
// Bir istek bitmeden ikincisi gitmesin
const tek = async (f) => { if (mesgul) return; mesgul = true; try { await f(); } catch (e) { uyar(e); } finally { mesgul = false; } };

function stats() { $('#pts').textContent = S.puan; $('#str').textContent = S.seri; $('#tag').hidden = !S.deneme; }
function show(v) {
  ekran++; clearInterval(timer); onkeydown = null; $('#hero').hidden = v !== 'oyna'; $('#nav').hidden = false;
  document.querySelectorAll('nav button').forEach((b) => b.dataset.v === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  stats(); ({ oyna: home, ikram: gifts })[v](); scrollTo(0, 0);
}
async function yukle(v) {
  const e = ++ekran;
  try { const d = await api('/api/durum'); if (e !== ekran) return; S = d; show(v); }
  catch (x) { if (e !== ekran) return; app.innerHTML = `<p class="msg">${esc(x.message)}</p><div class="c"><button id="again">Tekrar dene</button></div>`; $('#again').onclick = () => yukle(v); }
}
function home() {
  const t = S.bugun, left = GAMES.filter((g) => !(g[0] in t)).length;
  app.innerHTML = GAMES.map(([id, n, d], i) => (i % 2 ? '' : `<h3 class="day">${['Sabah', 'Öğle', 'Akşam'][i / 2]}</h3>`) + `<button class="slot ${id in t ? 'done' : ''}" data-g="${i}" ${id in t ? 'disabled style="opacity:1"' : ''}><svg viewBox="0 0 58 58" aria-hidden="true">${ICON[id]}</svg><div><h3>${n}</h3><span>${d}</span></div><em>${id in t ? '+' + t[id] : 'Oyna'}</em></button>`).join('')
    + `<p class="msg" id="m" aria-live="polite"></p><p class="note">${left ? 'Her oyun en fazla 100 puan kazandırır ve günde bir kez oynanır.' : 'Bugünün altı oyunu bitti. Yarın yenileri gelecek.'}</p>`;
  app.querySelectorAll('[data-g]').forEach((b) => b.onclick = () => basla(GAMES[b.dataset.g]));
}
const head = (t, r = '') => `<div class="top"><h2>${t}</h2><button class="alt" id="quit">Çık</button></div>${r}`;
const quit = () => $('#quit').onclick = () => yukle('oyna');
const nextBtn = (last, t) => `<button id="nx" hidden>${last ? 'Sonucu gör' : t}</button>`;
const ready = () => { $('#nx').hidden = false; $('#nx').focus(); };

function basla(g) {
  return tek(async () => {
    const r = await api(`/api/tur/${g[0]}/basla`, {}), e = ++ekran;
    clearInterval(timer); onkeydown = null; $('#hero').hidden = true; $('#nav').hidden = true; scrollTo(0, 0);
    // canli(): oyuncu bu arada ekrandan çıktıysa gelen cevap yok sayılır
    const o = { g, canli: () => e === ekran, hamle: (h) => api(`/api/tur/${g[0]}/hamle`, { gun: r.gun, hamle: h }) };
    r.bitti ? finish(g, r.bitti) : g[3](r.gor, o);
  });
}
async function finish(g, b) {
  const e = ++ekran; clearInterval(timer); onkeydown = null;
  try { const d = await api('/api/durum'); if (e !== ekran) return; S = d; } catch { S.puan += b.puan; S.bugun[g[0]] = b.puan; }
  stats();
  const n = GAMES.find((x) => !(x[0] in S.bugun)), sq = b.res.map((x) => x === 20 ? '🟩' : x ? '🟨' : '🟥').join('') || b.txt;
  app.innerHTML = `<div class="end"><h2>${b.puan >= 60 ? 'Çok iyi' : b.puan ? 'Bitti' : 'Bu sefer olmadı'}</h2><strong>+${b.puan}</strong><p>${b.txt}</p>
   <p class="note">Toplam ${S.puan} puan, ${S.seri} gün seri</p><div class="ad">Reklam alanı (örnek)</div><p class="msg" id="m" aria-live="polite"></p>
   <button id="go">${n ? 'Sıradaki: ' + n[1] : 'İkramlara bak'}</button><button class="alt" id="sh">Sonucumu kopyala</button><button class="alt" id="quit">Ana ekran</button></div>`;
  quit(); scrollTo(0, 0); $('#go').onclick = () => n ? basla(n) : yukle('ikram');
  $('#sh').onclick = (ev) => { const x = ev.target; Promise.resolve().then(() => navigator.clipboard.writeText(`Şehrin Oyunu Samsun, ${g[1]}: ${b.puan}/100\n${sq}\n${location.origin}`)).then(() => x.textContent = 'Kopyalandı', () => x.textContent = 'Kopyalanamadı'); };
}

function word(v, o) {
  const { mix } = v; let put = [], end = null, son; // put: seçilen harflerin mix içindeki yerleri
  app.innerHTML = head('Harfleri diz', `<p>Kelime ${v.i + 1} / 5</p>`) + `<div class="q"><p>İpucu</p><h3>${v.hint}</h3></div><div class="tiles to" id="to"></div><p class="msg" id="m" aria-live="polite">Harflere sırayla dokun</p><div class="tiles" id="fr"></div><div class="c"><button class="alt" id="help">Bir harf aç (−5)</button> <button class="alt" id="skip">Geç</button>${nextBtn(v.i === 4, 'Sonraki kelime')}</div>`; quit();
  const text = () => put.map((x) => mix[x]).join('');
  const fill = (w) => { put = []; for (const c of w) put.push(mix.findIndex((x, k) => x === c && !put.includes(k))); };
  const draw = () => {
    $('#to').innerHTML = mix.map((_, k) => `<button data-r="${k}" class="${end ? 'g' : ''}" aria-label="${put[k] === undefined ? 'Boş' : mix[put[k]] + ' harfini geri al'}" ${put[k] === undefined || end ? 'disabled' : ''}>${put[k] === undefined ? '' : mix[put[k]]}</button>`).join('');
    $('#fr').innerHTML = mix.map((c, k) => `<button data-k="${k}" ${put.includes(k) ? 'disabled' : ''}>${c}</button>`).join('');
  };
  const sor = async (h) => {
    const r = await o.hamle(h); if (!o.canli()) return;
    if (!r.over) { $('#m').textContent = 'Olmadı. Yanlış harfe dokunup geri al'; return; }
    end = r.word; son = r; fill(end); draw(); $('#m').textContent = r.ok ? 'Doğru, +' + r.p : 'Kelime buydu'; $('#help').hidden = $('#skip').hidden = true; ready();
  };
  const check = () => { if (put.length === mix.length) tek(() => sor({ word: text() })); };
  const add = (k) => { if (end || mesgul || put.includes(k) || put.length >= mix.length) return; put.push(k); $('#m').textContent = ''; draw(); check(); };
  $('#fr').onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) add(+b.dataset.k); };
  $('#to').onclick = (e) => { const b = e.target.closest('[data-r]'); if (b && !end && !mesgul) { put.splice(+b.dataset.r, 1); $('#m').textContent = ''; draw(); } };
  $('#help').onclick = async () => { let dolu = false; await tek(async () => { const r = await o.hamle({ help: 1, word: text() }); if (!o.canli()) return; fill(r.prefix); $('#m').textContent = ''; draw(); dolu = true; }); if (dolu) check(); };
  $('#skip').onclick = () => tek(() => sor({ skip: 1 }));
  onkeydown = (e) => { if (e.ctrlKey || e.metaKey || e.altKey || end || mesgul) return; if (e.key === 'Backspace') { put.pop(); draw(); return; } const c = e.key.toLocaleUpperCase('tr'), k = mix.findIndex((x, j) => x === c && !put.includes(j)); if (k >= 0) add(k); };
  $('#nx').onclick = () => { onkeydown = null; son.bitti ? finish(o.g, son.bitti) : word(son.gor, o); };
  draw();
}

function memory(v, o) {
  const D = v.cards.map((i) => CARDS[i]); let open = [], found = 0, wait = false; const flips = [];
  app.innerHTML = head('Eşini bul', '<p>İki kart çevir. Resimler aynıysa açık kalır.</p>') + `<div class="mem">${D.map((c, i) => `<button data-i="${i}" aria-label="Kapalı kart ${i + 1}"><svg viewBox="0 0 58 58" aria-hidden="true">${c[1]}</svg></button>`).join('')}</div><p class="msg" id="m" aria-live="polite">0 hamle</p><div class="c">${nextBtn(true)}</div><p class="note c">İlk 9 hamlede bitir, 100 puan al. Sonraki her hamle 5 puan düşürür.</p>`; quit();
  const bs = [...app.querySelectorAll('.mem button')], face = (i, u) => { bs[i].classList.toggle('up', u); bs[i].setAttribute('aria-label', u ? D[i][0] : 'Kapalı kart ' + (i + 1)); };
  const bitir = () => tek(async () => { const r = await o.hamle({ flips }); if (o.canli()) finish(o.g, r.bitti); });
  $('#nx').onclick = bitir;
  bs.forEach((b, i) => b.onclick = () => {
    if (wait || b.classList.contains('up')) return; face(i, true); open.push(i); if (open.length < 2) return;
    const [a, c] = open; open = []; flips.push(a, c); $('#m').textContent = flips.length / 2 + ' hamle';
    if (D[a] === D[c]) { bs[a].classList.add('ok'); bs[c].classList.add('ok'); if (++found === 6) { wait = true; setTimeout(() => { if (o.canli()) { $('#nx').hidden = false; bitir(); } }, 700); } }
    else { wait = true; setTimeout(() => { face(a, false); face(c, false); wait = false; }, 800); }
  });
}

function quiz(v, o) {
  app.innerHTML = head(o.g[1], `<p>Soru ${v.i + 1} / 5</p>`) + `<div class="time"><i id="ti"></i></div><div class="q">${v.bill ? `<ul class="bill">${v.bill.map((x) => `<li><span>${x[0]}</span><b>${x[1]} TL</b></li>`).join('')}</ul>` : ''}<h3>${v.t}</h3></div><div class="opts">${v.o.map((x) => `<button>${x}</button>`).join('')}</div><p class="msg" id="m" aria-live="polite" style="margin:12px 0"></p><div class="c">${nextBtn(v.i === 4, 'Sonraki soru')}</div>`; quit();
  const bs = [...app.querySelectorAll('.opts button')]; let r = null; const t0 = Date.now();
  const ans = (b) => tek(async () => {
    if (r) return; clearInterval(timer); bs.forEach((x) => { x.disabled = true; x.style.opacity = 1; });
    let c;
    try { c = await o.hamle({ a: b ? b.textContent : null }); } catch (e) { if (o.canli()) bs.forEach((x) => x.disabled = false); throw e; }
    if (!o.canli()) return; r = c;
    bs.forEach((x) => { if (x.textContent === r.answer) x.classList.add('g'); }); if (b && !r.ok && b.textContent !== r.answer) b.classList.add('bad');
    $('#m').textContent = r.ok ? 'Doğru, +20' : r.late ? 'Süre doldu' : 'Yanlış'; ready();
  });
  bs.forEach((b) => b.onclick = () => ans(b)); clearInterval(timer);
  timer = setInterval(() => { const left = v.left - (Date.now() - t0) / 1e3; $('#ti').style.width = Math.max(0, left / v.sec * 100) + '%'; if (left <= 0) ans(); }, 100);
  $('#nx').onclick = () => r.bitti ? finish(o.g, r.bitti) : tek(async () => { const n = await o.hamle({ next: 1 }); if (o.canli()) quiz(n.gor, o); });
}

function map(v, o) {
  app.innerHTML = head('İlçeyi bul') + `<div class="q" style="margin:0"><h3 id="ask">${v.ask} nerede? (${v.i + 1} / 5)</h3></div><svg class="map" viewBox="0 0 1020 ${HARITA_H}" role="group" aria-label="Samsun ilçe haritası">${HARITA.map((m, k) => `<path d="${m[0]}" data-i="${k}" tabindex="0" role="button" aria-label="Bölge ${k + 1}"/>`).join('')}<g id="lb"></g></svg><p class="msg" id="m" aria-live="polite"></p><div class="c">${nextBtn(v.i === 4, 'Sonraki ilçe')}</div><p class="note">İlk denemede 20, ikincide 10, üçüncüde 5 puan. Harita: © OpenStreetMap katkıcıları</p>`; quit();
  const ps = [...app.querySelectorAll('.map path')]; let r = null;
  const label = (k, n, c) => { ps[k].classList.add(c); $('#lb').insertAdjacentHTML('beforeend', `<text x="${Math.min(930, Math.max(90, HARITA[k][1]))}" y="${HARITA[k][2] + 10}">${n}</text>`); };
  v.miss.forEach(([k, n]) => label(k, n, 'miss'));
  const tap = (k) => tek(async () => {
    if (r || ps[k].classList.contains('miss')) return;
    const c = await o.hamle({ k }); if (!o.canli()) return;
    if (!c.ok) { label(k, c.name, 'miss'); $('#m').textContent = 'Orası ' + c.name; }
    if (!c.over) return; r = c; label(c.target, c.targetName, 'hit'); $('#m').textContent = c.ok ? 'Doğru, +' + c.p : c.targetName + ' yeşil olan yerdi'; ready();
  });
  ps.forEach((x, k) => { x.onclick = () => tap(k); x.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(k); } }; });
  $('#nx').onclick = () => r.bitti ? finish(o.g, r.bitti) : map(r.gor, o);
}

function order(v, o) {
  let i = v.items.filter((x) => x.n).length, r = null;
  app.innerHTML = head('Sıraya diz') + `<div class="q" style="margin-top:0"><h3>${v.how}</h3><p>Doğru sırayla dokun</p></div><div class="opts">${v.items.map((x) => `<button>${x.t}</button>`).join('')}</div><p class="msg" id="m" aria-live="polite" style="margin:12px 0">${i ? 'Sonra hangisi?' : 'Önce hangisi gelir?'}</p><div class="c">${nextBtn(true)}</div>`; quit();
  const bs = [...app.querySelectorAll('.opts button')];
  const done = (b, x, n, y) => { b.disabled = true; b.style.opacity = 1; b.classList.add('g'); b.textContent = `${n}. ${x.t}${y ? ' (' + y + ')' : ''}`; };
  v.items.forEach((x, k) => { if (x.n) done(bs[k], x, x.n, x.y); });
  bs.forEach((b, k) => b.onclick = () => tek(async () => {
    const c = await o.hamle({ k }); if (!o.canli()) return;
    if (!c.ok) { b.classList.add('bad'); $('#m').textContent = 'Bu değil, başka birini dene'; return; }
    app.querySelectorAll('.bad').forEach((x) => x.classList.remove('bad')); done(b, v.items[k], c.n, c.y);
    $('#m').textContent = c.bitti ? 'Sıra tamam' : 'Doğru. Sonra hangisi?'; if (c.bitti) { r = c; ready(); }
  }));
  $('#nx').onclick = () => finish(o.g, r.bitti);
}

const saat = (ms) => new Date(ms).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const bol = (k) => k.slice(0, 4) + ' ' + k.slice(4);
function gifts() {
  app.innerHTML = `<h2>${S.puan} puanın var</h2><p class="note">Her ikram haftada bir kez alınabilir. Kod 48 saat geçerlidir, kullanmazsan puanın geri gelir.</p><p class="msg" id="m" aria-live="polite"></p>`
    + S.ikramlar.map((g) => `<div class="tick"><div><h3>${esc(g.ad)}</h3><p>${esc(g.isletme)}</p><p>${g.kalan ? `Bu hafta ${g.kalan} adet kaldı` : 'Bu haftalık bitti'}</p><div class="bar"><i style="width:${Math.min(100, S.puan / g.puan * 100)}%"></i></div></div><div><b>${g.puan}</b>puan<button data-i="${g.id}" ${S.puan < g.puan || g.alindi || !g.kalan ? 'disabled' : ''}>${g.alindi ? 'Bu hafta alındı' : 'Al'}</button></div></div>`).join('')
    + (S.deneme ? '<button class="alt" id="bonus">500 deneme puanı ekle</button>' : '')
    + (S.kodlar.length ? '<h2 style="margin-top:28px">Kodların</h2>' + S.kodlar.map((c, i) => `<div class="tick"><div><h3>${esc(c.ad)}</h3><p>${esc(c.isletme)}</p></div><div>${c.hal === 'gecerli' ? `<button data-c="${i}">Göster</button>` : c.hal === 'kullanildi' ? 'Kullanıldı' : 'Süresi doldu'}</div></div>`).join('') : '');
  app.querySelectorAll('[data-i]').forEach((b) => b.onclick = () => {
    if (!b.dataset.s) { b.dataset.s = 1; b.textContent = 'Onayla'; return; }
    tek(async () => { const r = await api('/api/ikram/' + b.dataset.i, {}); S = r.durum; code(S.kodlar.find((c) => c.kod === r.kod)); });
  });
  app.querySelectorAll('[data-c]').forEach((b) => b.onclick = () => code(S.kodlar[b.dataset.c]));
  if (S.deneme) $('#bonus').onclick = () => tek(async () => { S = await api('/api/deneme-puani', {}); show('ikram'); });
}
function code(c) {
  const e = ++ekran, q = qrcode(0, 'M'); q.addData(c.kod); q.make(); $('#nav').hidden = true;
  app.innerHTML = head('Kasada göster') + `<div class="q c"><h3>${esc(c.ad)}</h3><p>${esc(c.isletme)}</p></div><div class="qr">${q.createSvgTag({ cellSize: 8, margin: 16, scalable: true })}</div><p class="big">${bol(c.kod)}</p><p class="c note">Son kullanma: ${saat(c.bitis)}</p><p class="msg" id="m" aria-live="polite"></p>`;
  scrollTo(0, 0); $('#quit').textContent = 'Kapat'; $('#quit').onclick = () => yukle('ikram');
  // Kasiyer onaylayınca müşterinin ekranı da değişsin
  clearInterval(timer);
  timer = setInterval(async () => {
    try { const d = await api('/api/durum'); if (e !== ekran) return; S = d; if (d.kodlar.find((x) => x.kod === c.kod)?.hal === 'gecerli') return; clearInterval(timer); app.querySelector('.qr').remove(); $('#m').textContent = 'Bu kod kullanıldı. Afiyet olsun!'; } catch {}
  }, 4000);
}
document.querySelectorAll('nav button').forEach((b) => b.onclick = () => yukle(b.dataset.v));
yukle('oyna');
