import React, { useCallback, useEffect, useState } from 'react';
import { Sun, Plus, AlertTriangle, CalendarDays, CheckCircle2, Inbox, ChevronDown, ChevronUp } from 'lucide-react';
import { getMyDay } from '../api';
import { TaskCard, TaskFormModal } from './tasks';
import ContentBoard from './ContentBoard';
import { Avatar, fmtLongToday, errMsg, Spinner, EmptyState, useToast } from './shared';

export default function AgencyToday({ me, staff, onNavigate }) {
  const [day, setDay] = useState(null);
  const [loading, setLoading] = useState(true);
  const [newOpen, setNewOpen] = useState(false);
  const [showUpcoming, setShowUpcoming] = useState(true);
  const [toastNode, notify] = useToast();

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
  const ct = day.contentToday;
  const contentLeft = ct ? ct.planned - ct.done : 0;
  const openCount = day.overdue.length + day.todayTasks.length + contentLeft;
  const parts = [];
  if (day.todayTasks.length) parts.push(`${day.todayTasks.length} görevin`);
  if (contentLeft > 0) parts.push(`${contentLeft} müşteriye paylaşım işin`);
  const summary = openCount === 0
    ? (ct?.planned ? 'Bugünkü paylaşımların tamam, bekleyen görevin yok 🎉' : 'Bugün için bekleyen görevin yok 🎉')
    : `Bugün ${parts.join(' ve ') || 'gecikmiş işlerin'} var${day.overdue.length ? `, ${day.overdue.length} görev gecikmiş` : ''}.`;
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
                {summary}
              </p>
            </div>
          </div>
          <button onClick={() => setNewOpen(true)} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white text-indigo-700 font-bold text-sm shadow hover:bg-indigo-50 active:scale-[0.98]">
            <Plus className="w-4 h-4" /> Görev / Talep Oluştur
          </button>
        </div>
        <div className="grid grid-cols-4 gap-2 mt-5">
          <MiniStat label="Gecikmiş" value={day.overdue.length} warn={day.overdue.length > 0} />
          {ct ? <MiniStat label="Bugün paylaşım" value={`${ct.done}/${ct.planned}`} /> : <MiniStat label="Bugün" value={day.todayTasks.length} />}
          <MiniStat label="7 gün içinde" value={day.upcoming.length} />
          <MiniStat label="Bugün biten" value={day.doneToday.length} />
        </div>
      </div>

      {me?.is_manager && day.unassignedCount > 0 && (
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
