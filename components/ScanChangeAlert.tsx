// components/ScanChangeAlert.tsx
'use client';

import type { ScanChange, ScanDiff } from '@/lib/types';
import { formatElapsed, formatStamp } from '@/lib/compare';
import { useLang, useT } from '@/lib/i18n';

export interface ScanChangeAlertProps {
  diff: ScanDiff;
}

const LEVEL_STYLES: Record<
  ScanDiff['level'],
  { container: string; accent: string; badge: string }
> = {
  danger: {
    container: 'border-risk-high bg-risk-high-surface',
    accent: 'text-risk-high',
    badge: 'border-risk-high bg-card text-risk-high',
  },
  warning: {
    container: 'border-risk-suspicious bg-risk-suspicious-surface',
    accent: 'text-risk-suspicious',
    badge: 'border-risk-suspicious bg-card text-risk-suspicious',
  },
  none: {
    container: 'border-line bg-surface',
    accent: 'text-muted',
    badge: 'border-line bg-card text-ink',
  },
};

const ROW_TINT: Record<ScanChange['severity'], string> = {
  danger: 'bg-risk-high-surface',
  warning: 'bg-risk-suspicious-surface',
  info: 'bg-card',
};

const VALUE_ACCENT: Record<ScanChange['severity'], string> = {
  danger: 'text-risk-high font-semibold',
  warning: 'text-risk-suspicious font-semibold',
  info: 'text-ink',
};

function LevelIcon({ level }: { level: ScanDiff['level'] }) {
  if (level === 'danger') {
    return (
      <svg
        className="h-5 w-5 shrink-0 text-risk-high"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="M12 8v4" />
        <path d="M12 16h.01" />
      </svg>
    );
  }

  if (level === 'warning') {
    return (
      <svg
        className="h-5 w-5 shrink-0 text-risk-suspicious"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
      </svg>
    );
  }

  return (
    <svg
      className="h-4 w-4 shrink-0 text-muted"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

export function ScanChangeAlert({ diff }: ScanChangeAlertProps) {
  const t = useT();
  const { lang } = useLang();
  const styles = LEVEL_STYLES[diff.level];
  const prevStamp = formatStamp(diff.previousAt);
  const currStamp = formatStamp(diff.currentAt);
  // change.label / diff.headline lib/compare.ts'te (motor tarafı) üretilir; aynen gösterilir.
  const elapsedLabel = `${formatElapsed(diff.elapsedMs, lang)} ${t('scanChange.elapsedSuffix')}`;

  if (diff.level === 'none') {
    return (
      <section
        aria-label={t('scanChange.aria')}
        className={`card border px-4 py-3 text-ink ${styles.container}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <div className="flex min-w-0 items-center gap-2">
            <LevelIcon level="none" />
            <span className="font-semibold text-ink">
              {t('scanChange.inlineTitle')}
            </span>
            <p className="text-muted" aria-live="polite">
              {diff.headline}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="rounded-md border border-line bg-card px-2 py-0.5">
              {t('scanChange.previous')}{' '}
              <span className="font-mono text-ink">{prevStamp}</span>
            </span>
            <span className="rounded-md border border-line bg-card px-2 py-0.5">
              {t('scanChange.current')}{' '}
              <span className="font-mono text-ink">{currStamp}</span>
            </span>
            <span className="rounded-md border border-line bg-card px-2 py-0.5 font-medium text-ink">
              {elapsedLabel}
            </span>
            <span className="rounded-md border border-line bg-card px-2 py-0.5 font-mono text-ink">
              {diff.scoreBefore} → {diff.scoreAfter}
            </span>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label={t('scanChange.aria')}
      className={`card border p-4 sm:p-5 text-ink ${styles.container}`}
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5">
            <LevelIcon level={diff.level} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className={`text-sm font-semibold ${styles.accent}`}>
              {t('scanChange.title')}
            </h2>
            <p
              aria-live="polite"
              className="mt-0.5 text-base font-semibold leading-snug text-ink"
            >
              {diff.headline}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-card px-2.5 py-1 text-muted">
            <span>{t('scanChange.previous')}</span>
            <span className="font-mono text-ink">{prevStamp}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-card px-2.5 py-1 text-muted">
            <span>{t('scanChange.current')}</span>
            <span className="font-mono text-ink">{currStamp}</span>
          </span>
          <span className="inline-flex items-center rounded-md border border-line bg-card px-2.5 py-1 font-medium text-ink">
            {elapsedLabel}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium ${styles.badge}`}
          >
            <span className="font-mono font-semibold">
              {diff.scoreBefore} → {diff.scoreAfter}
            </span>
            <span className="text-muted">
              ({t(`bandShort.${diff.bandBefore}` as const)} → {t(`bandShort.${diff.bandAfter}` as const)})
            </span>
          </span>
        </div>

        {diff.changes.length > 0 && (
          <div className="overflow-hidden rounded-lg border border-line bg-card">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="hidden border-b border-line bg-surface text-xs font-semibold uppercase tracking-wide text-muted sm:table-header-group">
                <tr>
                  <th scope="col" className="w-1/4 px-3 py-2">
                    {t('scanChange.colField')}
                  </th>
                  <th scope="col" className="w-[37.5%] px-3 py-2">
                    {t('scanChange.colBefore')}
                  </th>
                  <th scope="col" className="w-[37.5%] px-3 py-2">
                    {t('scanChange.colNow')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {diff.changes.map((change) => (
                  <tr
                    key={change.field}
                    className={`block px-3 py-2.5 sm:table-row sm:p-0 ${ROW_TINT[change.severity]}`}
                  >
                    <td className="block font-medium text-ink sm:table-cell sm:px-3 sm:py-2.5 sm:align-top">
                      {change.label}
                    </td>
                    <td className="mt-1 block font-mono text-xs break-all text-muted sm:mt-0 sm:table-cell sm:px-3 sm:py-2.5 sm:align-top sm:text-sm">
                      <span className="mr-1.5 font-sans text-xs font-medium text-muted sm:hidden">
                        {t('scanChange.mobileBefore')}
                      </span>
                      {change.before}
                    </td>
                    <td
                      className={`mt-1 block font-mono text-xs break-all sm:mt-0 sm:table-cell sm:px-3 sm:py-2.5 sm:align-top sm:text-sm ${VALUE_ACCENT[change.severity]}`}
                    >
                      <span className="mr-1.5 font-sans text-xs font-medium text-muted sm:hidden">
                        {t('scanChange.mobileNow')}
                      </span>
                      {change.after}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {(diff.addedSignals.length > 0 || diff.removedSignals.length > 0) && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {diff.addedSignals.length > 0 && (
              <div className="rounded-lg border border-line bg-card p-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-risk-high">
                  {t('scanChange.addedSignals')}
                </h3>
                <ul className="mt-2 space-y-1 text-xs text-ink">
                  {diff.addedSignals.map((signal) => (
                    <li key={signal.id} className="flex items-start gap-1.5">
                      <span
                        className="font-mono font-bold text-risk-high"
                        aria-hidden="true"
                      >
                        +
                      </span>
                      <span>{signal.title}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {diff.removedSignals.length > 0 && (
              <div className="rounded-lg border border-line bg-card p-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                  {t('scanChange.removedSignals')}
                </h3>
                <ul className="mt-2 space-y-1 text-xs text-muted">
                  {diff.removedSignals.map((signal) => (
                    <li key={signal.id} className="flex items-start gap-1.5">
                      <span className="font-mono font-bold" aria-hidden="true">
                        −
                      </span>
                      <span>{signal.title}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export default ScanChangeAlert;
