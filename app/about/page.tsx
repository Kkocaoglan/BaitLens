// app/about/page.tsx
// i18n: dil istemcide bilinir — sayfa istemci bileşenine ayrıldı ve tüm
// arayüz metinleri sözlükten gelir (sinyal kimlikleri/ağırlıkları config'den).
'use client';
import React from 'react';
import Link from 'next/link';
import { METRICS } from '@/lib/data/metrics';
import { Container } from '@/components/Container';
import { APP_NAME } from '@/lib/brand';
import { formatMessage, hasTranslation, useLang, useLocale, useT, type Lang } from '@/lib/i18n';
import {
  AI_WEIGHT_CAP,
  DEFAULT_THRESHOLDS,
  LIMITS,
  OFFICIAL_DOMAIN_FACTOR,
  WEIGHTS,
} from '@/lib/config';

// Sinyal kimliği 'grup.ad' biçiminde; sözlükte grup.alt_ad olarak iç içedir.
function signalDescriptionKey(id: string): string | null {
  const dotIndex = id.indexOf('.');
  if (dotIndex <= 0 || dotIndex === id.length - 1) return null;
  return `about.signalDescriptions.${id.slice(0, dotIndex)}.${id.slice(dotIndex + 1)}`;
}

// Bilinen kör nokta açıklamaları sözlükte (about.metrics.misses.<id>);
// sözlükte olmayan bir id gelirse verideki Türkçe metin aynen gösterilir.
// (useT bilinmeyen yolda '' döndürdüğü için varlık kontrolü hasTranslation ile.)
function missDescription(
  t: ReturnType<typeof useT>,
  lang: Lang,
  id: string,
  fallback: string
): string {
  const key = `about.metrics.misses.${id}` as Parameters<ReturnType<typeof useT>>[0];
  if (!hasTranslation(lang, key)) return fallback;
  return t(key);
}

const VITEST_COMMAND = 'npx vitest run tests/eval.test.ts tests/heldout.test.ts';

