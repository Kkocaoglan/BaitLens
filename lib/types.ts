// lib/types.ts
// Contract types — see docs/ARCHITECTURE.md §3. Change the doc first.
export type InputKind = 'text' | 'url' | 'image';
export type Severity = 'info' | 'low' | 'medium' | 'high' | 'critical';
export type SignalCategory =
  | 'domain'
  | 'redirect'
  | 'language'
  | 'sensitive_data'
  | 'visual'
  | 'metadata'
  | 'official_source';
export type SignalSource = 'rule' | 'ai';

export interface TextSpan {
  start: number;
  end: number;
  text: string;
}

export interface Signal {
  id: string;
  category: SignalCategory;
  severity: Severity;
  weight: number; // 0..1; negative allowed only for 'domain.official' (handled specially in scoring)
  title: string;
  detail: string;
  evidence?: string;
  spans?: TextSpan[];
  source: SignalSource;
  contribution?: number; // marjinal skor katkısı (0-100 tamsayı): skor(tümü) − skor(bu sinyal hariç); scoring.ts doldurur
}

export interface BrandMatch {
  brandId: string;
  officialDomain: string;
  distance: number;
  kind: 'typosquat' | 'homoglyph' | 'subdomain' | 'keyword' | 'exact_official';
}

// Kriz 1 (zamanla değişen site) — additive contract changes, see docs/HACKATHON.md
// Sunucunun bir hedef sayfa için ürettiği parmak izi: aynı URL'nin iki taraması
// arasındaki içerik değişimini (temiz → oltalama dönüşü) tespit etmeye yarar.
export interface PageFingerprint {
  finalUrl: string;
  status?: number;
  title?: string;
  contentHash?: string; // görünür metin + yapı özeti (sha-256, 16 hex)
  passwordFields: number;
  cardFields: number;
  tcknFields: number;
  formActions: string[];
  metaRefresh?: string;
  textSample?: string; // ilk 300 karakter (UI için)
  fetchedAt: string; // ISO
}

// İki tarama arasındaki tek bir alan farkı (önce/sonra tablosunun satırı).
export interface ScanChange {
  field: string;
  label: string;
  before: string;
  after: string;
  severity: 'info' | 'warning' | 'danger';
}

// İstemcide üretilen önceki ↔ yeni tarama farkı (lib/compare.ts doldurur).
export interface ScanDiff {
  scanKey: string;
  previousAt: string;
  currentAt: string;
  elapsedMs: number;
  scoreBefore: number;
  scoreAfter: number;
  bandBefore: RiskBand;
  bandAfter: RiskBand;
  riskDirection: 'up' | 'down' | 'same';
  contentChanged: boolean;
  changes: ScanChange[];
  addedSignals: { id: string; title: string }[];
  removedSignals: { id: string; title: string }[];
  level: 'danger' | 'warning' | 'none';
  headline: string;
}

// Round 4 (hedef sayfa incelemesi) — additive contract change, see docs/ARCHITECTURE.md §10
export interface LandingInfo {
  fetched: boolean;
  status?: number;
  title?: string;
  passwordFields: number;
  cardFields: number;
  tcknFields: number;
  forms: { action: string; external: boolean }[];
  metaRefresh?: string;
  obfuscatedJs: number;
  error?: string;
  // Yalnızca pipeline kullanır: hedef sayfanın görünür metni (ilk ~3000 karakter,
  // etiket/boşluk normalize). Raporun landing nesnesine KOPYALANMAZ.
  visibleText?: string;
}

// Küçük kriz P-K4 (homoglif / punycode) — additive contract change
export interface ConfusableChar {
  char: string; // şüpheli karakter, örn. 'а'
  codePoint: string; // 'U+0430'
  script: string; // Cyrillic, Greek, Armenian, Latin, ...
  looksLike: string; // benzediği ASCII harf, örn. 'a'
  index: number; // unicodeHost içindeki karakter konumu
}

