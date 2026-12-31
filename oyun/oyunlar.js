// Altı oyunun kuralları. Doğru cevap ve puan yalnızca burada hesaplanır.
// Her oyun: init(gün) -> durum, view(durum) -> telefona gidecek kısım,
//           move(durum, hamle, şimdi) -> geri bildirim (durum.done olunca durum.p puandır)
const { randomInt } = require('crypto');
const { WORDS, QUIZ, ORDERS, GOODS, ILCELER } = require('./icerik');

class Hatali extends Error {}
const bad = () => { throw new Hatali('Geçersiz hamle'); };
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sum = (a) => a.reduce((x, y) => x + y, 0);
const hits = (r) => r.filter(Boolean).length;
const intIn = (v, n) => (Number.isInteger(v) && v >= 0 && v < n ? v : bad());
const finish = (st, p, txt) => { st.done = true; st.p = p; st.txt = txt; };

const word = {
  init(day) {
    const words = WORDS[day % 7];
    return { words, mix: words.map(([w]) => { let m; do m = shuffle(w); while (m.join('') === w); return m; }), i: 0, help: 0, res: [] };
  },
  view: (st) => ({ i: st.i, hint: st.words[st.i][1], mix: st.mix[st.i] }),
  move(st, m) {
    const w = st.words[st.i][0];
    if (m.help) {
      const t = typeof m.word === 'string' ? m.word : '';
      let g = 0; while (g < t.length && t[g] === w[g]) g++;
      st.help++;
      return { prefix: w.slice(0, g + 1) };
    }
    if (!m.skip && typeof m.word !== 'string') bad();
    const ok = !m.skip && m.word === w;
    if (!ok && !m.skip) return { ok: false };
    const p = ok ? Math.max(5, 20 - 5 * st.help) : 0;
    st.res.push(p); st.help = 0; st.i++;
    if (st.i === 5) finish(st, sum(st.res), `5 kelimeden ${hits(st.res)} tanesini buldun.`);
    return { ok, word: w, p, over: true };
  }
};

// Kart dizilişi telefona gider (her çevirişte sunucuyu beklememek için);
// puan yine burada, gönderilen çevirişler baştan oynatılarak hesaplanır.
const memory = {
  init: () => ({ cards: shuffle([0, 1, 2, 3, 4, 5, 0, 1, 2, 3, 4, 5]) }),
  view: (st) => ({ cards: st.cards }),
  move(st, m) {
    if (!Array.isArray(m.flips) || m.flips.length % 2 || m.flips.length > 400) bad();
    const open = new Set();
    for (let i = 0; i < m.flips.length; i += 2) {
      const a = intIn(m.flips[i], 12), b = intIn(m.flips[i + 1], 12);
      if (a === b || open.has(a) || open.has(b)) bad();
      if (st.cards[a] === st.cards[b]) open.add(a).add(b);
    }
    if (open.size !== 12) bad();
    const n = m.flips.length / 2;
    finish(st, Math.max(30, 100 - 5 * Math.max(0, n - 9)), `${n} hamlede bitirdin.`);
    return {};
  }
};

const GRACE = 3; // ağ gecikmesi payı, saniye
const choices = (sec, make) => ({
  init: (day) => ({ q: make(day), i: 0, t0: 0, res: [] }),
  open(st, now) { if (!st.t0) st.t0 = now; },
  view(st, now) { const { a, ...q } = st.q[st.i]; return { i: st.i, sec, left: Math.max(0, sec - (now - st.t0) / 1000), ...q }; },
  move(st, m, now) {
    if (m.next) { this.open(st, now); return {}; }
    if (!st.t0) bad();
    const q = st.q[st.i], late = now - st.t0 > (sec + GRACE) * 1000;
    if (m.a !== null && !q.o.includes(m.a)) bad();
    const ok = !late && m.a === q.a;
    st.res.push(ok ? 20 : 0); st.i++; st.t0 = 0;
    if (st.i === 5) finish(st, sum(st.res), `5 sorudan ${hits(st.res)} doğru.`);
    return { ok, answer: q.a, late: late || m.a === null };
  }
});
const quiz = choices(20, (day) => QUIZ[day % 7].map(([t, a, ...w]) => ({ t, a, o: shuffle([a, ...w]) })));
const PRICES = [15, 20, 25, 35, 40, 45, 60, 65, 70, 85, 90];
const math = choices(30, () => [2, 3, 3, 2, 3].map((n, i) => {
  const names = shuffle(GOODS).slice(0, n), pr = shuffle(PRICES).slice(0, n), total = sum(pr);
  const paid = i > 2 ? (total < 200 ? 200 : 500) : 0, a = paid ? paid - total : total;
  const wrong = shuffle([10, -10, 5, -5, 20, -20]).map((x) => a + x).filter((x) => x > 0).slice(0, 3);
  return { bill: names.map((x, k) => [x, pr[k]]), t: paid ? `${paid} TL verdin. Para üstü kaç?` : 'Toplam kaç lira?', a: a + ' TL', o: shuffle([a, ...wrong]).map((x) => x + ' TL') };
}));

const map = {
  init: () => ({ T: shuffle(ILCELER.map((_, i) => i)).slice(0, 5), i: 0, miss: [], res: [] }),
  view: (st) => ({ i: st.i, ask: ILCELER[st.T[st.i]], miss: st.miss.map((k) => [k, ILCELER[k]]) }),
  move(st, m) {
    const k = intIn(m.k, ILCELER.length), t = st.T[st.i];
    if (st.miss.includes(k)) bad();
    const ok = k === t, p = ok ? [20, 10, 5][st.miss.length] : 0;
    if (!ok) st.miss.push(k);
    if (!ok && st.miss.length < 3) return { ok, name: ILCELER[k] };
    st.res.push(p); st.i++; st.miss = [];
    if (st.i === 5) finish(st, sum(st.res), `5 ilçeden ${hits(st.res)} tanesini buldun.`);
    return { ok, p, name: ILCELER[k], target: t, targetName: ILCELER[t], over: true };
  }
};

const order = {
  init(day) { const [how, L] = ORDERS[day % 7]; return { how, L, perm: shuffle([0, 1, 2, 3, 4]), i: 0, miss: false, res: [] }; },
  view: (st) => ({ how: st.how, items: st.perm.map((x) => (x < st.i ? { t: st.L[x][0], y: st.L[x][1], n: x + 1 } : { t: st.L[x][0] })) }),
  move(st, m) {
    const x = st.perm[intIn(m.k, 5)];
    if (x < st.i) bad();
    if (x !== st.i) { st.miss = true; return { ok: false }; }
    st.res.push(st.miss ? 0 : 20); st.miss = false; st.i++;
    if (st.i === 5) finish(st, sum(st.res), `5 adımdan ${hits(st.res)} tanesini ilk seferde bildin.`);
    return { ok: true, n: st.i, y: st.L[x][1] };
  }
};

// Kimlikler veritabanında durur, değiştirilmez.
module.exports = { OYUNLAR: { 1: quiz, 2: map, 3: memory, 4: order, 5: math, 6: word }, Hatali };
