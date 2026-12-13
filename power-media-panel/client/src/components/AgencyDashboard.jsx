import React, { useCallback, useEffect, useState } from 'react';
import { Target, Users, AlertTriangle, Activity, MessageSquareHeart, Film, Pencil, CalendarDays, CheckCircle2, Clock, Wallet, Building2 } from 'lucide-react';
import { getAgencyDashboard, saveAgencyGoal } from '../api';
import { TaskCard } from './tasks';
import { TASK_TYPES, Avatar, Modal, Field, inputCls, btnPrimary, btnGhost, fmtDate, fmtLongToday, money, errMsg, Spinner, useToast } from './shared';

export default function AgencyDashboard({ me, staff, onNavigate }) {
  const [data, setData] = useState(null);
  const [goalOpen, setGoalOpen] = useState(false);
  const [toastNode, notify] = useToast();

  const load = useCallback(() => getAgencyDashboard().then(setData).catch(err => notify(errMsg(err), 'error')), []);
  useEffect(() => { load(); }, [load]);

  if (!data) return <Spinner />;
  const { goal, team, todayTasks, overdue, risks, feedback, activity, content, funnel = {}, pendingAppointments = 0 } = data;
  const pct = Math.min(100, Math.round((goal.current / goal.target) * 100));
  const cardProps = { me, staff, onChanged: load, notify, showAssignee: true };

  return (
    <div className="space-y-5">
      {toastNode}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs text-slate-500">{fmtLongToday()}</p>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Ajans Yönetim Paneli</h1>
        </div>
        <button onClick={() => onNavigate('plan')} className={btnGhost + ' text-xs'}><CalendarDays className="w-4 h-4" />Haftalık plana git</button>
      </div>

      {/* Hedef */}
      <div className="rounded-2xl bg-slate-900 text-white p-5 sm:p-6 shadow-lg">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs text-slate-400 font-semibold uppercase tracking-wide flex items-center gap-1.5"><Target className="w-4 h-4" />Yıllık sözleşme hedefi</p>
            <p className="mt-1"><span className="text-4xl sm:text-5xl font-black">{goal.current}</span><span className="text-xl text-slate-400 font-bold"> / {goal.target}</span></p>
            <p className="text-sm text-slate-300 mt-1">
              {goal.remaining === 0 ? 'Hedefe ulaşıldı! 🎉' : <>Hedefe <b className="text-white">{goal.remaining}</b> sözleşme kaldı · son tarih {fmtDate(goal.deadline, { day: 'numeric', month: 'long' })} (<b className="text-white">{goal.daysLeft} gün</b>)</>}
            </p>
          </div>
          {me?.is_admin && <button onClick={() => setGoalOpen(true)} className="p-2 rounded-xl bg-white/10 hover:bg-white/20" title="Hedefi düzenle"><Pencil className="w-4 h-4" /></button>}
        </div>
        <div className="mt-4 h-3 bg-white/10 rounded-full overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-emerald-400 rounded-full transition-all" style={{ width: `${pct}%` }} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
          <DarkStat label="Gereken tempo" value={goal.remaining ? `${goal.perWeekNeeded} / hafta` : '—'} />
          <DarkStat label="Bu hafta imzalanan" value={goal.thisWeek} />
          <DarkStat label="Bu ay imzalanan" value={goal.thisMonth} />
          <DarkStat label={`Aylık gelir · ${goal.active} işletme × ${money(goal.feePerClient)}`} value={money(goal.monthlyRevenue)} icon={Wallet} />
        </div>
        {goal.setup > 0 && <button onClick={() => onNavigate('clients')} className="mt-3 text-xs text-amber-300 hover:underline">{goal.setup} yeni sözleşme kurulum bekliyor (paket & ekip ataması) →</button>}
      </div>

      {pendingAppointments > 0 && (
        <button onClick={() => onNavigate('appointments')} className="w-full text-left text-sm bg-indigo-50 border border-indigo-200 text-indigo-800 rounded-xl px-4 py-3 flex items-center gap-2">
          <CalendarDays className="w-4 h-4" /> <b>{pendingAppointments}</b> yeni satış randevusu planlanmayı bekliyor. Randevular ekranına git →
        </button>
      )}

      {/* Özet kutucuklar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile icon={Building2} label="Aktif müşteri" value={goal.active} onClick={() => onNavigate('clients')} />
        <Tile icon={Clock} label="Bugünkü görev" value={todayTasks.length} sub={`${overdue.length} gecikmiş`} warn={overdue.length > 0} />
        <Tile icon={Film} label="Bugün paylaşım" value={`${content.doneToday}/${content.planned}`} sub={`Hafta: ${content.weekDone}/${content.weekTarget}`} onClick={() => onNavigate('content')} />
        <Tile icon={AlertTriangle} label="İçeriği eksik müşteri" value={content.behind} warn={content.behind > 0} onClick={() => onNavigate('content')} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 space-y-5">
          {/* Ekip */}
          <Panel title="Ekip durumu" icon={Users}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[560px]">
                <thead>
                  <tr className="text-[11px] text-slate-400 text-left">
                    <th className="font-semibold py-2">Personel</th>
                    <th className="font-semibold text-center">Bugün</th>
                    <th className="font-semibold text-center">Gecikmiş</th>
                    <th className="font-semibold text-center">7 gün</th>
                    <th className="font-semibold text-center">Son 7 günde biten</th>
                    <th className="font-semibold">Sorumlu müşteri</th>
                  </tr>
                </thead>
                <tbody>
                  {team.map(u => (
                    <tr key={u.id} className="border-t border-slate-100">
                      <td className="py-2.5"><div className="flex items-center gap-2"><Avatar name={u.name} id={u.id} size="w-7 h-7 text-[10px]" /><div><p className="font-semibold text-slate-800 leading-tight">{u.name}</p><p className="text-[11px] text-slate-400">{u.role || (u.is_admin ? 'Yönetici' : '')}</p></div></div></td>
                      <td className="text-center">
                        <span className="font-bold text-slate-800">{u.today}</span>
                        {u.calls && (u.calls.today > 0 || u.panel_role === 'pazarlama') && <span className="block text-[10px] font-semibold text-emerald-700">{u.calls.today} arama · {u.calls.apptToday} randevu</span>}
                        {u.contentToday?.planned > 0 && <span className={`block text-[10px] font-semibold ${u.contentToday.done >= u.contentToday.planned ? 'text-emerald-600' : 'text-violet-600'}`}>{u.contentToday.done}/{u.contentToday.planned} içerik</span>}
                      </td>
                      <td className="text-center">{u.overdue ? <span className="inline-flex items-center gap-1 text-rose-600 font-bold"><AlertTriangle className="w-3.5 h-3.5" />{u.overdue}</span> : <span className="text-slate-300">0</span>}</td>
                      <td className="text-center text-slate-600">{u.upcoming}</td>
                      <td className="text-center">
                        <span className="font-bold text-emerald-700">{u.doneWeek + u.contentWeek}</span>
                        <span className="block text-[10px] text-slate-400">{[...Object.entries(u.doneByType).map(([k, n]) => `${n} ${TASK_TYPES[k]?.short.toLowerCase()}`), u.contentWeek ? `${u.contentWeek} paylaşım` : null, u.calls?.apptWeek ? `${u.calls.apptWeek} randevu` : null].filter(Boolean).join(' · ')}</span>
                      </td>
                      <td className="text-[11px] text-slate-500">{[u.clients.pr && `${u.clients.pr} ziyaret`, u.clients.shoot && `${u.clients.shoot} çekim`, u.clients.editor && `${u.clients.editor} editörlük`].filter(Boolean).join(' · ') || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          {/* Bugünkü & gecikmiş görevler */}
          <Panel title={`Bugün sahada (${todayTasks.length})${overdue.length ? ` · ${overdue.length} gecikmiş` : ''}`} icon={CalendarDays}>
            {todayTasks.length + overdue.length === 0 ? <p className="text-xs text-slate-400 py-3">Bugün için planlı görev yok.</p> : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[...overdue, ...todayTasks].map(t => <TaskCard key={t.id} task={t} {...cardProps} />)}
              </div>
            )}
          </Panel>

          {/* Geri bildirimler */}
          <Panel title="Müşteri geri bildirimleri (son ziyaretler)" icon={MessageSquareHeart}>
            {feedback.length === 0 ? <p className="text-xs text-slate-400 py-3">Henüz ziyaret raporu yok.</p> : (
              <div className="space-y-2">
                {feedback.map(t => (
                  <div key={t.id} className={`rounded-xl border p-3 text-xs ${t.report?.satisfaction <= 2 ? 'border-rose-200 bg-rose-50/50' : 'border-slate-200'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-slate-800">{t.client_name}</p>
                      <p className="text-slate-400">{t.completed_by_name} · {t.completed_at}</p>
                    </div>
                    {t.report?.satisfaction && <p className={`mt-0.5 font-semibold ${t.report.satisfaction <= 2 ? 'text-rose-600' : 'text-amber-500'}`}>{'★'.repeat(t.report.satisfaction)}{'☆'.repeat(5 - t.report.satisfaction)} {t.report.satisfaction <= 2 && '— düşük memnuniyet, ilgilenin'}</p>}
                    {t.report?.requests && <p className="mt-1"><b>Talepler:</b> {t.report.requests}</p>}
                    {t.report?.campaign && <p><b>Kampanya:</b> {t.report.campaign}{t.report.campaign_date ? ` (${fmtDate(t.report.campaign_date)})` : ''}</p>}
                    {t.report?.extra_shoot_date && <p><b>Ekstra çekim:</b> {fmtDate(t.report.extra_shoot_date)} {t.report.extra_shoot_note || ''}</p>}
                    {t.completion_note && <p className="text-slate-600 mt-1">{t.completion_note}</p>}
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          {/* Satış hunisi */}
          <Panel title="Satış hunisi (aday işletmeler)" icon={Target}>
            <div className="space-y-1.5">
              {[['yeni', 'Yeni aday'], ['arandi', 'Arandı'], ['randevu', 'Randevu alındı'], ['gorusuldu', 'Görüşüldü'], ['teklif', 'Teklif / düşünüyor'], ['sozlesme', 'Sözleşme imzalandı'], ['olumsuz', 'Olumsuz']].map(([k, label]) => (
                <button key={k} onClick={() => onNavigate('appointments')} className="w-full flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100">
                  <span className="text-slate-600">{label}</span>
                  <span className={`font-bold ${k === 'sozlesme' ? 'text-emerald-600' : k === 'olumsuz' ? 'text-slate-400' : 'text-slate-900'}`}>{funnel[k] || 0}</span>
                </button>
              ))}
            </div>
          </Panel>

          {/* Riskler */}
          <Panel title={`Dikkat gerektirenler (${risks.length})`} icon={AlertTriangle}>
            {risks.length === 0 ? <p className="text-xs text-emerald-600 py-3 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" />Her şey yolunda.</p> : (
              <ul className="space-y-1.5">
                {risks.map((r, i) => (
                  <li key={i} className={`text-xs rounded-xl px-3 py-2 border ${r.level === 'yuksek' ? 'bg-rose-50 border-rose-200' : 'bg-amber-50 border-amber-200'}`}>
                    <span className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase ${r.level === 'yuksek' ? 'text-rose-700' : 'text-amber-700'}`}><AlertTriangle className="w-3 h-3" />{r.level === 'yuksek' ? 'Acil' : 'Takip'}</span>
                    <p className="font-semibold text-slate-800">{r.client_name}</p>
                    <p className="text-slate-600">{r.text}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {/* Aktivite */}
          <Panel title="Son hareketler" icon={Activity}>
            {activity.length === 0 ? <p className="text-xs text-slate-400 py-3">Henüz hareket yok.</p> : (
              <ul className="space-y-2.5">
                {activity.map((a, i) => (
                  <li key={i} className="flex gap-2 text-xs">
                    <Avatar name={a.who || '?'} id={a.who?.length} size="w-6 h-6 text-[9px] rounded-lg" />
                    <div className="min-w-0">
                      <p className="text-slate-700"><b>{a.who || '—'}</b> · {a.kind === 'content' ? a.text : `${TASK_TYPES[a.type]?.short || ''} tamamlandı`}{a.client ? <> — <span className="font-semibold">{a.client}</span></> : null}</p>
                      <p className="text-[10px] text-slate-400">{a.at}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      {goalOpen && <GoalModal goal={goal} onClose={() => setGoalOpen(false)} onSaved={() => { setGoalOpen(false); notify('Hedef güncellendi.'); load(); }} notify={notify} />}
    </div>
  );
}

function DarkStat({ label, value }) {
  return (
    <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2">
      <p className="text-[11px] text-slate-400">{label}</p>
      <p className="text-base font-bold">{value}</p>
    </div>
  );
}

function Tile({ icon: Icon, label, value, sub, warn, onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={`text-left bg-white rounded-2xl border shadow-sm p-4 ${warn ? 'border-rose-200' : 'border-slate-200'} ${onClick ? 'hover:border-indigo-300 transition' : ''}`}>
      <p className="text-xs text-slate-500 font-medium flex items-center gap-1.5"><Icon className={`w-4 h-4 ${warn ? 'text-rose-500' : 'text-slate-400'}`} />{label}</p>
      <p className="text-2xl font-extrabold text-slate-900 mt-1">{value}</p>
      {sub && <p className={`text-[11px] mt-0.5 ${warn ? 'text-rose-600 font-semibold' : 'text-slate-400'}`}>{sub}</p>}
    </Tag>
  );
}

function Panel({ title, icon: Icon, children }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
      <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2 mb-3"><Icon className="w-4 h-4 text-indigo-500" />{title}</h3>
      {children}
    </div>
  );
}

function GoalModal({ goal, onClose, onSaved, notify }) {
  const [target, setTarget] = useState(goal.target);
  const [deadline, setDeadline] = useState(goal.deadline);
  const save = async () => {
    try {
      await saveAgencyGoal({ target, deadline });
      onSaved();
    } catch (err) {
      notify(errMsg(err), 'error');
    }
  };
  return (
    <Modal open onClose={onClose} title="Sözleşme hedefi" footer={<><button className={btnGhost} onClick={onClose}>Vazgeç</button><button className={btnPrimary} onClick={save}>Kaydet</button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Hedef sözleşme sayısı"><input type="number" min="1" className={inputCls} value={target} onChange={(e) => setTarget(e.target.value)} /></Field>
        <Field label="Son tarih"><input type="date" className={inputCls} value={deadline} onChange={(e) => setDeadline(e.target.value)} /></Field>
      </div>
      <p className="text-[11px] text-slate-400 mt-2">Aktif, kurulum bekleyen ve dondurulmuş müşteriler hedefe sayılır.</p>
    </Modal>
  );
}
