// components/ActionCard.tsx
// Rapordaki tek aktif öneri — tonu risk bandına göre resmi risk tokenlarını kullanır.
'use client';

import React from 'react';
import { primaryAction } from '@/lib/actionCard';
import { AnalysisReport, RiskBand } from '@/lib/types';
import { useT } from '@/lib/i18n';

const TONE_META = {
  danger: {
    box: 'border-risk-high/40 bg-risk-high-surface',
    text: 'text-risk-high',
    icon: (
      <>
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="8" x2="12" y2="13" strokeLinecap="round" />
        <line x1="12" y1="16" x2="12.01" y2="16" strokeLinecap="round" />
      </>
    ),
  },
  caution: {
    box: 'border-risk-suspicious/40 bg-risk-suspicious-surface',
    text: 'text-risk-suspicious',
    icon: (
      <>
        <path
          d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line x1="12" y1="9" x2="12" y2="13" strokeLinecap="round" />
        <line x1="12" y1="17" x2="12.01" y2="17" strokeLinecap="round" />
      </>
    ),
  },
  ok: {
    box: 'border-risk-low/40 bg-risk-low-surface',
    text: 'text-risk-low',
    icon: (
      <>
        <polyline points="20 6 9 17 4 12" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
} as const;

export function ActionCard({ report, band }: { report: AnalysisReport; band?: RiskBand }) {
  const t = useT();
  // action.title/body lib/actionCard.ts'te üretilir (motor üretimi öneri metni,
  // rapor diliyle gelir); yalnızca çerçeve etiketi sözlükten gelir.
  const action = primaryAction(report, band);
  const meta = TONE_META[action.tone];

  return (
    <section
      aria-label={t('action.aria')}
      className={`rounded-xl border p-4 sm:p-5 ${meta.box}`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-card ring-1 ring-current ${meta.text}`}
          aria-hidden="true"
        >
          <svg
            className="h-4.5 w-4.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            {meta.icon}
          </svg>
        </span>

        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <h3 className={`text-sm font-bold ${meta.text}`}>{action.title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-ink">{action.body}</p>
          </div>

          {action.officialUrl && (
            <div className="pt-1">
              <a
                href={action.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary text-xs"
              >
                {action.officialLabel ?? t('action.officialFallback')}
                <svg
                  className="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path
                    d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <polyline points="15 3 21 3 21 9" strokeLinecap="round" strokeLinejoin="round" />
                  <line x1="10" y1="14" x2="21" y2="3" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </a>
            </div>
          )}

          {action.secondary && (
            <p className="rounded-lg border border-line bg-card px-3 py-2.5 text-xs font-semibold leading-relaxed text-ink">
              {action.secondary}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
