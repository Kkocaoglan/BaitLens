// components/ReportCard.tsx
'use client';

import React, { useMemo, useState } from 'react';
import { parse as parseTld } from 'tldts';
import { APP_NAME } from '@/lib/brand';
import { Thresholds } from '@/lib/config';
import { aiFallbackView } from '@/lib/aiFailure';
import { bandFor, exportJson } from '@/lib/clientConfig';
import { scoreSignals } from '@/lib/scoring';
import { findBrandByDomain } from '@/lib/data/brands';
import { isBrandRelatedDomain, isKnownGood } from '@/lib/data/knownGood';
import { AnalysisReport, InputKind, Signal, SignalCategory, UrlFinding } from '@/lib/types';
import { trustForReport } from '@/lib/trust';
import { useLocale, useT } from '@/lib/i18n';
import { ActionCard } from '@/components/ActionCard';
import { AiFallbackBanner } from '@/components/AiFallbackBanner';
import { HighlightedText } from '@/components/HighlightedText';
import { RiskGauge } from '@/components/RiskGauge';
import { ShareReport } from '@/components/ShareReport';
import { SignalList } from '@/components/SignalList';
import { TrustBreakdownCard } from '@/components/TrustBreakdown';
import { UrlSummary } from '@/components/UrlSummary';

export interface ReportCardProps {
  report: AnalysisReport;
  thresholds: Thresholds;
  onNewAnalysis?: () => void;
  // Kriz 2: alan adı güveni / içerik riski ayrımı görünümü (varsayılan açık;
  // kapatılınca eski tek-skor davranışı gösterilir).
  trustSplit?: boolean;
  // Kriz 3: yedek bandındaki 'Yapay zekâ ile tekrar dene' düğmesi (son isteği
  // AI açık ve simülasyonsuz tekrar gönderir). Verilmezse düğme gizlenir.
  onRetryAi?: () => void;
  retryingAi?: boolean;
}

// Dışa açık sarmalayıcının iç bileşene ilettiği prop'lar (QA Q2: TÜM prop'lar
// iletilmelidir — 'trustSplit' dahil). node test ortamında render yapılamadığı
// için iletim sözleşmesi bu liste üzerinden test edilir (bkz. tests/crisis3.test.ts).
export const REPORT_CARD_FORWARDED_PROPS: readonly (keyof ReportCardProps)[] = [
  'report',
  'thresholds',
  'onNewAnalysis',
  'trustSplit',
  'onRetryAi',
  'retryingAi',
];

// Kriz 2 görünüm kuralı (QA Q2): 'Alan adı güveni / içerik riski' iki bileşen
// kartı yalnızca trustSplit açıkken gösterilir (tanımsızsa varsayılan açık —
// eski kayıtlar bozulmaz). Saf fonksiyon: node test ortamında test edilir.
export function showTrustBreakdownCard(trustSplit: boolean | undefined): boolean {
  return trustSplit !== false;
}

// i18n: girdi türü ve kategori etiketleri sözlükten gelir.
const INPUT_KIND_KEYS: Record<InputKind, 'text' | 'url' | 'image'> = {
  text: 'text',
  url: 'url',
  image: 'image',
};

const CATEGORY_ORDER: { key: SignalCategory; labelKey: 'domain' | 'redirect' | 'language' | 'sensitive_data' | 'visual' | 'metadata' | 'official_source' }[] = [
  { key: 'domain', labelKey: 'domain' },
  { key: 'redirect', labelKey: 'redirect' },
  { key: 'language', labelKey: 'language' },
  { key: 'sensitive_data', labelKey: 'sensitive_data' },
  { key: 'visual', labelKey: 'visual' },
  { key: 'metadata', labelKey: 'metadata' },
  { key: 'official_source', labelKey: 'official_source' },
];

function normalizeCategoryScore(raw: number | undefined): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
    return 0;
  }
  const scaled = raw < 1 ? raw * 100 : raw;
  return Math.max(0, Math.min(100, Math.round(scaled)));
}

