import React, { useCallback, useEffect, useState } from 'react';
import { LayoutDashboard, Sun, CalendarDays, Building2, Film, Users, LogOut, KeyRound, Camera, PhoneCall, CalendarCheck, Settings, ListChecks, BarChart3, ClipboardCheck, Route } from 'lucide-react';
import LoginScreen from './components/LoginScreen';
import AgencyDashboard from './components/AgencyDashboard';
import AgencyToday from './components/AgencyToday';
import WeekPlan from './components/WeekPlan';
import ClientsView from './components/ClientsView';
import TeamView, { PANEL_ROLES } from './components/TeamView';
import EditorDay from './components/EditorDay';
import ContentTracker from './components/ContentTracker';
import ShootCalendar from './components/ShootCalendar';
import CallScreen from './components/CallScreen';
import AppointmentsView from './components/AppointmentsView';
import SettingsView from './components/SettingsView';
import StaffPerformance from './components/StaffPerformance';
import MyWork from './components/MyWork';
import FieldVisits from './saha/FieldVisits';
import { Avatar, Modal, Field, inputCls, btnPrimary, btnGhost, errMsg, useToast } from './components/shared';
import { SESSION_KEY, USER_KEY, getAgencyMeta, getMe, logout, changeMyPassword } from './api';

const TAB_DEFS = {
  ops: { label: 'Yönetim Paneli', short: 'Panel', icon: LayoutDashboard },
  today: { label: 'Bugünüm', short: 'Bugün', icon: Sun },
  posts: { label: 'Paylaşımlarım', short: 'Paylaşım', icon: ListChecks },
  content: { label: 'İçerik Takibi', short: 'İçerik', icon: Film },
  shoots: { label: 'Çekim Takvimi', short: 'Çekim', icon: Camera },
  search: { label: 'Arama Ekranı', short: 'Arama', icon: PhoneCall },
  calls: { label: 'Personel Performansı', short: 'Performans', icon: BarChart3 },
  report: { label: 'Günlük Raporum', short: 'Rapor', icon: ClipboardCheck },
  saha: { label: 'Saha Ziyaret', short: 'Saha', icon: Route },
  appointments: { label: 'Randevular', short: 'Randevu', icon: CalendarCheck },
  clients: { label: 'Müşteriler', short: 'Müşteri', icon: Building2 },
  plan: { label: 'Haftalık Plan', short: 'Plan', icon: CalendarDays },
  team: { label: 'Ekip', short: 'Ekip', icon: Users },
  settings: { label: 'Ayarlar', short: 'Ayarlar', icon: Settings }
};

// Her rol yalnızca kendi işine ait ekranları görür (ilk sekme açılış ekranıdır)
const ROLE_TABS = {
  yonetici: ['ops', 'saha', 'calls', 'content', 'shoots', 'appointments', 'search', 'clients', 'plan', 'team', 'settings'],
  mudur: ['today', 'saha', 'ops', 'calls', 'report', 'content', 'shoots', 'appointments', 'search', 'clients', 'plan'],
  editor: ['posts', 'search'],
  kameraman: ['shoots', 'report', 'search'],
  pazarlama: ['search', 'saha', 'report', 'appointments'],
  personel: ['today', 'saha', 'report', 'plan', 'search']
};

const tabsFor = (user) => (ROLE_TABS[user?.panel_role] || ROLE_TABS[user?.is_admin ? 'yonetici' : 'personel']).map(id => ({ id, ...TAB_DEFS[id] }));

function readStoredUser() {
  try {
    if (!localStorage.getItem(SESSION_KEY)) return null;
    return JSON.parse(localStorage.getItem(USER_KEY));
  } catch {
    return null;
  }
}

