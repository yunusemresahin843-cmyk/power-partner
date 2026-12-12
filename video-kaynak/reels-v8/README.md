# Liverpool Concert: haftalık program reels v8

Bu sürüm v7'nin revizesi (1080x1920, 46 sn, 30 fps). İçerik, tasarım ve geçişler aynı kaldı; yalnızca iki şey değişti:

1. **Arka plandaki dans videosu daha hızlı ve tempolu.**
   - Görüntüler 2 kat hızlı oynuyor (v7'de normal hızdaydı).
   - Arka plan her 2–3 saniyede bir yeni kesitle değişiyor.
   - Bulanıklık azaltıldı, dans edenler daha net görünüyor.
   - Ara geçişlerdeki tam ekran mekân görüntüleri de 2 kat hızlı.
   - Polaroitlerdeki videolar 1.5 kat hızlı.
2. **Yazılar daha yavaş, okumak için daha uzun süre ekranda.**
   - Yazıların giriş animasyonları %25 daha yavaş.
   - Kartlar ve ara yazılar daha uzun kalıyor (tablo aşağıda).

| Bölüm | v7 | v8 |
|---|---|---|
| Açılış (3D tabela + Haftalık Program) | 3.0 sn | 4.2 sn |
| Ara yazılar (Neler var?, 1+1, Emir Luca, Kutsal, Öğrenci Gecesi, Seni bekliyoruz) | 0.8–1.5 sn | 1.6–2.0 sn |
| Çarşamba kartı | 4.2 sn | 5.6 sn |
| Cuma kartı | 4.8 sn | 5.6 sn |
| Cumartesi kartı | 4.6 sn | 6.3 sn |
| Pazar kartı | 4.2 sn | 6.0 sn |
| Kapanış (haftalık program listesi) | 7.0 sn | 8.7 sn |

## Müzik ve vuruşlar

- Kullanıcının kendi kurgusundaki şarkı (~151 BPM) kullanıldı.
- Bölüm geçişleri, ara yazılardaki kesmeler ve arka planın kesitleri şarkının vuruşlarına denk geliyor.
- Şarkının sert girişi (4.2. saniye) ilk ara geçişle aynı anda geliyor.
- Sesli versiyonda şarkı videonun uzunluğuna göre uzatıldı:
  - 16.8. saniyede 8 ölçülük bölüm, aynı vuruşta tekrar ediliyor.
  - Son 2.6 saniyede ses yavaşça kısılıyor.
- Sessiz versiyona aynı şarkı videonun en başından (0. sn) eklenirse geçişler yine vuruşlara oturur.

## Dosyalar

- `index.html`: v7 sayfasından `mkpage.py` ile üretildi. Zamanlamayı `v8tl.js`'den okur; render için `video-kaynak/render.js` kullanılır.
- `beat.py`: şarkının temposunu ve vuruş fazını bulur.
- `timeline.py`: bölüm uzunluklarını, ara kesmeleri ve arka plan kesitlerini vuruşlara göre hesaplayıp `v8tl.js`'i yazar.
- `extract.py`: mekân videolarından arka plan kesitlerini, ara geçiş çekimlerini ve polaroit kliplerini çıkarır.
- `loopfind.py`, `audio.py`: şarkının tekrar noktasını bulur ve uzatılmış ses dosyasını üretir.

Sahne ekranında başka bir sanatçının adı görünen kesitler kullanılmadı.
