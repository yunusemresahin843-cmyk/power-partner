import React from 'react';
import {
  MapPin, PhoneCall, Briefcase, UserCheck, Calendar, Settings, Layers, LogOut, Shield, User,
  LayoutDashboard, Sun, CalendarDays, Building2, Film
} from 'lucide-react';

// Sekme tanımları: iki grup (Ajans Operasyon & Satış/Arama)
export const NAV_GROUPS = {
  ajans: {
    label: 'Ajans Operasyon',
    tabs: [
      { id: 'ops', label: 'Yönetim Paneli', icon: LayoutDashboard, color: 'text-slate-700', adminOnly: true },
      { id: 'today', label: 'Bugünüm', icon: Sun, color: 'text-amber-500' },
      { id: 'plan', label: 'Haftalık Plan', icon: CalendarDays, color: 'text-orange-600' },
      { id: 'clients', label: 'Müşteriler', icon: Building2, color: 'text-indigo-600' },
      { id: 'content', label: 'İçerik Takibi', icon: Film, color: 'text-violet-600' }
    ]
  },
  satis: {
    label: 'Satış & Arama',
    tabs: [
      { id: 'finder', label: 'Harita Arama', icon: MapPin, color: 'text-blue-600', adminOnly: true },
      { id: 'calls', label: 'Günlük Arama', icon: PhoneCall, color: 'text-emerald-600', badge: 'in_queue' },
      { id: 'sales', label: 'Satış & İş Dağıtımı', icon: Briefcase, color: 'text-purple-600', badge: 'satis_havuzu' },
      { id: 'member', label: 'Çalışan Ekranı', icon: UserCheck, color: 'text-indigo-600' },
      { id: 'calendar', label: 'Takvim', icon: Calendar, color: 'text-amber-600' }
    ]
  }
};

export function groupOfTab(tab) {
  return NAV_GROUPS.satis.tabs.some(t => t.id === tab) ? 'satis' : 'ajans';
}

export default function Navbar({ activeTab, setActiveTab, stats, onOpenSettings, hasApiKey, authUser, onLogout }) {
  const isAdmin = authUser?.role === 'admin';
  const group = groupOfTab(activeTab);
  const tabs = NAV_GROUPS[group].tabs.filter(t => !t.adminOnly || isAdmin);

  const switchGroup = (g) => {
    if (g === group) return;
    const first = NAV_GROUPS[g].tabs.find(t => !t.adminOnly || isAdmin);
    setActiveTab(first.id);
  };

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-40 shadow-sm w-full max-w-full">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14 sm:h-16 gap-2">
          {/* Logo */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-purple-600 flex items-center justify-center text-white shadow-md shadow-blue-200 shrink-0">
              <Layers className="w-4 h-4 sm:w-6 sm:h-6" />
            </div>
            <div className="hidden sm:block">
              <span className="font-extrabold text-base sm:text-xl tracking-tight text-slate-900">Power<span className="text-blue-600">Partner</span></span>
              <p className="text-[11px] text-slate-500 font-medium hidden md:block">Sosyal Medya Ajansı CRM</p>
            </div>
          </div>

          {/* Grup değiştirici */}
          <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200/60 min-w-0">
            {Object.entries(NAV_GROUPS).map(([key, g]) => (
              <button key={key} onClick={() => switchGroup(key)}
                className={`px-2.5 sm:px-4 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition whitespace-nowrap ${group === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
                {g.label}
              </button>
            ))}
          </div>

          {/* Kullanıcı & Ayarlar & Çıkış */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-2 bg-slate-100/90 border border-slate-200/80 rounded-xl px-2 py-1.5">
              <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0 ${isAdmin ? 'bg-gradient-to-tr from-rose-500 to-amber-500' : 'bg-gradient-to-tr from-blue-600 to-indigo-600'}`}>
                {isAdmin ? <Shield className="w-4 h-4" /> : <User className="w-4 h-4" />}
              </div>
              <div className="flex flex-col text-left min-w-0">
                <span className="text-xs font-black text-slate-800 leading-none truncate max-w-[110px]">{authUser?.name?.split(' ')[0] || 'Kullanıcı'}</span>
                <span className="text-[9px] font-bold uppercase text-slate-400 mt-0.5 leading-none truncate max-w-[110px]">{isAdmin ? 'Yönetici' : (authUser?.role || 'Personel')}</span>
              </div>
            </div>
            {isAdmin && (
              <button onClick={onOpenSettings} className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl border border-slate-200/80" title="Yönetim Masası & Sistem Ayarları (personel, şifreler)">
                <Settings className="w-4 h-4" />
                {!hasApiKey && <span className="absolute top-1 right-1 w-2 h-2 bg-amber-500 rounded-full ring-2 ring-white" />}
              </button>
            )}
            <button onClick={onLogout} className="p-2 sm:px-2.5 text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-xl border border-rose-200 flex items-center gap-1 active:scale-95" title="Çıkış Yap">
              <LogOut className="w-4 h-4" />
              <span className="text-xs font-semibold hidden md:inline">Çıkış</span>
            </button>
          </div>
        </div>
      </div>

      {/* Sekmeler */}
      <div className="border-t border-slate-100 bg-slate-50/70">
        <nav className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8 flex gap-1 overflow-x-auto py-1.5 scrollbar-none">
          {tabs.map(t => {
            const Icon = t.icon;
            const badge = t.badge ? stats?.[t.badge] : null;
            const active = activeTab === t.id;
            return (
              <button key={t.id} onClick={() => setActiveTab(t.id)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition ${active ? 'bg-white text-slate-900 shadow-sm border border-slate-200' : 'text-slate-600 hover:bg-white/70 border border-transparent'}`}>
                <Icon className={`w-4 h-4 ${t.color}`} />
                {t.label}
                {badge > 0 && <span className="bg-slate-800 text-white text-[10px] font-bold px-1.5 rounded-full">{badge}</span>}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
