import React, { useEffect, useState } from 'react';
import { Settings, KeyRound, MapPinned, Save, CheckCircle2 } from 'lucide-react';
import { getSearchSettings, saveSearchSettings, testSearchKey } from '../api';
import { Field, inputCls, btnPrimary, errMsg, Spinner, useToast } from './shared';

// Yönetici: arama ekranı ayarları (şehir, ilçeler, Google Maps anahtarı)
export default function SettingsView() {
  const [s, setS] = useState(null);
  const [city, setCity] = useState('');
  const [districts, setDistricts] = useState('');
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [test, setTest] = useState(null);
  const [toastNode, notify] = useToast();

  const load = () => getSearchSettings().then(r => { setS(r); setCity(r.city); setDistricts(r.districts.join('\n')); }).catch(err => notify(errMsg(err), 'error'));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setSaving(true);
    try {
      const payload = { city, districts: districts.split(/\n|,/).map(d => d.trim()).filter(Boolean) };
      if (key.trim()) payload.google_api_key = key.trim();
      notify((await saveSearchSettings(payload)).message);
      setKey('');
      load();
    } catch (err) {
      notify(errMsg(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const removeKey = async () => {
    if (!window.confirm('Panelde kayıtlı Google anahtarı silinsin mi? Arama ekranında tarama kapanır.')) return;
    try {
      await saveSearchSettings({ google_api_key: '' });
      notify('Anahtar silindi.');
      load();
    } catch (err) {
      notify(errMsg(err), 'error');
    }
  };

  if (!s) return <Spinner />;

  return (
    <div className="space-y-4 max-w-2xl">
      {toastNode}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
        <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2"><Settings className="w-5 h-5 text-indigo-600" />Ayarlar</h2>
        <p className="text-xs text-slate-500 mt-0.5">Pazarlamanın arama ekranında kullanılan bölge ve Google Maps bağlantısı.</p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><MapPinned className="w-4 h-4 text-emerald-600" />Bölge</h3>
        <Field label="Şehir"><input className={inputCls} value={city} onChange={(e) => setCity(e.target.value)} /></Field>
        <Field label="İlçeler" hint="Her satıra bir ilçe. Arama ekranındaki ilçe listesi bu sırayla gösterilir.">
          <textarea rows={8} className={inputCls} value={districts} onChange={(e) => setDistricts(e.target.value)} />
        </Field>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><KeyRound className="w-4 h-4 text-amber-600" />Google Maps (Places API) anahtarı</h3>
        {s.hasKey ? (
          <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />Anahtar kayıtlı ({s.keyHint}){s.keySource === 'env' ? ' — Render ortam değişkeninden (GOOGLE_MAPS_API_KEY) okunuyor.' : ' — panelde kayıtlı.'}
          </p>
        ) : (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">Anahtar yok. Otel satış panelinde kullandığınız Google anahtarını buraya yapıştırabilirsiniz; Google Cloud'da "Places API (New)" açık olmalı.</p>
        )}
        {s.keySource !== 'env' && (
          <Field label={s.hasKey ? 'Yeni anahtar (değiştirmek için)' : 'Anahtar'} hint="Kaydettikten sonra tekrar gösterilmez, yalnızca son 4 hanesi görünür.">
            <input className={inputCls} type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="AIza…" />
          </Field>
        )}
        {s.hasKey && (
          <div className="space-y-2">
            <button onClick={async () => { setTest({ loading: true }); try { setTest(await testSearchKey()); } catch (err) { setTest({ ok: false, message: errMsg(err) }); } }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-50">
              {test?.loading ? 'Deneniyor…' : 'Anahtarı test et'}
            </button>
            {test && !test.loading && (
              <div className={`text-xs rounded-xl px-3 py-2 border ${test.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>
                <p className="font-semibold">{test.message}</p>
                {test.activationUrl && <a href={test.activationUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center px-3 py-2 rounded-lg bg-rose-600 text-white font-bold">Google'da Places API (New)'u aç →</a>}
                {test.google && <p className="mt-1 opacity-70 break-words">Google'ın cevabı: {test.google}</p>}
              </div>
            )}
          </div>
        )}
        {s.keySource === 'panel' && <button onClick={removeKey} className="text-xs text-rose-600 font-semibold hover:underline">Kayıtlı anahtarı sil</button>}
      </div>

      <button className={btnPrimary} disabled={saving} onClick={save}><Save className="w-4 h-4" />{saving ? 'Kaydediliyor…' : 'Kaydet'}</button>
    </div>
  );
}