// --- F21 (QA): grup katkısı hesabı -----------------------------------------
// scoring.ts'e DOKUNMADAN, aynı gruplama/normalizasyon modelini burada
// yeniden çalıştırırız: bir kategorinin 'grubun katkısı', o kategorideki
// tüm sinyaller çıkarılınca risk skorunun düşeceği miktardır
// (skor(tümü) − skor(kategori hariç)). Kanıtlar birbirini tamamladığı için
// grup katkıları toplamı skora eşit DEĞİLDİR; arayüzde bu açıklanır.
//
// allDomainsOfficial bayrağı pipeline içinde URL bulgularından türetilir;
// burada lib/analyzers/url.ts'i (node:url bağımlılığı var) client'a çekmeden
// aynı mantığın saf/kullanılabilir kısmını (brands + knownGood + tldts) ile
// yaklaşık olarak yeniden üretiriz.

function isOfficialRegistrable(domain: string): boolean {
  const d = domain.trim().toLowerCase().replace(/^www\./, '');
  if (!d) return false;
  return findBrandByDomain(d) !== undefined || isBrandRelatedDomain(d) || isKnownGood(d);
}

function deriveAllDomainsOfficial(urls: UrlFinding[]): boolean {
  if (urls.length === 0) return false;
  return urls.every((u) => {
    if (u.isUserContentHost) return false;
    if (!u.registrableDomain || !isOfficialRegistrable(u.registrableDomain)) {
      return false;
    }
    const finalUrl = u.finalUrl ?? u.fingerprint?.finalUrl;
    if (!finalUrl) return true;
    const finalDomain = parseTld(finalUrl).domain?.toLowerCase();
    if (!finalDomain) return false;
    return isOfficialRegistrable(finalDomain);
  });
}

export function computeGroupContributions(
  report: AnalysisReport,
  thresholds: Thresholds
): Partial<Record<SignalCategory, number>> {
  const affected = new Set(
    report.signals.filter((s) => s.weight > 0).map((s) => s.category)
  );
  if (affected.size === 0) return {};

  const allDomainsOfficial = deriveAllDomainsOfficial(report.urls);
  const result: Partial<Record<SignalCategory, number>> = {};
  for (const category of affected) {
    const without = report.signals.filter((s) => s.category !== category);
    const { riskScore } = scoreSignals(without, { thresholds, allDomainsOfficial });
    const contribution = Math.round(report.riskScore - riskScore);
    if (contribution > 0) {
      result[category] = contribution;
    }
  }
  return result;
}

function formatDate(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function ReportCard(props: ReportCardProps) {
  // QA Q2: dış sarmalayıcı TÜM prop'ları iç bileşene iletmeli (trustSplit
  // dahil). Tek tek listelemek yerine tümü açıkça iletilir.
  return (
    <ReportCardBoundary>
      <ReportCardInner
        report={props.report}
        thresholds={props.thresholds}
        onNewAnalysis={props.onNewAnalysis}
        trustSplit={props.trustSplit}
        onRetryAi={props.onRetryAi}
        retryingAi={props.retryingAi}
      />
    </ReportCardBoundary>
  );
}

// Bozuk bir rapor (localStorage/JSON içe aktarma) tüm sayfayı çökertmesin:
// sade bir Türkçe hata kartı gösterilir.
class ReportCardBoundary extends React.Component<
  React.PropsWithChildren,
  { hasError: boolean }
> {
  constructor(props: React.PropsWithChildren) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: unknown): void {
    console.error('[ReportCard] Rapor gösterilirken hata:', error);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      // Sınıf bileşeni hook kullanamaz; hata kartı sınıf içinde sabit Türkçe
      // kalırdı — bunun yerine çevrilmiş kartı fonksiyon bileşeniyle çizer.
      return <BoundaryErrorCard />;
    }
    return this.props.children;
  }
}

// Hata sınırı kartı — sözlükten çevrilir (hook'lu fonksiyon bileşeni).
function BoundaryErrorCard(): React.ReactNode {
  const t = useT();
  return (
    <article aria-label={t('report.securityCard')} className="card overflow-hidden">
      <div className="p-6 text-center">
        <p className="font-semibold text-ink">{t('report.boundary.title')}</p>
        <p className="mt-1 text-sm text-muted">{t('report.boundary.detail')}</p>
      </div>
    </article>
  );
}

