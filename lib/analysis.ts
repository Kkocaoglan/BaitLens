// Shared analysis. A null service adapter disables every external stage.
import { bankPhoneSignal } from '@/lib/analyzers/bankPhone';
import { callbackScamSignal } from '@/lib/analyzers/callbackScam';
import { accountLureSignal, scamPatternSignals } from '@/lib/analyzers/scamPatterns';
import { senderInfraSignals } from '@/lib/analyzers/senderInfra';
import { getDomain } from 'tldts';
import { buildRecommendations, buildSummary } from '@/lib/advice';
import type { aiAvailable, aiSignals, runGemini } from '@/lib/ai/gemini';
import type { AiResult } from '@/lib/ai/gemini';
import { classifyAiFailure, failureMessageFor } from '@/lib/aiFailure';
import { certAgeDays } from '@/lib/analyzers/crt';
import { BRAND_RELATED_DOMAINS } from '@/lib/data/knownGood';
import { exifSignals } from '@/lib/analyzers/exifSignals';
import { extractEntities } from '@/lib/analyzers/extract';
import { intentSignals } from '@/lib/analyzers/intent';
import type { inspectLanding, landingSignals, pageFingerprintFromLanding } from '@/lib/analyzers/landing';
import { checkOfficialSource, CUSTOMER_RELATION, maskIncidentalBrandMentions, speaksAsBrand } from '@/lib/analyzers/officialSource';
import { domainAgeDays, domainAgeSignal } from '@/lib/analyzers/rdap';
import type { followRedirects, redirectSignals } from '@/lib/analyzers/redirect';
import { classifyQrPayload, qrSignals } from '@/lib/analyzers/qr';
import { senderSignals } from '@/lib/analyzers/sender';
import { lookupUsom, checkTargets } from '@/lib/analyzers/usom';
import { maskForAi } from '@/lib/privacy/pii';
import { analyzeText } from '@/lib/analyzers/text';
import {
  analyzeUrl,
  isOfficialDomain,
  isUserContentUrl,
  normalizeUrl,
  severityFor,
} from '@/lib/analyzers/url';
import {
  DEFAULT_FLAGS,
  DEFAULT_THRESHOLDS,
  ENGINE_VERSION,
  LIMITS,
  TRUST_SPLIT,
  weightOf,
} from '@/lib/config';
import type { Thresholds } from '@/lib/config';
import { scanKeyFor } from '@/lib/compare';
import { SUMMARY_AI_FALLBACK_SUFFIX_EN } from '@/lib/i18n/report-en';
import { localizeReport, localizeSignals } from '@/lib/localizeReport';
import type { ReportLang } from '@/lib/localizeReport';
import { BRANDS, findBrandsInText } from '@/lib/data/brands';
import {
  aiUncorroboratedCapEngaged,
  bandForScore,
  dedupeSignals,
  scoreSignals,
  sortSignals,
  verdictTitle,
} from '@/lib/scoring';
import { squeezeRuns } from '@/lib/textLimits';
import { buildTrustBreakdown } from '@/lib/trust';
import type {
  AiFailureKind,
  AnalysisReport,
  AnalyzeRequest,
  Brand,
  ClaimedBrand,
  InputKind,
  Signal,
  TrustBreakdown,
  UrlFinding,
} from '@/lib/types';

const MAX_URLS = 5;
const MENTION_WEIGHT = 0.15;
const HOSTED_BANK_WEIGHT = 0.4;
// Etkinlik ve işe alım duyurusu form kullanabilir. Yalnız ilk "Konu:" satırında
// aranır; "kart hareketleri" gibi hesap bilgisi hiçbir zaman forma gönderilmez.
const BANK_EVENT_SUBJECT_RE =
  /^(?:Kimden:[^\n]*\n)?Konu:[^\n]*(?:[iİ]şe alım|staj başvurusu|seminer|kariyer günleri)/iu;
const OFFER_RE = /indirim|kampanya|%\s?\d|\d\s?%/i;
const MAX_QR_PAYLOADS = 3;
const MAX_LANDING_FETCHES = 3;

// Kalan süre bu eşiğin altındaysa bir sonraki ağ aşaması atlanır (LIMITS.minStageBudgetMs).
type UrlOrigin = NonNullable<UrlFinding['origin']>;

interface CandidateEntry {
  url: string;
  origin: UrlOrigin;
}

function parseImageBase64(
  rawBase64?: string,
  fallbackMime?: string
): { base64: string; mime?: string } {
  if (!rawBase64) return { base64: '', mime: fallbackMime };
  const trimmed = rawBase64.trim();
  if (!trimmed) return { base64: '', mime: fallbackMime };

  const match = /^data:([^;]+);base64,(.+)$/s.exec(trimmed);
  if (match) {
    return {
      mime: fallbackMime?.trim() || match[1] || 'image/png',
      base64: match[2].trim(),
    };
  }
  return {
    mime: fallbackMime?.trim(),
    base64: trimmed,
  };
}

function registrableDomainOf(urlOrHost: string): string {
  return getDomain(urlOrHost) ?? urlOrHost;
}

// QA2 (madde 1a): yönlendirme zinciri resmi marka / bilinen-iyi bir alan adında
// bitiyorsa (kullanıcı içeriği barındırıcısı ya da güvenilir platform DEĞİL —
// isOfficialDomain bunları zaten dışlar) ve USOM listelememişse
// redirect.cross_domain, redirect.too_many ve son URL'den doğan
// domain.long_url sinyalleri ağırlık 0 bilgi sinyaline dönüşür ("Yönlendirme
// resmi siteye ulaşıyor"). domain.shortener aynen kalır: kısaltıcı hedefi
// gizlediği için bağımsız bir işarettir.
const OFFICIAL_LANDING_SOFTEN_IDS: ReadonlySet<string> = new Set([
  'redirect.cross_domain',
  'redirect.too_many',
  'domain.long_url',
  // Denge seti (madde 13): resmi sitenin kendi yolu ('/kampanyalar', '/giris')
  // son URL'den phish_keywords üretir; zincir resmi alanda bittiğinde bu da
  // zayıf bilgiye dönüşür. domain.shortener aynen kalır.
  'domain.phish_keywords',
]);

function softenOfficialLandingSignals(finding: UrlFinding): void {
  if (finding.redirectChain.length < 2) return;
  if (finding.usom?.checked && finding.usom.listed) return;
  const finalUrl =
    finding.finalUrl ?? finding.redirectChain[finding.redirectChain.length - 1];
  if (!finalUrl) return;
  const finalDomain = getDomain(finalUrl)?.toLowerCase();
  if (!finalDomain || !isOfficialDomain(finalDomain, finalUrl)) return;
  for (const signal of finding.signals) {
    if (OFFICIAL_LANDING_SOFTEN_IDS.has(signal.id) && signal.weight > 0) {
      signal.weight = 0;
      signal.severity = 'info';
      signal.title = 'Yönlendirme resmi siteye ulaşıyor';
    }
  }
}

function findingIsUserContent(finding: UrlFinding): boolean {
  return Boolean(
    finding.isUserContentHost ||
      finding.signals.some((s) => s.id === 'domain.user_content_host') ||
      isUserContentUrl(finding.input) ||
      (finding.finalUrl ? isUserContentUrl(finding.finalUrl) : false)
  );
}

function collectCandidateUrls(
  rawCandidates: string[],
  origin: UrlOrigin,
  seenNormalized: Set<string>,
  remainingSlots: number
): CandidateEntry[] {
  const result: CandidateEntry[] = [];
  for (const raw of rawCandidates) {
    if (result.length >= remainingSlots) break;
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const normalized = normalizeUrl(trimmed)?.href ?? trimmed;
    if (seenNormalized.has(normalized)) continue;

    seenNormalized.add(normalized);
    result.push({ url: normalized, origin });
  }
  return result;
}

