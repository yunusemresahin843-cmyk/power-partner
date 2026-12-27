# Fosforlu Cevriye: 2027 Yılbaşı Gecesi afişi ve hareketli story

Teslim dosyaları repo kökündeki `fosforlu-cevriye-yilbasi/` klasöründe:

| Dosya | Boyut | Kullanım |
|---|---|---|
| `fc-yilbasi-story-afis.png` | 1080x1920 | Story: ana afiş |
| `fc-yilbasi-story-menu.png` | 1080x1920 | Story: menü ve fiyatlar |
| `fc-yilbasi-post-afis.png` | 1080x1350 | Gönderi (4:5): ana afiş |
| `fc-yilbasi-post-menu.png` | 1080x1350 | Gönderi (4:5): menü (kaydırmalı gönderinin 2. sayfası) |
| `fc-yilbasi-story-hareketli-sesli.mp4` | 1080x1920, 30 fps, 20 sn | Story videosu: afiş, ardından menü |
| `fc-yilbasi-story-hareketli-sessiz.mp4` | aynı | Instagram'dan müzik eklemek için |

## Bilgiler

Bütün bilgiler müşterinin taslak videosundan alındı, eklenen bilgi yok.

- AÇILIŞA ÖZEL · 2027 Yılbaşı Gecesi · 31 Aralık 2026. "Perşembe" eklendi, tarih kontrol edildi.
- Canlı müzik: Sıla, "şarkılarıyla yeni yıla birlikte giriyoruz".
- DJ performans: Furkan Can Kutlu, "80'lerden bugüne". Gönderilen logosu kullanıldı.
- Gece boyunca: Oryantal şov, perküsyon şov.
- Yılbaşı menüsü, kişi başı 4.500 / 5.000 / 5.500 ₺. Fiyatlar taslakta olduğu gibi etiketsiz.
- Yerli alkol: 2 kişiye 35'lik, 3 kişiye 50'lik, 4 kişiye 70'lik.
- Rezervasyon: 0 533 343 41 30 · 0 546 543 60 69. Rakamlar aynı, sadece gruplama değişti.
- Alt bilgi: LIVERPOOL MARİNA.

Taslaktaki giriş cümlesi afişe konmadı, gönderi açıklaması için:
"Liverpool eğlencesi Fosforlu Cevriye'nin ritmi ile birleşiyor, yeni yıl ile açılacak bu eğlence dolu geceye hepinizi bekliyoruz.."

## Tasarım

- **Sıla:**
  - Stüdyo fotoğrafı saç telleri korunarak dekupe edildi (GrabCut ve closed-form matting).
  - Sıcak tonlu siyah-beyaz renklendirme. Işık yüzde toplanıyor, alt kısım bilgi bloğu için kararıyor.
  - Kenarlara arka planın ışığı yansıtıldı (light wrap) ve ince bir kontur ışığı verildi.
- **2027:** marka sarısıyla dolu rakamlar, Sıla'nın başının arkasında.
- **Logo:** taslaktaki "Fosforlu Cevriye" logosu vektör olarak yeniden çizildi.
  - CEVRİYE harfleri dolgun, 197 ampul noktalı ve derinlikli.
  - "Fosforlu" el yazısı, kalp ritmi çizgisi ve "Bir başka meyhane.." yazısı yerinde.
- **Tipografi:**
  - Başlıklar ve menü kalemleri: Instrument Serif.
  - Etiketler, fiyatlar ve telefonlar: Archivo.
  - Türkçe harfler (İ, Ş, Ğ, Ç, Ü, Ö) doğru.
- **Yok:** sim, parıltı, altın gradyan, hazır ikon, perde, süs.
- **Son işlemler:** doğrusal ışıkta birleştirme, hafif bloom, vinyet, film greni.

## Hareketli story akışı

Müzik 132 BPM. Sessiz bir girişten sonra 6,25 sn'de drop geliyor.

| Zaman | Olay |
|---|---|
| 0,0–1,0 sn | 2027 floresan lamba gibi titreyerek yanıyor (ilk rakam müziğin ilk vuruşunda). Sıla önce siluet. |
| 1,0–2,3 sn | Sıla'nın ışığı açılıyor. Logo harf harf geliyor, kalp ritmi çiziliyor. |
| 2,1–6,1 sn | Başlık, tarih, sanatçılar, şovlar ve rezervasyon sırayla açılıyor. |
| 6,25 sn | Drop: 2027'nin ışığı parlıyor. |
| 6,1–9,6 sn | Afiş tam ekranda. Arka ışık vuruşlarla hafifçe nefes alıyor. |
| 9,6–10,1 sn | Yazılar çıkıyor. 10,05 sn'de (cümle başı) 2027 ve sahne ışığı sönüyor. |
| 10,0–13,8 sn | Logo yukarı kayıyor, menü satır satır açılıyor. |
| 13,8–20,0 sn | Menü tam ekranda (6 sn okuma süresi). |

## Ses

- Taslak videonun müziği kullanıldı (17 sn).
- 14,13 sn'de 8 vuruş geri atlanarak 20 sn'ye uzatıldı. Atlama noktası spektral benzerliğe göre seçildi, tık veya ani geçiş yok.
- Sonda 1,4 sn'de kısılarak bitiyor.
- Ses seviyesi −14 LUFS, tepe −1,4 dBTP.

## Dosyalar

- `web/poster.html`: statik afiş sayfası.
  - `#fmt=story-main|story-menu|post-main|post-menu&layer=back|front` ile katman katman şeffaf PNG verir (`tools/snapa.js`).
  - `#wop=0.01` ile menüye silik 2027 filigranı eklenebilir. Varsayılan kapalı, sıcak siyah üzerinde bulanık duruyor.
- `web/anim.html`: hareketli story. `render(t)` her kareyi çizer.
  - `setLayer('back'|'front')` ile 2027 katmanı ve ön yazılar ayrı işlenir (`tools/rlayers.js`).
- `web/cevriye.js`: CEVRİYE logo geometrisi.
  - `tools/cevriye.py` ile Fredoka (wght 700, wdth 105) harf çizgilerinden üretilir: şişirme, ampul yerleşimi, harf başına derinlik.
- `web/fck_*.png`: Furkan Can Kutlu logosu. `tools/fcklogo.py` ile gönderilen ekran görüntüsünden temizlenir.
- `tools/seg.py`, `tools/matte.py`: Sıla dekupajı. Çıktı `cut/sila_rgba16.png` (16 bit RGBA).
- `tools/comp_poster.py`: statik birleştirici. Dört formatın ayarları `cfg_all.json` içinde (`story_main`, `story_menu`, `post_main`, `post_menu`); her iş JSON olarak verilir.
- `src/`: gönderilen Sıla fotoğrafı ve DJ logosu ekran görüntüsü.
- `tools/comp_anim.py`: video birleştirici (`cfg_anim.json`). Drop vuruşu, vuruş nabzı ve ışıkların sönmesi burada.
- `tools/audio_ext.py`: müziği vuruşa hizalı atlamayla 20 sn'ye uzatır.

Komutlar bu klasörden çalıştırılır, ayar dosyalarındaki yollar bu klasöre göredir.

Yazı tipleri fontsource paketlerinden geliyor ve sayfalar bunları `../../fonts/node_modules/` altında arar:

- `@fontsource-variable/archivo`
- `@fontsource/instrument-serif`
- `@fontsource/kaushan-script`
- `@fontsource/montserrat`
- `@fontsource-variable/fredoka` (sadece logo geometrisi için)
