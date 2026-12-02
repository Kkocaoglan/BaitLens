# OltaDedektifi — Sistem Tasarımı (v1, 29.11.2026 10:30)

> Senaryo 1: Sahte Kampanya ve Oltalama Dedektifi. Hedef: **şeffaf tehdit analizi + kanıta dayalı risk skoru**.
> Bu doküman hem takımın hem de implementasyonu yapan ajanların (Antigravity/Gemini) **sözleşmesidir**. Tipler ve modül sınırları burada sabittir; değiştirmek için önce bu dosya güncellenir.

## 0. Literatürden çıkan tasarım ilkeleri

| Kaynak | Aldığımız fikir |
|---|---|
| SmishX (USENIX SOUPS 2025) — LLM ajanlarıyla açıklanabilir SMS oltalama tespiti | SMS kısa ve bağlamsız → LLM'e **ek bağlam** (çözülmüş URL, marka bilgisi, alan adı bulguları) verilir; kullanıcıya düz dille gerekçe. |
| MultiPhishGuard (arXiv 2505.23803) — gövde / URL / üst veri için ayrı ajanlar + ağırlıklandırma | **Modalite başına ayrı analizör**, sonuçları tek bir ağırlıklı skorlayıcıda birleştir. |
| ALP (arXiv 2507.13357) — çok modlu LLM + "önce şüphelen" URL sezgisi | URL yapısal analizi LLM'den **önce ve bağımsız** çalışır; LLM'e girdi olur. |
| dnstwist / homoglyph literatürü | Levenshtein'dan önce **Unicode → ASCII iskelet (confusables) normalizasyonu**; punycode (xn--) tespiti. |
| SHAP/Grad-CAM + LLM açıklama (MAKE 2026) | Skor **deterministik** sinyallerden; LLM açıklama ve dil nüansı katmanı. |
| SnifURL vb. açık projeler | 10–15 paralel sezgisel kontrol → 0–100 skor; jüri bunu "kara kutu" değil "kontrol listesi" olarak okuyabiliyor. |

**Fark yaratacağımız yer:** Türkçe odak (TR bankaları, kargo firmaları, e-Devlet, üniversiteler, "TC kimlik", "IBAN"), her kırmızı bayrağın **metin içinde vurgulanan kanıtı**, ve AI kapalıyken de çalışan hibrit motor.

## 1. Gereksinim → modül eşleşmesi

| Senaryo gereksinimi | Modül |
|---|---|
| Çok modlu giriş (metin / URL / ekran görüntüsü) | `InputPanel` (UI) + `/api/analyze` |
| Alan adı + typosquatting + yönlendirme zinciri + resmi alan adı tutarsızlığı | `lib/analyzers/url.ts`, `lib/analyzers/redirect.ts`, `lib/data/brands.ts` |
| Aciliyet / ödül / hassas veri dili (Gemini) | `lib/analyzers/text.ts` (kural) + `lib/ai/gemini.ts` (AI) |
| Logo / tasarım tutarlılığı + EXIF | `lib/analyzers/exif.ts` (istemci) + Gemini vision |
| Resmi kaynak doğrulaması + Güvenlik karnesi | `lib/data/brands.ts` resmi kanal kaydı + `lib/scoring.ts` + `ReportCard` (UI) |
| 3 test senaryosu | `lib/data/samples.ts` ("Örnek dene" butonları) |

## 2. Mimari

