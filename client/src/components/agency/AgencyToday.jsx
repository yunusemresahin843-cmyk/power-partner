import React, { useCallback, useEffect, useState } from 'react';
import { Sun, Plus, AlertTriangle, CalendarDays, CheckCircle2, Inbox, Handshake, MapPin, Phone, ChevronDown, ChevronUp } from 'lucide-react';
import { getMyDay, getSalesAppointments, saveSalesResult } from '../../api';
import { TaskCard, TaskFormModal } from './tasks';
import ContentBoard from './ContentBoard';
import {
  Avatar, Modal, Field, inputCls, btnPrimary, btnGhost, fmtLongToday, fmtDate, relDay, todayTR, addDays, mapsLink, telLink,
  errMsg, Spinner, EmptyState, useToast
} from './shared';

const SALES_ROLE = /saha|satış|satis|lojistik|pazarlama/i;

export default function AgencyToday({ me, staff, onNavigate }) {
  const [day, setDay] = useState(null);
  const [loading, setLoading] = useState(true);
  const [newOpen, setNewOpen] = useState(false);
  const [showUpcoming, setShowUpcoming] = useState(true);
  const [toastNode, notify] = useToast();
  const isSales = me?.role === 'admin' || SALES_ROLE.test(me?.role || '');

  const load = useCallback(async () => {
    try {
      setDay(await getMyDay());
    } catch (err) {
      notify(errMsg(err), 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <Spinner />;
  if (!day) return null;

  const firstName = (me?.name || '').split(' ')[0];
  const hour = Number(new Date().toLocaleTimeString('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit' }));
  const greet = hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';
  const openCount = day.overdue.length + day.todayTasks.length;
  const cardProps = { me, staff, onChanged: load, notify };

  return (
    <div className="space-y-5">
      {toastNode}
      {/* Karşılama */}
      <div className="rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 text-white p-5 sm:p-6 shadow-lg shadow-indigo-200">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <Avatar name={me?.name} id={me?.id} size="w-12 h-12 text-base ring-2 ring-white/40" />
            <div>
              <p className="text-white/80 text-xs font-medium flex items-center gap-1"><Sun className="w-3.5 h-3.5" />{fmtLongToday()}</p>
              <h1 className="text-xl sm:text-2xl font-extrabold">{greet}, {firstName}!</h1>
              <p className="text-white/85 text-sm mt-0.5">
                {openCount === 0 ? 'Bugün için bekleyen görevin yok 🎉' : `Bugün ${day.todayTasks.length} görevin var${day.overdue.length ? `, ${day.overdue.length} tanesi gecikmiş` : ''}.`}
              </p>
            </div>
          </div>
          <button onClick={() => setNewOpen(true)} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white text-indigo-700 font-bold text-sm shadow hover:bg-indigo-50 active:scale-[0.98]">
            <Plus className="w-4 h-4" /> Görev / Talep Oluştur
          </button>
        </div>
        <div className="grid grid-cols-4 gap-2 mt-5">
          <MiniStat label="Gecikmiş" value={day.overdue.length} warn={day.overdue.length > 0} />
          <MiniStat label="Bugün" value={day.todayTasks.length} />
          <MiniStat label="7 gün içinde" value={day.upcoming.length} />
          <MiniStat label="Bugün biten" value={day.doneToday.length} />
        </div>
      </div>

      {me?.role === 'admin' && day.unassignedCount > 0 && (
        <button onClick={() => onNavigate?.('plan')} className="w-full text-left text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" /> {day.unassignedCount} görev kimseye atanmamış. Haftalık plandan atayın →
        </button>
      )}

      {day.overdue.length > 0 && (
        <Section title="Gecikmiş görevler" icon={AlertTriangle} tone="text-rose-600" count={day.overdue.length}>
          {day.overdue.map(t => <TaskCard key={t.id} task={t} {...cardProps} />)}
        </Section>
      )}

      <Section title="Bugün yapılacaklar" icon={CalendarDays} tone="text-indigo-600" count={day.todayTasks.length + day.undated.length}>
        {day.todayTasks.length + day.undated.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 lg:col-span-2"><EmptyState icon={Inbox} title="Bugün için planlı görev yok" text="Rutin ziyaret ve çekimler 14 günlük döngüyle otomatik olarak buraya düşer." /></div>
        ) : [...day.todayTasks, ...day.undated].map(t => <TaskCard key={t.id} task={t} {...cardProps} />)}
      </Section>

      {day.isEditor && (
        <div>
          <ContentBoard me={me} compact />
        </div>
      )}

      {isSales && <SalesAppointments notify={notify} />}

      {day.upcoming.length > 0 && (
        <div>
          <button onClick={() => setShowUpcoming(v => !v)} className="flex items-center gap-2 text-sm font-bold text-slate-700 mb-2">
            <CalendarDays className="w-4 h-4 text-slate-500" /> Önümüzdeki 7 gün ({day.upcoming.length}) {showUpcoming ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {showUpcoming && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {day.upcoming.map(t => <TaskCard key={t.id} task={t} {...cardProps} />)}
            </div>
          )}
        </div>
      )}

      {day.doneToday.length > 0 && (
        <Section title="Bugün tamamladıkların" icon={CheckCircle2} tone="text-emerald-600" count={day.doneToday.length}>
          {day.doneToday.map(t => <TaskCard key={t.id} task={t} {...cardProps} showClientLinks={false} />)}
        </Section>
      )}

      {newOpen && <TaskFormModal open me={me} staff={staff} onClose={() => setNewOpen(false)} onSaved={(msg) => { setNewOpen(false); notify(msg); load(); }} />}
    </div>
  );
}

function MiniStat({ label, value, warn }) {
  return (
    <div className={`rounded-xl px-2.5 py-2 ${warn ? 'bg-rose-500/90' : 'bg-white/15'} backdrop-blur-sm`}>
      <p className="text-xl font-extrabold leading-none">{value}</p>
      <p className="text-[10px] sm:text-[11px] text-white/85 mt-1 font-medium">{label}</p>
    </div>
  );
}

function Section({ title, icon: Icon, tone, count, children }) {
  return (
    <div>
      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800 mb-2">
        <Icon className={`w-4 h-4 ${tone}`} /> {title}
        <span className="text-xs font-semibold text-slate-400">({count})</span>
      </h3>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">{children}</div>
    </div>
  );
}

// ==========================================
// SAHA: Arama ekibinin aldığı satış randevuları
// ==========================================
function SalesAppointments({ notify }) {
  const [rows, setRows] = useState([]);
  const [active, setActive] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const today = todayTR();

  const load = useCallback(() => getSalesAppointments().then(r => setRows(r.data || [])).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);

  if (!rows.length) return null;

  const submit = async () => {
    if (!form.result) { notify('Sonuç seçin.', 'error'); return; }
    setSaving(true);
    try {
      const res = await saveSalesResult(active.id, form);
      notify(res.message);
      setActive(null);
      load();
    } catch (err) {
      notify(errMsg(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const shown = rows.filter(r => r.visit_date.slice(0, 10) <= addDays(today, 7));

  return (
    <div>
      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800 mb-2">
        <Handshake className="w-4 h-4 text-emerald-600" /> Satış randevuları (arama ekibinden)
        <span className="text-xs font-semibold text-slate-400">({shown.length})</span>
      </h3>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {shown.map(l => {
          const d = l.visit_date.slice(0, 10);
          const late = d < today;
          return (
            <div key={l.id} className="bg-white rounded-2xl border border-slate-200 border-l-4 border-l-emerald-500 shadow-sm p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="font-bold text-slate-900">{l.name}</h4>
                  <p className="text-xs text-slate-500">{[l.category, l.district].filter(Boolean).join(' · ')}</p>
                </div>
                <span className={`text-[11px] font-bold px-2 py-1 rounded-lg whitespace-nowrap ${late ? 'bg-rose-50 text-rose-700' : d === today ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                  {fmtDate(d)}{l.visit_date.length > 10 ? ` ${l.visit_date.slice(11, 16)}` : ''} · {relDay(d, today)}
                </span>
              </div>
              {l.call_notes && <p className="text-xs text-slate-600 mt-2 bg-slate-50 rounded-lg p-2">📝 {l.call_notes}</p>}
              <div className="flex flex-wrap gap-1.5 mt-3">
                {(l.address || l.maps_url) && <a href={l.maps_url || mapsLink(l.address)} target="_blank" rel="noreferrer" className={btnGhost + ' !py-1.5 text-xs'}><MapPin className="w-3.5 h-3.5" />Yol tarifi</a>}
                {l.phone && <a href={telLink(l.phone)} className={btnGhost + ' !py-1.5 text-xs'}><Phone className="w-3.5 h-3.5" />Ara</a>}
                <button onClick={() => { setActive(l); setForm({}); }} className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700">Sonucu gir</button>
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={Boolean(active)} onClose={() => setActive(null)} title="Saha ziyaret sonucu" subtitle={active?.name}
        footer={<><button className={btnGhost} onClick={() => setActive(null)}>Vazgeç</button><button className={btnPrimary} disabled={saving} onClick={submit}>{saving ? 'Kaydediliyor…' : 'Kaydet'}</button></>}>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2">
            {[
              ['sozlesme', '🎉 Yıllık sözleşme imzalandı', 'Müşteri listesine "kurulum bekliyor" olarak eklenir, hedef sayacı artar.'],
              ['olumlu', '👍 Olumlu — tekrar gidilecek', 'Yeni randevu tarihi girin.'],
              ['olumsuz', '👎 Olumsuz', 'İşletme aranacaklar listesinden çıkar.']
            ].map(([k, label, hint]) => (
              <button key={k} type="button" onClick={() => setForm(f => ({ ...f, result: k }))}
                className={`text-left px-3 py-2.5 rounded-xl border transition ${form.result === k ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100' : 'border-slate-200 hover:bg-slate-50'}`}>
                <p className="text-sm font-semibold text-slate-800">{label}</p>
                <p className="text-[11px] text-slate-500">{hint}</p>
              </button>
            ))}
          </div>
          {form.result === 'olumlu' && (
            <Field label="Yeni randevu tarihi"><input type="date" className={inputCls} min={today} value={form.next_date || ''} onChange={(e) => setForm(f => ({ ...f, next_date: e.target.value }))} /></Field>
          )}
          <Field label="Not"><textarea rows={3} className={inputCls} value={form.notes || ''} onChange={(e) => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Görüşme detayları, paket tercihi, fiyat…" /></Field>
        </div>
      </Modal>
    </div>
  );
}

