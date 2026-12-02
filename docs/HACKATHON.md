# BaitLens — Hackathon dönemi README (arşiv)

> Bu dosya GDG TOBB ETÜ Hackathon (29–30 Kasım 2026) teslimindeki README'nin arşividir; jüri demo anahtarları ve kriz görevleri o döneme aittir. Güncel proje açıklaması için kökteki [README.md](../README.md) dosyasına bakın.

**Sahte Kampanya ve Oltalama Dedektifi** (önceki çalışma adı: OltaDedektifi) — Şüpheli SMS, e-posta, bağlantı ve ekran görüntülerini tekil sinyaller ve vurgulanmış kanıtlarla inceleyen, şeffaf ve kanıta dayalı Türkçe oltalama analiz uygulaması.

## Proje Özeti

BaitLens (Bait = yem, Lens = mercek: "yemi mercekle incele"), kullanıcıların karşılaştığı şüpheli mesajları veya bağlantıları yalnızca "güvenli / tehlikeli" etiketiyle geçmek yerine **neden riskli olduğunu somut teknik kanıtlarıyla** gösterir. Next.js 16 App Router, TypeScript ve Tailwind CSS üzerine kurulu hibrit mimari; deterministik bir kural motorunu (URL/alan adı, yönlendirme zinciri, RDAP alan adı yaşı, Türkçe sosyal mühendislik kalıpları ve EXIF meta veri incelemesi) isteğe bağlı Gemini yapay zekâ katmanıyla birleştirir.

## Canlı Demo

**https://baitlens.vercel.app**

Eski adres `https://oltadedektifi.vercel.app` aynı siteyi göstermeye devam eder.

## Özellikler

Proje, senaryodaki 5 temel gereksinimi doğrudan karşılayacak biçimde tasarlanmıştır:

1. **Çok Modlu Giriş (`InputPanel` + `/api/analyze` + `/batch`):**
   - Tek ekranda **Metin**, **Bağlantı (URL)** ve **Ekran Görüntüsü** (sürükle-bırak veya `Ctrl+V` yapıştırma) sekmeleri aynı anda veya ayrı ayrı kullanılabilir.
   - `/batch` sayfası üzerinden en fazla 50 öğelik toplu analiz: JSON, satır satır veya CSV dosyası (bkz. P-K9).
2. **Alan Adı, Typosquatting, Yönlendirme ve Ücretsiz Barındırma Analizi (`lib/analyzers/url.ts`, `redirect.ts`, `rdap.ts`, `brands.ts`):**
   - Unicode → ASCII homoglyph iskeleti (`homoglyph.ts`), Punycode (`xn--`) çözümü, Damerau-Levenshtein yazım yakınlığı (`levenshtein.ts`), alt alan adı gizleme, şüpheli TLD, IP adresi, `@` hilesi ve RDAP alan adı yaşı kontrolü.
   - Kısaltılmış veya zincirleme bağlantılar için SSRF korumalı yönlendirme takibi.
   - `forms.gle`, `docs.google.com/forms`, `sites.google.com`, `web.app`, `vercel.app` gibi kötüye kullanılabilen ücretsiz barındırma/kullanıcı içeriği platformlarının tespiti (`domain.user_content_host`).
3. **Aciliyet, Ödül, Tehdit ve Hassas Veri Dili (`lib/analyzers/text.ts` + `lib/ai/gemini.ts`):**
   - Türkçe ve İngilizce aciliyet, korku/tehdit, gerçek dışı ödül/burs/%70+ indirim, küçük ödeme tuzağı ve şifre, kart, IBAN, OTP ve sağlama toplamı doğrulamalı T.C. kimlik numarası talepleri metin içindeki tam karakter aralıklarıyla (`TextSpan`) işaretlenir.
   - Gemini açıksa bağlamsal ikna taktikleri de birebir alıntı kanıtıyla raporlanır.
4. **Görsel, Logo Tutarlılığı ve EXIF İncelemesi (`exifr` + `exifSignals.ts` + Gemini Vision / `tesseract.js`):**
   - Ekran görüntülerindeki EXIF meta verileri tarayıcıda çıkarılır ve Photoshop/Canva gibi düzenleme yazılımı izleri işaretlenir.
   - Gemini Vision görseldeki metni (OCR) ve logo/marka/tasarım tutarsızlıklarını analiz eder; AI kapalıyken tarayıcıda `tesseract.js` yerel OCR yedeği çalışır.
5. **Resmi Kaynak Doğrulaması, Güvenlik Karnesi ve Hazır Senaryolar (`officialSource.ts`, `scoring.ts`, `ReportCard.tsx`, `samples.ts`):**
   - Metinde adı geçen banka, kargo, kamu kurumu veya üniversitenin resmi alan adlarıyla bağlantıların uyuşup uyuşmadığı denetlenir.
   - Sonuçlar; 0–100 risk göstergesi, kategori dağılımı, tıklanabilir metin vurguları, kırmızı bayrak listesi, alan adı özeti ve somut korunma önerileriyle **Güvenlik Karnesi** olarak sunulur.
6. **Tehdit İstihbaratı ve Hedef Sayfa İncelemesi (`usom.ts`, `crt.ts`, `landing.ts`, `qr.ts`, `intent.ts`):**
   - **USOM** (T.C. Siber Güvenlik Başkanlığı resmi kara listesi) sorgusu: birebir host/üst alan/URL eşleşmesi → `threat_intel.usom` (kritik); listede olmamak bilgi notu olarak raporlanır.
   - **Sertifika yaşı yedeği:** RDAP yaş veremezse (ör. `.tr`) crt.sh sertifika şeffaflığından ilk sertifika tarihi alan adı yaşı vekili olarak kullanılır (`domain.young`).
   - **Hedef sayfa incelemesi (PhishIntention):** resmi olmayan hedef sayfa yalnızca **metin olarak** çekilir (hiçbir kod çalıştırılmaz); şifre/kart/TCKN giriş alanları, harici alana giden form, başlıkta marka taklidi, meta refresh ve gizlenmiş JavaScript kalıpları denetlenir.
   - **QR kod güvenli çözme:** QR tarayıcıda pikselden çözülür; içerik düz metin gösterilir, bağlantı tıklanmaz/otomatik açılmaz; QR kaynaklı URL'ler sunucudan ziyaret edilmez, tehlikeli şemalar (`javascript:`, `data:`) ve Wi-Fi şifre içeriği maskelenerek uyarılır.
   - **Eylem kartı:** raporun tepesinde tek, net, aktif öneri; resmi site bağlantısı yalnızca küratörlü marka listesinden verilir.

7. **Kullanıcı deneyimi ve erişim:**
   - **Türkçe / İngilizce:** üst menüdeki TR/EN seçicisiyle arayüzün tamamı ve rapor metinleri (karar, özet, kırmızı bayraklar, öneriler, güven kartları) İngilizce üretilir; skor ve tespit iki dilde birebir aynıdır. Tarayıcı dili İngilizce olan ziyaretçiye site otomatik İngilizce açılır. Tespit kuralları Türkçe ve İngilizce oltalama kalıplarını birlikte kapsar.
   - **Koyu / açık tema:** sistem / açık / koyu; tüm metin–zemin çiftleri WCAG AA kontrastında.
   - **Demo senaryoları paneli:** analiz alanının altında üç hazır senaryo (zamanla değişen site, güvenilir platformda sahte kampanya, yapay zekâ servisi çöktüğünde); her biri tek tıkla çalışır.
   - **"Ailene gönder":** sonuç, sunucuda hiçbir şey saklamadan, yalnız özet içeren bir bağlantıyla (`/r#…`) ya da WhatsApp'la paylaşılır; mesaj metni, tam URL ve kişisel veri bağlantıya girmez.
   - **"Sahte mi, gerçek mi?" eğitim oyunu (`/egitim`):** 14 kurgusal mesaj; her cevaptan sonra ipuçları ve "Dedektif ne diyor?" ile motorun kararı yan yana gösterilir.
   - **Telefona kurulabilir uygulama (PWA):** tarayıcı menüsünden "Ana ekrana ekle" ile kurulduğunda telefonun paylaşım menüsünden şüpheli SMS doğrudan BaitLens'e gönderilebilir.

