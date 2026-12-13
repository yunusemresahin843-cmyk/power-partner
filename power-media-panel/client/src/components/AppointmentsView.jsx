import React, { useCallback, useEffect, useState } from 'react';
import { CalendarCheck, Phone, MapPin, Clock, UserCheck, PhoneCall, ListChecks, Handshake, Inbox } from 'lucide-react';
import { getAppointments, planAppointment, getMyDay } from '../api';
import ProspectsView, { ProspectDetailModal, STAGES } from './ProspectsView';
import { TaskCard } from './tasks';
import {
  Modal, Field, StaffSelect, inputCls, btnPrimary, btnGhost, todayTR, fmtDate, relDay, mapsLink, telLink,
  errMsg, Spinner, EmptyState, useToast, Avatar
} from './shared';

// Müdür/yönetici: pazarlamanın aldığı randevuları görür ve görüşmeyi planlar.
// Pazarlama: kendi aldığı randevuların durumunu görür.
export default function AppointmentsView({ me, staff, goal }) {
  const manager = Boolean(me?.is_manager);
  const [view, setView] = useState('randevu');
  const [data, setData] = useState(null);
  const [plan, setPlan] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [myTasks, setMyTasks] = useState([]);
  const [toastNode, notify] = useToast();
  const today = todayTR();

  const load = useCallback(async () => {
    try {
      setData(await getAppointments());
      if (!manager) {
        const d = await getMyDay();
        setMyTasks([...d.overdue, ...d.todayTasks, ...d.undated, ...d.upcoming]);
      }
    } catch (err) {
      notify(errMsg(err), 'error');
    }
  }, [manager]);
  useEffect(() => { if (view === 'randevu') load(); }, [load, view]);

  const tabs = manager && (
    <div className="flex gap-1 bg-slate-100 p-1 rounded-xl w-fit">
      <button onClick={() => setView('randevu')} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${view === 'randevu' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}><CalendarCheck className="w-3.5 h-3.5" />Randevular</button>
      <button onClick={() => setView('aday')} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${view === 'aday' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}><ListChecks className="w-3.5 h-3.5" />Tüm adaylar</button>
    </div>
  );
  if (view === 'aday') return <div className="space-y-4">{tabs}<ProspectsView me={me} staff={staff} goal={goal} /></div>;
  if (!data) return <div className="space-y-4">{tabs}<Spinner /></div>;

  const rows = data.data;
  const pending = rows.filter(r => r.status === 'randevu' && !r.appointment_ok);
  const upcoming = rows.filter(r => r.status === 'randevu' && r.appointment_ok && r.appointment_date >= today);
  const past = rows.filter(r => r.status === 'randevu' && r.appointment_ok && r.appointment_date < today);
  const closed = rows.filter(r => r.status !== 'randevu');
  const cardProps = { manager, today, onPlan: setPlan, onDetail: setDetailId };

  return (
    <div className="space-y-5">
      {toastNode}
      {tabs}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
        <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2"><CalendarCheck className="w-5 h-5 text-indigo-600" />{manager ? 'Satış Randevuları' : 'Aldığım Randevular'}</h2>
        <p className="text-xs text-slate-500 mt-0.5">{manager ? 'Arama ekranından alınan randevular buraya düşer. "Planla" ile görüşmeye gidecek kişiyi ve saati belirleyin; görev o kişinin listesine düşer.' : 'Aldığın randevular müdüre iletilir. Planlanınca burada "planlandı" yazar.'}</p>
        {data.callStats.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
            {data.callStats.map(s => (
              <div key={s.user_id} className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 px-3 py-2.5">
                <Avatar name={s.name} id={s.user_id} size="w-9 h-9 text-xs" />
                <div className="text-xs text-slate-600 flex-1">
                  <p className="font-bold text-slate-900 text-sm">{s.name}</p>
                  Bugün <b className="text-emerald-700">{s.calls} arama · {s.appts} randevu</b> · Son 7 gün {s.weekCalls} arama / {s.weekAppts} randevu
                </div>
                <PhoneCall className="w-5 h-5 text-emerald-600" />
              </div>
            ))}
          </div>
        )}
      </div>

      <Section title={manager ? 'Planlanmayı bekleyen' : 'Müdür onayı bekleyen'} tone="text-amber-600" items={pending} {...cardProps} empty={manager ? 'Bekleyen yeni randevu yok.' : null} />
      <Section title="Yaklaşan görüşmeler" tone="text-indigo-600" items={upcoming} {...cardProps} empty="Planlanmış görüşme yok." />
      <Section title="Tarihi geçti — sonuç girilmeli" tone="text-rose-600" items={past} {...cardProps} />
      <Section title="Sonuçlananlar (son 30 gün)" tone="text-slate-500" items={closed} {...cardProps} />

      {!manager && myTasks.length > 0 && (
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800 mb-2"><Inbox className="w-4 h-4 text-indigo-600" />Görevlerim ({myTasks.length})</h3>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">{myTasks.map(t => <TaskCard key={t.id} task={t} me={me} staff={staff} onChanged={load} notify={notify} />)}</div>
        </div>
      )}

      {plan && <PlanModal p={plan} staff={staff} onClose={() => setPlan(null)} onSaved={(msg) => { setPlan(null); notify(msg); load(); }} />}
      {detailId && <ProspectDetailModal id={detailId} me={me} staff={staff} notify={notify} onClose={() => setDetailId(null)} onChanged={load} />}
    </div>
  );
}