function ReportCardInner({
  report,
  thresholds,
  onNewAnalysis,
  trustSplit = true,
  onRetryAi,
  retryingAi,
}: ReportCardProps) {
  const t = useT();
  const locale = useLocale();
  const [copied, setCopied] = useState(false);
  const [focusedSignal, setFocusedSignal] = useState<{
    id: string;
    categoryKey: string;
  } | null>(null);

  // Kriz 2: ayrım anahtarı kapalıyken eski tek-skor davranışı gösterilir —
  // sinyallerin eski skorlaması yeniden hesaplanır (tüm URL'ler resmi ise
  // ×0.5 dahil; ReportCard'daki yaklaşık resmi-alan adı türetmesiyle).
  const displayRiskScore = useMemo(() => {
    if (trustSplit) return report.riskScore;
    return scoreSignals(report.signals, {
      thresholds,
      allDomainsOfficial: deriveAllDomainsOfficial(report.urls),
    }).riskScore;
  }, [report, thresholds, trustSplit]);

  const effectiveBand = bandFor(displayRiskScore, thresholds);
  const bandAdjusted = effectiveBand !== report.band;
  // i18n: karar başlığı arayüz dilinden gelir (lib/scoring verdictTitle hep
  // Türkçe üretir; EN modunda ham Türkçe kalmaması için sözlük anahtarı).
  const effectiveVerdictTitle = t(`verdict.${effectiveBand}` as const);

  // F21: kategori bazında 'grup çıkarılınca skor farkı' — scoreSignals yeniden çağrılarak
  const groupContributions = useMemo(
    () => computeGroupContributions(report, thresholds),
    [report, thresholds]
  );

  const handleSelectSignal = (signal: Signal) => {
    const categoryKey = signal.weight > 0 ? signal.category : '__info__';
    setFocusedSignal({ id: signal.id, categoryKey });
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`sig-${signal.id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const handleCopySummary = async () => {
    const bandText = t(`bands.${effectiveBand}` as const);

    const topSignals = report.signals
      .filter((s) => s.weight > 0)
      .slice(0, 4)
      .map((s) => `- ${s.title}`)
      .join('\n');

    const lines = [
      t('report.copyLines.title', { name: APP_NAME }),
      t('report.copyLines.score', {
        score: Math.round(displayRiskScore),
        band: bandText,
      }),
      t('report.copyLines.verdict', { verdict: effectiveVerdictTitle }),
      t('report.copyLines.summary', { summary: report.summary }),
      report.claimedBrand
        ? t('report.copyLines.brand', {
            brand: report.claimedBrand.name,
            domains: report.claimedBrand.officialDomains.join(', '),
          })
        : null,
      topSignals ? `${t('report.copyLines.topSignals')}\n${topSignals}` : null,
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const bandBannerClass =
    effectiveBand === 'high'
      ? 'border-b border-line bg-risk-high-surface'
      : effectiveBand === 'suspicious'
        ? 'border-b border-line bg-risk-suspicious-surface'
        : 'border-b border-line bg-risk-low-surface';

  // Kriz 3: yedek bandı ('AI analizi yapılamadı…' / 'AI kapalı modu' satırı).
  const fallbackView = aiFallbackView(report);

  return (
    <article
      aria-label={t('report.securityCard')}
      className="card overflow-hidden"
    >
      {/* Kriz 3: yedek bandı — raporun en üstünde, RiskGauge'den önce */}
      {fallbackView.kind !== 'none' && (
        <div className="p-4 sm:p-5">
          <AiFallbackBanner report={report} onRetry={onRetryAi} retrying={retryingAi} />
        </div>
      )}

      {/* Tek aktif öneri — raporun tepesinde */}
      <div className="p-4 sm:p-5">
        <ActionCard report={report} band={effectiveBand} />
      </div>

      {/* Üst karar bölümü */}
      <div className={`p-5 sm:p-6 ${bandBannerClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span className="font-semibold uppercase tracking-wider text-ink">
            {t('report.securityCard')}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {report.inputKinds.map((kind) => (
              <span
                key={kind}
                className="rounded-full border border-line bg-card px-2.5 py-0.5 font-medium text-ink"
              >
                {t(`report.inputKinds.${INPUT_KIND_KEYS[kind]}` as const)}
              </span>
            ))}
            <span className="text-muted">· {formatDate(report.createdAt, locale)}</span>
          </div>
        </div>

        <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row sm:items-start">
          <div className="shrink-0">
            <RiskGauge score={displayRiskScore} band={effectiveBand} />
          </div>

          <div className="min-w-0 flex-1 space-y-3 text-center sm:text-left">
            <h2 className="text-ink">
              {effectiveVerdictTitle}
            </h2>
            {bandAdjusted && (
              <p className="text-xs font-medium text-muted">
                {t('report.thresholdNote')}
              </p>
            )}
            <p className="text-sm leading-relaxed text-muted">{report.summary}</p>

            {report.claimedBrand && (
              <div className="rounded-xl border border-line bg-card p-3.5 text-left text-xs text-muted sm:text-sm">
                <p className="font-semibold text-ink">
                  {t('report.claimedBrand.label', {
                    name: report.claimedBrand.name,
                  })}{' '}
                  <span className="font-normal text-muted">
                    {report.claimedBrand.officialChannels.length > 0
                      ? report.claimedBrand.officialChannels.join(', ')
                      : report.claimedBrand.officialDomains.join(', ')}
                  </span>
                </p>
                {report.claimedBrand.officialDomains.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-muted">{t('report.claimedBrand.officialDomains')}</span>
                    {report.claimedBrand.officialDomains.map((dom) => (
                      <span
                        key={dom}
                        className="rounded-md border border-risk-low/40 bg-risk-low-surface px-2 py-0.5 font-mono text-xs font-semibold text-risk-low"
                      >
                        {dom}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Kriz 2: alan adı güveni / içerik riski ayrımı — RiskGauge'nin hemen altında */}
        {showTrustBreakdownCard(trustSplit) && (
          <TrustBreakdownCard trust={trustForReport(report, thresholds)} />
        )}
      </div>

      {/* Ana rapor gövdesi */}
      <div className="space-y-7 p-5 sm:p-6">
        {/* Kategori skor çubukları */}
        <section aria-labelledby="category-scores-heading" className="space-y-3">
          <h3 id="category-scores-heading" className="text-base font-semibold text-ink">
            {t('report.categoryTitle')}
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {CATEGORY_ORDER.map(({ key, labelKey }) => {
              const label = t(`categories.${labelKey}` as const);
              const value = normalizeCategoryScore(report.categoryScores?.[key]);
              const barColor =
                value >= thresholds.high
                  ? 'bg-risk-high'
                  : value >= thresholds.suspicious
                    ? 'bg-risk-suspicious'
                    : value > 0
                      ? 'bg-risk-low'
                      : 'bg-line';

              return (
                <div
                  key={key}
                  className="rounded-xl border border-line bg-surface px-3.5 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-ink">
                    <span>{label}</span>
                    <span className="font-mono tabular-nums text-muted">{value} / 100</span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={t('report.categoryScoreAria', { label })}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={value}
                    className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-line"
                  >
                    <div
                      style={{ width: `${value}%` }}
                      className={`h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none ${barColor}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Vurgulanmış metin */}
        <HighlightedText
          analyzedText={report.analyzedText}
          signals={report.signals}
          onSelectSignal={handleSelectSignal}
        />

        {/* Tespit edilen kırmızı bayraklar */}
        <SignalList
          signals={report.signals}
          focusedSignalId={focusedSignal?.id}
          focusedCategoryKey={focusedSignal?.categoryKey}
          onClearFocus={() => setFocusedSignal(null)}
          groupContributions={groupContributions}
        />

        {/* Alan adı özeti */}
        <UrlSummary urls={report.urls} />

        {/* Korunma önerileri */}
        <section aria-labelledby="recommendations-heading" className="space-y-3">
          <h3 id="recommendations-heading" className="text-base font-semibold text-ink">
            {t('report.recommendations.title')}
          </h3>
          {report.recommendations.length > 0 ? (
            <ol className="space-y-2 rounded-xl border border-line bg-surface p-4">
              {report.recommendations.map((rec, idx) => (
                <li key={idx} className="flex items-start gap-3 text-sm leading-relaxed text-ink">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent font-mono text-xs font-semibold tabular-nums text-accent-ink">
                    {idx + 1}
                  </span>
                  <span>{rec}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted">
              {t('report.recommendations.fallback')}
            </p>
          )}
        </section>

        {/* EXIF kutusu */}
        {report.exif?.present && (
          <section
            aria-labelledby="exif-heading"
            className="rounded-xl border border-line bg-surface p-4 space-y-2.5"
          >
            <h3 id="exif-heading" className="text-sm font-semibold text-ink">
              {t('report.exif.title')}
            </h3>
            <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
              {report.exif.software && (
                <div>
                  <dt className="text-muted">{t('report.exif.software')}</dt>
                  <dd className="font-mono font-medium text-ink">{report.exif.software}</dd>
                </div>
              )}
              {(report.exif.make || report.exif.model) && (
                <div>
                  <dt className="text-muted">{t('report.exif.device')}</dt>
                  <dd className="font-medium text-ink">
                    {[report.exif.make, report.exif.model].filter(Boolean).join(' ')}
                  </dd>
                </div>
              )}
              {report.exif.createDate && (
                <div>
                  <dt className="text-muted">{t('report.exif.created')}</dt>
                  <dd className="font-mono text-muted">{report.exif.createDate}</dd>
                </div>
              )}
              {report.exif.modifyDate && (
                <div>
                  <dt className="text-muted">{t('report.exif.modified')}</dt>
                  <dd className="font-mono text-muted">{report.exif.modifyDate}</dd>
                </div>
              )}
            </dl>
          </section>
        )}
      </div>

      {/* Alt bilgi ve eylem butonları */}
      <footer className="border-t border-line bg-surface px-5 py-4 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {report.ai.used ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 font-semibold text-accent">
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" strokeLinecap="round" />
                </svg>
                <span>
                  {t('report.aiUsed')}
                  {report.ai.model ? ` (${report.ai.model})` : ''}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1 font-semibold text-muted">
                <span>{t('report.aiOff')}</span>
              </span>
            )}

            {report.ai.used && (report.ai.piiMasked ?? 0) > 0 && (
              <span className="inline-flex items-center rounded-full border border-line bg-card px-3 py-1 text-muted">
                {t('report.piiMasked', { count: report.ai.piiMasked ?? 0 })}
              </span>
            )}

            <span className="font-mono text-muted">
              {t('report.engine', { version: report.engineVersion })}
            </span>

            {/* Kriz 3: altbilgideki ham (error) kodu Türkçe nedenle değiştirildi. */}
            {report.ai.fallback === true && report.ai.failureMessage && (
              <span className="font-medium text-risk-suspicious">
                {report.ai.failureMessage}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* F2: sunucusuz paylaşılabilir rapor ('Ailene gönder') */}
            <ShareReport report={report} band={effectiveBand} verdictTitle={effectiveVerdictTitle} />

            <button
              type="button"
              onClick={() =>
                exportJson(report, `baitlens-rapor-${report.id.slice(0, 8)}.json`)
              }
              className="btn-secondary px-3.5 py-2 text-xs"
            >
              {t('report.downloadJson')}
            </button>

            <button
              type="button"
              onClick={() => void handleCopySummary()}
              className="btn-secondary px-3.5 py-2 text-xs"
            >
              {copied ? t('report.copiedSummary') : t('report.copySummary')}
            </button>

            {onNewAnalysis && (
              <button type="button" onClick={onNewAnalysis} className="btn-primary px-4 py-2 text-xs">
                {t('report.newAnalysis')}
              </button>
            )}
          </div>
        </div>
      </footer>
    </article>
  );
}
