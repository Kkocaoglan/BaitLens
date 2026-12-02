// components/ConfusableBox.tsx
// P-K4: Homoglif / punycode analiz kutusu — UrlSummary içinde,
// finding.confusables (isPunycode || confusables.length > 0) iken gösterilir.
'use client';

import React from 'react';
import type { ConfusableReport } from '@/lib/types';
import { useT } from '@/lib/i18n';

export function ConfusableBox({ report }: { report: ConfusableReport }) {
  const t = useT();
  const hasConfusables = report.confusables.length > 0;
  // QA2 (Q14): tüm ASCII dışı karakterler tek alfabeli Yunan ya da Kiril ise ve
  // marka eşleşmesi yoksa (meşru yerel IDN, ör. ελλάδα.gr) karakterler 'bilgi'
  // olarak gösterilir; 'şüpheli' değil.
  const legitSingleScript = report.legitSingleScript === true && !report.mixedScript;

  const scriptLabel = (script: string): string => {
    const key = script as keyof typeof CONFUSABLE_SCRIPT_KEYS;
    if (key in CONFUSABLE_SCRIPT_KEYS) {
      return t(`confusable.scripts.${CONFUSABLE_SCRIPT_KEYS[key]}` as const);
    }
    return script;
  };

  const charListLabel = legitSingleScript
    ? t('confusable.charKind.info')
    : t('confusable.charKind.suspicious');

  const screenReaderSummary = [
    report.isPunycode
      ? t('confusable.sr.punycode', { ascii: report.asciiHost, unicode: report.unicodeHost })
      : t('confusable.sr.unicodeOnly', { host: report.unicodeHost }),
    report.mixedScript ? t('confusable.sr.mixed') : t('confusable.sr.noMixed'),
    hasConfusables
      ? t('confusable.sr.found', {
          count: report.confusables.length,
          kind: charListLabel,
          list: report.confusables
            .map((c) =>
              t('confusable.sr.foundItem', {
                codePoint: c.codePoint,
                script: scriptLabel(c.script),
                looksLike: c.looksLike,
              })
            )
            .join('; '),
        })
      : t('confusable.sr.noneFound'),
    report.skeleton ? t('confusable.sr.skeleton', { skeleton: report.skeleton }) : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className="space-y-3 rounded-lg border border-line bg-card px-3 py-2.5 text-xs"
      aria-label={t('confusable.aria')}
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold text-ink">{t('confusable.title')}</p>
        {report.mixedScript && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-risk-high/40 bg-risk-high-surface px-2.5 py-1 text-xs font-bold text-risk-high">
            <svg
              className="h-3.5 w-3.5 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              aria-hidden="true"
            >
              <path
                d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <line x1="12" y1="9" x2="12" y2="13" strokeLinecap="round" />
              <line x1="12" y1="17" x2="12.01" y2="17" strokeLinecap="round" />
            </svg>
            <span>{t('confusable.mixedWarning')}</span>
          </span>
        )}
      </div>

      <p className="sr-only">{screenReaderSummary}</p>

      {/* Unicode ↔ Punycode karşılaştırması */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="min-w-0">
          <p className="text-muted">{t('confusable.unicodeForm')}</p>
          <p className="mt-0.5 font-mono text-sm font-semibold text-ink break-all">
            {report.unicodeHost || '—'}
          </p>
        </div>
        <svg
          className="h-4 w-4 shrink-0 text-muted"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <line x1="5" y1="12" x2="19" y2="12" strokeLinecap="round" />
          <polyline points="12 5 19 12 12 19" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div className="min-w-0">
          <p className="text-muted">{t('confusable.punycodeForm')}</p>
          <p className="mt-0.5 font-mono text-sm text-ink break-all">
            {report.asciiHost || '—'}
          </p>
        </div>
      </div>

      {/* Alfabe rozetleri */}
      {report.scripts.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-muted">{t('confusable.scriptsLabel')}</span>
          {report.scripts.map((script) => (
            <span
              key={script}
              className="rounded-full border border-line bg-surface px-2.5 py-1 font-medium text-ink"
            >
              {scriptLabel(script)}
            </span>
          ))}
        </div>
      )}

      {/* Şüpheli / bilgi karakter tablosu */}
      {hasConfusables && (
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">
            {legitSingleScript
              ? t('confusable.table.captionLegit')
              : t('confusable.table.captionSuspicious')}
          </caption>
          <thead>
            <tr className="text-muted">
              <th scope="col" className="py-1 pr-3 font-medium">
                {t('confusable.table.char')}
              </th>
              <th scope="col" className="py-1 pr-3 font-medium">
                {t('confusable.table.codePoint')}
              </th>
              <th scope="col" className="py-1 pr-3 font-medium">
                {t('confusable.table.script')}
              </th>
              <th scope="col" className="py-1 font-medium">
                {t('confusable.table.looksLike')}
              </th>
            </tr>
          </thead>
          <tbody>
            {report.confusables.map((entry, idx) => (
              <tr key={`${entry.codePoint}-${entry.index}-${idx}`} className="border-t border-line">
                <td className="py-1.5 pr-3">
                  <span
                    className={
                      legitSingleScript
                        ? 'inline-block min-w-6 rounded border border-line bg-surface px-1.5 py-0.5 text-center font-mono text-sm font-semibold text-ink'
                        : 'inline-block min-w-6 rounded border border-risk-high/40 bg-risk-high-surface px-1.5 py-0.5 text-center font-mono text-sm font-bold text-risk-high'
                    }
                    title={`${entry.char} (${entry.codePoint})`}
                  >
                    {entry.char}
                  </span>
                </td>
                <td className="py-1.5 pr-3 font-mono text-ink">{entry.codePoint}</td>
                <td className="py-1.5 pr-3 text-ink">{scriptLabel(entry.script)}</td>
                <td className="py-1.5 font-mono font-semibold text-ink">{entry.looksLike}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {legitSingleScript && hasConfusables && (
        <p className="text-muted">
          {t('confusable.legitNote', {
            script: scriptLabel(report.confusables[0]?.script ?? ''),
          })}
        </p>
      )}

      {/* Görsel iskelet */}
      {report.skeleton && (
        <p className="break-all">
          <span className="text-muted">{t('confusable.skeletonLabel')}</span>
          <span className="font-mono font-semibold text-ink">{report.skeleton}</span>
        </p>
      )}
    </div>
  );
}

// i18n: alfabe etiketleri sözlükte; bilinmeyen alfabe adı olduğu gibi gösterilir.
const CONFUSABLE_SCRIPT_KEYS: Record<string, string> = {
  Latin: 'Latin',
  'Latin-accented': 'Latin-accented',
  'Turkish-Latin-ext': 'Turkish-Latin-ext',
  Cyrillic: 'Cyrillic',
  Greek: 'Greek',
  Armenian: 'Armenian',
  Cherokee: 'Cherokee',
  Other: 'Other',
};
