import React, { useCallback, useEffect, useState } from 'react';
import { Users, Plus, Shield, KeyRound, UserX, UserCheck, Pencil } from 'lucide-react';
import { getUsers, createUser, updateUser } from '../api';
import { Modal, Field, inputCls, btnPrimary, btnGhost, errMsg, Spinner, useToast, Avatar } from './shared';

export const ROLE_PRESETS = ['Halkla İlişkiler', 'Kameraman', 'Editör', 'Saha & Satış', 'Saha & Lojistik', 'Grafik Tasarım', 'Müdür'];

// Panel rolü: kişinin girişte hangi ekranları göreceğini belirler
export const PANEL_ROLES = {
  yonetici: { label: 'Yönetici', desc: 'Her şeyi görür; ekip, hedef ve ayarları yönetir.', chip: 'bg-rose-50 text-rose-700 border-rose-200' },
  mudur: { label: 'Müdür', desc: 'Yönetim paneli, personel performansı, içerik takibi, çekim takvimi (planlar), randevuları onaylar, müşteriler; ayrıca arama ekranı ve günlük rapor.', chip: 'bg-amber-50 text-amber-700 border-amber-200' },
  editor: { label: 'Editör', desc: 'Sadece kendi işletme listesi: Reels / Story / Gönderi işaretler.', chip: 'bg-violet-50 text-violet-700 border-violet-200' },
  kameraman: { label: 'Kameraman', desc: 'Sadece çekim takvimi ve çekim yaptığı işletmeler.', chip: 'bg-sky-50 text-sky-700 border-sky-200' },
  pazarlama: { label: 'Pazarlama', desc: 'Arama ekranı (ilçe seç, tek tuşla ara) ve aldığı randevular.', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  personel: { label: 'Personel', desc: 'Genel: kendi görevleri ve haftalık plan.', chip: 'bg-slate-100 text-slate-600 border-slate-200' }
};

export default function TeamView({ me, onStaffChanged }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [toastNode, notify] = useToast();

  const load = useCallback(async () => {
    try {
      setUsers((await getUsers()).data || []);
    } catch (err) {
      notify(errMsg(err), 'error');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const toggleActive = async (u) => {
    if (u.active && !window.confirm(`${u.name} pasife alınsın mı? Panele giriş yapamaz; geçmiş kayıtları korunur.`)) return;
    try {
      await updateUser(u.id, { active: !u.active });
      notify(u.active ? 'Personel pasife alındı.' : 'Personel yeniden aktif.');
      load(); onStaffChanged?.();
    } catch (err) {
      notify(errMsg(err), 'error');
    }
  };

  if (loading) return <Spinner />;

  return (
    <div className="space-y-4">
      {toastNode}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2"><Users className="w-5 h-5 text-indigo-600" />Ekip & Hesaplar</h2>
          <p className="text-xs text-slate-500 mt-0.5">Her personel kendi kullanıcı adı ve şifresiyle girer, yalnızca kendi görevlerini yönetir.</p>
        </div>
        <button className={btnPrimary} onClick={() => setForm({})}><Plus className="w-4 h-4" />Personel Ekle</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {users.map(u => (
          <div key={u.id} className={`bg-white rounded-2xl border border-slate-200 shadow-sm p-4 ${u.active ? '' : 'opacity-60'}`}>
            <div className="flex items-center gap-3">
              <Avatar name={u.name} id={u.id} size="w-11 h-11 text-sm" />
              <div className="min-w-0 flex-1">
                <p className="font-bold text-slate-900 truncate">{u.name} {Number(u.id) === Number(me?.id) && <span className="text-[10px] text-slate-400 font-medium">(siz)</span>}</p>
                <p className="text-xs text-slate-500">{u.role || '—'}</p>
                <p className="text-[11px] text-slate-400 font-mono">@{u.username}</p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${(PANEL_ROLES[u.panel_role] || PANEL_ROLES.personel).chip}`}>{u.is_admin && <Shield className="w-3 h-3" />}{(PANEL_ROLES[u.panel_role] || PANEL_ROLES.personel).label}</span>
                {!u.active && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200">Pasif</span>}
              </div>
            </div>
            <div className="flex gap-1.5 mt-3 pt-3 border-t border-slate-100">
              <button className={btnGhost + ' !py-1.5 text-xs'} onClick={() => setForm(u)}><Pencil className="w-3.5 h-3.5" />Düzenle / Şifre</button>
              {Number(u.id) !== Number(me?.id) && (
                <button className={btnGhost + ' !py-1.5 text-xs ml-auto'} onClick={() => toggleActive(u)}>
                  {u.active ? <><UserX className="w-3.5 h-3.5" />Pasife al</> : <><UserCheck className="w-3.5 h-3.5" />Aktifleştir</>}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {form && <UserFormModal user={form} me={me} onClose={() => setForm(null)} onSaved={(msg) => { setForm(null); notify(msg); load(); onStaffChanged?.(); }} />}
    </div>
  );
}

function UserFormModal({ user, me, onClose, onSaved }) {
  const editing = Boolean(user?.id);
  const isSelf = Number(user?.id) === Number(me?.id);
  const [f, setF] = useState({ name: user.name || '', username: user.username || '', role: user.role || '', phone: user.phone || '', panel_role: user.panel_role || 'personel', password: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setF(x => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = editing
        ? await updateUser(user.id, { name: f.name, role: f.role, phone: f.phone, ...(isSelf ? {} : { panel_role: f.panel_role }), ...(f.password ? { password: f.password } : {}) })
        : await createUser(f);
      onSaved(res.message);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={editing ? `${user.name} — Düzenle` : 'Yeni Personel'}
      footer={<><button className={btnGhost} onClick={onClose}>Vazgeç</button><button className={btnPrimary} disabled={saving} onClick={submit}>{saving ? 'Kaydediliyor…' : 'Kaydet'}</button></>}>
      <div className="space-y-3">
        {error && <div className="text-xs bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-2.5">{error}</div>}
        <Field label="Ad soyad *"><input className={inputCls} value={f.name} onChange={set('name')} placeholder="Ör. Ilgın Yılmaz" /></Field>
        {!editing && <Field label="Kullanıcı adı *" hint="Giriş için kullanılır (boşluksuz, küçük harf)."><input className={inputCls} value={f.username} onChange={set('username')} placeholder="ilgin" autoCapitalize="none" /></Field>}
        <Field label="Unvanı" hint="Ekranlarda adının altında görünür (ör. Halkla İlişkiler).">
          <input className={inputCls} list="role-presets" value={f.role} onChange={set('role')} placeholder="Ör. Kameraman" />
          <datalist id="role-presets">{ROLE_PRESETS.map(r => <option key={r} value={r} />)}</datalist>
        </Field>
        <Field label="Telefon"><input className={inputCls} value={f.phone} onChange={set('phone')} /></Field>
        <Field label={editing ? 'Yeni şifre (değiştirmek için)' : 'Şifre *'} hint="En az 6 karakter. Personele iletin; kendisi daha sonra değiştirebilir.">
          <div className="relative">
            <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className={inputCls + ' pl-9'} type="text" value={f.password} onChange={set('password')} autoComplete="new-password" />
          </div>
        </Field>
        <Field label="Panel rolü (girişte göreceği ekranlar)">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {Object.entries(PANEL_ROLES).map(([k, r]) => (
              <button key={k} type="button" disabled={isSelf} onClick={() => setF(x => ({ ...x, panel_role: k }))}
                className={`text-left rounded-xl border px-3 py-2 transition disabled:opacity-50 ${f.panel_role === k ? 'border-indigo-500 ring-2 ring-indigo-100 bg-indigo-50/40' : 'border-slate-200 hover:bg-slate-50'}`}>
                <p className="text-sm font-bold text-slate-800">{r.label}</p>
                <p className="text-[11px] text-slate-500 leading-snug">{r.desc}</p>
              </button>
            ))}
          </div>
          {isSelf && <p className="text-[11px] text-slate-400 mt-1">Kendi rolünüzü değiştiremezsiniz.</p>}
        </Field>
      </div>
    </Modal>
  );
}
