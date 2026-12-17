# Liverpool Concert: haftalık program reels (profesyonel kurgu)

Müşterinin "yapay zekâ ile yapılmış gibi duruyor" eleştirisi üzerine sıfırdan yeniden tasarlanan versiyon: 1080x1920, 30 fps, 30 sn.

## Önceki versiyondan farkı

- **Sahte duran öğeler kaldırıldı.** Altın gradyanlı yazılar, çizim şişeler, polaroitler, bilet, mühür, parıltı efektleri, cam kartlar ve ikonlar yok.
- **Logo gerçek logo.** Mekânın ampullü "Liverpool Concert" tabelası, ajans görselindeki logodan birebir ölçülerek vektör olarak yeniden çizildi:
  - 58 ampul, köşe yarıçapı ve yazı açısı aynı.
  - Ampuller gerçek akkor lamba gibi ısınarak yanıyor, sönerken yavaşça kararıyor.
- **Tipografi tek bir sistem:**
  - Başlıklar: Archivo, dar ve kalın.
  - Etiketler: Inter Tight, geniş harf aralıklı.
  - Vurgular: kırmızı kutular, ajansın referans videosundaki gibi.
  - Başlık satırları sütun genişliğine oturtuldu, Türkçe harfler (İ, Ş, Ğ, Ö, Ç) doğru.
- **Yazı hareketleri After Effects tarzında:**
  - Maske içinden kayarak giriş, yön bulanıklığı (motion blur), kademeli satırlar.
  - Bekleme sırasında hafif kayma, hızlı ve bulanık çıkış.
- **Görüntüler sadece mekânın kendi videoları:**
  - Sinematik renk: mavi ve turkuaz ışıklar marka kırmızısına çevrildi, ten renkleri korundu, siyahlar derin.
  - Işık taşması (bloom/halation), film greni, vinyet ve hafif lens renk kayması.
- **Kurgu müziğin üzerine kuruldu (151 BPM):**
  - Her kesme bir vuruşa, her bölüm geçişi bir ölçü başına denk geliyor.
  - Basın sustuğu vuruşlarda ağır çekim, ardından hız rampasıyla kırmızı kutu "çarpıyor".
  - Şarkının ikinci bölüm girişinde (Kutsal Cumartesi) yakınlaştırma darbesi, flaş ve kamera sarsıntısı var.

## Akış

| Zaman | Bölüm | İçerik |
|---|---|---|
| 0.0–3.2 sn | Açılış | Karanlık mekânda tabelanın ampulleri üç devrede yanıyor, yazı titreyerek açılıyor, "HAFTALIK PROGRAM". Sonda 8'lik vuruşlarla flaşlı kesmeler. |
| 3.2–4.8 sn | Düşüş | Logo kameraya doğru uçuyor; "BU HAFTA" ve "NELER VAR?" vuruşla geliyor. |
| 4.8–9.5 sn | Çarşamba | 1+1 HER ŞEYDE, ŞİŞELER DAHİL |
| 9.5–14.3 sn | Cuma | EMİR LUCA, SAHNE ALIYOR |
| 14.3–19.0 sn | Cumartesi | Müzikteki arada ağır çekim ve boğuk ses; ikinci bölüm girişinde KUTSAL CUMARTESİ, EĞLENCE DİBİNE KADAR |
| 19.0–23.8 sn | Pazar | ÖĞRENCİ GECESİ, GİRİŞLER ÜCRETSİZ |
| 23.8–30.2 sn | Kapanış | Logo büyüyerek üste geçiyor, 7 günlük program tablosu kademeli açılıyor, son vuruşta ampuller parlıyor, yankıyla bitiş. |

Pazartesi, Salı ve Perşembe tabloda KAPALI olarak yer alıyor.

## Ses

- Müşterinin şarkısı videonun vuruş ızgarasına hizalı.
- Ses, kesmelerin kare sınırına düşmesini dengelemek için 20 ms geride.
- Son vuruşta müzik kesiliyor ve vuruş uzun bir yankıyla sönüyor.
- Ölçülü ses efektleri:
  - Tabela yanarken röle tıkları.
  - Düşüşe doğru yükselen ses (riser) ve derin vuruş.
  - Dikey geçişlerde rüzgâr sesi.
  - Kırmızı kutularda hafif vuruş.
  - Cumartesi arasında müziğe alçak geçiren filtre.
- Sessiz versiyona müzik eklenecekse şarkı 1.01. saniyesinden başlatılmalı. Video 0. saniyesi şarkının 3. vuruşuna denk geliyor.

## Dosyalar

- `web/index.html`, `web/logo.js`: yazı ve logo katmanı. Sayfa `render(t)` ile her kareyi çiziyor ve şeffaf PNG olarak işleniyor (`tools/ralpha.js`).
- `comp/edl.py`: kurgu listesi. Her çekimin kaynağı, giriş noktası, hız eğrisi, rengi, odak bulanıklığı, yakınlaştırması, flaş ve sarsıntısı vuruş cinsinden tanımlı.
- `comp/extract.py`: çekimleri kaynak videolardan gerçek zaman damgalarıyla çıkarır.
- `comp/remap.py`: hız rampalarında kaynak zamanı hesaplar.
- `comp/fx.py`: renk (`grade_house2`, `grade_red`), bloom, gren, vinyet, renk kayması.
- `comp/comp.py`: birleştirici. Görüntü, lens bulanıklığı, kamera hareketi, geçişler, yazı katmanı ve son işlemleri yapar.
- `comp/audio.py`: müzik hizalama, filtre, yankı kuyruğu ve ses efektleri.

Yazı tipleri fontsource paketlerinden geliyor: `@fontsource-variable/archivo`, `@fontsource-variable/inter-tight` ve `@fontsource/merienda`. Sayfa bunları `../../fonts/node_modules/` altında arar.

Sahne ekranında başka bir sanatçının adı görünen kesitler ve telefon arayüzü görünen kesitler kullanılmadı.
