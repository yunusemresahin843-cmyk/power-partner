import React, { useEffect, useState } from 'react';
import {
  CheckCircle2, Clock, MapPin, Phone, FolderOpen, Pencil, Trash2, RotateCcw, Ban,
  MessageCircle, Star, CalendarClock, ExternalLink, Check
} from 'lucide-react';
import InstagramIcon from './InstagramIcon';
import {
  TASK_TYPES, ORIGIN_LABELS, TypeChip, Avatar, Modal, Field, StaffSelect, inputCls, btnPrimary, btnGhost,
  todayTR, addDays, fmtDate, relDay, mapsLink, telLink, whatsappLink, instagramLink, safeUrl, errMsg
} from './shared';
import {
  completeAgencyTask, reopenAgencyTask, cancelAgencyTask, deleteAgencyTask, updateAgencyTask, createAgencyTask, getClients
} from '../api';

// ==========================================
// GÖREV KARTI
// ==========================================
export function TaskCard({ task, me, staff = [], onChanged, notify, showAssignee = false, showClientLinks = true, scheduleLocked = false }) {
  const [completeOpen, setCompleteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const today = todayTR();
  const isAdmin = me?.is_manager;
  const canEdit = isAdmin || Number(task.assigned_user_id) === Number(me?.id) || Number(task.created_by) === Number(me?.id) || !task.assigned_user_id;
  const canDelete = isAdmin || Number(task.created_by) === Number(me?.id);
  const t = TASK_TYPES[task.type] || TASK_TYPES.diger;
  const done = task.status === 'tamamlandi';
  const cancelled = task.status === 'iptal';
  const overdue = !done && !cancelled && task.due_date && task.due_date < today;
  const address = task.location || task.client_address;
  const phone = task.client_contact_phone;

  const run = async (fn, okText) => {
    setBusy(true);
    try {
      const res = await fn();
      notify?.(res?.message || okText);
      onChanged?.();
    } catch (err) {
      notify?.(errMsg(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const postpone = () => run(() => updateAgencyTask(task.id, { due_date: addDays(task.due_date && task.due_date > today ? task.due_date : today, 1) }), 'Görev bir gün ertelendi.');
  const cancel = () => {
    const reason = window.prompt('İptal nedeni (ör. işletme kapalıydı, müşteri erteledi):', '');
    if (reason === null) return;
    run(() => cancelAgencyTask(task.id, reason), 'Görev iptal edildi.');
  };
  const remove = () => { if (window.confirm('Bu görev kalıcı olarak silinsin mi?')) run(() => deleteAgencyTask(task.id), 'Görev silindi.'); };

  return (
    <div className={`bg-white rounded-2xl border border-slate-200 border-l-4 ${t.bar} shadow-sm p-3.5 sm:p-4 ${done || cancelled ? 'opacity-75' : ''}`}>
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1">
            <TypeChip type={task.type} />
            {task.origin && task.origin !== 'rutin' && (
              <span className="text-[10px] font-bold uppercase tracking-wide text-orange-700 bg-orange-50 border border-orange-200 px-1.5 py-0.5 rounded">{ORIGIN_LABELS[task.origin]}</span>
            )}
            {overdue && <span className="text-[10px] font-bold uppercase tracking-wide text-white bg-rose-500 px-1.5 py-0.5 rounded">Gecikti · {relDay(task.due_date, today)}</span>}
            {done && <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">Tamamlandı</span>}
            {cancelled && <span className="text-[10px] font-bold uppercase tracking-wide text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">İptal</span>}
          </div>
          <h4 className={`font-bold text-slate-900 text-sm sm:text-[15px] leading-snug ${cancelled ? 'line-through' : ''}`}>{task.client_name || task.title}</h4>
          {task.client_name && task.title && !task.title.endsWith(task.client_name) && <p className="text-xs text-slate-600 mt-0.5">{task.title}</p>}
          {task.description && <p className="text-xs text-slate-600 mt-1 whitespace-pre-line">{task.description}</p>}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-slate-500">
            <span className={`inline-flex items-center gap-1 ${overdue ? 'text-rose-600 font-semibold' : ''}`}>
              <CalendarClock className="w-3.5 h-3.5" />
              {task.due_date ? fmtDate(task.due_date) : 'Tarihsiz'}{task.due_time ? ` · ${task.due_time}` : ''}
            </span>
            {showAssignee && (
              <span className="inline-flex items-center gap-1">
                {task.assigned_name ? <><Avatar name={task.assigned_name} id={task.assigned_user_id} size="w-4 h-4 text-[8px] rounded-md" />{task.assigned_name}</> : <span className="text-amber-600 font-semibold">Atanmamış</span>}
              </span>
            )}
            {task.created_by_name && task.origin !== 'rutin' && <span>Oluşturan: {task.created_by_name}</span>}
          </div>

          {showClientLinks && (address || phone || task.client_instagram || task.client_drive_link) && (
            <div className="flex flex-wrap gap-1.5 mt-2.5">
              {address && <a href={mapsLink(address)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100"><MapPin className="w-3 h-3" />Yol tarifi</a>}
              {phone && <a href={telLink(phone)} className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100"><Phone className="w-3 h-3" />{task.client_contact_name || 'Ara'}</a>}
              {phone && <a href={whatsappLink(phone)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100"><MessageCircle className="w-3 h-3" />WhatsApp</a>}
              {task.client_instagram && <a href={instagramLink(task.client_instagram)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg bg-pink-50 border border-pink-200 text-pink-700 hover:bg-pink-100"><InstagramIcon className="w-3 h-3" />Instagram</a>}
              {(task.drive_link || task.client_drive_link) && <a href={safeUrl(task.drive_link || task.client_drive_link)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 hover:bg-sky-100"><FolderOpen className="w-3 h-3" />Drive</a>}
            </div>
          )}

          {(done || cancelled) && (task.completion_note || task.report || task.completed_at) && (
            <div className="mt-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1">
              <p className="text-slate-500">{done ? '✓' : '✕'} {task.completed_by_name || ''} · {task.completed_at}</p>
              <ReportSummary task={task} />
            </div>
          )}
        </div>
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center gap-1.5 mt-3 pt-3 border-t border-slate-100">
          {!done && !cancelled ? (
            <>
              <button disabled={busy} onClick={() => setCompleteOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-bold bg-emerald-600 text-white hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-50">
                <CheckCircle2 className="w-4 h-4" /> Tamamla
              </button>
              {!scheduleLocked && <>
                <button disabled={busy} onClick={postpone} className={btnGhost + ' !py-2 !px-2.5 text-xs'} title="Bir gün ertele"><Clock className="w-3.5 h-3.5" />Ertele</button>
                <button disabled={busy} onClick={() => setEditOpen(true)} className={btnGhost + ' !py-2 !px-2.5 text-xs'}><Pencil className="w-3.5 h-3.5" />Düzenle / Devret</button>
                <button disabled={busy} onClick={cancel} className="ml-auto p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="İptal et"><Ban className="w-4 h-4" /></button>
              </>}
            </>
          ) : (
            <button disabled={busy} onClick={() => run(() => reopenAgencyTask(task.id), 'Görev yeniden açıldı.')} className={btnGhost + ' !py-1.5 text-xs'}><RotateCcw className="w-3.5 h-3.5" />Geri al</button>
          )}
          {canDelete && <button disabled={busy} onClick={remove} className={`p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 ${done || cancelled ? 'ml-auto' : ''}`} title="Sil"><Trash2 className="w-4 h-4" /></button>}
        </div>
      )}

      <CompleteTaskModal open={completeOpen} task={task} onClose={() => setCompleteOpen(false)} onDone={(msg) => { setCompleteOpen(false); notify?.(msg); onChanged?.(); }} notify={notify} />
      {editOpen && <TaskFormModal open task={task} me={me} staff={staff} onClose={() => setEditOpen(false)} onSaved={(msg) => { setEditOpen(false); notify?.(msg); onChanged?.(); }} />}
    </div>
  );
}

export function ReportSummary({ task }) {
  const r = task.report || {};
  const rows = [];
  if (r.satisfaction) rows.push(<span key="s" className="inline-flex items-center gap-0.5 text-amber-600 font-semibold">{'★'.repeat(r.satisfaction)}{'☆'.repeat(5 - r.satisfaction)} <span className="text-slate-500 font-normal ml-1">memnuniyet</span></span>);
  if (r.requests) rows.push(<p key="r"><b className="text-slate-700">Talepler:</b> {r.requests}</p>);
  if (r.campaign) rows.push(<p key="c"><b className="text-slate-700">Kampanya:</b> {r.campaign}{r.campaign_date ? ` (${fmtDate(r.campaign_date)})` : ''}</p>);
  if (r.extra_shoot_date) rows.push(<p key="e"><b className="text-slate-700">Ekstra çekim talebi:</b> {fmtDate(r.extra_shoot_date)}{r.extra_shoot_time ? ` ${r.extra_shoot_time}` : ''} {r.extra_shoot_note ? `— ${r.extra_shoot_note}` : ''}</p>);
  if (r.materials) rows.push(<p key="m"><b className="text-slate-700">Çekilen:</b> {r.materials}</p>);
  if (r.result) rows.push(<p key="res"><b className="text-slate-700">Sonuç:</b> {SALES_RESULTS[r.result] || r.result}</p>);
  if (r.post_link) rows.push(<p key="pl"><a className="text-indigo-600 underline inline-flex items-center gap-1" href={safeUrl(r.post_link)} target="_blank" rel="noreferrer">Paylaşım linki <ExternalLink className="w-3 h-3" /></a></p>);
  if (task.completion_note) rows.push(<p key="n" className="text-slate-700 whitespace-pre-line">{task.completion_note}</p>);
  return <>{rows}</>;
}

const SALES_RESULTS = { sozlesme: 'Sözleşme imzalandı 🎉', olumlu: 'Olumlu — tekrar görüşülecek', dusunuyor: 'Düşünüyor', olumsuz: 'Olumsuz' };

// ==========================================
// GÖREV TAMAMLAMA (Türe özel rapor formu)
// ==========================================
export function CompleteTaskModal({ open, task, onClose, onDone, notify }) {
  const [form, setForm] = useState({});
  const [extraShoot, setExtraShoot] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({ drive_link: task.drive_link || task.client_drive_link || '' });
      setExtraShoot(false);
    }
  }, [open, task]);

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e?.target ? e.target.value : e }));

  const submit = async () => {
    if (task.type === 'ziyaret' && !form.satisfaction) {
      notify?.('Lütfen müşteri memnuniyetini (1-5) işaretleyin.', 'error');
      return;
    }
    if (task.type === 'ziyaret' && extraShoot && !form.extra_shoot_date) {
      notify?.('Ekstra çekim için tarih seçin.', 'error');
      return;
    }
    setSaving(true);
    try {
      const report = {};
      ['satisfaction', 'requests', 'campaign', 'campaign_date', 'materials', 'result', 'post_link'].forEach(k => { if (form[k]) report[k] = form[k]; });
      if (extraShoot) ['extra_shoot_date', 'extra_shoot_time', 'extra_shoot_note'].forEach(k => { if (form[k]) report[k] = form[k]; });
      const res = await completeAgencyTask(task.id, {
        completion_note: form.note || '',
        drive_link: task.type === 'cekim' ? form.drive_link : undefined,
        report
      });
      onDone(res.message);
    } catch (err) {
      notify?.(errMsg(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const t = TASK_TYPES[task.type] || TASK_TYPES.diger;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${t.label} — Tamamla`}
      subtitle={task.client_name || task.title}
      footer={<>
        <button className={btnGhost} onClick={onClose}>Vazgeç</button>
        <button className={btnPrimary + ' !bg-emerald-600 hover:!bg-emerald-700'} disabled={saving} onClick={submit}><Check className="w-4 h-4" />{saving ? 'Kaydediliyor…' : 'Tamamlandı olarak kaydet'}</button>
      </>}
    >
      <div className="space-y-4">
        {task.type === 'ziyaret' && (
          <>
            <Field label="Müşteri memnuniyeti *">
              <div className="flex gap-1.5">
                {[1, 2, 3, 4, 5].map(n => (
                  <button key={n} type="button" onClick={() => setForm(f => ({ ...f, satisfaction: n }))}
                    className={`flex-1 py-2 rounded-xl border text-sm font-bold transition ${form.satisfaction >= n ? 'bg-amber-400 border-amber-400 text-white' : 'bg-white border-slate-200 text-slate-400 hover:border-amber-300'}`}>
                    <Star className={`w-4 h-4 mx-auto ${form.satisfaction >= n ? 'fill-white' : ''}`} />
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">1: Hiç memnun değil · 5: Çok memnun. 2 ve altı yöneticiye risk olarak düşer.</p>
            </Field>
            <Field label="Müşterinin talepleri / iletmek istedikleri">
              <textarea rows={2} className={inputCls} value={form.requests || ''} onChange={set('requests')} placeholder="Ör. Daha fazla Reels istiyor, menü fotoğrafları yenilenmeli…" />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Planlanan kampanya / duyuru" className="sm:col-span-2" hint="Doldurulursa editöre otomatik duyuru görevi açılır.">
                <input className={inputCls} value={form.campaign || ''} onChange={set('campaign')} placeholder="Ör. Yılbaşı %20 indirim" />
              </Field>
              <Field label="Kampanya tarihi">
                <input type="date" className={inputCls} value={form.campaign_date || ''} onChange={set('campaign_date')} />
              </Field>
            </div>
            <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3">
              <label className="flex items-center gap-2 text-sm font-semibold text-sky-800 cursor-pointer">
                <input type="checkbox" checked={extraShoot} onChange={(e) => setExtraShoot(e.target.checked)} className="w-4 h-4 accent-sky-600" />
                Müşteri ekstra çekim istiyor (toplantı, davet, etkinlik…)
              </label>
              {extraShoot && (
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <Field label="Çekim tarihi *"><input type="date" className={inputCls} value={form.extra_shoot_date || ''} min={todayTR()} onChange={set('extra_shoot_date')} /></Field>
                  <Field label="Saat"><input type="time" className={inputCls} value={form.extra_shoot_time || ''} onChange={set('extra_shoot_time')} /></Field>
                  <Field label="Açıklama" className="col-span-2"><input className={inputCls} value={form.extra_shoot_note || ''} onChange={set('extra_shoot_note')} placeholder="Ör. Yıl sonu özel daveti" /></Field>
                  <p className="col-span-2 text-[11px] text-sky-700">Kameramana otomatik çekim görevi açılır.</p>
                </div>
              )}
            </div>
          </>
        )}

        {task.type === 'cekim' && (
          <>
            <Field label="Google Drive klasör linki" hint="Materyalleri yüklediğiniz klasör. Editör buradan görür.">
              <input className={inputCls} value={form.drive_link || ''} onChange={set('drive_link')} placeholder="https://drive.google.com/…" />
            </Field>
            <Field label="Çekilen materyal">
              <input className={inputCls} value={form.materials || ''} onChange={set('materials')} placeholder="Ör. 30 fotoğraf, 6 video (2 Reels için)" />
            </Field>
          </>
        )}

        {task.type === 'icerik' && (
          <Field label="Paylaşım linki (varsa)">
            <input className={inputCls} value={form.post_link || ''} onChange={set('post_link')} placeholder="https://instagram.com/p/…" />
          </Field>
        )}

        {task.type === 'satis' && (
          <Field label="Görüşme sonucu">
            <select className={inputCls} value={form.result || ''} onChange={set('result')}>
              <option value="">Seçiniz</option>
              {Object.entries(SALES_RESULTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            {form.result === 'sozlesme' && <p className="text-[11px] text-emerald-700 mt-1">İşletme müşteri listesine "kurulum bekliyor" olarak eklenir; yönetici paket ve ekip atamasını tamamlar.</p>}
          </Field>
        )}

        <Field label="Not">
          <textarea rows={3} className={inputCls} value={form.note || ''} onChange={set('note')} placeholder="Kısa bir not bırakın (isteğe bağlı)" />
        </Field>
      </div>
    </Modal>
  );
}

// ==========================================
// GÖREV OLUŞTUR / DÜZENLE
// ==========================================
let clientsCache = null;

export function TaskFormModal({ open, task, me, staff = [], defaults = {}, onClose, onSaved }) {
  const editing = Boolean(task?.id);
  const isAdmin = me?.is_manager;
  const [clients, setClients] = useState(clientsCache || []);
  const [form, setForm] = useState(() => ({
    type: task?.type || defaults.type || 'cekim',
    client_id: task?.client_id || defaults.client_id || '',
    title: task?.title || '',
    description: task?.description || '',
    location: task?.location || '',
    assigned_user_id: task?.assigned_user_id ?? defaults.assigned_user_id ?? null,
    due_date: task?.due_date || defaults.due_date || todayTR(),
    due_time: task?.due_time || ''
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!open) return;
    getClients({ status: 'hepsi' }).then(r => { clientsCache = (r.data || []).filter(c => c.status !== 'ayrildi'); setClients(clientsCache); }).catch(() => {});
  }, [open]);

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e?.target ? e.target.value : e }));
  const client = clients.find(c => Number(c.id) === Number(form.client_id));
  const autoAssignee = client && { ziyaret: client.pr_name, cekim: client.shoot_name, icerik: client.editor_name }[form.type];

  const submit = async () => {
    if (!form.client_id && !form.title.trim()) {
      setError('Müşteri seçin veya bir başlık yazın.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = { ...form, client_id: form.client_id || null, due_time: form.due_time || null, due_date: form.due_date || null };
      if (editing) {
        await updateAgencyTask(task.id, payload);
        onSaved('Görev güncellendi.');
      } else {
        await createAgencyTask(payload);
        onSaved('Görev oluşturuldu ve ilgili kişiye iletildi.');
      }
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Görevi Düzenle' : 'Yeni Görev / Talep'}
      subtitle={editing ? 'Tarihi değiştirerek erteleyebilir, sorumluyu değiştirerek devredebilirsiniz.' : 'Ör. müşteri ekstra çekim istedi, beni X noktasına bırakır mısın, yeni işletme ziyareti…'}
      footer={<>
        <button className={btnGhost} onClick={onClose}>Vazgeç</button>
        <button className={btnPrimary} disabled={saving} onClick={submit}>{saving ? 'Kaydediliyor…' : editing ? 'Kaydet' : 'Oluştur'}</button>
      </>}
    >
      <div className="space-y-3.5">
        {error && <div className="text-xs bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-2.5">{error}</div>}
        {(!editing || isAdmin) && (
          <Field label="Görev türü">
            <div className="grid grid-cols-3 gap-1.5">
              {Object.entries(TASK_TYPES).map(([k, v]) => {
                const Icon = v.icon;
                return (
                  <button key={k} type="button" onClick={() => setForm(f => ({ ...f, type: k }))}
                    className={`flex flex-col items-center gap-1 py-2 rounded-xl border text-[11px] font-semibold transition ${form.type === k ? `${v.chip} ring-2 ring-offset-1 ring-indigo-300` : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                    <Icon className="w-4 h-4" />{v.short}
                  </button>
                );
              })}
            </div>
          </Field>
        )}
        {(!editing || isAdmin) && (
          <Field label="Müşteri işletme" hint={form.type === 'satis' ? 'Yeni işletme ise boş bırakıp başlığa işletme adını yazın.' : undefined}>
            <select className={inputCls} value={form.client_id || ''} onChange={set('client_id')}>
              <option value="">— Müşteri dışı / genel —</option>
              {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="Başlık" hint={form.client_id ? 'Boş bırakılırsa otomatik oluşturulur.' : undefined}>
          <input className={inputCls} value={form.title} onChange={set('title')} placeholder={form.type === 'lojistik' ? 'Ör. Ilgın Hanım\'ı Moda\'ya bırak' : form.type === 'satis' ? 'Ör. Yeni işletme: Deniz Cafe' : 'Ör. Özel davet çekimi'} />
        </Field>
        <Field label="Açıklama">
          <textarea rows={2} className={inputCls} value={form.description} onChange={set('description')} placeholder="Detaylar, iletişim kişisi, özel istekler…" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tarih"><input type="date" className={inputCls} value={form.due_date || ''} onChange={set('due_date')} /></Field>
          <Field label="Saat"><input type="time" className={inputCls} value={form.due_time || ''} onChange={set('due_time')} /></Field>
        </div>
        <Field label="Adres / Konum" hint={client?.address ? `Boş bırakılırsa: ${client.address}` : undefined}>
          <input className={inputCls} value={form.location} onChange={set('location')} placeholder="Adres veya buluşma noktası" />
        </Field>
        <Field label="Sorumlu personel" hint={!form.assigned_user_id && autoAssignee ? `Boş bırakılırsa müşterinin sorumlusuna atanır: ${autoAssignee}` : undefined}>
          <StaffSelect staff={staff} value={form.assigned_user_id} onChange={(v) => setForm(f => ({ ...f, assigned_user_id: v }))} placeholder={autoAssignee ? `Otomatik (${autoAssignee})` : 'Atanmamış'} />
        </Field>
      </div>
    </Modal>
  );
}