```
 Tarayıcı (Next.js React, responsive)
 ├─ InputPanel: [Metin] [URL] [Görsel]  ── EXIF (exifr, istemcide) ──┐
 ├─ Ayarlar: AI açık/kapalı, eşikler, JSON içe/dışa aktar          │
 └─ ReportCard: Risk %, Kırmızı bayraklar, Alan adı özeti, Öneriler │
            │ POST /api/analyze  (AnalyzeRequest)                   │
            ▼                                                        │
 Vercel Serverless (Next.js Route Handler, Node runtime)  ◄──────────┘
  1. extract.ts     metin → URL / e-posta / telefon / IBAN çıkarımı
  2. url.ts         her URL: tldts parse, homoglyph iskelet, Damerau-Levenshtein
                    marka mesafesi, şüpheli TLD, kısaltıcı, IP host, @, alt alan
                    adında marka, http, uzunluk/entropi, anahtar kelimeler
  3. redirect.ts    manuel takip (maks 5 adım, 3 sn), SSRF koruması
  4. rdap.ts        alan adı yaşı (rdap.org, opsiyonel, 2 sn zaman aşımı)
  5. text.ts        TR+EN regex: aciliyet, tehdit, ödül, hassas veri → span'li bulgu
  6. gemini.ts      (AI açıksa) yapılandırılmış JSON çıktı: taktikler + birebir alıntı,
                    iddia edilen marka, görsel/logo tutarsızlıkları, OCR metni
                    → alıntılar girdide birebir geçmiyorsa ATILIR (halüsinasyon filtresi)
  7. scoring.ts     tüm Signal'ler → noisy-OR risk skoru + bant + kategori kırılımı
  8. advice.ts      bulgulara göre korunma önerileri + resmi site yönlendirmesi
            │
            ▼ AnalysisReport (JSON)
 Kalıcılık: localStorage geçmişi (v1) → Firestore paylaşılabilir rapor (v2, flag)
```

## 3. Sözleşme: tipler (`lib/types.ts`)

```ts
export type InputKind = 'text' | 'url' | 'image';
export type Severity = 'info' | 'low' | 'medium' | 'high' | 'critical';
export type SignalCategory = 'domain' | 'redirect' | 'language' | 'sensitive_data' | 'visual' | 'metadata' | 'official_source';
export type SignalSource = 'rule' | 'ai';

export interface TextSpan { start: number; end: number; text: string; }

export interface Signal {
  id: string;                 // sabit kimlik, ör. 'domain.typosquat', 'lang.urgency'
  category: SignalCategory;
  severity: Severity;
  weight: number;             // 0..1, skorlayıcıya katkı (noisy-OR)
  title: string;              // TR kısa başlık: "Marka taklidi alan adı"
  detail: string;             // TR açıklama: neden şüpheli
  evidence?: string;          // ör. "garantibbva-giris.xyz ↔ garantibbva.com.tr (mesafe 1)"
  spans?: TextSpan[];         // metindeki vurgulanacak kanıt
  source: SignalSource;
}

export interface UrlFinding {
  input: string;              // kullanıcının verdiği/çıkarılan URL
  finalUrl?: string;          // yönlendirme sonrası
  hostname: string;
  registrableDomain: string;  // tldts getDomain
  tld: string;
  isPunycode: boolean;
  skeleton: string;           // homoglyph-normalize ASCII
  matchedBrand?: { brandId: string; officialDomain: string; distance: number; kind: 'typosquat' | 'homoglyph' | 'subdomain' | 'keyword' | 'exact_official' };
  redirectChain: string[];
  domainAgeDays?: number;
  isShortener: boolean;
  signals: Signal[];
}

export interface ExifSummary {
  present: boolean;
  software?: string; createDate?: string; modifyDate?: string; make?: string; model?: string;
}

export interface AnalyzeRequest {
  text?: string;
  url?: string;
  imageBase64?: string;       // data URL değil, saf base64
  imageMime?: string;
  exif?: ExifSummary;         // istemcide çıkarılır
  options: { aiEnabled: boolean; followRedirects: boolean; };
}

export interface AnalysisReport {
  id: string;
  createdAt: string;
  inputKinds: InputKind[];
  analyzedText: string;       // kullanıcı metni + (varsa) OCR metni
  riskScore: number;          // 0..100
  band: 'low' | 'suspicious' | 'high';
  verdictTitle: string;       // "Yüksek oltalama riski"
  summary: string;            // 2–3 cümle TR açıklama
  claimedBrand?: { brandId?: string; name: string; officialDomains: string[]; officialChannels: string[] };
  urls: UrlFinding[];
  signals: Signal[];          // tümü, ağırlığa göre sıralı
  categoryScores: Record<SignalCategory, number>; // 0..100 kırılım
  recommendations: string[];
  exif?: ExifSummary;
  ai: { used: boolean; model?: string; error?: string };
  engineVersion: string;
}
```

