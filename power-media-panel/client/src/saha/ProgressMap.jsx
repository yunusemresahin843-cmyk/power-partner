// İlerleme haritası: arka plan haritası olmadan, yalnızca sınırlardan oluşan çizelge-harita.
// Samsun → ilçe → mahalle → sokak. Her bölge "girilen / toplam işletme" oranına göre boyanır.
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Loader2, Target } from 'lucide-react';
import * as E from './engine';

// Tek renk tonu (mavi), açıktan koyuya: oran arttıkça koyulaşır. Hiç girilmemiş bölge gri.
const BINS = [
  { min: 0, max: 0, c: '#d9dee5', label: 'Hiç girilmedi' },
  { min: 1, max: 24, c: '#b6d5f8', label: '%1–24' },
  { min: 25, max: 49, c: '#6aabf1', label: '%25–49' },
  { min: 50, max: 74, c: '#257de0', label: '%50–74' },
  { min: 75, max: 99, c: '#1757ac', label: '%75–99' },
  { min: 100, max: 100, c: '#0e3d7e', label: 'Tamamlandı' }
];
const NO_DATA = '#ffffff';
function binOf(s) {
  if (!s.total) return null;
  if (!s.visited) return BINS[0];
  const p = Math.floor((s.visited / s.total) * 100);
  return p >= 100 ? BINS[5] : BINS.find((b) => p >= b.min && p <= b.max) || BINS[1];
}
const fillOf = (s) => binOf(s)?.c || NO_DATA;

const W = 1000;
// Basit eşdikdörtgen izdüşüm: boylam cos(enlem) ile ölçeklenir, alan kutuya sığdırılır
function projector(bbox, H) {
  const lat0 = (bbox.s + bbox.n) / 2, k = Math.cos((lat0 * Math.PI) / 180);
  const bw = (bbox.e - bbox.w) * k, bh = bbox.n - bbox.s;
  const pad = 16, sc = Math.min((W - 2 * pad) / bw, (H - 2 * pad) / bh);
  const ox = (W - bw * sc) / 2, oy = (H - bh * sc) / 2;
  return { x: (lng) => ox + (lng - bbox.w) * k * sc, y: (lat) => oy + (bbox.n - lat) * sc, sc };
}
const unionBBox = (areas) => {
  const b = { s: 90, w: 180, n: -90, e: -180 };
  for (const a of areas) if (a.bbox) { b.s = Math.min(b.s, a.bbox.s); b.w = Math.min(b.w, a.bbox.w); b.n = Math.max(b.n, a.bbox.n); b.e = Math.max(b.e, a.bbox.e); }
  return b;
};
const pathOf = (rings, P) => rings.map((r) => 'M' + r.map(([la, lo]) => P.x(lo).toFixed(1) + ',' + P.y(la).toFixed(1)).join('L') + 'Z').join('');

function Label({ x, y, name, s, big }) {
  return (
    <g pointerEvents="none" textAnchor="middle" style={{ paintOrder: 'stroke', stroke: '#fff', strokeWidth: 4, strokeLinejoin: 'round' }}>
      <text x={x} y={y - (big ? 6 : 4)} fontSize={big ? 17 : 12} fontWeight="700" fill="#0f172a">{name}</text>
      {s.total > 0 && <text x={x} y={y + (big ? 14 : 10)} fontSize={big ? 15 : 11} fontWeight="600" fill="#334155">{s.visited}/{s.total}</text>}
    </g>
  );
}

