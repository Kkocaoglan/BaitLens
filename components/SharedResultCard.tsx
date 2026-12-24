// components/SharedResultCard.tsx — F2: /r#<kod> fragment'ını çözüp büyük ve
// sade bir salt-okunur sonuç kartı çizer. Bozuk/eksik kod çökmez; Türkçe hata
// kartı gösterilir.
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { decodeShareSummary, ShareSummary } from '@/lib/shareReport';
import { Container } from '@/components/Container';
import { useLocale, useT } from '@/lib/i18n';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ok'; summary: ShareSummary }
  | { kind: 'error' };

// i18n: rozet etiketleri sözlükten; simge ve renk sabit.
const BAND_VIEW: Record<
  ShareSummary['band'],
  { key: 'low' | 'suspicious' | 'high'; icon: string; badgeClass: string }
> = {
  low: {
    key: 'low',
    icon: '✓',
    badgeClass: 'bg-risk-low-surface text-risk-low border-risk-low/40',
  },
  suspicious: {
    key: 'suspicious',
    icon: '?',
    badgeClass: 'bg-risk-suspicious-surface text-risk-suspicious border-risk-suspicious/40',
  },
  high: {
    key: 'high',
    icon: '!',
    badgeClass: 'bg-risk-high-surface text-risk-high border-risk-high/40',
  },
};

const KIND_KEYS: Record<ShareSummary['kinds'][number], 'text' | 'url' | 'image'> = {
  text: 'text',
  url: 'url',
  image: 'image',
};

export function SharedResultCard() {
  const t = useT();
  const [state, setState] = useState<LoadState>({ kind: 'loading' });

  useEffect(() => {
    const fragment = window.location.hash.replace(/^#/, '');
    const summary = fragment ? decodeShareSummary(fragment) : null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- yalnızca bağlantı fragment'ı ile bir kez çözülür
    setState(summary ? { kind: 'ok', summary } : { kind: 'error' });
  }, []);

  return (
    <Container className="max-w-2xl">
      {state.kind === 'loading' && (
        <p className="text-sm text-muted" aria-live="polite">
          {t('shared.loading')}
        </p>
      )}

      {state.kind === 'error' && (
        <div role="alert" className="card p-6 text-center">
          <p className="font-semibold text-ink">{t('shared.errorTitle')}</p>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {t('shared.errorDetail')}
          </p>
          <div className="mt-4 flex justify-center">
            <Link href="/" className="btn-primary">
              {t('shared.cta')}
            </Link>
          </div>
        </div>
      )}

      {state.kind === 'ok' && (
        <SharedSummary summary={state.summary} />
      )}
    </Container>
  );
}

function SharedSummary({ summary }: { summary: ShareSummary }) {
  const t = useT();
  const locale = useLocale();
  const bandView = BAND_VIEW[summary.band];

  const formatDateLocalized = (iso: string): string => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(date);
  };

  return (
    <article className="card overflow-hidden">
      <div className="p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">
          {t('shared.header')}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-ink">{t('shared.unverified')}</p>

        {/* Büyük bant rozeti ve skor */}
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-base font-semibold ${bandView.badgeClass}`}
          >
            <span
              aria-hidden="true"
              className="flex h-6 w-6 items-center justify-center rounded-full border border-current text-sm font-bold"
            >
              {bandView.icon}
            </span>
            {t(`shared.bands.${bandView.key}` as const)}
          </span>
          <span className="font-mono text-4xl font-medium tabular-nums text-ink">
            {summary.score}
            <span className="text-lg text-muted"> / 100</span>
          </span>
        </div>

        <h1 className="mt-4 text-xl font-medium text-ink sm:text-2xl">{summary.verdict}</h1>

        {summary.kinds.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {summary.kinds.map((kind) => (
              <span
                key={kind}
                className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-medium text-ink"
              >
                {t(`shared.kinds.${KIND_KEYS[kind]}` as const)}
              </span>
            ))}
          </div>
        )}

        {(summary.domainTrust !== undefined || summary.contentRisk !== undefined) && (
          <dl className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {summary.domainTrust !== undefined && (
              <div className="rounded-xl border border-line bg-surface px-3.5 py-2.5">
                <dt className="text-xs font-medium text-muted">{t('shared.domainTrust')}</dt>
                <dd className="font-mono text-sm font-semibold tabular-nums text-ink">
                  {summary.domainTrust} / 100
                </dd>
              </div>
            )}
            {summary.contentRisk !== undefined && (
              <div className="rounded-xl border border-line bg-surface px-3.5 py-2.5">
                <dt className="text-xs font-medium text-muted">{t('shared.contentRisk')}</dt>
                <dd className="font-mono text-sm font-semibold tabular-nums text-ink">
                  {summary.contentRisk} / 100
                </dd>
              </div>
            )}
          </dl>
        )}
      </div>

      <div className="space-y-6 border-t border-line p-6 sm:p-8">
        <section aria-labelledby="shared-why">
          <h2 id="shared-why" className="text-base font-semibold text-ink">
            {t('shared.why')}
          </h2>
          {summary.signals.length > 0 ? (
            <ul className="mt-2 space-y-1.5">
              {summary.signals.map((signal, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-sm leading-relaxed text-ink">
                  <span
                    aria-hidden="true"
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                  />
                  <span>{signal}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">{t('shared.noSignals')}</p>
          )}
        </section>

        <section aria-labelledby="shared-what">
          <h2 id="shared-what" className="text-base font-semibold text-ink">
            {t('shared.what')}
          </h2>
          <ol className="mt-2 space-y-1.5">
            {summary.advice.map((advice, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-sm leading-relaxed text-ink">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent font-mono text-[11px] font-semibold text-accent-ink">
                  {idx + 1}
                </span>
                <span>{advice}</span>
              </li>
            ))}
          </ol>
        </section>

        <p className="text-xs text-muted">
          {summary.domainName && (
            <>
              {t('shared.domainLabel')}
              <span className="font-mono font-medium text-ink">{summary.domainName}</span> ·{' '}
            </>
          )}
          {formatDateLocalized(summary.at)}
        </p>

        <p className="text-xs leading-relaxed text-muted">
          {t('shared.note')}
        </p>
      </div>

      <div className="border-t border-line bg-surface p-6 text-center sm:p-8">
        <Link href="/" className="btn-primary w-full sm:w-auto">
          {t('shared.cta')}
        </Link>
      </div>
    </article>
  );
}
