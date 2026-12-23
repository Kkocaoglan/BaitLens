// lib/trust.ts
// Kriz 2 (güvenilir platform istismarı) — alan adı güveni / içerik riski
// ayrımı. SAF modül: node bağımlılığı yoktur; hem sunucu (pipeline) hem de
// istemci (geçmiş/toplu ekranlarında eski raporlar için yeniden hesap) kullanır.
// Şartname: docs/HACKATHON.md §2.
//
// Bileşenler:
// - Alan adı güveni (0-100, YÜKSEK = güvenilir): açıklanabilir toplamalı faktörler
//   (taban 50, resmi/bilinen-iyi veya güvenilir platform +25, yaş, HTTPS, USOM,
//   alan adı sinyallerinin risk katkısının eksiği).
// - İçerik riski (0-100, YÜKSEK = riskli): içerik sinyalleri alan adı faktörü
//   UYGULANMADAN (allDomainsOfficial: false) scoreSignals ile puanlanır.
import { DOMAIN_VERIFICATION } from '@/lib/data/brandVerification';
import { DEFAULT_THRESHOLDS, isOwnHost, type Thresholds } from '@/lib/config';
import { findBrandByDomain, matchTrustedPlatformHost } from '@/lib/data/brands';
import { isBrandRelatedDomain, isKnownGood } from '@/lib/data/knownGood';
import { parse as parseTld } from 'tldts';
import { bandForScore, scoreSignals } from '@/lib/scoring';
import type {
  AnalysisReport,
  ContentRisk,
  DomainTrust,
  Signal,
  TrustBreakdown,
  TrustFactor,
  UrlFinding,
} from '@/lib/types';

// Şartname §2 — sinyal ayrımı:
// Alan adı bileşeni: domain.*, redirect.*, threat_intel.*, official_source.*, qr.*
// İçerik bileşeni: lang.*, sensitive.*, page.*, intent.*, text.*, visual/metadata
// kategorisi ve AI sinyalleri.
const DOMAIN_ID_PREFIXES: readonly string[] = [
  'domain.',
  'redirect.',
  'threat_intel.',
  'official_source.',
  'qr.',
];
const CONTENT_ID_PREFIXES: readonly string[] = [
  'lang.',
  'sensitive.',
  'page.',
  'intent.',
  'text.',
  'metadata.',
  'visual.',
  'ai.',
];

export function signalComponent(signal: Signal): 'domain' | 'content' {
  const id = signal.id;
  if (DOMAIN_ID_PREFIXES.some((prefix) => id.startsWith(prefix))) return 'domain';
  if (CONTENT_ID_PREFIXES.some((prefix) => id.startsWith(prefix))) return 'content';
  if (signal.source === 'ai') return 'content';
  if (
    signal.category === 'domain' ||
    signal.category === 'redirect' ||
    signal.category === 'official_source'
  ) {
    return 'domain';
  }
  return 'content';
}

export function domainSignalsOf(signals: Signal[]): Signal[] {
  return signals.filter((signal) => signalComponent(signal) === 'domain');
}

export function contentSignalsOf(signals: Signal[]): Signal[] {
  return signals.filter((signal) => signalComponent(signal) === 'content');
}

export interface TrustInput {
  urls: UrlFinding[];
  signals: Signal[];
  hasMessageText: boolean; // kullanıcıdan gerçek metin girdisi var mı (yalnız URL değil)
  landingFetched: boolean; // hedef sayfa gerçekten çekilip incelendi mi
  imageAnalyzed: boolean; // görsel (OCR/EXIF) gerçekten okundu mu
  thresholds: Thresholds;
  // İçerik riski puanlamasında resmi alan adı indirimi (×0.5) uygulanacak mı?
  // Yalnızca TÜM girişler doğrulanmış resmi markanın KENDİ alan adına
  // çözümlendiğinde true'dur; güvenilir platform / kullanıcı içeriği
  // barındıran adreslerde asla true değildir — platformda yayımlanan içerik
  // üçüncü kişilere aittir ve temiz alan adı riskini bastıramaz (Kriz 2).
  contentAllDomainsOfficial: boolean;
  // QA2 (Q8): kural motorunun AI'sız sinyallerle ürettiği skor (0-100).
  // Nihai bant = bandForScore(max(ruleRiskScore, content.score)); bant
  // Düşük DEĞİLKEN başlık asla 'Belirgin risk bulunamadı' dememeli.
  ruleRiskScore?: number;
}

function primaryFinding(urls: UrlFinding[]): UrlFinding | undefined {
  return urls.find((finding) => finding.origin === 'url') ?? urls[0];
}

