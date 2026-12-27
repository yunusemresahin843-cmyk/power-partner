# Fosforlu Cevriye: DJ, Sıla ve 3D efekt videoları

Teslim dosyaları repo kökündeki `fosforlu-cevriye-videolar/` klasöründe. Story/reels için 1080x1920, gönderi (feed) için 1080x1350 (4:5). Hepsi 30 fps, H.264 + AAC.

| Dosya | Süre | İçerik |
|---|---|---|
| `1-dj-furkan-can-kutlu-sesli.mp4` | 15 sn | DJ afiş videosu, gecenin görüntüleri üzerinde |
| `2-sila-sesli.mp4` | 15 sn | Sıla afiş videosu, gecenin görüntüleri üzerinde |
| `3-efekt-video-sesli.mp4` | 24,6 sn | Mekânın içinde gezen kamera, sahneye oturan 3D yazılar, DJ ve Sıla |
| `*-4x5-sesli.mp4` | aynı | Aynı videoların 1080x1350 gönderi versiyonu |
| `*-sessiz.mp4` | aynı | Müziksiz kopya: Instagram'da müziği uygulamadan eklemek için |

## Bilgiler

Bütün bilgiler müşterinin taslağından alındı, eklenen bilgi yok:

- AÇILIŞA ÖZEL · 2027 Yılbaşı Gecesi · 31 Aralık 2026 Perşembe
- Canlı müzik · sahnede Sıla, "şarkılarıyla yeni yıla birlikte giriyoruz"
- DJ performans: Furkan Can Kutlu, "80'lerden bugüne" (gönderilen logosu kullanıldı)
- Ve gece boyunca: oryantal şov, perküsyon şov
- Kişi başı 4.500 / 5.000 / 5.500 ₺ (sadece 3. videoda)
- Rezervasyon 0 533 343 41 30 · 0 546 543 60 69
- LIVERPOOL MARİNA

Yerli alkol satırları videolara konmadı. Afiş setinin menü sayfasında duruyor.

## Görüntü seçimi

İki Drive klasöründeki 171 klibin hepsi tarandı: hareket miktarı, kalabalık, ışık ve kamera sarsıntısı ölçüldü, temas sayfalarıyla tek tek bakıldı.

- En kalabalık ve en hareketli gece 12 Aralık. Videolarda bu gecenin DJI görüntüleri var, bir planda 20 Aralık'taki doğum günü pastası.
- Ayıklananlar:
  - Başka sanatçıların öne çıktığı planlar (gitaristler).
  - Ekranında başka bir isim ya da marka görünen planlar.
  - Giriş fotoğrafındaki kişi.
- Ana planlar:
  - 0121: dev püsküllü avizenin altında ayakta alkışlayan kalabalık.
  - 0108: kalp balonlar, şömine ekranı.
  - 0109: Liverpool marina tabelasından salona yürüyüş.
  - 0100: büyük avizenin altından geçiş.
  - 0083 / 0086 / 0087 / 0089 / 0094: avizeler ve masalar.

## Video 1 ve 2: sanatçı afiş videoları

- Afiş setiyle aynı düzen:
  - En üstte logo.
  - Sanatçının arkasında sarı 2027.
  - Altta isim bloğu, tarih, rezervasyon, LIVERPOOL MARİNA.
- Arka planda gecenin gerçek görüntüleri:
  - Drop'a kadar (6,25 sn) tek plan, yarım hızda.
  - Drop'tan sonra her iki vuruşta bir kesme, kesmede hafif ışık patlaması ve itme.
- Yazılar 8,2 sn'de tamamlanıyor ve videonun sonuna kadar ekranda kalıyor. Okuma süresi 7 sn.
- Sanatçılar afiş setiyle aynı sıcak tonlu siyah-beyaz renklendirmede:
  - Kenarlarına sahnenin ışığı yansıtıldı (light wrap), ince bir kontur ışığı verildi.
  - DJ'de yaslandığı fotoğraf, 3. videoda yukarı baktığı fotoğraf kullanıldı.

