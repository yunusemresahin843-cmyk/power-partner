import React, { useCallback, useEffect, useState } from 'react';
import { PhoneCall, Phone, MapPin, Star, Search, Plus, RefreshCw, MessageCircle, Globe, CalendarCheck, X, PhoneOff, Clock, ThumbsDown, Ban, Radar } from 'lucide-react';
import InstagramIcon from './InstagramIcon';
import { getSearchMeta, scanPlaces, getCallPool, logCall, dialProspect, addManualProspect } from '../api';
import {
  Modal, Field, inputCls, btnPrimary, btnGhost, todayTR, addDays, fmtDate, relDay, mapsLink, telLink, whatsappLink,
  instagramLink, safeUrl, errMsg, Spinner, EmptyState, useToast
} from './shared';

const DISTRICT_KEY = 'pm_call_district';
const FILTER_TABS = [
  ['aranacak', 'Aranacaklar'],
  ['sonra', 'Sonra aranacak'],
  ['randevu', 'Randevulu'],
  ['olumsuz', 'İlgilenmeyen'],
  ['hepsi', 'Hepsi']
];
const RESULT_LABELS = { ulasilamadi: 'Ulaşılamadı', tekrar: 'Tekrar aranacak', randevu: 'Randevu alındı', olumsuz: 'İlgilenmiyor', gecersiz: 'Numara geçersiz' };

function phoneKind(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('90') && d.length === 12) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  if (/^5\d{9}$/.test(d)) return 'gsm';
  return d.length >= 7 ? 'sabit' : null;
}

