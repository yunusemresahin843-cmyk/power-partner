import React, { useEffect, useState, useSyncExternalStore } from 'react';
import {
  Map as MapIcon, Route, ClipboardCheck, BarChart3, ChevronRight, Loader2, AlertTriangle, Plus, Trash2,
  Navigation, Phone, MessageCircle, Copy, Save, Car, Footprints, X, CheckCircle2, RefreshCw, Info, Printer
} from 'lucide-react';
import FieldMap from './FieldMap';
import ProgressMap from './ProgressMap';
import * as E from './engine';

const useSaha = () => useSyncExternalStore(E.subscribe, E.getVersion);

// ------------------------------------------------------------------ küçük parçalar
function Kpi({ label, value, tone = 'slate' }) {
  const tones = { slate: 'text-slate-900', blue: 'text-blue-700', green: 'text-emerald-700', amber: 'text-amber-700' };
  return (
    <div className="bg-white border border-slate-200 rounded-xl px-3 py-2.5 shadow-xs">
      <div className={`text-xl font-extrabold ${tones[tone]}`}>{value}</div>
      <div className="text-[11px] text-slate-500 font-medium">{label}</div>
    </div>
  );
}
function Progress({ s }) {
  if (!s.total) return <div className="h-2 rounded-full bg-slate-100" />;
  const w = (n) => `${(n / s.total) * 100}%`;
  return (
    <div className="h-2 rounded-full bg-slate-100 overflow-hidden flex">
      <i className="block h-full" style={{ width: w(s.sale), background: E.STATUS.satis.c }} />
      <i className="block h-full" style={{ width: w(s.visited - s.sale), background: E.STATUS.ziyaret.c }} />
      <i className="block h-full" style={{ width: w(s.planned), background: E.STATUS.planli.c }} />
    </div>
  );
}
function StatusBadge({ st }) {
  const s = E.STATUS[st] || E.STATUS.yeni;
  return <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap ${s.cls}`}>{s.label}</span>;
}
function Legend() {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
      {Object.entries(E.STATUS).map(([k, s]) => (
        <span key={k} className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full" style={{ background: s.c }} />{s.label}</span>
      ))}
    </div>
  );
}
function Help({ children }) {
  return (
    <div className="flex gap-2 bg-blue-50 border border-blue-200 text-blue-900 rounded-xl px-3 py-2.5 text-sm">
      <Info className="w-4 h-4 mt-0.5 shrink-0 text-blue-600" /><div>{children}</div>
    </div>
  );
}

// ------------------------------------------------------------------ işletme kartı (modal)
function BizModal({ p, me, onClose }) {
  useSaha();
  const d = E.bizData(p.id);
  const [note, setNote] = useState(d.note || '');
  const st = d.status || 'yeni';
  return (
    <div className="fixed inset-0 z-[1000] bg-slate-900/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[92vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
        <div className="p-4 border-b border-slate-100 flex justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-bold text-lg text-slate-900 truncate">{p.name || '(isimsiz)'}</h3>
            <p className="text-xs text-slate-500">{[E.CATS[p.cat], E.streetName(p), E.mahName(p), E.distName(p)].filter(Boolean).join(' · ')}</p>
            {E.exclReasonOf(p) && (
              <p className={`text-xs mt-1 font-semibold ${E.excluded(p) ? 'text-rose-700' : 'text-slate-500'}`}>
                {E.excluded(p) ? '⛔ Hedef dışı: ' : 'ℹ️ Otomatik işaret: '}{E.exclReasonOf(p)}{!E.excluded(p) && ' (siz hedefe aldınız)'}
              </p>
            )}
            {d.plannedFor && <p className="text-xs text-blue-700 mt-1 font-medium">📅 {E.fmtDate(d.plannedFor)}{d.assignee ? ' · ' + d.assignee : ''}</p>}
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 h-fit"><X className="w-5 h-5 text-slate-500" /></button>
        </div>
        <div className="p-4 space-y-3">
          <div className="text-xs font-semibold text-slate-500 uppercase">Ziyaret sonucu</div>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(E.STATUS).map(([k, s]) => (
              <button key={k} onClick={() => { E.setStatus(p.id, k, { note, by: me }); onClose(); }}
                className={`text-left px-3 py-2.5 rounded-xl border text-sm font-semibold flex items-center gap-2 transition ${st === k ? 'ring-2 ring-offset-1' : 'hover:bg-slate-50'} border-slate-200`}
                style={st === k ? { '--tw-ring-color': s.c } : undefined}>
                <span className="w-3 h-3 rounded-full shrink-0" style={{ background: s.c }} />{s.label}
              </button>
            ))}
          </div>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Not: yetkili kişi, teklif, tekrar gelinecek gün…"
            className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200" />
          <div className="flex flex-wrap gap-2">
            <button onClick={() => { E.setNote(p.id, note); onClose(); }} className="px-3 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold flex items-center gap-1.5"><Save className="w-4 h-4" />Notu kaydet</button>
            <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=walking`} className="px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold flex items-center gap-1.5"><Navigation className="w-4 h-4" />Yol tarifi</a>
            {E.excluded(p)
              ? <button onClick={() => { E.setExcluded(p.id, false); onClose(); }} className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-sm font-semibold">Yine de hedefe al</button>
              : <button onClick={() => { E.setExcluded(p.id, true); onClose(); }} className="px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-sm font-semibold">Hedef dışı bırak (zincir / kamu)</button>}
            {p.phone && <a href={`tel:${p.phone.replace(/\s/g, '')}`} className="px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold flex items-center gap-1.5"><Phone className="w-4 h-4" />Ara</a>}
          </div>
          {(d.history || []).length > 0 && (
            <div className="text-xs text-slate-500 border-t border-slate-100 pt-2 space-y-0.5">
              {d.history.slice().reverse().slice(0, 8).map((h, i) => (
                <div key={i}>{h.at} · <b className="text-slate-700">{E.STATUS[h.status]?.label}</b>{h.by ? ' · ' + h.by : ''}{h.note ? ' — ' + h.note : ''}</div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ 1. BÖLGELER
function RegionsView({ v, me, openPoi }) {
  const [distId, setDistId] = useState(() => localStorage.getItem('saha_dist') || '');
  const [mahId, setMahId] = useState('');
  const [street, setStreet] = useState('');
  const [metric, setMetric] = useState('count');
  const [pick, setPick] = useState(false);
  const [err, setErr] = useState('');
  const dist = E.S.distById.get(distId) || null;
  const mah = E.S.mahById.get(mahId) || null;

  useEffect(() => { if (distId) localStorage.setItem('saha_dist', distId); else localStorage.removeItem('saha_dist'); }, [distId]);
  useEffect(() => { if (dist) E.loadMahalle(dist).catch((e) => setErr(e.message)); }, [dist?.id, E.S.ready]);
  useEffect(() => { if (mah) E.loadStreets(mah).catch((e) => setErr(e.message)); }, [mah?.id]);

  const goIl = () => { setDistId(''); setMahId(''); setStreet(''); };
  const goDist = (d) => { setDistId(d.id); setMahId(''); setStreet(''); };
  const goMah = (m) => { setMahId(m.id); setStreet(''); };

  const allPois = [...E.S.pois.values()];
  const scopePois = mah ? allPois.filter((p) => p.mahId === mah.id) : dist ? allPois.filter((p) => p.distId === dist.id) : allPois.filter((p) => p.distId);
  const streetPois = street ? scopePois.filter((p) => p.streetKey === street) : scopePois;
  const s = E.statsOf(streetPois);

  let rows = [], level = 'il';
  if (!dist) rows = E.S.districts.map((d) => ({ id: d.id, name: d.name, s: E.statsOf(allPois.filter((p) => p.distId === d.id)), area: E.areaData('ilce:' + d.id), go: () => goDist(d) }));
  else if (!mah) { level = 'ilce'; rows = (E.S.mahByDist.get(dist.id) || []).map((m) => ({ id: m.id, name: m.name, s: E.statsOf(scopePois.filter((p) => p.mahId === m.id)), area: E.areaData('mah:' + m.id), go: () => goMah(m) })); }
  else {
    level = 'mahalle';
    const st = E.S.streetsByMah.get(mah.id); const groups = {};
    for (const p of scopePois) if (E.visible(p)) (groups[p.streetKey || '_'] = groups[p.streetKey || '_'] || []).push(p);
    rows = Object.entries(groups).map(([k, ps]) => ({ id: k, name: k === '_' ? 'Sokağı bilinmeyen' : (st?.byKey.get(k)?.name || ps[0].addrStreet || k), s: E.statsOf(ps), area: E.areaData('st:' + mah.id + ':' + k), go: () => setStreet(k) }));
  }
  rows.sort((a, b) => b.s.total - a.s.total || a.name.localeCompare(b.name, 'tr'));
  const areaKey = street ? 'st:' + mah.id + ':' + street : mah ? 'mah:' + mah.id : dist ? 'ilce:' + dist.id : null;
  const areaName = street ? rows.find((r) => r.id === street)?.name : mah?.name || dist?.name;
  const area = areaKey ? E.areaData(areaKey) : {};
  const levelName = { il: 'İlçe', ilce: 'Mahalle', mahalle: 'Cadde / Sokak' }[level];

  const onPick = (ll) => {
    setPick(false);
    const name = window.prompt('Haritada olmayan işletmenin adı:'); if (!name) return;
    E.addManual({ name, lat: ll.lat, lng: ll.lng, by: me });
  };

  return (
    <div className="space-y-4">
      <Help>
        <b>Nasıl kullanılır?</b> Haritada veya tablodaki bir <b>ilçeye</b> tıklayın; o ilçenin <b>mahalleleri</b> ve işletme sayıları gelir.
        Bir mahalleye tıklayın; <b>cadde ve sokaklar</b> ile her birindeki kafe-restoran sayısı görünür. Noktalara tıklayarak işletmenin ziyaret sonucunu girebilirsiniz.
        Her bölgeye "çalışılacak gün" atayarak hangi gün nereye gidileceğini takip edin.
      </Help>

      {/* yol (breadcrumb) */}
      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        <button onClick={goIl} className={`font-semibold ${dist ? 'text-blue-600 hover:underline' : 'text-slate-900'}`}>Samsun</button>
        {dist && <><ChevronRight className="w-4 h-4 text-slate-400" /><button onClick={() => goDist(dist)} className={`font-semibold ${mah ? 'text-blue-600 hover:underline' : 'text-slate-900'}`}>{dist.name}</button></>}
        {mah && <><ChevronRight className="w-4 h-4 text-slate-400" /><button onClick={() => setStreet('')} className={`font-semibold ${street ? 'text-blue-600 hover:underline' : 'text-slate-900'}`}>{mah.name}</button></>}
        {street && <><ChevronRight className="w-4 h-4 text-slate-400" /><span className="font-semibold text-slate-900">{areaName}</span></>}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <Kpi label="Kafe / restoran" value={s.total.toLocaleString('tr-TR')} />
        <Kpi label="Ziyaret edilen" value={s.visited} tone="amber" />
        <Kpi label="Satış" value={s.sale} tone="green" />
        <Kpi label="Planlanan" value={s.planned} tone="blue" />
        <Kpi label="Tamamlanma" value={'%' + s.cov} />
      </div>
      {err && <div className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{err}</div>}

      <div className="grid lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2 justify-between">
            <div className="flex bg-slate-100 border border-slate-200 rounded-xl p-1 text-xs font-semibold">
              <button onClick={() => setMetric('count')} className={`px-3 py-1.5 rounded-lg ${metric === 'count' ? 'bg-white shadow-xs text-blue-700' : 'text-slate-600'}`}>Renk: işletme sayısı</button>
              <button onClick={() => setMetric('coverage')} className={`px-3 py-1.5 rounded-lg ${metric === 'coverage' ? 'bg-white shadow-xs text-blue-700' : 'text-slate-600'}`}>Renk: gezilme oranı</button>
            </div>
            <button onClick={() => E.setShowExcluded(!E.S.showExcluded)} className={`text-xs font-semibold px-3 py-2 rounded-xl border ${E.S.showExcluded ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-white border-slate-200 text-slate-600'}`}>
              {E.S.showExcluded ? 'Zincir & kamu gösteriliyor' : `Zincir & kamu gizli (${E.excludedCount()})`}
            </button>
            <button onClick={() => setPick(!pick)} className={`text-xs font-semibold px-3 py-2 rounded-xl border flex items-center gap-1 ${pick ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-200 text-slate-700'}`}>
              <Plus className="w-3.5 h-3.5" />{pick ? 'Haritada yerine tıklayın…' : 'Haritada olmayan işletme ekle'}
            </button>
          </div>
          <FieldMap v={v} dist={dist} mah={mah} street={street} metric={metric} onDistrict={goDist} onMah={goMah} onStreet={setStreet} onPoi={openPoi} pickMode={pick} onPick={onPick} />
          <Legend />
        </div>

        <div className="lg:col-span-2 space-y-3">
          {areaKey && (
            <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-xs">
              <div className="text-xs font-semibold text-slate-500 uppercase mb-2">“{areaName}” ne zaman çalışılacak?</div>
              <div className="flex flex-wrap items-center gap-3">
                <input type="date" value={area.plannedDate || ''} onChange={(e) => E.setArea(areaKey, { name: areaName, distName: dist?.name, mahName: mah?.name, plannedDate: e.target.value })}
                  className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm" />
                <label className="flex items-center gap-1.5 text-sm text-slate-700">
                  <input type="checkbox" checked={!!area.done} onChange={(e) => E.setArea(areaKey, { name: areaName, distName: dist?.name, mahName: mah?.name, done: e.target.checked })} />Bu bölge bitti
                </label>
              </div>
            </div>
          )}

          {!street && (
            <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 flex justify-between">
                <span>{rows.length} {levelName.toLowerCase()}</span><span>tıklayın → detay</span>
              </div>
              {level === 'ilce' && !E.S.mahByDist.has(dist.id) && <div className="p-4 text-sm text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Mahalleler yükleniyor…</div>}
              <div className="max-h-[470px] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="text-[11px] text-slate-500 uppercase sticky top-0 bg-white">
                    <tr><th className="text-left px-3 py-2">{levelName}</th><th className="px-2">İşletme</th><th className="px-2">Gidilen</th><th className="px-2">Satış</th><th className="px-3 text-left">Gün</th></tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id} onClick={r.go} className="border-t border-slate-100 hover:bg-blue-50/50 cursor-pointer">
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-800 flex items-center gap-1.5">{r.name}{(r.area.done || (r.s.total > 0 && r.s.visited === r.s.total)) && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}</div>
                          <div className="mt-1 w-full max-w-[160px]"><Progress s={r.s} /></div>
                        </td>
                        <td className="text-center font-bold text-slate-900">{r.s.total}</td>
                        <td className="text-center text-amber-700">{r.s.visited}</td>
                        <td className="text-center text-emerald-700">{r.s.sale}</td>
                        <td className="px-3 text-xs text-blue-700 whitespace-nowrap">{r.area.plannedDate ? new Date(r.area.plannedDate + 'T12:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {(level === 'mahalle') && (
            <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 flex justify-between">
                <span>{street ? areaName : 'Mahalledeki tüm işletmeler'} · {streetPois.filter(E.visible).length}</span>
                {street && <button onClick={() => setStreet('')} className="text-blue-600">tüm sokaklar</button>}
              </div>
              <div className="max-h-[420px] overflow-auto divide-y divide-slate-100">
                {streetPois.filter(E.visible).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'tr')).map((p) => (
                  <button key={p.id} onClick={() => openPoi(p)} className="w-full text-left px-3 py-2 hover:bg-blue-50/50 flex items-center justify-between gap-2">
                    <div className="min-w-0"><div className="font-semibold text-sm text-slate-800 truncate">{p.name || '(isimsiz)'}</div><div className="text-[11px] text-slate-500">{E.CATS[p.cat]}{!street && E.streetName(p) ? ' · ' + E.streetName(p) : ''}</div></div>
                    {E.excluded(p) ? <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full border bg-rose-50 text-rose-700 border-rose-200 whitespace-nowrap">Hedef dışı</span> : <StatusBadge st={E.statusOf(p.id)} />}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ 2. GÜNLÜK PLAN
function PlanView({ v, me, teamMembers, openPoi }) {
  const [date, setDate] = useState(E.todayStr(1));
  const [startTime, setStartTime] = useState('09:30');
  const [visitMin, setVisitMin] = useState(15);
  const [scope, setScope] = useState('all');
  const [scopeDist, setScopeDist] = useState('');
  const [maxKm, setMaxKm] = useState(25);
  const [opts, setOpts] = useState({ revisit: false, noChains: true, noUnnamed: true });
  const [start, setStart] = useState(() => JSON.parse(localStorage.getItem('saha_start2') || 'null') || E.DEFAULT_START);
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pick, setPick] = useState(false);
  const staff = E.staffList();
  const sum = staff.reduce((a, b) => a + Number(b.quota || 0), 0);
  const savedForDate = E.recsOf('plan').filter((r) => r.data.date === date);

  const updStaff = (i, patch) => E.saveStaff(staff.map((s, j) => (j === i ? { ...s, ...patch } : patch.driver ? { ...s, driver: false } : s)));
  const run = async () => {
    setErr(''); setBusy(true); setPlan(null);
    await new Promise((r) => setTimeout(r, 30));
    try {
      const p = E.buildPlan({ date, startTime, visitMin: Number(visitMin) || 15, maxKm: Number(maxKm) || 25, start, staff, ...opts, distId: scope === 'district' ? scopeDist : '' });
      await E.enrichPlan(p);
      setPlan(p);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const P = plan?.persons || [];
  const pt = E.planPoi;
  const drv = plan ? P[plan.driverIdx] : null;
  const park = plan ? pt(plan.parkId) : null;

  return (
    <div className="space-y-4">
      <Help>
        Sistem, <b>henüz gidilmemiş</b> kafe ve restoranlar arasından <b>en küçük alana sığan {sum} işletmeyi</b> bulur ve ekibe kotalarına göre böler.
        Araç önce personelleri kendi bölgelerinin başına bırakır, araç kullanan kişi aracı park edip kendi turunu yürür, sonra herkesi bitiş noktalarından toplar.
        Planı <b>kaydettiğinizde</b> bu işletmeler “Planlandı” olur; ertesi günün planı otomatik olarak yeni bir bölge seçer.
      </Help>

      <div className="grid lg:grid-cols-5 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1"><span className="text-xs font-semibold text-slate-500">Hangi gün?</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full border border-slate-200 rounded-lg px-2 py-1.5" /></label>
            <label className="space-y-1"><span className="text-xs font-semibold text-slate-500">Çıkış saati</span><input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="w-full border border-slate-200 rounded-lg px-2 py-1.5" /></label>
          </div>
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-500">Nereden çıkılacak?</span>
            <div className="flex gap-2 items-center">
              <span className="flex-1 border border-slate-200 rounded-lg px-2 py-1.5 bg-slate-50 truncate">🏁 {start.label}</span>
              <button onClick={() => setPick(!pick)} className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${pick ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200'}`}>{pick ? 'Haritaya tıklayın' : 'Haritadan seç'}</button>
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-500">Nerede çalışılsın?</span>
            <select value={scope} onChange={(e) => setScope(e.target.value)} className="w-full border border-slate-200 rounded-lg px-2 py-1.5">
              <option value="all">Sistem en iyi yeri seçsin (tüm Samsun)</option>
              <option value="district">Belirli bir ilçe içinde</option>
            </select>
            {scope === 'all' && <div className="flex items-center gap-2 text-xs text-slate-500">Başlangıca en fazla <input type="number" value={maxKm} onChange={(e) => setMaxKm(e.target.value)} className="w-16 border border-slate-200 rounded px-1.5 py-1" /> km araç mesafesi</div>}
            {scope === 'district' && (
              <select value={scopeDist} onChange={(e) => setScopeDist(e.target.value)} className="w-full border border-slate-200 rounded-lg px-2 py-1.5">
                <option value="">— ilçe seçin —</option>
                {E.S.districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">İşletme başına sunum süresi <input type="number" value={visitMin} onChange={(e) => setVisitMin(e.target.value)} className="w-16 border border-slate-200 rounded px-1.5 py-1" /> dk</div>
          <div className="space-y-1 text-xs text-slate-600">
            <p className="text-slate-500">⛔ Zincir/franchise markalar (Kolombiya, Kahve Dünyası, Simit Sarayı vb.), belediye ve kurum işletmeleri otomatik olarak plana alınmaz.</p>
            <label className="flex items-center gap-2"><input type="checkbox" checked={opts.noUnnamed} onChange={(e) => setOpts({ ...opts, noUnnamed: e.target.checked })} />İsmi olmayan kayıtları dahil etme</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={opts.revisit} onChange={(e) => setOpts({ ...opts, revisit: e.target.checked })} />“Tekrar gidilecek” işletmeleri de dahil et</label>
          </div>

          <div className="border-t border-slate-100 pt-3 space-y-2">
            <div className="text-xs font-semibold text-slate-500">Ekip ve günlük ziyaret hedefi</div>
            <datalist id="saha-team">{teamMembers.map((m) => <option key={m.id} value={m.name} />)}</datalist>
            {staff.map((s, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full shrink-0" style={{ background: E.PERSON_COLORS[i % 6] }} />
                <input list="saha-team" value={s.name} onChange={(e) => updStaff(i, { name: e.target.value })} className="flex-1 min-w-0 border border-slate-200 rounded-lg px-2 py-1.5" />
                <input type="number" min="0" value={s.quota} onChange={(e) => updStaff(i, { quota: Math.max(0, Number(e.target.value) || 0) })} className="w-14 border border-slate-200 rounded-lg px-1.5 py-1.5" title="Ziyaret hedefi" />
                <label className="flex items-center gap-1 text-xs text-slate-600 whitespace-nowrap" title="Aracı kullanan kişi"><input type="radio" checked={!!s.driver} onChange={() => updStaff(i, { driver: true })} /><Car className="w-3.5 h-3.5" /></label>
                <button onClick={() => staff.length > 1 && E.saveStaff(staff.filter((_, j) => j !== i).map((x, j, arr) => (arr.some((y) => y.driver) ? x : { ...x, driver: j === arr.length - 1 })))} className="text-slate-400 hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}
            <div className="flex justify-between items-center text-xs">
              <button onClick={() => E.saveStaff(staff.concat([{ name: 'Yeni personel', quota: 10, driver: false }]))} className="text-blue-600 font-semibold flex items-center gap-1"><Plus className="w-3.5 h-3.5" />Personel ekle</button>
              <span className="text-slate-500">Toplam hedef: <b className="text-slate-900">{sum} ziyaret</b> · <Car className="w-3.5 h-3.5 inline" /> = aracı kullanan</span>
            </div>
          </div>
          <button disabled={busy || !E.S.ready} onClick={run} className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold flex items-center justify-center gap-2 disabled:opacity-60">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Route className="w-4 h-4" />}En verimli bölgeyi bul ve rotayı oluştur
          </button>
          {err && <div className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{err}</div>}
          {savedForDate.length > 0 && (
            <div className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-3 py-2 space-y-1">
              <div className="font-semibold">Bu gün için kayıtlı {savedForDate.length} plan var:</div>
              {savedForDate.map((r) => (
                <div key={r.id} className="flex justify-between items-center gap-2">
                  <span>{r.data.total} ziyaret · {E.mahSummary(r.data.persons.flatMap((x) => x.ids)).slice(0, 60)}</span>
                  <span className="flex gap-2 shrink-0"><button className="text-blue-700 font-semibold" onClick={() => setPlan(r.data)}>Göster</button><button className="text-rose-700 font-semibold" onClick={() => window.confirm('Plan silinsin mi? İşletmeler tekrar "Gidilmedi" olur.') && E.deletePlan(r.id)}>Sil</button></span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-3 space-y-3">
          <FieldMap v={v} mode="plan" plan={plan} start={start} onPoi={openPoi} pickMode={pick}
            onPick={(ll) => { setPick(false); const s2 = { lat: ll.lat, lng: ll.lng, label: window.prompt('Bu noktanın adı (ör. Ofis)', 'Atakum') || 'Başlangıç' }; setStart(s2); localStorage.setItem('saha_start2', JSON.stringify(s2)); }} height={plan ? 460 : 640} />
          {plan && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
              <div className="flex flex-wrap justify-between gap-2 items-start">
                <div>
                  <h3 className="font-extrabold text-slate-900 text-lg">{E.fmtDate(plan.date)} · {plan.total} ziyaret</h3>
                  <p className="text-sm text-slate-600">Bölge: <b>{E.mahSummary(P.flatMap((x) => x.ids))}</b></p>
                  <p className="text-xs text-slate-500">Alan ≈ {plan.areaKm2.toFixed(2)} km² · araç toplam ≈ {plan.driveKm.toFixed(1)} km · tahmini dönüş {E.fmtTime(plan.homeT)}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => { E.savePlan(plan, me); setPlan({ ...plan }); window.alert('Plan kaydedildi. Ekip “Sahada” sekmesinden kendi listesini görebilir.'); }} className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold flex items-center gap-1.5"><Save className="w-4 h-4" />Planı kaydet</button>
                  <button onClick={() => window.print()} className="px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold flex items-center gap-1.5"><Printer className="w-4 h-4" />Yazdır</button>
                </div>
              </div>
              <ol className="mt-3 text-sm space-y-1.5 border-l-2 border-slate-200 pl-4">
                <li><b>{E.fmtTime(plan.t0)}</b> — {plan.start.label}'dan araçla çıkış</li>
                {plan.dropOrder.map((k) => <li key={'d' + k}><b>{E.fmtTime(P[k].startT)}</b> — <span style={{ color: P[k].color }} className="font-semibold">{P[k].name}</span> bırakılır: {E.placeName(pt(P[k].ids[0]))}</li>)}
                <li><b>{E.fmtTime(drv.startT)}</b> — <span style={{ color: drv.color }} className="font-semibold">{drv.name}</span> aracı park eder: {E.placeName(park)} ve kendi turuna başlar</li>
                <li><b>{E.fmtTime(drv.endT)}</b> — {drv.name} turunu bitirip araca döner</li>
                {plan.pickOrder.map((k) => <li key={'p' + k}><b>{E.fmtTime(P[k].pickT)}</b> — <span style={{ color: P[k].color }} className="font-semibold">{P[k].name}</span> alınır: {E.placeName(pt(P[k].ids[P[k].ids.length - 1]))}</li>)}
                <li><b>{E.fmtTime(plan.homeT)}</b> — {plan.start.label}'a dönüş</li>
              </ol>
              <div className="flex flex-wrap gap-2 mt-3">
                <a target="_blank" rel="noreferrer" href={E.gmapsDir([plan.start, ...plan.dropOrder.map((k) => pt(P[k].ids[0])), park], 'driving')} className="px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold flex items-center gap-1.5"><Car className="w-4 h-4" />Araç: bırakma rotası</a>
                <a target="_blank" rel="noreferrer" href={E.gmapsDir([park, ...plan.pickOrder.map((k) => pt(P[k].ids[P[k].ids.length - 1])), plan.start], 'driving')} className="px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold flex items-center gap-1.5"><Car className="w-4 h-4" />Araç: toplama rotası</a>
              </div>
            </div>
          )}
        </div>
      </div>

      {plan && (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
          {P.map((pr, k) => {
            const pts = pr.ids.map(pt).filter(Boolean);
            return (
              <div key={k} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs" style={{ borderTop: `4px solid ${pr.color}` }}>
                <div className="flex justify-between items-baseline"><h4 className="font-bold text-slate-900">{pr.name} {pr.isDriver && '🚗'}</h4><span className="text-sm font-bold" style={{ color: pr.color }}>{pts.length} ziyaret</span></div>
                <p className="text-xs text-slate-500">{E.mahSummary(pr.ids)} · <Footprints className="w-3 h-3 inline" /> ≈ {pr.walkKm.toFixed(1)} km · {E.fmtTime(pr.startT)} → {E.fmtTime(pr.endT)}</p>
                <ol className="mt-2 text-sm space-y-1 list-decimal pl-5">
                  {pts.map((p) => <li key={p.id}><button onClick={() => openPoi(p)} className="text-left hover:text-blue-700"><span className="font-medium">{p.name}</span> <span className="text-xs text-slate-400">{E.streetName(p)}</span></button></li>)}
                </ol>
                <div className="flex flex-wrap gap-2 mt-3">
                  {E.walkLinks(pts, pr.isDriver).map((l, i) => <a key={i} target="_blank" rel="noreferrer" href={l.url} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold flex items-center gap-1"><Footprints className="w-3.5 h-3.5" />Rota {l.label}</a>)}
                  <button onClick={() => E.spokeCsv(pts, `${plan.date}-${pr.name}`)} className="px-2.5 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-semibold flex items-center gap-1"><Route className="w-3.5 h-3.5" />Spoke için indir (CSV)</button>
                  <a target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(E.personPlanText(plan, pr))}`} className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-1"><MessageCircle className="w-3.5 h-3.5" />WhatsApp</a>
                  <button onClick={() => navigator.clipboard?.writeText(E.personPlanText(plan, pr))} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold flex items-center gap-1"><Copy className="w-3.5 h-3.5" />Kopyala</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ 3. SAHADA (personel ekranı)
function FieldDayView({ v, me, openPoi }) {
  const plans = E.recsOf('plan');
  const dates = [...new Set(plans.map((r) => r.data.date))].sort();
  const [date, setDate] = useState(() => (dates.includes(E.todayStr()) ? E.todayStr() : dates.filter((d) => d >= E.todayStr())[0] || E.todayStr()));
  const dayPlans = plans.filter((r) => r.data.date === date);
  const people = [...new Set(dayPlans.flatMap((r) => r.data.persons.map((p) => p.name)))];
  const [who, setWho] = useState(me);
  const person = people.includes(who) ? who : people[0];
  const entries = dayPlans.flatMap((r) => r.data.persons.filter((p) => p.name === person).map((pr) => ({ plan: r.data, pr })));
  const ids = entries.flatMap((e) => e.pr.ids);
  const pts = ids.map(E.planPoi).filter(Boolean);
  const done = pts.filter((p) => E.STATUS[E.statusOf(p.id)].visited).length;
  const sales = pts.filter((p) => E.statusOf(p.id) === 'satis').length;
  const quick = ['ziyaret', 'satis', 'tekrar', 'red', 'kapali'];
  const next = pts.find((p) => !E.STATUS[E.statusOf(p.id)].visited);

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <Help>Bu ekran sahadaki personel içindir. Telefondan açın, kendi adınızı seçin; sıradaki işletmeye gidin, sunumdan sonra sonucu <b>tek dokunuşla</b> işaretleyin. Herkesin girdiği sonuç anında yöneticiye ve haritaya yansır.</Help>
      <div className="flex flex-wrap gap-2">
        <select value={date} onChange={(e) => setDate(e.target.value)} className="border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white">
          {(dates.includes(date) ? dates : dates.concat([date]).sort()).map((d) => <option key={d} value={d}>{E.fmtDate(d)}{d === E.todayStr() ? ' (bugün)' : ''}</option>)}
        </select>
        <select value={person || ''} onChange={(e) => setWho(e.target.value)} className="border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white flex-1">
          {people.length ? people.map((n) => <option key={n}>{n}</option>) : <option value="">Bu gün için plan yok</option>}
        </select>
      </div>
      {!entries.length ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-slate-500 text-sm">Bu tarih için kaydedilmiş bir plan yok. Yönetici “Günlük Plan” sekmesinden plan oluşturup kaydettiğinde burada görünür.</div>
      ) : (
        <>
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="flex justify-between items-baseline"><b className="text-slate-900">{person}</b><span className="text-sm text-slate-600"><b className="text-slate-900">{done}</b>/{pts.length} tamamlandı · <b className="text-emerald-700">{sales}</b> satış</span></div>
            <div className="h-2.5 bg-slate-100 rounded-full mt-2 overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${E.pct(done, pts.length)}%` }} /></div>
            {entries.map(({ plan, pr }, i) => (
              <p key={i} className="text-xs text-slate-500 mt-2">
                {pr.isDriver ? <>🅿️ Park: {E.placeName(E.planPoi(plan.parkId))} · tur bitişi ~{E.fmtTime(pr.endT)}, sonra ekibi topla</> : <>⬇️ Bırakılış ~{E.fmtTime(pr.startT)} · ⬆️ Toplanma ~{E.fmtTime(pr.pickT)} ({E.placeName(E.planPoi(pr.ids[pr.ids.length - 1]))})</>}
              </p>
            ))}
            <details className="mt-3 text-xs">
              <summary className="cursor-pointer font-semibold text-slate-600">Tüm rotayı açma seçenekleri (Google Maps parça parça / Spoke)</summary>
              <div className="flex flex-wrap gap-2 mt-2">
                {E.walkLinks(pts, entries[0].pr.isDriver).map((l, i) => <a key={i} target="_blank" rel="noreferrer" href={l.url} className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold flex items-center gap-1"><Footprints className="w-3.5 h-3.5" />Google Maps: {l.label}</a>)}
                <button onClick={() => E.spokeCsv(pts, `${date}-${person}`)} className="px-2.5 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 font-semibold flex items-center gap-1"><Route className="w-3.5 h-3.5" />Spoke için indir (CSV)</button>
                <button onClick={() => { navigator.clipboard?.writeText(E.coordList(pts)); window.alert('Liste kopyalandı'); }} className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold flex items-center gap-1"><Copy className="w-3.5 h-3.5" />Konum listesini kopyala</button>
              </div>
            </details>
          </div>

          {next ? (
            <div className="rounded-2xl p-4 text-white shadow-md" style={{ background: `linear-gradient(135deg, ${entries[0].pr.color}, #0f172a)` }}>
              <div className="text-xs font-semibold uppercase opacity-80">Sıradaki durak · {pts.indexOf(next) + 1}/{pts.length}</div>
              <div className="text-xl font-extrabold mt-1">{next.name}</div>
              <div className="text-sm opacity-80">{[E.CATS[next.cat], E.streetName(next), E.mahName(next)].filter(Boolean).join(' · ')}</div>
              <a target="_blank" rel="noreferrer" href={E.navLink(next)} className="mt-3 w-full py-3 rounded-xl bg-white text-slate-900 font-bold flex items-center justify-center gap-2"><Navigation className="w-5 h-5" />Google Maps'te aç ve git</a>
              <div className="text-xs opacity-80 mt-3 mb-1.5">Sunumdan sonra sonucu işaretleyin, sıradaki durak otomatik gelir:</div>
              <div className="grid grid-cols-2 gap-1.5">
                {quick.map((k) => <button key={k} onClick={() => E.setStatus(next.id, k, { by: person })} className="py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-sm font-semibold">{E.STATUS[k].label}</button>)}
                <button onClick={() => openPoi(next)} className="py-2.5 rounded-xl bg-white/15 border border-white/20 text-sm font-semibold">Not ekle</button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl p-4 bg-emerald-600 text-white font-bold text-center">🎉 Tüm duraklar tamamlandı! {entries[0].pr.isDriver ? 'Araca dönüp ekibi toplayın.' : 'Toplanma noktasına geçin.'}</div>
          )}
          <div className="space-y-2">
            {pts.map((p, i) => {
              const st = E.statusOf(p.id); const isDone = E.STATUS[st].visited;
              return (
                <div key={p.id} className={`bg-white border rounded-2xl p-3 shadow-xs ${isDone ? 'border-emerald-200 bg-emerald-50/30' : 'border-slate-200'}`}>
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-sm shrink-0" style={{ background: isDone ? E.STATUS[st].c : entries[0].pr.color }}>{isDone ? '✓' : i + 1}</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between gap-2"><button onClick={() => openPoi(p)} className="font-bold text-slate-900 text-left truncate">{p.name}</button><StatusBadge st={st} /></div>
                      <div className="text-xs text-slate-500">{[E.CATS[p.cat], E.streetName(p), E.mahName(p)].filter(Boolean).join(' · ')}</div>
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {quick.map((k) => (
                          <button key={k} onClick={() => E.setStatus(p.id, k, { by: person })} className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border ${st === k ? E.STATUS[k].cls + ' ring-1' : 'border-slate-200 text-slate-600'}`}>{E.STATUS[k].label}</button>
                        ))}
                        <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=walking`} className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 text-blue-700 flex items-center gap-1"><Navigation className="w-3 h-3" />Git</a>
                        <button onClick={() => openPoi(p)} className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600">Not ekle</button>
                      </div>
                      {E.bizData(p.id).note && <div className="text-xs text-slate-600 mt-1.5 italic">“{E.bizData(p.id).note}”</div>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ 4. İLERLEME
function ProgressView({ v }) {
  const all = [...E.S.pois.values()].filter((p) => p.distId);
  const s = E.statsOf(all);
  const plans = E.recsOf('plan').sort((a, b) => b.data.date.localeCompare(a.data.date));
  const areas = E.recsOf('area').filter((r) => r.data.plannedDate).sort((a, b) => a.data.plannedDate.localeCompare(b.data.plannedDate));
  const rows = E.S.districts.map((d) => ({ d, s: E.statsOf(all.filter((p) => p.distId === d.id)), a: E.areaData('ilce:' + d.id) })).sort((a, b) => b.s.total - a.s.total);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <Kpi label="Samsun'daki kafe/restoran" value={s.total.toLocaleString('tr-TR')} />
        <Kpi label="Ziyaret edilen" value={s.visited} tone="amber" />
        <Kpi label="Satış" value={s.sale} tone="green" />
        <Kpi label="Satış oranı" value={'%' + E.pct(s.sale, s.visited)} tone="green" />
        <Kpi label="Samsun tamamlanma" value={'%' + s.cov} />
      </div>
      <ProgressMap v={v} />
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 font-semibold text-sm text-slate-700">İlçelere göre ilerleme</div>
          <table className="w-full text-sm">
            <thead className="text-[11px] text-slate-500 uppercase"><tr><th className="text-left px-4 py-2">İlçe</th><th>İşletme</th><th>Gidilen</th><th>Satış</th><th className="text-left px-3">İlerleme</th></tr></thead>
            <tbody>
              {rows.map(({ d, s: x }) => (
                <tr key={d.id} className="border-t border-slate-100">
                  <td className="px-4 py-2 font-semibold text-slate-800">{d.name}</td><td className="text-center font-bold">{x.total}</td><td className="text-center text-amber-700">{x.visited}</td><td className="text-center text-emerald-700">{x.sale}</td>
                  <td className="px-3 w-32"><Progress s={x} /><div className="text-[10px] text-slate-500 mt-0.5">%{x.cov}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 font-semibold text-sm text-slate-700">Günlük planlar ve sonuçları</div>
            {!plans.length && <p className="p-4 text-sm text-slate-500">Henüz kaydedilmiş plan yok.</p>}
            <div className="divide-y divide-slate-100">
              {plans.map((r) => {
                const ids = r.data.persons.flatMap((x) => x.ids);
                const dn = ids.filter((id) => E.STATUS[E.statusOf(id)].visited).length, sl = ids.filter((id) => E.statusOf(id) === 'satis').length;
                return (
                  <div key={r.id} className="px-4 py-3">
                    <div className="flex justify-between"><b className="text-slate-800">{E.fmtDate(r.data.date)}</b><span className="text-sm"><b>{dn}</b>/{ids.length} gidildi · <b className="text-emerald-700">{sl}</b> satış</span></div>
                    <div className="text-xs text-slate-500 mt-0.5">{E.mahSummary(ids)}</div>
                    <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-x-3">{r.data.persons.map((pr) => { const d2 = pr.ids.filter((id) => E.STATUS[E.statusOf(id)].visited).length; return <span key={pr.name}><span className="inline-block w-2 h-2 rounded-full mr-1" style={{ background: pr.color }} />{pr.name}: {d2}/{pr.ids.length}</span>; })}</div>
                    <div className="h-1.5 bg-slate-100 rounded-full mt-2 overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${E.pct(dn, ids.length)}%` }} /></div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 font-semibold text-sm text-slate-700">Bölge takvimi (hangi gün nereye)</div>
            {!areas.length && <p className="p-4 text-sm text-slate-500">“Bölgeler” sekmesinde bir mahalleye gün atadığınızda burada listelenir.</p>}
            <div className="divide-y divide-slate-100">
              {areas.map((r) => (
                <div key={r.id} className="px-4 py-2 flex justify-between text-sm">
                  <span><b className="text-slate-800">{r.data.name}</b> <span className="text-xs text-slate-500">{[r.data.mahName !== r.data.name ? r.data.mahName : '', r.data.distName].filter(Boolean).join(' · ')}</span></span>
                  <span className="text-blue-700 text-xs font-semibold whitespace-nowrap">{E.fmtDate(r.data.plannedDate)} {r.data.done && '✓'}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ ana bileşen
const TABS = [
  { id: 'regions', label: 'Bölgeler', desc: 'İlçe › mahalle › sokak, kaç işletme var, ne kadarını gezdik', icon: MapIcon, color: 'text-blue-600' },
  { id: 'plan', label: 'Günlük Plan', desc: 'Ekip için en verimli bölge ve araç rotası', icon: Route, color: 'text-indigo-600' },
  { id: 'field', label: 'Sahada', desc: 'Personel ziyaret sonucunu girer', icon: ClipboardCheck, color: 'text-emerald-600' },
  { id: 'progress', label: 'İlerleme', desc: 'Günlük sonuçlar ve Samsun geneli', icon: BarChart3, color: 'text-amber-600' }
];

export default function FieldVisits({ authUser, teamMembers = [] }) {
  const v = useSaha();
  const [tab, setTab] = useState(() => (authUser?.is_manager ? 'regions' : 'field'));
  const [poi, setPoi] = useState(null);
  const me = authUser?.name || '';
  useEffect(() => { E.boot(); }, []);
  const S = E.S;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">Saha Ziyaret · Samsun</h2>
          <p className="text-sm text-slate-500">Kafe & restoranlara sosyal medya yönetimi ve QR menü sunumu için bölge takibi ve günlük rota</p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className={`px-2 py-1 rounded-full border font-semibold ${S.syncState === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : S.syncState === 'err' ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-slate-50 border-slate-200 text-slate-500'}`}>
            {S.syncState === 'ok' ? 'Ekip senkronize ✓' : S.syncState === 'err' ? 'Senkron hatası' : 'Bağlanıyor…'}
          </span>
          <span className="px-2 py-1 rounded-full border border-slate-200 bg-white text-slate-500 font-mono" title="Yayındaki sürüm">v {typeof __SAHA_BUILD__ !== 'undefined' ? __SAHA_BUILD__ : '-'}</span>
          <button onClick={() => window.confirm('Harita verisi yeniden indirilsin mi? Ziyaret kayıtları silinmez.') && E.boot(true)} className="px-2 py-1 rounded-full border border-slate-200 bg-white text-slate-600 flex items-center gap-1"><RefreshCw className="w-3 h-3" />Veriyi yenile</button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {TABS.map((t, i) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`text-left p-3 rounded-2xl border transition ${tab === t.id ? 'bg-white border-blue-300 shadow-sm ring-2 ring-blue-100' : 'bg-white/60 border-slate-200 hover:bg-white'}`}>
            <div className="flex items-center gap-2 font-bold text-slate-900 text-sm"><t.icon className={`w-4 h-4 ${t.color}`} />{i + 1}. {t.label}</div>
            <div className="text-[11px] text-slate-500 mt-0.5 hidden sm:block">{t.desc}</div>
          </button>
        ))}
      </div>

      {S.loading && <div className="flex items-center gap-2 text-sm text-blue-700 bg-blue-50 border border-blue-200 rounded-xl px-3 py-2"><Loader2 className="w-4 h-4 animate-spin" />{S.loading}… (ilk açılışta 10–30 sn sürebilir, sonra cihazda saklanır)</div>}
      {S.error && (
        <div className="flex items-center gap-2 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
          <AlertTriangle className="w-4 h-4" />{S.error}<button onClick={() => E.boot(true)} className="ml-auto font-semibold underline">Tekrar dene</button>
        </div>
      )}

      {tab === 'regions' && <RegionsView v={v} me={me} openPoi={setPoi} />}
      {tab === 'plan' && <PlanView v={v} me={me} teamMembers={teamMembers} openPoi={setPoi} />}
      {tab === 'field' && <FieldDayView v={v} me={me} openPoi={setPoi} />}
      {tab === 'progress' && <ProgressView v={v} />}

      {poi && <BizModal p={poi} me={me} onClose={() => setPoi(null)} />}
    </div>
  );
}
