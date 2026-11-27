# Power Partner Edit Stüdyosu

Drive'daki işletme klasörlerine yüklenen ham çekimlerden, örnek videolardaki
stilde 30–60 sn'lik dikey (9:16) sosyal medya videoları üretir.
Görsel üretilmez: her kare işletmenin kendi çekiminden gelir.

## Akış

```
Drive/<İşletme>/ham klipler
   │  indir
   ▼
transcribe.py   → kelime zamanlı Türkçe transkript (faster-whisper large-v3-turbo)
   │
   ▼
Kurgu planı (EDL JSON) → hangi klipten hangi saniyeler, kanca, kişi kartı, ara görüntü
   │
   ▼
render.py       → kesim + renk + ses normalizasyonu + kelime takipli altyazı
                  + kanca başlığı + "Lütfi Usta" kartı (cards.py)
   │
   ▼
Drive/<İşletme>/Hazır/<video>.mp4
```

## Dosyalar

| Dosya | Görev |
|---|---|
| `transcribe.py` | Klasördeki tüm klipleri kelime zamanlı transkripte çevirir |
| `captions.py` | Turuncu kutulu, kelime takipli altyazı (Montserrat Black, BÜYÜK HARF, ekranda en fazla 2 kelime) |
| `cards.py` | Kişi tanıtım kartı: donmuş kare → kişiyi kes → beyaz sticker kenarı → fırça yazı + ok → yırtık kâğıt geçişi |
| `render.py` | Plan JSON'dan bitmiş videoyu üretir |
| `inspect_clip.py` | Editör yardımcısı: aralıktaki kelimeler / kareler |
| `brands/<işletme>.json` | İşletmeye özel renk, font, altyazı konumu, renk ayarı |

## Kurgu planı formatı

```json
{
  "id": "lutfi_01_pasta_kesimi",
  "brand": "lutfi_usta",
  "paths": {"source_dir": "...", "transcript_dir": "...", "work_dir": "...", "out_dir": "..."},
  "hook_text": ["Kebapçı usulü", "pasta kesimi"],
  "hook_duration": 3.2,
  "replace": {"Lütufet": "Lütuf Et"},
  "segments": [
    {"clip": "0527", "in": 14.8, "out": 19.5},
    {"clip": "0526", "in": 133.0, "out": 147.4, "captions": [[143.4, 147.4]]},
    {"clip": "0570", "in": 22.9, "out": 43.0,
     "broll": [{"clip": "0536", "in": 2.0, "dur": 4.5, "at": 9.0}]}
  ],
  "cards": [{"segment": 1, "at": 0.0, "clip": "0527", "frame_t": 16.0,
             "line1": "Lütfi", "line2": "Usta", "duration": 2.0,
             "bg_clip": "0536", "bg_t": 30.0}]
}
```

- `segments[].captions`: yalnızca bu kaynak aralıklarındaki kelimelere altyazı (gürültülü yerlerde yanlış altyazıyı engeller)
- `segments[].broll`: konuşma sesi sürerken başka çekimden görüntü bindirme
- `cards[]`: belirtilen parçanın üstüne kişi kartı; ses kesilmez, altyazı kart süresince gizlenir
- `replace`: transkriptteki yanlış kelimeleri düzeltir

## Çalıştırma

```bash
pip install faster-whisper rembg onnxruntime opencv-python-headless pillow numpy
python transcribe.py ses/ transkript/
python render.py planlar/lutfi_01_pasta_kesimi.json
```

Gerekenler: ffmpeg, `~/.u2net/u2net_human_seg.onnx` (kişi kesme modeli).

## Henüz yapılmayanlar (otonom hale gelmesi için)

1. **Drive izleyici:** servis hesabıyla işletme klasörlerine yeni çekim gelince otomatik indirme ve "Hazır" klasörüne yükleme
2. **Otomatik kurgu planı:** transkript ve kareleri okuyup plan JSON'unu yazan editör adımı
   (şu an planlar elle yazılıyor; Claude API ile otomatikleştirilecek)
3. **Çalışacağı makine:** bilgisayarınız veya küçük bir sunucu (4 çekirdekte 50 sn'lik video ~2,5 dk)