export default function CallScreen({ me }) {
  const [meta, setMeta] = useState(null);
  const [district, setDistrict] = useState(() => localStorage.getItem(DISTRICT_KEY) || '');
  const [category, setCategory] = useState('');
  const [filter, setFilter] = useState('aranacak');
  const [q, setQ] = useState('');
  const [pool, setPool] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [active, setActive] = useState(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [toastNode, notify] = useToast();

  const loadMeta = useCallback(async () => {
    try {
      const m = await getSearchMeta();
      setMeta(m);
      setDistrict(d => (d && (m.districts.includes(d) || m.counts[d]) ? d : m.districts[0] || ''));
    } catch (err) {
      notify(errMsg(err), 'error');
    }
  }, []);
  useEffect(() => { loadMeta(); }, [loadMeta]);

  const loadPool = useCallback(async () => {
    if (!district) return;
    try {
      setPool(await getCallPool({ district, category: category || undefined, filter, q: q || undefined }));
    } catch (err) {
      notify(errMsg(err), 'error');
    }
  }, [district, category, filter, q]);
  useEffect(() => {
    const t = setTimeout(loadPool, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [loadPool, q]);
  useEffect(() => { if (district) localStorage.setItem(DISTRICT_KEY, district); }, [district]);

  const refreshAll = () => { loadPool(); loadMeta(); };

  const scan = async () => {
    const cats = category ? [category] : Object.keys(meta.categories);
    setScanning(true);
    let added = 0;
    try {
      for (const c of cats) {
        const r = await scanPlaces({ district, category: c });
        added += r.added;
      }
      notify(added ? `${district}: ${added} yeni işletme arama listesine eklendi.` : `${district} için yeni işletme çıkmadı, liste güncel.`);
      setFilter('aranacak');
      refreshAll();
    } catch (err) {
      notify(errMsg(err), 'error');
    } finally {
      setScanning(false);
    }
  };

  if (!meta) return <Spinner />;
  const counts = pool?.counts || {};
  const scanKeys = (category ? [category] : Object.keys(meta.categories)).map(c => meta.lastScan[`${district}|${c}`]).filter(Boolean).sort();
  const lastScan = scanKeys[0];
  const districtList = [...new Set([...meta.districts, ...Object.keys(meta.counts).filter(Boolean)])];

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      {toastNode}

      <div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white p-5 shadow-lg shadow-emerald-200">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-white/80 font-medium flex items-center gap-1"><PhoneCall className="w-3.5 h-3.5" />Arama ekranı · {meta.city}</p>
            <h1 className="text-xl font-extrabold mt-0.5">Hangi ilçeyi arıyoruz?</h1>
          </div>
          <div className="text-right">
            <p className="text-2xl font-black leading-none">{meta.myToday.calls}</p>
            <p className="text-[11px] text-white/85">bugün arama</p>
            <p className="text-sm font-bold mt-1">{meta.myToday.appointments} randevu</p>
          </div>
        </div>
        <select value={district} onChange={(e) => { setDistrict(e.target.value); setActive(null); }}
          className="mt-3 w-full px-3 py-3 rounded-xl text-slate-900 font-bold text-base bg-white border-0 focus:ring-4 focus:ring-white/40">
          {districtList.map(d => <option key={d} value={d}>{d}{meta.counts[d] ? ` — ${meta.counts[d].toCall} aranacak` : ''}</option>)}
        </select>
        <div className="flex gap-1.5 mt-2 overflow-x-auto scrollbar-none">
          {[['', 'Tümü'], ...Object.entries(meta.categories)].map(([k, l]) => (
            <button key={k || 'all'} onClick={() => setCategory(k)} className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold ${category === k ? 'bg-white text-emerald-700' : 'bg-white/15 text-white hover:bg-white/25'}`}>{l}</button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 flex flex-wrap items-center gap-2">
        {meta.hasKey ? (
          <button disabled={scanning || !district} onClick={scan} className={btnPrimary + ' !bg-emerald-600 hover:!bg-emerald-700'}>
            {scanning ? <><RefreshCw className="w-4 h-4 animate-spin" />Google taranıyor…</> : <><Radar className="w-4 h-4" />Google Maps'ten tara</>}
          </button>
        ) : (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex-1">Google Maps anahtarı henüz girilmemiş. Yönetici "Ayarlar" ekranından ekleyince tek tuşla tarama açılır. Şimdilik işletmeleri elle ekleyebilirsin.</p>
        )}
        {me?.is_admin && <button onClick={() => setManualOpen(true)} className={btnGhost}><Plus className="w-4 h-4" />Elle ekle</button>}
        {meta.hasKey && <p className="text-[11px] text-slate-400 w-full">{lastScan ? `Son tarama: ${lastScan}` : `${district} henüz taranmadı.`} Tarama {district} içindeki {category ? meta.categories[category].toLocaleLowerCase('tr') : 'kafe, restoran ve bar'} işletmelerini adres, telefon ve puanıyla listeye ekler; daha önce eklenenler tekrar eklenmez.</p>}
      </div>

      <div className="flex gap-1 overflow-x-auto scrollbar-none">
        {FILTER_TABS.map(([k, l]) => (
          <button key={k} onClick={() => { setFilter(k); setActive(null); }} className={`shrink-0 px-3 py-2 rounded-xl text-xs font-semibold border ${filter === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}>
            {l} <span className="opacity-60">{counts[k] ?? ''}</span>
          </button>
        ))}
      </div>
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input className={inputCls + ' pl-9'} placeholder="İşletme adı, adres veya telefon ara…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {!pool ? <Spinner /> : pool.data.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300">
          <EmptyState icon={PhoneCall} title={filter === 'aranacak' ? `${district} için aranacak işletme yok` : 'Bu listede işletme yok'}
            text={filter === 'aranacak' && meta.hasKey ? 'Yukarıdaki "Google Maps\'ten tara" ile ilçedeki mekanları listeye ekle.' : undefined} />
        </div>
      ) : (
        <ul className="space-y-2.5">
          {pool.data.map(p => (
            <PlaceCard key={p.id} p={p} active={active === p.id} onActivate={() => setActive(p.id)} onClose={() => setActive(null)}
              onLogged={(msg) => { setActive(null); notify(msg); refreshAll(); }} notify={notify} />
          ))}
        </ul>
      )}

      {manualOpen && <ManualModal meta={meta} district={district} onClose={() => setManualOpen(false)} onSaved={(msg) => { setManualOpen(false); notify(msg); setFilter('aranacak'); refreshAll(); }} />}
    </div>
  );
}