function isOfficialBrandDomain(domain: string): boolean {
  const normalized = domain.trim().toLowerCase().replace(/^www\./, '');
  if (!normalized) return false;
  return (
    findBrandByDomain(normalized) !== undefined ||
    isBrandRelatedDomain(normalized) ||
    isKnownGood(normalized)
  );
}

// Bulgunun (veya ham URL'nin) güvenilir platform adı. Eski raporlarda
// trustedPlatform alanı yoksa URL'den yeniden eşleştirilir.
function platformNameOf(finding: UrlFinding): string | undefined {
  if (finding.trustedPlatform) return finding.trustedPlatform;
  const raw = finding.finalUrl ?? finding.input;
  return typeof raw === 'string' && raw ? platformNameFromUrl(raw) : undefined;
}

function platformNameFromUrl(raw: string): string | undefined {
  try {
    const parsed = new URL(raw);
    return matchTrustedPlatformHost(parsed.hostname, parsed.pathname)?.name;
  } catch {
    return undefined;
  }
}

// QA2 (Q7): kendi demo alanımız (OWN_HOSTS) gerçekte herkese açık bir
// barındırma platformundadır (vercel.app). Bu hostlar için platform adı
// verilir; böylece 'platform istismarı' bandı yalnız platform varken çıkmaya
// devam eder ve demo sayfasının bandı korunur.
const OWN_HOST_PLATFORM_NAME = 'Vercel barındırma (vercel.app)';

// Rapor URL'lerinden içerik indiriminin (×0.5) uygulanabilirliğini türetir
// (pipeline'ın allDomainsOfficial hesabının istemci tarafı karşılığı:
// resmi marka + knownGood, tldts ile; node bağımlılığı yok).
export function deriveAllDomainsOfficialForReport(urls: UrlFinding[]): boolean {
  if (urls.length === 0) return false;
  return urls.every((finding) => {
    if (finding.isUserContentHost) return false;
    if (platformNameOf(finding)) return false;
    const registrable = finding.registrableDomain;
    if (!registrable || !isOfficialBrandDomain(registrable)) return false;
    const finalUrl = finding.finalUrl ?? finding.fingerprint?.finalUrl;
    if (!finalUrl) return true;
    let finalDomain: string | undefined;
    try {
      finalDomain = parseTld(finalUrl, { allowPrivateDomains: true }).domain?.toLowerCase();
    } catch {
      finalDomain = undefined;
    }
    if (!finalDomain) return false;
    return isOfficialBrandDomain(finalDomain) && !platformNameFromUrl(finalUrl);
  });
}

