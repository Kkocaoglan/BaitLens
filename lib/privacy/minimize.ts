// lib/privacy/minimize.ts
// Tarayıcı depolamasına yazılan rapor özeti. Mesaj metni, kanıt alıntıları, URL
// sorguları, sayfa içeriği ve modelin yazdığı metinler diske inmez; değişim
// takibi için gereken puan, kural kimliği, alan adı ve içerik özeti kalır.
import type { AnalysisReport, Signal, UrlFinding } from '@/lib/types';

const REDACTED_MARK = '?#';

function shortHash(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash = Math.imul(hash ^ value.charCodeAt(i), 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// Yol parçası kişiye özel bir anahtar, kimlik numarası veya e-posta olabilir mi?
function isSensitiveSegment(segment: string): boolean {
  return (
    /@|%40|\d{6,}|[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-/i.test(segment) ||
    // Tireyle bölünmüş anahtar: "davet-ab12cd34ef". "iphone-15-pro-256gb" ürün adıdır.
    segment.split(/[-_.]/).some((part) => part.length >= 8 && /\d/.test(part) && /[a-z]/i.test(part)) ||
    (segment.length >= 20 && /\d/.test(segment) && /[a-z]/i.test(segment) && !segment.includes('-'))
  );
}

/**
 * Tarama anahtarının saklanabilir biçimi. Sorgu veya kişiye özel görünen yol
 * varsa değerin yerine kısa özeti yazılır; aynı bağlantı yine eşleşir.
 */
export function redactScanKey(key: string): string {
  if (!key || key.includes(REDACTED_MARK)) return key;
  const queryAt = key.indexOf('?');
  const base = queryAt < 0 ? key : key.slice(0, queryAt);
  const [host, ...segments] = base.split('/');
  const pathSensitive = segments.some(isSensitiveSegment);
  if (queryAt < 0 && !pathSensitive) return key;
  return `${pathSensitive ? host : base}${REDACTED_MARK}${shortHash(key)}`;
}

/** Sorgusu saklanmamış bir kayıt aynı adrese yeniden gönderilemez. */
export function isRedactedScanKey(key: string): boolean {
  return key.includes(REDACTED_MARK);
}

export function redactUrl(raw: string): string {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return url.protocol;
    const sensitive = url.pathname.split('/').some(isSensitiveSegment);
    return `${url.protocol}//${url.host}${sensitive ? '/' : url.pathname}`;
  } catch {
    return '';
  }
}

function minimizeSignal(signal: Signal): Signal {
  return {
    id: signal.id,
    category: signal.category,
    severity: signal.severity,
    weight: signal.weight,
    // Model başlığı kullanıcının mesajından alıntı taşıyabilir.
    title: signal.source === 'ai' ? signal.id : signal.title,
    detail: '',
    source: signal.source,
    ...(signal.contribution !== undefined ? { contribution: signal.contribution } : {}),
  };
}

function minimizeUrl(finding: UrlFinding): UrlFinding {
  const { fingerprint, usom } = finding;
  return {
    input: redactUrl(finding.input) || finding.hostname,
    ...(finding.finalUrl ? { finalUrl: redactUrl(finding.finalUrl) } : {}),
    hostname: finding.hostname,
    registrableDomain: finding.registrableDomain,
    tld: finding.tld,
    isPunycode: finding.isPunycode,
    skeleton: finding.skeleton,
    ...(finding.matchedBrand ? { matchedBrand: finding.matchedBrand } : {}),
    redirectChain: (finding.redirectChain ?? []).map(redactUrl),
    ...(finding.domainAgeDays !== undefined ? { domainAgeDays: finding.domainAgeDays } : {}),
    ...(finding.domainAgeSource ? { domainAgeSource: finding.domainAgeSource } : {}),
    isShortener: finding.isShortener,
    ...(finding.isUserContentHost !== undefined ? { isUserContentHost: finding.isUserContentHost } : {}),
    ...(finding.trustedPlatform ? { trustedPlatform: finding.trustedPlatform } : {}),
    ...(finding.origin ? { origin: finding.origin } : {}),
    ...(usom ? { usom: { checked: usom.checked, listed: usom.listed, entries: [] } } : {}),
    ...(fingerprint
      ? {
          fingerprint: {
            finalUrl: redactUrl(fingerprint.finalUrl),
            ...(fingerprint.status !== undefined ? { status: fingerprint.status } : {}),
            ...(fingerprint.contentHash ? { contentHash: fingerprint.contentHash } : {}),
            passwordFields: fingerprint.passwordFields,
            cardFields: fingerprint.cardFields,
            tcknFields: fingerprint.tcknFields,
            formActions: (fingerprint.formActions ?? []).map(redactUrl).filter(Boolean),
            fetchedAt: fingerprint.fetchedAt,
          },
        }
      : {}),
    signals: [],
  };
}

export function minimizeReport(report: AnalysisReport): AnalysisReport {
  if (report.minimized) return report;
  const aiIds = new Set(report.signals.filter((s) => s.source === 'ai').map((s) => s.id));
  const { trust, claimedBrand, ai } = report;
  return {
    id: report.id,
    createdAt: report.createdAt,
    minimized: true,
    inputKinds: report.inputKinds,
    analyzedText: '',
    riskScore: report.riskScore,
    band: report.band,
    verdictTitle: report.verdictTitle,
    summary: '',
    // Kimliği olmayan marka adı modelden gelmiş olabilir.
    ...(claimedBrand?.brandId ? { claimedBrand } : {}),
    urls: report.urls.map(minimizeUrl),
    ...(report.scanKey ? { scanKey: redactScanKey(report.scanKey) } : {}),
    ...(trust
      ? {
          trust: {
            ...trust,
            content: {
              ...trust.content,
              topSignals: trust.content.topSignals.map((s) =>
                aiIds.has(s.id) ? { ...s, title: s.id } : s
              ),
            },
          },
        }
      : {}),
    signals: report.signals.map(minimizeSignal),
    categoryScores: report.categoryScores,
    recommendations: report.recommendations,
    ai: {
      used: ai.used,
      ...(ai.model ? { model: ai.model } : {}),
      ...(ai.requested !== undefined ? { requested: ai.requested } : {}),
      ...(ai.fallback !== undefined ? { fallback: ai.fallback } : {}),
      ...(ai.failureKind ? { failureKind: ai.failureKind } : {}),
      ...(ai.piiMasked !== undefined ? { piiMasked: ai.piiMasked } : {}),
    },
    engineVersion: report.engineVersion,
  };
}
