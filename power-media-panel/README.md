# Power Media Panel

Sosyal medya ajansı için sıfırdan yazılmış, bağımsız operasyon paneli.
PowerPartner CRM'den ayrıdır: kendi veritabanı, kendi kullanıcıları ve kendi giriş ekranı vardır.

## Ne yapar?

| Ekran | Kim kullanır | İşlevi |
|---|---|---|
| **Yönetim Paneli** | Yönetici | Sözleşme hedefi (30), ekip durumu, gecikmeler, riskler, satış hunisi, müşteri geri bildirimleri |
| **Bugünüm** | Herkes | Gecikmiş / bugün / 7 gün içindeki görevler; tamamlama raporu; yeni görev veya talep oluşturma |
| **Haftalık Plan** | Herkes | Ekibin haftalık ziyaret, çekim, paylaşım ve satış planı; telefon takvimine aktarma (.ics) |
| **Müşteriler** | Herkes (düzenleme: yönetici) | Sözleşme, paket, paylaşım günleri, ekip ataması, tüm geçmiş |
| **İçerik Takibi** | Editör | Her müşteri için günlük Post / Reels / Story işareti, haftalık paket hedefi, eksik uyarısı |
| **Satış Adayları** | Herkes | Aday işletmeler, görüşme notları, randevular, müşteriye dönüştürme |
| **Ekip** | Yönetici | Personel hesapları, roller, şifre sıfırlama, pasife alma |

Otomatik işleyişler:
- Her aktif müşteri için **14 günde bir rutin ziyaret ve çekim** görevi üretilir (aralık müşteri bazında değiştirilebilir).
  Yeni müşterinin ilk tarihleri, önümüzdeki 14 günün en boş gününe yerleştirilir.
- Ziyaret raporunda **ekstra çekim** istenirse kameramana, **kampanya** yazılırsa editöre otomatik görev açılır.
- Satış adayına randevu girilince sorumlunun görev listesine **satış görüşmesi** düşer; "sözleşme imzalandı"
  sonucu girilince işletme müşteri listesine "kurulum bekliyor" olarak eklenir ve hedef sayacı artar.

## Kurulum (yerel)

```bash
cd power-media-panel
npm install
npm run build        # arayüzü derler
npm start            # http://localhost:5100
```

İlk açılışta panel sizden **yönetici hesabı** oluşturmanızı ister. Ardından "Ekip" sayfasından
personeli ekleyin (ör. rol: Halkla İlişkiler, Kameraman, Editör, Saha & Satış).

Geliştirme modu (canlı yenileme): `npm run dev` → http://localhost:5174

## Canlıya alma (Render vb.)

- Build komutu: `npm install && npm run build`
- Start komutu: `npm start`
- Ortam değişkenleri: `.env.example` dosyasına bakın.
  **Bu panele ayrı bir Turso veritabanı açın** (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`);
  boş bırakılırsa `data/panel.db` yerel dosyası kullanılır (Render'da yeniden başlatmada silinir).

## Güvenlik

- Şifreler scrypt ile hash'lenir; oturumlar 30 gün geçerli rastgele anahtarlarla tutulur.
- 5 hatalı girişte o kullanıcı adı 5 dakika kilitlenir.
- Sosyal medya hesap şifreleri panelde **tutulmaz**; yalnızca hesap adları kaydedilir.

## Rol bazlı ekranlar

Her personel girişte yalnızca kendi işine ait ekranları görür (Ekip ekranından "Panel rolü" ile seçilir):

| Rol | Açılış ekranı | Görebildikleri |
|---|---|---|
| Yönetici | Yönetim Paneli | Her şey + Ekip, Hedef, Ayarlar |
| Müdür | Bugünüm | Panel, İçerik Takibi, Çekim Takvimi (planlar), Randevular, Müşteriler, Haftalık Plan |
| Editör | Paylaşımlarım | Kendi işletmeleri; her biri için Reels / Story / Gönderi tiki |
| Kameraman | Çekim Takvimi | Kendi çekimleri, takvim, çekim yaptığı işletmeler |
| Pazarlama | Arama Ekranı | İlçe seçip Google Maps'ten kafe/restoran/bar tarama, tek tuşla arama, aldığı randevular |

Google Maps taraması için yönetici **Ayarlar** ekranından Places API (New) anahtarını girer
(veya Render'da `GOOGLE_MAPS_API_KEY` ortam değişkeni tanımlanır).