## Mimari

Sunucu tarafı analiz hattı (`lib/pipeline.ts`) şu adımları sırayla çalıştırır:

1. `lib/analyzers/extract.ts` — Metinden URL, e-posta, telefon ve TR IBAN çıkarımı.
2. `lib/analyzers/url.ts` — `tldts` ayrıştırma, homoglyph iskeleti, Damerau-Levenshtein marka mesafesi, kullanıcı içeriği platformları, alt alan adı ve anahtar kelime kontrolleri.
3. `lib/analyzers/redirect.ts` — SSRF korumalı manuel yönlendirme takibi (maks. 5 adım, 3 sn zaman aşımı).
4. `lib/analyzers/rdap.ts` — Resmi olmayan alan adları için `rdap.org` üzerinden alan adı yaşı sorgusu (2,5 sn zaman aşımı).
5. `lib/analyzers/text.ts` — Türkçe + İngilizce regex kuralları ve konum (`TextSpan`) çıkarımı.
6. `lib/ai/gemini.ts` — (AI açıksa) Gemini yapılandırılmış JSON çıktısı, OCR, görsel tutarsızlıklar ve halüsinasyon filtresi.
7. `lib/analyzers/officialSource.ts` — İddia edilen marka ile tespit edilen alan adlarının karşılaştırılması.
8. `lib/scoring.ts` & `lib/advice.ts` — Noisy-OR risk birleştirme, kategori skorları, özet ve korunma önerileri.

Ayrıntılı tasarım sözleşmesi için: [ARCHITECTURE.md](ARCHITECTURE.md)

## Skorlama

> **Not:** Skor bir olasılık değildir: **risk skoru (0–100), kalibre bir olasılık
> değildir** — bulguların ağırlığı ve yoğunluğu hakkında karşılaştırılabilir bir derece
> verir; "%XX olasılıkla oltalama" şeklinde okunmamalıdır. Arayüzde bu nedenle
> `NN / 100` biçiminde gösterilir.

- **Formül (gruplu noisy-OR):** Sinyaller önce **bağımlı kanıt gruplarına** toplanır
  (marka taklidi, niyet, hassas veri talebi, baskı dili, altyapı, tehdit istihbaratı ve
  yapay zekâ); aynı olguyu farklı açılardan raporlayan sinyallerin bağımsız sanılıp
  birleştirilmesi kanıt sayısını yapay biçimde şişirir. Grup skoru "en güçlü sinyal +
  diğerlerinden küçük katkı" formülüyle hesaplanır:

  `g_grup = 1 − (1 − max(wᵢ)) · Π(1 − 0.25 · w_diğer)`

  Ardından gruplar bağımsız noisy-OR ile birleşir:

  `Risk = 100 × (1 − Π(1 − g_grup))`

- **AI Ağırlık Sınırı (`AI_WEIGHT_CAP = 0.35`, grup düzeyi):** AI kaynaklı **tüm sinyaller
  tek grupta** toplanır ve bu grubun toplam katkısı `0.35` ile sınırlıdır; bu nedenle
  yalnızca AI yorumu tek başına "Yüksek Risk" (`≥ 70`) üretemez. Yalnızca yapay zekânın
  kendi OCR çıktısında bulunup kullanıcı metninde bulunmayan alıntılara dayanan AI
  sinyallerinin ağırlığı ayrıca yarıya düşürülür (görsel kaynaklı öz-doğrulama zafiyeti).
- **AI Teyit Kuralı (`AI_UNCORROBORATED_CAP = 0.2`):** Kural motoru tek başına Şüpheli eşiğine ulaşmıyorsa (somut kanıt yok/zayıf) AI grubunun tavanı 0.2'ye iner: yalnızca AI şüphesi sıradan bilgilendirme maillerini (fatura, başvuru, "şifreniz değiştirildi" bildirimi) Şüpheli banda taşıyamaz; raporda "Yapay zekâ şüphesi kural kanıtıyla desteklenmedi" bilgi notu görünür. Kanıt güçlüyse AI katkısı aynen (0.35) kalır. Ayrıca "oturum/giriş bilgisi" ifadesi, metinde açık şifre/kod talebi ve bağlantı yoksa zayıf işaret (0.25) sayılır. Canlı ölçüm (AI açık): fatura 28→20, başvuru 30→20, şifre değişti 30→20 (Düşük); "bakım sonrası oturum doğrulayın" 74→40 (Şüpheli); oltalama örnekleri ve eval metrikleri değişmedi.
- **Halüsinasyon Filtresi:** Gemini'nin ürettiği her taktikteki `quote` alanı, modele gönderilen metin (kişisel verileri maskeli) ve modelin kendi OCR çıktısı içinde (büyük/küçük harf ve boşluk normalizasyonu sonrasında) birebir geçmiyorsa sinyal rapordan atılır. Maskeli metinden gelen ancak orijinal metne eşlenemeyen (maske etiketi içeren) alıntılar sinyal olarak korunur ama kanıt aralığı (`span`) olmadan raporlanır. AI'nın ürettiği öneriler ve genel değerlendirme metni rapora aynen aktarılmaz; öneriler yalnızca kural tabanlı üreticiden gelir (prompt enjeksiyonu savunması).
- **Resmi Alan Adı Dengesi (`OFFICIAL_DOMAIN_FACTOR = 0.5`):** Tüm bağlantılar doğrulanmış resmi kurum alan adlarına çıkıyorsa (kullanıcı içeriği platformları hariç) ve hassas veri talebi yoksa risk puanı `0.5` çarpanıyla dengelenir.
- **Varsayılan Bantlar:** `< 30` Düşük Risk · `30–69` Şüpheli · `≥ 70` Yüksek Risk (`lib/config.ts`).

## Ölçüm

> **Uyarı:** Aşağıdaki tablo bir **geliştirme seti** sonucudur: 60 vaka, kurallara
> bakılarak derlenmiştir; motorun genelleme yeteneğinin kanıtı değildir. Bağımsız,
> bilerek zorlayıcı bir denetçi setinde (133 vaka: 83 oltalama / 50 meşru) düzeltmeler
> öncesi duyarlılık %88,0 (Wilson %95 GA: %79,2–%93,3) ve yanlış alarm %34,0 (GA:
> %22,4–%47,8) ölçülmüştür — ayrıntı ve düzeltilen bulgular için: [EVAL.md](EVAL.md).

60 sentetik ama gerçekçi Türkçe vaka (30 oltalama + 30 meşru) üzerinde, **ağ ve yapay zekâ kapalı** iken kural motorunun alt sınırı ölçülür (`npx vitest run tests/eval.test.ts`):

| Eşik | TP | FP | TN | FN | Duyarlılık | Kesinlik | Yanlış alarm | Doğruluk |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A (`band !== 'low'`, ≥ 30) | 30 | 0 | 30 | 0 | %100,0 | %100,0 | %0,0 | %100,0 |
| B (skor ≥ 70) | 29 | 0 | 30 | 1 | %96,7 | %100,0 | %0,0 | %98,3 |

### Bağımsız set ve kırmızı takım (30.11.2026, AI kapalı)

| Set | Ne? | Oltalama yakalama | Oltalama yüksek | Zararsız yanlış alarm |
| --- | --- | --- | --- | --- |
| **Bağımsız (held-out), 62 vaka** | Haber ve kurum uyarılarından derlenen kalıplar; **hiç ayar yapılmadı** (`tests/eval/heldout.ts`) | **24/25 = %96** | %56 | **0/15 = %0** (gri-meşru yüksek 0/12; gri-riskli düşük 3/10) |
| Kırmızı takım 1. tur, 8 alan, 234 vaka | Ayarlama seti (kurallar buna göre düzeltildi) | 141/142 = %99,3 | %81,7 | 0/92 = %0 |
| Kırmızı takım 2. tur, 9 yeni alan, 270 vaka | Bariz / orta / ince zorluk dengeli; **düzeltme öncesi** ölçüm | 112/135 = %83,0 | — | 5/54 = %9,3 |
| Gerçek dünya TR / EN denge setleri | Ayarlama seti | %100 / %100 | %90 / %83 | %2,9 / %0 |