export function buildTrustBreakdown(input: TrustInput): TrustBreakdown {
  const { urls, signals, thresholds } = input;
  const primary = primaryFinding(urls);
  const factors: TrustFactor[] = [];
  let score = 50;
  factors.push({ label: 'Taban puan 50 (alan adı varsayılan olarak bilinmiyor)', effect: 50, kind: 'info' });

  const ownHost = primary?.hostname ? isOwnHost(primary.hostname) : false;
  const platform =
    urls.map(platformNameOf).find((name): name is string => Boolean(name)) ??
    (ownHost ? OWN_HOST_PLATFORM_NAME : undefined);

  // +25 resmi marka/bilinen-iyi, +10 güvenilir platform (QA2 Q1): platformda
  // içerik üçüncü kişilere ait olduğundan, yayıncı bilinmediği için platform
  // yalnızca küçük bir bonus alır ve seviyesi en fazla 'medium' olur.
  const officialBrand = primary?.registrableDomain
    ? isOfficialBrandDomain(primary.registrableDomain)
    : false;
  // Kaydı son denetimde doğrulanamayan adres kurumun ayrıcalığını almaz.
  const unverified =
    officialBrand && DOMAIN_VERIFICATION[primary?.registrableDomain.toLowerCase() ?? ''] === 'unverified';
  // İstemci tarafındaki minimal/legacy raporlarda hostname/registrableDomain
  // eksik olabilir — güvenli okuma yapılır.
  if (platform) {
    score += 10;
    factors.push({
      label: `Güvenilir platform (${platform}) — içerik üçüncü kişilere ait, yayıncı bilinmiyor`,
      effect: 10,
      kind: 'plus',
    });
  } else if (officialBrand && !unverified) {
    score += 25;
    factors.push({ label: 'Resmi marka / bilinen-iyi alan adı', effect: 25, kind: 'plus' });
  }

  if (primary?.input.toLowerCase().startsWith('https://')) {
    score += 5;
    factors.push({ label: 'HTTPS bağlantısı', effect: 5, kind: 'plus' });
  }

  const ageDays = primary?.domainAgeDays;
  if (ageDays !== undefined) {
    if (ageDays > 365) {
      score += 10;
      factors.push({ label: 'Alan adı yaşı 1 yıldan eski', effect: 10, kind: 'plus' });
    } else if (ageDays < 30) {
      score -= 25;
      factors.push({ label: 'Alan adı çok yeni (30 günden az)', effect: -25, kind: 'minus' });
    }
  } else if (!platform && !officialBrand && urls.length > 0) {
    // QA2 (Q7): hem platform hem resmi olmayan, yaşı doğrulanamayan alan adı
    // 'bilinmiyor' durumundan hafif eksi alır; kaydı belirsiz bir adres
    // 'orta güven' kolaylığına erişemez.
    score -= 5;
    factors.push({ label: 'Alan adı yaşı doğrulanamadı', effect: -5, kind: 'minus' });
  }

  const usomResults = urls
    .map((finding) => finding.usom)
    .filter((usom): usom is NonNullable<UrlFinding['usom']> => Boolean(usom));
  if (usomResults.some((usom) => usom.checked)) {
    if (usomResults.some((usom) => usom.listed)) {
      const beforeClamp = score;
      score = 0;
      factors.push({
        label: 'USOM kara listesinde (skor 0’a sabitlendi)',
        effect: -beforeClamp,
        kind: 'minus',
      });
    } else {
      score += 10;
      factors.push({ label: 'USOM kontrol edildi, listede değil', effect: 10, kind: 'plus' });
    }
  }

  // eksi: alan adı bileşeninin risk skoru × 0.8. domain.trusted_platform ve
  // domain.official gibi ağırlığı 0 sinyaller katkı vermez.
  const domainSignals = domainSignalsOf(signals).filter((signal) => signal.weight > 0);
  if (domainSignals.length > 0) {
    const domainRisk = scoreSignals(domainSignals, {
      thresholds,
      allDomainsOfficial: false,
    }).riskScore;
    if (domainRisk > 0) {
      const effect = -Math.round(domainRisk * 0.8);
      score += effect;
      factors.push({
        label: `Alan adı sinyallerinin risk katkısı (${domainRisk}/100 × 0,8)`,
        effect,
        kind: 'minus',
      });
    }
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  let level: DomainTrust['level'] =
    urls.length === 0 ? 'unknown' : score >= 70 ? 'high' : score >= 40 ? 'medium' : 'low';
  // QA2 (Q1): platform varken yayıncı doğrulanamadığı için alan adı seviyesi
  // en fazla 'medium' olur — platform, resmi kurumla aynı güveni alamaz.
  if (platform && level === 'high') {
    level = 'medium';
  }
  const publisherVerified = !platform && officialBrand && !unverified;

  const domain: DomainTrust = {
    score,
    level,
    factors,
    ...(platform ? { platform } : {}),
    publisherVerified,
  };

  // İçerik riski: içerik sinyalleri ayrı bileşen olarak puanlanır. Alan adı
  // indirimi (×0.5) yalnızca yayıncısı doğrulanmış resmi markanın kendi
  // alan adında (platform istismarı olmayan) uygulanır; aksi halde temiz
  // alan adı içerik riskini düşüremez. resmi-marka durumunda eski skor ≥
  // içerik alt kümesi skoru olduğundan (noisy-OR monoton) eski sonuçlar
  // hiç değişmez.
  const contentSignals = contentSignalsOf(signals).filter((signal) => signal.weight > 0);
  const contentScoring = scoreSignals(contentSignals, {
    thresholds,
    allDomainsOfficial: input.contentAllDomainsOfficial,
  });

  const sources: ContentRisk['sources'] = [];
  if (input.hasMessageText) sources.push('message');
  if (input.landingFetched) sources.push('landing');
  if (input.imageAnalyzed) sources.push('image');
  const analyzed = sources.length > 0;

  const topSignals = [...contentSignals]
    .sort(
      (a, b) =>
        (contentScoring.contributions.get(b.id) ?? 0) -
        (contentScoring.contributions.get(a.id) ?? 0)
    )
    .slice(0, 3)
    .map((signal) => ({
      id: signal.id,
      title: signal.title,
      contribution: contentScoring.contributions.get(signal.id),
    }));

  const content: ContentRisk = {
    score: contentScoring.riskScore,
    band: contentScoring.band,
    analyzed,
    sources,
    topSignals,
  };

  // QA2 (Q8): nihai bant tahmini — kural skoru ile içerik riskinin birleşimi
  // (pipeline: riskScore = max(kural skoru, içerik riski)).
  const finalBand = bandForScore(
    Math.max(input.ruleRiskScore ?? 0, content.score),
    thresholds
  );

  const domainLevelHighish = level === 'high' || level === 'medium';
  // QA2 (Q7): 'platform istismarı' bandı yalnız platform TANIMLIYken çıkar;
  // sıradan bilinmeyen alan adlarına 'güvenilir platform istismarı' denmez.
  const platformAbuse =
    Boolean(platform) &&
    domainLevelHighish &&
    (content.band === 'suspicious' || content.band === 'high');

  // QA2 (Q1): platform sayfası gerçekten çekilip incelenmedikçe 'high'
  // güven verilmez; mesaj metni tek başına 'içerik incelendi' sayılmaz.
  const platformPageVerified = Boolean(platform) && input.landingFetched;

  let confidence: TrustBreakdown['confidence'];
  if (!analyzed) {
    // Güven tavanı (şartname §2): içerik incelenmediyse asla 'high'.
    confidence = domainLevelHighish ? 'limited' : 'low';
  } else if (platform && !platformPageVerified) {
    confidence = domainLevelHighish ? 'limited' : 'low';
  } else if (level === 'high' && content.band === 'low') {
    confidence = 'high';
  } else {
    confidence = 'low';
  }

  let headline: string;
  if (platformAbuse) {
    headline = platform
      ? `Güvenilir platform istismarı şüphesi: alan adı temiz (${platform}) ama içerik oltalama işaretleri taşıyor.`
      : 'Alan adı temiz görünüyor ama içerik oltalama işaretleri taşıyor: güvenilir platform istismarı şüphesi.';
  } else if (platform && !platformPageVerified && analyzed) {
    // QA2 (Q1): platform URL'si var ama platform sayfası okunamadı/okunmadı;
    // mesaj metni tek başına içerik kanıtı sayılmaz.
    headline = 'Platform sayfasının içeriği doğrulanamadı; güvenli denemez.';
  } else if (!analyzed && domainLevelHighish) {
    headline = 'Alan adı temiz görünüyor ama içerik doğrulanamadı; güvenli denemez.';
  } else if (confidence === 'high') {
    headline = 'Alan adı güvenilir ve incelenen içerikte belirgin oltalama işareti yok.';
  } else if (level === 'low' && content.band === 'low') {
    // QA2 (Q8): alan adı güvenilir DEĞİLken nihai karar alan adı risk
    // sinyallerine dayanır; 'Belirgin risk bulunamadı' denmez.
    headline = 'Alan adı güvenilir değil; nihai karar alan adı risk sinyallerine dayanıyor.';
  } else if (level === 'low' && content.band !== 'low') {
    headline = 'Alan adı güvenilir değil ve içerikte oltalama işaretleri var.';
  } else if (!platform && level === 'medium' && (content.band === 'suspicious' || content.band === 'high')) {
    // QA2 (Q7): platform dışı, resmi olmayan alan adına 'temiz' denmez.
    headline = 'Alan adı kara listede değil ama doğrulanmış da değil; içerik oltalama işaretleri taşıyor.';
  } else if (content.band !== 'low') {
    headline = 'İçerik oltalama işaretleri taşıyor; karar iki bileşenin birleşimiyle verildi.';
  } else if (finalBand !== 'low') {
    // QA2 (Q8): nihai bant Düşük değilken başlık asla 'Belirgin risk
    // bulunamadı' demez; karar bu durumda alan adı sinyallerine dayanır.
    headline = 'Alan adı risk sinyalleri taşıyor; karar iki bileşenin birleşimiyle verildi.';
  } else {
    headline = 'Belirgin risk bulunamadı; nihai karar iki bileşenin birleşimidir.';
  }

  return { domain, content, confidence, platformAbuse, headline };
}

// Geçmiş/toplu ekranları için: raporda trust varsa onu kullan, yoksa saf
// girdilerden yeniden hesapla (eski kayıtlar bozulmadan okunur).
export function computeTrustBreakdown(
  report: AnalysisReport,
  thresholds?: Thresholds
): TrustBreakdown {
  return buildTrustBreakdown({
    urls: report.urls,
    signals: report.signals,
    hasMessageText: report.inputKinds.includes('text'),
    landingFetched: report.urls.some((finding) => finding.landing?.fetched === true),
    imageAnalyzed:
      report.inputKinds.includes('image') &&
      (Boolean(report.exif?.present) || Boolean(report.ai.used)),
    thresholds: thresholds ?? DEFAULT_THRESHOLDS,
    contentAllDomainsOfficial: deriveAllDomainsOfficialForReport(report.urls),
    // Eski kayıtlarda kural skoru ayrı saklanmaz; raporun nihai skoru bant
    // tahmini için yeterlidir.
    ruleRiskScore: report.riskScore,
  });
}

export function trustForReport(
  report: AnalysisReport,
  thresholds?: Thresholds
): TrustBreakdown {
  return report.trust ?? computeTrustBreakdown(report, thresholds);
}
