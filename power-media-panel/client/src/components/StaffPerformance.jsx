import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Users, BarChart3, PhoneCall } from 'lucide-react';
import { getPerfReport } from '../api';
import { PANEL_ROLES } from './TeamView';
import CallReport from './CallReport';
import { Avatar, fmtDate, errMsg, Spinner, EmptyState, useToast } from './shared';

const PERIODS = [{ v: 7, l: '7 gün' }, { v: 14, l: '14 gün' }, { v: 30, l: '30 gün' }];

// Her personelin işine göre gösterilen ölçüler
const METRICS = {
  reels: { label: 'Reels', short: 'R', cls: 'text-violet-700 bg-violet-50' },
  post: { label: 'Gönderi', short: 'G', cls: 'text-sky-700 bg-sky-50' },
  story: { label: 'Story', short: 'S', cls: 'text-pink-700 bg-pink-50' },
  calls: { label: 'Arama', short: 'ara', cls: 'text-indigo-700 bg-indigo-50' },
  visits: { label: 'Ziyaret', short: 'ziy', cls: 'text-rose-700 bg-rose-50' },
  appts: { label: 'Randevu', short: 'rnd', cls: 'text-emerald-700 bg-emerald-50' },
  shoots: { label: 'Çekim', short: 'çekim', cls: 'text-sky-700 bg-sky-50' }
};
const FOCUS_METRICS = {
  icerik: ['reels', 'post', 'story'],
  saha: ['calls', 'visits', 'appts'],
  cekim: ['shoots'],
  genel: ['calls', 'visits', 'shoots', 'reels', 'post', 'story']
};
const metricsOf = (p) => {
  const base = FOCUS_METRICS[p.focus] || FOCUS_METRICS.genel;
  // Başka işler de yaptıysa (ör. Berat arama yaptıysa) onları da göster
  const extra = Object.keys(METRICS).filter(k => !base.includes(k) && p.total[k] > 0 && k !== 'appts');
  const list = p.focus === 'genel' ? base.filter(k => p.total[k] > 0) : [...base, ...extra];
  return list.length ? list : base.slice(0, 3);
};

// Yönetici: Berat'ın paylaşımları, Ilgın/Recep'in arama-ziyaretleri, Talha'nın çekimleri gün gün
export default function StaffPerformance({ me }) {
  const [view, setView] = useState('ozet');
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [toastNode, notify] = useToast();

  const load = useCallback(async () => {
    try { setData(await getPerfReport(days)); } catch (err) { notify(errMsg(err), 'error'); }
  }, [days]);
  useEffect(() => { if (view === 'ozet') { setData(null); load(); } }, [load, view]);
  useEffect(() => {
    if (view !== 'ozet') return undefined;
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [load, view]);

  const tabs = (
    <div className="flex gap-1 bg-slate-100 p-1 rounded-xl w-fit">
      <button onClick={() => setView('ozet')} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${view === 'ozet' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}><BarChart3 className="w-3.5 h-3.5" />Personel özeti</button>
      <button onClick={() => setView('arama')} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${view === 'arama' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}><PhoneCall className="w-3.5 h-3.5" />Arama detayı</button>
    </div>
  );
  if (view === 'arama') return <div className="space-y-4">{tabs}<CallReport me={me} /></div>;

  return (
    <div className="space-y-4">
      {toastNode}
      {tabs}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900">Personel Performansı</h2>
          <p className="text-xs text-slate-500">Paylaşım, arama, ziyaret ve çekimler personelin işaretlediği güne göre · her dakika yenilenir</p>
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
        <EmptyState icon={Users} title="Henüz kayıt yok" text="Personel işaretledikçe burada görünür." />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {data.people.map(p => {
              const ms = metricsOf(p);
              return (
                <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Avatar name={p.name} id={p.id} />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{p.name}</div>
                      <div className="text-[11px] text-slate-500">{PANEL_ROLES[p.panel_role]?.label || p.panel_role}</div>
                    </div>
                  </div>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-[10px] uppercase text-slate-400">
                        <th className="text-left font-bold pb-1" />
                        <th className="font-bold pb-1">Bugün</th>
                        <th className="font-bold pb-1">Dün</th>
                        <th className="font-bold pb-1">{days} gün</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ms.map(k => (
                        <tr key={k} className="border-t border-slate-50">
                          <td className="py-1"><span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${METRICS[k].cls}`}>{METRICS[k].label}</span></td>
                          <td className="py-1 text-center font-extrabold text-slate-900">{p.today[k] || <span className="text-slate-300 font-normal">0</span>}</td>
                          <td className="py-1 text-center font-bold text-slate-700">{p.yesterday[k] || <span className="text-slate-300 font-normal">0</span>}</td>
                          <td className="py-1 text-center font-bold text-slate-700">{p.total[k]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] uppercase text-slate-400 border-b border-slate-100">
                  <th className="text-left font-bold px-3 py-2 sticky left-0 bg-white">Gün</th>
                  {data.people.map(p => <th key={p.id} className="font-bold px-3 py-2 whitespace-nowrap">{p.name.split(' ')[0]}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.dates.map(date => {
                  const isToday = date === data.today;
                  const sunday = new Date(date + 'T12:00:00').getDay() === 0;
                  return (
                    <tr key={date} className={`border-b border-slate-50 ${isToday ? 'bg-indigo-50/50' : ''}`}>
                      <td className={`px-3 py-2 whitespace-nowrap sticky left-0 font-semibold ${isToday ? 'bg-indigo-50' : 'bg-white'} ${sunday ? 'text-slate-400' : 'text-slate-700'}`}>
                        {isToday ? 'Bugün' : fmtDate(date)}
                      </td>
                      {data.people.map(p => {
                        const d = p.days[date];
                        const parts = d ? metricsOf(p).filter(k => d[k] > 0) : [];
                        return (
                          <td key={p.id} className="px-2 py-2 text-center">
                            {parts.length ? (
                              <div className="flex flex-wrap justify-center gap-1">
                                {parts.map(k => (
                                  <span key={k} className={`text-[11px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap ${METRICS[k].cls}`}>{d[k]} {METRICS[k].short}</span>
                                ))}
                              </div>
                            ) : <span className="text-slate-300">–</span>}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-400">
            R = Reels, G = Gönderi, S = Story (editörün Paylaşımlarım ekranındaki işaretleri) · ara = arama (yalnızca Arama Ekranı'ndan: "Ara"ya basılan ya da sonucu girilen, elle giriş yok) ·
            ziy = ziyaret (tamamlanan ziyaret/satış görevleri + elle girilen) · rnd = alınan randevu · çekim = tamamlanan çekim görevleri + elle girilen.
          </p>
        </>
      )}
    </div>
  );
}