// Tek başına bir markaya bağlanamayacak genel kelimeler (ör. 'kargo' satırı
// hiçbir marka ile eşleşmemeli; 'PTT Kargo' yalnızca 'ptt' tam/kelime eşleşmesi ile).
const GENERIC_BRAND_WORDS = new Set([
  'kargo',
  'banka',
  'bank',
  'destek',
  'müşteri',
  'musteri',
  'hizmet',
]);

function escapeRegExpInput(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesAsWholeWord(queryVariant: string, candidateLower: string): boolean {
  const pattern = new RegExp(
    `(?<![a-z0-9])${escapeRegExpInput(candidateLower)}(?![a-z0-9])`,
    'i'
  );
  return pattern.test(queryVariant);
}

export function matchBrandByNameOrAlias(claimedBrandName: string): Brand | undefined {
  const query = claimedBrandName.trim();
  if (!query) return undefined;

  const queryVariants = [query.toLowerCase(), query.toLocaleLowerCase('tr-TR')];

  const candidatesOf = (brand: Brand): string[] => [brand.name, ...brand.aliases];

  // 1) Tam eşleşme.
  const exact = BRANDS.find((brand) =>
    candidatesOf(brand).some((candidate) => {
      if (GENERIC_BRAND_WORDS.has(candidate.toLowerCase())) return false;
      const cLower = candidate.toLowerCase();
      const cTr = candidate.toLocaleLowerCase('tr-TR');
      return queryVariants.includes(cLower) || queryVariants.includes(cTr);
    })
  );
  if (exact) return exact;

  // 2) Kelime sınırlı eşleşme: alias, sorgu içinde bağımsız bir kelime olmalı.
  for (const brand of BRANDS) {
    for (const candidate of candidatesOf(brand)) {
      const cLower = candidate.toLowerCase();
      if (GENERIC_BRAND_WORDS.has(cLower)) continue;
      if (cLower.length < 3) continue;
      const cTr = candidate.toLocaleLowerCase('tr-TR');
      if (
        queryVariants.some(
          (q) => matchesAsWholeWord(q, cLower) || matchesAsWholeWord(q, cTr)
        )
      ) {
        return brand;
      }
    }
  }

  return undefined;
}

// Alan adı metinde örnek olarak mı anılıyor? Farkındalık/uyarı metinleri sahte
// adresleri tıklanacak eylem bağlantısı olarak değil örnek olarak verir:
// 'ptt-kargo-takip.com gibi sahte sitelere ...', 'örneğin ptt-kargo-takip.com'.
function isMentionedAsExample(text: string, domain: string): boolean {
  if (!domain) return false;
  const folded = text.toLocaleLowerCase('tr-TR');
  const idx = folded.indexOf(domain.toLowerCase());
  if (idx < 0) return false;
  const before = folded.slice(Math.max(0, idx - 24), idx);
  const after = folded.slice(idx + domain.length, idx + domain.length + 24);
  const exampleWord = /(?:gibi|örneğin|orneğin|sahte)/;
  return exampleWord.test(before.trimEnd().slice(-12)) || exampleWord.test(after.trimStart().slice(0, 12));
}

function buildRuleContext(findings: UrlFinding[]): string {
  if (findings.length === 0) {
    return 'Metinde veya girdide analiz edilen URL yok.';
  }

  return findings
    .map((f) => {
      // Yalnızca normalize edilmiş host ve registrable domain yazılır; ham URL
      // yolu/sorgusu (kullanıcı girdisi) prompt'a hiçbir zaman aktarılmaz.
      const domain = f.registrableDomain || f.hostname;
      if (!domain) {
        return null;
      }
      const finalDomain = f.finalUrl ? getDomain(f.finalUrl) : null;
      const redirectNote =
        finalDomain && finalDomain !== domain ? ` -> ${finalDomain}` : '';
      const brandNote = f.matchedBrand
        ? `${f.matchedBrand.brandId} (${f.matchedBrand.kind})`
        : 'yok';
      const sigIds = f.signals.map((s) => s.id).join(', ') || 'yok';
      return `- Alan adı: ${domain}${redirectNote} | Eşleşen marka: ${brandNote} | Sinyaller: ${sigIds}`;
    })
    .filter((line): line is string => line !== null)
    .join('\n');
}

// F8: Gemini'ye giden metin, kural motoru metninin tamamı olsa bile baştan
// aiTextHeadChars + sondan aiTextTailChars karakterle sınırlıdır ('… [kısaltıldı] …'
// işaretiyle). Kural motoru ve rapordaki analyzedText tam metni kullanır.
function truncateTextForAi(text: string): string {
  const head = LIMITS.aiTextHeadChars;
  const tail = LIMITS.aiTextTailChars;
  if (text.length <= head + tail) {
    return text;
  }
  return `${text.slice(0, head)} … [kısaltıldı] … ${text.slice(
    Math.max(0, text.length - tail)
  )}`;
}

export interface Services {
  aiAvailable: typeof aiAvailable;
  aiSignals: typeof aiSignals;
  runGemini: typeof runGemini;
  inspectLanding: typeof inspectLanding;
  landingSignals: typeof landingSignals;
  pageFingerprintFromLanding: typeof pageFingerprintFromLanding;
  followRedirects: typeof followRedirects;
  redirectSignals: typeof redirectSignals;
}

export async function runAnalysis(
  services: Services | null,
  req: AnalyzeRequest,
  deps?: {
    gemini?: typeof runGemini;
    follow?: typeof followRedirects;
    age?: typeof domainAgeDays;
    now?: () => Date;
    thresholds?: Thresholds;
    domainAgeLookup?: boolean;
    usom?: typeof lookupUsom;
    usomLookup?: boolean;
    landing?: typeof inspectLanding;
    cert?: typeof certAgeDays;
    pageInspection?: boolean;
    certLookup?: boolean;
    // Kriz 3 testleri için global süre bütçesi aşımı (varsayılan LIMITS.totalBudgetMs).
    totalBudgetMs?: number;
    // Eklenti: e-postadaki bağlantı hedefleri metinden bağımsız verilir, böylece
    // metin sınırı veya öndeki yem bağlantılar bir hedefi inceleme dışı bırakamaz.
    linkUrls?: string[];
    maxUrls?: number;
  }
): Promise<AnalysisReport> {
  const geminiFn = deps?.gemini ?? services?.runGemini;
  const followFn = deps?.follow ?? services?.followRedirects;
  const ageFn = deps?.age ?? domainAgeDays;
  const nowFn = deps?.now ?? (() => new Date());
  const maxUrls = deps?.maxUrls ?? MAX_URLS;
  const thresholds = deps?.thresholds ?? DEFAULT_THRESHOLDS;
  const shouldLookupAge = deps?.domainAgeLookup ?? DEFAULT_FLAGS.domainAgeLookup;
  const shouldLookupUsom = deps?.usomLookup ?? DEFAULT_FLAGS.usomLookup;
  const usomFn = deps?.usom ?? lookupUsom;
  const landingFn = deps?.landing ?? services?.inspectLanding;
  const certFn = deps?.cert ?? certAgeDays;
  const shouldInspectPages = deps?.pageInspection ?? DEFAULT_FLAGS.pageInspection;
  const shouldLookupCert = deps?.certLookup ?? DEFAULT_FLAGS.certLookup;

  // Global süre bütçesi: tüm ağ aşamaları tek bir son tarihe tabidir. Kalan süre
  // en az bir aşamanın yapılmasına yetmiyorsa aşama atlanır ve rapora not düşülür.
  const deadline = Date.now() + (deps?.totalBudgetMs ?? LIMITS.totalBudgetMs);
  const remainingMs = (): number => Math.max(0, deadline - Date.now());
  const skippedStages: string[] = [];
  const hasStageBudget = (): boolean =>
    remainingMs() >= LIMITS.minStageBudgetMs;
  const stageTimeout = (configuredMs: number): number =>
    Math.min(configuredMs, Math.max(1, remainingMs()));

  const text = typeof req.text === 'string' ? squeezeRuns(req.text).trim().slice(0, LIMITS.maxTextChars) : '';
  const url = typeof req.url === 'string' ? req.url.trim() : '';
  // i18n: rapor dili (yalnız sunum; tespit/skor davranışı değişmez).
  const lang: ReportLang = req.options.lang === 'en' ? 'en' : 'tr';
  const { base64: imageBase64, mime: imageMime } = parseImageBase64(
    req.imageBase64,
    req.imageMime
  );

  // QR içerikleri tarayıcıda çözülür; sunucu yalnızca statik analiz yapar.
  // F22: qrPayloads de bir girdidir — yalnızca QR içeren istek empty_input
  // döndürmemeli.
  const qrPayloadsRaw = Array.isArray(req.qrPayloads)
    ? req.qrPayloads.slice(0, MAX_QR_PAYLOADS)
    : [];
  const qrInfos = qrPayloadsRaw
    .map((payload) => classifyQrPayload(String(payload)))
    .filter((info) => info.raw.length > 0);
  const qrUrlCandidates = qrInfos
    .filter((info) => info.kind === 'url' && typeof info.url === 'string')
    .map((info) => info.url as string);

  if (!text && !url && !imageBase64 && qrInfos.length === 0) {
    throw new Error('empty_input');
  }

  if (imageBase64 && imageBase64.length * 0.75 > LIMITS.maxImageBytes) {
    throw new Error('image_too_large');
  }

  const inputKinds: InputKind[] = [];
  if (text) inputKinds.push('text');
  if (url) inputKinds.push('url');
  if (imageBase64) inputKinds.push('image');

  const baseText = [text, url].filter(Boolean).join('\n');
  const seenUrls = new Set<string>();

  const analyzeBatch = async (
    entries: CandidateEntry[],
    batchOpts: { network: boolean } = { network: true }
  ): Promise<UrlFinding[]> => {
    if (entries.length === 0) return [];

    const findings = entries.map((entry) => {
      const finding = analyzeUrl(entry.url);
      finding.origin = entry.origin;
      return finding;
    });

    // QR kaynaklı URL'lere sunucudan bağlanılmaz: yönlendirme takibi ve alan adı
    // yaş sorgusu uygulanmaz (yalnızca statik analiz + USOM). ARCHITECTURE.md §10.
    if (services && followFn && req.options.followRedirects) {
      if (batchOpts.network && hasStageBudget()) {
        await Promise.all(
          findings.map(async (finding, index) => {
            if (entries[index]?.origin === 'qr') {
              return;
            }
            const targetUrl = entries[index].url;
            try {
              const res = await followFn(targetUrl, {
                maxHops: LIMITS.redirectMaxHops,
                timeoutMs: stageTimeout(LIMITS.redirectTimeoutMs),
              });
              finding.redirectChain = Array.isArray(res.chain) ? res.chain : [];
              if (res.finalUrl) {
                finding.finalUrl = res.finalUrl;
              }
              if (finding.redirectChain.length > 0) {
                finding.signals.push(...services.redirectSignals(finding.redirectChain, registrableDomainOf));
              }
              if (res.finalUrl) {
                const finalFinding = analyzeUrl(res.finalUrl);
                const domainChanged =
                  finalFinding.registrableDomain &&
                  finalFinding.registrableDomain.toLowerCase() !==
                    finding.registrableDomain.toLowerCase();
                const finalIsUserContent = Boolean(finalFinding.isUserContentHost);
                if (domainChanged || finalIsUserContent) {
                  finding.signals.push(
                    ...finalFinding.signals.filter(
                      (s) => !finalIsUserContent || s.id !== 'domain.official'
                    )
                  );
                  if (finalIsUserContent) {
                    finding.isUserContentHost = true;
                    finding.signals = finding.signals.filter((s) => s.id !== 'domain.official');
                  }
                  if (!finding.matchedBrand && finalFinding.matchedBrand) {
                    finding.matchedBrand = finalFinding.matchedBrand;
                  }
                }
              }
              finding.signals = dedupeSignals(finding.signals);
            } catch {
              // Redirect lookup failure should not break rule analysis.
            }
          })
        );
      } else if (batchOpts.network) {
        skippedStages.push('redirect');
      }
    }

    if (services && shouldLookupAge) {
      if (batchOpts.network && hasStageBudget()) {
        const domainsToLookup = new Set<string>();
      for (const finding of findings) {
        if (finding.origin === 'qr') {
          continue;
        }
        if (
          finding.registrableDomain &&
          !isOfficialDomain(finding.registrableDomain, finding.input)
        ) {
          domainsToLookup.add(finding.registrableDomain);
        }
        if (finding.finalUrl) {
          const finalDomain = getDomain(finding.finalUrl);
          if (
            finalDomain &&
            finalDomain !== finding.registrableDomain &&
            !isOfficialDomain(finalDomain, finding.finalUrl)
          ) {
            domainsToLookup.add(finalDomain);
          }
        }
      }

      if (domainsToLookup.size > 0) {
        const ageEntries = await Promise.all(
          Array.from(domainsToLookup).map(async (domain) => {
            try {
              const days = await ageFn(domain, stageTimeout(LIMITS.rdapTimeoutMs));
              return [domain, days] as const;
            } catch {
              return [domain, undefined] as const;
            }
          })
        );
        const ageByDomain = new Map<string, number | undefined>(ageEntries);

        for (const finding of findings) {
          if (finding.registrableDomain && ageByDomain.has(finding.registrableDomain)) {
            const days = ageByDomain.get(finding.registrableDomain);
            finding.domainAgeDays = days;
            const ageSignal = domainAgeSignal(days, finding.registrableDomain);
            if (ageSignal) {
              finding.signals.push(ageSignal);
            }
          }

          if (finding.finalUrl) {
            const finalDomain = getDomain(finding.finalUrl);
            if (
              finalDomain &&
              finalDomain !== finding.registrableDomain &&
              ageByDomain.has(finalDomain)
            ) {
              const finalDays = ageByDomain.get(finalDomain);
              const finalAgeSignal = domainAgeSignal(finalDays, finalDomain);
              if (finalAgeSignal) {
                finding.signals.push(finalAgeSignal);
              }
            }
          }

          finding.signals = dedupeSignals(finding.signals);
        }
      }
      } else if (batchOpts.network) {
        skippedStages.push('rdap');
      }
    }

    // Sertifika şeffaflığı (crt.sh): RDAP'tan yaş alınamayan resmi olmayan alan
    // adları için yedek yaş kaynağı. domainAgeSignal aynı şekilde uygulanır.
    if (services && shouldLookupCert) {
      if (batchOpts.network && hasStageBudget()) {
      const certTargets = new Set(
        findings
          .filter((finding) => finding.origin !== 'qr')
          .filter((finding) => finding.domainAgeDays === undefined)
          .filter(
            (finding) =>
              Boolean(finding.registrableDomain) &&
              !isOfficialDomain(finding.registrableDomain, finding.input)
          )
          .map((finding) => finding.registrableDomain)
      );

      if (certTargets.size > 0) {
        const certEntries = await Promise.all(
          Array.from(certTargets).map(async (domain) => {
            try {
              const days = await certFn(domain, stageTimeout(LIMITS.crtTimeoutMs));
              return [domain, days] as const;
            } catch {
              return [domain, undefined] as const;
            }
          })
        );
        const certByDomain = new Map<string, number | undefined>(certEntries);

        for (const finding of findings) {
          if (finding.domainAgeDays !== undefined) continue;
          const days = certByDomain.get(finding.registrableDomain);
          if (days !== undefined) {
            finding.domainAgeDays = days;
            finding.domainAgeSource = 'crt';
            const ageSignal = domainAgeSignal(days, finding.registrableDomain);
            if (ageSignal) {
              finding.signals.push(ageSignal);
              finding.signals = dedupeSignals(finding.signals);
            }
          }
        }
      }
      } else if (batchOpts.network) {
        skippedStages.push('crt');
      }
    }

    // Hedef sayfa incelemesi (PhishIntention) + Kriz 1 parmak izi: QR kaynaklı
    // URL'lere sunucudan bağlanılmaz. Sayfa yalnızca metin olarak çekilir,
    // hiçbir kod çalıştırılmaz ve gövde pageMaxBytes ile sınırlandırılır.
    // Resmi alan adlarında sinyal ÜRETİLMEZ (mevcut davranış); ancak Kriz 1
    // değişim takibi için birincil (kullanıcı girişli) resmi URL'nin parmak
    // izi de çıkarılır.
    if (services && landingFn && shouldInspectPages && req.options.followRedirects) {
      if (batchOpts.network && hasStageBudget()) {
      const inspected = findings
        .map((finding, index) => ({ finding, origin: entries[index]?.origin }))
        .filter((item) => item.origin !== 'qr');

      // Kriz 1: resmi alan adındaki birincil URL'ler — yalnızca parmak izi.
      // Girdi resmi ama yönlendirme resmi olmayan bir adrese çıkıyorsa hedef
      // sayfa normal incelemeden geçer (sinyaller üretilir).
      const primaryOfficialTargets = inspected
        .filter((item) => item.origin === 'url')
        .filter((item) => {
          const inputOfficial = item.finding.registrableDomain
            ? isOfficialDomain(item.finding.registrableDomain, item.finding.input)
            : false;
          if (!inputOfficial) return false;
          const finalDomain = item.finding.finalUrl
            ? getDomain(item.finding.finalUrl)
            : undefined;
          const finalOfficial = finalDomain
            ? isOfficialDomain(finalDomain, item.finding.finalUrl)
            : true;
          return finalOfficial;
        })
        .slice(0, MAX_LANDING_FETCHES)
        .map((item) => ({
          finding: item.finding,
          url: item.finding.finalUrl ?? item.finding.input,
          fingerprintOnly: true,
        }));

      const officialInputs = new Set(primaryOfficialTargets.map((t) => t.finding.input));

      const pageTargets = inspected
        .filter((item) => {
          const inputOfficial = item.finding.registrableDomain
            ? isOfficialDomain(item.finding.registrableDomain, item.finding.input)
            : false;
          const finalDomain = item.finding.finalUrl
            ? getDomain(item.finding.finalUrl)
            : undefined;
          const finalOfficial = finalDomain
            ? isOfficialDomain(finalDomain, item.finding.finalUrl)
            : inputOfficial;
          return !(inputOfficial && finalOfficial);
        })
        .filter((item) => !officialInputs.has(item.finding.input))
        .slice(0, MAX_LANDING_FETCHES)
        .map((item) => ({
          finding: item.finding,
          url: item.finding.finalUrl ?? item.finding.input,
          fingerprintOnly: false,
        }));

      await Promise.all(
        [...pageTargets, ...primaryOfficialTargets].map(async (target) => {
          try {
            const info = await landingFn(target.url, {
              timeoutMs: stageTimeout(LIMITS.pageFetchTimeoutMs),
              maxBytes: LIMITS.pageMaxBytes,
            });
            // Kriz 1: her incelenen sayfa için parmak izi üretilir.
            target.finding.fingerprint = services.pageFingerprintFromLanding(info, target.url, nowFn());

            // visibleText yalnızca pipeline içindir; rapora giden landing
            // nesnesinden çıkarılır.
            const { visibleText, ...landingForReport } = info;

            if (!target.fingerprintOnly) {
              target.finding.landing = landingForReport;

              const inspectedRegistrable = getDomain(target.url) ?? '';
              let pageHost = '';
              try {
                pageHost = new URL(target.url).hostname.toLowerCase();
              } catch {
                pageHost = '';
              }

              // QA2 (madde 1b): son sayfa resmi/bilinen-iyi alan adındaysa hedef
              // sayfanın METNİ kural motorundan geçirilmez (yalnız parmak izi ve
              // yapısal sinyaller alınır); resmi sayfa metni ("Dondurulmuş gıda"
              // kategorisi vb.) dil sinyali üretmez. Güvenilir platform ve
              // kullanıcı içeriği barındırıcıları bu kuralın DIŞINDA —
              // isOfficialDomain onlarda false döndürür, tam incelenmeye devam
              // eder (Kriz 2).
              const pageIsOfficial = isOfficialDomain(inspectedRegistrable, target.url);

              target.finding.signals.push(
                ...services.landingSignals(info, {
                  pageHost,
                  pageRegistrable: inspectedRegistrable,
                  isOfficial: pageIsOfficial,
                })
              );

              // Kriz 1: sayfanın görünür metni kural motorundan geçer; çıkan
              // dil/hassas veri sinyalleri o finding'e yazılır (span'siz, detail
              // notu eklenerek). Zamanla temizden oltalamaya dönüşen sayfanın
              // skoru böylece yükselir. Resmi son sayfada atlanır (QA2 1b).
              if (!pageIsOfficial && visibleText && visibleText.trim()) {
                const pageTextSignals = analyzeText(visibleText)
                  .filter(
                    (s) => s.category === 'language' || s.category === 'sensitive_data'
                  )
                  .map((s) => ({
                    ...s,
                    spans: undefined,
                    detail: `${s.detail} (hedef sayfa içeriğinde)`,
                  }));
                target.finding.signals.push(...pageTextSignals);
              }

              target.finding.signals = dedupeSignals(target.finding.signals);
            }
          } catch {
            // Sayfa incelemesi asla analizi bloklamaz.
          }
        })
      );
      } else if (batchOpts.network) {
        skippedStages.push('landing');
      }
    }

    return findings;
  };

  const normalizedInputUrl = url ? normalizeUrl(url)?.href : undefined;
  const baseExtraction = baseText ? extractEntities(baseText) : undefined;
  const extractedBaseUrls = baseExtraction?.urls ?? [];

  // Gizlenmiş (defanged) bağlantı yazımı: '[.]', 'hxxp' gibi yazılmış ve refang
  // ile çözülen URL'ler zayıf bir sinyal üretir (güvenlik araştırmacıları da
  // defang yazar; ağırlık 0.15).
  const extractionSignals: Signal[] = [];
  if (baseExtraction && baseExtraction.defangedUrls.length > 0) {
    const weight = weightOf('domain.defanged');
    extractionSignals.push({
      id: 'domain.defanged',
      category: 'domain',
      severity: severityFor(weight),
      weight,
      title: 'Gizlenmiş bağlantı yazımı',
      detail:
        'Bağlantı, otomatik çıkarımı ve filtreleri atlatmak için "[.]", "hxxp" gibi gizlenmiş yazımla verilmiş olabilir. Bu yazım güvenlik araştırmacıları tarafından da kullanıldığı için tek başına kanıt değildir; bağlantıyı resmi kaynaktan doğrulayın.',
      evidence: baseExtraction.defangedUrls.join(', '),
      source: 'rule',
    });
  }
  const initialCandidates: CandidateEntry[] = [
    ...collectCandidateUrls(
      normalizedInputUrl ? [normalizedInputUrl] : [],
      'url',
      seenUrls,
      maxUrls
    ),
    // QR hedefi (en fazla MAX_QR_PAYLOADS) metinden önce yer alır: gözle
    // okunamaz ve öndeki bağlantılar onu inceleme dışı bırakmamalıdır.
    ...collectCandidateUrls(qrUrlCandidates, 'qr', seenUrls, maxUrls - seenUrls.size),
    ...collectCandidateUrls(deps?.linkUrls ?? [], 'text', seenUrls, maxUrls - seenUrls.size),
    ...collectCandidateUrls(extractedBaseUrls, 'text', seenUrls, maxUrls - seenUrls.size),
  ];
  const skippedUrls = [...qrUrlCandidates, ...(deps?.linkUrls ?? []), ...extractedBaseUrls].filter(
    (raw) => !seenUrls.has(normalizeUrl(raw)?.href ?? raw)
  );
  const totalUrls = seenUrls.size + new Set(skippedUrls).size;
  if (totalUrls > seenUrls.size) {
    extractionSignals.push({
      id: 'meta.url_limit',
      category: 'metadata',
      severity: 'info',
      weight: 0,
      title: 'Bağlantıların bir kısmı incelenmedi',
      detail:
        'Mesajda bir analizde incelenebilenden fazla bağlantı var. Düşük puan, incelenmeyen bağlantılar için bir şey söylemez; onları ayrıca inceleyin.',
      evidence: `${seenUrls.size}/${totalUrls}`,
      source: 'rule',
    });
  }

  const findings = await analyzeBatch(initialCandidates);
  // Modele yalnız en riskli bağlantılar özetlenir.
  const topWeight = (f: UrlFinding) => Math.max(0, ...f.signals.map((s) => s.weight));
  const ruleContext = buildRuleContext(
    findings.length > MAX_URLS
      ? [...findings].sort((a, b) => topWeight(b) - topWeight(a)).slice(0, MAX_URLS)
      : findings
  );

  let aiResult: AiResult | undefined;
  let aiMeta: AnalysisReport['ai'] = { used: false, requested: Boolean(req.options.aiEnabled) };

  // Kriz 3: AI istendi ama yapılamadı → fallback:true + sınıflandırılmış
  // failureKind + Türkçe failureMessage. Eski error alanı aynen korunur
  // (geriye uyumluluk). aiResult varsa iptal edilir → kural motoru sonucu
  // eksiksiz üretilir (zarif bozulma).
  const markAiFallback = (kind: AiFailureKind, rawError: string, model?: string): void => {
    aiResult = undefined;
    aiMeta = {
      used: false,
      requested: true,
      fallback: true,
      failureKind: kind,
      failureMessage: failureMessageFor(kind, req.options.simulateAiFailure),
      ...(model ? { model } : {}),
      ...(rawError ? { error: rawError } : {}),
    };
  };

  // KVKK / kişisel veri koruması: Gemini'ye giden TÜM metin (kullanıcı metni ve
  // kural bağlamı) gönderilmeden önce maskelenir. Kural motoru ve rapordaki
  // analyzedText maskesiz kalır (kullanıcı kendi metnini görür). Görsellerdeki
  // OCR metni modelin kendi çıktısı olduğundan maskeleme uygulanamaz
  // (bkz. README "Sınırlamalar").
  const nothing = { masked: '', count: 0 };
  const baseMask = req.options.aiEnabled ? maskForAi(baseText) : nothing;
  const contextMask = req.options.aiEnabled ? maskForAi(ruleContext) : nothing;
  const piiMaskedCount =
    baseMask.count + contextMask.count;
  // F8: modele yalnızca baştan 5000 + sondan 3000 karakter gider; alıntı
  // doğrulaması da modele GÖNDERİLEN metne karşı yapılır.
  const maskedForAi = truncateTextForAi(baseMask.masked);

  const canRunAi = Boolean(req.options.aiEnabled && (services?.aiAvailable() || deps?.gemini));
  if (req.options.aiEnabled) {
    // Kriz 3 demo: simülasyon istendiyse Gemini HİÇ çağrılmaz, çökme taklit edilir.
    const simulateKind =
      req.options.simulateAiFailure === 'outage' || req.options.simulateAiFailure === 'quota'
        ? req.options.simulateAiFailure
        : undefined;
    // Kriz 3 (QA Q13): kalan global süre 3 sn'den azsa AI hiç denenmez;
    // 'timeout' yedeği verilir (en kötü durum Vercel 60 sn sınırını aşamaz).
    if (simulateKind) {
      markAiFallback(
        'simulated',
        simulateKind === 'quota' ? 'simulated_quota' : 'simulated_outage'
      );
    } else if (remainingMs() < LIMITS.aiMinRemainingMs) {
      markAiFallback('timeout', 'timeout_budget_exhausted');
    } else if (canRunAi && geminiFn) {
      // AI zaman aşımı: kendi üst sınırı ile kalan global bütçenin (aşama
      // payı düşülmüş) küçüğü. Kalan süre yukarıda en az aiMinRemainingMs
      // olduğundan aşama payı güvencededir.
      const aiBudgetMs = Math.min(
        LIMITS.aiTimeoutMs,
        Math.max(1, remainingMs() - LIMITS.minStageBudgetMs)
      );
      try {
        const geminiRes = await geminiFn(
          {
            text: maskedForAi,
            imageBase64: imageBase64 || undefined,
            imageMime,
            ruleContext: contextMask.masked,
            // i18n: EN raporda AI'dan sinyal açıklamalarını İngilizce yazması istenir.
            ...(lang === 'en' ? { lang: 'en' as const } : {}),
          },
          aiBudgetMs
        );
        if (geminiRes.result) {
          aiResult = geminiRes.result;
          aiMeta = {
            used: true,
            requested: true,
            model: geminiRes.model,
            piiMasked: piiMaskedCount,
          };
        } else {
          markAiFallback(
            classifyAiFailure(geminiRes.error),
            geminiRes.error ?? 'ai_error',
            geminiRes.model
          );
        }
      } catch (err) {
        markAiFallback(
          classifyAiFailure(err),
          err instanceof Error ? err.message : 'ai_error'
        );
      }
    } else {
      markAiFallback('no_key', 'no_api_key');
    }
  }

  let ocrText = '';
  if (aiResult) {
    try {
      ocrText = squeezeRuns(aiResult.ocrText ?? '').trim();
      if (ocrText && findings.length < MAX_URLS) {
        const ocrUrls = extractEntities(ocrText).urls;
        const extraCandidates = collectCandidateUrls(
          ocrUrls,
          'ocr',
          seenUrls,
          MAX_URLS - findings.length
        );
        if (extraCandidates.length > 0) {
          // İkinci turda ağ çağrıları yapılmaz (yönlendirme/RDAP/crt/landing
          // atlanır); yalnızca statik analiz + USOM ile puanın şişirilmeden
          // tamamlanması hedeflenir.
          const extraFindings = await analyzeBatch(extraCandidates, { network: false });
          findings.push(...extraFindings);
        }
      }
    } catch (err) {
      // Kriz 3: AI sonucunun işlenmesi (OCR URL çıkarımı) sırasında oluşan
      // istisnalar yedeğe düşürür; rapor her durumda üretilir.
      markAiFallback(
        classifyAiFailure(err),
        err instanceof Error ? err.message : 'ai_processing_error'
      );
      ocrText = '';
    }
  }

  const qrTextLines = qrInfos
    .filter((info) => info.display.length > 0)
    .map((info) => `QR içeriği: ${info.display}`)
    .join('\n');
  // Kullanıcı kaynaklı metin ile OCR metni ayrı tutulur: yalnızca OCR'de bulunan
  // AI alıntıları görsel kaynaklı öz-doğrulama zafiyeti taşır (ağırlık yarıya
  // düşürülür; bkz. aiSignals).
  const userText = squeezeRuns([baseText, qrTextLines].filter(Boolean).join('\n\n'));
  const analyzedText = [userText, ocrText].filter(Boolean).join('\n\n');
  const ocrStart = ocrText ? analyzedText.length - ocrText.length : analyzedText.length;
  const textSignals = analyzedText ? analyzeText(analyzedText) : [];
  // Gönderici taklidi (spoofing): yalnızca yapıştırılan metinde e-posta başlık
  // satırları (From/Kimden, Reply-To/Yanıtla, Return-Path, Sender/Gönderen)
  // varsa sinyal üretir; başlıksız SMS/metinlerde boş döner.
  const senderHeaderSignals = analyzedText ? senderSignals(analyzedText) : [];

  // USOM resmi kara liste sorgusu (benzersiz registrable alan adı başına bir ağ çağrısı).
  if (services && shouldLookupUsom && findings.length > 0) {
    if (!hasStageBudget()) {
      skippedStages.push('usom');
    } else {
      await checkTargets(findings, usomFn, () => hasStageBudget() ? stageTimeout(LIMITS.usomTimeoutMs) : 0);
    }
  }

  // QA2 (madde 1a): resmi siteye varan yönlendirme zincirlerinde cross_domain /
  // too_many / long_url sinyalleri bilgiye dönüşür (USOM sonucu bilindiği için
  // bu adım USOM bloğunun ardından çalışır).
  for (const finding of findings) {
    softenOfficialLandingSignals(finding);
  }

  // Süre bütçesi nedeniyle atlanan dış kontroller rapora bilgi notu olarak eklenir
  // (puana etkisiz, weight 0).
  const budgetSignals: Signal[] = [];
  // Hiç yapılmayan dış kontrol raporda görünür; düşük puan güvence sanılmasın.
  if (findings.length > 0 && (!services || (!shouldLookupUsom && !shouldLookupAge))) {
    budgetSignals.push({
      id: 'meta.offline',
      category: 'metadata',
      severity: 'info',
      weight: 0,
      title: 'Bağlantı dış kaynaklarda kontrol edilmedi',
      detail:
        'Ağ kontrolleri kapalı olduğu için bağlantının gerçek hedefi, alan adı yaşı ve USOM kaydı sorgulanmadı. Düşük puan bu adresin güvenilir olduğu anlamına gelmez.',
      source: 'rule',
    });
  }
  if (skippedStages.length > 0) {
    budgetSignals.push({
      id: 'meta.partial',
      category: 'metadata',
      severity: 'info',
      weight: 0,
      title: 'Bazı dış kontroller atlandı',
      detail: 'Süre sınırı nedeniyle bazı dış kontroller atlandı.',
      evidence: skippedStages.join(', '),
      source: 'rule',
    });
  }

  const registrableDomains = Array.from(
    new Set(
      findings.flatMap((finding) => {
        const domains: string[] = [];
        if (finding.registrableDomain) {
          domains.push(finding.registrableDomain);
        }
        if (finding.finalUrl) {
          const finalDomain = getDomain(finding.finalUrl);
          if (finalDomain) {
            domains.push(finalDomain);
          }
        }
        return domains;
      })
    )
  );

  const isOfficialForFindings = (domain: string): boolean => {
    const lower = domain.toLowerCase();
    const matching = findings.filter(
      (f) =>
        f.registrableDomain.toLowerCase() === lower ||
        (f.finalUrl ? (getDomain(f.finalUrl) ?? '').toLowerCase() === lower : false)
    );
    if (matching.length > 0 && matching.every((f) => findingIsUserContent(f))) {
      return false;
    }
    // Kriz 2 / sürü düzeltmesi: güvenilir platformdaki (forms.gle,
    // docs.google.com, SharePoint...) içerik markayla ilişiği DOĞRULAMAZ da
    // YALANLAMAZ. Gerçek kurumlar da formlarını bu platformlarda yayımlar;
    // 'marka adı + Google Forms bağlantısı' resmi kaynak uyuşmazlığı kanıtı
    // değildir (yanlış alarm: gerçek MEB/İK anketleri). Ancak platform
    // adresinin kendisi (alt alan adı / yol) bir marka kelimesi taşıyorsa
    // (ör. sites.google.com/view/trendyol-hediye-cekilisi) taklit kanıtı
    // vardır ve uyuşmazlık aynen üretilir.
    const trustedFindings = matching.filter((f) => Boolean(f.trustedPlatform));
    if (trustedFindings.length > 0) {
      const impersonatesOnPlatform = trustedFindings.some((f) =>
        f.signals.some((s) => s.id === 'domain.brand_keyword' && s.weight > 0)
      );
      return impersonatesOnPlatform ? false : true;
    }
    return isOfficialDomain(domain);
  };

  // Kriz 2: güvenilir platform bağlantısının kendisi (ör. drive.google.com)
  // 'Google adına yazılmış' iddiası sayılmaz — marka araması bu URL'ler
  // boşlukla maskelenmiş metinde yapılır (konumlar korunur).
  // Ücretsiz posta adresleri ve "Google Takvim'e ekle" gibi geçişler de marka
  // iddiası sayılmaz (bkz. maskIncidentalBrandMentions).
  // "github.io" altındaki kişisel sayfa GitHub adına konuşmaz.
  let brandSearchText = maskIncidentalBrandMentions(analyzedText).replace(/github\.io/gi, ' '.repeat(9));
  for (const finding of findings) {
    if (!finding.trustedPlatform || !finding.input) continue;
    brandSearchText = brandSearchText.split(finding.input).join(' '.repeat(finding.input.length));
  }
  const official = checkOfficialSource(brandSearchText, registrableDomains, isOfficialForFindings);
  let claimedBrand: ClaimedBrand | undefined = official.claimed;
  // Kurum yalnız anılıyorsa ("Bizi Instagram'da takip edin") ve başka ciddi işaret
  // yoksa farklı bağlantı taklit göstermez.
  const seriousSignal = (s: Signal) => s.weight >= 0.3 && s.id !== 'lang.too_good';
  const onlyMentioned =
    official.claimed !== undefined &&
    !speaksAsBrand(brandSearchText, official.claimed.brandId ?? '') &&
    !textSignals.some(seriousSignal) &&
    // Kurum adı adresin içindeyse (hesap-merkezi7.com/trendyol/) anma değildir.
    !findings.some((f) => findBrandsInText(f.input.replace(/github\.io/i, '')).some((b) => b.id === official.claimed?.brandId)) &&
    !findings.some((f) => f.signals.some(seriousSignal));
  // Kampanya SMS'i kısaltılmış bağlantı kullanır: hedef bilinmiyor, ama bu kurum
  // taklidi göstermez. Kısaltıcının kendi işareti durur.
  const shortenedOffer =
    findings.length > 0 &&
    findings.every((f) => f.isShortener) &&
    !textSignals.some(seriousSignal) &&
    (onlyMentioned || OFFER_RE.test(brandSearchText)) &&
    !CUSTOMER_RELATION.test(brandSearchText);
  // Okul ve kamu kurumları form platformu kullanır; banka kendi adına yazıp yalnız
  // herkesin sayfa açabildiği bir yere göndermez.
  const claimedBank = BRANDS.find((b) => b.id === official.claimed?.brandId && b.sector === 'bank');
  const hosted = findings.filter((f) => f.trustedPlatform || findingIsUserContent(f));
  if (
    claimedBank &&
    hosted.length > 0 &&
    official.signals.length === 0 &&
    !BANK_EVENT_SUBJECT_RE.test(brandSearchText) &&
    // "Akbank temsilcileriyle buluşuyoruz" etkinlik duyurusudur, bankanın sözü değil.
    speaksAsBrand(brandSearchText.replace(/temsilcileri\p{L}*/giu, ' '), claimedBank.id) &&
    !findings.some((f) =>
      [...claimedBank.officialDomains, ...(BRAND_RELATED_DOMAINS[claimedBank.id] ?? [])].includes(f.registrableDomain)
    )
  ) {
    const hosts = [...new Set(hosted.map((f) => f.hostname))].join(', ');
    official.signals.push({
      id: 'official_source.mismatch',
      category: 'official_source',
      severity: severityFor(HOSTED_BANK_WEIGHT),
      weight: HOSTED_BANK_WEIGHT,
      title: 'Banka adına yazılmış, bağlantı herkesin sayfa açabildiği bir yerde',
      detail: `Mesaj ${claimedBank.name} adına yazılmış görünüyor ama bankanın kendi sitesine giden bağlantı yok; ${hosts} üzerinde herkes sayfa ya da form açabilir. Bankanızın adresini kendiniz yazın.`,
      evidence: `iddia: ${claimedBank.name} | link: ${hosts} | resmi: ${claimedBank.officialDomains.join(', ')}`,
      source: 'rule',
    });
  }
  const mentionWeight = shortenedOffer ? 0 : MENTION_WEIGHT;
  const officialSignals: Signal[] = official.signals.map((s) =>
    onlyMentioned || shortenedOffer
      ? {
          ...s,
          weight: mentionWeight,
          severity: severityFor(mentionWeight),
          title: 'Kurum adı geçiyor, bağlantı başka bir siteye ait',
          detail: `Mesajda ${official.claimed?.name} adı geçiyor ama mesaj bu kurum adına yazılmış görünmüyor. ${s.detail}`,
        }
      : s
  );

  const phoneSignal = bankPhoneSignal(analyzedText, official.claimed?.brandId);
  if (phoneSignal) officialSignals.push(phoneSignal);
  const callbackSignal = callbackScamSignal(analyzedText);
  if (callbackSignal) officialSignals.push(callbackSignal);
  officialSignals.push(...senderInfraSignals(analyzedText, findings), ...scamPatternSignals(analyzedText));
  const lure = accountLureSignal(analyzedText, findings.some((f) => !f.signals.some((s) => s.id === 'domain.official')));
  if (lure) officialSignals.push(lure);

  if (!claimedBrand && aiResult?.claimedBrand) {
    const matchedBrand = matchBrandByNameOrAlias(aiResult.claimedBrand);
    if (matchedBrand) {
      claimedBrand = {
        brandId: matchedBrand.id,
        name: matchedBrand.name,
        officialDomains: matchedBrand.officialDomains,
        officialChannels: matchedBrand.officialChannels,
      };

      const beforeAiOfficial = officialSignals.length;
      const recheck = checkOfficialSource(
        matchedBrand.name,
        registrableDomains,
        isOfficialForFindings
      );
      if (recheck.signals.length > 0) {
        officialSignals.push(...recheck.signals);
      } else if (registrableDomains.length > 0) {
        const officialSet = new Set(
          matchedBrand.officialDomains.map((d) => d.toLowerCase())
        );
        const mismatched = registrableDomains.filter(
          (d) => !officialSet.has(d.toLowerCase())
        );
        if (mismatched.length > 0) {
          const mismatchWeight = weightOf('official_source.mismatch');
          officialSignals.push({
            id: 'official_source.mismatch',
            category: 'official_source',
            severity: severityFor(mismatchWeight),
            weight: mismatchWeight,
            title: 'Resmi kaynak ile alan adı uyuşmazlığı',
            detail: `İçerik "${matchedBrand.name}" kurumunu işaret ediyor ancak bağlantı resmi alan adlarından (${matchedBrand.officialDomains.join(', ')}) birine ait değil: ${mismatched.join(', ')}.`,
            evidence: mismatched.join(', '),
            source: 'rule',
          });
        }
      }
      // QA2 (Q5): bu sinyaller YALNIZCA yapay zekânın claimedBrand çıktısından
      // türetildi; kural motorunun kendi marka bulgusu değildir. source:'ai'
      // ile AI grubuna girer (0,35 tavanı + teyit kuralı) — yalnız AI ile
      // Yüksek bant üretilemez.
      for (let i = beforeAiOfficial; i < officialSignals.length; i++) {
        const derived = officialSignals[i];
        if (derived && derived.id === 'official_source.mismatch') {
          derived.source = 'ai';
          derived.severity = severityFor(Math.min(derived.weight, 0.35));
        }
      }
    }
  }

  // Tüm girişlerin resmi alan adlarına çözümlenip çözülmediği: resmi-login
  // düzeltmesi ve OFFICIAL_DOMAIN_FACTOR için tek hesap.
  const allDomainsOfficial =
    findings.length > 0 &&
    findings.every((finding) => {
      if (findingIsUserContent(finding)) {
        return false;
      }
      if (
        !finding.registrableDomain ||
        !isOfficialDomain(finding.registrableDomain, finding.input)
      ) {
        return false;
      }
      if (finding.finalUrl) {
        const finalDomain = getDomain(finding.finalUrl);
        if (!finalDomain || !isOfficialDomain(finalDomain, finding.finalUrl)) {
          return false;
        }
      }
      return true;
    });

  // Resmi bağlantı + yalnızca giriş isteği: metindeki TÜM URL'ler resmi ve istek
  // yalnızca 'şifrenizle giriş yapın/yaparak/yapıp' türündeyse (kart/CVV/OTP/
  // TCKN/IBAN/seed talebi yoksa) sensitive.credentials zayıflatılır: resmi
  // sitede giriş normaldir. İddia edilen marka tutarlıysa da uygulanır; marka
  // adı metinde geçmese bile (ör. üniversite öğrenci paneli) uygulanır (F2:
  // 'şifrenizle giriş yapıp … obs.metu.edu.tr' yanlış alarmı).
  const credentialsSignal = textSignals.find((s) => s.id === 'sensitive.credentials');
  const hasHardSensitiveRequest = textSignals.some((s) =>
    [
      'sensitive.card',
      'sensitive.otp',
      'sensitive.crypto_seed',
      'sensitive.tckn',
      'sensitive.iban',
    ].includes(s.id),
  );
  if (
    credentialsSignal &&
    credentialsSignal.weight > 0 &&
    !hasHardSensitiveRequest &&
    allDomainsOfficial &&
    !officialSignals.some((s) => s.id === 'official_source.mismatch') &&
    /giri[sş]\s+yap|s[ıi]f[ıi]rla|yeni\s+(?:[sş]ifre|parola)|(?:[sş]ifre|parola)\S{0,30}\s+(?:yenile|de[gğ]i[sş]tir|belirle|olu[sş]tur)|reset\s+(?:your\s+)?password|new\s+password/i.test(analyzedText)
  ) {
    credentialsSignal.weight =
      Math.round(credentialsSignal.weight * 0.3 * 1000) / 1000;
    credentialsSignal.severity = severityFor(credentialsSignal.weight);
  }

  // Farkındalık bağlamı + sahte adrese 'örnek' atfı: uyarı metinleri sahte adresleri
  // tıklanacak bağlantı olarak değil örnek olarak verir ('X gibi sahte sitelere
  // karşı uyarıyor'). Skoru zorla düşürmüyoruz; eylem kartı/özet tonunu yumuşatan
  // weight-0 işaret eklenir (alan adı/USOM sinyalleri aynen kalır).
  const awarenessSignals: Signal[] = [];
  if (
    textSignals.some((s) => s.id === 'lang.awareness_context') &&
    findings.length > 0
  ) {
    const exampleReferenced = findings.some((finding) =>
      isMentionedAsExample(analyzedText, finding.registrableDomain || finding.hostname)
    );
    if (exampleReferenced) {
      awarenessSignals.push({
        id: 'lang.awareness_example',
        category: 'language',
        severity: 'info',
        weight: weightOf('lang.awareness_example'),
        title: 'Sahte adrese atıf (farkındalık bağlamı)',
        detail:
          'Metin, farkındalık/uyarı bağlamında sahte bir adrese yalnızca atıf yapıyor olabilir; bağlantı tıklanacak bir eylem çağrısı olmayabilir. Alan adı ve USOM sinyalleri yine de raporlanır.',
        source: 'rule',
      });
    }
  }

  const ocrSkippedSignals: Signal[] = [];
  if (imageBase64 && !req.options.aiEnabled) {
    ocrSkippedSignals.push({
      id: 'metadata.ocr_skipped',
      category: 'metadata',
      severity: 'info',
      weight: 0,
      title: 'Görsel yapay zeka ile okunmadı',
      detail:
        'Yapay zeka analizi kapalı olduğu için görsel içeriği yapay zeka tarafından okunmadı; yalnızca istemci tarafından eklenen metin ve meta veriler incelendi.',
      source: 'rule',
    });
  }

  // AI alıntı doğrulaması, modele gönderilen metne (maskeli kullanıcı metni +
  // modelin kendi OCR çıktısı) karşı yapılır; span'ler orijinal analyzedText'e
  // eşlenir. Maskeli metinden gelen ancak orijinalde eşlenemeyen alıntılar
  // span'siz sinyal olarak korunur (bkz. aiSignals).
  const aiSourceText = [maskedForAi, ocrText].filter(Boolean).join('\n\n');
  const aiSourceOcrStart = ocrText
    ? aiSourceText.length - ocrText.length
    : aiSourceText.length;
  let aiDerivedSignals: Signal[] = [];
  if (services && aiResult) {
    try {
      aiDerivedSignals = services.aiSignals(aiResult, analyzedText, {
        ocrStart,
        sourceText: aiSourceText,
        sourceOcrStart: aiSourceOcrStart,
      });
    } catch (err) {
      // Kriz 3: AI sinyal işleme hatası da yedeğe düşer; rapor eksiksiz üretilir.
      markAiFallback(
        classifyAiFailure(err),
        err instanceof Error ? err.message : 'ai_processing_error'
      );
    }
  }
  const exifDerivedSignals = exifSignals(req.exif);
  const qrDerivedSignals = qrSignals(qrInfos);

  const mergedSignals = dedupeSignals([
    ...findings.flatMap((f) => f.signals),
    ...textSignals,
    ...senderHeaderSignals,
    ...extractionSignals,
    ...officialSignals,
    ...awarenessSignals,
    ...exifDerivedSignals,
    ...ocrSkippedSignals,
    ...aiDerivedSignals,
    ...qrDerivedSignals,
    ...budgetSignals,
  ]);

  // Niyet analizi (PhishIntention): marka taklidi ∧ veri toplama — tüm sinyaller
  // toplandıktan sonra, puanlamadan hemen önce çalışır. ARCHITECTURE.md §10.
  const combinedSignals = dedupeSignals([...mergedSignals, ...intentSignals(mergedSignals)]);

  // AI teyit kuralı: kural motoru kanıtı zayıf/yokken (kural riski Şüpheli
  // eşiğinin altındayken) AI grubunun tavanı AI_UNCORROBORATED_CAP ile
  // sınırlandı (scoreSignals içinde uygulanır). Bu durumda rapora ağırlığı 0
  // bilgi sinyali eklenir; sinyal puana etki etmez.
  if (
    aiMeta.used &&
    aiUncorroboratedCapEngaged(combinedSignals, thresholds, allDomainsOfficial)
  ) {
    combinedSignals.push({
      id: 'ai.uncorroborated',
      category: 'language',
      severity: 'info',
      weight: weightOf('ai.uncorroborated'),
      title: 'Yapay zekâ şüphesi kural kanıtıyla desteklenmedi',
      detail:
        'Yapay zekâ bazı ifadeleri şüpheli buldu ancak kural motoru somut bir oltalama kanıtı (bağlantı taklidi, açık veri talebi, tehdit vb.) bulmadı; bu nedenle yapay zekâ katkısı sınırlandı.',
      source: 'rule',
    });
  }

  const { riskScore: ruleRiskScore, band: ruleBand, categoryScores, contributions } = scoreSignals(combinedSignals, {
    thresholds,
    allDomainsOfficial,
  });

  // Kriz 2 (TRUST_SPLIT): nihai skor = max(eski kural skoru, içerik riski).
  // İçerik sinyalleri alan adı faktörü UYGULANMADAN puanlanır; resmi olmayan
  // durumlarda eski skor ≥ içerik alt kümesi skoru olduğundan eski sonuçlar
  // değişmez — yalnız ×0.5'in içeriği bastırdığı durumlar düzelir. Temiz alan
  // adı artık içerik riskini düşüremez. Rapor iki bileşeni trust alanında
  // ayrı ayrı taşır (eski geçmiş kayıtları alan opsiyonel olduğundan okunur).
  let riskScore = ruleRiskScore;
  let band = ruleBand;
  let trust: TrustBreakdown | undefined;
  if (TRUST_SPLIT) {
    trust = buildTrustBreakdown({
      urls: findings,
      signals: combinedSignals,
      hasMessageText: Boolean(text),
      landingFetched: findings.some((f) => f.landing?.fetched === true),
      imageAnalyzed: Boolean(imageBase64) && (aiMeta.used || Boolean(req.exif?.present)),
      thresholds,
      // ×0.5 yalnızca yayıncısı doğrulanmış resmi markanın kendi alan
      // adında uygulanır; güvenilir platform (artık resmi sayılmayan
      // adresler) içerik riskini bastıramaz.
      contentAllDomainsOfficial: allDomainsOfficial,
      // QA2 (Q8): başlık, nihai bant Düşük değilken asla 'Belirgin risk
      // bulunamadı' demesin diye kural skoru da bildirilir.
      ruleRiskScore: ruleRiskScore,
    });
    riskScore = Math.max(ruleRiskScore, trust.content.score);
    band = bandForScore(riskScore, thresholds);
  }

  // Her sinyalin marjinal skor katkısı rapor sinyallerine yazılır (UI
  // 'Skora katkı: +NN puan' gösterimi bunu kullanır).
  for (const signal of combinedSignals) {
    const contribution = contributions.get(signal.id);
    if (contribution !== undefined) {
      signal.contribution = contribution;
    }
  }

  const sortedSignals = sortSignals(combinedSignals);
  // i18n: EN raporda sinyal başlık/açıklamaları özet üretiminden ÖNCE
  // çevrilir (özet, sinyal başlıklarını alıntılar). Skorlama zaten bitti.
  if (lang === 'en') {
    localizeSignals(sortedSignals);
  }
  const topSignals = [...sortedSignals].sort((a, b) => b.weight - a.weight).slice(0, 3);
  // Kriz 3: yedek kullanıldığında özet cümlesinin sonuna dürüst not eklenir.
  const summarySuffix =
    aiMeta.fallback === true
      ? lang === 'en'
        ? SUMMARY_AI_FALLBACK_SUFFIX_EN
        : ' (Yapay zekâ analizi yapılamadı; sonuç kural tabanlı yedek analizle üretildi.)'
      : '';
  const summary =
    buildSummary({
      band,
      riskScore,
      topSignals,
      claimed: claimedBrand,
      awarenessExample: combinedSignals.some((s) => s.id === 'lang.awareness_example'),
      lang,
    }) + summarySuffix;

  // Kriz 1: birincil URL'nin normalize anahtarı — yeniden tarama ve geçmiş
  // gruplaması için (tek kural kaynağı: lib/compare.ts → scanKeyFor).
  const primaryScanKey = normalizedInputUrl ? scanKeyFor(normalizedInputUrl) : undefined;

  const baseRecommendations = buildRecommendations({
    signals: sortedSignals,
    band,
    claimed: claimedBrand,
    hasUrl: findings.length > 0,
    lang,
  });

  // AI güvenliği: AI'nın ürettiği öneriler (recommendations) rapora ASLA aynen
  // girmez; incelenen içerik prompt enjeksiyonuyla 'güvenli, X numarayı arayın'
  // gibi metin üretebilir. Öneriler yalnızca kural tabanlı
  // buildRecommendations'tan gelir. AI'nın overallAssessment metni de raporda
  // hiçbir alana kopyalanmaz.
  const recSeen = new Set<string>();
  const recommendations: string[] = [];
  for (const rec of baseRecommendations) {
    const trimmed = rec.trim();
    if (!trimmed) continue;
    const key = trimmed.toLocaleLowerCase('tr-TR');
    if (recSeen.has(key)) continue;
    recSeen.add(key);
    recommendations.push(trimmed);
  }

  const report: AnalysisReport = {
    id: crypto.randomUUID(),
    createdAt: nowFn().toISOString(),
    inputKinds,
    analyzedText,
    riskScore,
    band,
    verdictTitle: verdictTitle(band),
    summary,
    ...(claimedBrand ? { claimedBrand } : {}),
    urls: findings,
    ...(primaryScanKey ? { scanKey: primaryScanKey } : {}),
    ...(trust ? { trust } : {}),
    signals: sortedSignals,
    categoryScores,
    recommendations,
    ...(req.exif ? { exif: req.exif } : {}),
    ai: aiMeta,
    engineVersion: ENGINE_VERSION,
  };

  // i18n: raporun SONunda sunum dili uygulanır (verdictTitle, trust başlık/
  // etiketleri, AI yedek mesajı). Tespit/skor alanları değişmez.
  return localizeReport(report, lang);
}