function PlaceCard({ p, active, onActivate, onClose, onLogged, notify }) {
  const today = todayTR();
  const kind = phoneKind(p.phone);
  const called = Number(p.call_count) > 0;
  return (
    <li className={`bg-white rounded-2xl border shadow-sm p-4 ${active ? 'border-emerald-400 ring-2 ring-emerald-100' : 'border-slate-200'}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold text-slate-900 leading-snug">{p.name}</p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[11px] text-slate-500">
            {p.sector && <span className="font-semibold text-emerald-700">{p.sector}</span>}
            {p.rating && <span className="inline-flex items-center gap-0.5 text-amber-600 font-semibold"><Star className="w-3 h-3 fill-amber-400 text-amber-400" />{Number(p.rating).toFixed(1)} <span className="text-slate-400 font-normal">({p.rating_count || 0})</span></span>}
            {p.district && <span>{p.district}</span>}
          </div>
        </div>
        {called && <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{p.call_count}. arama</span>}
      </div>
      {p.address && <p className="text-xs text-slate-600 mt-1.5 flex gap-1"><MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />{p.address}</p>}
      {p.contact_name && <p className="text-xs text-slate-600 mt-0.5">Yetkili: <b>{p.contact_name}</b></p>}
      {(called || p.next_call_date || p.appointment_date) && (
        <p className="text-[11px] mt-1.5 text-slate-500">
          {called && <>Son: <b>{RESULT_LABELS[p.last_call_result] || '—'}</b> ({p.last_call_at})</>}
          {p.next_call_date && p.status !== 'randevu' && <> · Tekrar ara: <b className={p.next_call_date <= today ? 'text-rose-600' : ''}>{relDay(p.next_call_date, today)}</b></>}
          {p.status === 'randevu' && p.appointment_date && <> · <b className="text-indigo-700">Randevu {fmtDate(p.appointment_date)}{p.appointment_time ? ` ${p.appointment_time}` : ''}</b>{p.appointment_ok ? ' ✓ planlandı' : ' · yönetici onayı bekliyor'}</>}
        </p>
      )}

      <div className="flex flex-wrap gap-1.5 mt-3">
        {p.phone ? (
          <a href={telLink(p.phone)} onClick={() => { onActivate(); dialProspect(p.id).catch(() => {}); }} className="flex-1 min-w-[150px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-base font-extrabold bg-emerald-600 text-white hover:bg-emerald-700 active:scale-[0.98]">
            <Phone className="w-5 h-5" />Ara · {p.phone}
          </a>
        ) : <span className="flex-1 min-w-[150px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold bg-slate-100 text-slate-400"><PhoneOff className="w-4 h-4" />Telefon yok</span>}
        {kind === 'gsm' && <a href={whatsappLink(p.phone)} target="_blank" rel="noreferrer" className="px-3 py-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700" title="WhatsApp"><MessageCircle className="w-5 h-5" /></a>}
        <a href={p.maps_url || mapsLink(`${p.name} ${p.address || p.district || ''}`)} target="_blank" rel="noreferrer" className="px-3 py-3 rounded-xl border border-slate-200 text-slate-600" title="Haritada aç"><MapPin className="w-5 h-5" /></a>
        {p.instagram && <a href={instagramLink(p.instagram)} target="_blank" rel="noreferrer" className="px-3 py-3 rounded-xl border border-pink-200 text-pink-600" title="Instagram"><InstagramIcon className="w-5 h-5" /></a>}
        {p.website && <a href={safeUrl(p.website)} target="_blank" rel="noreferrer" className="px-3 py-3 rounded-xl border border-slate-200 text-slate-600" title="Web sitesi"><Globe className="w-5 h-5" /></a>}
      </div>
      {kind && <p className="text-[10px] text-slate-400 mt-1">{kind === 'gsm' ? 'Cep telefonu (GSM)' : 'Sabit hat'}</p>}

      {active ? <ResultPanel p={p} onClose={onClose} onLogged={onLogged} notify={notify} /> : (
        <button onClick={onActivate} className="mt-2 text-xs font-semibold text-emerald-700 hover:underline">Arama sonucunu gir →</button>
      )}
    </li>
  );
}

function ResultPanel({ p, onClose, onLogged, notify }) {
  const today = todayTR();
  const [mode, setMode] = useState(null);
  const [f, setF] = useState({ next_call_date: addDays(today, 1), appointment_date: addDays(today, 1), appointment_time: '', contact_name: p.contact_name || '', note: '' });
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF(x => ({ ...x, [k]: e.target.value }));

  const send = async (result) => {
    setSaving(true);
    try {
      const res = await logCall(p.id, { result, ...f });
      onLogged(res.message);
    } catch (err) {
      notify(errMsg(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const quick = 'flex flex-col items-center gap-1 py-2.5 rounded-xl border text-[11px] font-bold disabled:opacity-50';
  return (
    <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200 p-3">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-bold text-slate-700">Arama nasıl geçti?</p>
        <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:bg-slate-200" aria-label="Kapat"><X className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
        <button disabled={saving} onClick={() => send('ulasilamadi')} className={`${quick} bg-white border-slate-200 text-slate-700`}><PhoneOff className="w-4 h-4" />Ulaşılamadı</button>
        <button disabled={saving} onClick={() => setMode('tekrar')} className={`${quick} ${mode === 'tekrar' ? 'bg-amber-500 border-amber-500 text-white' : 'bg-white border-amber-200 text-amber-700'}`}><Clock className="w-4 h-4" />Tekrar ara</button>
        <button disabled={saving} onClick={() => setMode('randevu')} className={`${quick} ${mode === 'randevu' ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-indigo-200 text-indigo-700'}`}><CalendarCheck className="w-4 h-4" />Randevu al</button>
        <button disabled={saving} onClick={() => send('olumsuz')} className={`${quick} bg-white border-rose-200 text-rose-600`}><ThumbsDown className="w-4 h-4" />İlgilenmiyor</button>
        <button disabled={saving} onClick={() => send('gecersiz')} className={`${quick} bg-white border-slate-200 text-slate-500`}><Ban className="w-4 h-4" />Numara yanlış</button>
      </div>

      {mode === 'tekrar' && (
        <div className="grid grid-cols-2 gap-2 mt-3">
          <Field label="Ne zaman aranacak?"><input type="date" className={inputCls} min={addDays(today, 1)} value={f.next_call_date} onChange={set('next_call_date')} /></Field>
          <Field label="Yetkili adı"><input className={inputCls} value={f.contact_name} onChange={set('contact_name')} placeholder="Ör. Ahmet Bey" /></Field>
          <Field label="Not" className="col-span-2"><input className={inputCls} value={f.note} onChange={set('note')} placeholder="Ör. Patron hafta sonu dönüyor" /></Field>
          <button disabled={saving} onClick={() => send('tekrar')} className={btnPrimary + ' col-span-2 !bg-amber-500 hover:!bg-amber-600'}>Kaydet</button>
        </div>
      )}
      {mode === 'randevu' && (
        <div className="grid grid-cols-2 gap-2 mt-3">
          <Field label="Randevu tarihi *"><input type="date" className={inputCls} min={today} value={f.appointment_date} onChange={set('appointment_date')} /></Field>
          <Field label="Saat"><input type="time" className={inputCls} value={f.appointment_time} onChange={set('appointment_time')} /></Field>
          <Field label="Görüşülecek kişi" className="col-span-2"><input className={inputCls} value={f.contact_name} onChange={set('contact_name')} placeholder="Ör. İşletme sahibi Mehmet Bey" /></Field>
          <Field label="Not" className="col-span-2"><input className={inputCls} value={f.note} onChange={set('note')} placeholder="Ör. Instagram hesapları yok, ilgili" /></Field>
          <button disabled={saving} onClick={() => send('randevu')} className={btnPrimary + ' col-span-2'}><CalendarCheck className="w-4 h-4" />Randevuyu kaydet</button>
          <p className="col-span-2 text-[11px] text-slate-500">Randevu yöneticinin "Randevular" ekranına düşer; görüşmeye kimin gideceğini o planlar.</p>
        </div>
      )}
    </div>
  );
}

function ManualModal({ meta, district, onClose, onSaved }) {
  const [f, setF] = useState({ name: '', phone: '', district, category: 'kafe', address: '', contact_name: '', instagram: '' });
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF(x => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    setSaving(true);
    try {
      onSaved((await addManualProspect(f)).message);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="İşletmeyi elle ekle" subtitle="Google'da çıkmayan veya yolda gördüğün mekanlar için."
      footer={<><button className={btnGhost} onClick={onClose}>Vazgeç</button><button className={btnPrimary} disabled={saving} onClick={save}>Ekle</button></>}>
      <div className="grid grid-cols-2 gap-3">
        {error && <div className="col-span-2 text-xs bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-2.5">{error}</div>}
        <Field label="İşletme adı *" className="col-span-2"><input className={inputCls} value={f.name} onChange={set('name')} /></Field>
        <Field label="Telefon"><input className={inputCls} type="tel" value={f.phone} onChange={set('phone')} placeholder="05xx xxx xx xx" /></Field>
        <Field label="Tür">
          <select className={inputCls} value={f.category} onChange={set('category')}>
            {Object.entries(meta.categories).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="İlçe">
          <select className={inputCls} value={f.district} onChange={set('district')}>
            {meta.districts.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </Field>
        <Field label="Yetkili"><input className={inputCls} value={f.contact_name} onChange={set('contact_name')} /></Field>
        <Field label="Adres" className="col-span-2"><input className={inputCls} value={f.address} onChange={set('address')} /></Field>
        <Field label="Instagram" className="col-span-2"><input className={inputCls} value={f.instagram} onChange={set('instagram')} placeholder="@kullaniciadi" /></Field>
      </div>
    </Modal>
  );
}
