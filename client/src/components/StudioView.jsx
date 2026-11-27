import React, { useEffect, useMemo, useState } from 'react';
import {
  Clapperboard, CalendarDays, Film, Building2, Camera, RefreshCw, CheckCircle2, Send, Undo2, XCircle,
  Copy, AlertTriangle, Server, Plus, Play, Clock
} from 'lucide-react';
import {
  getStudioOverview, getStudioReels, updateStudioReel, getStudioCalendar, rebuildStudioSchedule,
  getStudioShoots, processStudioShoot, getStudioBusinesses, createStudioBusiness, updateStudioBusiness
} from '../api';

const STATUS = {
  hazir: { label: 'Onay bekliyor', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  onaylandi: { label: 'Onaylandı', cls: 'bg-blue-100 text-blue-800 border-blue-200' },
  paylasildi: { label: 'Paylaşıldı', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  revize: { label: 'Revizede', cls: 'bg-purple-100 text-purple-800 border-purple-200' },
  reddedildi: { label: 'Reddedildi', cls: 'bg-slate-100 text-slate-500 border-slate-200' },
};

const TYPES = {
  komik: 'Komik', hikaye: 'Hikaye', urun: 'Ürün', usta_sozu: 'Usta sözü', kamera_arkasi: 'Kamera arkası',
  musteri: 'Müşteri', atmosfer: 'Atmosfer',
};

const SHOOT_STATUS = {
  yeni: 'Yeni', sirada: 'Sırada', isleniyor: 'İşleniyor', planlandi: 'Planlandı', hazir: 'Videolar hazır', hata: 'Hata',
};

const fmtDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtDur = (s) => (s ? `${Math.round(s)} sn` : '');

function StatusBadge({ status }) {
  const s = STATUS[status] || { label: status, cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  return <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${s.cls}`}>{s.label}</span>;
}

function workerState(hb) {
  if (!hb) return { ok: false, text: 'Render makinesi hiç bağlanmadı' };
  try {
    const { at, host } = JSON.parse(hb);
    const mins = Math.round((Date.now() - new Date(at).getTime()) / 60000);
    return { ok: mins < 15, text: `${host || 'Render makinesi'} · ${mins < 1 ? 'şimdi' : `${mins} dk önce`}` };
  } catch {
    return { ok: false, text: 'Bilinmiyor' };
  }
}

// ---------------- Genel bakış ----------------
function Overview({ data, onOpenBusiness }) {
  if (!data) return null;
  if (!data.businesses.length) {
    return <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
      Henüz işletme yok. "İşletmeler" sekmesinden ekleyin ya da render makinesi Drive klasörlerini taradığında otomatik eklenir.
    </div>;
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {data.businesses.map(b => {
        const need = b.days_to_next_shoot ?? 7;
        const pct = Math.min(100, Math.round((b.stock_days / Math.max(need, 1)) * 100));
        const danger = b.stock_days === 0;
        const warn = !danger && b.stock_days < need;
        return (
          <button key={b.id} onClick={() => onOpenBusiness(b.id)}
            className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-blue-300 hover:shadow-sm transition-all">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-slate-900 truncate">{b.name}</div>
                <div className="text-[11px] text-slate-500">
                  Son çekim: {b.last_shoot_date ? fmtDay(b.last_shoot_date) : '—'}
                  {b.next_shoot_due && <> · Sonraki: {fmtDay(b.next_shoot_due)}</>}
                </div>
              </div>
              {b.pending_approval > 0 && (
                <span className="shrink-0 text-[10px] font-bold bg-amber-500 text-white rounded-full px-2 py-0.5">
                  {b.pending_approval} onay
                </span>
              )}
            </div>

            <div className="mt-3">
              <div className="flex justify-between text-[11px] font-semibold">
                <span className="text-slate-600">Video stoğu</span>
                <span className={danger ? 'text-rose-600' : warn ? 'text-amber-600' : 'text-emerald-600'}>
                  {b.stock_days} gün ({b.stock_count} video)
                </span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full mt-1 overflow-hidden">
                <div className={`h-full rounded-full ${danger ? 'bg-rose-500' : warn ? 'bg-amber-500' : 'bg-emerald-500'}`}
                  style={{ width: `${Math.max(pct, danger ? 0 : 4)}%` }} />
              </div>
            </div>

            <div className="mt-3 text-xs text-slate-700 flex items-center gap-1.5 min-w-0">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">Bugün: {b.today_post ? b.today_post.title : 'planlanmış paylaşım yok'}</span>
              {b.today_post && <StatusBadge status={b.today_post.status} />}
            </div>

            {b.warnings.length > 0 && (
              <div className="mt-2 space-y-1">
                {b.warnings.map(w => (
                  <div key={w} className="flex items-center gap-1.5 text-[11px] text-amber-700">
                    <AlertTriangle className="w-3 h-3 shrink-0" /> {w}
                  </div>
                ))}
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ---------------- Takvim ----------------
function CalendarGrid({ businesses, onOpenReel }) {
  const [cal, setCal] = useState(null);
  useEffect(() => { getStudioCalendar().then(setCal).catch(() => setCal({ data: [] })); }, []);
  const days = useMemo(() => {
    if (!cal) return [];
    const out = [];
    const d = new Date(`${cal.from}T12:00:00`);
    for (let i = 0; i < 14; i++) {
      const z = new Date(d.getTime() + i * 86400000);
      out.push(new Date(z.getTime() - z.getTimezoneOffset() * 60000).toISOString().slice(0, 10));
    }
    return out;
  }, [cal]);
  if (!cal) return <div className="text-sm text-slate-500">Yükleniyor…</div>;
  const byKey = {};
  for (const r of cal.data) (byKey[`${r.business_id}|${r.scheduled_date}`] ||= []).push(r);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
      <table className="text-xs min-w-[900px] w-full">
        <thead>
          <tr className="bg-slate-50">
            <th className="text-left p-2 sticky left-0 bg-slate-50 w-32">İşletme</th>
            {days.map(d => <th key={d} className="p-2 font-semibold text-slate-600 whitespace-nowrap">{fmtDay(d)}</th>)}
          </tr>
        </thead>
        <tbody>
          {businesses.map(b => (
            <tr key={b.id} className="border-t border-slate-100">
              <td className="p-2 font-semibold text-slate-800 sticky left-0 bg-white">{b.name}</td>
              {days.map(d => {
                const items = byKey[`${b.id}|${d}`] || [];
                return (
                  <td key={d} className={`p-1 align-top ${items.length ? '' : 'bg-rose-50/40'}`}>
                    {items.map(r => (
                      <button key={r.id} onClick={() => onOpenReel(r.id)} title={r.title}
                        className={`block w-full text-left rounded border px-1.5 py-1 mb-1 leading-tight ${(STATUS[r.status] || {}).cls}`}>
                        <span className="line-clamp-2">{r.title}</span>
                      </button>
                    ))}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="p-2 text-[11px] text-slate-500">Pembe hücreler: o gün paylaşılacak video yok.</div>
    </div>
  );
}

// ---------------- Video kartı ----------------
function ReelCard({ reel, onChanged, focus }) {
  const [note, setNote] = useState('');
  const [showRevise, setShowRevise] = useState(false);
  const [busy, setBusy] = useState(false);
  const caption = [reel.post_caption, reel.hashtags].filter(Boolean).join('\n\n');

  const act = async (data) => {
    setBusy(true);
    try { await updateStudioReel(reel.id, data); onChanged(); } finally { setBusy(false); }
  };

  return (
    <div className={`bg-white border rounded-xl p-3 flex gap-3 ${focus ? 'border-blue-400 ring-2 ring-blue-100' : 'border-slate-200'}`}>
      <div className="w-28 sm:w-36 shrink-0">
        {reel.video_url && reel.video_url.includes('drive.google.com') ? (
          <iframe src={reel.video_url} title={reel.title} allow="autoplay" loading="lazy"
            className="w-full aspect-[9/16] rounded-lg bg-slate-900 border-0" />
        ) : reel.video_url ? (
          <video src={reel.video_url} poster={reel.thumb_url || undefined} controls preload="none"
            className="w-full aspect-[9/16] rounded-lg bg-slate-900 object-cover" />
        ) : (
          <div className="w-full aspect-[9/16] rounded-lg bg-slate-100 flex items-center justify-center text-slate-400">
            <Play className="w-6 h-6" />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1 flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status={reel.status} />
          {reel.content_type && <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{TYPES[reel.content_type] || reel.content_type}</span>}
          <span className="text-[10px] text-slate-500">{reel.business_name} · çekim {reel.shoot_date ? fmtDay(reel.shoot_date) : '—'} · {fmtDur(reel.duration)}</span>
        </div>
        <div className="font-bold text-slate-900 text-sm">{reel.title}</div>
        {reel.hook_text && <div className="text-[11px] text-slate-500">Kanca: {reel.hook_text}</div>}
        <div className="text-xs text-slate-700">
          Paylaşım günü: <b>{reel.scheduled_date ? fmtDay(reel.scheduled_date) : 'atanmadı'}</b>
        </div>
        {caption && (
          <div className="relative bg-slate-50 border border-slate-100 rounded-lg p-2 text-[11px] text-slate-700 whitespace-pre-line">
            {caption}
            <button onClick={() => navigator.clipboard?.writeText(caption)} title="Açıklamayı kopyala"
              className="absolute top-1 right-1 p-1 rounded hover:bg-white text-slate-500"><Copy className="w-3.5 h-3.5" /></button>
          </div>
        )}
        {reel.revision_note && <div className="text-[11px] text-purple-700">Revize notu: {reel.revision_note}</div>}

        <div className="flex flex-wrap gap-1.5 mt-auto pt-1">
          {reel.status === 'hazir' && (
            <button disabled={busy} onClick={() => act({ status: 'onaylandi' })}
              className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-blue-600 text-white disabled:opacity-50">
              <CheckCircle2 className="w-3.5 h-3.5" /> Onayla
            </button>
          )}
          {['hazir', 'onaylandi'].includes(reel.status) && (
            <button disabled={busy} onClick={() => act({ status: 'paylasildi' })}
              className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white disabled:opacity-50">
              <Send className="w-3.5 h-3.5" /> Paylaşıldı
            </button>
          )}
          {['hazir', 'onaylandi'].includes(reel.status) && (
            <button disabled={busy} onClick={() => setShowRevise(v => !v)}
              className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700">
              <Undo2 className="w-3.5 h-3.5" /> Revize iste
            </button>
          )}
          {reel.status !== 'reddedildi' && reel.status !== 'paylasildi' && (
            <button disabled={busy} onClick={() => act({ status: 'reddedildi' })}
              className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-500">
              <XCircle className="w-3.5 h-3.5" /> Kullanma
            </button>
          )}
        </div>
        {showRevise && (
          <div className="flex gap-1.5">
            <input value={note} onChange={e => setNote(e.target.value)} placeholder="Ne değişsin? (ör. kanca daha kısa olsun)"
              className="flex-1 text-xs border border-slate-200 rounded-lg px-2 py-1.5" />
            <button disabled={!note || busy} onClick={() => act({ status: 'revize', revision_note: note })}
              className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-purple-600 text-white disabled:opacity-50">Gönder</button>
          </div>
        )}
      </div>
    </div>
  );
}

function ReelList({ businesses, initialBusiness, focusReel, onChanged }) {
  const [biz, setBiz] = useState(initialBusiness || '');
  const [status, setStatus] = useState('hazir,onaylandi,revize');
  const [rows, setRows] = useState(null);
  const load = () => getStudioReels({ business_id: biz || undefined, status: status || undefined })
    .then(r => setRows(r.data)).catch(() => setRows([]));
  useEffect(() => { load(); }, [biz, status]);
  useEffect(() => { if (initialBusiness) setBiz(initialBusiness); }, [initialBusiness]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <select value={biz} onChange={e => setBiz(e.target.value)} className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white">
          <option value="">Tüm işletmeler</option>
          {businesses.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select value={status} onChange={e => setStatus(e.target.value)} className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white">
          <option value="hazir,onaylandi,revize">Paylaşılmayı bekleyenler</option>
          <option value="hazir">Onay bekleyenler</option>
          <option value="paylasildi">Paylaşılanlar</option>
          <option value="reddedildi">Kullanılmayanlar</option>
          <option value="">Hepsi</option>
        </select>
      </div>
      {!rows ? <div className="text-sm text-slate-500">Yükleniyor…</div> :
        rows.length === 0 ? <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-500">Bu filtrede video yok.</div> :
          <div className="grid gap-3 lg:grid-cols-2">
            {rows.map(r => <ReelCard key={r.id} reel={r} focus={String(r.id) === String(focusReel)}
              onChanged={() => { load(); onChanged(); }} />)}
          </div>}
    </div>
  );
}

// ---------------- Çekimler ----------------
function Shoots() {
  const [rows, setRows] = useState(null);
  const load = () => getStudioShoots().then(r => setRows(r.data)).catch(() => setRows([]));
  useEffect(() => { load(); }, []);
  if (!rows) return <div className="text-sm text-slate-500">Yükleniyor…</div>;
  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
      <table className="w-full text-xs min-w-[640px]">
        <thead className="bg-slate-50 text-slate-600">
          <tr><th className="text-left p-2">Çekim günü</th><th className="text-left p-2">İşletme</th><th className="p-2">Klip</th>
            <th className="p-2">Ham süre</th><th className="p-2">Video</th><th className="p-2">Durum</th><th className="p-2" /></tr>
        </thead>
        <tbody>
          {rows.map(s => (
            <tr key={s.id} className="border-t border-slate-100">
              <td className="p-2 font-semibold">{fmtDay(s.shoot_date)}</td>
              <td className="p-2">{s.business_name}</td>
              <td className="p-2 text-center">{s.clip_count}</td>
              <td className="p-2 text-center">{Math.round((s.total_seconds || 0) / 60)} dk</td>
              <td className="p-2 text-center">{s.reel_count} <span className="text-slate-400">({s.posted_count} paylaşıldı)</span></td>
              <td className="p-2 text-center" title={s.status_note || ''}>{SHOOT_STATUS[s.status] || s.status}</td>
              <td className="p-2 text-right">
                <button onClick={() => processStudioShoot(s.id, { extra: 3 }).then(load)}
                  className="text-[11px] font-semibold px-2 py-1 rounded-lg border border-slate-200 hover:bg-slate-50">
                  +3 video üret
                </button>
              </td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={7} className="p-4 text-slate-500">Henüz çekim yok. Drive'a yükleme yapılınca otomatik görünür.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// ---------------- İşletmeler ----------------
function Businesses({ onChanged }) {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({ name: '', drive_folder_id: '', instagram: '' });
  const load = () => getStudioBusinesses().then(r => setRows(r.data));
  useEffect(() => { load(); }, []);
  const save = async (id, patch) => { await updateStudioBusiness(id, patch); load(); onChanged(); };

  return (
    <div className="space-y-3">
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap gap-2 items-end">
        <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="İşletme adı"
          className="text-xs border border-slate-200 rounded-lg px-2 py-1.5" />
        <input value={form.drive_folder_id} onChange={e => setForm({ ...form, drive_folder_id: e.target.value })} placeholder="Drive klasör ID (isteğe bağlı)"
          className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 w-56" />
        <input value={form.instagram} onChange={e => setForm({ ...form, instagram: e.target.value })} placeholder="@instagram"
          className="text-xs border border-slate-200 rounded-lg px-2 py-1.5" />
        <button disabled={!form.name} onClick={async () => { await createStudioBusiness(form); setForm({ name: '', drive_folder_id: '', instagram: '' }); load(); onChanged(); }}
          className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-blue-600 text-white disabled:opacity-50">
          <Plus className="w-3.5 h-3.5" /> Ekle
        </button>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs min-w-[640px]">
          <thead className="bg-slate-50 text-slate-600">
            <tr><th className="text-left p-2">İşletme</th><th className="p-2">Günlük video</th><th className="p-2">Paylaşım saati</th>
              <th className="p-2">Çekim aralığı (gün)</th><th className="p-2">Çekim başına video</th><th className="p-2">Aktif</th></tr>
          </thead>
          <tbody>
            {rows.map(b => (
              <tr key={b.id} className="border-t border-slate-100">
                <td className="p-2"><div className="font-semibold">{b.name}</div>
                  <div className="text-[10px] text-slate-400">{b.drive_folder_id ? 'Drive bağlı' : 'Drive klasörü yok'} {b.instagram || ''}</div></td>
                {['daily_target', 'posting_time', 'shoot_interval_days', 'reels_per_shoot'].map(k => (
                  <td key={k} className="p-2 text-center">
                    <input defaultValue={b[k]} onBlur={e => String(e.target.value) !== String(b[k]) && save(b.id, { [k]: k === 'posting_time' ? e.target.value : Number(e.target.value) })}
                      className="w-16 text-center border border-slate-200 rounded px-1 py-1" />
                  </td>
                ))}
                <td className="p-2 text-center">
                  <input type="checkbox" checked={!!b.active} onChange={e => save(b.id, { active: e.target.checked ? 1 : 0 })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------- Ana ekran ----------------
export default function StudioView({ isAdmin }) {
  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState(null);
  const [bizFilter, setBizFilter] = useState('');
  const [focusReel, setFocusReel] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => getStudioOverview().then(d => { setOverview(d); setError(null); })
    .catch(e => setError(e.response?.data?.error || e.message));
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, []);

  const worker = workerState(overview?.worker_heartbeat);
  const businesses = overview?.businesses || [];
  const tabs = [
    ['overview', 'Genel Bakış', Clapperboard],
    ['calendar', 'Paylaşım Takvimi', CalendarDays],
    ['reels', 'Videolar', Film],
    ['shoots', 'Çekimler', Camera],
    ...(isAdmin ? [['businesses', 'İşletmeler', Building2]] : []),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-black text-slate-900 flex items-center gap-2"><Clapperboard className="w-5 h-5 text-rose-600" /> Video Stüdyosu</h1>
          <p className="text-xs text-slate-500">Drive'daki çekimlerden otomatik Reels üretimi, onay ve günlük paylaşım takvimi</p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-lg border ${worker.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-slate-50 border-slate-200 text-slate-500'}`}>
            <Server className="w-3.5 h-3.5" /> {worker.text}{overview?.queue ? ` · ${overview.queue} iş sırada` : ''}
          </span>
          <button disabled={busy} onClick={async () => { setBusy(true); try { await rebuildStudioSchedule(); await load(); } finally { setBusy(false); } }}
            className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50">
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} /> Takvimi yeniden dağıt
          </button>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto">
        {tabs.map(([id, label, Icon]) => (
          <button key={id} onClick={() => setTab(id)}
            className={`flex items-center gap-1.5 shrink-0 text-xs font-semibold px-3 py-2 rounded-lg ${tab === id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {error && <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-xl p-3">{error}</div>}

      {tab === 'overview' && <Overview data={overview} onOpenBusiness={id => { setBizFilter(String(id)); setTab('reels'); }} />}
      {tab === 'calendar' && <CalendarGrid businesses={businesses} onOpenReel={id => { setFocusReel(id); setBizFilter(''); setTab('reels'); }} />}
      {tab === 'reels' && <ReelList businesses={businesses} initialBusiness={bizFilter} focusReel={focusReel} onChanged={load} />}
      {tab === 'shoots' && <Shoots />}
      {tab === 'businesses' && isAdmin && <Businesses onChanged={load} />}
    </div>
  );
}
