// Kasiyer ekranı: giriş, karekod okutma, onay.
'use strict';
const $ = (s) => document.querySelector(s), app = $('#app');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const saat = (ms) => new Date(ms).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const NEDEN = { yok: 'Böyle bir kod yok', baska: 'Bu kod başka işletmeye ait', suresi: 'Bu kodun süresi dolmuş' };
let akis = null, mesgul = false;
let son = null; // bağlantı koparsa ekranda kalacak son bilgi

async function api(yol, body) {
  let r, j;
  try { r = await fetch('/kasa/api/' + yol, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); j = await r.json(); }
  catch { throw new Error('Bağlantı yok. Onay görmeden ikram vermeyin'); }
  if (!r.ok) throw Object.assign(new Error(j.hata || 'Bir sorun çıktı'), { kod: r.status });
  return j;
}
function kamerayiKapat() { akis?.getTracks().forEach((t) => t.stop()); akis = null; }

function giris(m = '') {
  kamerayiKapat(); $('#tag').hidden = true;
  app.innerHTML = '<form class="form"><h2>Kasa girişi</h2><label for="u">Kullanıcı adı</label><input id="u" autocomplete="username" autocapitalize="none" autocorrect="off" required><label for="p">Şifre</label><input id="p" type="password" autocomplete="current-password" required><button>Giriş yap</button><p class="msg" id="m" role="alert"></p></form>';
  $('#m').textContent = m;
  $('form').onsubmit = async (e) => { e.preventDefault(); const b = $('form button'); b.disabled = true; try { ana(await api('giris', { kullanici: $('#u').value, sifre: $('#p').value })); } catch (x) { b.disabled = false; $('#m').textContent = x.message; } };
}
function ana(d, ust = '') {
  son = d; kamerayiKapat(); $('#tag').hidden = !d.deneme;
  app.innerHTML = `<div class="top"><h2>${esc(d.ad)}</h2><button class="alt" id="cik">Çıkış</button></div>${ust}
   <div id="cam"><button id="ac" style="width:100%;min-height:72px;font-size:22px">${ust ? 'Yeni karekod okut' : 'Karekod okut'}</button></div>
   <form class="ask"><input id="kod" aria-label="İkram kodu" maxlength="12" autocomplete="off" autocapitalize="characters" placeholder="ya da kodu yaz"><button class="alt">Onayla</button></form><p class="msg" id="m" role="alert"></p>
   <div class="nums"><div><b>${d.bugun}</b>bugün gelen</div><div><b>${d.hafta}</b>bu hafta gelen</div></div>
   ${d.son.length ? `<h3>Son onaylananlar</h3><ul class="list">${d.son.map((x) => `<li><span>${esc(x.ad)}<br><small>${x.kod.slice(0, 4)} ${x.kod.slice(4)}</small></span><span>${saat(x.zaman)}</span></li>`).join('')}</ul>` : ''}`;
  $('#cik').onclick = async () => { try { await api('cikis', {}); giris(); } catch (x) { $('#m').textContent = x.message; } };
  $('.ask').onsubmit = (e) => { e.preventDefault(); if ($('#kod').value.trim()) onay($('#kod').value); };
  $('#ac').onclick = kamera; scrollTo(0, 0);
}
async function onay(kod) {
  if (mesgul) return; mesgul = true;
  try {
    const { sonuc: s, durum } = await api('onay', { kod });
    ana(durum, s.gecerli ? `<div class="verdict yes" role="alert"><h2>Geçerli</h2><p>${esc(s.ad)}</p></div>` : `<div class="verdict no" role="alert"><h2>Geçersiz</h2><p>${s.neden === 'kullanildi' ? `Bu kod ${saat(s.zaman)} tarihinde kullanılmış` : NEDEN[s.neden]}</p></div>`);
    navigator.vibrate?.(s.gecerli ? 120 : [80, 60, 80]);
  } catch (x) { kamerayiKapat(); if (x.kod === 401) giris('Oturumun kapandı, tekrar giriş yap'); else { ana(await api('durum').catch(() => son), ''); $('#m').textContent = x.message; } }
  finally { mesgul = false; }
}
async function kamera() {
  const m = $('#m'); m.textContent = '';
  let s;
  try { s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); }
  catch { m.textContent = 'Kamera açılamadı. İzin ver ya da kodu elle yaz'; return; }
  const kutu = $('#cam'); if (!kutu) { s.getTracks().forEach((t) => t.stop()); return; }
  kamerayiKapat(); akis = s;
  kutu.innerHTML = '<video playsinline muted></video><button class="alt" id="kapat" style="width:100%">Kamerayı kapat</button>';
  $('#kapat').onclick = () => ana(son);
  const v = $('video'), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
  v.srcObject = s; await v.play().catch(() => {});
  const bak = () => {
    if (akis !== s) return;
    if (v.videoWidth) {
      const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight)); c.width = v.videoWidth * k; c.height = v.videoHeight * k; x.drawImage(v, 0, 0, c.width, c.height);
      const q = jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' });
      if (q && /^[A-Z0-9]{8}$/.test(q.data)) { onay(q.data); return; }
      if (q) m.textContent = 'Bu, uygulamamızın karekodu değil';
    }
    setTimeout(bak, 150);
  };
  bak();
}
api('durum').then((d) => ana(d), (e) => giris(e.kod === 401 ? '' : e.message));
