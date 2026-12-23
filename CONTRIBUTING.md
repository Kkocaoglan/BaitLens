# Katkı rehberi

BaitLens'e katkı verdiğiniz için teşekkürler. Bu belge kısa tutuldu. Sorunuz olursa issue açın. Katılan herkesten [davranış kurallarına](CODE_OF_CONDUCT.md) uyması beklenir.

> **In English:** issues and pull requests in English are welcome. You need Node.js 24, git and `tar`. Run `npm ci` and `npm test`. Every detection change needs two tests: one scam that must be caught and one legitimate message that must stay quiet. Run `git fetch`, then `npm run olc -- --base origin/main`, and paste the result into your pull request. Never include real personal data. Open tasks are in [docs/ROADMAP.md](docs/ROADMAP.md) (Turkish; translation tools are fine, or just ask).

## İlk katkınız

1. [docs/ROADMAP.md](docs/ROADMAP.md) içinden bir iş seçin ve ne yapacağınızı yazan kısa bir issue açın.
2. Depoyu çatallayın (fork), `npm ci` ve `npm test` çalıştırın.
3. Kural değiştiriyorsanız iki test ekleyin: yakalanması gereken bir tuzak ve alarm vermemesi gereken gerçek bir mesaj.
4. `git fetch`, sonra `npm run olc -- --base origin/main` ile neyin değiştiğine bakın ve sonucu PR'a yazın. Gerileme varsa saklamayın, gerekçesini yazın.

## Kod yazmadan katkı

