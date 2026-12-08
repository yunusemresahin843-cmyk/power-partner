import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, UserX, Download } from 'lucide-react';
import { getAgencyTasks } from '../../api';
import { TaskCard, TaskFormModal } from './tasks';
import { TASK_TYPES, WEEKDAYS, Modal, Avatar, StaffSelect, btnPrimary, btnGhost, todayTR, addDays, weekStart, fmtDate, errMsg, Spinner, useToast } from './shared';

export default function WeekPlan({ me, staff }) {
  const today = todayTR();
  const [ws, setWs] = useState(weekStart(today));
  const [userId, setUserId] = useState(me?.role === 'admin' ? null : me?.id);
  const [tasks, setTasks] = useState([]);
  const [overdue, setOverdue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [newFor, setNewFor] = useState(null);
  const [toastNode, notify] = useToast();
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(ws, i)), [ws]);

  const load = useCallback(async () => {
    try {
      const params = { from: ws, to: addDays(ws, 6) };
      if (userId) params.user_id = userId;
      const [weekRes, lateRes] = await Promise.all([
        getAgencyTasks(params),
        getAgencyTasks({ status: 'bekliyor', to: addDays(today, -1), ...(userId ? { user_id: userId } : {}) })
      ]);
      setTasks((weekRes.data || []).filter(t => t.status !== 'iptal'));
      setOverdue(lateRes.data || []);
    } catch (err) {
      notify(errMsg(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [ws, userId, today]);
  useEffect(() => { load(); }, [load]);

  const unassigned = tasks.filter(t => !t.assigned_user_id && t.status === 'bekliyor');

  const exportIcs = () => {
    const mine = tasks.filter(t => t.status === 'bekliyor' && t.due_date);
    if (!mine.length) { notify('Bu hafta dışa aktarılacak görev yok.', 'error'); return; }
    const esc = (s) => String(s || '').replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\r?\n/g, ' ');
    let ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//PowerPartner//Ajans//TR\r\nCALSCALE:GREGORIAN\r\n';
    mine.forEach(t => {
      const d = t.due_date.replace(/-/g, '');
      ics += `BEGIN:VEVENT\r\nUID:task-${t.id}@powerpartner\r\nDTSTAMP:${today.replace(/-/g, '')}T000000Z\r\n`;
      if (t.due_time) {
        const [h, m] = t.due_time.split(':').map(Number);
        const end = `${String(Math.min(23, h + 1)).padStart(2, '0')}${String(m).padStart(2, '0')}00`;
        ics += `DTSTART;TZID=Europe/Istanbul:${d}T${t.due_time.replace(':', '')}00\r\nDTEND;TZID=Europe/Istanbul:${d}T${end}\r\n`;
      } else {
        ics += `DTSTART;VALUE=DATE:${d}\r\nDTEND;VALUE=DATE:${addDays(t.due_date, 1).replace(/-/g, '')}\r\n`;
      }
      ics += `SUMMARY:${esc(`${TASK_TYPES[t.type]?.short || ''}: ${t.client_name || t.title}`)}\r\n`;
      ics += `DESCRIPTION:${esc([t.title, t.description, t.assigned_name ? `Sorumlu: ${t.assigned_name}` : ''].filter(Boolean).join(' — '))}\r\n`;
      if (t.location || t.client_address) ics += `LOCATION:${esc(t.location || t.client_address)}\r\n`;
      ics += 'END:VEVENT\r\n';
    });
    ics += 'END:VCALENDAR';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    a.download = `powerpartner-plan-${ws}.ics`;
    a.click();
  };

  return (
    <div className="space-y-4">
      {toastNode}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2"><CalendarDays className="w-5 h-5 text-amber-600" />Haftalık Plan</h2>
          <p className="text-xs text-slate-500 mt-0.5">Ekibin ziyaret, çekim, paylaşım ve lojistik planı. Bir göreve dokunarak detayını açın.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StaffSelect staff={staff} value={userId} onChange={setUserId} placeholder="Tüm ekip" className="!w-auto !py-1.5 text-xs" />
          <div className="flex items-center gap-1">
            <button onClick={() => setWs(addDays(ws, -7))} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50"><ChevronLeft className="w-4 h-4" /></button>
            <button onClick={() => setWs(weekStart(today))} className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50">Bu hafta</button>
            <button onClick={() => setWs(addDays(ws, 7))} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50"><ChevronRight className="w-4 h-4" /></button>
          </div>
          <button onClick={exportIcs} className={btnGhost + ' !py-1.5 text-xs'} title="Telefon takvimine aktar (.ics)"><Download className="w-3.5 h-3.5" />Takvime aktar</button>
          <button onClick={() => setNewFor(today >= ws && today <= addDays(ws, 6) ? today : ws)} className={btnPrimary + ' !py-1.5 text-xs'}><Plus className="w-3.5 h-3.5" />Görev</button>
        </div>
      </div>

      {(overdue.length > 0 || unassigned.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {overdue.length > 0 && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3">
              <p className="text-xs font-bold text-rose-700 mb-2">Gecikmiş görevler ({overdue.length})</p>
              <div className="space-y-1">{overdue.slice(0, 8).map(t => <TaskPill key={t.id} task={t} onClick={() => setSelected(t)} showDate />)}</div>
            </div>
          )}
          {unassigned.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3">
              <p className="text-xs font-bold text-amber-700 mb-2 flex items-center gap-1"><UserX className="w-3.5 h-3.5" />Atanmamış görevler ({unassigned.length})</p>
              <div className="space-y-1">{unassigned.map(t => <TaskPill key={t.id} task={t} onClick={() => setSelected(t)} showDate />)}</div>
            </div>
          )}
        </div>
      )}

      {loading ? <Spinner /> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2">
          {days.map((d, i) => {
            const list = tasks.filter(t => t.due_date === d);
            const isToday = d === today;
            return (
              <div key={d} className={`rounded-2xl border min-h-[140px] flex flex-col ${isToday ? 'border-indigo-400 bg-indigo-50/40 ring-2 ring-indigo-100' : i === 6 ? 'border-slate-200 bg-slate-50' : 'border-slate-200 bg-white'}`}>
                <div className="flex items-center justify-between px-2.5 pt-2 pb-1.5">
                  <span className={`text-xs font-bold ${isToday ? 'text-indigo-700' : 'text-slate-700'}`}>{WEEKDAYS[i]} <span className="font-normal text-slate-400">{fmtDate(d, { day: 'numeric', month: 'short' })}</span></span>
                  <button onClick={() => setNewFor(d)} className="p-1 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-white" title="Bu güne görev ekle"><Plus className="w-3.5 h-3.5" /></button>
                </div>
                <div className="px-1.5 pb-2 space-y-1 flex-1">
                  {list.length === 0 && <p className="text-[11px] text-slate-300 text-center pt-4">—</p>}
                  {list.map(t => <TaskPill key={t.id} task={t} onClick={() => setSelected(t)} showUser={!userId} />)}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
        {Object.values(TASK_TYPES).map(t => <span key={t.short} className="inline-flex items-center gap-1"><span className={`w-2.5 h-2.5 rounded-full ${t.dot}`} />{t.short}</span>)}
      </div>

      {selected && (
        <Modal open onClose={() => setSelected(null)} title="Görev detayı">
          <TaskCard task={selected} me={me} staff={staff} notify={notify} showAssignee onChanged={() => { setSelected(null); load(); }} />
        </Modal>
      )}
      {newFor && <TaskFormModal open me={me} staff={staff} defaults={{ due_date: newFor, assigned_user_id: userId }} onClose={() => setNewFor(null)} onSaved={(msg) => { setNewFor(null); notify(msg); load(); }} />}
    </div>
  );
}

function TaskPill({ task, onClick, showUser = true, showDate = false }) {
  const t = TASK_TYPES[task.type] || TASK_TYPES.diger;
  const done = task.status === 'tamamlandi';
  return (
    <button onClick={onClick} className={`w-full text-left rounded-lg border px-2 py-1.5 text-[11px] leading-tight transition hover:shadow-sm ${done ? 'bg-slate-50 border-slate-200 text-slate-400' : 'bg-white border-slate-200 text-slate-700'}`}>
      <div className="flex items-center gap-1.5">
        <span className={`w-2 h-2 rounded-full shrink-0 ${t.dot}`} />
        <span className={`font-semibold truncate ${done ? 'line-through' : ''}`}>{task.client_name || task.title}</span>
      </div>
      <div className="flex items-center gap-1 mt-0.5 text-slate-400">
        <span>{t.short}</span>
        {task.due_time && <span>· {task.due_time}</span>}
        {showDate && <span>· {fmtDate(task.due_date, { day: 'numeric', month: 'short' })}</span>}
        {showUser && (task.assigned_name ? <span className="ml-auto flex items-center gap-1 truncate"><Avatar name={task.assigned_name} id={task.assigned_user_id} size="w-3.5 h-3.5 text-[7px] rounded" />{task.assigned_name.split(' ')[0]}</span> : <span className="ml-auto text-amber-600 font-semibold">Atanmamış</span>)}
      </div>
    </button>
  );
}
