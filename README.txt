KAR RADAR v1.4 – KURULUM (kodlama bilmeden)

A) UYGULAMAYI TELEFONA KURMAK (egitim olmadan da calisir)
1. netlify.com/drop adresine gidin (ucretsiz hesap acin).
2. Bu ZIP'i bilgisayarda "Klasore cikar" ile acin. Cikan KLASORU Netlify Drop sayfasina surukleyip birakin.
3. Size bir https:// adresi verir. Telefonda Chrome ile acin > menu > "Uygulamayi yukle".
(Dosyaya cift tiklayarak acmak calismaz; https adresi gerekir.)

B) MODELI EGITMEK (Windows bilgisayar gerekir; telefonda yapilamaz)
1. python.org/downloads -> Python'u kurun. Kurulumda "Add python.exe to PATH" kutusunu ISARETLEYIN.
2. Bu klasorde EGITIM_BASLAT.bat dosyasina cift tiklayin (Ordu ve tum ilceleri egitir, 20-60 dk surer).
   Turkiye icin EGITIM_BASLAT_TURKIYE.bat (saatler surebilir; once Ordu'yu deneyin).
3. Bitince klasorde model.json, locations.json ve rapor.txt olusur.
4. rapor.txt'yi bana yapistirin; sonucu birlikte yorumlariz.
5. Klasoru A adimindaki gibi Netlify'a yeniden yukleyin. Uygulama modeli otomatik kullanir.
Sorun olursa ekrandaki kirmizi hata metnini bana gonderin.

NOTLAR
- Egitim etiketleri varsayilan olarak ERA5 reanaliz verisidir, gercek istasyon degil. MGM saatlik CSV'niz varsa
  train_snow_model.py icindeki --obs-csv aciklamasina bakin.
- Yuzdeler resmi uyari degildir. Veri: Open-Meteo (ticari olmayan kullanim).
- Tahmin ufku ~15 gun; 7 gunden sonrasi dusuk guvenli egilimdir. Aylik sekme kar tahmini degil, mevsimsel egilimdir.
