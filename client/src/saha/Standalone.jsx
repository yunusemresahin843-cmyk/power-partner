import React, { useState, useSyncExternalStore } from 'react';
import { Layers, User } from 'lucide-react';
import FieldVisits from '../components/FieldVisits';
import * as E from './engine';

// CRM girişi olmadan, yalnızca saha modülünü açan sayfa (/saha)
export default function Standalone() {
  useSyncExternalStore(E.subscribe, E.getVersion);
  const [name, setName] = useState(() => localStorage.getItem('saha_me_name') || '');
  const [draft, setDraft] = useState('');
  const staff = E.staffList();
  const choose = (n) => { const v = n.trim(); if (!v) return; localStorage.setItem('saha_me_name', v); setName(v); };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-purple-600 flex items-center justify-center text-white"><Layers className="w-5 h-5" /></div>
            <span className="font-extrabold text-slate-900">Power<span className="text-blue-600">Partner</span> <span className="text-slate-400 font-semibold text-sm">Saha</span></span>
          </div>
          {name && (
            <button onClick={() => { localStorage.removeItem('saha_me_name'); setName(''); }} className="flex items-center gap-1.5 text-xs font-semibold bg-slate-100 border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-700">
              <User className="w-3.5 h-3.5" />{name} · değiştir
            </button>
          )}
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-2.5 sm:px-6 py-4">
        {!name ? (
          <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-5 shadow-xs mt-6 space-y-3">
            <h2 className="text-lg font-extrabold text-slate-900">Hoş geldiniz 👋</h2>
            <p className="text-sm text-slate-600">Bu cihazı kim kullanıyor? Ziyaret sonuçları bu isimle kaydedilir.</p>
            <div className="grid gap-2">
              {staff.map((s) => (
                <button key={s.name} onClick={() => choose(s.name)} className="text-left px-4 py-3 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50 font-semibold text-slate-800">{s.name}</button>
              ))}
            </div>
            <div className="flex gap-2">
              <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="veya adınızı yazın" className="flex-1 border border-slate-200 rounded-xl px-3 py-2 text-sm" />
              <button onClick={() => choose(draft)} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold">Devam</button>
            </div>
          </div>
        ) : (
          <FieldVisits authUser={{ name, role: 'admin' }} teamMembers={staff.map((s, i) => ({ id: i, name: s.name }))} />
        )}
      </main>
    </div>
  );
}
