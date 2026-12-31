// Oyun içeriği. Yalnızca sunucuda durur; cevaplar telefona gönderilmez.
// Her liste 7 günlüktür, sonra başa döner.

// [kelime, ipucu]
const WORDS=[
[["VAPUR","Bandırma da bunlardan biriydi"],["SİMİT","Susamlı, halka şeklinde"],["MARTI","Vapurun peşinden uçar"],["KARPUZ","Yazın soğuk yenir, içi kırmızı"],["ÇARŞAMBA","Hem gün hem Samsun ilçesi"]],
[["HAMSİ","Karadeniz'in en ünlü balığı"],["DELTA","Irmak denize kavuşurken oluşturur"],["BAFRA","Pidesiyle ünlü ilçe"],["FINDIK","Karadeniz'in kabuklu yemişi"],["ŞEMSİYE","Yağmurda açılır"]],
[["LİMAN","Gemiler burada yükünü boşaltır"],["TERME","Samsun'un en doğudaki ilçesi"],["PAZAR","Hem gün hem alışveriş yeri"],["YAĞMUR","Bulutlardan düşer"],["KEMENÇE","Karadeniz'in yaylı çalgısı"]],
[["BALIK","Oltayla tutulur"],["MAYIS","19'u bu şehir için çok özel"],["MISIR","Hem ekmeği yapılır hem patlatılır"],["HAVZA","Kaplıcalarıyla tanınan ilçe"],["TRAMVAY","Şehir içinde rayda gider"]],
[["SAHİL","Kumsalın bulunduğu yer"],["KAHVE","Fincanda gelir, köpüklüsü sevilir"],["NOKUL","Samsun ve Sinop'un rulo hamur işi"],["LADİK","Akdağ kayak merkezinin ilçesi"],["PENCERE","Evin dışarı bakan camlı yeri"]],
[["DALGA","Rüzgârla denizde oluşur"],["YAYLA","Yazın serinlemek için çıkılır"],["KAVAK","Hem ağaç hem Samsun ilçesi"],["BAYRAK","Ay yıldızlı, kırmızı beyaz"],["LAHMACUN","İnce hamur, üstü kıymalı"]],
[["KÖPRÜ","Irmağın iki yakasını birleştirir"],["KAPTAN","Gemiyi yönetir"],["ATAKUM","Uzun sahiliyle bilinen ilçe"],["PEYNİR","Sütten yapılır, kahvaltıda yenir"],["MEYDAN","Şehrin ortasındaki geniş alan"]]];