## 4. Skorlama (açıklanabilir)

- `risk = 100 × (1 − Π(1 − wᵢ))` — noisy-OR. Bağımsız kanıtlar birikir, tek zayıf sinyal skoru uçurmaz, 100'ü aşmaz.
- AI kaynaklı sinyallerin her biri en fazla `0.35` ağırlık (`AI_WEIGHT_CAP`). Sadece AI'nın "şüpheli" demesi tek başına "yüksek" bant üretemez → kanıt zorunlu.
- Resmi alan adı birebir eşleşmesi (`domain.official`) **negatif kanıttır**: skor × 0.5 (ama hassas veri isteği varsa yine uyarı).
- Bantlar (ayarlanabilir, `config.ts`): `<30 düşük`, `30–69 şüpheli`, `≥70 yüksek`.
- Kategori kırılımı: her kategori için aynı formül sadece o kategorinin sinyalleriyle.

Başlangıç ağırlıkları (`config.ts` içinde, JSON ile değiştirilebilir):

| Sinyal | w |
|---|---|
| domain.homoglyph / punycode marka | 0.85 |
| domain.typosquat (mesafe ≤2) | 0.75 |
| domain.brand_in_subdomain (`garanti.com.tr.xyz.top`) | 0.7 |
| domain.ip_host | 0.6 |
| domain.suspicious_tld (.xyz .top .click .shop .live …) | 0.35 |
| domain.shortener | 0.3 |
| domain.young (< 30 gün) | 0.5 |
| domain.no_https | 0.25 |
| redirect.cross_domain | 0.35 |
| official_source.mismatch (metin X markası diyor, link X'e ait değil) | 0.7 |
| sensitive.credentials / card / tckn / iban | 0.6 |
| lang.urgency | 0.3 |
| lang.threat (askıya alınacak, ceza) | 0.35 |
| lang.too_good (bedava, %90 indirim, burs kazandınız) | 0.3 |
| metadata.edited (Photoshop/Canva yazılımı) | 0.2 |
| visual.* (AI) | ≤0.35 |

## 5. Gemini katmanı

- SDK: `@google/genai`, model `process.env.GEMINI_MODEL` (varsayılan `gemini-2.5-flash`), anahtar `GEMINI_API_KEY` **yalnızca sunucuda**.
- `responseMimeType: 'application/json'` + `responseSchema` ile yapılandırılmış çıktı.
- Girdi: metin, (varsa) görsel, kural motorunun URL bulguları (bağlam — SmishX fikri).
- Çıktı: `{ ocrText, claimedBrand, tactics:[{type, quote, explanation, severity}], visualIssues:[{issue, severity}], overallAssessment, recommendations[] }`.
- **Halüsinasyon filtresi:** `quote` analiz edilen metinde (büyük/küçük harf + boşluk normalize) birebir bulunmazsa sinyal atılır.
- Zaman aşımı 12 sn; hata → `ai.error` doldurulur, kural motoru sonucu yine döner (**zarif bozulma**).

### 5.1 Ücretsiz AI stratejisi (karar: 29.11 11:00)

Ücretli anahtar YOK. Katmanlı, hepsi $0:

| Katman | Ne | Anahtar | Not |
|---|---|---|---|
| 0 | Kural motoru + Tesseract.js (tarayıcıda OCR) | yok | Her zaman çalışır; "AI kapalı" modu bu |
| 1 | Gemini API **ücretsiz katman** (AI Studio, kartsız) | `GEMINI_API_KEY` (faturalandırma KAPALI) | Flash modeli; ~10 RPM / ~1.500 RPD civarı (projede AI Studio'dan teyit). Ücretsiz katmanda girdiler Google tarafından ürün iyileştirmede kullanılabilir → gizlilik notu /about'ta |
| 2 (ops.) | Groq ücretsiz katman (yalnız metin) | `GROQ_API_KEY` | Gemini 429/timeout verirse metin analizi yedeği |

`lib/ai/provider.ts`: sırayla dener, ilk başarılıyı döner; hepsi düşerse katman 0 sonucu döner ve rapor rozetinde "AI kullanılamadı — kural motoru" yazar. Faturalandırma hesabı hiçbir sağlayıcıya BAĞLANMAZ.

## 6. Kriz hazırlığı (K8: "demo anahtarı" zorunluluğu)

Krizlerin içeriği bilinmiyor; muhtemel kalıplara göre **baştan** anahtar koyuyoruz:

| Muhtemel kriz | Hazır anahtar |
|---|---|
| "AI kapalı / kota bitti" | Ayarlar'da **AI kapalı** anahtarı + `?ai=off` URL parametresi; kural motoru + Tesseract.js OCR yedeği |
| "Eşikleri/ağırlıkları değiştir" | Ayarlar'da bant eşikleri; ağırlıklar JSON'dan |
| "Toplu analiz / JSON yükleme" | JSON içe aktar (mesaj listesi) → toplu rapor; rapor JSON dışa aktar |
| "Yeni marka/kural ekle" | `brands.ts` + kural paketleri veri olarak; UI'dan JSON ile marka ekleme |
| "Geçmiş / karşılaştırma" | localStorage geçmişi, rapor kimliği |
| "Süreli işlem" | ayarlanabilir süre parametreleri `config.ts`'de |

Hepsi `lib/config.ts` içindeki tek `FeatureFlags` nesnesinden okunur → yeni kriz = yeni flag, ana akışa dokunmadan (K7 bozulma riski düşük). Her kriz ayrı git branch'inde geliştirilip canlıya merge edilir (K11 risk yönetimi).

## 7. Teknoloji seçimleri ve trade-off'lar

| Karar | Seçim | Alternatif | Neden |
|---|---|---|---|
| Barındırma | **Vercel** (Next.js) | Firebase Hosting + Cloud Functions | Cloud Functions **Blaze (ücretli) plan** ister; gerçek para kullanmıyoruz. Vercel ücretsiz katmanında sunucu tarafı API var. |
| Framework | **Next.js 16 App Router + TS + Tailwind** | Vite SPA + ayrı backend | Tek repo, tek deploy; API anahtarı sunucuda kalır; CORS yüzünden URL takibi zaten sunucuda olmak zorunda. |
| Analiz yaklaşımı | **Hibrit: kural motoru + Gemini** | Sadece LLM | LLM tek başına tekrarlanabilir değil, test edilemez, kota biterse çöker. Kurallar deterministik + "AI kapalı" krizine hazır; LLM dil nüansı ve görsel için. |
| Skor | **Noisy-OR ağırlıklı kanıt** | Eğitilmiş ML sınıflandırıcı | 24 saatte etiketli veri/eğitim yok; noisy-OR her puanı tek tek açıklayabiliyor (senaryonun ana hedefi). |
| OCR | **Gemini vision**, yedek **Tesseract.js** (lazy) | Sadece Tesseract | Gemini TR metin + logo/tasarım yorumunu tek çağrıda yapar; Tesseract sadece AI kapalıyken yüklenir (paket boyutu). |
| Homoglyph | Kendi confusables tablosu (Kiril/Yunan/TR karakterleri + `rn→m`, `0→o`, `1→l`) | dnstwist (Python) | Node runtime'da, bağımlılıksız, milisaniyelik. |
| Alan adı yaşı | RDAP (rdap.org), opsiyonel | Ücretli WHOIS API | Ücretsiz, anahtarsız; yavaşsa atlanır. |
| Kalıcılık | v1 localStorage, v2 Firestore (Spark, ücretsiz) | Baştan Firestore | Ana akışa bağımlılık eklememek; Google özel kategori puanı için v2'de Firebase Auth (anonim) + Firestore paylaşılabilir rapor. |
| Güvenlik | Sunucu URL takibinde **SSRF koruması** (özel IP blokları, sadece http/https, maks 5 adım, 3 sn, gövde indirilmez) | — | Jüri rastgele URL girecek; sunucumuz başkalarına saldırı aracı olmamalı. |

## 8. Dizin yapısı

```
app/
  page.tsx                 analiz ekranı (giriş + rapor)
  history/page.tsx         geçmiş
  about/page.tsx           yöntem ("nasıl skorluyoruz")
  api/analyze/route.ts     ana boru hattı
components/  InputPanel, ReportCard, RiskGauge, SignalList, HighlightedText, UrlSummary, SettingsDrawer
lib/
  types.ts config.ts scoring.ts advice.ts pipeline.ts
  analyzers/ extract.ts url.ts homoglyph.ts levenshtein.ts redirect.ts rdap.ts text.ts exif.ts
  ai/ gemini.ts
  data/ brands.ts samples.ts
tests/ (vitest) url.test.ts text.test.ts scoring.test.ts
```

## 9. İş dağılımı (orkestrasyon)

| # | İş | Seviye | Kim |
|---|---|---|---|
| 1 | İskelet (create-next-app, tipler, config) | basit | Claude (komut) + Antigravity |
| 2 | `homoglyph.ts`, `levenshtein.ts`, `url.ts`, `brands.ts` + testler | orta | Antigravity |
| 3 | `extract.ts`, `text.ts` (TR regex) + testler | orta | Antigravity |
| 4 | `scoring.ts`, `advice.ts`, `pipeline.ts` | orta | Antigravity |
| 5 | `redirect.ts` (SSRF), `rdap.ts` | orta | Antigravity |
| 6 | `gemini.ts` + halüsinasyon filtresi | orta | Antigravity |
| 7 | UI bileşenleri + responsive | orta | Antigravity (Gemini) |
| 8 | Kontrol, test çalıştırma, entegrasyon | kontrol | Claude Opus |
| 9 | Deploy (Vercel) + README "Kriz Çözümü" + "Risk Yönetimi" | basit | Kullanıcı (hesap) + Claude |

Zaman planı: 10:30–13:30 çekirdek motor · 13:30–16:00 UI + Gemini · 16:00–17:00 canlı deploy ve duman testi · 17:00+ krizler.

## 10. Tur 3 — USOM, niyet, QR, eylem kartı (29.11 11:45)

- **USOM**: siberguvenlik.gov.tr/api/address/index?q= (anahtarsız, resmi). Alt dize araması → yalnızca birebir host/üst alan/URL eşleşmesi sayılır. Listede olmak 	hreat_intel.usom (0.95, kritik); listede olmamak asla "güvenli" demek değildir (bilgi notu).
- **Niyet (PhishIntention)**: marka tarafı ∧ veri tarafı → intent.credential_harvest (0.8).
- **QR**: tarayıcıda jsQR ile pikselden çözülür; içerik düz metin gösterilir, link verilmez, otomatik açılmaz/kopyalanmaz. QR kaynaklı URL'ler sunucuda **ziyaret edilmez** (yönlendirme takibi yok; yalnızca statik analiz + USOM). Tehlikeli şemalar (javascript:, data:, intent: …) ve sms/tel/WIFI ayrı uyarı; Wi-Fi şifresi maskelenir.
- **Eylem kartı**: raporun tepesinde tek, aktif öneri; resmi site linki yalnızca küratörlü marka listesinden.