Bağımsız setteki tek kaçak ve 2. turdaki ince oltalamalar, kural motorunun bilinen sınırlarıdır: kusursuz kurumsal dille yazılmış, bağlantısız ve somut veri talebi içermeyen mesajlar. Bu durumda yapay zekâ katmanı ek sinyal üretir. Yalnız AI kanıtı riski tek başına yükseltemez; teyit kuralı bunu bilerek sınırlar.

> **Not:** Bu sayılar kural motorunun **alt sınırını** ölçer — ağ kaynakları (USOM, RDAP/crt.sh yaş, hedef sayfa incelemesi) ve Gemini dil/görsel katmanı kapalıdır; gerçek koşulda tespit daha da güçlenir. Yöntem, bağımsız QA seti, karşılaştırmalı tablolar ve hatalı sınıflama analizleri için: [EVAL.md](EVAL.md)

## Bilimsel Dayanak

Motorun tasarımı, akademik literatürdeki benzer sistemlere dayanır (`docs/LITERATURE.md`):

- **Phishpedia** (USENIX Security 2021): ekran görüntüsünden marka tanıyıp markanın resmi alan adıyla karşılaştırma ("reference-based" tespit) — `brands.ts` + resmi alan adı denetiminin temeli. [Makale](https://www.usenix.org/conference/usenixsecurity21/presentation/lin)
- **PhishIntention** (USENIX Security 2022): yalnızca marka taklidi değil, **kimlik bilgisi toplama niyeti** (şifre/kart formu) da aramak yanlış pozitifleri düşürür — bileşik `intent.credential_harvest` sinyali ve hedef sayfa HTML incelemesi. [Makale](https://gangw.cs.illinois.edu/class/cs562/papers/PhishIntention-sec22.pdf)
- **Uyarı tasarımı çalışmaları** (Egelman vd., CHI 2008; "How Johnny Experiences Phishing Warnings"; 16 yıllık derleme): pasif uyarılar işe yaramaz; kullanıcı uyarıya **inmalı** ve net bir eylem görmelidir — raporun tepesindeki tek aktif eylem kartı ve birebir alıntı kanıtları. [Makale](https://css.csail.mit.edu/6.566/2018/readings/youve-been-warned.pdf)
- **Certificate Transparency ile oltalama tespiti** (Drichel vd., 2021 — "Finding Phish in a Haystack", arXiv:2106.12343): oltalama alan adları kara listeye girmeden önce TLS sertifikası alır; sertifika yaşı güçlü sinyaldir — crt.sh sertifika yaşı yedeği (`lib/analyzers/crt.ts`). [Makale](https://ar5iv.labs.arxiv.org/html/2106.12343)
- **Phish-Hook** (Fasllija vd., 2019): sertifika şeffaflığı günlüklerinden oltalama alan adı avı; yukarıdaki CT yaklaşımının pratik uygulaması. [Makale (PDF)](https://pure.tugraz.at/ws/portalfiles/portal/25394076/156259641564590.pdf)
- **USOM — Türkiye'nin resmi kara listesi** (T.C. Siber Güvenlik Başkanlığı): anahtarsız resmi tehdit istihbaratı; birebir host/üst alan/URL eşleşmesi ile sorgulanır (`lib/analyzers/usom.ts`). [Liste](https://www.usom.gov.tr/url-list.txt) · [GitHub aynası](https://www.github.com/elliotwutingfeng/USOM-Blocklists)

## Demo Anahtarları (Jüri İçin)

- **Demo senaryoları paneli:** Ana sayfada analiz alanının hemen altında üç hazır senaryo vardır; her satırda ilgili krizin etiketi yazar:
  - **Zamanla değişen site (Kriz 1):** süre seç → *Demo bağlantısı oluştur* → *Analiz Et* → süre dolunca *Yeniden tara*.
  - **Güvenilir platformda sahte kampanya (Kriz 2):** *Demo sayfasını analiz et* veya *Drive bağlantılı mesaj*.
  - **Yapay zekâ servisi çöktüğünde (Kriz 3):** *Çökmeyi taklit et* veya *Kota dolmasını taklit et*.
- **AI kapalı anahtarı (Kriz 3 demo şartı):** *Analiz Et* düğmesinin hemen yanındaki **"Yapay zekâ analizi Açık/Kapalı"** anahtarı her zaman görünür. Adres çubuğuna `?ai=off` eklenirse yapay zekâ kilitli kapalı, `?ai=fail` eklenirse her analiz çökme taklidiyle çalışır.
- **Hazır örnek butonları:** *Örnek dene* çipleri tek tıkla veri yükler: sahte kargo SMS'i, sahte burs duyurusu, banka taklidi e-posta, resmi site kontrolü.
- **Toplu analiz (`/batch`, P-K9):** *Örnek CSV indir* → dosyayı *CSV Dosyası* sekmesine sürükle → *Toplu Analizi Başlat*. Ekranda ilerleme çubuğu, kalan süre ve satır satır durum görünür. Sonuçlar CSV/JSON olarak indirilebilir.
- **Homoglif / Punycode (P-K4):** *Bağlantı* sekmesine `https://gаrantibbva.com.tr` girin (ilk "а" Kiril harfi) → raporda "Homoglif / Punycode analizi" kutusu çıkar.
- **Dil ve tema:** üst menüdeki **TR/EN** düğmesi arayüzü ve raporu İngilizceye çevirir; tema düğmesi sistem → açık → koyu sırasıyla değişir.
- **Ayarlar çekmecesi:** risk eşikleri, yönlendirme takibi ve "Alan adı / içerik ayrımı" anahtarı (kapalıyken eski tek-skor görünümü).
- **Eğitim ve paylaşım:** `/egitim` "Sahte mi, gerçek mi?" oyunu; raporda **Ailene gönder** düğmesi.
- **Geçmiş (`/history`):** taramalar URL'ye göre gruplanır; değişen URL'lerde "Değişti" rozeti ve *Yeniden tara* düğmesi bulunur.

## Kurulum

```bash
npm i
```

İsteğe bağlı olarak proje kökünde (`.env.local`) Gemini API anahtarını tanımlayın (tanımlanmazsa sistem yalnızca kural motoruyla çalışmaya devam eder):

```env
GEMINI_API_KEY=your_api_key_here
# Opsiyonel: varsayılan gemini-3.5-flash-lite
GEMINI_MODEL=gemini-3.5-flash-lite
```

Gemini istekleri **model zinciriyle** çalışır: önce en hızlı model
(`gemini-3.5-flash-lite`) denenir; 404/503/429/500 gibi kalıcı olmayan
hatalarda zincirdeki sonraki modellere (`gemini-3.8-flash`,
`gemini-3.6-flash`) geçilir. `GEMINI_MODEL` tanımlanırsa zincirin başına
eklenir. Tüm zincir tek bir zaman aşımı bütçesiyle (`LIMITS.aiTimeoutMs`)
sınırlandırılır.

Geliştirme sunucusunu ve testleri çalıştırın:

```bash
npm run dev
npm test
```

## Kriz Çözümü

### Kriz 1
- **Ne istendi:** Her analiz raporu zaman damgasıyla kaydedilsin; aynı URL için "Yeniden tara" olsun; önceki taramaya göre içerik/risk değişim uyarısı görünsün. Kabul: aynı URL iki kez tarandığında iki zaman damgası ve iki tarama arasındaki fark arayüzde açıkça görünür.
- **Nasıl çözdük:**
  - **Sunucu — sayfa parmak izi (`UrlFinding.fingerprint`):** Hedef sayfa çekilirken `PageFingerprint` üretilir (`lib/analyzers/landing.ts`): son URL, HTTP durumu, başlık, `contentHash` (görünür metin — script/style/tag'ler atılmış, boşluk normalize — + şifre/kart/TCKN alan sayıları + form hedefleri birleşiminin SHA-256 ilk 16 hex'i), alan sayıları, form hedefleri, meta-refresh, ilk 300 karakterlik metin örneği ve `fetchedAt`. Yönlendirme takibi açıksa **resmi alan adlarındaki birincil URL'ler için de** çıkarılır (yalnızca değişim takibi; resmi sayfadan sinyal üretilmez).
  - **Sunucu — sayfa metni analizi:** Hedef sayfanın görünür metni (ilk ~3000 karakter) kural motorundan (`analyzeText`) geçirilir; çıkan dil/hassas veri sinyalleri o URL'nin sinyallerine eklenir (aynı id'ler, detail'e "(hedef sayfa içeriğinde)" notu, span'siz). Böylece zamanla temizden oltalamaya dönüşen sayfanın risk skoru da yükselir.
  - **Kendi demo alanımız (`baitlens.vercel.app`, eski `oltadedektifi.vercel.app`, `localhost`):** `lib/config.ts → OWN_HOSTS` — kullanıcı içeriği barındırma sinyali almaz (yanlış "şüpheli" başlangıç olmasın) ama resmi de sayılmaz.
  - **Tarama kimliği (`scanKey`):** Birincil URL'nin normalize anahtarı (küçük harf host, `www.` yok, sondaki `/` yok, yol+sorgu korunur, sorgu parametreleri sıralanır; tek kural kaynağı `lib/compare.ts → scanKeyFor`). Rapor ve geçmiş kayıtları bu anahtarla taşınır; eski kayıtlar (scanKey/fingerprint'siz) sorunsuz okunur.
  - **Geçmiş:** 30 → **50 rapor**; `/history` aynı `scanKey`'e sahip taramaları URL başına gruplar: tarama sayısı, son skor, son iki taramada skor/içerik değişimi varsa **"Değişti" rozeti** ve **"Yeniden tara"** düğmesi (ana sayfayı `/?yenidenTara=<scanKey>` ile açar; URL alanı doldurulur ve analiz otomatik başlar).
  - **Arayüz (fark kartı):** `lib/compare.ts` (saf `ScanDiff` hesabı: `scanKeyFor`/`primaryScanKey`/`findPreviousScan`/`scansForKey`/`diffReports`: skor/bant yönü, eklenen/kalkan sinyaller, parmak izi alan farkları, seviye + başlık), `components/ScanChangeAlert.tsx` (raporun tepesinde seviye renkli uyarı + önce/sonra tablosu + iki zaman damgası + geçen süre) ve `components/ScanTimeline.tsx` (bu URL'nin tüm taramaları + kendi "Yeniden tara" düğmesi) ana sayfaya entegre: rapor geldikten sonra geçmişe eklenir, önceki tarama `findPreviousScan` ile bulunur; fark kartı `ReportCard`'ın üstünde, zaman çizelgesi altında gösterir (kendi taraması "(bu tarama)" etiketiyle listelenir). `/history` sayfasında bir rapor açıldığında aynı anahtarın önceki taramasıyla fark kartı görünür. "Yeniden tara" düğmeleri son analiz isteğini (görsel dahil) aynen tekrar POST eder.
- **Demo anahtarı (K8):**
  1. Ana sayfadaki **"Kriz demosu: zamanla değişen site"** kutusundan değişim süresini seçin (10/20/60 sn) ve **"Demo bağlantısı oluştur"** deyin — `/demo/degisen-site?baslangic=<epoch-ms>&sure=<sn>` bağlantısı URL alanına yazılır.
  2. **Analiz Et** deyin: sayfa o anda temiz bir "Kış Kampüs Festivali" duyurusudur (şifre/kart alanı yok, dış form yok) → düşük risk.
  3. Sürenin dolmasını bekleyin ve giriş panelindeki **"Yeniden tara"** düğmesine deyin: aynı istek (aynı URL) tekrar analiz edilir.
  4. Bu kez sunucu aynı adreste kurgusal **"Örnek Bank (kurgusal) — Hesap Doğrulama"** tuzağını görür (şifre + kart + CVV alanları, dışa giden form, aciliyet dili) → skor yükselir; raporun tepesinde **değişim uyarısı kartı** (önce/sonra tablosu, iki zaman damgası) ve **tarama zaman çizelgesi** görünür. `/history` sayfasında bu URL için **"Değişti"** rozeti ve tarama sayısı görünür.
  - Güvenlik: Form `onSubmit` engelli ve tüm alanlar `disabled` — **hiçbir veri gönderilmez**; sayfada büyük "EĞİTİM DEMOSU — gerçek değildir, veri toplanmaz" bandı ve `noindex,nofollow` meta etiketi vardır; gerçek kurum adı/logosu kullanılmaz. Demo sayfası her istekte **sunucuda** yeniden render edilir (`connection()`), yani tarayıcıda zaman oyunu yapmaz.
- **Değişen dosyalar:** `lib/types.ts` (`PageFingerprint`, `ScanChange`, `ScanDiff`, `UrlFinding.fingerprint?`, `AnalysisReport.scanKey?`, `LandingInfo.visibleText?`), `lib/analyzers/landing.ts` (görünür metin + parmak izi üretimi), `lib/pipeline.ts` (resmi alanlarda da parmak izi, sayfa metni sinyalleri, `report.scanKey`), `lib/config.ts` (`OWN_HOSTS`), `lib/analyzers/url.ts` (kendi alanlarımıza user-content istisnası), `lib/compare.ts` (tek kural kaynağı: `scanKeyFor` + `ScanDiff` hesabı; eski `lib/scanKey.ts` bu modülle birleştirilip kaldırıldı), `lib/history.ts`, `lib/clientConfig.ts` (50 rapor, `addHistory` scanKey), `lib/demo/demoPage.ts`, `app/demo/degisen-site/{page,TrapForm,loading}.tsx`, `components/AppShell.tsx` (/demo yalın mod), `components/InputPanel.tsx` (`prefill`, "Yeniden tara"), `app/page.tsx` (demo kutusu, `?yenidenTara=`, fark kartı + zaman çizelgesi entegrasyonu), `app/history/page.tsx` (gruplama + Değişti rozeti + Yeniden tara + açılan raporda fark kartı), `tests/crisis1.test.ts`, `tests/compare.test.ts`, `components/ScanChangeAlert.tsx`, `components/ScanTimeline.tsx`.

### Kriz 2
- **Ne istendi:** Sahte kampanyalar temiz, güvenilir görünen alan adlarında (Google Drive/Docs, Microsoft Forms, SharePoint, Dropbox, Canva, Notion, GitHub vb.) yayınlanıyor. Sistem yalnızca alan adına bakıp "güvenli" dememeli; **alan adı güveni** ile **içerik/sayfa riski** iki ayrı bileşen olarak analiz edilip raporda ayrı ayrı gösterilmeli. Kabul: temiz alan adı tek başına yüksek güven skoru üretmez ve iki bileşen analiz ekranında net biçimde ayrı görünür.
- **Nasıl çözdük:**
  - **Kod okumasıyla doğrulanan açıklar ve kapanışı:** (1) Resmi/bilinen-iyi alan adında `computeRisk` skoru ×0.5 ile indiriyordu (dil/baskı sinyalleri temiz alan adı yüzünden yarıya iniyordu); (2) resmi alan adındaki sayfa **hiç incelenmiyordu** (`fingerprintOnly: true`); (3) `drive.google.com/file/...`, `docs.google.com/document/...`, `forms.office.com`, `canva.com/design/...` gibi adresler platform "resmi alan adı" muamelesi görüyordu. Çözüm: bu platformlar artık `isOfficialDomain` için **false** döner → ×0.5 uygulanmaz ve sayfa **normal biçimde incelenir** (metin + form + parmak izi). Resmi **marka** alan adlarında (ör. `garantibbva.com.tr`) davranış değişmez: orası markanın kendi sitesi olduğundan hâlâ yalnız parmak izi alınır.
  - **Güvenilir platform listesi (`lib/data/brands.ts → TRUSTED_PLATFORM_HOSTS`):** host + isteğe bağlı yol öneki + platform görünen adı (`drive.google.com`, `docs.google.com`, `sites.google.com`, `forms.office.com`, `forms.microsoft.com`, `sway.office.com`, `*.sharepoint.com`, `onedrive.live.com`, `1drv.ms`, `dropbox.com`, `www.dropbox.com`, `canva.com/design`, `notion.so`, `github.com`, `gist.github.com`, `jotform.com`, `form.jotform.com`, `typeform.com`, `*.typeform.com`, `surveymonkey.com`, `airtable.com`, `wetransfer.com`, `we.tl`, `padlet.com`, `telegra.ph`, `medium.com`). Eşleştirme saf ve `www.` önekini katlar; `canva.com` yalnızca `/design` yolunda platformdur (ana sayfa resmi kalır). `USER_CONTENT_HOSTS` aynen korundu (ağırlıklar değişmedi; K7 gereği eski sonuçlar korunur).
  - **Ağırlığı 0 bilgi sinyali (`domain.trusted_platform`):** URL analizinde güvenilir platform bulunursa eklenir — "Güvenilir platform. İçerik üçüncü kişiye ait." Platform tek başına riski artırmaz (Drive bağlantısı tek başına şüpheli çıkmaz) ama güvenini de içeriğe devretmez. `UrlFinding.trustedPlatform` platform adını taşır.
  - **Saf modül `lib/trust.ts`:** `buildTrustBreakdown` iki bileşeni hesaplar. **Alan adı güveni** (0-100, yüksek = güvenilir; açıklanabilir toplamalı): taban 50, resmi marka/bilinen-iyi **ya da** güvenilir platform +25, HTTPS +5, alan adı yaşı > 1 yıl +10 / < 30 gün −25, USOM kontrol edilip temiz +10 (listeliyse skor 0'a sabitlenir), **eksi** olarak alan adı bileşeni sinyallerinin risk skoru × 0,8; seviye ≥70 yüksek / 40-69 orta / <40 düşük; URL yoksa `unknown`; platformda `publisherVerified: false` (yayıncı doğrulanamadı). **İçerik riski** (0-100, yüksek = riskli): içerik sinyalleri (`lang.*`, `sensitive.*`, `page.*`, `intent.*`, `text.*`, metadata/visual kategorisi, AI) ayrı bir `scoreSignals` turundan geçer; `analyzed=false` ise güven tavanı devreye girer. **`TrustBreakdown`**: `confidence` 'high' **yalnızca** alan adı güvenilir ∧ içerik incelendi ∧ içerik düşük; `platformAbuse` = alan adı güveni ≥ orta ∧ içerik riski ≥ şüpheli; `headline` tek cümlelik karar. İçerik incelenemediyse `confidence` en fazla 'limited' ve başlık: "Alan adı temiz görünüyor ama içerik doğrulanamadı; güvenli denemez."
  - **Skor birleşimi:** nihai `riskScore = max(eski kural skoru, içerik riski)` (`TRUST_SPLIT` bayrağı, `lib/config.ts`). Noisy-OR monotonluğu gereği eski skor, içerik alt kümesi skorunun üzerinde olduğundan **eski sonuçlar hiç değişmez** — yalnız ×0.5'in içeriği bastırdığı (platform istismarı) durumlar düzelir. Not: ×0.5 indirimi içerik riskinde yalnızca yayıncısı doğrulanmış resmi markanın **kendi** alan adında uygulanır; güvenilir platform/kullanıcı içeriğinde asla uygulanmaz (temiz alan adı içerik riskini düşüremez). Pipeline rapora opsiyonel `trust: TrustBreakdown` alanı ekler; eski geçmiş kayıtları okunur, `trust` yoksa istemci `lib/trust.ts` ile yeniden hesaplar.
  - **Arayüz (`components/TrustBreakdown.tsx`):** ReportCard'da RiskGauge'nin hemen altında yan yana iki kart (mobilde alt alta): **"Alan adı güveni NN/100"** (kalkan ikonu, seviye rozeti, madde madde faktör listesi +/−, platform adı + "yayıncı doğrulanamadı" notu) ve **"İçerik riski NN/100"** (bant rengi, incelenen kaynaklar: Mesaj metni / Hedef sayfa / Görsel, ilk 3 içerik sinyali + puan katkıları). Altında tek satır açıklama: "Nihai karar iki bileşenin birleşimidir; temiz alan adı içerik riskini düşürmez." `platformAbuse` durumunda kırmızı bant: **"Güvenilir platform istismarı şüphesi"**, `confidence=limited` durumunda sarı not: "İçerik incelenemedi; alan adı güveni tek başına güvenli olduğu anlamına gelmez." Geçmiş sayfası grup satırında ve toplu analiz tablosunda (mobil kartta da) **"Alan adı güveni NN/100"** ve **"İçerik riski NN/100"** rozetleri; toplu sonuç CSV'sine `alanAdiGuvensi` ve `icerikRiski` sütunları eklendi (JSON dışa aktarımı raporun `trust` alanını zaten taşır).
  - **Ayarlar:** "Alan adı / içerik ayrımı" anahtarı (varsayılan açık). Kapatılınca rapor eski tek-skor davranışıyla gösterilir (gauge, eski sinyal skorlamasından yeniden hesaplanır; ayrım kartları gizlenir) — jüriye önce/sonra karşılaştırması.
  - **Ölçüm:** Kriz 2 sonrası tests/eval metrikleri değişmedi: Eşik A (band ≠ low) 30 TP / 0 FP / 30 TN / 0 FN — duyarlılık %100, yanlış alarm %0; Eşik B (skor ≥ 70) 29 TP / 0 FP / 30 TN / 1 FN — duyarlılık %96,7. Resmi marka alan adlarında skorlar değişmedi (noisy-OR monotonluğu); o tarihteki 455 eski testin tamamı aynen geçti.
- **Demo anahtarı (K8):**
  1. Ana sayfadaki **"Kriz 2 demosu: güvenilir platform istismarı"** kutusunda iki düğme var:
     - **"Demo sayfasını analiz et"**: kendi alanımızda (`baitlens.vercel.app/demo/guvenilir-platform` — HTTPS, eski kayıt, USOM temiz, marka taklidi yok; yani gerçekten temiz bir alan adı) barındırılan kurgusal **"Örnek Market (kurgusal) — Yıl Sonu Kampanyası"** sayfası: %90 indirim, son 15 dakika, kart numarası + son kullanma + CVV + SMS kodu alanları (tümü `disabled`, gönderim engelli), "EĞİTİM DEMOSU" bandı, `noindex`. Canlıda ölçülen (30.11 07:40, AI kapalı, güncel sürüm): alan adı güveni **65/100 orta**, içerik riski **79/100**, nihai **79 Yüksek** + platform istismarı bandı; Drive bağlantılı mesaj: güven **63 orta** (platform, yayıncı bilinmiyor), içerik **77**, nihai **81 Yüksek**. İlk ölçüm (29.11 21:05): **alan adı güveni 65/100 — orta** (taban 50 + HTTPS 5 + USOM temiz 10; kendi alanımıza hiçbir bonus verilmez), **içerik riski 79/100 — yüksek** (hedef sayfa incelendi), nihai skor **79 — Yüksek Risk** ve **platform istismarı bandı** görünür. Yani alan adı temiz ve hiç kara listede değil, ama sonuç içerik yüzünden yüksek.
     - **"Drive bağlantılı sahte kampanya mesajı"**: kurgusal `https://drive.google.com/file/d/ornek-kampanya/view` bağlantısı + kart/SMS kodu talebi içeren örnek mesaj. Sayfa 404 olsa bile **içerik riski 77/100 (yüksek)**, **alan adı güveni 68/100 (orta; Google Drive platformu +25)** → iki bileşen ayrışır, platform istismarı bandı görünür. Drive bağlantısı mesajı "Google adına yazılmış" saymaz (platform URL'si marka iddiası olarak değerlendirilmez; `İddia edilen kurum` gösterilmez).
  2. Ayarlar'dan **"Alan adı / içerik ayrımı"** anahtarını kapatıp aynı analizi tekrarlayın: eski tek-skor davranışı (temiz alan adının içeriği yarıya indirmesi) görülür — önce/sonra karşılaştırması.
- **Değişen dosyalar:** `lib/config.ts` (`TRUST_SPLIT`, `domain.trusted_platform` ağırlığı — yalnızca ekleme), `lib/types.ts` (`TrustFactor`, `DomainTrust`, `ContentRisk`, `TrustBreakdown`, `UrlFinding.trustedPlatform?`, `AnalysisReport.trust?` — yalnızca ekleme), `lib/data/brands.ts` (`TRUSTED_PLATFORM_HOSTS`, `matchTrustedPlatformHost`), `lib/analyzers/url.ts` (`findTrustedPlatform`, `isOfficialDomain` platform istisnası, `domain.trusted_platform` sinyali, resmi marka bastırma), `lib/trust.ts` (yeni — saf), `lib/scoring.ts` (`bandForScore` dışa aktarımı), `lib/pipeline.ts` (güvenilir platform sayfalarının incelenmesi, nihai skor = max(eski, içerik), `report.trust`), `components/TrustBreakdown.tsx` (yeni), `components/ReportCard.tsx` (ayrım kartları + `trustSplit`), `components/SettingsDrawer.tsx` (anahtar), `lib/clientConfig.ts` (`trustSplit` ayarı), `app/page.tsx` (Kriz 2 demo kutusu), `app/demo/guvenilir-platform/page.tsx` (yeni), `lib/data/samples.ts` (Drive örnek mesajı), `app/history/page.tsx` (güven/risk rozetleri), `app/batch/page.tsx` (güven/risk sütunları + CSV), `tests/crisis2.test.ts` (yeni), `tests/qa_ui.test.ts` (CSV başlık sözleşmesi yeni sütunlarla güncellendi), `README.md`.

### Kriz 3
- **Ne istendi:** Yapay zekâ servisine erişim kesildiğinde ya da kota dolduğunda uygulama çökmemeli; kural tabanlı yedek analiz otomatik devreye girmeli ve kullanıcıya "AI analizi yapılamadı, kural tabanlı yedek analiz kullanıldı" uyarısı dürüstçe gösterilmeli. Demo şartı: arayüzde görünür bir "AI kapalı" anahtarı olmalı ve bu modda da rapor eksiksiz üretilmeli.
- **Nasıl çözdük:**
  - **Otomatik yedek (`lib/pipeline.ts`, `lib/aiFailure.ts`):** Kural motoru (alan adı, USOM, yönlendirme zinciri, hedef sayfa, Türkçe dil kalıpları) yapay zekâdan bağımsız olarak her istekte çalışır; yapay zekâ yalnızca ek sinyal katmanıdır. Gemini çağrısı hata verirse, zaman aşımına uğrarsa, kota dolarsa ya da yanıt bozuk gelirse istisna yakalanır, AI sonucu atılır ve rapor kural motoruyla eksiksiz üretilir. Hata sınıflandırılır (`quota` / `timeout` / `unavailable` / `no_key` / `invalid_response`) ve rapora `ai.fallback=true`, `failureKind`, Türkçe `failureMessage` yazılır; özet cümlesine "Yapay zekâ analizi yapılamadı; sonuç kural tabanlı yedek analizle üretildi." notu eklenir. AI sonucunun işlenmesi sırasındaki istisnalar (OCR'den URL çıkarımı, sinyal dönüşümü) da yedeğe düşer.
  - **Süre bütçesi:** AI zaman aşımı `min(22 sn, kalan global bütçe − 1,5 sn)`; kalan süre 3 sn'den azsa AI hiç denenmez ve `timeout` yedeği verilir. Böylece yavaş bir AI servisi isteği Vercel'in 60 sn sınırına taşıyamaz.
  - **Dürüst uyarı (`components/AiFallbackBanner.tsx`):** Yedek kullanıldığında raporun en üstünde, risk göstergesinden önce turuncu bant: **"AI analizi yapılamadı, kural tabanlı yedek analiz kullanıldı"**, altında nedeni ("Yapay zekâ servisinin ücretsiz kotası doldu" vb.), raporun hangi kontrollerle eksiksiz üretildiği ve "Yapay zekâ ile tekrar dene" düğmesi. Kullanıcı AI'yı kendisi kapattıysa bant yerine nötr "AI kapalı modu: yalnız kural tabanlı analiz kullanıldı (sizin seçiminiz)" satırı görünür; "çöktü" ile "kapattım" karıştırılmaz.
  - **Görünür AI anahtarı (`components/InputPanel.tsx`):** "Analiz Et" düğmesinin hemen yanında her zaman görünen "Yapay zekâ analizi: Açık/Kapalı" anahtarı (`role="switch"`, 44 px dokunma alanı); Ayarlar çekmecesindeki anahtarla aynı ayarı paylaşır. `?ai=off` ile kilitlenebilir.
  - **Görsel + yedek:** Görsel gönderildiğinde AI çökerse istemci, görseldeki yazıyı tarayıcıda yerel OCR (Tesseract) ile okuyup isteği otomatik tekrarlar; yedek bandı korunur.
  - **Toplu analiz:** Yedeğe düşen satırda "AI yedek: kural" rozeti; sonuç CSV'sinde AI sütunu `evet` / `hayır` / `yedek`; kota hatasında "AI kotası doldu; kalan bağlantılar kural tabanlı yedek analizle sürüyor" bildirimi ve kalan öğeler kural motoruyla devam eder.
  - **Doğrulama:** `options.simulateAiFailure` yalnız `'outage' | 'quota'` kabul eder (diğer değerler 400).
  - **Canlı ölçüm (29.11 23:32, sahte kargo SMS'i):** gerçek AI → 98 Yüksek (`ai.used=true`); çökme taklidi → 98 Yüksek + yedek bandı; kota taklidi → 98 Yüksek + yedek bandı; AI kapalı → 98 Yüksek. Yedek modunda rapor, AI kapalı rapor ile birebir aynı skoru ve sinyalleri verir (`tests/crisis3.test.ts` bunu sabitler).
- **Demo anahtarı (K8):**
  1. **Görünür "AI kapalı" anahtarı:** Ana sayfada "Analiz Et" düğmesinin yanındaki **"Yapay zekâ analizi"** anahtarını kapatın ve herhangi bir örneği analiz edin: rapor eksiksiz üretilir, altında "AI kapalı modu" satırı görünür.
  2. **Çökme taklidi:** Ana sayfadaki **"Kriz 3 demosu"** kutusunda **"AI çökmesini taklit et ve analiz et"** (ya da **"Kota dolmasını taklit et"**): Gemini hiç çağrılmadan servis çökmüş gibi davranılır; raporun en üstünde turuncu **"AI analizi yapılamadı, kural tabanlı yedek analiz kullanıldı"** bandı ve nedeni görünür; rapor eksiksizdir. **"Yapay zekâ ile tekrar dene"** aynı isteği gerçek AI ile tekrarlar.
  3. Adres çubuğuna `?ai=fail` eklenirse tüm analizler çökme taklidiyle gider (toplu analizde de).
- **Değişen dosyalar:** `lib/types.ts` (`AiFailureKind`, `ai.requested/fallback/failureKind/failureMessage`, `AnalyzeOptions.simulateAiFailure` — yalnızca ekleme), `lib/config.ts` (`LIMITS.aiMinRemainingMs`), `lib/aiFailure.ts` (yeni — sınıflandırma + Türkçe metinler), `lib/pipeline.ts` (yedek, simülasyon, süre bütçesi, özet notu), `app/api/analyze/route.ts` (`simulateAiFailure` ve `trustSplit` doğrulaması), `components/AiFallbackBanner.tsx` (yeni), `components/ReportCard.tsx` (bant + prop iletimi düzeltmesi), `components/InputPanel.tsx` (görünür anahtar, `?ai=fail`, görsel yedek OCR, demo düğmelerinde girdi sıfırlama), `components/SettingsDrawer.tsx`, `app/page.tsx` (Kriz 3 demo kutusu), `app/batch/page.tsx`, `tests/crisis3.test.ts` (17 test).

### Küçük kriz P-K4 (Homoglif / Punycode)
- **Ne istendi:** Genel typosquatting kontrolüne ek olarak punycode (`xn--`) kodlaması ve Kiril alfabesi benzeri homoglif karakterler içeren alan adlarının özel olarak tespit edilip raporlanması.
- **Nasıl çözdük:** Yeni `analyzeConfusables(host)` analizcisi (`lib/analyzers/homoglyph.ts`) her URL bulgusu için bir `ConfusableReport` üretir (`lib/types.ts`): alan adının Unicode biçimi ↔ punycode (xn--) biçimi, etiketlerde görülen alfabeler (Unicode blok aralıklarıyla: Latin, Türkçe Latin, Kiril, Yunan, Ermeni, Çeroki), aynı etikette Latin + başka alfabe karışımı (`mixedScript`), şüpheli karakter listesi (karakter, kod noktası, alfabe, benzediği harf) ve görsel iskelet. Türkçe karakterler (ç ğ ı İ ö ş ü) "Türkçe Latin" sayılır ve tek başına şüpheli değildir (meşru IDN). Yeni sinyaller: `domain.mixed_script` (ağırlık 0.7, taklit grubu — meşru sitelerde neredeyse hiç görülmez) ve mevcut `domain.punycode`'un bağlama göre ağırlığı: marka taklidi varken 0.6, marka eşleşmesi olmayan saf Kiril/Yunan/Ermeni alan adında 0.2, yalnızca Türkçe Latin karakterli meşru IDN'de 0.1 (bilgi sinyali). Meşru Türkçe IDN'ler (`türkiye.gov.tr`, `çiçeksepeti.com`) düşük bantta kalır. Arayüzde `components/ConfusableBox.tsx`, Alan Adı Özeti içinde Unicode ↔ punycode karşılaştırması, alfabe rozetleri (karışık alfabe kırmızı uyarı) ve şüpheli karakter tablosunu gösterir; ekran okuyucu için anlamlı özet metni içerir.
- **Demo anahtarı:** `https://gаrantibbva.com.tr` (Kiril а — mixed-script + Garanti BBVA homoglifi), `https://xn--80ak6aa92e.com` (punycode; çözülünce Kiril "аррӏе" = apple taklidi), `https://pаypal.com` (Kiril а — PayPal taklidi)
- **Değişen dosyalar:** `lib/analyzers/homoglyph.ts`, `lib/analyzers/url.ts`, `lib/types.ts`, `lib/config.ts`, `lib/scoring.ts`, `lib/data/knownGood.ts`, `components/ConfusableBox.tsx`, `components/UrlSummary.tsx`, `tests/k4.test.ts`

### Küçük kriz P-K9 (toplu analiz — CSV yükleme ve sağlam çalıştırıcı)
- **Ne istendi:** 50 bağlantılık CSV listesi yüklenebilmeli; arayüz donmadan ilerleme göstergesiyle sırayla analiz edilmeli, ücretsiz API limitleri ve hatalar güvenli yönetilmelidir.
- **Nasıl çözdük:**
  - **CSV ayrıştırıcı (`lib/csvImport.ts` — saf, DOM'suz, test edilebilir):** BOM atılır, CRLF/LF normalize edilir; ayraç ilk satırlara göre otomatik seçilir (`,` `;` sekme); RFC 4180 tırnaklı alanlar desteklenir (çift tırnak kaçışı `""`, alan içi virgül/yeni satır; alan içi satırlarda fiziksel satır numarası korunur). Başlık satırı Türkçe/İngilizce adlardan tanınır (`url/link/bağlantı/adres`, `text/metin/mesaj`, `id/no/sıra` — Türkçe karakter katlamasıyla: "Bağlantı" → `baglanti`); başlık yoksa ilk sütun URL benziyorsa URL (`http(s)://`, `www.`), benzemiyorsa metin kabul edilir. Tamamen boş satırlar atlanır; URL'si de metni de olmayan veya geçersiz URL'li satırlar işi DURDURMADAN satır hata listesine düşer. Yinelenen URL/metinler tekilleştirilir (ilk görülen korunur; büyük/küçük harf duyarsız) ve "N yinelenen satır atlandı" bilgisi verilir. Sınırlar: en fazla **50 analiz öğesi** (`LIMITS.batchMaxItems`) — aşılırsa "CSV en fazla 50 bağlantı içerebilir (dosyada N var)." hatası ve **analiz başlamaz**; dosya boyutu en fazla **1 MB**.
  - **Sağlam çalıştırıcı (`lib/batchRunner.ts` — saf, sahte zamanlayıcıyla test edilebilir):** `runBatch(items, analyzeFn, opts)` öğeleri **sırayla** çalıştırır; her istek `await` edilir ve istekler arasına bekleme konur (varsayılan 400 ms, **AI açıkken 1.500 ms** — ücretsiz Gemini kotasını korumak için). HTTP **429/408/5xx/ağ hatası**nda üstel geri çekilmeyle en fazla **3 yeniden deneme** (1 sn → 2 sn → 4 sn); **Retry-After** başlığı varsa o süre kullanılır. **400 gibi kalıcı 4xx** yeniden denenmez, satır "hata" olur ve iş **DEVAM eder**. **Ardışık 5 hata** sonrası iş duraklatılır ve kullanıcıya **"Devam et"** sorusu gösterilir. AbortSignal ile **Durdur** çalışır; kalan öğeler işlenmez.
  - **AI kota koruması:** Kullanıcı ayarında AI açık olsa bile toplu analizde **ilk 10 öğe** AI'lı, sonrası otomatik kural motoru ("Ücretsiz yapay zekâ kotasını korumak için ilk 10 bağlantıdan sonra yapay zekâ kapatıldı" bildirimi); **"Tümünde yapay zekâ kullan"** anahtarıyla (varsayılan kapalı) aşılabilir. Rapordaki `ai.error` 'rate'/'429' içerirse sonraki tüm öğeler için AI otomatik kapanır ve kullanıcıya bildirilir.
  - **Arayüz (`app/batch/page.tsx`):** Üçüncü sekme **"CSV Dosyası"** (sürükle-bırak + seç, `.csv`); önizleme tablosu (ilk 10 satır: satır no, CSV satırı, içerik, id) + toplam sayı + ayraç/başlık bilgisi + satır hataları listesi. **"Örnek CSV indir"**: başlıklı, 50 benzersiz satır (meşru ve oltalama örnekleri karışık). İlerleme: **"N / Toplam"**, yüzde çubuğu (`role=progressbar`, `aria-valuenow`), **tahmini kalan süre**, durum sayaçları (tamamlandı / hata / yeniden deneniyor) ve satır satır canlı durum (Bekliyor → Analiz ediliyor… → Yeniden deneniyor (2/3) → band rozeti / Hata). Durdur ve Devam et düğmeleri; AI bildirim kutusu; ayar özetinde "Tümünde yapay zekâ kullan" anahtarı.
  - **Sonuç CSV'si:** satır no (CSV satırı), id, url, skor, bant, en güçlü 2 sinyal, hata mesajı, AI kullanıldı mı (`evet`/`hayır`); tüm hücreler `lib/csv.ts → csvEscape` ile kaçırılır (**formül enjeksiyonu koruması** korunur). JSON/satır modundaki 25 öğelik sınır da 50'ye çıkarıldı.
  - **Güvenlik:** CSV değerleri yalnızca analiz isteğine gider; dosya sunucuya yüklenmez (istemcide ayrıştırılır), 1 MB sınırı hem `file.size` hem ayrıştırıcıda bayt uzunluğuyla çift taraflı uygulanır.
- **Demo anahtarı:** `/batch` → **"Örnek CSV indir"** → indirilen dosyayı **"CSV Dosyası"** sekmesinde sürükleyip bırak → önizlemeyi gör (50 bağlantı, ayraç/başlık bilgisi) → **"Toplu Analizi Başlat"** de → ilerleme çubuğu, tahmini kalan süre, durum sayaçları ve satır satır canlı durum takip edilir; 11. bağlantıdan sonra AI otomatik kapanır (bildirim kutusu). Hata testi için ağ bağlantısını kes: satırlar "Yeniden deneniyor (1/3)…" durumundan "hata"ya geçer ve iş devam eder.
- **Değişen dosyalar:** `lib/csvImport.ts` (yeni — `parseLinkCsv`, `looksLikeUrl`, `buildSampleLinkCsv`), `lib/batchRunner.ts` (yeni — `runBatch`, `BatchHttpError`, `isRetryableFailure`, `isAiRateError`, `aiEnabledForIndex`), `lib/config.ts` (`LIMITS.batchMaxItems: 50` — yalnızca ekleme), `app/batch/page.tsx` (CSV sekmesi, canlı durum, runBatch entegrasyonu, yeni sonuç CSV'si), `tests/k9.test.ts` (36 test), `README.md`.

## Risk Yönetimi

- **Merkezi Özellik Bayrakları ve Ağırlıklar:** Tüm eşik değerleri, zaman aşımları, sinyal ağırlıkları (`WEIGHTS`) ve özellik bayrakları (`DEFAULT_FLAGS`) `lib/config.ts` dosyasında tek noktadan yönetilir; yeni bir gereksinim ana akışı bozmadan bayrak/kural olarak eklenir.
- **Branch Tabanlı Geliştirme Akışı:** Her kriz veya yeni özellik ayrı bir `git` branch'i üzerinde geliştirilir → otomatik testler ve doğrulama çalıştırılır → yalnızca doğrulandıktan sonra ana branch'e merge edilir.
- **Zarif Bozulma (AI Yedekleme, Kriz 3):** `GEMINI_API_KEY` eksik olduğunda, kota aşıldığında, servis yanıt vermediğinde ya da zaman aşımı yaşandığında sistem durmaz; kural motoru raporu eksiksiz üretir ve kullanıcıya "AI analizi yapılamadı, kural tabanlı yedek analiz kullanıldı" uyarısı nedeniyle birlikte gösterilir. AI zaman aşımı global süre bütçesine bağlıdır; Vercel'in 60 sn sınırı aşılamaz.
- **Yapay zekâ teyit kuralı:** kural motoru somut kanıt bulmadıysa yapay zekâ tek başına riski şüpheli veya yüksek banda taşıyamaz. Halüsinasyon ya da prompt injection zararsız bir mesajı "tehlikeli" yapamaz.
- **Kırmızı takım ve bağımsız ölçüm:** Kurallar paralel çalışan çoklu ajan "kırmızı takım sürüsü" ile test edildi: 2 tur, 17 alan, ~380 vaka, oltalama / gri alan / zararsız. Düzeltmeler bu ayarlama setlerine göre yapıldı. Haber ve kurum uyarılarından derlenen 62 vakalık **bağımsız set** (`tests/eval/heldout.ts`) ise ezberi önlemek için **hiç ayar yapılmadan** yalnızca ölçüldü.
- **Çeviri güvenliği:** TR/EN sözlük anahtarları ve rapor çevirileri testlerle taranır; ekrana ham anahtar basılamaz; skorların iki dilde birebir aynı olduğu test edilir.
- **SSRF Koruması (`lib/analyzers/redirect.ts`):** Yönlendirme takibi yalnızca `http:`/`https:` ve izinli portlara (`80`, `443`, `8080`, `8443`) izin verir; özel/loopback/link-local/CGNAT/multicast IP aralıklarını hem doğrudan hem de DNS çözümlemesinden sonra engeller; en fazla 5 yönlendirme ve 3 sn zaman aşımı uygular.
- **Birim ve Boru Hattı Testleri:** `tests/url.test.ts`, `tests/text.test.ts`, `tests/scoring.test.ts` ve `tests/pipeline.test.ts` Vitest ile (`npm test`) her değişiklikte regresyon riskini azaltır.
- **Sürekli Entegrasyon (GitHub Actions):** Her push ve main'e yönelik her PR'da CI (`ci.yml`) tip kontrolü, ESLint, tüm Vitest testleri ve üretim build'ini (`npx next build`) anahtar/sırrı olmadan çalıştırır; yeşil CI, birleştirme ön koşuludur.
- **Korumalı Ana Dal:** Krizler ve özellikler yalnızca ayrı dalda geliştirilir; `master`/`main`'e birleştirme yalnızca CI yeşil olduktan ve mimari QA (review + test + build) tamamlandıktan sonra yapılır.
- **Canlıya Izole Deploy:** Canlı site (Vercel) ana geliştirme havuzundan ayrı bir worktree'den deploy edilir; deneysel veya kırılgan değişiklikler canlıya sızmaz, sorun çıkarsa önceki sürüme geri dönülür.

## Gizlilik

- İncelenen metinler, URL'ler ve ekran görüntüleri sunucu tarafında herhangi bir veritabanına kaydedilmez.
- Analiz geçmişi (`od.history`) ve kullanıcı tercihleri (`od.settings`) yalnızca kullanıcının kendi tarayıcısındaki `localStorage` alanında tutulur.
- Yapay zekâ analizi açıkken içerik değerlendirme amacıyla Gemini API'ye iletilir; hassas veriler için Ayarlar'dan veya `?ai=off` ile yapay zekâ devre dışı bırakılabilir.
- **KVKK — kişisel veri maskeleme (6698 sayılı Kanun, m. 4/2 "şahsi verilerin işlenmesi" ve en aza indirme ilkesi):** Yapay zekâya gönderilen kullanıcı metni ve kural bağlamı, `lib/privacy/pii.ts` ile gönderilmeden önce maskelenir: T.C. kimlik numarası (sağlama toplamı doğrulamalı), IBAN, banka kartı numarası (Luhn doğrulamalı), telefon numarası ve e-posta yerel kısmı sırasıyla `[TCKN]`, `[IBAN]`, `[KART]`, `[TELEFON]`, `[E-POSTA]` etiketleriyle değiştirilir; e-posta alan adı oltalama analizi için korunur. Maskeleme modelin görmesini gerektirmeyen kanıt türlerini korur: URL/alan adları, para tutarları, tarih/saat ve 4–8 haneli tek kullanımlık onay kodları olduğu gibi kalır. Maskelenen öğe sayısı raporda `ai.piiMasked` alanında gösterilir ve arayüzde AI rozetinin yanında bildirilir. Kural motoru hiçbir veriyi dış servise göndermez ve rapordaki `analyzedText` her zaman kullanıcının kendi (maskesiz) metnidir.

## Sınırlamalar

- Hiçbir otomatik güvenlik aracı %100 kesinlik garanti edemez; marka listesinde yer almayan kurumlar veya çok yeni saldırı kalıpları düşük risk puanı alabilir.
- **DNS rebinding:** SSRF koruması DNS çözümlemesi ile HTTP isteğini ayrı adımlarda yapar; bir alan adı bu iki adım arasında özel bir IP'ye çevrilirse (DNS rebinding) koruma atlanabilir. Tekil DNS sorgularına 1,5 sn zaman aşımı eklenmiştir ancak tam koruma için ağ politikası düzeyinde (ör. egress filtreleme) ek kısıtlama önerilir.
- Bazı üst düzey alan adları (TLD) için RDAP üzerinden alan adı yaşı bilgisi alınamayabilir (`domainAgeDays` boş kalır).
- Bot koruması veya JS tabanlı yönlendirme kullanan bazı bağlantılarda sunucu tarafı HTTP yönlendirme takibi hedefe ulaşamayabilir.
- Yapay zekâ kapatıldığında görsellerde yalnızca tarayıcı içi OCR ve EXIF denetimi yapılır; logo ve görsel tasarım tutarsızlıkları değerlendirilmez.
- **Görsellerde PII maskeleme uygulanamaz:** Ekran görüntülerindeki metin, yapay zekâ modelinin kendisi tarafından okunur (girdi değil çıktıdır); model görüntüyü zaten işledikten sonra metin ortaya çıktığı için görseldeki kişisel veriler (kimlik numarası, IBAN, kart, telefon) maskelemeden önce modele ulaşmış olur. Metin alanına yazılan içerik tamamen maskelenir; görsel içeriği hassas olan kullanıcılar bu sınırlamayı gözetmelidir.
