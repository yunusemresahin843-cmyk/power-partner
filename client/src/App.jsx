import React, { useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import LeadFinder from './components/LeadFinder';
import CallQueue from './components/CallQueue';
import SalesPool from './components/SalesPool';
import MemberDashboard from './components/MemberDashboard';
import CalendarView from './components/CalendarView';
import SettingsModal from './components/SettingsModal';
import LoginModal from './components/LoginModal';
import AgencyDashboard from './components/agency/AgencyDashboard';
import AgencyToday from './components/agency/AgencyToday';
import WeekPlan from './components/agency/WeekPlan';
import ClientsView from './components/agency/ClientsView';
import ContentBoard from './components/agency/ContentBoard';
import { getSettings, getLeads, getTeamMembers, getCategories, getAgencyMeta, logoutSession, SESSION_KEY } from './api';

const defaultTabFor = (user) => {
  if (!user) return 'today';
  if (user.role === 'admin') return 'ops';
  if (/soğuk arama/i.test(user.role || '')) return 'calls';
  return 'today';
};

export default function App() {
  const [authUser, setAuthUser] = useState(() => {
    try {
      const saved = localStorage.getItem('powerpartner_auth_user');
      // Oturum anahtarı olmayan eski girişler yeniden giriş yapmalı
      return saved && localStorage.getItem(SESSION_KEY) ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [activeTab, setActiveTab] = useState(() => defaultTabFor(authUser));
  const [agencyStaff, setAgencyStaff] = useState([]);
  const [stats, setStats] = useState(null);
  const [settings, setSettings] = useState(null);
  const [teamMembers, setTeamMembers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const isAdmin = authUser?.role === 'admin';

  // Oturum açıldığında veya değiştiğinde aktif tab ve kullanıcı ayarla
  useEffect(() => {
    if (authUser) {
      setActiveTab(defaultTabFor(authUser));
    }
  }, [authUser]);

  const handleLogout = () => {
    if (localStorage.getItem(SESSION_KEY)) logoutSession().catch(() => {});
    localStorage.removeItem('powerpartner_auth_user');
    localStorage.removeItem(SESSION_KEY);
    setAuthUser(null);
  };

  // Sunucu oturumun süresinin dolduğunu bildirirse giriş ekranına dön
  useEffect(() => {
    const onExpired = () => {
      localStorage.removeItem('powerpartner_auth_user');
      localStorage.removeItem(SESSION_KEY);
      setAuthUser(null);
    };
    window.addEventListener('pp-auth-expired', onExpired);
    return () => window.removeEventListener('pp-auth-expired', onExpired);
  }, []);

  const handleLoginSuccess = (user) => {
    setAuthUser(user);
    // Personel ise ekrandaki aktif çalışan olarak eşle
    if (user && teamMembers.length > 0) {
      const matched = teamMembers.find(m => m.name.toLowerCase() === user.name.toLowerCase());
      if (matched) setCurrentUser(matched);
    }
  };

  const refreshGlobalData = async () => {
    if (!authUser) return;
    getAgencyMeta().then(m => setAgencyStaff(m.staff || [])).catch(() => {});
    try {
      const [settingsRes, leadsRes, membersRes, catsRes] = await Promise.all([
        getSettings(),
        getLeads({ limit: 1 }),
        getTeamMembers(),
        getCategories()
      ]);

      setSettings(settingsRes);
      setStats(leadsRes.stats || null);
      setTeamMembers(membersRes.data || []);
      setCategories(catsRes.data || []);

      // Eğer giriş yapan kişi personel ise, varsayılan olarak onu seç
      if (authUser && authUser.role !== 'admin' && membersRes.data) {
        const matched = membersRes.data.find(m => m.name.toLowerCase() === authUser.name.toLowerCase());
        if (matched) {
          setCurrentUser(matched);
        } else if (!currentUser && membersRes.data.length > 0) {
          setCurrentUser(membersRes.data[0]);
        }
      } else if (!currentUser && membersRes.data && membersRes.data.length > 0) {
        setCurrentUser(membersRes.data[0]);
      }
    } catch (err) {
      console.error('Veriler yüklenirken hata:', err);
    }
  };

  useEffect(() => {
    refreshGlobalData();
  }, [authUser]);

  // Kullanıcı giriş yapmamışsa Giriş Modalı Göster
  if (!authUser) {
    return <LoginModal onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col w-full max-w-full overflow-x-hidden">
      
      {/* Üst Navigasyon Çubuğu */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        stats={stats}
        currentUser={currentUser}
        setCurrentUser={setCurrentUser}
        teamMembers={teamMembers}
        onOpenSettings={() => setIsSettingsOpen(true)}
        hasApiKey={settings?.has_api_key}
        authUser={authUser}
        onLogout={handleLogout}
      />

      {/* Ana İçerik Alanı */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-2.5 sm:px-6 lg:px-8 py-3.5 sm:py-6 min-w-0 max-w-full overflow-x-hidden">
        
        {/* AJANS OPERASYON */}
        {activeTab === 'ops' && isAdmin && <AgencyDashboard me={authUser} staff={agencyStaff} onNavigate={setActiveTab} />}
        {activeTab === 'today' && <AgencyToday me={authUser} staff={agencyStaff} onNavigate={setActiveTab} />}
        {activeTab === 'plan' && <WeekPlan me={authUser} staff={agencyStaff} />}
        {activeTab === 'clients' && <ClientsView me={authUser} staff={agencyStaff} />}
        {activeTab === 'content' && <ContentBoard me={authUser} />}

        {/* 1-4. ADIM: İŞLETME BULUCU (GOOGLE MAPS - YALNIZCA ADMİN) */}
        {activeTab === 'finder' && isAdmin && (
          <LeadFinder
            hasApiKey={settings?.has_api_key}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onImportComplete={() => {
              refreshGlobalData();
              setActiveTab('calls'); // Otomatik olarak çağrı listesine yönlendir
            }}
          />
        )}

        {/* 5-6. ADIM: GÜNLÜK ARAMA VE ÇAĞRI NOTLARI */}
        {activeTab === 'calls' && (
          <CallQueue
            currentUser={currentUser}
            authUser={authUser}
            onLeadUpdated={refreshGlobalData}
          />
        )}

        {/* 7. ADIM: SATIŞ HAVUZU VE KATEGORİ DAĞITIMI */}
        {activeTab === 'sales' && (
          <SalesPool
            currentUser={currentUser}
            onJobCreated={refreshGlobalData}
          />
        )}

        {/* 8. ADIM: ÇALIŞAN EKRANI (KİŞİSEL GÖREVLER VE TESLİMATLAR) */}
        {activeTab === 'member' && (
          <MemberDashboard
            currentUser={currentUser}
            teamMembers={teamMembers}
            onJobUpdated={refreshGlobalData}
          />
        )}

        {/* 8. ADIM: TAKVİM (TESLİM TARİHLERİ VE RANDEVULAR) */}
        {activeTab === 'calendar' && (
          <CalendarView />
        )}

      </main>

      {/* Sistem Ayarları ve Google Maps API Anahtarı Modalı */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onSettingsUpdated={refreshGlobalData}
        teamMembers={teamMembers}
        categories={categories}
        authUser={authUser}
      />

      {/* Alt Bilgi */}
      <footer className="bg-white border-t border-slate-200 py-4 text-center text-xs text-slate-400">
        <p>PowerPartner CRM • Sosyal Medya Ajansı Operasyon & Satış Sistemi</p>
      </footer>

    </div>
  );
}
