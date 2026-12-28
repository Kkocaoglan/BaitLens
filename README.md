# BaitLens — açık kaynak oltalama kalkanı

![CI](https://github.com/Kkocaoglan/BaitLens/actions/workflows/ci.yml/badge.svg)
![Lisans: MIT](https://img.shields.io/badge/lisans-MIT-0f5257)
![Durum: deneysel](https://img.shields.io/badge/durum-deneysel-b45309)

Şüpheli e-posta, SMS ve bağlantılarda **neden** şüphelenmeniz gerektiğini kanıtıyla gösteren, Türkçe odaklı, açık kaynak bir oltalama (phishing) analiz motoru. İki şekilde kullanılabilir:

- **Chrome eklentisi**: Gmail ve Outlook web'de açtığınız e-postayı otomatik inceler, şüpheli işaretleri e-postanın üstünde gösterir ve riskli bir bağlantıya tıkladığınızda sizi bir kez durdurur.
- **Web uygulaması**: metin, bağlantı ya da ekran görüntüsü yapıştırıp ayrıntılı rapor alırsınız (Next.js, kendi sunucunuza kurulabilir).

> **BaitLens her oltalamayı yakalayamaz ve hiçbir zaman "güvenli" onayı vermez.** Bu bir ek uyarı katmanıdır. Kurumların resmi kanallarından doğrulamanın, kurumsal e-posta güvenliğinin ya da güncel bir tarayıcının yerine geçmez. Ayrıntılar: [Sınırlamalar](#sınırlamalar) ve [tehdit modeli](docs/THREAT_MODEL.md).

Proje GDG TOBB ETÜ Hackathon 2026'da (Senaryo 1: Sahte Kampanya ve Oltalama Dedektifi) geliştirildi ve genel sıralamada 3. oldu. Hackathon dönemi dokümanı: [docs/HACKATHON.md](docs/HACKATHON.md).

## Durum: deneysel

BaitLens çalışıyor, ama henüz herkesin günlük kullanımına hazır değil. Denemek, ölçmek ve geliştirmek isteyenler için yayımlanıyor.

| Artıları | Eksileri |
| --- | --- |
| E-posta metni varsayılan olarak cihazınızdan çıkmaz | Fazla uyarı veriyor: bir geliştiricinin gerçek kutusunda yaklaşık 12 e-postadan 1'i |
| Her uyarının nedenini kanıtıyla gösterir | Çoğu yabancı dildeki gerçek saldırıların yaklaşık üçte birini kaçırıyor |
| Türkçe tuzaklara odaklı: banka, kargo, e-Devlet, sahte numara | Kurum adı kullanmayan, düzgün yazılmış Türkçe tuzakların çoğunu kaçırıyor: kuralları görmeyen birinin yazdığı sette 40'ta 8 |
| Yapay zekâ olmadan çalışır, isteyen açabilir | SPF/DKIM/DMARC başlıklarını göremez; ekleri ve görseldeki yazıyı okumaz |
| Kod, kurallar ve testler açık | Yalnız Chrome'da, Gmail ve Outlook web'de; mağazada değil, kendiliğinden güncellenmez |

Nerede yardıma ihtiyaç var: [yol haritası ve katkı konuları](docs/ROADMAP.md).

*In English: BaitLens is an experimental, open-source phishing detector for Gmail and Outlook on the web, focused on Turkish scams. It runs on your device and shows the evidence behind each warning. Contributions in English are welcome.*

## Neden farklı?

- **Kanıt gösterir, kara kutu değildir.** Her işaretin gerekçesi ve kanıtı görünür: "Bağlantı metni `garantibbva.com.tr` gösteriyor ama gerçekte `tr-giris.xyz` adresine gidiyor", "Alt alan adında marka adı geçiyor", "SMS doğrulama kodu isteniyor".
- **Türkiye'ye odaklı.** Türk bankaları, kargo firmaları, e-Devlet, üniversiteler, TCKN/IBAN talepleri, Türkçe aciliyet ve tehdit kalıpları, USOM listesi.
- **Sunucusuz ve yapay zekâsız da çalışır.** Eklentide analiz varsayılan olarak tamamen tarayıcınızda, kural motoruyla yapılır. E-posta metni hiçbir yere gönderilmez.
- **Yapay zekâ isteğe bağlıdır ve sizin elinizdedir.** Ya cihazınızda çalışan Chrome yerleşik AI'ı ya da kendi Gemini anahtarınızı kullanırsınız. Yapay zekânın her alıntısı metinde birebir doğrulanır. Uydurma alıntılar atılır ve yapay zekâ tek başına riski yükseltemez.

## Chrome eklentisini kurma

Eklenti şimdilik Chrome Web Store'da değildir. GitHub'dan kurulur:

**Hazır paketle (önerilen):**

1. [Releases](https://github.com/Kkocaoglan/BaitLens/releases) sayfasından son `baitlens-extension-*.zip` dosyasını indirip bir klasöre açın.
2. Chrome'da `chrome://extensions` adresine gidin ve sağ üstten **Geliştirici modu**nu açın.
3. **Paketlenmemiş öğe yükle** düğmesine basıp açtığınız klasörü seçin.
4. Açılan ayarlar sayfasında ne okunduğunu görüp onay verin. Onay vermeden eklenti hiçbir e-postayı okumaz.
5. Açık Gmail ve Outlook sekmelerini yenileyin; eklenti yenilenmemiş sekmede çalışmaz.

Paketin bu depodan derlendiğini doğrulamak isterseniz (0.2.9 ve sonrası): `gh attestation verify baitlens-extension-vX.Y.Z.zip --repo Kkocaoglan/BaitLens`

Chrome 138 ya da daha yeni bir sürüm gerekir.

**Kaynaktan derleyerek:**

```bash
# Node.js 24 gerekir
git clone https://github.com/Kkocaoglan/BaitLens.git
cd BaitLens
npm ci
npm run ext:build      # çıktı: extension/dist
```

Ardından `extension/dist` klasörünü yukarıdaki gibi yükleyin. Ayrıntılar ve geliştirici notları: [extension/README.md](extension/README.md).

### Eklenti ne yapar?

| Özellik | Açıklama |
| --- | --- |
| Otomatik inceleme | Gmail / Outlook web'de açılan her e-posta, aynı motorla (web uygulamasıyla birebir aynı kurallar) incelenir. |
| Kanıtlı bant | E-postanın üstünde risk puanı, en güçlü işaretler ve kanıtları gösterilir. İşaret yoksa hiçbir şey yazılmaz: "işaret yok" yazısı kolayca "güvenli" diye okunur. Yapılamayan bir kontrol (okunamayan gönderen, yalnız görsel) varsa o yazılır. |
| Tıklama koruması | Riskli bağlantıya tıklayınca gerekçelerle birlikte bir uyarı penceresi açılır ("Geri dön" varsayılandır). E-postanın kendisi şüpheliyse "dikkat" seviyesindeki bağlantılar da durdurulur, değilse yalnızca işaretlenir. E-postanın içindeki formlar da korunur. Bu, uyarı yorgunluğunu önlemek içindir ve ayarlardan değiştirilebilir. İnceleme bitmeden tıklanan bağlantı kısa süre bekletilir; yerel sonuç temizse USOM yanıtı en çok 1 saniye beklenir. |
| Bağlantı metni aldatmacası | Ekranda bir adres gösterip başka bir adrese giden bağlantılar yakalanır. Bülten takip servisleri (Mailchimp, SendGrid vb.) yanlış alarm vermesin diye ayrıca ele alınır. |
| USOM | Alan adları T.C. Siber Güvenlik Başkanlığı'nın zararlı bağlantı listesinde sorgulanır. Yalnızca alan adı gönderilir ve ayarlardan kapatılabilir. |
| Yanlış alarm kontrolü | "Bu alan adına güveniyorum" ile kendi listenizi tutarsınız. vercel.app gibi herkesin sayfa açabildiği yerlerde güven yalnız o sayfanın adresini kapsar. Bu liste yalnızca sizin tarayıcınızda saklanır. USOM kaydı ve bağlantı metni aldatmacası bu listeyle susturulamaz. |
| Arıza bildirimi | Gmail ya da Outlook sayfa yapısını değiştirir ve e-postalar bulunamazsa sayfanın köşesinde yazar. |
| Elle inceleme | Araç çubuğundaki simgeden SMS, WhatsApp mesajı ya da bağlantı yapıştırıp inceleyebilirsiniz. |

## Yapay zekâ: üç seçenek

| Seçenek | Metin nereye gider? | Gereken |
| --- | --- | --- |
| **Kapalı** (varsayılan) | Hiçbir yere. Yalnızca kural motoru çalışır. | — |
| **Chrome yerleşik AI** (Gemini Nano) | Hiçbir yere. Model cihazınızda çalışır. | Masaüstü Chrome, yeterli RAM/GPU ve disk. Model ilk kullanımda bir kez indirilir. |
| **Kendi Gemini anahtarınız** | Kişisel veriler maskelendikten sonra **sizin anahtarınızla** doğrudan Google'a gider. | [Google AI Studio](https://aistudio.google.com/) anahtarı |

Projenin bir sunucusu ya da ortak bir API anahtarı **yoktur**. Herkes kendi anahtarını kullanır, böylece kota ve maliyet tek bir kişide toplanmaz. Ücretsiz Gemini katmanında Google gönderilen içeriği ürün geliştirmede kullanabilir. Hassas iş e-postalarında AI'ı kapalı tutun ya da Chrome yerleşik AI'ı seçin. Ayrıntılar: [PRIVACY.md](PRIVACY.md).

## Web uygulamasını çalıştırma

```bash
# Node.js 24 gerekir
npm ci
npm run dev            # http://localhost:3000
```

Yapay zekâ isteğe bağlıdır. Kullanmak isterseniz proje kökünde `.env.local` dosyası oluşturun (bu dosya git'e girmez):

```env
GEMINI_API_KEY=kendi_anahtariniz
```

Anahtar tanımlanmazsa uygulama yalnızca kural motoruyla çalışır. Uygulamayı Vercel ya da herhangi bir Node.js sunucusuna kurabilirsiniz. Kendi kurulumunuzun işletmesi ve verileri sizin sorumluluğunuzdadır.

## Mimari (kısa)

```
lib/                 ← ortak analiz motoru (web uygulaması + eklenti aynı kodu kullanır)
  analyzers/         URL/alan adı, homoglif, metin kalıpları, gönderen, USOM, yönlendirme…
  ai/shared.ts       SDK'sız AI katmanı: istem, şema, halüsinasyon filtresi
  ai/gemini.ts       sunucu tarafı Gemini SDK çağrısı (yalnızca web uygulaması)
  pipeline.ts        tüm aşamaları birleştiren hat; ağ aşamaları ve AI dışarıdan verilebilir
  scoring.ts         noisy-OR risk puanı
app/, components/    Next.js web arayüzü
extension/           Chrome eklentisi (MV3)
  src/engine.ts      motorun e-posta bağlamında kullanımı + bağlantı kararları
  src/shims/         node:url vb. için tarayıcı karşılıkları
  build.mjs          rolldown ile paketleme
```

Eklentide, şüpheli adrese bağlanmayı gerektiren aşamalar (yönlendirme takibi, alan adı yaşı, hedef sayfa incelemesi) **kapalıdır**. E-posta okunurken kullanıcının haberi olmadan şüpheli sunuculara istek atılmaz. Ayrıntılı tasarım: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Ölçüm

Kural motorunun AI ve ağ kapalıyken ölçülen sonuçları (ayrıntı ve yöntem: [docs/EVAL.md](docs/EVAL.md)):

| Set | Oltalama yakalama | Zararsız mesajda yanlış alarm |
| --- | --- | --- |
| Bağımsız set (62 vaka, hiç ayar yapılmadı; 22'si aşağıdaki gri vakalar) | 24/25 = %96 | 0/15 = %0 |
| Kırmızı takım 2. tur (270 vaka, düzeltme öncesi) | 112/135 = %83 | 5/54 = %9,3 |

Bağımsız setin 22 gri vakası (kararı insana bağlı mesajlar) tabloya girmez: zararsız 12'sinin hiçbiri yüksek risk almadı, riskli 10'unun 2'si düşük kaldı.

Aralık 2026 ölçümleri:

| Set | Yakalama | Yanlış alarm / uyarı |
| --- | --- | --- |
| Projedeki 700 mesaj, e-posta olarak (`npm run olc`) | 385/419 = %91,9 | 4/281 = %1,4 |
| phishing_pot örneklemi (2.142 gerçek saldırı, çoğu yabancı dilde; [nasıl tekrarlanır](CONTRIBUTING.md#açık-saldırı-setiyle-ölçüm)) | 1.507/2.142 = %70,4 | – |
| Bağımsız Türkçe set, kör ölçüm (40 tuzak, 40 meşru; set henüz yayımlanmadı, [kurallar](tests/eval/bagimsiz/README.md)) | 8/40 = %20 | 0/40 |
| Bir geliştiricinin gerçek kutusu (14.946 e-posta) | – | %8,0 uyarı aldı (0.2.4'te %15,0) |

İlk iki satırdaki setler kural geliştirirken de kullanıldı. phishing_pot'un hiç bakılmayan bir diliminde sonuç aynıydı (1.508/2.144). Gerçek kutudaki 0.2.4 uyarılarından seçilen 60 iletiyi iki yapay zekâ modeli ayrı ayrı inceledi ve hepsini meşru buldu: uyarıların neredeyse tamamı yanlış alarmdı. Bağımsız Türkçe setteki kurumlar kurgusaldır, yani en güçlü yanımız olan gerçek kurum taklidini tanıma orada sınanmaz. İlk tablodaki sayılar sentetik ve derlenmiş vakalara dayanır. Gerçek dünyadaki başarım farklı olabilir. Kaçırılan oltalama ve yanlış alarm bildirimleri ölçümü iyileştirmenin en değerli yoludur (aşağıya bakın).

## Katkı

Kod bilmeden de katkı verebilirsiniz:

- **Kaçırılan oltalama** ya da **yanlış alarm** bildirin (issue şablonları hazır). Kişisel verileri karartmayı unutmayın.
- **Kendi kutunuzda ölçüm**: `npm run kutu` posta dosyanızı internete çıkmadan inceler; yalnız toplam sayıları paylaşın.
- **Kurum listesi**: resmi alan adı ve kanal bilgisi eksik banka, kargo firması, üniversite ya da kamu kurumlarını [lib/data/brandsExtra.ts](lib/data/brandsExtra.ts) dosyasına ekleyin.

Zorluk derecesine göre açık işler: [docs/ROADMAP.md](docs/ROADMAP.md). Geliştirme akışı, testler ve kurallar: [CONTRIBUTING.md](CONTRIBUTING.md). Güvenlik açığı bildirimi: [SECURITY.md](SECURITY.md).

```bash
npm test                 # 1.000+ test
npm run test:ext-parity  # tüm testler eklentinin tarayıcı karşılıklarıyla
npm run ext:build
```

## Sınırlamalar

- Otomatik hiçbir araç %100 doğruluk sağlayamaz. Listede olmayan kurumlar, çok yeni kalıplar ve kusursuz kurumsal dille yazılmış, bağlantısız mesajlar düşük puan alabilir.
- E-postanın üstünde uyarı olmaması ya da "Belirgin risk işareti bulunamadı" yazması **güvenli** demek değildir.
- Eklenti yalnızca tarayıcıdaki Gmail ve Outlook web arayüzlerinde çalışır. Masaüstü ve mobil e-posta uygulamalarındaki ve telefondaki SMS'leri göremez (bunlar için açılır pencereye yapıştırabilir ya da web uygulamasını kullanabilirsiniz).
- Gmail ve Outlook sayfa yapılarını değiştirirse eklentinin e-posta bulma kısmı geçici olarak çalışmayabilir.
- Outlook'ta gönderen, sayfadaki "Ad <adres>" metninden okunur. Bulunamazsa gönderen taklidi kontrol edilmez ve bant bunu yazar.
- Bir e-postada en fazla 200 bağlantı incelenir. Fazlası varsa bant bunu yazar ve incelenmeyen bağlantıya tıklanınca uyarır.
- Yalnız görselden oluşan e-postada bağlantılar incelenir, görseldeki yazı okunmaz. Bant bunu yazar.
- Eklentide yönlendirme zinciri takip edilmez. Kısaltılmış bağlantının (bit.ly vb.) son hedefi görülmez, yalnızca kısaltıcı kullanıldığı işaretlenir.
- Yapay zekâ çıktıları hatalı olabilir. Bu yüzden yapay zekâ tek başına riski yükseltemez ve kanıtsız alıntıları atılır.

## Lisans ve sorumluluk

[MIT](LICENSE). Yazılım "olduğu gibi", hiçbir garanti olmaksızın sunulur. Kendi kurulumunuzu (eklentiyi değiştirerek dağıtma, web uygulamasını sunucunuzda çalıştırma, kendi API anahtarınızı kullanma) işletmek ve ilgili mevzuata (ör. KVKK) uymak kurulumu yapanın sorumluluğundadır.

BaitLens; Google, Microsoft, USOM ya da adı geçen herhangi bir kurumla bağlantılı değildir. Kurum ve marka adları yalnızca taklitlerini tespit etmek amacıyla, tanımlayıcı olarak kullanılır. Logolar pakete dahil değildir.