## Video 3: kamera takipli efekt videosu

Yazılar ekrana yapıştırılmadı, gerçek mekânın içine yerleştirildi:

- Kameranın gerçek hareketi görüntüden çözüldü (COLMAP ile structure-from-motion):
  - 0109: 0–14 sn, 210/210 kare, ortalama hata 0,98 px.
  - 0109: 11–18,6 sn, 114/114 kare, ortalama hata 0,92 px.
  - 0100: 0–9,5 sn, 143/143 kare, ortalama hata 0,66 px.
- Yazılar bu kamerayla, ışın izleyen bir görüntüleyiciyle çizildi:
  - 3D düzlemler ve silindir halkalar, mip-map dokular.
  - Her nesneye ekrandaki hızına göre 180° obtüratör hareket bulanıklığı.
  - Sarı yazılara ışık yayma, bloom, film greni.

### Akış

Müzik 132 BPM, drop 6,25 sn'de.

| Zaman | Ne oluyor |
|---|---|
| 0,0–2,8 sn | Liverpool marina tabelası. "AÇILIŞA ÖZEL" soldan, "2027" sağdan dönerek gelip tabelanın üstünde havada sabitleniyor. Kamera ilerledikçe yerinde kalıyorlar. |
| 2,8–6,25 sn | Kamera hızlanarak girişe yürüyor. Fosforlu Cevriye logosu yolun üstünde asılı, kamera altından geçiyor. |
| 6,25 sn | Drop: kapıdan salona girilir girilmez iki yazı halkası kameranın etrafında yanıyor. |
| 6,25–10,05 sn | Halkalar ters yönlere dönüyor: "FOSFORLU CEVRİYE • BİR BAŞKA MEYHANE" ve "31 ARALIK 2026 • PERŞEMBE • YILBAŞI GECESİ". Sonra tavana yükselip kayboluyor. |
| 10,05–13,68 sn | Kalabalığın üstünde "VE GECE BOYUNCA", "ORYANTAL ŞOV" soldan, "PERKÜSYON ŞOV" sağdan. |
| 13,68–17,31 sn | Sıla. Arkasında dev "SILA", belinde dönen "CANLI MÜZİK • SAHNEDE SILA" halkası (arka yarısı onun arkasından geçiyor), altta "şarkılarıyla yeni yıla birlikte giriyoruz". |
| 17,31–20,94 sn | Furkan Can Kutlu yukarıdaki logosuna bakıyor. Dönen "DJ PERFORMANS • FURKAN CAN KUTLU" halkası, altta "80'lerden bugüne". |
| 20,94–24,6 sn | Büyük avizenin altında kapanış: logo, tarih, kişi başı fiyatlar, rezervasyon, LIVERPOOL MARİNA. Kamera yavaşlıyor, son 0,6 sn karartma. |

- Bölüm geçişleri müziğin 8 vuruşluk cümle başlarında, hızlı çevirme (whip) ile.
- Sanatçı bölümlerinde:
  - Kamera sanatçının etrafında hafif yay çiziyor, halka perspektifle dönüyor.
  - Arka plan alan derinliğiyle bulanık, gerçek görüntü akmaya devam ediyor.

## 4:5 gönderi versiyonları

Animasyon, zamanlama ve müzik 9:16 ile aynı. Kadraj 1350 piksel yüksekliğe göre yeniden kuruldu:

- **Video 1/2:**
  - Yazı düzeni yeni boyuta göre yeniden yerleştirildi (`pv.html?f=45`): logo, 2027, sanatçı, isim bloğu, tarih, rezervasyon. Yazılar 9:16'nın yaklaşık %85'i boyutunda.
  - Sanatçı 9:16'nın yaklaşık %83'ü ölçekte, 2027'nin önünde aynı yerde.
  - Arka plan 9:16 görüntünün dikey bir penceresi. Pencere her plan için ayrı seçildi, kalabalık daha çok görünsün diye çoğunlukla alt tarafa yakın.