// [soru, doğru cevap, yanlış, yanlış, yanlış]
const QUIZ=[
[["Atatürk'ü 1919'da Samsun'a getiren vapur hangisi?","Bandırma","Yavuz","Nusret","Hamidiye"],["Samsun'un plaka kodu kaç?","55","52","57","05"],["Samsun'un ilk çağdaki adı nedir?","Amisos","Trapezus","Sinope","Kerasus"],["Türkiye'nin en büyük gölü hangisi?","Van Gölü","Tuz Gölü","Beyşehir Gölü","İznik Gölü"],["Bir satranç tahtasında kaç kare vardır?","64","72","81","56"]],
[["Bafra Ovası'ndan denize dökülen ırmak hangisi?","Kızılırmak","Yeşilırmak","Sakarya","Çoruh"],["Şahinkaya Kanyonu hangi ilçede?","Vezirköprü","Terme","Atakum","Tekkeköy"],["Samsunspor hangi yıl kuruldu?","1965","1945","1981","1923"],["Güneş'e en yakın gezegen hangisi?","Merkür","Venüs","Mars","Dünya"],["İstiklal Marşı'nın şairi kimdir?","Mehmet Âkif Ersoy","Yahya Kemal Beyatlı","Namık Kemal","Tevfik Fikret"]],
[["Samsun'un kaç ilçesi var?","17","12","21","9"],["Çarşamba Ovası'ndan denize dökülen ırmak hangisi?","Yeşilırmak","Kızılırmak","Fırat","Gediz"],["Samsun'daki devlet üniversitelerinden biri hangisi?","Ondokuz Mayıs","Karadeniz Teknik","Dokuz Eylül","Dicle"],["Altının kimyasal simgesi nedir?","Au","Ag","Al","Fe"],["Türkiye'nin en kalabalık şehri hangisi?","İstanbul","Ankara","İzmir","Bursa"]],
[["Samsun'daki Onur Anıtı'nın heykeltıraşı kimdir?","Heinrich Krippel","Pietro Canonica","Auguste Rodin","Zühtü Müridoğlu"],["Akdağ kayak merkezi hangi ilçede?","Ladik","Bafra","Yakakent","Canik"],["Amazon efsaneleriyle anılan ilçe hangisi?","Terme","Havza","Kavak","Asarcık"],["Ağrı Dağı yaklaşık kaç metredir?","5137","3917","4506","6190"],["Olimpiyat bayrağında kaç halka var?","5","4","6","7"]],
[["Samsun Havalimanı hangi ilçenin adını taşır?","Çarşamba","Bafra","Atakum","Tekkeköy"],["Kaplıcalarıyla tanınan ilçe hangisi?","Havza","Terme","Alaçam","Salıpazarı"],["Çivisiz ahşap Göğceli Camii hangi ilçede?","Çarşamba","Ladik","Vezirköprü","Canik"],["Suyun kimyasal formülü nedir?","H₂O","CO₂","O₂","NaCl"],["Türkiye Cumhuriyeti hangi yıl ilan edildi?","1923","1920","1919","1938"]],
[["Atatürk Samsun'a hangi yıl ayak bastı?","1919","1920","1915","1923"],["İkiztepe Höyüğü hangi ilçede?","Bafra","Havza","Kavak","Terme"],["Samsun hangi denize kıyısı olan bir şehirdir?","Karadeniz","Ege","Marmara","Akdeniz"],["Dünya'nın en büyük okyanusu hangisi?","Büyük Okyanus","Atlas Okyanusu","Hint Okyanusu","Arktik Okyanusu"],["Bir futbol takımı sahaya kaç kişiyle çıkar?","11","10","9","12"]],
[["Samsun'un batı komşusu olan il hangisi?","Sinop","Ordu","Tokat","Giresun"],["Samsun'un doğu komşusu olan il hangisi?","Ordu","Sinop","Çorum","Kastamonu"],["19 Mayıs hangi bayramdır?","Atatürk'ü Anma, Gençlik ve Spor","Zafer","Cumhuriyet","Ulusal Egemenlik ve Çocuk"],["Kaç dakika bir gün eder?","1440","1240","2400","3600"],["Nutuk'un yazarı kimdir?","Atatürk","İsmet İnönü","Ziya Gökalp","Halide Edib Adıvar"]]];

// [yönerge, doğru sırada beş madde: ad, açıklama]
const ORDERS=[
["En eskiden en yeniye",[["Atatürk'ün Samsun'a çıkışı","1919"],["Meclis'in açılışı","1920"],["Büyük Taarruz","1922"],["Cumhuriyet'in ilanı","1923"],["Harf Devrimi","1928"]]],
["En hafiften en ağıra",[["Karınca",""],["Serçe",""],["Kedi",""],["At",""],["Fil",""]]],
["En eskiden en yeniye",[["İstanbul'un fethi","1453"],["Kolomb'un Amerika'ya varışı","1492"],["Fransız Devrimi","1789"],["Birinci Dünya Savaşı'nın başlaması","1914"],["Berlin Duvarı'nın yıkılışı","1989"]]],
["Güneş'e en yakından en uzağa",[["Merkür",""],["Venüs",""],["Dünya",""],["Mars",""],["Jüpiter",""]]],
["En eskiden en yeniye",[["Malazgirt Savaşı","1071"],["İstanbul'un fethi","1453"],["Çanakkale kara savaşları","1915"],["Cumhuriyet'in ilanı","1923"],["Boğaz'daki ilk köprünün açılışı","1973"]]],
["Samsun'a en yakından en uzağa",[["Ordu",""],["Trabzon",""],["Ankara",""],["İstanbul",""],["İzmir",""]]],
["En eskiden en yeniye",[["Telefonun icadı","1876"],["Wright kardeşlerin ilk uçuşu","1903"],["Ay'a ilk ayak basılması","1969"],["İlk iPhone","2007"],["ChatGPT'nin çıkışı","2022"]]]];

const GOODS=["Simit","Çay","Ayran","Lahmacun","Pide","Domates","Peynir","Ekmek","Yumurta","Balık"];

// public/harita.js içindeki şekillerle aynı sırada
const ILCELER=["Alaçam", "Asarcık", "Atakum", "Ayvacık", "Bafra", "Canik", "Havza", "Kavak", "Ladik", "19 Mayıs", "Salıpazarı", "Tekkeköy", "Terme", "Vezirköprü", "Yakakent", "Çarşamba", "İlkadım"];

module.exports={WORDS,QUIZ,ORDERS,GOODS,ILCELER};
