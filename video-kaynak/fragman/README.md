# Liverpool Concert: "Güvenlik kayıtları sızdı" fragmanı

Gerçek mekân görüntüleriyle hazırlanmış, aksiyon fragmanı tarzında Instagram reels videosu (1080x1920, yaklaşık 37 sn).

## Akış

1. **Açılış:** 4 güvenlik kamerası ekranı ve "GÜVENLİK KAYITLARI SIZDI. / LIVERPOOL CONCERT · BU HAFTA" yazısı.
2. **Kamera sahneleri ve gün kartları:**

   | Kamera | Görüntü | Gün kartı |
   |---|---|---|
   | KAM 01 · MASALAR | Masalar | ÇARŞAMBA · HER ŞEYDE 1+1 · ŞİŞELER DAHİL |
   | KAM 02 · SAHNE ÖNÜ | Sahne önü | CUMA · EMİR LUCA · SAHNE ALIYOR |
   | KAM 03 · DANS PİSTİ | Dans pisti | CUMARTESİ · KUTSAL CUMARTESİ · EĞLENCE DİBİNE KADAR |
   | KAM 04 · LOCA | Loca | PAZAR · ÖĞRENCİ GECESİ · GİRİŞLER ÜCRETSİZ |

3. **Final:** KAM 21'de "KONUM DOĞRULANDI" (mekândaki sarı tabela), ardından "SİNYAL KESİLDİ".
4. **Parti:** Mekân görüntüleri ve "ASIL OLAY İÇERİDE".
5. **Kapanış:** "SİZLERİ DE BEKLİYORUZ", açık günler ve kapalı günler.

## Kaynak görüntüler

Mekân videoları (1000201457 ve 1000201329) kesildi ve titremeleri sabitlendi (vidstab).

| Kesit | Video | Aralık |
|---|---|---|
| r1 | 1457 | 40.4–45.3 sn |
| r2 | 1329 | 7.6–12.0 sn |
| r3 | 1457 | 5.7–10.7 sn |
| r4 | 1457 | 20.8–25.6 sn |
| fin | 1457 | 53.9–56.8 sn |

## Dosyalar

- `index.html`: kurgu ve katmanlar. Render için `video-kaynak/render.js` kullanılır.
- `clips.py`: kesitlerin güvenlik kamerası görünümü ve kutu verisi (`clips.js`). Efektin kendisi `post.py` içinde.
- `track_lk.py`: optik akışla kutu takibi.
- `detect.py`: yüz algılama kutuları.
- `sfx_real.py`: müzik ve efekt seslerinin sentezi (`segdump.js` zaman çizelgesini çıkarır, `sfx.py` temel ses kütüphanesi).
- `yapay-zeka-video-promptlari.md`: mont hikâyeli tam versiyon için sahne sahne yapay zekâ video prompt'ları.