export default function AboutPage() {
  const t = useT();
  const { lang } = useLang();
  const locale = useLocale();
  const weightEntries = Object.entries(WEIGHTS);

  return (
    <Container className="space-y-6">
      <section className="card p-5 sm:p-6">
        <h1>{t('about.title')}</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink sm:text-base">
          {t('about.intro', { name: APP_NAME })}
        </p>

        {/* 8 adımlı analiz hattı */}
        <ol className="mt-6 space-y-4">
          {(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'] as const).map((key, index) => (
            <li
              key={key}
              className="flex gap-3.5 rounded-xl border border-line bg-surface p-4"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent font-mono text-xs font-semibold text-accent-ink">
                {index + 1}
              </span>
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-ink sm:text-base">
                  {t(`about.steps.${key}.title` as const)}
                </h2>
                <p className="text-sm leading-relaxed text-muted">
                  {t(`about.steps.${key}.detail` as const, {
                    maxHops: LIMITS.redirectMaxHops,
                    maxBytes: LIMITS.pageMaxBytes.toLocaleString(locale),
                    aiCap: Math.round(AI_WEIGHT_CAP * 100),
                    officialFactor: String(OFFICIAL_DOMAIN_FACTOR),
                  })}
                </p>
              </div>
            </li>
          ))}
        </ol>

        {/* Formül kutusu */}
        <div className="mt-5 rounded-xl border border-accent/30 bg-accent/10 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-accent">
            {t('about.formula.label')}
          </p>
          <p className="mt-1 font-mono text-sm font-semibold text-ink">
            Risk = 1 − Π(1 − wᵢ)
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            {formatMessage(t('about.formula.body', {
              suspicious: DEFAULT_THRESHOLDS.suspicious,
              high: DEFAULT_THRESHOLDS.high,
            }), {
              suspiciousWord: (
                <strong key="sw">{t('bands.suspicious')}</strong>
              ),
              highWord: <strong key="hw">{t('bands.high')}</strong>,
            })}
          </p>
        </div>
      </section>

      {/* Sinyal ağırlıkları tablosu */}
      <section className="card p-5 sm:p-6">
        <h2 className="text-ink">
          {t('about.engineSignals.title')}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {t('about.engineSignals.description')}
        </p>

        <div className="mt-4 overflow-x-auto rounded-xl border border-line">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-line bg-surface text-muted">
                <th className="px-3.5 py-2.5 font-semibold">{t('about.engineSignals.colId')}</th>
                <th className="px-3.5 py-2.5 font-semibold">{t('about.engineSignals.colDescription')}</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">{t('about.engineSignals.colWeight')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line bg-card">
              {weightEntries.map(([id, weight]) => {
                const descKey = signalDescriptionKey(id);
                const description =
                  descKey && hasTranslation(lang, descKey)
                    ? t(descKey)
                    : t('about.engineSignals.defaultDescription');
                return (
                  <tr key={id} className="hover:bg-surface">
                    <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs font-semibold text-ink">
                      {id}
                    </td>
                    <td className="px-3.5 py-2.5 text-muted">{description}</td>
                    <td className="whitespace-nowrap px-3.5 py-2.5 text-right font-mono font-semibold tabular-nums text-ink">
                      {weight.toFixed(2)} (%{Math.round(weight * 100)})
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* F4: Dürüst ölçüm bölümü */}
      <section className="card p-5 sm:p-6">
        <h2 className="text-ink">{t('about.metrics.title')}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {formatMessage(t('about.metrics.intro'), {
            notTuned: <strong key="nt">{t('about.metrics.notTuned')}</strong>,
          })}
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Ayarlama seti kartı */}
          <div className="rounded-xl border border-line bg-surface p-4">
            <h3 className="text-sm font-semibold text-ink">
              {t('about.metrics.tuning.title')}{' '}
              <span className="font-normal text-muted">{t('about.metrics.tuning.suffix')}</span>
            </h3>
            <p className="mt-1 text-xs text-muted">
              {t('about.metrics.tuning.summary', {
                count: METRICS.tuningSet.caseCount,
                composition: t('about.metrics.tuning.composition'),
              })}
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="py-2 pr-2 font-semibold">{t('about.metrics.tuning.colThreshold')}</th>
                    <th className="py-2 pr-2 font-semibold">{t('about.metrics.tuning.colCorrect')}</th>
                    <th className="py-2 pr-2 font-semibold">{t('about.metrics.tuning.colFalseAlarm')}</th>
                    <th className="py-2 pr-2 font-semibold">{t('about.metrics.tuning.colMiss')}</th>
                    <th className="py-2 font-semibold">{t('about.metrics.tuning.colAccuracy')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {METRICS.tuningSet.thresholds.map((row, idx) => (
                    <tr key={row.label} className="font-mono tabular-nums text-ink">
                      <td className="py-2 pr-2 font-sans text-muted">
                        {idx === 0
                          ? t('about.metrics.tuning.thresholdA')
                          : t('about.metrics.tuning.thresholdB')}
                      </td>
                      <td className="py-2 pr-2">
                        {row.tp + row.tn}
                        <span className="text-muted"> / {row.tp + row.fp + row.tn + row.fn}</span>
                      </td>
                      <td className="py-2 pr-2">{row.fp}</td>
                      <td className="py-2 pr-2">{row.fn}</td>
                      <td className="py-2">{row.accuracy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[11px] leading-snug text-muted">
              {t('about.metrics.tuning.note')}
            </p>
          </div>

          {/* Bağımsız set kartı */}
          <div className="rounded-xl border border-line bg-surface p-4">
            <h3 className="text-sm font-semibold text-ink">
              {t('about.metrics.heldout.title')}{' '}
              <span className="font-normal text-muted">{t('about.metrics.heldout.suffix')}</span>
            </h3>
            <p className="mt-1 text-xs text-muted">
              {t('about.metrics.heldout.summary', { count: METRICS.heldoutSet.caseCount })}
            </p>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted">{t('about.metrics.heldout.phishCaught')}</dt>
                <dd className="font-mono font-semibold tabular-nums text-ink">
                  {METRICS.heldoutSet.phishCaught} ({METRICS.heldoutSet.phishCaughtRate})
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted">{t('about.metrics.heldout.phishHigh')}</dt>
                <dd className="font-mono font-semibold tabular-nums text-ink">
                  {METRICS.heldoutSet.phishHighRate}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted">{t('about.metrics.heldout.benignFalseAlarm')}</dt>
                <dd className="font-mono font-semibold tabular-nums text-ink">
                  {METRICS.heldoutSet.benignFalseAlarm} ({METRICS.heldoutSet.benignFalseAlarmRate})
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted">{t('about.metrics.heldout.grayBenignHigh')}</dt>
                <dd className="font-mono font-semibold tabular-nums text-ink">
                  {METRICS.heldoutSet.grayBenignHigh}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted">{t('about.metrics.heldout.grayRiskyLow')}</dt>
                <dd className="font-mono font-semibold tabular-nums text-ink">
                  {METRICS.heldoutSet.grayRiskyLow}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Bilinen kör noktalar */}
        <h3 className="mt-5 text-sm font-semibold text-ink">{t('about.metrics.missesTitle')}</h3>
        <ul className="mt-2 space-y-2">
          {METRICS.knownMisses.map((miss) => (
            <li
              key={miss.id}
              className="flex items-start gap-2.5 rounded-xl border border-line bg-card p-3 text-sm leading-relaxed text-ink"
            >
              <span
                className={`mt-0.5 shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                  miss.kind === 'yanlış alarm'
                    ? 'border-risk-suspicious/40 bg-risk-suspicious-surface text-risk-suspicious'
                    : 'border-risk-high/40 bg-risk-high-surface text-risk-high'
                }`}
              >
                {miss.kind === 'yanlış alarm'
                  ? t('about.metrics.falseAlarm')
                  : t('about.metrics.miss')}
              </span>
              <span>
                {missDescription(t, lang, miss.id, miss.description)}
                <span className="ml-1 font-mono text-xs text-muted">({miss.id})</span>
              </span>
            </li>
          ))}
        </ul>

        <p className="mt-4 rounded-xl border border-line bg-surface px-4 py-3 text-xs text-muted">
          {formatMessage(t('about.metrics.footer', { measuredAt: METRICS.measuredAt }), {
            command: (
              <code
                key="cmd"
                className="rounded bg-card px-1 py-0.5 font-mono"
              >
                {VITEST_COMMAND}
              </code>
            ),
          })}
        </p>
      </section>

      {/* Gizlilik ve sınırlar */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="card p-5">
          <h2 className="text-base font-semibold text-ink">{t('about.privacy.title')}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {formatMessage(t('about.privacy.body'), {
              localStorage: (
                <code
                  key="ls"
                  className="rounded bg-surface px-1 py-0.5 font-mono text-xs"
                >
                  localStorage
                </code>
              ),
            })}
          </p>
        </div>

        <div className="card p-5">
          <h2 className="text-base font-semibold text-ink">{t('about.limits.title')}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {formatMessage(t('about.limits.body'), {
              eDevlet: (
                <code
                  key="ed"
                  className="rounded bg-surface px-1 py-0.5 font-mono text-xs"
                >
                  turkiye.gov.tr
                </code>
              ),
            })}
          </p>
        </div>
      </section>

      <div className="flex justify-center pt-1">
        <Link href="/" className="btn-primary">
          {t('about.cta')}
        </Link>
      </div>
    </Container>
  );
}