export interface ConfusableReport {
  unicodeHost: string; // xn-- etiketleri çözülmüş Unicode biçim
  asciiHost: string; // punycode (xn--) biçim
  isPunycode: boolean;
  scripts: string[]; // etiketlerde görülen alfabeler
  mixedScript: boolean; // aynı etikette Latin + başka alfabe karışımı
  confusables: ConfusableChar[];
  skeleton: string; // görsel olarak benzediği ASCII biçim
  // QA2 (Q14): tüm ASCII dışı karakterler tek alfabeli Yunan ya da Kiril ise ve
  // marka eşleşmesi yoksa (meşru yerel IDN, ör. ελλάδα.gr / яндекс.рф)
  // karakterler 'şüpheli' değil 'bilgi' olarak gösterilir. analyzeConfusables
  // tek-alfabe koşulunu hesaplar; url.ts marka eşleşmesi varsa false yapar.
  legitSingleScript?: boolean;
}

export interface UrlFinding {
  input: string;
  finalUrl?: string;
  hostname: string;
  registrableDomain: string;
  tld: string;
  isPunycode: boolean;
  skeleton: string;
  confusables?: ConfusableReport;
  matchedBrand?: BrandMatch;
  redirectChain: string[];
  domainAgeDays?: number;
  domainAgeSource?: 'rdap' | 'crt';
  isShortener: boolean;
  isUserContentHost?: boolean;
  // Kriz 2: URL güvenilir bir platformda barındırılıyorsa platformun görünen
  // adı ('Google Drive' vb.). Alan adı güveni artık içerik riskini belirlemez.
  trustedPlatform?: string;
  origin?: 'text' | 'url' | 'qr' | 'ocr';
  usom?: UsomResult;
  landing?: LandingInfo;
  fingerprint?: PageFingerprint;
  signals: Signal[];
}

// Round 3 (USOM / QR) — additive contract changes, see docs/ARCHITECTURE.md §10
export interface UsomEntry {
  url: string;
  type: 'domain' | 'url' | 'ip';
  desc: string;
  descTitle: string;
  source: string;
  date: string;
  criticality: number;
}

export interface UsomResult {
  checked: boolean;
  listed: boolean;
  entries: UsomEntry[];
  error?: string;
}

export interface ExifSummary {
  present: boolean;
  software?: string;
  createDate?: string;
  modifyDate?: string;
  make?: string;
  model?: string;
}

// Kriz 3 (API çöktü yedeği) — additive contract changes, see docs/HACKATHON.md
// Yapay zekâ başarısızlığının sınıfı; raporun ai.failureKind alanında taşınır.
export type AiFailureKind =
  | 'quota'
  | 'timeout'
  | 'unavailable'
  | 'no_key'
  | 'invalid_response'
  | 'simulated';

export interface AnalyzeOptions {
  aiEnabled: boolean;
  followRedirects: boolean;
  // Demo: Gemini çağrılmadan çökme taklidi ('outage' = servis yok, 'quota' = kota doldu).
  simulateAiFailure?: 'outage' | 'quota';
  // Kriz 2 arayüz anahtarı (sunucu hesabını etkilemez; QA Q15 doğrulaması için taşınır).
  trustSplit?: boolean;
  lang?: 'tr' | 'en'; // i18n: rapor dili (varsayılan 'tr')
}

export interface AnalyzeRequest {
  qrPayloads?: string[]; // decoded in the browser; their URLs are never visited (no redirect follow)
  text?: string;
  url?: string;
  imageBase64?: string;
  imageMime?: string;
  exif?: ExifSummary;
  options: AnalyzeOptions;
}

export interface Brand {
  id: string;
  name: string;
  aliases: string[]; // lowercase words that identify the brand in text, e.g. ['garanti', 'garanti bbva']
  /** Günlük sözcük olan adlar ('Getir'): yalnız gönderen adının tamamıysa sayılır. */
  exactNames?: string[];
  officialDomains: string[]; // registrable domains, e.g. ['garantibbva.com.tr']
  officialChannels: string[]; // human-readable, e.g. ['Garanti BBVA Mobil uygulaması', '444 0 333']
  sector: 'bank' | 'cargo' | 'ecommerce' | 'government' | 'university' | 'telecom' | 'other';
}

