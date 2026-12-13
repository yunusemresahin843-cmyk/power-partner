import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Handshake, Plus, Search, Phone, MapPin, MessageCircle, CalendarClock, Trash2, Send, Building2, Target } from 'lucide-react';
import InstagramIcon from './InstagramIcon';
import { getProspects, getProspect, createProspect, updateProspect, addProspectNote, deleteProspect } from '../api';
import { ClientFormModal } from './ClientsView';
import {
  Modal, Field, StaffSelect, inputCls, btnPrimary, btnGhost, btnDanger, todayTR, fmtDate, relDay,
  mapsLink, telLink, whatsappLink, instagramLink, money, errMsg, Spinner, EmptyState, useToast, Avatar, fmtUtcTR
} from './shared';

export const STAGES = {
  yeni: { label: 'Yeni aday', chip: 'bg-slate-100 text-slate-700 border-slate-200' },
  arandi: { label: 'Arandı', chip: 'bg-sky-50 text-sky-700 border-sky-200' },
  randevu: { label: 'Randevu alındı', chip: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  gorusuldu: { label: 'Görüşüldü', chip: 'bg-violet-50 text-violet-700 border-violet-200' },
  teklif: { label: 'Teklif / Düşünüyor', chip: 'bg-amber-50 text-amber-700 border-amber-200' },
  sozlesme: { label: 'Sözleşme imzalandı', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  olumsuz: { label: 'Olumsuz', chip: 'bg-rose-50 text-rose-600 border-rose-200' }
};
const OPEN_STAGES = ['yeni', 'arandi', 'randevu', 'gorusuldu', 'teklif'];

export default function ProspectsView({ me, staff, goal }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('acik');
  const [q, setQ] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [detailId, setDetailId] = useState(null);
  const [toastNode, notify] = useToast();
  const today = todayTR();

  const load = useCallback(async () => {
    try {
      setRows((await getProspects()).data || []);
    } catch (err) {
      notify(errMsg(err), 'error');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => rows.reduce((m, r) => ({ ...m, [r.status]: (m[r.status] || 0) + 1 }), {}), [rows]);
  const openCount = OPEN_STAGES.reduce((s, k) => s + (counts[k] || 0), 0);
  const filtered = rows.filter(r =>
    (filter === 'hepsi' || (filter === 'acik' ? OPEN_STAGES.includes(r.status) : r.status === filter)) &&
    (!q || `${r.name} ${r.district || ''} ${r.sector || ''} ${r.contact_name || ''}`.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr')))
  );

  if (loading) return <Spinner />;

  return (
    <div className="space-y-4">
      {toastNode}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2"><Handshake className="w-5 h-5 text-emerald-600" />Satış — Aday İşletmeler</h2>
            <p className="text-xs text-slate-500 mt-0.5">Aranan ve ziyaret edilecek işletmeler. Randevu tarihi girildiğinde sorumlunun görev listesine düşer.</p>
          </div>
          <button className={btnPrimary} onClick={() => setNewOpen(true)}><Plus className="w-4 h-4" />Yeni Aday</button>
        </div>
        {goal && (
          <div className="mt-3 flex items-center gap-2 text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-3 py-2">
            <Target className="w-4 h-4" />Hedef: <b>{goal.current}/{goal.target}</b> sözleşme · {goal.daysLeft} gün kaldı · açık aday: <b>{openCount}</b>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 mt-4">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className={inputCls + ' pl-9'} placeholder="İşletme, semt, sektör ara…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="flex gap-1 overflow-x-auto scrollbar-none">
            {[['acik', 'Açık', openCount], ...Object.entries(STAGES).map(([k, v]) => [k, v.label, counts[k] || 0]), ['hepsi', 'Hepsi', rows.length]].map(([k, label, n]) => (
              <button key={k} onClick={() => setFilter(k)} className={`px-3 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap ${filter === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
                {label} <span className="opacity-60">{n}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200">
          <EmptyState icon={Handshake} title={rows.length ? 'Bu filtrede aday yok' : 'Henüz aday işletme yok'} text="Ziyaret edilecek veya aranan işletmeleri buraya ekleyin; her görüşmeyi not olarak işleyin."
            action={!rows.length ? <button className={btnPrimary} onClick={() => setNewOpen(true)}><Plus className="w-4 h-4" />İlk adayı ekle</button> : null} />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map(r => {
            const st = STAGES[r.status] || STAGES.yeni;
            const appt = r.appointment_date && OPEN_STAGES.includes(r.status);
            return (
              <button key={r.id} onClick={() => setDetailId(r.id)} className="text-left bg-white rounded-2xl border border-slate-200 shadow-sm p-4 hover:border-emerald-300 hover:shadow-md transition">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="font-bold text-slate-900 truncate">{r.name}</h4>
                    <p className="text-xs text-slate-500 truncate">{[r.sector, r.district].filter(Boolean).join(' · ') || '—'}</p>
                  </div>
                  <span className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full border ${st.chip}`}>{st.label}</span>
                </div>
                {appt && (
                  <p className={`mt-2 inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-lg ${r.appointment_date < today ? 'bg-rose-50 text-rose-700' : r.appointment_date === today ? 'bg-emerald-50 text-emerald-700' : 'bg-indigo-50 text-indigo-700'}`}>
                    <CalendarClock className="w-3.5 h-3.5" />{fmtDate(r.appointment_date)}{r.appointment_time ? ` ${r.appointment_time}` : ''} · {relDay(r.appointment_date, today)}
                  </p>
                )}
                {r.last_note && <p className="text-xs text-slate-600 mt-2 line-clamp-2">📝 {r.last_note}</p>}
                <div className="flex items-center justify-between mt-3 pt-3 border-t border-slate-100 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1">{r.assigned_name ? <><Avatar name={r.assigned_name} id={r.assigned_user_id} size="w-5 h-5 text-[8px] rounded-md" />{r.assigned_name}</> : 'Sorumlu yok'}</span>
                  <span>{r.offer_amount ? `${money(r.offer_amount)}/ay` : ''}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {newOpen && <ProspectFormModal staff={staff} me={me} onClose={() => setNewOpen(false)} onSaved={(msg) => { setNewOpen(false); notify(msg); load(); }} />}
      {detailId && <ProspectDetailModal id={detailId} me={me} staff={staff} notify={notify} onClose={() => setDetailId(null)} onChanged={load} />}
    </div>
  );
}

function ProspectFormModal({ prospect, staff, me, onClose, onSaved }) {
  const editing = Boolean(prospect?.id);
  const [form, setForm] = useState(() => ({
    name: '', sector: '', district: '', address: '', contact_name: '', phone: '', instagram: '',
    appointment_date: '', appointment_time: '', assigned_user_id: me?.is_manager ? null : me?.id, offer_amount: '', notes: '',
    ...Object.fromEntries(Object.entries(prospect || {}).filter(([, v]) => v !== null && v !== undefined))
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e?.target ? e.target.value : e }));

  const submit = async () => {
    if (!form.name.trim()) { setError('İşletme adı zorunludur.'); return; }
    setSaving(true);
    setError(null);
    try {
      const payload = { ...form };
      ['id', 'status', 'assigned_name', 'note_count', 'last_note', 'client_id', 'created_by', 'created_at', 'updated_at', 'last_contact_at'].forEach(k => delete payload[k]);
      const res = editing ? await updateProspect(prospect.id, payload) : await createProspect(payload);
      onSaved(res.message);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={editing ? 'Adayı Düzenle' : 'Yeni Aday İşletme'}
      footer={<><button className={btnGhost} onClick={onClose}>Vazgeç</button><button className={btnPrimary} disabled={saving} onClick={submit}>{saving ? 'Kaydediliyor…' : 'Kaydet'}</button></>}>
      <div className="space-y-3">
        {error && <div className="text-xs bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-2.5">{error}</div>}
        <Field label="İşletme adı *"><input className={inputCls} value={form.name} onChange={set('name')} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Sektör"><input className={inputCls} value={form.sector} onChange={set('sector')} /></Field>
          <Field label="Semt / İlçe"><input className={inputCls} value={form.district} onChange={set('district')} /></Field>
        </div>
        <Field label="Adres"><input className={inputCls} value={form.address} onChange={set('address')} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Yetkili"><input className={inputCls} value={form.contact_name} onChange={set('contact_name')} /></Field>
          <Field label="Telefon"><input className={inputCls} value={form.phone} onChange={set('phone')} /></Field>
          <Field label="Instagram"><input className={inputCls} value={form.instagram} onChange={set('instagram')} placeholder="@isletme" /></Field>
          <Field label="Teklif (aylık ₺)"><input type="number" min="0" className={inputCls} value={form.offer_amount} onChange={set('offer_amount')} /></Field>
        </div>
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 space-y-3">
          <p className="text-xs font-semibold text-indigo-800">Randevu (girilirse sorumlunun görev listesine düşer)</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tarih"><input type="date" className={inputCls} value={form.appointment_date || ''} onChange={set('appointment_date')} /></Field>
            <Field label="Saat"><input type="time" className={inputCls} value={form.appointment_time || ''} onChange={set('appointment_time')} /></Field>
          </div>
          <Field label="Görüşmeye gidecek kişi"><StaffSelect staff={staff} value={form.assigned_user_id} onChange={set('assigned_user_id')} placeholder="Seçiniz" /></Field>
        </div>
        <Field label="Not"><textarea rows={2} className={inputCls} value={form.notes || ''} onChange={set('notes')} placeholder="Nasıl ulaşıldı, ilgilendiği paket…" /></Field>
      </div>
    </Modal>
  );
}

export function ProspectDetailModal({ id, me, staff, notify, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [note, setNote] = useState('');
  const [stage, setStage] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const today = todayTR();

  const load = useCallback(() => getProspect(id).then(setData).catch(err => notify(errMsg(err), 'error')), [id]);
  useEffect(() => { load(); }, [load]);

  if (!data) return <Modal open onClose={onClose} title="Yükleniyor…"><Spinner /></Modal>;
  const p = data.prospect;
  const st = STAGES[p.status] || STAGES.yeni;
  const refresh = () => { load(); onChanged(); };

  const saveNote = async () => {
    if (!note.trim() && !stage) return;
    try {
      await addProspectNote(p.id, { text: note, status: stage || undefined });
      setNote(''); setStage('');
      notify('Kaydedildi.');
      refresh();
    } catch (err) {
      notify(errMsg(err), 'error');
    }
  };

  const remove = async () => {
    if (!window.confirm(`${p.name} adayı ve tüm notları silinsin mi?`)) return;
    try {
      notify((await deleteProspect(p.id)).message);
      onChanged();
      onClose();
    } catch (err) {
      notify(errMsg(err), 'error');
    }
  };

  return (
    <Modal open onClose={onClose} title={p.name} subtitle={[p.sector, p.district].filter(Boolean).join(' · ')}
      footer={<>
        {me?.is_admin && <button className={btnDanger} onClick={remove}><Trash2 className="w-4 h-4" />Sil</button>}
        <button className={btnGhost} onClick={() => setEditOpen(true)}>Düzenle / Randevu</button>
        {me?.is_manager && !p.client_id && p.status !== 'olumsuz' && <button className={btnPrimary + ' !bg-emerald-600 hover:!bg-emerald-700'} onClick={() => setConvertOpen(true)}><Building2 className="w-4 h-4" />Müşteriye Dönüştür</button>}
      </>}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          <span className={`text-[11px] font-bold px-2 py-1 rounded-lg border ${st.chip}`}>{st.label}</span>
          {p.phone && <a href={telLink(p.phone)} className={btnGhost + ' !py-1 text-xs'}><Phone className="w-3.5 h-3.5" />{p.contact_name || p.phone}</a>}
          {p.phone && <a href={whatsappLink(p.phone)} target="_blank" rel="noreferrer" className={btnGhost + ' !py-1 text-xs'}><MessageCircle className="w-3.5 h-3.5" />WhatsApp</a>}
          {(p.address || p.district) && <a href={mapsLink(p.address || `${p.name} ${p.district}`)} target="_blank" rel="noreferrer" className={btnGhost + ' !py-1 text-xs'}><MapPin className="w-3.5 h-3.5" />Harita</a>}
          {p.instagram && <a href={instagramLink(p.instagram)} target="_blank" rel="noreferrer" className={btnGhost + ' !py-1 text-xs'}><InstagramIcon className="w-3.5 h-3.5" />Instagram</a>}
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-slate-50 px-2.5 py-1.5"><p className="text-[10px] text-slate-400">Randevu</p><p className="font-semibold text-slate-700">{p.appointment_date ? `${fmtDate(p.appointment_date)}${p.appointment_time ? ` ${p.appointment_time}` : ''} · ${relDay(p.appointment_date, today)}` : '—'}</p></div>
          <div className="rounded-lg bg-slate-50 px-2.5 py-1.5"><p className="text-[10px] text-slate-400">Sorumlu</p><p className="font-semibold text-slate-700">{p.assigned_name || '—'}</p></div>
          <div className="rounded-lg bg-slate-50 px-2.5 py-1.5"><p className="text-[10px] text-slate-400">Teklif</p><p className="font-semibold text-slate-700">{p.offer_amount ? `${money(p.offer_amount)} / ay` : '—'}</p></div>
          <div className="rounded-lg bg-slate-50 px-2.5 py-1.5"><p className="text-[10px] text-slate-400">Son temas</p><p className="font-semibold text-slate-700">{p.last_contact_at || '—'}</p></div>
        </div>
        {p.notes && <p className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3 whitespace-pre-line">📌 {p.notes}</p>}

        {p.status !== 'sozlesme' && (
          <div className="rounded-xl border border-slate-200 p-3 space-y-2">
            <p className="text-xs font-semibold text-slate-700">Görüşme notu ekle</p>
            <textarea rows={2} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ör. Aradım, sahibi yoktu; perşembe tekrar aranacak." />
            <div className="flex gap-2">
              <select className={inputCls} value={stage} onChange={(e) => setStage(e.target.value)}>
                <option value="">Aşama değişmesin</option>
                {Object.entries(STAGES).filter(([k]) => k !== 'sozlesme').map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
              <button className={btnPrimary} onClick={saveNote}><Send className="w-4 h-4" /></button>
            </div>
          </div>
        )}

        <div>
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">Geçmiş</p>
          <ul className="space-y-2">
            {data.notes.map(n => (
              <li key={n.id} className="text-xs border-l-2 border-slate-200 pl-3">
                <p className="text-slate-400">{n.user_name || '—'} · {fmtUtcTR(n.created_at)}{n.status_change ? <> · <span className="font-semibold text-slate-600">{STAGES[n.status_change]?.label || n.status_change}</span></> : null}</p>
                {n.text && <p className="text-slate-700 whitespace-pre-line">{n.text}</p>}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {editOpen && <ProspectFormModal prospect={p} staff={staff} me={me} onClose={() => setEditOpen(false)} onSaved={(msg) => { setEditOpen(false); notify(msg); refresh(); }} />}
      {convertOpen && (
        <ClientFormModal
          staff={staff}
          client={{ name: p.name, sector: p.sector || '', district: p.district || '', address: p.address || '', contact_name: p.contact_name || '', contact_phone: p.phone || '', instagram: p.instagram || '', monthly_fee: p.offer_amount || '', notes: p.notes || '', source_prospect_id: p.id }}
          onClose={() => setConvertOpen(false)}
          onSaved={(msg) => { setConvertOpen(false); notify(msg); refresh(); }}
        />
      )}
    </Modal>
  );
}