- **Video 3:**
  - Aynı kamera çözümü kullanıldı. 4:5 kare, görüntünün dikey bir penceresi; kameranın optik merkezi de aynı miktarda kaydırıldı. Böylece 3D yazılar sahneye kilitli kalıyor.
  - Uçuş boyunca pencere içeriği takip ediyor: tabelada üstte, salonda halkalar ve kalabalık birlikte görünecek şekilde aşağıda. Geçişler yumuşak, hafif bir kamera eğilmesi gibi.
  - Sanatçı sahneleri biraz daha geniş bir sanal lensle çekildi. İsim, sanatçı, halka ve alt yazı kareye sığıyor.
  - Kapanış kartı dikeyde sıkıştırıldı. Logo büyük avizenin hemen altında, bilgiler altında, en altta kalabalık görünüyor.

## Müzik

- Müşterinin gönderdiği taslak parça kullanıldı (132 BPM).
- 24,6 sn için vuruşa oturan 8 vuruşluk döngülerle uzatıldı. Sonunda yumuşak çıkış var.
- Seviye -14 LUFS, tepe -1,2 dBFS.
- Parçanın lisansı belirsizse Instagram'da `-sessiz` kopyaları kullanıp müziği uygulamadan ekleyin.

## Yeniden üretme

Araçlar `tools/` klasöründe. Hepsi çalışma klasöründen (`v3/`) çalıştırılıyor. Klipler `full/` ve `lrf/` altına `dl.sh` ile indiriliyor.

Gerekenler:
- Python 3.13: numpy, scipy, opencv; kamera çözümü için pycolmap.
- Node 22 + Playwright Chromium.
- @fontsource: Archivo, Instrument Serif, Kaushan Script, Montserrat.
- ffmpeg.

1. **Analiz:**
   - `analyze.py` ile kliplerin hareket ve kalabalık ölçümü.
   - `sheets.py`, `rows.py`, `detail.py` ile temas sayfaları.
2. **Planlar:** `xshots.py edl/<x>.json frames`
   - Seçilen aralıklar tam çözünürlükte ve 59,94 fps'te kare kare çıkarılıyor.
   - Kare zamanları `times.json`'a yazılıyor.
3. **Video 1/2:**
   - `node rl.js <web/pv.html> k=dj|k=sila lay/<k> 30 0 450` yazı katmanlarını çiziyor.
   - `pvcomp.py edl/cfg_<k>.json <işçi> <işçi sayısı>` birleştiriyor.
   - 4:5: `rl.js` sorgusu `k=<k>&f=45`, ayar dosyası `edl/cfg_<k>45.json`. Hepsini `run45.sh` sırayla yapıyor.
4. **Video 3:**
   - `sfm.py <video> <t0> <t1> sfm/<ad>` kamerayı çözüyor, `sfm_times.py` kare zamanlarını tam karelere oturtuyor.
   - `v3scene.py` iki çözümü hizalıyor ve tabelanın yerini buluyor.
   - `node tex.js web/tex.html tex <adlar>` yazı dokularını üretiyor.
   - `v3comp.py <işçi> <işçi sayısı>` birleştiriyor.
   - 4:5: `V3FMT=45 v3comp.py ...` (ya da `run45v3.sh`). Pencere programı `v3comp.py` içinde `OYK`. `v3probe.py <t0> <t1>` her nesnenin 9:16 karedeki yerini yazdırıyor; pencere buna göre seçildi.
5. **Müzik:** `music.py <taslak.wav> aud/m246.wav 24.6`, ardından ffmpeg ile +3,5 dB ve limiter.
6. **Kodlama:** `enc.sh <kareler> <ses> <sesli.mp4> <sessiz.mp4>`

Sıla'nın dekupe fotoğrafı `video-kaynak/fosforlu-cevriye-yilbasi/cut/`, DJ'in iki fotoğrafı `cut/` altında.