export default function App() {
  const [me, setMe] = useState(readStoredUser);
  const [tab, setTab] = useState(() => tabsFor(readStoredUser())[0].id);
  const [staff, setStaff] = useState([]);
  const [goal, setGoal] = useState(null);
  const [pwOpen, setPwOpen] = useState(false);

  const clearSession = useCallback(() => {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(USER_KEY);
    setMe(null);
  }, []);

  const loadMeta = useCallback(() => {
    getAgencyMeta().then(m => { setStaff(m.staff || []); setGoal(m.goal); }).catch(() => {});
  }, []);

  useEffect(() => {
    window.addEventListener('pm-auth-expired', clearSession);
    return () => window.removeEventListener('pm-auth-expired', clearSession);
  }, [clearSession]);

  // Oturumu doğrula ve güncel kullanıcı bilgisini al
  useEffect(() => {
    if (!me) return;
    getMe().then(r => { setMe(r.user); localStorage.setItem(USER_KEY, JSON.stringify(r.user)); }).catch(() => {});
    loadMeta();
  }, [me?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const onLogin = (user, token) => {
    localStorage.setItem(SESSION_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    setTab(tabsFor(user)[0].id);
    setMe(user);
  };

  const doLogout = () => {
    logout().catch(() => {}).finally(clearSession);
  };

  if (!me) return <LoginScreen onLogin={onLogin} />;

  const tabs = tabsFor(me);
  const active = tabs.some(t => t.id === tab) ? tab : tabs[0].id;
  const roleLabel = PANEL_ROLES[me.panel_role]?.label || (me.is_admin ? 'Yönetici' : 'Personel');
  const goalSummary = goal && { ...goal };

  return (
    <div className="min-h-screen lg:pl-64">
      {/* Masaüstü yan menü */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 bg-slate-950 text-white flex-col">
        <div className="px-5 py-6 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-fuchsia-500 flex items-center justify-center font-black text-lg">P</div>
          <div>
            <p className="font-extrabold leading-tight">Power Media</p>
            <p className="text-[11px] text-white/50">Ajans Operasyon Paneli</p>
          </div>
        </div>
        <nav className="flex-1 px-3 space-y-1">
          {tabs.map(t => {
            const Icon = t.icon;
            return (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition ${active === t.id ? 'bg-white text-slate-900' : 'text-white/70 hover:bg-white/10 hover:text-white'}`}>
                <Icon className="w-4 h-4" />{t.label}
              </button>
            );
          })}
        </nav>
        <div className="p-3 border-t border-white/10">
          <div className="flex items-center gap-3 px-2 py-2">
            <Avatar name={me.name} id={me.id} size="w-9 h-9 text-xs" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold truncate">{me.name}</p>
              <p className="text-[11px] text-white/50 truncate">{roleLabel}{me.role && me.role !== roleLabel ? ` · ${me.role}` : ''}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5 mt-1">
            <button onClick={() => setPwOpen(true)} className="flex items-center justify-center gap-1 text-xs py-2 rounded-lg text-white/70 hover:bg-white/10"><KeyRound className="w-3.5 h-3.5" />Şifre</button>
            <button onClick={doLogout} className="flex items-center justify-center gap-1 text-xs py-2 rounded-lg text-rose-300 hover:bg-rose-500/10"><LogOut className="w-3.5 h-3.5" />Çıkış</button>
          </div>
        </div>
      </aside>

      {/* Mobil üst çubuk */}
      <header className="lg:hidden sticky top-0 z-40 bg-slate-950 text-white">
        <div className="flex items-center justify-between px-4 h-14">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-fuchsia-500 flex items-center justify-center font-black">P</div>
            <span className="font-extrabold">Power Media</span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/10 text-white/70">{roleLabel}</span>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setPwOpen(true)} className="p-2 rounded-lg hover:bg-white/10" aria-label="Şifre değiştir"><KeyRound className="w-4 h-4" /></button>
            <button onClick={doLogout} className="p-2 rounded-lg text-rose-300 hover:bg-white/10" aria-label="Çıkış"><LogOut className="w-4 h-4" /></button>
          </div>
        </div>
      </header>

      <main className={`max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 ${tabs.length > 1 ? 'pb-24' : 'pb-8'} lg:pb-8`}>
        {active === 'ops' && <AgencyDashboard me={me} staff={staff} onNavigate={setTab} />}
        {active === 'today' && <AgencyToday me={me} staff={staff} onNavigate={setTab} />}
        {active === 'plan' && <WeekPlan me={me} staff={staff} />}
        {active === 'clients' && <ClientsView me={me} staff={staff} />}
        {active === 'content' && <ContentTracker me={me} />}
        {active === 'posts' && <EditorDay me={me} staff={staff} />}
        {active === 'shoots' && <ShootCalendar me={me} staff={staff} />}
        {active === 'search' && <CallScreen me={me} />}
        {active === 'calls' && <StaffPerformance me={me} />}
        {active === 'report' && <MyWork me={me} />}
        {active === 'saha' && <FieldVisits authUser={me} teamMembers={staff} />}
        {active === 'appointments' && <AppointmentsView me={me} staff={staff} goal={goalSummary} />}
        {active === 'team' && <TeamView me={me} onStaffChanged={loadMeta} />}
        {active === 'settings' && <SettingsView />}
      </main>

      {/* Mobil alt menü */}
      {tabs.length > 1 && <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 flex overflow-x-auto scrollbar-none" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {tabs.map(t => {
          const Icon = t.icon;
          return (
            <button key={t.id} onClick={() => { setTab(t.id); window.scrollTo(0, 0); }}
              className={`flex-1 min-w-[64px] flex flex-col items-center gap-0.5 py-2 text-[10px] font-semibold ${active === t.id ? 'text-indigo-600' : 'text-slate-500'}`}>
              <Icon className="w-5 h-5" />{t.short}
            </button>
          );
        })}
      </nav>}

      {pwOpen && <PasswordModal onClose={() => setPwOpen(false)} />}
    </div>
  );
}

function PasswordModal({ onClose }) {
  const [f, setF] = useState({ currentPassword: '', newPassword: '', again: '' });
  const [error, setError] = useState(null);
  const [toastNode, notify] = useToast();
  const set = (k) => (e) => setF(x => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    if (f.newPassword !== f.again) { setError('Yeni şifreler eşleşmiyor.'); return; }
    try {
      const res = await changeMyPassword(f);
      notify(res.message);
      setTimeout(onClose, 800);
    } catch (err) {
      setError(errMsg(err));
    }
  };
  return (
    <Modal open onClose={onClose} title="Şifremi değiştir" footer={<><button className={btnGhost} onClick={onClose}>Vazgeç</button><button className={btnPrimary} onClick={save}>Kaydet</button></>}>
      {toastNode}
      <div className="space-y-3">
        {error && <div className="text-xs bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-2.5">{error}</div>}
        <Field label="Mevcut şifre"><input type="password" className={inputCls} value={f.currentPassword} onChange={set('currentPassword')} autoComplete="current-password" /></Field>
        <Field label="Yeni şifre" hint="En az 6 karakter."><input type="password" className={inputCls} value={f.newPassword} onChange={set('newPassword')} autoComplete="new-password" /></Field>
        <Field label="Yeni şifre (tekrar)"><input type="password" className={inputCls} value={f.again} onChange={set('again')} autoComplete="new-password" /></Field>
      </div>
    </Modal>
  );
}
