import React, { useCallback, useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, FolderOpen, Megaphone, Film, Clapperboard, CircleDot, Image as ImageIcon, Inbox } from 'lucide-react';
import InstagramIcon from './InstagramIcon';
import { getEditorDay, toggleContent, completeAgencyTask } from '../api';
import { TaskCard } from './tasks';
import { todayTR, addDays, fmtDate, instagramLink, safeUrl, errMsg, Spinner, EmptyState, useToast } from './shared';

// Editörün işaretleyeceği içerik türleri
export const CONTENT_KINDS = [
  { id: 'reels', label: 'Reels', icon: Clapperboard, on: 'bg-violet-600 border-violet-600 text-white', off: 'border-violet-200 text-violet-700 hover:bg-violet-50' },
  { id: 'story', label: 'Story', icon: CircleDot, on: 'bg-pink-600 border-pink-600 text-white', off: 'border-pink-200 text-pink-700 hover:bg-pink-50' },
  { id: 'post', label: 'Gönderi', icon: ImageIcon, on: 'bg-sky-600 border-sky-600 text-white', off: 'border-sky-200 text-sky-700 hover:bg-sky-50' }
];

const nowHM = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });

export default function EditorDay({ me, staff }) {
  const today = todayTR();
  const [date, setDate] = useState(today);
  const [day, setDay] = useState(null);
  const [onlyPending, setOnlyPending] = useState(false);
  const [busy, setBusy] = useState({});
  const [toastNode, notify] = useToast();

  const load = useCallback(async (d = date) => {
    try {
      setDay(await getEditorDay({ date: d }));
    } catch (err) {
      notify(errMsg(err), 'error');
    }
  }, [date]);
  useEffect(() => { setDay(null); load(date); }, [date]); // eslint-disable-line react-hooks/exhaustive-deps

  const patchRow = (id, fn) => setDay(d => {
    const rows = d.rows.map(r => (r.id === id ? fn(r) : r));
    const done = rows.filter(r => r.done).length;
    const byType = Object.fromEntries(CONTENT_KINDS.map(k => [k.id, rows.filter(r => r.types[k.id]).length]));
    return { ...d, rows, summary: { ...d.summary, done, byType } };
  });

  const toggle = async (row, kind) => {
    const key = `${row.id}:${kind}`;
    if (busy[key]) return;
    const on = !row.types[kind];
    const before = row;
    patchRow(row.id, r => {
      const types = { ...r.types, [kind]: on ? { count: 1, at: date === today ? nowHM() : null, by: me?.name } : null };
      return { ...r, types, done: Object.values(types).some(Boolean), lastAt: on ? (date === today ? nowHM() : r.lastAt) : r.lastAt };
    });
    setBusy(b => ({ ...b, [key]: true }));
    try {
      await toggleContent({ client_id: row.id, content_type: kind, date, on });
    } catch (err) {
      patchRow(row.id, () => before);
      notify(errMsg(err), 'error');
    } finally {
      setBusy(b => ({ ...b, [key]: false }));
    }
  };

  const finishTask = async (task) => {
    try {
      await completeAgencyTask(task.id, { completion_note: '', report: {} });
      notify('Kampanya paylaşımı tamamlandı olarak işaretlendi.');
      load();
    } catch (err) {
      notify(errMsg(err), 'error');
    }
  };

  if (!day) return <Spinner />;
  const { rows, summary } = day;
  const pct = summary.total ? Math.round((summary.done / summary.total) * 100) : 0;
  const shown = onlyPending ? rows.filter(r => !r.done) : rows;
  const minDate = addDays(today, -7);
  const firstName = (me?.name || '').split(' ')[0];

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      {toastNode}

      <div className="rounded-2xl bg-gradient-to-br from-violet-600 via-fuchsia-600 to-pink-600 text-white p-5 shadow-lg shadow-fuchsia-200">
        <div className="flex items-center justify-between gap-2">
          <button disabled={date <= minDate} onClick={() => setDate(addDays(date, -1))} className="p-2 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-30" aria-label="Önceki gün"><ChevronLeft className="w-5 h-5" /></button>
          <div className="text-center">
            <p className="text-xs text-white/80 font-medium">{date === today ? `Merhaba ${firstName}, bugünün paylaşımları` : 'Geçmiş gün düzeltmesi'}</p>
            <p className="text-lg font-extrabold">{date === today ? 'Bugün · ' : ''}{fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          </div>
          <button disabled={date >= today} onClick={() => setDate(addDays(date, 1))} className="p-2 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-30" aria-label="Sonraki gün"><ChevronRight className="w-5 h-5" /></button>
        </div>
        <div className="mt-4 flex items-end justify-between">
          <p><span className="text-4xl font-black">{summary.done}</span><span className="text-lg font-bold text-white/70"> / {summary.total} hesap</span></p>
          <p className="text-sm font-bold">%{pct}</p>
        </div>
        <div className="mt-2 h-2.5 bg-white/20 rounded-full overflow-hidden">
          <div className="h-full bg-white rounded-full transition-all" style={{ width: `${pct}%` }} />
        </div>
        <div className="grid grid-cols-3 gap-2 mt-3">
          {CONTENT_KINDS.map(k => (
            <div key={k.id} className="rounded-xl bg-white/15 px-2.5 py-2 text-center">
              <p className="text-xl font-extrabold leading-none">{summary.byType[k.id] || 0}</p>
              <p className="text-[11px] text-white/85 mt-1">{k.label}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 px-1">
        <p className="text-xs text-slate-500">Paylaştığın türe dokun, işaret anında yöneticiye düşer. Yanlışsa tekrar dokun.</p>
        <button onClick={() => setOnlyPending(v => !v)} className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold border ${onlyPending ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}>
          {onlyPending ? 'Tümünü göster' : `Bekleyenler (${summary.total - summary.done})`}
        </button>
      </div>

      {rows.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300">
          <EmptyState icon={Film} title="Size atanmış müşteri yok" text="Yönetici müşteri kartında sizi editör olarak seçtiğinde işletmeler burada sıralanır." />
        </div>
      ) : shown.length === 0 ? (
        <div className="bg-white rounded-2xl border border-emerald-200"><EmptyState icon={Check} title="Hepsi tamam! 🎉" text="Bugün tüm hesaplara paylaşım işaretlendi." /></div>
      ) : (
        <ol className="space-y-2.5">
          {shown.map((r) => (
            <li key={r.id} className={`bg-white rounded-2xl border shadow-sm p-3.5 border-l-4 ${r.done ? 'border-l-emerald-500 border-slate-200' : 'border-l-slate-300 border-slate-200'}`}>
              <div className="flex items-start gap-2">
                <span className="mt-0.5 w-6 h-6 shrink-0 rounded-lg bg-slate-100 text-slate-500 text-xs font-bold flex items-center justify-center">{rows.indexOf(r) + 1}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-bold text-slate-900 truncate">{r.name}</p>
                    {r.done && <Check className="w-4 h-4 text-emerald-600 shrink-0" />}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5 text-[11px] text-slate-500">
                    {r.instagram && <a href={instagramLink(r.instagram)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-pink-600 font-medium"><InstagramIcon className="w-3 h-3" />Instagram</a>}
                    {r.drive_link && <a href={safeUrl(r.drive_link)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sky-600 font-medium"><FolderOpen className="w-3 h-3" />Drive</a>}
                    {r.lastAt && <span>Son işaret {r.lastAt}</span>}
                    {!r.planned && <span className="text-slate-400">Bugün paylaşım günü değil</span>}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-3">
                {CONTENT_KINDS.map(k => {
                  const v = r.types[k.id];
                  const Icon = v ? Check : k.icon;
                  return (
                    <button key={k.id} onClick={() => toggle(r, k.id)} aria-pressed={Boolean(v)}
                      className={`flex flex-col items-center justify-center gap-0.5 py-2.5 rounded-xl border-2 text-sm font-bold transition active:scale-[0.97] ${v ? k.on : `bg-white ${k.off}`}`}>
                      <span className="inline-flex items-center gap-1"><Icon className="w-4 h-4" />{k.label}</span>
                      <span className={`text-[10px] font-medium ${v ? 'text-white/85' : 'text-slate-400'}`}>{v ? (v.at || 'işaretli') : 'paylaşmadım'}</span>
                    </button>
                  );
                })}
              </div>
              {r.tasks.map(t => (
                <div key={t.id} className="mt-2.5 flex items-center gap-2 text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-3 py-2">
                  <Megaphone className="w-4 h-4 shrink-0" />
                  <span className="flex-1 min-w-0"><b>{t.title.replace(` — ${r.name}`, '')}</b>{t.description ? `: ${t.description}` : ''}{t.due_date ? ` · ${fmtDate(t.due_date)}` : ''}</span>
                  <button onClick={() => finishTask(t)} className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold">Paylaştım</button>
                </div>
              ))}
            </li>
          ))}
        </ol>
      )}

      {day.otherTasks?.length > 0 && (
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800 mb-2 mt-2"><Inbox className="w-4 h-4 text-indigo-600" />Diğer işlerin ({day.otherTasks.length})</h3>
          <div className="space-y-3">
            {day.otherTasks.map(t => <TaskCard key={t.id} task={t} me={me} staff={staff} onChanged={() => load()} notify={notify} />)}
          </div>
        </div>
      )}
    </div>
  );
}
