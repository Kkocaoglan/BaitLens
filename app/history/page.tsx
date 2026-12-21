// app/history/page.tsx
// Kriz 1: aynı scanKey'e sahip taramalar URL başına gruplanır — her grup için
// tarama sayısı, son skor, son iki tarama arasında 'Değişti' rozeti ve
// 'Yeniden tara' düğmesi gösterilir. URL'siz (yalnızca metin/görsel) eski
// kayıtlar değişmeden kendi listesinde kalır. Rapor açıldığında aynı anahtarın
// önceki taramasıyla fark kartı (ScanChangeAlert) gösterilir.
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { diffReports, findPreviousScan } from '@/lib/compare';
import { bandFor, loadHistory } from '@/lib/clientConfig';
import { groupHistoryByScanKey, scanKeyOfReport } from '@/lib/history';
import { isRedactedScanKey } from '@/lib/privacy/minimize';
import { trustForReport } from '@/lib/trust';
import { AnalysisReport, RiskBand } from '@/lib/types';
import { useLocale, useT } from '@/lib/i18n';
import { Container } from '@/components/Container';
import { ScanChangeAlert } from '@/components/ScanChangeAlert';
import { useSettings } from '@/components/AppShell';
import { ReportCard } from '@/components/ReportCard';

// i18n: bant etiketleri sözlükten.
const BAND_BADGES: Record<RiskBand, { key: 'low' | 'suspicious' | 'high'; pillClass: string }> = {
  low: {
    key: 'low',
    pillClass: 'border-risk-low/40 bg-risk-low-surface text-risk-low',
  },
  suspicious: {
    key: 'suspicious',
    pillClass: 'border-risk-suspicious/40 bg-risk-suspicious-surface text-risk-suspicious',
  },
  high: {
    key: 'high',
    pillClass: 'border-risk-high/40 bg-risk-high-surface text-risk-high',
  },
};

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

// Kriz 2: küçük güven/ risk rozetlerinin renkleri.
// Alan adı güveni: yüksek skor = iyi (yeşil). İçerik riski: yüksek skor = riskli (kırmızı).
function domainTrustPillClass(score: number): string {
  if (score >= 70) return 'border-risk-low/40 bg-risk-low-surface text-risk-low';
  if (score >= 40) return 'border-risk-suspicious/40 bg-risk-suspicious-surface text-risk-suspicious';
  return 'border-risk-high/40 bg-risk-high-surface text-risk-high';
}

function contentRiskPillClass(score: number): string {
  if (score >= 70) return 'border-risk-high/40 bg-risk-high-surface text-risk-high';
  if (score >= 30) return 'border-risk-suspicious/40 bg-risk-suspicious-surface text-risk-suspicious';
  return 'border-risk-low/40 bg-risk-low-surface text-risk-low';
}

function previewText(report: AnalysisReport, noPreviewLabel: string): string {
  const base =
    report.analyzedText.trim() ||
    report.urls[0]?.input ||
    report.verdictTitle ||
    noPreviewLabel;
  if (base.length <= 80) {
    return base;
  }
  return `${base.slice(0, 80)}…`;
}

