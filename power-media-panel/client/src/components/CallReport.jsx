import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, PhoneCall, CalendarCheck, TrendingUp, Clock } from 'lucide-react';
import { getCallReport } from '../api';
import { PANEL_ROLES } from './TeamView';
import { Avatar, fmtDate, errMsg, Spinner, EmptyState, useToast } from './shared';

const PERIODS = [{ v: 7, l: '7 gün' }, { v: 14, l: '14 gün' }, { v: 30, l: '30 gün' }];
const RESULT_ORDER = ['randevu', 'tekrar', 'ulasilamadi', 'olumsuz', 'gecersiz', 'arandi'];
const RESULT_COLORS = {
  randevu: 'bg-emerald-500', tekrar: 'bg-amber-400', ulasilamadi: 'bg-slate-400', olumsuz: 'bg-rose-400', gecersiz: 'bg-slate-300', arandi: 'bg-indigo-300'
};

// Yönetici: personelin gün gün kaç arama yaptığını ve kaç randevu aldığını izler
export default function CallReport() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [toastNode, notify] = useToast();

  const load = useCallback(async () => {
    try { setData(await getCallReport(days)); } catch (err) { notify(errMsg(err), 'error'); }
  }, [days]);
  useEffect(() => { setData(null); load(); }, [load]);
  useEffect(() => { const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);

  const label = (r) => data?.resultLabels?.[r]?.label || data?.resultLabels?.[r] || r;

  return (
    <div className="space-y-4">
      {toastNode}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900">Arama Performansı</h2>
          <p className="text-xs text-slate-500">Kim, hangi gün kaç işletmeyi aradı · her dakika yenilenir</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
            {PERIODS.map(p => (
              <button key={p.v} onClick={() => setDays(p.v)} className={`px-3 py-1.5 rounded-lg text-xs font-bold ${days === p.v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{p.l}</button>
            ))}
          </div>
          <button onClick={load} className="p-2 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50" title="Yenile"><RefreshCw className="w-4 h-4" /></button>
        </div>
      </div>

      {!data ? <Spinner /> : data.people.length === 0 ? (
        <EmptyState icon={PhoneCall} title="Henüz arama yok" text="Personel Arama Ekranı'ndan arama sonucu girdikçe burada görünür." />
      ) : (
        <>
          {/* Kişi özetleri */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.people.map(p => {
              const total = p.calls || 1;
              return (
                <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Avatar name={p.name} id={p.id} />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-900 truncate">{p.name}</div>
                      <div className="text-[11px] text-slate-500">{PANEL_ROLES[p.panel_role]?.label || p.panel_role}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] uppercase font-bold text-slate-400">Bugün</div>
                      <div className="text-xl font-extrabold text-indigo-600 leading-none">{p.today.calls}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <Stat icon={PhoneCall} label="Arama" value={p.calls} />
                    <Stat icon={CalendarCheck} label="Randevu" value={p.appts} sub={p.calls ? `%${p.apptRate}` : ''} />
                    <Stat icon={TrendingUp} label="Ort./gün" value={p.avgPerDay} sub={`${p.activeDays} gün aktif`} />
                  </div>
                  {p.calls > 0 && (
                    <div>
                      <div className="flex h-2 rounded-full overflow-hidden bg-slate-100">
                        {RESULT_ORDER.filter(r => p.results[r]).map(r => (
                          <div key={r} className={RESULT_COLORS[r]} style={{ width: `${(p.results[r] / total) * 100}%` }} title={`${label(r)}: ${p.results[r]}`} />
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5 text-[11px] text-slate-500">
                        {RESULT_ORDER.filter(r => p.results[r]).map(r => (
                          <span key={r} className="inline-flex items-center gap-1"><span className={`w-2 h-2 rounded-full ${RESULT_COLORS[r]}`} />{label(r)} {p.results[r]}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  {p.today.first && (
                    <div className="text-[11px] text-slate-500 inline-flex items-center gap-1"><Clock className="w-3 h-3" />Bugün {p.today.first.slice(0, 5)} – {p.today.last.slice(0, 5)} arası arama yaptı</div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Gün × kişi tablosu */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] uppercase text-slate-400 border-b border-slate-100">
                  <th className="text-left font-bold px-3 py-2 sticky left-0 bg-white">Gün</th>
                  {data.people.map(p => <th key={p.id} className="font-bold px-3 py-2 whitespace-nowrap">{p.name.split(' ')[0]}</th>)}
                  <th className="font-bold px-3 py-2">Toplam</th>
                </tr>
              </thead>
              <tbody>
                {data.dates.map(date => {
                  const sum = data.people.reduce((s, p) => s + (p.days[date]?.calls || 0), 0);
                  const sumA = data.people.reduce((s, p) => s + (p.days[date]?.appts || 0), 0);
                  const sunday = new Date(date + 'T12:00:00').getDay() === 0;
                  return (
                    <tr key={date} className={`border-b border-slate-50 ${date === data.today ? 'bg-indigo-50/50' : ''}`}>
                      <td className={`px-3 py-2 whitespace-nowrap sticky left-0 font-semibold ${date === data.today ? 'bg-indigo-50' : 'bg-white'} ${sunday ? 'text-slate-400' : 'text-slate-700'}`}>
                        {date === data.today ? 'Bugün' : fmtDate(date)}
                      </td>
                      {data.people.map(p => {
                        const d = p.days[date];
                        return (
                          <td key={p.id} className="px-3 py-2 text-center whitespace-nowrap">
                            {d ? (
                              <span title={d.first ? `${d.first.slice(0, 5)} – ${d.last.slice(0, 5)}` : ''}>
                                <b className="text-slate-900">{d.calls}</b>
                                {d.appts > 0 && <span className="ml-1 text-[11px] font-bold text-emerald-600">+{d.appts} rnd</span>}
                              </span>
                            ) : <span className="text-slate-300">–</span>}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2 text-center font-bold text-slate-700 whitespace-nowrap">
                        {sum || <span className="text-slate-300 font-normal">–</span>}
                        {sumA > 0 && <span className="ml-1 text-[11px] text-emerald-600">+{sumA}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-400">Sadece paneldeki işletmelere yapılan aramalar sayılır: "Ara" butonuna basılması ya da sonuç girilmesi bir aramadır (ikisi birlikte tek arama sayılır). Elle arama girişi yoktur. "rnd" = alınan randevu.</p>
        </>
      )}
    </div>
  );
}

function Stat({ icon: Icon, label, value, sub }) {
  return (
    <div className="bg-slate-50 rounded-xl py-2">
      <div className="text-[10px] uppercase font-bold text-slate-400 inline-flex items-center gap-1"><Icon className="w-3 h-3" />{label}</div>
      <div className="text-lg font-extrabold text-slate-900 leading-tight">{value}</div>
      {sub ? <div className="text-[10px] text-slate-500">{sub}</div> : null}
    </div>
  );
}
