import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Plus, Search, MapPin, Phone, FolderOpen, Star, Pencil, Trash2, MessageCircle, Camera, MessageSquareHeart, Film, History } from 'lucide-react';
import InstagramIcon from './InstagramIcon';
import { getClients, getClient, createClient, updateClient, deleteClient } from '../api';
import { TaskCard, TaskFormModal } from './tasks';
import {
  CLIENT_STATUS, WEEKDAYS, Modal, Field, StaffSelect, inputCls, btnPrimary, btnGhost, btnDanger, todayTR, addDays, fmtDate, relDay, daysSince,
  mapsLink, telLink, whatsappLink, instagramLink, safeUrl, money, errMsg, Spinner, EmptyState, useToast, Avatar
} from './shared';

export default function ClientsView({ me, staff }) {
  const isAdmin = me?.is_manager;
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('aktif');
  const [formClient, setFormClient] = useState(null); // {} = yeni
  const [detailId, setDetailId] = useState(null);
  const [toastNode, notify] = useToast();
  const today = todayTR();

  const load = useCallback(async () => {
    try {
      const res = await getClients({ status: 'hepsi' });
      setClients(res.data || []);
    } catch (err) {
      notify(errMsg(err), 'error');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => clients.reduce((m, c) => ({ ...m, [c.status]: (m[c.status] || 0) + 1 }), {}), [clients]);
  const filtered = clients.filter(c => (status === 'hepsi' || c.status === status) && (!q || `${c.name} ${c.district || ''} ${c.sector || ''} ${c.contact_name || ''}`.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr'))));

  if (loading) return <Spinner />;

  return (
    <div className="space-y-4">
      {toastNode}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2"><Building2 className="w-5 h-5 text-indigo-600" />Müşteri İşletmeler</h2>
            <p className="text-xs text-slate-500 mt-0.5">Yıllık sözleşmeli işletmeler, ekip atamaları, ziyaret/çekim döngüsü ve paylaşım paketi.</p>
          </div>
          {isAdmin && <button className={btnPrimary} onClick={() => setFormClient({})}><Plus className="w-4 h-4" />Yeni Müşteri (Sözleşme)</button>}
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-4">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className={inputCls + ' pl-9'} placeholder="İşletme, semt, sektör ara…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="flex gap-1 overflow-x-auto">
            {[['aktif', 'Aktif'], ['kurulum', 'Kurulum'], ['donduruldu', 'Donduruldu'], ['ayrildi', 'Ayrıldı'], ['hepsi', 'Hepsi']].map(([k, label]) => (
              <button key={k} onClick={() => setStatus(k)} className={`px-3 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap ${status === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
                {label} <span className="opacity-60">{k === 'hepsi' ? clients.length : counts[k] || 0}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200">
          <EmptyState icon={Building2} title={clients.length ? 'Bu filtrede müşteri yok' : 'Henüz müşteri eklenmedi'} text={clients.length ? undefined : 'Sözleşme imzalanan her işletmeyi buraya ekleyin. Ziyaret ve çekim görevleri otomatik planlanır.'}
            action={isAdmin && !clients.length ? <button className={btnPrimary} onClick={() => setFormClient({})}><Plus className="w-4 h-4" />İlk müşteriyi ekle</button> : null} />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map(c => {
            const st = CLIENT_STATUS[c.status] || CLIENT_STATUS.aktif;
            const visitAgo = daysSince(c.last_visit, today);
            const endIn = c.contract_end ? Math.round((new Date(c.contract_end) - new Date(today)) / 86400000) : null;
            const feedTarget = (c.weekly_posts || 0) + (c.weekly_reels || 0);
            const feedDone = (c.week?.post || 0) + (c.week?.reels || 0);
            return (
              <button key={c.id} onClick={() => setDetailId(c.id)} className="text-left bg-white rounded-2xl border border-slate-200 shadow-sm p-4 hover:border-indigo-300 hover:shadow-md transition">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="font-bold text-slate-900 truncate">{c.name}</h4>
                    <p className="text-xs text-slate-500 truncate">{[c.sector, c.district].filter(Boolean).join(' · ') || '—'}</p>
                  </div>
                  <span className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full border ${st.chip}`}>{st.label}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 mt-3 text-[11px]">
                  <Info icon={MessageSquareHeart} label="Sonraki ziyaret" value={c.status === 'aktif' && c.next_visit_date ? `${fmtDate(c.next_visit_date, { day: 'numeric', month: 'short' })} · ${relDay(c.next_visit_date, today)}` : '—'} warn={c.next_visit_date && c.next_visit_date < today} />
                  <Info icon={Camera} label="Sonraki çekim" value={c.status === 'aktif' && c.next_shoot_date ? `${fmtDate(c.next_shoot_date, { day: 'numeric', month: 'short' })} · ${relDay(c.next_shoot_date, today)}` : '—'} warn={c.next_shoot_date && c.next_shoot_date < today} />
                  <Info icon={History} label="Son ziyaret" value={visitAgo === null ? 'Henüz yok' : visitAgo === 0 ? 'Bugün' : `${visitAgo} gün önce`} warn={visitAgo !== null && visitAgo > (c.visit_interval_days || 14) + 3} />
                  <Info icon={Film} label="Bu hafta paylaşım" value={`${feedDone}/${feedTarget}`} />
                </div>
                <div className="flex items-center justify-between mt-3 pt-3 border-t border-slate-100">
                  <div className="flex -space-x-1.5">
                    {[c.pr_name, c.shoot_name, c.editor_name].map((n, i) => n ? <Avatar key={i} name={n} id={[c.pr_user_id, c.shoot_user_id, c.editor_user_id][i]} size="w-6 h-6 text-[9px] ring-2 ring-white rounded-lg" /> : <span key={i} className="w-6 h-6 rounded-lg bg-slate-100 ring-2 ring-white text-[9px] text-slate-400 flex items-center justify-center">?</span>)}
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    {c.satisfaction ? <span className={`inline-flex items-center gap-0.5 font-bold ${c.satisfaction <= 2 ? 'text-rose-600' : 'text-amber-500'}`}><Star className="w-3 h-3 fill-current" />{c.satisfaction}/5</span> : null}
                    {endIn !== null && endIn <= 45 && <span className={`font-semibold ${endIn < 0 ? 'text-rose-600' : 'text-amber-600'}`}>{endIn < 0 ? 'Sözleşme bitti' : `Sözleşme ${endIn} gün`}</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {formClient && <ClientFormModal client={formClient} staff={staff} onClose={() => setFormClient(null)} onSaved={(msg) => { setFormClient(null); notify(msg); load(); }} />}
      {detailId && <ClientDetailModal id={detailId} me={me} staff={staff} onClose={() => setDetailId(null)} onEdit={(c) => { setDetailId(null); setFormClient(c); }} onChanged={load} notify={notify} />}
    </div>
  );
}

function Info({ icon: Icon, label, value, warn }) {
  return (
    <div className="rounded-lg bg-slate-50 px-2 py-1.5">
      <p className="text-slate-400 flex items-center gap-1"><Icon className="w-3 h-3" />{label}</p>
      <p className={`font-semibold ${warn ? 'text-rose-600' : 'text-slate-700'}`}>{value}</p>
    </div>
  );
}

// ==========================================
// MÜŞTERİ FORMU
// ==========================================
function guessStaff(staff, re, panelRole) {
  return (staff.find(s => s.panel_role === panelRole) || staff.find(s => re.test(s.role || '')))?.id ?? null;
}

export function ClientFormModal({ client, staff, onClose, onSaved }) {
  const editing = Boolean(client?.id);
  const today = todayTR();
  const [form, setForm] = useState(() => ({
    name: '', sector: '', district: '', address: '', contact_name: '', contact_phone: '', instagram: '', other_socials: '', drive_link: '',
    package_name: '', monthly_fee: '', contract_start: today, contract_end: addDays(addDays(today, 365), -1),
    weekly_posts: 3, weekly_reels: 2, weekly_stories: 0, posting_days: [1, 2, 3, 4, 5],
    visit_interval_days: 14, shoot_interval_days: 14, next_visit_date: '', next_shoot_date: '', shoot_time: '',
    pr_user_id: client?.id ? null : guessStaff(staff, /halkla|pr|ilişki/i, 'mudur'), shoot_user_id: client?.id ? null : guessStaff(staff, /kamera|çekim|cekim|video|foto/i, 'kameraman'), editor_user_id: client?.id ? null : guessStaff(staff, /editör|editor|içerik|sosyal/i, 'editor'),
    status: 'aktif', notes: '',
    ...Object.fromEntries(Object.entries(client || {}).filter(([, v]) => v !== null && v !== undefined))
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e?.target ? e.target.value : e }));
  const toggleDay = (d) => setForm(f => ({ ...f, posting_days: f.posting_days.includes(d) ? f.posting_days.filter(x => x !== d) : [...f.posting_days, d].sort() }));

  const submit = async () => {
    if (!form.name.trim()) { setError('İşletme adı zorunludur.'); return; }
    setSaving(true);
    setError(null);
    try {
      const payload = { ...form };
      ['id', 'pr_name', 'shoot_name', 'editor_name', 'last_visit', 'last_shoot', 'open_tasks', 'week', 'created_at', 'updated_at', 'satisfaction'].forEach(k => delete payload[k]);
      const res = editing ? await updateClient(client.id, payload) : await createClient(payload);
      onSaved(res.message);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open wide onClose={onClose} title={editing ? `${client.name} — Düzenle` : 'Yeni Müşteri / Sözleşme'}
      subtitle={editing ? undefined : 'İlk ziyaret ve çekim tarihlerini boş bırakırsanız sistem önümüzdeki 14 gün içinde ekibin en boş gününe yerleştirir.'}
      footer={<><button className={btnGhost} onClick={onClose}>Vazgeç</button><button className={btnPrimary} disabled={saving} onClick={submit}>{saving ? 'Kaydediliyor…' : editing ? 'Kaydet' : 'Müşteriyi Ekle'}</button></>}>
      <div className="space-y-5">
        {error && <div className="text-xs bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-2.5">{error}</div>}

        <FormSection title="İşletme Bilgileri">
          <Field label="İşletme adı *" className="sm:col-span-2"><input className={inputCls} value={form.name} onChange={set('name')} placeholder="Ör. Kahve Durağı Moda" /></Field>
          <Field label="Sektör"><input className={inputCls} value={form.sector} onChange={set('sector')} placeholder="Kafe, restoran, kuaför…" /></Field>
          <Field label="Semt / İlçe"><input className={inputCls} value={form.district} onChange={set('district')} /></Field>
          <Field label="Açık adres" className="sm:col-span-2"><input className={inputCls} value={form.address} onChange={set('address')} placeholder="Navigasyon için kullanılır" /></Field>
          <Field label="Yetkili kişi"><input className={inputCls} value={form.contact_name} onChange={set('contact_name')} placeholder="İşletme sahibi / müdür" /></Field>
          <Field label="Yetkili telefonu"><input className={inputCls} value={form.contact_phone} onChange={set('contact_phone')} placeholder="05xx xxx xx xx" /></Field>
          <Field label="Instagram hesabı"><input className={inputCls} value={form.instagram} onChange={set('instagram')} placeholder="@isletme" /></Field>
          <Field label="Google Drive klasörü"><input className={inputCls} value={form.drive_link} onChange={set('drive_link')} placeholder="https://drive.google.com/…" /></Field>
          <Field label="Diğer hesaplar" className="sm:col-span-2" hint="Şifre yazmayın; yalnızca hesap adları (TikTok, Facebook, Google İşletme…)."><input className={inputCls} value={form.other_socials} onChange={set('other_socials')} /></Field>
        </FormSection>

        <FormSection title="Sözleşme & Paket">
          <Field label="Durum">
            <select className={inputCls} value={form.status} onChange={set('status')}>
              {Object.entries(CLIENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </Field>
          <Field label="Paket adı"><input className={inputCls} value={form.package_name} onChange={set('package_name')} placeholder="Ör. Standart Yıllık" /></Field>
          <Field label="Aylık ücret (₺)"><input type="number" min="0" className={inputCls} value={form.monthly_fee} onChange={set('monthly_fee')} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Başlangıç"><input type="date" className={inputCls} value={form.contract_start || ''} onChange={set('contract_start')} /></Field>
            <Field label="Bitiş"><input type="date" className={inputCls} value={form.contract_end || ''} onChange={set('contract_end')} /></Field>
          </div>
          <div className="sm:col-span-2 grid grid-cols-3 gap-2">
            <Field label="Haftalık post"><input type="number" min="0" className={inputCls} value={form.weekly_posts} onChange={set('weekly_posts')} /></Field>
            <Field label="Haftalık reels"><input type="number" min="0" className={inputCls} value={form.weekly_reels} onChange={set('weekly_reels')} /></Field>
            <Field label="Haftalık story"><input type="number" min="0" className={inputCls} value={form.weekly_stories} onChange={set('weekly_stories')} /></Field>
          </div>
          <Field label="Paylaşım günleri" className="sm:col-span-2" hint="Editörün ekranında bu günler 'planlı' görünür; kaçırılırsa uyarı çıkar.">
            <div className="flex gap-1.5">
              {WEEKDAYS.map((d, i) => (
                <button key={d} type="button" onClick={() => toggleDay(i + 1)} className={`flex-1 py-2 rounded-lg text-xs font-bold border ${form.posting_days.includes(i + 1) ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-500 border-slate-200'}`}>{d}</button>
              ))}
            </div>
          </Field>
        </FormSection>

        <FormSection title="Ekip & Döngü">
          <Field label="Halkla ilişkiler (ziyaret)"><StaffSelect staff={staff} value={form.pr_user_id} onChange={set('pr_user_id')} /></Field>
          <Field label="Ziyaret aralığı (gün)"><input type="number" min="1" max="90" className={inputCls} value={form.visit_interval_days} onChange={set('visit_interval_days')} /></Field>
          <Field label="Kameraman (çekim)"><StaffSelect staff={staff} value={form.shoot_user_id} onChange={set('shoot_user_id')} /></Field>
          <Field label="Çekim aralığı (gün)"><input type="number" min="1" max="90" className={inputCls} value={form.shoot_interval_days} onChange={set('shoot_interval_days')} /></Field>
          <Field label="Editör (paylaşım)"><StaffSelect staff={staff} value={form.editor_user_id} onChange={set('editor_user_id')} /></Field>
          <Field label="Çekim saati" hint="Rutin çekimler bu saatte planlanır."><input type="time" className={inputCls} value={form.shoot_time || ''} onChange={set('shoot_time')} /></Field>
          <Field label="Sonraki ziyaret tarihi" hint={editing ? undefined : 'Boş = otomatik'}><input type="date" className={inputCls} value={form.next_visit_date || ''} onChange={set('next_visit_date')} /></Field>
          <Field label="Sonraki çekim tarihi" hint={editing ? undefined : 'Boş = otomatik'}><input type="date" className={inputCls} value={form.next_shoot_date || ''} onChange={set('next_shoot_date')} /></Field>
        </FormSection>

        <Field label="Notlar"><textarea rows={3} className={inputCls} value={form.notes || ''} onChange={set('notes')} placeholder="Müşterinin hassasiyetleri, marka renkleri, yasaklı konular…" /></Field>
      </div>
    </Modal>
  );
}

function FormSection({ title, children }) {
  return (
    <div>
      <h4 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-2">{title}</h4>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{children}</div>
    </div>
  );
}

// ==========================================
// MÜŞTERİ DETAYI (geçmiş, görevler, içerik)
// ==========================================
function ClientDetailModal({ id, me, staff, onClose, onEdit, onChanged, notify }) {
  const isAdmin = me?.is_manager;
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('gecmis');
  const [newTask, setNewTask] = useState(false);
  const today = todayTR();

  const load = useCallback(() => getClient(id).then(setData).catch(err => notify(errMsg(err), 'error')), [id]);
  useEffect(() => { load(); }, [load]);

  const remove = async () => {
    if (!window.confirm(`${data.client.name} ve tüm görev/paylaşım geçmişi kalıcı olarak silinsin mi?\n\nSadece pasife almak için "Düzenle" > Durum: Ayrıldı seçin.`)) return;
    try {
      const res = await deleteClient(id);
      notify(res.message);
      onChanged();
      onClose();
    } catch (err) {
      notify(errMsg(err), 'error');
    }
  };

  if (!data) return <Modal open wide onClose={onClose} title="Yükleniyor…"><Spinner /></Modal>;
  const c = data.client;
  const open = data.tasks.filter(t => t.status === 'bekliyor');
  const history = data.tasks.filter(t => t.status !== 'bekliyor');
  const feedback = history.filter(t => t.type === 'ziyaret' && t.report);
  const refresh = () => { load(); onChanged(); };

  return (
    <Modal open wide onClose={onClose} title={c.name} subtitle={[c.sector, c.district, c.package_name].filter(Boolean).join(' · ')}
      footer={isAdmin ? <>{me?.is_admin && <button className={btnDanger} onClick={remove}><Trash2 className="w-4 h-4" />Sil</button>}<button className={btnGhost} onClick={() => onEdit(c)}><Pencil className="w-4 h-4" />Düzenle</button></> : null}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          <span className={`text-[11px] font-bold px-2 py-1 rounded-lg border ${(CLIENT_STATUS[c.status] || CLIENT_STATUS.aktif).chip}`}>{(CLIENT_STATUS[c.status] || CLIENT_STATUS.aktif).label}</span>
          {c.address && <a href={mapsLink(c.address)} target="_blank" rel="noreferrer" className={btnGhost + ' !py-1 text-xs'}><MapPin className="w-3.5 h-3.5" />Yol tarifi</a>}
          {c.contact_phone && <a href={telLink(c.contact_phone)} className={btnGhost + ' !py-1 text-xs'}><Phone className="w-3.5 h-3.5" />{c.contact_name || c.contact_phone}</a>}
          {c.contact_phone && <a href={whatsappLink(c.contact_phone)} target="_blank" rel="noreferrer" className={btnGhost + ' !py-1 text-xs'}><MessageCircle className="w-3.5 h-3.5" />WhatsApp</a>}
          {c.instagram && <a href={instagramLink(c.instagram)} target="_blank" rel="noreferrer" className={btnGhost + ' !py-1 text-xs'}><InstagramIcon className="w-3.5 h-3.5" />Instagram</a>}
          {c.drive_link && <a href={safeUrl(c.drive_link)} target="_blank" rel="noreferrer" className={btnGhost + ' !py-1 text-xs'}><FolderOpen className="w-3.5 h-3.5" />Drive</a>}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <KV label="Sözleşme" value={`${fmtDate(c.contract_start, { day: 'numeric', month: 'short', year: '2-digit' })} → ${fmtDate(c.contract_end, { day: 'numeric', month: 'short', year: '2-digit' })}`} />
          <KV label="Aylık ücret" value={c.monthly_fee ? money(c.monthly_fee) : '—'} />
          <KV label="Paket / hafta" value={`${c.weekly_posts} post · ${c.weekly_reels} reels · ${c.weekly_stories} story`} />
          <KV label="Paylaşım günleri" value={(c.posting_days || []).map(d => WEEKDAYS[d - 1]).join(', ') || '—'} />
          <KV label="Halkla ilişkiler" value={c.pr_name || 'Atanmamış'} warn={!c.pr_name} />
          <KV label="Kameraman" value={c.shoot_name || 'Atanmamış'} warn={!c.shoot_name} />
          <KV label="Editör" value={c.editor_name || 'Atanmamış'} warn={!c.editor_name} />
          <KV label="Memnuniyet" value={c.satisfaction ? `${'★'.repeat(c.satisfaction)}${'☆'.repeat(5 - c.satisfaction)}` : '—'} warn={c.satisfaction && c.satisfaction <= 2} />
          <KV label={`Ziyaret (her ${c.visit_interval_days} gün)`} value={c.next_visit_date ? `Sonraki: ${fmtDate(c.next_visit_date)}` : '—'} />
          <KV label={`Çekim (her ${c.shoot_interval_days} gün)`} value={c.next_shoot_date ? `Sonraki: ${fmtDate(c.next_shoot_date)}` : '—'} />
          <KV label="Son ziyaret" value={c.last_visit ? relDay(c.last_visit.slice(0, 10), today) : 'Yok'} />
          <KV label="Son çekim" value={c.last_shoot ? relDay(c.last_shoot.slice(0, 10), today) : 'Yok'} />
        </div>
        {c.notes && <p className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3 whitespace-pre-line">📌 {c.notes}</p>}

        <div className="flex gap-1 border-b border-slate-200">
          {[['gecmis', `Geçmiş (${history.length})`], ['acik', `Açık görevler (${open.length})`], ['geribildirim', `Geri bildirimler (${feedback.length})`], ['icerik', `Paylaşımlar (${data.contentLogs.length})`]].map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={`px-3 py-2 text-xs font-semibold border-b-2 -mb-px whitespace-nowrap ${tab === k ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500'}`}>{label}</button>
          ))}
        </div>

        {tab === 'acik' && (
          <div className="space-y-2">
            <button className={btnGhost + ' text-xs'} onClick={() => setNewTask(true)}><Plus className="w-3.5 h-3.5" />Bu müşteri için görev ekle</button>
            {open.length ? open.map(t => <TaskCard key={t.id} task={t} me={me} staff={staff} onChanged={refresh} notify={notify} showAssignee showClientLinks={false} />) : <p className="text-xs text-slate-400 py-4 text-center">Açık görev yok.</p>}
          </div>
        )}
        {tab === 'gecmis' && (
          <div className="space-y-2">
            {history.length ? history.map(t => <TaskCard key={t.id} task={t} me={me} staff={staff} onChanged={refresh} notify={notify} showAssignee showClientLinks={false} />) : <p className="text-xs text-slate-400 py-4 text-center">Henüz tamamlanan görev yok.</p>}
          </div>
        )}
        {tab === 'geribildirim' && (
          <div className="space-y-2">
            {feedback.length ? feedback.map(t => (
              <div key={t.id} className="text-xs bg-white border border-slate-200 rounded-xl p-3 space-y-1">
                <p className="font-semibold text-slate-700">{fmtDate(t.completed_at?.slice(0, 10))} · {t.completed_by_name} {t.report?.satisfaction ? <span className="text-amber-500 ml-1">{'★'.repeat(t.report.satisfaction)}</span> : null}</p>
                {t.report?.requests && <p><b>Talepler:</b> {t.report.requests}</p>}
                {t.report?.campaign && <p><b>Kampanya:</b> {t.report.campaign}</p>}
                {t.report?.extra_shoot_date && <p><b>Ekstra çekim:</b> {fmtDate(t.report.extra_shoot_date)} {t.report.extra_shoot_note || ''}</p>}
                {t.completion_note && <p className="text-slate-600">{t.completion_note}</p>}
              </div>
            )) : <p className="text-xs text-slate-400 py-4 text-center">Ziyaret raporu yok.</p>}
          </div>
        )}
        {tab === 'icerik' && (
          <div className="overflow-x-auto">
            {data.contentLogs.length ? (
              <table className="w-full text-xs">
                <thead><tr className="text-slate-400 text-left"><th className="py-1.5">Tarih</th><th>Tür</th><th>Paylaşan</th><th>Not</th></tr></thead>
                <tbody>{data.contentLogs.map(l => <tr key={l.id} className="border-t border-slate-100"><td className="py-1.5">{fmtDate(l.log_date)}</td><td className="font-semibold capitalize">{l.content_type}</td><td>{l.user_name}</td><td className="text-slate-500">{l.note || ''}</td></tr>)}</tbody>
              </table>
            ) : <p className="text-xs text-slate-400 py-4 text-center">Son 60 günde paylaşım işaretlenmemiş.</p>}
          </div>
        )}
      </div>
      {newTask && <TaskFormModal open me={me} staff={staff} defaults={{ client_id: c.id, type: 'cekim' }} onClose={() => setNewTask(false)} onSaved={(msg) => { setNewTask(false); notify(msg); refresh(); }} />}
    </Modal>
  );
}

function KV({ label, value, warn }) {
  return (
    <div className="rounded-lg bg-slate-50 border border-slate-100 px-2.5 py-1.5">
      <p className="text-[10px] text-slate-400 font-medium">{label}</p>
      <p className={`font-semibold ${warn ? 'text-rose-600' : 'text-slate-700'}`}>{value}</p>
    </div>
  );
}
