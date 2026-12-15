import React, { useCallback, useEffect, useState } from 'react';
import { PhoneCall, MapPin, Camera, Check, Undo2, Trash2, Plus, Minus, CalendarCheck } from 'lucide-react';
import { getMyWork, addWorkLog, deleteWorkLog, completeAgencyTask, reopenAgencyTask } from '../api';
import { TypeChip, todayTR, addDays, fmtDate, errMsg, Spinner, inputCls, btnPrimary, useToast } from './shared';

const KIND_UI = {
  arama: { label: 'Arama', icon: PhoneCall, color: 'text-indigo-600 bg-indigo-50' },
  ziyaret: { label: 'Ziyaret', icon: MapPin, color: 'text-rose-600 bg-rose-50' },
  cekim: { label: 'Çekim', icon: Camera, color: 'text-sky-600 bg-sky-50' }
};
const ROLE_KINDS = { pazarlama: ['arama', 'ziyaret'], kameraman: ['cekim'] };
const TASK_KIND = { ziyaret: 'ziyaret', satis: 'ziyaret', cekim: 'cekim' };

// Personel: yaptığı arama / ziyaret / çekimi gün gün işaretler (sabah toplantısı ekranı)
export default function MyWork({ me }) {
  const today = todayTR();
  const kinds = ROLE_KINDS[me.panel_role] || ['arama', 'ziyaret', 'cekim'];
  const [date, setDate] = useState(today);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toastNode, notify] = useToast();

  const load = useCallback(async () => {
    try { setData(await getMyWork(date)); } catch (err) { notify(errMsg(err), 'error'); }
  }, [date]);
  useEffect(() => { setData(null); load(); }, [load]);

  const run = async (fn, okMsg) => {
    setBusy(true);
    try { const r = await fn(); notify(okMsg || r?.message || 'Kaydedildi.'); await load(); } catch (err) { notify(errMsg(err), 'error'); }
    setBusy(false);
  };

  const dayChips = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
  const c = data?.counts;
  const countOf = (k) => (k === 'arama' ? c?.calls : k === 'ziyaret' ? c?.visits : c?.shoots) || 0;
  const tasks = (data?.tasks || []).filter(t => kinds.includes(TASK_KIND[t.type]));

  return (
    <div className="space-y-4 max-w-2xl">
      {toastNode}
      <div>
        <h2 className="text-lg font-extrabold text-slate-900">Günlük Raporum</h2>
        <p className="text-xs text-slate-500">Yaptığın işleri günü seçip işaretle. Sabah toplantısında dünün işlerini girebilirsin.</p>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
        {dayChips.map((d, i) => (
          <button key={d} onClick={() => setDate(d)}
            className={`shrink-0 px-3 py-2 rounded-xl text-xs font-bold border transition ${date === d ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}>
            {i === 0 ? 'Bugün' : i === 1 ? 'Dün' : fmtDate(d, { day: 'numeric', month: 'short', weekday: 'short' })}
          </button>
        ))}
      </div>

      {!data ? <Spinner /> : (
        <>
          <div className={`grid gap-3 ${kinds.length === 1 ? 'grid-cols-1' : kinds.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
            {kinds.map(k => {
              const K = KIND_UI[k];
              return (
                <div key={k} className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${K.color}`}><K.icon className="w-5 h-5" /></div>
                  <div>
                    <div className="text-2xl font-extrabold text-slate-900 leading-none">{countOf(k)}</div>
                    <div className="text-[11px] font-semibold text-slate-500">{K.label}</div>
                  </div>
                </div>
              );
            })}
          </div>
          {kinds.includes('arama') && c.callsPanel > 0 && (
            <p className="text-[11px] text-slate-500 -mt-2">Aramaların {c.callsPanel} tanesi Arama Ekranı'ndan otomatik sayıldı{c.appts ? `, ${c.appts} randevu alındı` : ''}.</p>
          )}

          {tasks.length > 0 && (
            <section className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
              <div className="px-4 py-2.5 text-xs font-bold text-slate-500 uppercase flex items-center gap-1.5"><CalendarCheck className="w-3.5 h-3.5" />Planlı işlerin</div>
              {tasks.map(t => {
                const done = t.status === 'tamamlandi';
                const late = !done && t.due_date < date;
                return (
                  <div key={t.id} className="px-4 py-3 flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <TypeChip type={t.type} />
                        <span className={`font-semibold text-sm ${done ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{t.client_name || t.prospect_name || t.title}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {late ? <span className="text-amber-600 font-semibold">Planlanan: {fmtDate(t.due_date)}</span> : (t.due_time ? `Saat ${t.due_time}` : 'Planlı')}
                        {t.location ? ` · ${t.location}` : ''}
                      </div>
                    </div>
                    {done ? (
                      <button disabled={busy} onClick={() => run(() => reopenAgencyTask(t.id), 'İşaret kaldırıldı.')} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <Check className="w-4 h-4" />Yapıldı<Undo2 className="w-3.5 h-3.5 ml-1 opacity-60" />
                      </button>
                    ) : (
                      <button disabled={busy} onClick={() => run(() => completeAgencyTask(t.id, { work_date: date }), 'Yapıldı olarak işaretlendi.')} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50">
                        <Check className="w-4 h-4" />Yaptım
                      </button>
                    )}
                  </div>
                );
              })}
            </section>
          )}

          <section className="space-y-3">
            {kinds.map(k => <AddForm key={k} kind={k} clients={data.clients} busy={busy}
              onAdd={(payload) => run(() => addWorkLog({ ...payload, kind: k, date }))} />)}
          </section>

          {data.entries.length > 0 && (
            <section className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
              <div className="px-4 py-2.5 text-xs font-bold text-slate-500 uppercase">{date === today ? 'Bugün' : fmtDate(date)} girdiğin kayıtlar</div>
              {data.entries.map(e => {
                const K = KIND_UI[e.kind] || KIND_UI.arama;
                return (
                  <div key={e.id} className="px-4 py-2.5 flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${K.color}`}><K.icon className="w-4 h-4" /></div>
                    <div className="min-w-0 flex-1 text-sm">
                      <div className="font-semibold text-slate-900 truncate">
                        {e.kind === 'arama' ? `${e.qty} arama` : (e.client_name || e.place)}
                      </div>
                      {(e.note || (e.kind === 'arama' && (e.client_name || e.place))) && (
                        <div className="text-[11px] text-slate-500 truncate">{[e.kind === 'arama' ? (e.client_name || e.place) : null, e.note].filter(Boolean).join(' · ')}</div>
                      )}
                    </div>
                    <button disabled={busy} onClick={() => run(() => deleteWorkLog(e.id))} className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="Sil"><Trash2 className="w-4 h-4" /></button>
                  </div>
                );
              })}
            </section>
          )}
        </>
      )}
    </div>
  );
}

function AddForm({ kind, clients, busy, onAdd }) {
  const K = KIND_UI[kind];
  const [qty, setQty] = useState(1);
  const [clientId, setClientId] = useState('');
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    await onAdd({ qty, client_id: clientId || null, place: clientId ? null : place, note });
    setQty(1); setClientId(''); setPlace(''); setNote('');
  };

  return (
    <form onSubmit={submit} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
      <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
        <K.icon className="w-4 h-4" />
        {kind === 'arama' ? 'Arama sayısı ekle' : kind === 'ziyaret' ? 'Ziyaret ekle' : 'Çekim ekle'}
      </div>
      {kind === 'arama' ? (
        <>
          <p className="text-[11px] text-slate-500">Arama Ekranı dışında (kendi telefonundan, listeden) yaptığın aramaları sayı olarak gir.</p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setQty(q => Math.max(1, q - 1))} className="w-11 h-11 rounded-xl border border-slate-200 flex items-center justify-center"><Minus className="w-4 h-4" /></button>
            <input type="number" min="1" max="500" value={qty} onChange={e => setQty(Math.max(1, Number(e.target.value) || 1))} className={`${inputCls} w-20 text-center text-lg font-bold`} />
            <button type="button" onClick={() => setQty(q => Math.min(500, q + 1))} className="w-11 h-11 rounded-xl border border-slate-200 flex items-center justify-center"><Plus className="w-4 h-4" /></button>
            <span className="text-sm font-semibold text-slate-500">arama</span>
          </div>
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="Not (isteğe bağlı): hangi bölge, hangi liste…" className={inputCls} />
        </>
      ) : (
        <>
          <select value={clientId} onChange={e => setClientId(e.target.value)} className={inputCls}>
            <option value="">{kind === 'cekim' ? 'Müşteri seç…' : 'Müşteri seç ya da aşağıya işletme adı yaz…'}</option>
            {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {!clientId && <input value={place} onChange={e => setPlace(e.target.value)} placeholder={kind === 'cekim' ? 'Listede yoksa işletme adı' : 'Aday işletme adı (müşteri değilse)'} className={inputCls} />}
          <input value={note} onChange={e => setNote(e.target.value)} placeholder={kind === 'cekim' ? 'Not (isteğe bağlı): ne çekildi…' : 'Not (isteğe bağlı): kiminle görüşüldü, sonuç…'} className={inputCls} />
        </>
      )}
      <button disabled={busy || (kind !== 'arama' && !clientId && !place.trim())} className={`${btnPrimary} w-full`}>
        <Plus className="w-4 h-4" />Kaydet
      </button>
    </form>
  );
}
