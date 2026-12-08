import React, { useEffect, useState } from 'react';
import { LogIn, User, KeyRound, AlertCircle, Sparkles } from 'lucide-react';
import { getAuthStatus, login, setupAdmin } from '../api';
import { errMsg } from './shared';

const input = 'w-full px-3.5 py-3 bg-white/5 border border-white/10 rounded-xl text-sm text-white placeholder-white/30 focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-400/30';

export default function LoginScreen({ onLogin }) {
  const [needsSetup, setNeedsSetup] = useState(null);
  const [f, setF] = useState({ name: '', username: '', password: '', password2: '' });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getAuthStatus().then(r => setNeedsSetup(r.needsSetup)).catch(() => setNeedsSetup(false));
  }, []);

  const set = (k) => (e) => setF(x => ({ ...x, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    if (needsSetup && f.password !== f.password2) { setError('Şifreler eşleşmiyor.'); return; }
    setLoading(true);
    try {
      const res = needsSetup
        ? await setupAdmin({ name: f.name, username: f.username, password: f.password })
        : await login({ username: f.username, password: f.password });
      onLogin(res.user, res.token);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-950 relative overflow-hidden">
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-indigo-600/30 rounded-full blur-3xl" />
      <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-fuchsia-600/20 rounded-full blur-3xl" />
      <div className="relative w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-indigo-500 to-fuchsia-500 flex items-center justify-center shadow-xl shadow-indigo-900/50">
            <span className="text-white font-black text-2xl">P</span>
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-white tracking-tight">Power Media</h1>
          <p className="text-sm text-white/50">Sosyal Medya Ajansı Operasyon Paneli</p>
        </div>

        {needsSetup === null ? (
          <div className="flex justify-center"><div className="w-8 h-8 border-[3px] border-white/20 border-t-white rounded-full animate-spin" /></div>
        ) : (
          <form onSubmit={submit} className="bg-white/5 border border-white/10 backdrop-blur-xl rounded-2xl p-6 space-y-4 shadow-2xl">
            {needsSetup && (
              <div className="text-xs text-indigo-200 bg-indigo-500/10 border border-indigo-400/20 rounded-xl p-3 flex gap-2">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Hoş geldiniz! İlk kurulum: kendi <b>yönetici</b> hesabınızı oluşturun. Ekibi daha sonra "Ekip" sayfasından eklersiniz.</span>
              </div>
            )}
            {error && (
              <div className="text-xs text-rose-200 bg-rose-500/10 border border-rose-400/20 rounded-xl p-3 flex gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" /><span>{error}</span>
              </div>
            )}
            {needsSetup && (
              <label className="block">
                <span className="text-xs font-semibold text-white/70">Ad soyad</span>
                <input className={input + ' mt-1'} value={f.name} onChange={set('name')} required autoFocus />
              </label>
            )}
            <label className="block">
              <span className="text-xs font-semibold text-white/70 flex items-center gap-1"><User className="w-3.5 h-3.5" />Kullanıcı adı</span>
              <input className={input + ' mt-1'} value={f.username} onChange={set('username')} autoCapitalize="none" autoComplete="username" required autoFocus={!needsSetup} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-white/70 flex items-center gap-1"><KeyRound className="w-3.5 h-3.5" />Şifre</span>
              <input type="password" className={input + ' mt-1'} value={f.password} onChange={set('password')} autoComplete={needsSetup ? 'new-password' : 'current-password'} required />
            </label>
            {needsSetup && (
              <label className="block">
                <span className="text-xs font-semibold text-white/70">Şifre (tekrar)</span>
                <input type="password" className={input + ' mt-1'} value={f.password2} onChange={set('password2')} autoComplete="new-password" required />
              </label>
            )}
            <button disabled={loading} className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-500 to-fuchsia-500 text-white font-bold text-sm flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50 active:scale-[0.99]">
              {loading ? <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <><LogIn className="w-4 h-4" />{needsSetup ? 'Hesabı oluştur ve başla' : 'Giriş yap'}</>}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
