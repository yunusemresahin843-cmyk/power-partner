// Kartvizit sayfası — her müşteri klasöründeki index.html içinde KART nesnesini okur.
(function () {
  const K = window.KART || {};
  const I = {
    konum:'<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    whatsapp:'<path d="M3.5 20.5l1.3-4A8.5 8.5 0 1 1 8 19.6z"/><path d="M9 9.5c.3 2.2 2.3 4.3 4.6 4.8l1.2-1.2 1.7.8-.4 1.6c-3.6.4-7.5-3.4-7.1-7.1l1.6-.4.8 1.7z"/>',
    instagram:'<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".8" fill="currentColor"/>',
    web:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    telefon:'<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
    mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    menu:'<path d="M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z"/><path d="M8 9h8M8 13h8M8 17h5"/>',
    youtube:'<rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="M10 9l5 3-5 3z" fill="currentColor"/>',
    tiktok:'<path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 3c.5 3 2.5 4.5 5 4.5"/>',
    link:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'
  };
  // tür → [ikon, halka rengi, buton arka planı, gölge, ikon rengi, varsayılan alt yazı]
  const T = {
    konum:    ['konum','#ef4444','linear-gradient(135deg,#ef4444,#b91c1c)','#ef4444','#dc2626','Yol tarifi alın'],
    whatsapp: ['whatsapp','#22c55e','linear-gradient(135deg,#25d366,#128c4a)','#22c55e','#16a34a','Bize WhatsApp\'tan yazın'],
    instagram:['instagram','#e1306c','linear-gradient(120deg,#833ab4,#fd1d1d 55%,#fcb045)','#fd1d1d','#e1306c','Sosyal medyada keşfedin'],
    web:      ['web','#38bdf8','linear-gradient(135deg,#0ea5e9,#0284c7)','#0ea5e9','#f97316','Ürünlerimizi ve hizmetlerimizi keşfedin'],
    telefon:  ['telefon','#3b82f6','linear-gradient(135deg,#0b84c6,#075c93)','#0b84c6','#0b84c6','Hemen aramak için dokunun'],
    mail:     ['mail','#a78bfa','linear-gradient(135deg,#7c3aed,#5b21b6)','#7c3aed','#7c3aed','Bize e-posta gönderin'],
    menu:     ['menu','#ff7a2f','linear-gradient(135deg,#ff6a1a,#ff8c42)','#ff6a1a','#ff6a1a','Menüyü görüntüleyin'],
    youtube:  ['youtube','#ff0000','linear-gradient(135deg,#ff0000,#b80000)','#ff0000','#ff0000','Videolarımızı izleyin'],
    tiktok:   ['tiktok','#25f4ee','linear-gradient(135deg,#111,#2b2b2b)','#25f4ee','#111','TikTok\'ta takip edin'],
    link:     ['link','#94a3b8','linear-gradient(135deg,#334155,#1e293b)','#64748b','#334155','']
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const svg = k => `<svg viewBox="0 0 24 24">${I[k] || I.link}</svg>`;
  // Kısa yazımları tam linke çevir: tel → tel:, whatsapp numarası → wa.me, @kullanici → instagram
  const href = (type, url) => {
    url = String(url || '').trim();
    if (type === 'telefon' && !/^tel:/.test(url)) return 'tel:' + url.replace(/[^\d+]/g, '');
    if (type === 'whatsapp' && /^[\d\s+()-]+$/.test(url)) { let n = url.replace(/\D/g, ''); if (n.startsWith('0')) n = '90' + n.slice(1); return 'https://wa.me/' + n; }
    if (type === 'instagram' && url.startsWith('@')) return 'https://instagram.com/' + url.slice(1);
    if (type === 'mail' && !/^mailto:/.test(url)) return 'mailto:' + url;
    if (type === 'konum' && !/^https?:/.test(url)) return 'https://maps.google.com/?q=' + encodeURIComponent(url);
    if (!/^[a-z]+:/i.test(url)) return 'https://' + url;
    return url;
  };
  const ext = t => (t === 'telefon' || t === 'mail') ? '' : ' target="_blank" rel="noopener"';

  document.title = K.ad || 'Kartvizit';
  if (K.renk) document.documentElement.style.setProperty('--accent', K.renk);
  const cover = K.kapak ? `style="background-image:url('${esc(K.kapak)}')"` : '';
  const logo = K.logo ? `style="background-image:url('${esc(K.logo)}')"` : '';
  const initial = K.logo ? '' : esc((K.ad || '?').trim().charAt(0));

  const quick = (K.hizli || []).map(q => {
    const t = T[q.tur] || T.link;
    return `<a class="q" href="${esc(href(q.tur, q.url))}"${ext(q.tur)} style="--ring:${t[1]}"><span class="c">${svg(t[0])}</span>${esc(q.baslik)}</a>`;
  }).join('');

  const links = (K.butonlar || []).map(b => {
    const t = T[b.tur] || T.link;
    const sub = b.alt ?? t[5];
    return `<a class="btn" href="${esc(href(b.tur, b.url))}"${ext(b.tur)} style="--g:${t[2]};--sh:${t[3]};--ic:${t[4]}">
      <span class="i">${svg(t[0])}</span>
      <span class="t"><b>${esc(b.baslik)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>
      <svg class="a" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>`;
  }).join('');

  document.getElementById('app').innerHTML = `
    <div class="cover" ${cover}></div>
    <div class="logo" ${logo}>${initial}</div>
    <h1>${esc(K.ad)}</h1>
    ${K.etiket ? `<span class="tag">${esc(K.etiket)}</span>` : ''}
    ${quick ? `<nav class="quick">${quick}</nav>` : ''}
    ${K.aciklama ? `<p class="about">${esc(K.aciklama)}</p>` : ''}
    ${links ? `<nav class="links">${links}</nav>` : ''}
    ${K.altbilgi ? `<p class="foot">${esc(K.altbilgi)}</p>` : ''}`;
})();
