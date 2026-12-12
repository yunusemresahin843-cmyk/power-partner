# Liverpool Concert: eğlenceli fragman (hızlı kurgu)

Mekânın gerçek görüntüleriyle hazırlanmış, kısa ve enerjik Instagram reels videosu (1080x1920, 23 sn, 30 fps).

- `liverpool-fragman-eglenceli-sesli.mp4`: müzikli versiyon.
- `liverpool-fragman-eglenceli-sessiz.mp4`: müziği Instagram'da eklemek için sessiz versiyon.

## Akış (120 BPM, her vuruşta yeni kesit)

| Süre | Bölüm | Yazı |
|---|---|---|
| 0–3 sn | Açılış | BU HAFTA · Liverpool Concert · NELER VAR? |
| 3–7 sn | Çarşamba | ÇARŞAMBA · 1+1 HER ŞEYDE · ŞİŞELER DAHİL |
| 7–11 sn | Cuma | CUMA · EMİR LUCA · SAHNE ALIYOR |
| 11–15 sn | Cumartesi | CUMARTESİ · KUTSAL CUMARTESİ · EĞLENCE DİBİNE KADAR |
| 15–19 sn | Pazar | PAZAR · ÖĞRENCİ GECESİ · GİRİŞLER ÜCRETSİZ |
| 19–23 sn | Kapanış | SİZLERİ DE BEKLİYORUZ · açık ve kapalı günler (3D tabela) |

- **Arka plan:** Dans görüntüleri 1.75 kat hızlandırıldı. Her 0.5 saniyede bir kesitle değişiyor; her kesitte zoom vuruşu var.
- **Geçişler:** Gün değişimlerinde zoom-blur, flaş ve ışık sızması kullanıldı.
- **Yazılar:** Her gün kartı yaklaşık 3.5 saniye sabit kalıyor. Yazılar vuruşla oynamıyor, okunaklı duruyor.
- **Müzik:** G–D–Em–C akorlarıyla house parçası. Açılışta filtre yükselişi var, 3. saniyede drop geliyor. Gün geçişlerinde trampet dolgusu ve crash, sonda final vuruşu.

## Dosyalar

- `index.html`: kurgu ve katmanlar. `render(t)`, `DUR` ve `SEG` değerlerini dışarıya verir; render için `video-kaynak/render.js` kullanılır.
- `cuts.py`: mekân videolarından 38 kesitin renk düzeltmeli kare dizileri ve `cuts.js` listesi.
- `sfx_fun.py`: müzik ve efektlerin sentezi (`python3 sfx_fun.py score.wav`).

Sahne ekranında başka bir sanatçının adı görünen kesitler kullanılmadı.
