// components/ScanTimeline.tsx
'use client';

import type { AnalysisReport, RiskBand } from '@/lib/types';
import { formatStamp } from '@/lib/compare';
import { useT } from '@/lib/i18n';

export interface ScanTimelineProps {
  scans: AnalysisReport[];
  currentId: string;
  onRescan?: () => void;
  rescanning?: boolean;
}

const BAND_PILL_STYLES: Record<RiskBand, string> = {
  high: 'border-risk-high bg-risk-high-surface text-risk-high',
  suspicious:
    'border-risk-suspicious bg-risk-suspicious-surface text-risk-suspicious',
  low: 'border-risk-low/40 bg-risk-low-surface text-risk-low',
};

const BAND_DOT_STYLES: Record<RiskBand, string> = {
  high: 'bg-risk-high',
  suspicious: 'bg-risk-suspicious',
  low: 'bg-risk-low',
};

function formatDelta(
  currentScore: number,
  previousScore: number | undefined,
  sameLabel: string,
): { text: string; className: string } | null {
  if (previousScore === undefined) {
    return null;
  }
  const diff = currentScore - previousScore;
  if (diff > 0) {
    return {
      text: `+${diff}`,
      className: 'font-mono text-risk-high',
    };
  }
  if (diff < 0) {
    return {
      text: `−${Math.abs(diff)}`,
      className: 'font-mono text-risk-low',
    };
  }
  return {
    text: sameLabel,
    className: 'text-muted',
  };
}

export function ScanTimeline({
  scans,
  currentId,
  onRescan,
  rescanning = false,
}: ScanTimelineProps) {
  const t = useT();
  const oldestFirst = [...scans].sort((a, b) => {
    const ta = Date.parse(a.createdAt);
    const tb = Date.parse(b.createdAt);
    const safeA = Number.isNaN(ta) ? 0 : ta;
    const safeB = Number.isNaN(tb) ? 0 : tb;
    return safeA - safeB;
  });

  const timelineEntries = oldestFirst
    .map((scan, index) => {
      const prevScan = index > 0 ? oldestFirst[index - 1] : undefined;
      return {
        scan,
        delta: formatDelta(scan.riskScore, prevScan?.riskScore, t('timeline.same')),
      };
    })
    .reverse();

  return (
    <section
      aria-label={t('timeline.aria')}
      className="card border border-line bg-card p-4 sm:p-5 text-ink"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-ink">
              {t('timeline.title', { count: scans.length })}
            </h2>
            {onRescan && (
              <p className="mt-1 text-xs text-muted">
                {t('timeline.hint')}
              </p>
            )}
          </div>

          {onRescan && (
            <button
              type="button"
              onClick={onRescan}
              disabled={rescanning}
              aria-busy={rescanning}
              className="btn-primary inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {rescanning ? (
                <>
                  <svg
                    className="h-4 w-4 animate-spin"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z"
                    />
                  </svg>
                  <span>{t('timeline.rescanning')}</span>
                </>
              ) : (
                <>
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                    <path d="M3 3v5h5" />
                    <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                    <path d="M16 16h5v5" />
                  </svg>
                  <span>{t('timeline.rescan')}</span>
                </>
              )}
            </button>
          )}
        </div>

        {timelineEntries.length === 0 ? (
          <p className="text-sm text-muted">{t('timeline.empty')}</p>
        ) : (
          <ol className="relative space-y-2 border-l border-line pl-4">
            {timelineEntries.map(({ scan, delta }) => {
              const isCurrent = scan.id === currentId;
              return (
                <li
                  key={scan.id}
                  className={`relative flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-sm ${
                    isCurrent
                      ? 'border-line bg-surface font-medium'
                      : 'border-transparent bg-card'
                  }`}
                >
                  <span
                    className={`absolute -left-[21px] top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full ring-2 ring-card ${BAND_DOT_STYLES[scan.band]}`}
                    aria-hidden="true"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-ink sm:text-sm">
                      {formatStamp(scan.createdAt)}
                    </span>
                    {isCurrent && (
                      <span className="rounded bg-card px-1.5 py-0.5 text-xs font-medium text-muted border border-line">
                        {t('timeline.current')}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5">
                    {delta && (
                      <span
                        className={`text-xs font-medium ${delta.className}`}
                      >
                        {delta.text}
                      </span>
                    )}
                    <span
                      aria-label={t('gauge.svgAria', {
                        score: scan.riskScore,
                        band: t(`bandShort.${scan.band}` as const),
                      })}
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold ${BAND_PILL_STYLES[scan.band]}`}
                    >
                      {scan.riskScore} / 100
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}

export default ScanTimeline;