- **Kaçırılan oltalama / yanlış alarm**: Issue şablonlarını kullanın. Mesajdaki **kişisel verileri karartın** (ad, TCKN, IBAN, telefon, kart, kişisel e-posta adresi). Mümkünse bağlantıları `hxxps://ornek[.]com` biçiminde etkisizleştirin.
- **Kurum ekleme**: [lib/data/brandsExtra.ts](lib/data/brandsExtra.ts) dosyasına resmi alan adlarını ekleyin (ayrıntı: [Kurum adresleri](#kurum-adresleri)). Her bilgi için bir kaynak (kurumun kendi sitesi) gösterin.

## Geliştirme ortamı

Node.js 24 ve git gerekir. Depoyu ZIP olarak değil `git clone` ile alın: `npm run olc` eski sürümü git geçmişinden okur ve sistemdeki `tar` komutunu kullanır (Windows 10+, macOS ve Linux'ta vardır).

```bash
npm ci
npm run dev              # web uygulaması: http://localhost:3000
npm run ext:build        # eklenti: extension/dist
npm test                 # tüm testler
npm run test:ext-parity  # testler eklentinin tarayıcı karşılıklarıyla
npm run test:dom         # eklenti, gerçek Chrome'da sahte Gmail/Outlook sayfasıyla
npm run tara             # hata taraması: susturucu sözcükler, kimlik matrisi, sızıntı
npm run olc              # önce/sonra ölçümü: yeni kaçan mesaj ve yanlış alarmlar
npx tsc --noEmit -p .    # tip kontrolü
npx eslint app components lib tests extension/src
```

Eklentiyi gerçek Gmail olmadan denemek için `extension/dev/harness.html` sahte posta sayfasını kullanın ([extension/README.md](extension/README.md)).

### Kural nereye yazılır?

| Ne yakalıyor? | Dosya |
| --- | --- |
| Mesaj dili: aciliyet, tehdit, şifre/kart/kod isteği | `lib/analyzers/text.ts` (kural listesi: `const RULES`) |
| Para tuzakları: güvenli hesap, uzaktan erişim, ön ödeme | `lib/analyzers/financeFraud.ts` |
| Şantaj | `lib/analyzers/sextortion.ts` |
| Sahte banka numarası, İngilizce sahte fatura | `lib/analyzers/bankPhone.ts`, `callbackScam.ts` |
| Kurum adı gerektirmeyen tuzaklar: garantili kazanç, işe giriş ücreti | `lib/analyzers/scamPatterns.ts` |
| Bedava hesap, uydurma adres, ham bulut bağlantısı | `lib/analyzers/senderInfra.ts` |
| Bağlantı ve alan adı | `lib/analyzers/url.ts` |
| Gönderen adı ve kurum iddiası | `lib/analyzers/sender.ts`, `officialSource.ts` |
| E-postaya özgü gevşetme (yanlış alarm) | `lib/emailContext.ts` |

`text.ts` büyüktür. Yeni bir tuzak ailesi için ayrı dosya açın; `sextortion.ts` ve `callbackScam.ts` kısa örneklerdir. Testi `tests/callback-scam.test.ts` gibi yazabilirsiniz.

### Önce/sonra ölçümü

`npm run olc`, aynı mesajları son commit'teki ve çalışma klasöründeki motorla inceler. Başka bir sürümle karşılaştırmak için `-- --base main` ekleyin. `main` bilgisayarınızda eski kalmış olabilir; önce `git fetch` yapıp `--base origin/main` kullanın. Kendi mesajlarınızla ölçmek için `veri/` klasörüne (git'e girmez) satır başına bir JSON yazın:

```json
{"id":"1","label":"benign","text":"Kargonuz dağıtıma çıktı."}
```

```bash
npm run olc -- --veri veri/sms.jsonl
npm run olc -- --veri veri/kapali.jsonl --yalniz-toplam   # kapalı set: tek tek mesaj göstermez
```

### Hata taraması

`npm run tara`, gerçek mesaj gerektirmeden dört yolla hata arar (`-- --hizli` sözcük taramasını atlar, `-- --hepsi` tüm hataları listeler):

- **Kimlik matrisi:** aynı metin gerçek ve sahte gönderenle, gerçek ve sahte bağlantıyla denenir.
- **Ek cümle:** selam, gerekçe ya da uyarı cümlesi yakalanan bir oltalamayı susturmamalıdır.
- **Maskeleme:** sahte sırlar farklı yazımlarla denenir, hiçbiri modele gitmemelidir.
- **Sözcük taraması:** her sözcük tek başına eklenip kararın değişip değişmediğine bakılır.

### Kendi kutunuzda ölçüm

`npm run kutu -- "Gelen Kutusu.mbox" "Spam.mbox"`, Google Takeout'tan aldığınız posta dosyasını bilgisayarınızda, internete çıkmadan inceler. Terminalde yalnız toplamlar görünür; gönderen ve konular `veri/kutu/rapor.html` içindedir (git'e girmez). Raporu ve posta dosyasını kimseyle paylaşmayın, issue'ya eklemeyin.

**Uyarıların kaçı yanlış?** Komuta `--ornek 60` ekleyin. `veri/kutu/etiketle.html` puanı göstermeden 60 ileti sorar; yaklaşık 15 dakika sürer. İnen `etiketler.json` dosyasını `veri/kutu/` klasörüne koyup komutu yeniden çalıştırınca tahmini yanlış alarm oranı yazılır.

### Bağımsız Türkçe set

`npm run bagimsiz` yalnız toplamları gösterir. Sete bakmadan önce [kurallarını](tests/eval/bagimsiz/README.md) okuyun: bakılan set bağımsızlığını kaybeder.

### Açık saldırı setiyle ölçüm

README'deki phishing_pot sonucu şöyle tekrarlanır (set depoya konmaz, lisansı CC BY-NC 4.0):

```bash
git clone https://github.com/rf-peixoto/phishing_pot veri/phishing_pot
git -C veri/phishing_pot checkout 9bd4695f987b79e67d72c3b274aa91458b041b52
npm run kutu -- veri/phishing_pot/email --her 6 --kapali-goster --cikti veri/phishing_pot-rapor
```

"Alarm" oranı yakalama oranıdır; "açık" ve "kapalı" grubu toplayın. Dosyaları açmayın: gerçek saldırılardır ve virüs programınız bazılarını engelleyebilir.

### Kurum adresleri

Yeni kurum `lib/data/brandsExtra.ts` dosyasına, doğrulama biçimi `lib/data/brandVerification.ts` dosyasına yazılır. Adresi kurumun kendi sitesini açarak doğrulayın. "Getir" ya da "Param" gibi günlük sözcük olan adları `aliases` yerine `exactNames` alanına yazın. `npm run kurum` tüm adresleri ziyaret edip satılığa çıkmış ya da başka siteye giden olup olmadığını gösterir; ara sıra elle çalıştırın.

## Kurallar

1. **Motor tek yerdedir.** Tespit kuralları `lib/` altında durur. Web uygulaması ve eklenti aynı kodu kullanır. Eklentiye özel kural yazmayın, `lib/`'e yazın.
2. **Her kural değişikliği bir test getirir.** Yeni bir kalıp yakalıyorsanız hem yakalanan oltalama örneğini hem de yanlış alarm vermemesi gereken meşru bir örneği test edin.
3. **Bağımsız set (`tests/eval/heldout.ts`) ayar için kullanılmaz.** Bu set kuralların ezber yapmadığını ölçer. Bu sete bakarak kural ayarlamayın, yalnızca ölçün.
4. **Kesin hüküm dili yok.** Arayüz ve rapor metinleri "güvenli" ya da "kesinlikle dolandırıcılık" demez. "Belirgin risk işareti bulunamadı", "oltalama olabilir" gibi olasılık bildiren ifadeler kullanılır.
5. **Gizlilik varsayılanı korunur.** Eklentide e-posta metnini dışarı gönderen yeni bir özellik varsayılan olarak **kapalı** olmalı, ayarlarda açıkça anlatılmalı ve [PRIVACY.md](PRIVACY.md) güncellenmelidir.
6. **Eklentide şüpheli adrese bağlanılmaz.** Yönlendirme takibi ya da sayfa indirme gibi aşamalar eklentide kapalıdır ve öyle kalmalıdır.
7. **Sır yok.** `.env*` dosyaları, API anahtarları ve gerçek kişilere ait mesajlar repoya girmez.

## Pull request

- Küçük ve tek konulu PR'lar tercih edilir.
- CI (tip kontrolü, lint, testler, eklenti derlemesi, web derlemesi) yeşil olmalıdır.
- Davranış değişikliği varsa PR açıklamasında önce/sonra örneği verin.

Katkılarınız [MIT lisansı](LICENSE) altında yayımlanır.