function Section({ title, tone, items, empty, ...cardProps }) {
  if (!items.length && !empty) return null;
  return (
    <div>
      <h3 className={`text-sm font-bold mb-2 ${tone}`}>{title} <span className="text-slate-400">({items.length})</span></h3>
      {items.length === 0 ? <div className="bg-white rounded-2xl border border-dashed border-slate-300"><EmptyState icon={Handshake} title={empty} /></div> : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">{items.map(p => <ApptCard key={p.id} p={p} {...cardProps} />)}</div>
      )}
    </div>
  );
}

function ApptCard({ p, manager, today, onPlan, onDetail }) {
  const st = STAGES[p.status] || STAGES.yeni;
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold text-slate-900">{p.name}</p>
          <p className="text-[11px] text-slate-500">{[p.sector, p.district].filter(Boolean).join(' · ')}</p>
        </div>
        <span className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full border ${st.chip}`}>{st.label}</span>
      </div>
      <div className="mt-2 rounded-xl bg-indigo-50 border border-indigo-100 px-3 py-2 text-sm">
        <p className="font-bold text-indigo-800 flex items-center gap-1.5"><Clock className="w-4 h-4" />{fmtDate(p.appointment_date, { weekday: 'long', day: 'numeric', month: 'long' })}{p.appointment_time ? ` · ${p.appointment_time}` : ''} <span className="font-medium text-indigo-500">({relDay(p.appointment_date, today)})</span></p>
        {p.contact_name && <p className="text-xs text-indigo-700 mt-0.5">Görüşülecek: {p.contact_name}</p>}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-[11px] text-slate-500">
        <span>Randevuyu alan: <b className="text-slate-700">{p.caller_name || '—'}</b></span>
        <span className="inline-flex items-center gap-1"><UserCheck className="w-3 h-3" />Gidecek: <b className="text-slate-700">{p.appointment_ok ? (p.assigned_name || '—') : 'planlanmadı'}</b></span>
      </div>
      {p.notes && <p className="text-xs text-slate-600 mt-1.5">{p.notes}</p>}
      <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t border-slate-100">
        {p.phone && <a href={telLink(p.phone)} className={btnGhost + ' !py-1.5 text-xs'}><Phone className="w-3.5 h-3.5" />Ara</a>}
        {(p.address || p.maps_url) && <a href={p.maps_url || mapsLink(p.address)} target="_blank" rel="noreferrer" className={btnGhost + ' !py-1.5 text-xs'}><MapPin className="w-3.5 h-3.5" />Harita</a>}
        {manager && p.status === 'randevu' && <button onClick={() => onPlan(p)} className={btnPrimary + ' !py-1.5 text-xs ml-auto'}><CalendarCheck className="w-3.5 h-3.5" />{p.appointment_ok ? 'Düzenle' : 'Planla'}</button>}
        {manager && <button onClick={() => onDetail(p.id)} className={btnGhost + ' !py-1.5 text-xs'}>Detay / Sonuç</button>}
      </div>
    </div>
  );
}

function PlanModal({ p, staff, onClose, onSaved }) {
  const [f, setF] = useState({ appointment_date: p.appointment_date || todayTR(), appointment_time: p.appointment_time || '', assigned_user_id: p.assigned_user_id || null, note: '' });
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF(x => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    setSaving(true);
    try {
      onSaved((await planAppointment(p.id, f)).message);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={`Görüşmeyi planla — ${p.name}`} subtitle={`Randevuyu alan: ${p.caller_name || '—'}`}
      footer={<><button className={btnGhost} onClick={onClose}>Vazgeç</button><button className={btnPrimary} disabled={saving} onClick={save}><CalendarCheck className="w-4 h-4" />Planla</button></>}>
      <div className="space-y-3">
        {error && <div className="text-xs bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-2.5">{error}</div>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tarih"><input type="date" className={inputCls} value={f.appointment_date} onChange={set('appointment_date')} /></Field>
          <Field label="Saat"><input type="time" className={inputCls} value={f.appointment_time} onChange={set('appointment_time')} /></Field>
        </div>
        <Field label="Görüşmeye gidecek kişi" hint="Seçilen kişinin görev listesine 'Satış Görüşmesi' düşer.">
          <StaffSelect staff={staff} value={f.assigned_user_id} onChange={(v) => setF(x => ({ ...x, assigned_user_id: v }))} />
        </Field>
        <Field label="Not (isteğe bağlı)"><input className={inputCls} value={f.note} onChange={set('note')} placeholder="Ör. Ilgın Hanım da katılacak, sunum dosyasını götür" /></Field>
      </div>
    </Modal>
  );
}
