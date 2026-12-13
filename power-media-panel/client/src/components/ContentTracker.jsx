import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Film, Check, Minus, CalendarRange, ListChecks } from 'lucide-react';
import { getContentDay } from '../api';
import ContentBoard from './ContentBoard';
import { CONTENT_KINDS } from './EditorDay';
import { Avatar, todayTR, addDays, fmtDate, errMsg, Spinner, EmptyState, useToast } from './shared';

// Yönetici / müdür: editörün gün içinde hangi hesaba ne paylaştığını takip eder
export default function ContentTracker({ me }) {
  const today = todayTR();
  const [view, setView] = useState('gun');
  const [date, setDate] = useState(today);
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('hepsi');
  const [toastNode, notify] = useToast();

  const load = useCallback(async () => {
    try {
      setData(await getContentDay({ date }));
    } catch (err) {
      notify(errMsg(err), 'error');
    }
  }, [date]);

  useEffect(() => { if (view === 'gun') { setData(null); load(); } }, [load, view]);
  // Bugünü izlerken her dakika yenile
  useEffect(() => {
    if (view !== 'gun' || date !== today) return undefined;
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [load, view, date, today]);

  const tabs = (
    <div className="flex gap-1 bg-slate-100 p-1 rounded-xl w-fit">
      <button onClick={() => setView('gun')} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${view === 'gun' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}><ListChecks className="w-3.5 h-3.5" />Günlük takip</button>
      <button onClick={() => setView('hafta')} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${view === 'hafta' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}><CalendarRange className="w-3.5 h-3.5" />Haftalık hedefler</button>
    </div>
  );

  if (view === 'hafta') return <div className="space-y-4">{tabs}<ContentBoard me={me} /></div>;
  if (!data) return <div className="space-y-4">{tabs}<Spinner /></div>;

  const rows = data.rows.filter(r => filter === 'hepsi' || (filter === 'bekleyen' ? !r.done : r.done));
  const hist = data.rows[0]?.history || [];

  return (
    <div className="space-y-4">
      {toastNode}
      {tabs}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2"><Film className="w-5 h-5 text-violet-600" />Paylaşım Takibi</h2>
            <p className="text-xs text-slate-500 mt-0.5">Editörün işaretlediği Reels / Story / Gönderi. {date === today && 'Ekran her dakika kendini yeniler.'}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button onClick={() => setDate(addDays(date, -1))} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50" aria-label="Önceki gün"><ChevronLeft className="w-4 h-4" /></button>
            <span className="text-sm font-bold text-slate-800 min-w-[120px] text-center">{date === today ? 'Bugün' : fmtDate(date)}</span>
            <button disabled={date >= today} onClick={() => setDate(addDays(date, 1))} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 disabled:opacity-30" aria-label="Sonraki gün"><ChevronRight className="w-4 h-4" /></button>
            <button onClick={load} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50" title="Yenile"><RefreshCw className="w-4 h-4" /></button>
          </div>
        </div>

        {/* Editör özetleri */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
          {data.editors.map(e => {
            const pct = e.total ? Math.round((e.done / e.total) * 100) : 0;
            return (
              <div key={e.editor_user_id || 'none'} className="rounded-xl border border-slate-200 p-3.5">
                <div className="flex items-center gap-3">
                  <Avatar name={e.editor_name} id={e.editor_user_id} size="w-10 h-10 text-sm" />
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-slate-900 truncate">{e.editor_name}</p>
                    <p className="text-xs text-slate-500"><b className="text-slate-800">{e.total}</b> hesaptan <b className={pct === 100 ? 'text-emerald-600' : 'text-violet-700'}>{e.done}</b> tanesine paylaşım yapıldı{e.lastAt ? ` · son işaret ${e.lastAt}` : ''}</p>
                  </div>
                  <span className={`text-lg font-black ${pct === 100 ? 'text-emerald-600' : pct >= 50 ? 'text-violet-700' : 'text-rose-600'}`}>%{pct}</span>
                </div>
                <div className="mt-2.5 h-2 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full rounded-full ${pct === 100 ? 'bg-emerald-500' : 'bg-violet-500'}`} style={{ width: `${pct}%` }} /></div>
                <div className="grid grid-cols-4 gap-1.5 mt-2.5 text-center">
                  {CONTENT_KINDS.map(k => (
                    <div key={k.id} className="rounded-lg bg-slate-50 py-1.5"><p className="text-base font-extrabold text-slate-800 leading-none">{e.byType[k.id] || 0}</p><p className="text-[10px] text-slate-500 mt-0.5">{k.label}</p></div>
                  ))}
                  <div className="rounded-lg bg-rose-50 py-1.5"><p className="text-base font-extrabold text-rose-600 leading-none">{e.total - e.done}</p><p className="text-[10px] text-rose-500 mt-0.5">Bekleyen</p></div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex gap-1">
        {[['hepsi', `Hepsi (${data.rows.length})`], ['bekleyen', `Paylaşılmayan (${data.rows.filter(r => !r.done).length})`], ['tamam', `Paylaşılan (${data.rows.filter(r => r.done).length})`]].map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} className={`px-3 py-2 rounded-xl text-xs font-semibold border ${filter === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}>{l}</button>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {rows.length === 0 ? <EmptyState icon={Film} title="Kayıt yok" /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[340px]">
              <thead>
                <tr className="text-[11px] text-slate-400 text-left bg-slate-50">
                  <th className="font-semibold py-2.5 px-3">İşletme</th>
                  {CONTENT_KINDS.map(k => <th key={k.id} className="font-semibold text-center px-1">{k.label}</th>)}
                  <th className="font-semibold text-center px-2 hidden sm:table-cell">Son 7 gün</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id} className={`border-t border-slate-100 ${r.done ? '' : 'bg-rose-50/30'}`}>
                    <td className="py-2.5 px-3">
                      <p className="font-semibold text-slate-800">{r.name}</p>
                      <p className="text-[11px] text-slate-400">{r.editor_name || 'Editör yok'}{r.lastAt ? ` · ${r.lastAt}` : ''}</p>
                    </td>
                    {CONTENT_KINDS.map(k => (
                      <td key={k.id} className="text-center px-1">
                        {r.types[k.id]
                          ? <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-1.5 py-1 rounded-lg ${k.on}`}><Check className="w-3 h-3" /><span className="hidden sm:inline">{r.types[k.id].at || ''}</span></span>
                          : <Minus className="w-4 h-4 text-slate-300 mx-auto" />}
                      </td>
                    ))}
                    <td className="px-2 hidden sm:table-cell">
                      <div className="flex justify-center gap-0.5">
                        {(r.history || []).map(h => (
                          <span key={h.date} title={`${fmtDate(h.date)}: ${h.types.length ? h.types.map(t => CONTENT_KINDS.find(k => k.id === t)?.label).join(', ') : 'paylaşım yok'}`}
                            className={`w-3.5 h-5 rounded ${h.types.length >= 2 ? 'bg-emerald-500' : h.types.length === 1 ? 'bg-emerald-300' : 'bg-slate-200'}`} />
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {hist.length > 0 && <p className="hidden sm:block text-[10px] text-slate-400 px-3 py-2 border-t border-slate-100">Son 7 gün: koyu yeşil = 2+ tür, açık yeşil = 1 tür, gri = paylaşım yok ({fmtDate(hist[0].date, { day: 'numeric', month: 'short' })} – {fmtDate(hist[hist.length - 1].date, { day: 'numeric', month: 'short' })})</p>}
      </div>
    </div>
  );
}
