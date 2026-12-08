import React, { useEffect } from 'react';
import { MessageSquareHeart, Camera, Clapperboard, Car, Handshake, ClipboardList, X } from 'lucide-react';

// ==========================================
// GÖREV TÜRLERİ
// ==========================================
export const TASK_TYPES = {
  ziyaret: { label: 'Müşteri Ziyareti', short: 'Ziyaret', icon: MessageSquareHeart, chip: 'bg-rose-50 text-rose-700 border-rose-200', dot: 'bg-rose-500', bar: 'border-l-rose-500' },
  cekim: { label: 'Çekim', short: 'Çekim', icon: Camera, chip: 'bg-sky-50 text-sky-700 border-sky-200', dot: 'bg-sky-500', bar: 'border-l-sky-500' },
  icerik: { label: 'İçerik / Paylaşım', short: 'İçerik', icon: Clapperboard, chip: 'bg-violet-50 text-violet-700 border-violet-200', dot: 'bg-violet-500', bar: 'border-l-violet-500' },
  lojistik: { label: 'Ulaşım / Lojistik', short: 'Lojistik', icon: Car, chip: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500', bar: 'border-l-amber-500' },
  satis: { label: 'Satış Ziyareti', short: 'Satış', icon: Handshake, chip: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500', bar: 'border-l-emerald-500' },
  diger: { label: 'Diğer', short: 'Diğer', icon: ClipboardList, chip: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-400', bar: 'border-l-slate-400' }
};

export const ORIGIN_LABELS = { rutin: 'Rutin (14 gün)', talep: 'Talep', manuel: 'Yönetici' };

export const CLIENT_STATUS = {
  aktif: { label: 'Aktif', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  kurulum: { label: 'Kurulum Bekliyor', chip: 'bg-amber-50 text-amber-700 border-amber-200' },
  donduruldu: { label: 'Donduruldu', chip: 'bg-slate-100 text-slate-600 border-slate-200' },
  ayrildi: { label: 'Ayrıldı', chip: 'bg-rose-50 text-rose-700 border-rose-200' }
};

export const WEEKDAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

// ==========================================
// TARİH YARDIMCILARI (İstanbul saatine göre)
// ==========================================
export const todayTR = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });

export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function diffDays(a, b) {
  return Math.round((new Date(`${a}T00:00:00Z`) - new Date(`${b}T00:00:00Z`)) / 86400000);
}

export function isoWeekday(dateStr) {
  const day = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

export const weekStart = (dateStr) => addDays(dateStr, 1 - isoWeekday(dateStr));

export function fmtDate(dateStr, opts = { day: 'numeric', month: 'short', weekday: 'short' }) {
  if (!dateStr) return '—';
  return new Date(`${dateStr.slice(0, 10)}T12:00:00Z`).toLocaleDateString('tr-TR', { ...opts, timeZone: 'UTC' });
}

export function fmtLongToday() {
  return new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' });
}

export function relDay(dateStr, today = todayTR()) {
  if (!dateStr) return 'Tarihsiz';
  const d = diffDays(dateStr.slice(0, 10), today);
  if (d === 0) return 'Bugün';
  if (d === 1) return 'Yarın';
  if (d === -1) return 'Dün';
  if (d < 0) return `${-d} gün önce`;
  return `${d} gün sonra`;
}

export function daysSince(dateTimeStr, today = todayTR()) {
  if (!dateTimeStr) return null;
  return diffDays(today, dateTimeStr.slice(0, 10));
}

export const money = (n) => (Number(n) || 0).toLocaleString('tr-TR', { maximumFractionDigits: 0 }) + ' ₺';

// ==========================================
// BAĞLANTI YARDIMCILARI
// ==========================================
export function mapsLink(address) {
  return address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : null;
}

export function telLink(phone) {
  if (!phone) return null;
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

export function whatsappLink(phone) {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0')) digits = `90${digits.slice(1)}`;
  else if (digits.length === 10) digits = `90${digits}`;
  return `https://wa.me/${digits}`;
}

export function instagramLink(handle) {
  if (!handle) return null;
  if (/^https?:\/\//i.test(handle)) return handle;
  return `https://instagram.com/${handle.replace(/^@/, '').trim()}`;
}

export function safeUrl(url) {
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

// ==========================================
// ORTAK BİLEŞENLER
// ==========================================
const AVATAR_COLORS = ['bg-rose-500', 'bg-sky-500', 'bg-violet-500', 'bg-amber-500', 'bg-emerald-500', 'bg-indigo-500', 'bg-pink-500', 'bg-teal-500'];

export function Avatar({ name, id, size = 'w-8 h-8 text-xs' }) {
  const initials = (name || '?').split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase();
  const color = AVATAR_COLORS[Math.abs(Number(id) || (name || '').length) % AVATAR_COLORS.length];
  return (
    <div className={`${size} ${color} rounded-xl text-white font-bold flex items-center justify-center shrink-0`} title={name}>
      {initials}
    </div>
  );
}

export function TypeChip({ type, className = '' }) {
  const t = TASK_TYPES[type] || TASK_TYPES.diger;
  const Icon = t.icon;
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${t.chip} ${className}`}>
      <Icon className="w-3 h-3" />
      {t.short}
    </span>
  );
}

export function Modal({ open, onClose, title, subtitle, children, footer, wide = false }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm p-0 sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={`bg-white w-full ${wide ? 'sm:max-w-4xl' : 'sm:max-w-lg'} max-h-[92vh] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col`}>
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-100">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 truncate">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Kapat">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-5 py-4 overflow-y-auto flex-1">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/60 rounded-b-2xl flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, hint, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="text-xs font-semibold text-slate-600">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className="text-[11px] text-slate-400 mt-0.5 block">{hint}</span>}
    </label>
  );
}

export const inputCls = 'w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 transition';
export const btnPrimary = 'inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 transition active:scale-[0.98]';
export const btnGhost = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 disabled:opacity-50 transition active:scale-[0.98]';
export const btnDanger = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 disabled:opacity-50 transition';

export function StaffSelect({ staff, value, onChange, placeholder = 'Seçiniz', className = '' }) {
  return (
    <select className={`${inputCls} ${className}`} value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">{placeholder}</option>
      {staff.map(s => (
        <option key={s.id} value={s.id}>{s.name}{s.role ? ` — ${s.role}` : s.is_admin ? ' — Yönetici' : ''}</option>
      ))}
    </select>
  );
}

export function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="text-center py-10 px-4">
      {Icon && <Icon className="w-10 h-10 mx-auto text-slate-300" />}
      <p className="mt-3 text-sm font-semibold text-slate-700">{title}</p>
      {text && <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Spinner() {
  return (
    <div className="flex justify-center py-12">
      <div className="w-8 h-8 border-[3px] border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
    </div>
  );
}

export function errMsg(err) {
  return err?.response?.data?.error || err?.message || 'Bir hata oluştu.';
}

// Basit bildirim (toast)
export function useToast() {
  const [toast, setToast] = React.useState(null);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), toast.type === 'error' ? 5000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);
  const node = toast ? (
    <div className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-xl shadow-lg text-sm font-medium max-w-[92vw] ${toast.type === 'error' ? 'bg-rose-600 text-white' : 'bg-slate-900 text-white'}`}>
      {toast.text}
    </div>
  ) : null;
  return [node, (text, type = 'ok') => setToast({ text, type })];
}

// Sunucunun UTC kaydettiği zamanı (CURRENT_TIMESTAMP) İstanbul saatiyle göster
export function fmtUtcTR(ts) {
  if (!ts) return '—';
  const d = new Date(`${ts.replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
