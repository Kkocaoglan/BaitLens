// components/TrustBreakdown.tsx
// Kriz 2: alan adı güveni ve içerik riski iki ayrı kart olarak gösterilir.
// Şartname: docs/HACKATHON.md §4. RiskGauge'nin hemen altında kullanılır.
'use client';

import React from 'react';
import type { TrustBreakdown } from '@/lib/types';
import { useT } from '@/lib/i18n';

// i18n: kart ÇERÇEVE metinleri sözlükten; factor.label (motor üretimi) aynen kalır.
const DOMAIN_LEVEL_META: Record<
  TrustBreakdown['domain']['level'],
  { key: 'high' | 'medium' | 'low' | 'unknown'; pillClass: string }
> = {
  high: {
    key: 'high',
    pillClass: 'border-risk-low/40 bg-risk-low-surface text-risk-low',
  },
  medium: {
    key: 'medium',
    pillClass: 'border-risk-suspicious/40 bg-risk-suspicious-surface text-risk-suspicious',
  },
  low: {
    key: 'low',
    pillClass: 'border-risk-high/40 bg-risk-high-surface text-risk-high',
  },
  unknown: {
    key: 'unknown',
    pillClass: 'border-line bg-surface text-muted',
  },
};

const CONTENT_BAND_META: Record<
  TrustBreakdown['content']['band'],
  { key: 'low' | 'suspicious' | 'high'; pillClass: string; numberClass: string }
> = {
  low: {
    key: 'low',
    pillClass: 'border-risk-low/40 bg-risk-low-surface text-risk-low',
    numberClass: 'text-risk-low',
  },
  suspicious: {
    key: 'suspicious',
    pillClass: 'border-risk-suspicious/40 bg-risk-suspicious-surface text-risk-suspicious',
    numberClass: 'text-risk-suspicious',
  },
  high: {
    key: 'high',
    pillClass: 'border-risk-high/40 bg-risk-high-surface text-risk-high',
    numberClass: 'text-risk-high',
  },
};

const SOURCE_KEYS: Record<TrustBreakdown['content']['sources'][number], 'message' | 'landing' | 'image'> = {
  message: 'message',
  landing: 'landing',
  image: 'image',
};

function ShieldIcon({ className }: { className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      aria-hidden="true"
    >
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ContentIcon({ className }: { className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      aria-hidden="true"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="14 2 14 8 20 8" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="9" y1="13" x2="15" y2="13" strokeLinecap="round" />
      <line x1="9" y1="17" x2="13" y2="17" strokeLinecap="round" />
    </svg>
  );
}

export function TrustBreakdownCard({
  trust,
}: {
  trust: TrustBreakdown;
}) {
  const t = useT();
  const domainMeta = DOMAIN_LEVEL_META[trust.domain.level];
  const contentMeta = CONTENT_BAND_META[trust.content.band];

  return (
    <section aria-labelledby="trust-breakdown-heading" className="mt-5 space-y-3">
      <h3 id="trust-breakdown-heading" className="text-sm font-semibold text-ink">
        {t('trust.heading')}
      </h3>

      {trust.platformAbuse && (
        <div
          role="alert"
          className="rounded-xl border border-risk-high/40 bg-risk-high-surface p-3.5"
        >
          <p className="text-sm font-bold text-risk-high">
            {t('trust.platformAbuseTitle')}
          </p>
          <p className="mt-1 text-sm text-ink">{trust.headline}</p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {/* Alan adı güveni */}
        <div className="rounded-xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ShieldIcon className="h-4 w-4 shrink-0 text-accent" />
              <span>{t('trust.domain.title')}</span>
            </div>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${domainMeta.pillClass}`}
            >
              {t(`trust.domain.levels.${domainMeta.key}`)}
            </span>
          </div>
          <p
            className="mt-1 font-mono text-2xl font-medium tabular-nums text-ink"
            aria-label={t('trust.domain.aria', { score: trust.domain.score })}
          >
            {trust.domain.score} / 100
          </p>

          {trust.domain.platform && (
            <p className="mt-2 rounded-lg border border-accent/30 bg-accent/10 px-2.5 py-1.5 text-xs text-ink">
              {t('trust.domain.platform')}
              <span className="font-semibold">{trust.domain.platform}</span>
              {!trust.domain.publisherVerified && (
                <span className="text-muted">{t('trust.domain.publisherUnverified')}</span>
              )}
            </p>
          )}

          <ul className="mt-2.5 space-y-1">
            {trust.domain.factors.map((factor, index) => {
              if (factor.kind === 'info') {
                return (
                  <li key={`${factor.label}-${index}`} className="text-xs text-muted">
                    {factor.label}
                  </li>
                );
              }
              const isPlus = factor.kind === 'plus';
              return (
                <li
                  key={`${factor.label}-${index}`}
                  className={`flex items-baseline gap-1.5 text-xs font-medium ${
                    isPlus ? 'text-risk-low' : 'text-risk-high'
                  }`}
                >
                  <span className="shrink-0 font-mono tabular-nums">
                    {isPlus ? `+${factor.effect}` : `−${Math.abs(factor.effect)}`}
                  </span>
                  <span>{factor.label}</span>
                </li>
              );
            })}
          </ul>
        </div>

        {/* İçerik riski */}
        <div className="rounded-xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <ContentIcon className="h-4 w-4 shrink-0 text-accent" />
              <span>{t('trust.content.title')}</span>
            </div>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${contentMeta.pillClass}`}
            >
              {t(`trust.content.bands.${contentMeta.key}`)}
            </span>
          </div>
          <p
            className={`mt-1 font-mono text-2xl font-medium tabular-nums ${contentMeta.numberClass}`}
            aria-label={t('trust.content.aria', { score: trust.content.score })}
          >
            {trust.content.score} / 100
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {trust.content.sources.length > 0 ? (
              <>
                <span className="text-xs text-muted">{t('trust.content.sourcesLabel')}</span>
                {trust.content.sources.map((source) => (
                  <span
                    key={source}
                    className="rounded-md border border-line bg-card px-2 py-0.5 text-[11px] font-medium text-ink"
                  >
                    {t(`trust.content.sources.${SOURCE_KEYS[source]}`)}
                  </span>
                ))}
              </>
            ) : (
              <span className="text-xs font-medium text-muted">{t('trust.content.empty')}</span>
            )}
          </div>

          {trust.content.topSignals.length > 0 && (
            <ul className="mt-2.5 space-y-1">
              {trust.content.topSignals.map((signal) => (
                <li key={signal.id} className="flex items-baseline gap-1.5 text-xs text-ink">
                  <span className="font-semibold text-risk-suspicious">•</span>
                  <span>{signal.title}</span>
                  {typeof signal.contribution === 'number' && signal.contribution > 0 && (
                    <span className="shrink-0 font-mono tabular-nums text-muted">
                      +{t('trust.content.points', { count: signal.contribution })}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {trust.confidence === 'limited' && (
        <p className="rounded-lg border border-risk-suspicious/40 bg-risk-suspicious-surface px-3 py-2 text-xs font-medium text-risk-suspicious">
          {t('trust.limitedNote')}
        </p>
      )}

      <p className="text-xs text-muted">
        {t('trust.note')}
      </p>
    </section>
  );
}
