# Şehrin Oyunu

Oyun, puan, ikram kodu ve kasiyer ekranı. CRM'den **bilerek ayrı** bir sunucu ve veritabanı kullanır: CRM API'sinde giriş kontrolü yoktur, bu site ise herkese açıktır.

- `/` oyuncu ekranı
- `/kasa` kasiyer ekranı

## Bilgisayarda çalıştırma
```
cd oyun
npm install
OYUN_DENEME=1 ORNEK_KASA_SIFRE=en-az-8-karakter npm start
```
http://localhost:5100 açılır. Testler: `npm test`

Örnek kasa kullanıcıları: `ornek-pastane`, `ornek-kafe`, `ornek-lahmacun`, `ornek-lokanta`. Hepsinin şifresi `ORNEK_KASA_SIFRE`.

## Kurallar
- Puanı sunucu hesaplar. Doğru cevaplar telefona gitmez (yalnızca "Eşini bul" kart dizilişi gider).
- Kod tek kullanımlık, tek işletmeye özel ve 48 saat geçerlidir. Süresi dolarsa puan ve adet geri döner.
- Her ikramın haftalık adedi vardır; bir oyuncu her ikramı haftada bir kez alır. Hafta pazartesi başlar.

## Gerçek ikramdan önce
- `OYUN_DENEME=0` yapın.
- Örnek ikramları kapatın (`ikram.aktif = 0`), gerçek işletmeleri ekleyin.
- Telefon numarası doğrulaması henüz yok: aynı kişi farklı tarayıcıdan yeni oyuncu olabilir.
