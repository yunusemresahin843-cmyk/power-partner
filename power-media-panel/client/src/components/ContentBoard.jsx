import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, FolderOpen, Image, Film, Sparkles, X, Megaphone, CheckCircle2, AlertTriangle, Clock, LayoutGrid, List, CalendarCog } from 'lucide-react';
import InstagramIcon from './InstagramIcon';
import { getContentBoard, addContentLog, deleteContentLog, setPostingDays } from '../api';
import { Modal, btnPrimary, btnGhost, WEEKDAYS, todayTR, addDays, fmtDate, relDay, daysSince, instagramLink, safeUrl, errMsg, Spinner, EmptyState, useToast } from './shared';

const CONTENT_TYPES = {
  post: { label: 'Post', icon: Image, on: 'bg-indigo-600 text-white border-indigo-600', off: 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50', dot: 'bg-indigo-500' },
  reels: { label: 'Reels', icon: Film, on: 'bg-pink-600 text-white border-pink-600', off: 'bg-white text-pink-700 border-pink-200 hover:bg-pink-50', dot: 'bg-pink-500' },
  story: { label: 'Story', icon: Sparkles, on: 'bg-amber-500 text-white border-amber-500', off: 'bg-white text-amber-700 border-amber-200 hover:bg-amber-50', dot: 'bg-amber-500' }
};

const STATE = {
  eksik: { label: 'Eksik var', cls: 'bg-rose-50 text-rose-700 border-rose-200', icon: AlertTriangle, order: 0 },
  bugun_bekliyor: { label: 'Bugün paylaşım günü', cls: 'bg-amber-50 text-amber-700 border-amber-200', icon: Clock, order: 1 },
  tamam: { label: 'Yolunda', cls: 'bg-slate-50 text-slate-600 border-slate-200', icon: CheckCircle2, order: 2 },
  hedef_tamam: { label: 'Haftalık hedef tamam', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2, order: 3 }
};

export default function ContentBoard({ me, compact = false }) {
  const today = todayTR();
  const [refDate, setRefDate] = useState(today);
  const [selectedDate, setSelectedDate] = useState(today);
  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [onlyMine, setOnlyMine] = useState(!me?.is_manager);
  const [view, setView] = useState('list');
  const [busyKey, setBusyKey] = useState(null);
  const [daysOpen, setDaysOpen] = useState(false);
  const [toastNode, notify] = useToast();

  const load = useCallback(async () => {
    try {
      setBoard(await getContentBoard(refDate));
    } catch (err) {
      notify(errMsg(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [refDate]);

  useEffect(() => { load(); }, [load]);

  const mineCount = board?.rows.filter(r => Number(r.editor_user_id) === Number(me?.id)).length || 0;
  const rows = useMemo(() => {
    if (!board) return [];
    let list = board.rows;
    if (onlyMine && mineCount > 0) list = list.filter(r => Number(r.editor_user_id) === Number(me?.id));
    return [...list].sort((a, b) => (STATE[a.state].order - STATE[b.state].order) || (b.todayPlanned - a.todayPlanned) || a.name.localeCompare(b.name, 'tr'));
  }, [board, onlyMine, mineCount, me]);

  const add = async (row, type) => {
    setBusyKey(`${row.id}:${type}`);
    try {
      await addContentLog({ client_id: row.id, content_type: type, log_date: selectedDate });
      notify(`${row.name}: ${CONTENT_TYPES[type].label} işaretlendi ✓`);
      await load();
    } catch (err) {
      notify(errMsg(err), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const undo = async (log) => {
    try {
      await deleteContentLog(log.id);
      await load();
    } catch (err) {
      notify(errMsg(err), 'error');
    }
  };

  if (loading) return <Spinner />;
  if (!board) return null;

  const selectableDays = board.days.filter(d => d <= today);
  const totals = rows.reduce((s, r) => ({ done: s.done + r.feedDone, target: s.target + r.feedTarget, plannedToday: s.plannedToday + (r.todayPlanned ? 1 : 0), doneToday: s.doneToday + (r.todayPlanned && r.todayDone ? 1 : 0), behind: s.behind + (r.state === 'eksik' ? 1 : 0) }), { done: 0, target: 0, plannedToday: 0, doneToday: 0, behind: 0 });

  return (
    <div className="space-y-4">
      {toastNode}
      {/* Başlık & kontroller */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2"><Film className="w-5 h-5 text-violet-600" />İçerik & Paylaşım Takibi</h2>
            <p className="text-xs text-slate-500 mt-0.5">Paylaştığınız her içerik için ilgili butona dokunun. Planlı günler ve haftalık paket hedefleri otomatik izlenir.</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button onClick={() => { const d = addDays(board.weekStart, -7); setRefDate(d); setSelectedDate(addDays(d, 6)); }} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50"><ChevronLeft className="w-4 h-4" /></button>
            <span className="text-xs font-semibold text-slate-700 px-2 whitespace-nowrap">{fmtDate(board.weekStart, { day: 'numeric', month: 'short' })} – {fmtDate(board.weekEnd, { day: 'numeric', month: 'short' })}</span>
            <button disabled={board.weekEnd >= today} onClick={() => { const d = addDays(board.weekStart, 7); const nd = d > today ? today : d; setRefDate(nd); setSelectedDate(addDays(d, 6) > today ? today : addDays(d, 6)); }} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 disabled:opacity-40"><ChevronRight className="w-4 h-4" /></button>
            {!compact && (
              <div className="ml-2 flex bg-slate-100 rounded-xl p-0.5">
                <button onClick={() => setView('list')} className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 ${view === 'list' ? 'bg-white shadow text-slate-900' : 'text-slate-500'}`}><List className="w-3.5 h-3.5" />Liste</button>
                <button onClick={() => setView('grid')} className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 ${view === 'grid' ? 'bg-white shadow text-slate-900' : 'text-slate-500'}`}><LayoutGrid className="w-3.5 h-3.5" />Haftalık tablo</button>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4">
          <Stat label="Bu hafta paylaşım" value={`${totals.done}/${totals.target}`} pct={totals.target ? totals.done / totals.target : 0} />
          <Stat label="Bugün planlı" value={`${totals.doneToday}/${totals.plannedToday}`} pct={totals.plannedToday ? totals.doneToday / totals.plannedToday : 1} />
          <Stat label="Eksiği olan" value={totals.behind} tone={totals.behind ? 'rose' : 'emerald'} />
          <Stat label="Müşteri" value={rows.length} />
        </div>

        {rows.length > 0 && totals.plannedToday === 0 && board.today >= board.weekStart && board.today <= board.weekEnd && (
          <div className="mt-3 text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-3 py-2 flex flex-wrap items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Bugün hiçbir müşterinin paylaşım günü değil. Her gün paylaşım yapılıyorsa paylaşım günlerini güncelleyin.</span>
            {me?.is_manager && <button onClick={() => setDaysOpen(true)} className="ml-auto font-bold underline">Günleri düzenle</button>}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 mt-4">
          {view === 'list' && (
            <div className="flex gap-1 overflow-x-auto">
              {selectableDays.map(d => (
                <button key={d} onClick={() => setSelectedDate(d)} className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap ${selectedDate === d ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
                  {d === today ? 'Bugün' : fmtDate(d, { weekday: 'short', day: 'numeric' })}
                </button>
              ))}
            </div>
          )}
          {me?.is_manager && rows.length > 0 && (
            <button onClick={() => setDaysOpen(true)} className={btnGhost + ' !py-1.5 text-xs'}><CalendarCog className="w-3.5 h-3.5" />Paylaşım günleri</button>
          )}
          {mineCount > 0 && (
            <label className="ml-auto flex items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer">
              <input type="checkbox" className="accent-indigo-600" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
              Sadece bana atanan müşteriler ({mineCount})
            </label>
          )}
        </div>
      </div>

      {daysOpen && <PostingDaysModal onClose={() => setDaysOpen(false)} onSaved={(msg) => { setDaysOpen(false); notify(msg); load(); }} notify={notify} />}

      {rows.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200"><EmptyState icon={Film} title="Aktif müşteri yok" text="Müşteriler sekmesinden sözleşmeli işletme eklendiğinde burada listelenir." /></div>
      ) : view === 'grid' ? (
        <WeekGrid board={board} rows={rows} today={today} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {rows.map(row => {
            const st = STATE[row.state];
            const StIcon = st.icon;
            const dayLogs = row.byDay[selectedDate] || [];
            const plannedSel = row.posting_days.includes(((new Date(`${selectedDate}T00:00:00Z`).getUTCDay() + 6) % 7) + 1);
            const shootAgo = row.lastShoot ? daysSince(row.lastShoot.date, today) : null;
            return (
              <div key={row.id} className={`bg-white rounded-2xl border shadow-sm p-4 ${row.state === 'eksik' ? 'border-rose-200' : row.state === 'bugun_bekliyor' ? 'border-amber-200' : 'border-slate-200'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="font-bold text-slate-900 truncate">{row.name}</h4>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
                      {row.instagram && <a href={instagramLink(row.instagram)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-pink-600 hover:underline"><InstagramIcon className="w-3 h-3" />{row.instagram.replace(/^https?:\/\/(www\.)?instagram\.com\//, '@').replace(/\/$/, '')}</a>}
                      <span>Günler: {row.posting_days.map(d => WEEKDAYS[d - 1]).join(', ') || '—'}</span>
                      {row.editor_name && <span>· {row.editor_name}</span>}
                    </div>
                  </div>
                  <span className={`shrink-0 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-full border ${st.cls}`}><StIcon className="w-3 h-3" />{row.state === 'eksik' ? `${row.deficit} eksik` : st.label}</span>
                </div>

                {/* Haftalık ilerleme */}
                <div className="grid grid-cols-3 gap-2 mt-3">
                  {Object.entries(CONTENT_TYPES).map(([k, ct]) => {
                    const target = row.targets[k];
                    const done = row.counts[k] || 0;
                    if (!target && !done) return <div key={k} className="text-[11px] text-slate-300 text-center py-1.5 border border-dashed border-slate-200 rounded-lg">{ct.label} yok</div>;
                    return (
                      <div key={k} className="rounded-lg bg-slate-50 border border-slate-100 px-2 py-1.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600"><span>{ct.label}</span><span className={done >= target && target ? 'text-emerald-600' : ''}>{done}/{target}</span></div>
                        <div className="h-1.5 bg-slate-200 rounded-full mt-1 overflow-hidden"><div className={`h-full ${ct.dot}`} style={{ width: `${Math.min(100, target ? (done / target) * 100 : 100)}%` }} /></div>
                      </div>
                    );
                  })}
                </div>

                {/* Seçili gün tikleri */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500 mr-1">{selectedDate === today ? 'Bugün' : fmtDate(selectedDate, { day: 'numeric', month: 'short' })}{plannedSel ? ' (planlı gün)' : ''}:</span>
                  {Object.entries(CONTENT_TYPES).map(([k, ct]) => {
                    const Icon = ct.icon;
                    const n = dayLogs.filter(l => l.content_type === k).length;
                    return (
                      <button key={k} disabled={busyKey === `${row.id}:${k}`} onClick={() => add(row, k)}
                        className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl border text-xs font-bold transition active:scale-95 disabled:opacity-50 ${n ? ct.on : ct.off}`}>
                        <Icon className="w-3.5 h-3.5" />{n ? `${ct.label} ✓${n > 1 ? ` ×${n}` : ''}` : `+ ${ct.label}`}
                      </button>
                    );
                  })}
                </div>
                {dayLogs.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {dayLogs.map(l => (
                      <span key={l.id} className="inline-flex items-center gap-1 text-[10px] bg-slate-100 text-slate-600 rounded-md pl-1.5 pr-0.5 py-0.5">
                        {CONTENT_TYPES[l.content_type]?.label} · {l.user_name || '—'}
                        {(me?.is_manager || Number(l.user_id) === Number(me?.id)) && <button onClick={() => undo(l)} className="p-0.5 hover:text-rose-600" title="Geri al"><X className="w-3 h-3" /></button>}
                      </span>
                    ))}
                  </div>
                )}

                {/* Materyal ve bekleyen içerik görevleri */}
                <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2 text-[11px]">
                  {row.lastShoot ? (
                    <span className={`inline-flex items-center gap-1 ${shootAgo <= 3 ? 'text-emerald-700 font-semibold' : 'text-slate-500'}`}>
                      {shootAgo <= 3 && '🆕 '}Son çekim: {relDay(row.lastShoot.date.slice(0, 10), today)}
                    </span>
                  ) : <span className="text-slate-400">Henüz çekim yapılmadı</span>}
                  {(row.lastShoot?.drive_link || row.drive_link) && (
                    <a href={safeUrl(row.lastShoot?.drive_link || row.drive_link)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 font-semibold hover:bg-sky-100"><FolderOpen className="w-3 h-3" />Drive materyalleri</a>
                  )}
                </div>
                {row.openContentTasks.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {row.openContentTasks.map(t => (
                      <div key={t.id} className="flex items-start gap-1.5 text-[11px] bg-violet-50 border border-violet-200 text-violet-800 rounded-lg px-2 py-1.5">
                        <Megaphone className="w-3.5 h-3.5 shrink-0 mt-px" />
                        <span><b>{t.title}</b>{t.description ? ` — ${t.description}` : ''} · {relDay(t.due_date, today)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, pct, tone }) {
  const color = tone === 'rose' ? 'text-rose-600' : tone === 'emerald' ? 'text-emerald-600' : 'text-slate-900';
  return (
    <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2">
      <p className="text-[11px] text-slate-500 font-medium">{label}</p>
      <p className={`text-lg font-extrabold ${color}`}>{value}</p>
      {pct !== undefined && <div className="h-1 bg-slate-200 rounded-full overflow-hidden"><div className="h-full bg-indigo-500" style={{ width: `${Math.min(100, pct * 100)}%` }} /></div>}
    </div>
  );
}

function WeekGrid({ board, rows, today }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
      <table className="w-full text-xs min-w-[720px]">
        <thead>
          <tr className="bg-slate-50 text-slate-500">
            <th className="text-left font-semibold px-3 py-2.5 sticky left-0 bg-slate-50">Müşteri</th>
            {board.days.map((d, i) => (
              <th key={d} className={`font-semibold px-2 py-2.5 text-center ${d === today ? 'text-indigo-700' : ''}`}>{WEEKDAYS[i]}<br /><span className="font-normal">{fmtDate(d, { day: 'numeric' })}</span></th>
            ))}
            <th className="font-semibold px-3 py-2.5 text-center">Hafta</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.id} className="border-t border-slate-100">
              <td className="px-3 py-2 font-semibold text-slate-800 sticky left-0 bg-white whitespace-nowrap">{r.name}<div className="text-[10px] font-normal text-slate-400">{r.editor_name || 'Editör atanmamış'}</div></td>
              {board.days.map((d, i) => {
                const logs = r.byDay[d] || [];
                const planned = r.posting_days.includes(i + 1);
                const missed = planned && d < today && !logs.some(l => l.content_type !== 'story');
                return (
                  <td key={d} className={`px-1.5 py-2 text-center align-middle ${planned ? 'bg-indigo-50/60' : ''} ${d === today ? 'ring-1 ring-inset ring-indigo-300' : ''}`}>
                    <div className="flex flex-wrap justify-center gap-0.5">
                      {logs.map(l => <span key={l.id} title={`${CONTENT_TYPES[l.content_type]?.label} · ${l.user_name || ''}`} className={`w-2.5 h-2.5 rounded-full ${CONTENT_TYPES[l.content_type]?.dot}`} />)}
                      {!logs.length && (missed ? <span className="text-rose-500 font-bold">!</span> : planned && d >= today ? <span className="text-slate-300">○</span> : null)}
                    </div>
                  </td>
                );
              })}
              <td className={`px-3 py-2 text-center font-bold ${r.state === 'eksik' ? 'text-rose-600' : r.feedDone >= r.feedTarget ? 'text-emerald-600' : 'text-slate-700'}`}>{r.feedDone}/{r.feedTarget}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap gap-3 px-3 py-2.5 border-t border-slate-100 text-[11px] text-slate-500">
        {Object.values(CONTENT_TYPES).map(ct => <span key={ct.label} className="inline-flex items-center gap-1"><span className={`w-2.5 h-2.5 rounded-full ${ct.dot}`} />{ct.label}</span>)}
        <span className="inline-flex items-center gap-1"><span className="w-3 h-3 bg-indigo-50 border border-indigo-100" />Planlı paylaşım günü</span>
        <span className="inline-flex items-center gap-1"><b className="text-rose-500">!</b> Planlı günde paylaşım yapılmadı</span>
      </div>
    </div>
  );
}

function PostingDaysModal({ onClose, onSaved, notify }) {
  const [days, setDays] = useState([1, 2, 3, 4, 5, 6]);
  const [saving, setSaving] = useState(false);
  const toggle = (d) => setDays(x => (x.includes(d) ? x.filter(v => v !== d) : [...x, d].sort()));
  const save = async () => {
    setSaving(true);
    try {
      onSaved((await setPostingDays({ days })).message);
    } catch (err) {
      notify(errMsg(err), 'error');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Paylaşım günleri (tüm aktif müşteriler)"
      subtitle="Seçilen günlerde her müşteri editörün 'bugün paylaşım yapılacak' listesine düşer."
      footer={<><button className={btnGhost} onClick={onClose}>Vazgeç</button><button className={btnPrimary} disabled={saving || !days.length} onClick={save}>{saving ? 'Kaydediliyor…' : 'Tüm müşterilere uygula'}</button></>}>
      <div className="flex gap-1.5">
        {WEEKDAYS.map((d, i) => (
          <button key={d} type="button" onClick={() => toggle(i + 1)} className={`flex-1 py-2.5 rounded-lg text-xs font-bold border ${days.includes(i + 1) ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-500 border-slate-200'}`}>{d}</button>
        ))}
      </div>
      <div className="flex gap-2 mt-3 text-xs">
        <button className="underline text-indigo-600" onClick={() => setDays([1, 2, 3, 4, 5, 6, 7])}>Her gün</button>
        <button className="underline text-indigo-600" onClick={() => setDays([1, 2, 3, 4, 5, 6])}>Pzt–Cmt</button>
        <button className="underline text-indigo-600" onClick={() => setDays([1, 2, 3, 4, 5])}>Hafta içi</button>
      </div>
      <p className="text-[11px] text-slate-500 mt-3">Tek bir müşterinin günlerini farklı yapmak için Müşteriler sayfasından o müşteriyi düzenleyin. Haftalık post/reels hedefi de müşteri kartından ayarlanır.</p>
    </Modal>
  );
}