export interface ClaimedBrand {
  brandId?: string;
  name: string;
  officialDomains: string[];
  officialChannels: string[];
}

export type RiskBand = 'low' | 'suspicious' | 'high';

// Kriz 2 (güvenilir platform istismarı) — additive contract changes,
// see docs/HACKATHON.md. Alan adı güveni ile içerik riski iki ayrı bileşen.

// Alan adı güveni faktörü: raporda madde madde gösterilir.
export interface TrustFactor {
  label: string;
  effect: number; // puana katkı (pozitif +, negatif −)
  kind: 'plus' | 'minus' | 'info';
}

// Alan adı bileşeni: YÜKSEK skor = GÜVENİLİR alan adı.
export interface DomainTrust {
  score: number; // 0-100
  level: 'high' | 'medium' | 'low' | 'unknown';
  factors: TrustFactor[]; // UI'da madde madde
  platform?: string; // 'Google Drive' vb.; güvenilir platform/kullanıcı içeriği barındırıcısı
  publisherVerified: boolean; // platformda false: yayıncı doğrulanamadı
}

// İçerik bileşeni: YÜKSEK skor = RİSKLİ içerik (alan adı faktörü UYGULANMADAN).
export interface ContentRisk {
  score: number; // 0-100
  band: RiskBand;
  analyzed: boolean; // mesaj metni ya da hedef sayfa gerçekten incelendi mi
  sources: ('message' | 'landing' | 'image')[];
  topSignals: { id: string; title: string; contribution?: number }[];
}

export interface TrustBreakdown {
  domain: DomainTrust;
  content: ContentRisk;
  confidence: 'high' | 'limited' | 'low'; // high YALNIZCA: alan adı güvenilir ∧ içerik incelendi ∧ içerik düşük
  platformAbuse: boolean; // alan adı güveni ≥ orta ∧ içerik riski ≥ şüpheli
  headline: string; // tek cümle karar
}

export interface AnalysisReport {
  id: string;
  createdAt: string;
  inputKinds: InputKind[];
  analyzedText: string;
  riskScore: number;
  band: RiskBand;
  verdictTitle: string;
  summary: string;
  claimedBrand?: ClaimedBrand;
  urls: UrlFinding[];
  // Birincil URL'nin normalize anahtarı (küçük harf host, www yok, sondaki / yok,
  // yol+sorgu korunur) — yeniden tarama ve geçmiş gruplama için.
  scanKey?: string;
  // Kriz 2: alan adı güveni / içerik riski ayrımı (opsiyonel — eski geçmiş
  // kayıtları bu alan olmadan okunur; istemci lib/trust.ts ile yeniden hesaplar).
  trust?: TrustBreakdown;
  signals: Signal[];
  categoryScores: Record<SignalCategory, number>;
  recommendations: string[];
  exif?: ExifSummary;
  // piiMasked: yapay zekâya gönderilmeden önce maskelenen kişisel veri öğesi
  // sayısı (TCKN/IBAN/kart/telefon/e-posta; AI kullanıldıysa raporlanır).
  // Kriz 3: requested/fallback/failureKind/failureMessage — AI istendi ama
  // yapılamadıysa fallback:true + Türkçe neden. Eski error alanı geriye
  // uyumluluk için korunur.
  ai: {
    used: boolean;
    model?: string;
    error?: string;
    piiMasked?: number;
    requested?: boolean; // kullanıcı AI istedi mi
    fallback?: boolean; // AI istendi ama yapılamadı → kural tabanlı yedek kullanıldı
    failureKind?: AiFailureKind;
    failureMessage?: string; // Türkçe, kullanıcıya gösterilecek kısa neden
  };
  engineVersion: string;
  // Depolamadan okunan küçültülmüş kayıt: metin, kanıt ve URL sorgusu yoktur.
  minimized?: true;
}