export default function HistoryPage() {
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const { settings, historyVersion, openSettings } = useSettings();
  const [reports, setReports] = useState<AnalysisReport[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedGroupId, setExpandedGroupId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setReports(loadHistory());
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [historyVersion]);

  const groups = groupHistoryByScanKey(reports);
  const ungrouped = reports.filter((item) => !scanKeyOfReport(item));
  const hasNothing = loaded && groups.length === 0 && ungrouped.length === 0;

  const rescanGroup = (scanKey: string) => {
    router.push(`/?yenidenTara=${encodeURIComponent(scanKey)}`);
  };

  return (
    <Container className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1>{t('history.title')}</h1>
          <p className="mt-1 text-sm text-ink">
            {t('history.description')}
          </p>
        </div>

        <button type="button" onClick={openSettings} className="btn-secondary text-xs">
          {t('history.exportButton')}
        </button>
      </div>

      {hasNothing ? (
        <div className="card p-8 text-center">
          <svg
            className="mx-auto h-10 w-10 text-muted"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <polyline points="12 7 12 12 15 14" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <h2 className="mt-3 text-base font-semibold text-ink">
            {t('history.empty.title')}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {t('history.empty.detail')}
          </p>
          <Link href="/" className="btn-primary mt-5">
            {t('history.empty.cta')}
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {/* URL bazlı tarama grupları */}
          {groups.map((group) => {
            const latest = group.reports[0];
            const previous = group.reports[1];
            // Son iki taramanın farkı tek kural kaynağından (lib/compare.ts):
            // herhangi bir alan farkı varsa 'Değişti' rozeti gösterilir.
            const changed = previous ? diffReports(previous, latest).changes.length > 0 : false;
            const band = bandFor(latest.riskScore, settings.thresholds);
            const badge = BAND_BADGES[band];
            // Kriz 2: alan adı güveni / içerik riski iki küçük rozet.
            const trust = trustForReport(latest, settings.thresholds);
            const isGroupOpen = expandedGroupId === group.scanKey;

            return (
              <div key={group.scanKey} className="card overflow-hidden">
                <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${badge.pillClass}`}
                      >
                        {Math.round(latest.riskScore)} / 100 · {t(`bands.${badge.key}` as const)}
                      </span>
                      {changed && (
                        <span className="inline-flex items-center rounded-full border border-risk-high/40 bg-risk-high-surface px-2.5 py-0.5 text-[11px] font-bold text-risk-high">
                          {t('history.changed')}
                        </span>
                      )}
                      {/* Kriz 2: alan adı güveni / içerik riski rozetleri */}
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${domainTrustPillClass(trust.domain.score)}`}
                        title={t('history.domainTrustTitle')}
                      >
                        {t('history.domainTrustPill', { score: trust.domain.score })}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${contentRiskPillClass(trust.content.score)}`}
                        title={t('history.contentRiskTitle')}
                      >
                        {t('history.contentRiskPill', { score: trust.content.score })}
                      </span>
                      <span className="text-xs text-muted">
                        {t('history.scansMeta', {
                          count: group.reports.length,
                          date: formatDate(latest.createdAt, locale),
                        })}
                      </span>
                    </div>
                    <p className="truncate font-mono text-sm font-medium text-ink">
                      {latest.urls[0]?.input || group.scanKey}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => rescanGroup(group.scanKey)}
                      disabled={isRedactedScanKey(group.scanKey)}
                      className="btn-primary px-3 py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-60"
                      title={t(isRedactedScanKey(group.scanKey) ? 'history.rescanUnavailable' : 'history.rescanTitle')}
                    >
                      {t('history.rescan')}
                    </button>
                    <button
                      type="button"
                      aria-expanded={isGroupOpen}
                      onClick={() => setExpandedGroupId(isGroupOpen ? null : group.scanKey)}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      {isGroupOpen ? t('history.hideScans') : t('history.showScans')}
                    </button>
                  </div>
                </div>

                {isGroupOpen && (
                  <div className="space-y-3 border-t border-line bg-surface p-3 sm:p-4">
                    {group.reports.map((item, index) => {
                      const isExpanded = expandedId === item.id;
                      // Açılan raporun aynı scanKey'e sahip önceki taraması
                      // (varsa) fark kartı için bulunur.
                      const prevScan = isExpanded ? findPreviousScan(reports, item) : undefined;
                      return (
                      <div key={item.id} className="rounded-xl border border-line bg-card">
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() => setExpandedId(isExpanded ? null : item.id)}
                          className="flex min-h-[52px] w-full flex-col gap-1.5 p-3 text-left transition sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-muted">
                              #{group.reports.length - index}
                            </span>
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${BAND_BADGES[bandFor(item.riskScore, settings.thresholds)].pillClass}`}
                            >
                              {Math.round(item.riskScore)} / 100
                            </span>
                            <span className="text-xs text-muted">
                              {formatDate(item.createdAt, locale)}
                            </span>
                          </div>
                          <span className="text-xs font-semibold text-muted">
                            {isExpanded ? t('history.hideReport') : t('history.openReport')}
                          </span>
                        </button>
                        {isExpanded && (
                          <div className="border-t border-line p-3">
                            {item.minimized && (
                              <p className="mb-3 text-xs text-muted">{t('history.minimizedNote')}</p>
                            )}
                            {prevScan && (
                              <div className="mb-3">
                                <ScanChangeAlert diff={diffReports(prevScan, item)} />
                              </div>
                            )}
                            <ReportCard
                              report={item}
                              thresholds={settings.thresholds}
                              onNewAnalysis={() => router.push('/')}
                              trustSplit={settings.trustSplit}
                            />
                          </div>
                        )}
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {/* URL'siz eski kayıtlar (yalnızca metin/görsel) */}
          {ungrouped.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
                {t('history.ungrouped')}
              </h2>
              {ungrouped.map((item) => {
                const band = bandFor(item.riskScore, settings.thresholds);
                const badge = BAND_BADGES[band];
                const isOpen = expandedId === item.id;

                return (
                  <div key={item.id} className="card card-link overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setExpandedId(isOpen ? null : item.id)}
                      className="flex min-h-[64px] w-full flex-col gap-2 p-4 text-left transition sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${badge.pillClass}`}
                          >
                            {Math.round(item.riskScore)} / 100 · {t(`bands.${badge.key}` as const)}
                          </span>
                          <span className="text-xs text-muted">
                            {formatDate(item.createdAt, locale)}
                          </span>
                        </div>
                        <p className="truncate text-sm font-medium text-ink">
                          {previewText(item, t('history.noPreview'))}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-muted">
                        <span>{isOpen ? t('history.hideReport') : t('history.openReport')}</span>
                        <svg
                          className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          aria-hidden="true"
                        >
                          <polyline points="6 9 12 15 18 9" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </div>
                    </button>

                    {isOpen && (
                      <div className="border-t border-line bg-surface p-3 sm:p-4">
                        {item.minimized && (
                          <p className="mb-3 text-xs text-muted">{t('history.minimizedNote')}</p>
                        )}
                        <ReportCard
                          report={item}
                          thresholds={settings.thresholds}
                          onNewAnalysis={() => router.push('/')}
                          trustSplit={settings.trustSplit}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </Container>
  );
}
