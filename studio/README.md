# Power Partner Video Stüdyosu

Sosyal medya yönetimini yaptığınız işletmelerin Drive klasörlerine yüklenen ham çekimlerden,
onaylı referans stilinizde 30–60 sn'lik dikey Reels'ler üreten ve her işletme için
**günde en az 1 paylaşım** olacak şekilde takvimleyen sistem.

Görsel üretilmez. Her kare işletmenin kendi çekiminden gelir.

## Parçalar

```
Drive: Sosyal Medya Tüm İşletmeler/<İşletme>/  (her çekim günü buraya yükleniyor)
        │
        ▼  worker.py  (render makinesi: ofis bilgisayarı veya küçük sunucu)
   1. Klasörleri tarar → yeni işletme/çekim günü → panele bildirir
   2. İndirir → transcribe.py (Türkçe, kelime zamanlı)
   3. analyze.py → çekim tarihi + her saniye kadrajda kim var (yüz / insan alanı)
   4. planner.py → Claude ile çekim başına ≥7 kurgu planı
   5. rules.py → kural denetimi (geçmeyen plan render edilmez, modele düzelttirilir)
   6. render.py → kesim + renk + ses + kelime takipli altyazı + kanca + isim kartı
   7. Drive/<İşletme>/Hazır Reels (Otomatik)/ klasörüne yükler → panele "hazır" bildirir
        │
        ▼  Panel (CRM → 6. Video Stüdyosu)
   Genel bakış: işletme başına stok günü, bugünün videosu, uyarılar
   Paylaşım takvimi: 14 gün × işletme, boş günler pembe
   Videolar: izle, açıklamayı kopyala, Onayla / Paylaşıldı / Revize iste / Kullanma
   Çekimler: hangi gün kaç klip, kaç video çıktı, "+3 video üret"
   İşletmeler: günlük hedef, paylaşım saati, çekim aralığı, çekim başına video sayısı
```

## Kurgu kuralları (rules.py)

1. **Tek gün:** Bir video yalnızca tek bir çekim gününün klipleriyle yapılır. Gün, DJI dosya
   adındaki kayıt zamanından, o yoksa Drive'a yüklenme gününden alınır.
2. **Ses = görüntü:** Konuşma sürerken başka sahne bindirilmez. Ara görüntü yalnızca aynı klipten
   ve konuşma olmayan anlarda kullanılabilir.
3. **Konuşan kadrajda:** Bir kesitteki konuşmanın en az %60'ında kadrajda belirgin bir yüz ya da
   yakın/orta planda bir insan olmalı. Kameramanın başka yeri çektiği dış sesler elenir.
   Kısa (≤4 sn) ve vurucu bir söz "offcam_punchline" olarak istisna tutulabilir.
4. **30–60 sn.**
5. **Kelime ortasından kesim yok:** Giriş ve çıkış kelime sınırına yaslanır, baştaki ve sondaki
   ölü boşluklar kırpılır.
6. Çekim yönetimi lafları, özel sohbetler ve kalabalık uğultusu planlayıcıya yasaklanmıştır.
7. Daha önce yayınlanan video başlıkları planlayıcıya verilir, aynı konu tekrar edilmez.

## Paylaşım takvimi (server/services/studioScheduler.js)

- Paylaşılmamış (hazır/onaylı) videolar bugünden başlayarak boş günlere dağıtılır.
- Güçlü videolar öne alınır. Arka arkaya aynı tür (komik → komik) ve aynı çekim gelmez.
- **Stok günü** = bekleyen video / günlük hedef. Bir sonraki çekime kalan günden azsa panel uyarır.
- Personel "Revize iste" derse video kuyruğa düşer. Worker notu okuyup o videoyu yeniden kurgular
  ve Drive'daki dosyayı günceller.

## Kurulum

### 1. Panel (mevcut Render sunucusu)

Ortam değişkeni ekleyin: `STUDIO_WORKER_TOKEN=<uzun rastgele metin>`.
Tablolar ilk açılışta otomatik oluşur.

### 2. Render makinesi

- Python 3.12 ve [ffmpeg](https://ffmpeg.org) kurulu olmalı.
- 4 çekirdekte 50 sn'lik video ~2,5 dk sürer. 1 saatlik çekimin transkript ve analizi ~20 dk.

1. Google Cloud Console → yeni proje → **Google Drive API**'yi etkinleştirin →
   OAuth istemcisi oluşturun (tür: **Masaüstü uygulaması**) → JSON'u `studio/client_secret.json`
   olarak kaydedin.
2. https://console.anthropic.com adresinden API anahtarı alın.
3. `.env.worker.example` dosyasını `.env.worker` olarak kopyalayıp doldurun.
4. Kişi kesme modelini indirin: `u2net_human_seg.onnx` → `~/.u2net/` klasörüne.
5. Çalıştırın: Windows için `baslat.bat`, macOS/Linux için `./baslat.sh`.
   İlk açılışta tarayıcıda Google hesabınızla Drive izni verin.

### Yeni işletme

Drive'da "Sosyal Medya Tüm İşletmeler" altına klasör açmanız yeterli; worker panelde işletmeyi
oluşturur. Marka ayarları (`brands/<isletme>.json`) varsayılanla başlar. Logo rengi, font,
isim kartında yazacak isim ve **notes** (işletme sahibinin adı, mekanın doğru yazılışı,
özel ürünler) burada düzenlenir. Notlar planlayıcıya verilir.

## Elle kullanım

```bash
python transcribe.py ses/ transkript/
python analyze.py ham/ analiz/
python planner.py cekim.json 7      # Claude ile planla
python rules.py planlar/*.json      # denetle
python render.py planlar/x.json     # render (denetimden geçmezse durur)
```

## Plan formatı

```json
{
  "id": "lutfi_usta_20261123_kim_yasli",
  "brand": "lutfi_usta",
  "paths": {"source_dir": "...", "transcript_dir": "...", "analysis_dir": "...", "work_dir": "...", "out_dir": "..."},
  "title": "Kim daha yaşlı? Siz karar verin",
  "content_type": "komik",
  "hook_text": ["Kim daha yaşlı?", "Siz karar verin"],
  "post_caption": "…", "hashtags": ["#lütufetkebap"],
  "replace": {"plateşe": "pilatese"},
  "segments": [
    {"clip": "0537", "in": 696.0, "out": 737.2},
    {"clip": "0537", "in": 238.9, "out": 273.6, "keep_lead": true, "captions": [[241.0, 273.6]]}
  ],
  "cards": [{"segment": 0, "at": 0.0, "clip": "0537", "frame_t": 250.0, "line1": "Lütfi", "line2": "Usta",
             "bg_clip": "0536", "bg_t": 30.0}]
}
```
