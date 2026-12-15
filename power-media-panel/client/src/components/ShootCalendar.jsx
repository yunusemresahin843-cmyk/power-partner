import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, Plus, AlertTriangle, CalendarDays, MapPin, Phone, FolderOpen, Save, Sparkles } from 'lucide-react';
import { getShoots, updateClient } from '../api';
import { TaskCard, TaskFormModal } from './tasks';
import {
  StaffSelect, inputCls, btnPrimary, btnGhost, todayTR, addDays, diffDays, isoWeekday, fmtDate, relDay,
  mapsLink, telLink, safeUrl, errMsg, Spinner, EmptyState, useToast, WEEKDAYS
} from './shared';

const monthStart = (d) => `${d.slice(0, 7)}-01`;
const nextMonth = (m, n) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return d.toISOString().slice(0, 10);
};
const monthLabel = (m) => new Date(`${m}T12:00:00Z`).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// Müdür planlar, kameraman kendi takvimini görür
export default function ShootCalendar({ me, staff }) {
  const manager = Boolean(me?.is_manager);
  const today = todayTR();
  const [month, setMonth] = useState(monthStart(today));
  const [selected, setSelected] = useState(today);
  const [data, setData] = useState(null);
  const [userFilter, setUserFilter] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [toastNode, notify] = useToast();

  const gridStart = addDays(month, 1 - isoWeekday(month));
  const monthEnd = addDays(nextMonth(month, 1), -1);
  const gridEnd = addDays(monthEnd, 7 - isoWeekday(monthEnd));

  const load = useCallback(async () => {
    try {
      setData(await getShoots({ from: gridStart, to: gridEnd, user_id: userFilter || undefined }));
    } catch (err) {
      notify(errMsg(err), 'error');
    }
  }, [gridStart, gridEnd, userFilter]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const byDay = useMemo(() => {
    const map = {};
    if (!data) return map;
    data.tasks.forEach(t => { if (t.due_date) (map[t.due_date] = map[t.due_date] || []).push({ kind: 'task', ...t }); });
    data.projected.forEach(p => (map[p.date] = map[p.date] || []).push({ kind: 'proj', ...p }));
    Object.values(map).forEach(list => list.sort((a, b) => ((a.due_time || a.time || '99') > (b.due_time || b.time || '99') ? 1 : -1)));
    return map;
  }, [data]);

  if (!data) return <Spinner />;
  const overdue = data.tasks.filter(t => t.status === 'bekliyor' && t.due_date && t.due_date < today);
  const todayList = byDay[today] || [];
  const days = Array.from({ length: diffDays(gridEnd, gridStart) + 1 }, (_, i) => addDays(gridStart, i));
  const selList = byDay[selected] || [];
  const cardProps = { me, staff, onChanged: load, notify, showAssignee: manager, scheduleLocked: !manager };
  const shooters = staff.filter(s => s.panel_role === 'kameraman');

  return (
    <div className="space-y-4">
      {toastNode}

      {!manager && (
        <div className="rounded-2xl bg-gradient-to-br from-sky-600 to-indigo-600 text-white p-5 shadow-lg shadow-sky-200">
          <p className="text-xs text-white/80 font-medium flex items-center gap-1"><Camera className="w-3.5 h-3.5" />Çekim takvimin · planlayan: yönetici</p>
          <h1 className="text-xl font-extrabold mt-0.5">{todayList.filter(e => e.kind === 'task' && e.status === 'bekliyor').length ? `Bugün ${todayList.filter(e => e.kind === 'task' && e.status === 'bekliyor').length} çekimin var` : 'Bugün planlı çekimin yok'}</h1>
          <p className="text-sm text-white/85">Çekimi bitirince "Tamamla"ya bas ve Drive linkini ekle.</p>
        </div>
      )}

      {manager && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2"><Camera className="w-5 h-5 text-sky-600" />Çekim Takvimi</h2>
            <p className="text-xs text-slate-500 mt-0.5">Belirlediğiniz tarihler kameramanın ekranına anında düşer. Tahmini günler rutin 14 günlük döngüden hesaplanır.</p>
          </div>
          <div className="flex items-center gap-2">
            {shooters.length > 1 && <StaffSelect staff={shooters} value={userFilter} onChange={setUserFilter} placeholder="Tüm kameramanlar" className="!w-auto" />}
            <button className={btnPrimary} onClick={() => setAddOpen(true)}><Plus className="w-4 h-4" />Çekim ekle</button>
          </div>
        </div>
      )}

      {overdue.length > 0 && (
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-rose-700 mb-2"><AlertTriangle className="w-4 h-4" />Yapılmamış / gecikmiş çekimler ({overdue.length})</h3>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">{overdue.map(t => <TaskCard key={t.id} task={t} {...cardProps} />)}</div>
        </div>
      )}

      {!manager && todayList.length > 0 && (
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800 mb-2"><CalendarDays className="w-4 h-4 text-sky-600" />Bugün</h3>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">{todayList.map(e => <Entry key={`${e.kind}-${e.id || e.client_id}`} e={e} cardProps={cardProps} manager={manager} onSaved={load} notify={notify} />)}</div>
        </div>
      )}

      {/* Ay takvimi */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3 sm:p-4">
        <div className="flex items-center justify-between mb-3">
          <button onClick={() => setMonth(nextMonth(month, -1))} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50" aria-label="Önceki ay"><ChevronLeft className="w-4 h-4" /></button>
          <div className="text-center">
            <p className="font-extrabold text-slate-900 capitalize">{monthLabel(month)}</p>
            {month !== monthStart(today) && <button onClick={() => { setMonth(monthStart(today)); setSelected(today); }} className="text-[11px] text-indigo-600 font-semibold">Bugüne dön</button>}
          </div>
          <button onClick={() => setMonth(nextMonth(month, 1))} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50" aria-label="Sonraki ay"><ChevronRight className="w-4 h-4" /></button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-400 mb-1">{WEEKDAYS.map(w => <div key={w}>{w}</div>)}</div>
        <div className="grid grid-cols-7 gap-1">
          {days.map(d => {
            const list = byDay[d] || [];
            const inMonth = d.slice(0, 7) === month.slice(0, 7);
            return (
              <button key={d} onClick={() => setSelected(d)}
                className={`min-h-[56px] sm:min-h-[84px] rounded-xl border p-1 text-left align-top transition ${selected === d ? 'border-indigo-500 ring-2 ring-indigo-100' : 'border-slate-100 hover:border-slate-300'} ${inMonth ? 'bg-white' : 'bg-slate-50/60'} ${isoWeekday(d) === 7 ? 'bg-slate-50' : ''}`}>
                <span className={`text-[11px] font-bold inline-flex w-5 h-5 items-center justify-center rounded-full ${d === today ? 'bg-indigo-600 text-white' : inMonth ? 'text-slate-700' : 'text-slate-300'}`}>{Number(d.slice(8))}</span>
                <div className="hidden sm:block space-y-0.5 mt-0.5">
                  {list.slice(0, 3).map((e, i) => <Pill key={i} e={e} today={today} />)}
                  {list.length > 3 && <p className="text-[10px] text-slate-400 pl-1">+{list.length - 3} daha</p>}
                </div>
                <div className="sm:hidden flex flex-wrap gap-0.5 mt-0.5">
                  {list.slice(0, 4).map((e, i) => <span key={i} className={`w-1.5 h-1.5 rounded-full ${dotCls(e, today)}`} />)}
                </div>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-3 mt-3 text-[10px] text-slate-500">
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-sky-500" />Planlı</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" />Çekildi</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" />Gecikmiş</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-slate-300" />Tahmini (rutin)</span>
        </div>
      </div>

      {/* Seçili gün */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-bold text-slate-800">{fmtDate(selected, { weekday: 'long', day: 'numeric', month: 'long' })} <span className="text-slate-400 font-semibold">· {relDay(selected, today)} ({selList.length})</span></h3>
          {manager && <button className={btnGhost + ' !py-1.5 text-xs'} onClick={() => setAddOpen(true)}><Plus className="w-3.5 h-3.5" />Bu güne ekle</button>}
        </div>
        {selList.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300"><EmptyState icon={Camera} title="Bu gün çekim yok" /></div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {selList.map(e => <Entry key={`${e.kind}-${e.id || e.client_id}-${e.date || e.due_date}`} e={e} cardProps={cardProps} manager={manager} onSaved={load} notify={notify} />)}
          </div>
        )}
      </div>

      <ClientShootPlan clients={data.clients} manager={manager} staff={staff} onSaved={load} notify={notify} today={today} />

      {addOpen && <TaskFormModal open me={me} staff={staff} defaults={{ type: 'cekim', due_date: selected < today ? today : selected }} onClose={() => setAddOpen(false)} onSaved={(msg) => { setAddOpen(false); notify(msg); load(); }} />}
    </div>
  );
}

function dotCls(e, today) {
  if (e.kind === 'proj') return 'bg-slate-300';
  if (e.status === 'tamamlandi') return 'bg-emerald-500';
  if (e.due_date < today) return 'bg-rose-500';
  return 'bg-sky-500';
}

function Pill({ e, today }) {
  const cls = e.kind === 'proj' ? 'bg-slate-100 text-slate-500 border-dashed border-slate-300'
    : e.status === 'tamamlandi' ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : e.due_date < today ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-sky-50 text-sky-700 border-sky-200';
  const time = e.due_time || e.time;
  return <p className={`truncate text-[10px] font-semibold px-1 py-0.5 rounded border ${cls}`}>{time ? `${time} ` : ''}{e.client_name || e.title}</p>;
}

function Entry({ e, cardProps, manager, onSaved, notify }) {
  if (e.kind === 'task') return <TaskCard task={e} {...cardProps} />;
  return <ProjectedCard p={e} manager={manager} onSaved={onSaved} notify={notify} />;
}

// Rutin döngüden gelen, henüz göreve dönüşmemiş tahmini çekim
function ProjectedCard({ p, manager, onSaved, notify }) {
  const [date, setDate] = useState(p.date);
  const [time, setTime] = useState(p.time || '');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await updateClient(p.client_id, { next_shoot_date: date, shoot_time: time || null });
      notify('Çekim tarihi güncellendi.');
      onSaved();
    } catch (err) {
      notify(errMsg(err), 'error');
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-3.5">
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border bg-slate-50 text-slate-600 border-slate-200"><Sparkles className="w-3 h-3" />Rutin (tahmini)</span>
        {p.shoot_name && <span className="text-[11px] text-slate-500">{p.shoot_name}</span>}
      </div>
      <p className="font-bold text-slate-900 mt-1">{p.client_name}</p>
      <p className="text-xs text-slate-500">{fmtDate(p.date)}{p.time ? ` · ${p.time}` : ''}</p>
      {manager && p.editable ? (
        <div className="flex flex-wrap items-end gap-2 mt-2.5">
          <input type="date" className={inputCls + ' !w-auto'} value={date} onChange={(e) => setDate(e.target.value)} />
          <input type="time" className={inputCls + ' !w-auto'} value={time} onChange={(e) => setTime(e.target.value)} />
          <button disabled={saving || (date === p.date && time === (p.time || ''))} onClick={save} className={btnPrimary + ' !py-2 text-xs'}><Save className="w-3.5 h-3.5" />Kaydet</button>
        </div>
      ) : (
        <p className="text-[11px] text-slate-400 mt-1.5">{manager ? 'Bir önceki çekim tamamlanınca kesinleşir.' : 'Yönetici tarihi kesinleştirince görev olarak düşer.'}</p>
      )}
    </div>
  );
}

// Müşteri bazında sıradaki çekim günü (müdür buradan toplu düzenler)
function ClientShootPlan({ clients, manager, staff, onSaved, notify, today }) {
  const [edits, setEdits] = useState({});
  const sorted = [...clients].sort((a, b) => ((a.next_task?.due_date || a.next_shoot_date || '9999') > (b.next_task?.due_date || b.next_shoot_date || '9999') ? 1 : -1));
  const val = (c, k) => (edits[c.id]?.[k] !== undefined ? edits[c.id][k] : (k === 'next_shoot_date' ? (c.next_task?.origin === 'rutin' ? c.next_task.due_date : c.next_shoot_date) : c[k]) ?? '');
  const set = (id, k, v) => setEdits(e => ({ ...e, [id]: { ...(e[id] || {}), [k]: v } }));
  const save = async (c) => {
    try {
      const e = edits[c.id] || {};
      await updateClient(c.id, { ...e, ...(e.shoot_time === '' ? { shoot_time: null } : {}) });
      setEdits(x => { const n = { ...x }; delete n[c.id]; return n; });
      notify(`${c.name} çekim planı güncellendi.`);
      onSaved();
    } catch (err) {
      notify(errMsg(err), 'error');
    }
  };
  const shooters = staff.filter(s => s.panel_role === 'kameraman');

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
      <div className="px-4 py-3 border-b border-slate-100">
        <h3 className="text-sm font-bold text-slate-800">{manager ? 'İşletmelerin çekim planı' : 'Çekim yaptığım işletmeler'} ({clients.length})</h3>
        {manager && <p className="text-[11px] text-slate-500">Sıradaki rutin çekim tarihini, saatini ve aralığını buradan belirleyin.</p>}
      </div>
      {clients.length === 0 ? <EmptyState icon={Camera} title="İşletme yok" text={manager ? 'Müşteri kartında kameraman seçildiğinde burada listelenir.' : 'Size atanmış işletme yok.'} /> : (
        <ul className="divide-y divide-slate-100">
          {sorted.map(c => {
            const next = c.next_task?.due_date || c.next_shoot_date;
            const dirty = Boolean(edits[c.id]);
            return (
              <li key={c.id} className="px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{c.name}</p>
                    <p className="text-[11px] text-slate-500">
                      Sıradaki: <b className={next && next < today ? 'text-rose-600' : 'text-slate-700'}>{next ? `${fmtDate(next)} (${relDay(next, today)})` : 'planlanmadı'}</b>
                      {c.next_task?.due_time || c.shoot_time ? ` · ${c.next_task?.due_time || c.shoot_time}` : ''}
                      {' · '}Son çekim: {c.last_shoot ? fmtDate(c.last_shoot.slice(0, 10)) : '—'}
                      {manager && ` · ${c.shoot_name || 'kameraman yok'}`}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    {c.address && <a href={mapsLink(c.address)} target="_blank" rel="noreferrer" className="p-1.5 rounded-lg border border-slate-200 text-slate-600" title="Yol tarifi"><MapPin className="w-3.5 h-3.5" /></a>}
                    {c.contact_phone && <a href={telLink(c.contact_phone)} className="p-1.5 rounded-lg border border-slate-200 text-slate-600" title="Ara"><Phone className="w-3.5 h-3.5" /></a>}
                    {c.drive_link && <a href={safeUrl(c.drive_link)} target="_blank" rel="noreferrer" className="p-1.5 rounded-lg border border-sky-200 text-sky-600" title="Drive"><FolderOpen className="w-3.5 h-3.5" /></a>}
                  </div>
                </div>
                {manager && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-2 items-end">
                    <label className="text-[10px] text-slate-500 font-semibold">Tarih<input type="date" className={inputCls + ' !py-1.5 mt-0.5'} value={val(c, 'next_shoot_date')} onChange={(e) => set(c.id, 'next_shoot_date', e.target.value)} /></label>
                    <label className="text-[10px] text-slate-500 font-semibold">Saat<input type="time" className={inputCls + ' !py-1.5 mt-0.5'} value={val(c, 'shoot_time')} onChange={(e) => set(c.id, 'shoot_time', e.target.value)} /></label>
                    <label className="text-[10px] text-slate-500 font-semibold">Her … günde<input type="number" min="1" max="90" className={inputCls + ' !py-1.5 mt-0.5'} value={val(c, 'shoot_interval_days')} onChange={(e) => set(c.id, 'shoot_interval_days', e.target.value)} /></label>
                    <label className="text-[10px] text-slate-500 font-semibold">Kameraman
                      <StaffSelect staff={shooters.length ? shooters : staff} value={val(c, 'shoot_user_id') || null} onChange={(v) => set(c.id, 'shoot_user_id', v)} className="!py-1.5 mt-0.5" />
                    </label>
                    <button disabled={!dirty} onClick={() => save(c)} className={btnPrimary + ' !py-2 text-xs'}><Save className="w-3.5 h-3.5" />Kaydet</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