export default function ProgressMap({ v }) {
  const [distId, setDistId] = useState(null);
  const [mahId, setMahId] = useState(null);
  const [hover, setHover] = useState(null);
  const [busy, setBusy] = useState(false);
  const dist = distId ? E.S.distById.get(distId) : null;
  const mah = mahId ? E.S.mahById.get(mahId) : null;
  const mahs = dist ? E.S.mahByDist.get(dist.id) : null;
  const streets = mah ? E.S.streetsByMah.get(mah.id) : null;

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        if (dist && !E.S.mahByDist.has(dist.id)) { setBusy(true); await E.loadMahalle(dist); }
        if (mah && !E.S.streetsByMah.has(mah.id)) { setBusy(true); await E.loadStreets(mah); }
      } catch { /* aşağıda boş gösterilir */ } finally { if (!off) setBusy(false); }
    })();
    return () => { off = true; };
  }, [distId, mahId]);

  const all = useMemo(() => [...E.S.pois.values()], [v]);
  const statsFor = (f) => E.statsOf(all.filter(f));

  // Görünen katman
  let items = [], frame = null, H = 620;
  if (!dist) {
    items = E.S.districts.map((d) => ({ id: d.id, name: d.name, area: d, s: statsFor((p) => p.distId === d.id) }));
    frame = unionBBox(E.S.districts);
  } else if (!mah) {
    items = (mahs || []).map((m) => ({ id: m.id, name: m.name, area: m, s: statsFor((p) => p.mahId === m.id) }));
    // ilçenin kırsal kısmı değil, mahallelerin bulunduğu alan gösterilir
    const withBox = (mahs || []).filter((m) => m.bbox);
    frame = withBox.length >= 2 ? unionBBox(withBox) : dist.bbox;
  } else {
    items = streets ? [...streets.byKey.values()].map((st) => ({ id: st.key, name: st.name, street: st, s: statsFor((p) => p.mahId === mah.id && p.streetKey === st.key) })) : [];
    frame = mah.bbox || dist.bbox;
  }
  const kx = Math.cos((((frame.s + frame.n) / 2) * Math.PI) / 180);
  H = Math.max(380, Math.min(760, Math.round((W * (frame.n - frame.s)) / Math.max(1e-6, (frame.e - frame.w) * kx))));
  const P = projector(frame, H);

  const cur = mah ? statsFor((p) => p.mahId === mah.id) : dist ? statsFor((p) => p.distId === dist.id) : statsFor((p) => !!p.distId);
  const curName = mah ? mah.name : dist ? dist.name : 'Samsun';
  const left = cur.total - cur.visited;
  const sorted = items.filter((i) => i.s.total > 0).sort((a, b) => b.s.total - a.s.total);
  // "Bitirme operasyonu" adayları: girilmeye başlanmış ama az işletmesi kalmış bölgeler
  const finish = items.filter((i) => i.s.visited > 0 && i.s.total - i.s.visited > 0 && i.s.total - i.s.visited <= 15)
    .sort((a, b) => (a.s.total - a.s.visited) - (b.s.total - b.s.visited));

  const open = (it) => {
    if (!dist) { setDistId(it.id); setMahId(null); }
    else if (!mah && it.area) setMahId(it.id);
  };
  const childWord = !dist ? 'İlçe' : !mah ? 'Mahalle' : 'Sokak';

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center gap-2">
        <nav className="flex items-center gap-1 text-sm font-semibold">
          <button onClick={() => { setDistId(null); setMahId(null); }} className={dist ? 'text-blue-700 hover:underline' : 'text-slate-900'}>Samsun</button>
          {dist && <><ChevronRight className="w-4 h-4 text-slate-400" /><button onClick={() => setMahId(null)} className={mah ? 'text-blue-700 hover:underline' : 'text-slate-900'}>{dist.name}</button></>}
          {mah && <><ChevronRight className="w-4 h-4 text-slate-400" /><span className="text-slate-900">{mah.name}</span></>}
        </nav>
        {busy && <span className="text-xs text-slate-500 flex items-center gap-1"><Loader2 className="w-3.5 h-3.5 animate-spin" />yükleniyor…</span>}
        <span className="ml-auto text-xs text-slate-500">{!mah ? 'Bir bölgeye dokunun, içine girin' : 'Sokaklar girilen işletme oranına göre boyalı'}</span>
      </div>

      <div className="grid lg:grid-cols-[1fr_320px]">
        <div className="p-3 border-b lg:border-b-0 lg:border-r border-slate-100">
          <div className="flex items-end justify-between flex-wrap gap-2 px-1 pb-2">
            <div>
              <div className="text-3xl font-extrabold text-slate-900 leading-none">{cur.visited}<span className="text-slate-400 font-bold"> / {cur.total}</span></div>
              <div className="text-sm text-slate-600 mt-1">{curName}: {cur.total} işletmenin <b>{cur.visited}</b> tanesine girildi · <b>%{cur.cov}</b> · kalan <b>{left}</b></div>
            </div>
            <div className="text-sm text-slate-600">Satış: <b className="text-emerald-700">{cur.sale}</b></div>
          </div>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none" role="img" aria-label={`${curName} ilerleme haritası`}>
            {mah && mah.rings && <path d={pathOf(mah.rings, P)} fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.5" fillRule="evenodd" />}
            {dist && !mah && <path d={pathOf(dist.rings, P)} fill={NO_DATA} stroke="#64748b" strokeWidth="2" fillRule="evenodd" />}
            {items.map((it) => {
              if (it.area?.rings) {
                return (
                  <path key={it.id} d={pathOf(it.area.rings, P)} fill={fillOf(it.s)} fillRule="evenodd" stroke="#fff" strokeWidth={hover === it.id ? 3 : 1.5}
                    className="cursor-pointer" style={{ filter: hover === it.id ? 'brightness(0.93)' : undefined }}
                    onMouseEnter={() => setHover(it.id)} onMouseLeave={() => setHover(null)} onClick={() => open(it)}>
                    <title>{`${it.name}: ${it.s.visited}/${it.s.total} işletmeye girildi (%${it.s.cov})`}</title>
                  </path>
                );
              }
              if (it.area?.label) { // sınırı olmayan mahalle: nokta
                const r = 8 + Math.sqrt(it.s.total) * 3;
                return (
                  <circle key={it.id} cx={P.x(it.area.label.lng)} cy={P.y(it.area.label.lat)} r={r} fill={fillOf(it.s)} stroke="#fff" strokeWidth="2" className="cursor-pointer" onClick={() => open(it)}>
                    <title>{`${it.name}: ${it.s.visited}/${it.s.total}`}</title>
                  </circle>
                );
              }
              if (it.street) {
                const d = it.street.ways.map((w) => 'M' + w.pts.map((p) => P.x(p.lng).toFixed(1) + ',' + P.y(p.lat).toFixed(1)).join('L')).join('');
                return (
                  <g key={it.id} onMouseEnter={() => setHover(it.id)} onMouseLeave={() => setHover(null)}>
                    <path d={d} fill="none" stroke="transparent" strokeWidth="14" />
                    <path d={d} fill="none" stroke={it.s.total ? fillOf(it.s) : '#cbd5e1'} strokeWidth={it.s.total ? (hover === it.id ? 9 : 6) : 2} strokeLinecap="round" strokeLinejoin="round">
                      <title>{`${it.name}: ${it.s.visited}/${it.s.total}`}</title>
                    </path>
                  </g>
                );
              }
              return null;
            })}
            {mah && all.filter((p) => p.mahId === mah.id && E.visible(p)).map((p) => (
              <circle key={p.id} cx={P.x(p.lng)} cy={P.y(p.lat)} r="5" fill={E.STATUS[E.statusOf(p.id)].c} stroke="#fff" strokeWidth="1.5">
                <title>{`${p.name || '(isimsiz)'} · ${E.STATUS[E.statusOf(p.id)].label}`}</title>
              </circle>
            ))}
            {!mah && items.filter((it) => it.area?.label && (!dist || (it.s.total > 0 && (!it.area.bbox || (it.area.bbox.e - it.area.bbox.w) * kx * P.sc > 70)))).map((it) => (
              <Label key={'l' + it.id} x={P.x(it.area.label.lng)} y={P.y(it.area.label.lat)} name={it.name} s={it.s} big={!dist} />
            ))}
          </svg>
          <div className="flex flex-wrap gap-x-3 gap-y-1 px-1 pt-1 text-[11px] text-slate-600">
            {BINS.map((b) => <span key={b.label} className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm border border-slate-200" style={{ background: b.c }} />{b.label}</span>)}
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm border border-slate-200" style={{ background: NO_DATA }} />Kayıtlı işletme yok</span>
            {mah && <span className="text-slate-500">· Noktalar işletmedir, renkleri durumunu gösterir</span>}
          </div>
        </div>

        <div className="flex flex-col max-h-[760px]">
          {finish.length > 0 && (
            <div className="border-b border-slate-100">
              <div className="px-4 py-2 bg-amber-50 text-amber-900 text-xs font-bold flex items-center gap-1.5"><Target className="w-3.5 h-3.5" />Bitirmeye yakın ({childWord.toLowerCase()}, en çok 15 işletme kaldı)</div>
              {finish.slice(0, 8).map((it) => (
                <button key={'f' + it.id} onClick={() => open(it)} className="w-full text-left px-4 py-1.5 text-sm flex justify-between hover:bg-amber-50/60">
                  <span className="font-semibold text-slate-800 truncate">{it.name}</span>
                  <span className="text-amber-800 whitespace-nowrap"><b>{it.s.total - it.s.visited}</b> kaldı</span>
                </button>
              ))}
            </div>
          )}
          <div className="px-4 py-2 text-[11px] uppercase font-semibold text-slate-500 flex justify-between"><span>{childWord}</span><span>Girilen / toplam</span></div>
          <div className="overflow-y-auto divide-y divide-slate-100">
            {!sorted.length && <p className="px-4 py-3 text-sm text-slate-500">{busy ? 'Yükleniyor…' : 'Bu bölgede kayıtlı işletme yok.'}</p>}
            {sorted.map((it) => (
              <button key={'r' + it.id} onClick={() => open(it)} onMouseEnter={() => setHover(it.id)} onMouseLeave={() => setHover(null)}
                className={`w-full text-left px-4 py-2 ${hover === it.id ? 'bg-slate-50' : ''} ${it.area ? 'hover:bg-slate-50' : 'cursor-default'}`}>
                <div className="flex justify-between text-sm gap-2">
                  <span className="font-semibold text-slate-800 truncate flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm shrink-0 border border-slate-200" style={{ background: fillOf(it.s) }} />{it.name}</span>
                  <span className="whitespace-nowrap text-slate-700"><b>{it.s.visited}</b> / {it.s.total} <span className="text-slate-400 text-xs">%{it.s.cov}</span></span>
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full mt-1 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${it.s.cov}%`, background: '#257de0' }} /></div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
