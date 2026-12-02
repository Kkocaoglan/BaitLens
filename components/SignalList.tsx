// components/SignalList.tsx
'use client';

import React, { useMemo, useState } from 'react';
import { Severity, Signal, SignalCategory } from '@/lib/types';
import { useT } from '@/lib/i18n';

export interface SignalListProps {
  signals: Signal[];
  focusedSignalId?: string | null;
  focusedCategoryKey?: string | null;
  onClearFocus?: () => void;
  // F21 (QA): kategori bazında 'grup çıkarılınca skor farkı' (0-100 tamsayı).
  // ReportCard, rapor sinyallerinden scoreSignals'ı yeniden çağırarak hesaplar.
  groupContributions?: Partial<Record<SignalCategory, number>>;
}

// i18n: kategori/severity etiketleri sözlükten (sinyal başlık/ayrıntısı hariç).
const CATEGORY_KEYS: Record<SignalCategory, 'domain' | 'redirect' | 'language' | 'sensitive_data' | 'visual' | 'metadata' | 'official_source'> = {
  domain: 'domain',
  redirect: 'redirect',
  language: 'language',
  sensitive_data: 'sensitive_data',
  visual: 'visual',
  metadata: 'metadata',
  official_source: 'official_source',
};

const CATEGORY_ORDER: SignalCategory[] = [
  'official_source',
  'domain',
  'redirect',
  'sensitive_data',
  'language',
  'visual',
  'metadata',
];

const SEVERITY_META: Record<Severity, { key: 'critical' | 'high' | 'medium' | 'low' | 'info'; className: string }> = {
  critical: {
    key: 'critical',
    className: 'border-danger-bg bg-danger-bg text-danger-ink',
  },
  high: {
    key: 'high',
    className: 'border-risk-high/40 bg-risk-high-surface text-risk-high',
  },
  medium: {
    key: 'medium',
    className: 'border-risk-suspicious/40 bg-risk-suspicious-surface text-risk-suspicious',
  },
  low: {
    key: 'low',
    className: 'border-line bg-surface text-muted',
  },
  info: {
    key: 'info',
    className: 'border-accent/30 bg-accent/10 text-accent',
  },
};

function SignalItemCard({
  signal,
  isFocused,
}: {
  signal: Signal;
  isFocused: boolean;
}) {
  const t = useT();
  const sev = SEVERITY_META[signal.severity];
  const contribution = signal.contribution ?? 0;

  return (
    <article
      id={`sig-${signal.id}`}
      className={`rounded-xl border p-3.5 transition-colors ${
        isFocused
          ? 'border-accent bg-accent/5 ring-2 ring-accent/30'
          : 'border-line bg-card'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${sev.className}`}
          >
            {t(`severity.${sev.key}` as const)}
          </span>
          <h4 className="text-sm font-semibold text-ink">{signal.title}</h4>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
              signal.source === 'ai'
                ? 'border-accent/30 bg-accent/10 text-accent'
                : 'border-line bg-surface text-muted'
            }`}
          >
            {signal.source === 'ai' ? t('signals.sourceAi') : t('signals.sourceRule')}
          </span>

          {signal.weight > 0 && contribution > 0 ? (
            <span className="inline-flex items-center rounded-md border border-risk-high/40 bg-risk-high-surface px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-risk-high">
              {t('signals.contribution', { count: contribution })}
            </span>
          ) : signal.weight < 0 ? (
            <span className="inline-flex items-center rounded-md border border-risk-low/40 bg-risk-low-surface px-2 py-0.5 text-[11px] font-semibold text-risk-low">
              {t('signals.officialFinding')}
            </span>
          ) : (
            <span className="inline-flex items-center rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-muted">
              {t('signals.info')}
            </span>
          )}
        </div>
      </div>

      <p className="mt-2 text-sm leading-relaxed text-muted">{signal.detail}</p>

      {signal.evidence && (
        <div className="mt-2.5 rounded-lg border border-line bg-surface px-3 py-2 font-mono text-xs text-ink break-all">
          {signal.evidence}
        </div>
      )}
    </article>
  );
}

export function SignalList({
  signals,
  focusedSignalId,
  focusedCategoryKey,
  onClearFocus,
  groupContributions,
}: SignalListProps) {
  const t = useT();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const { groupedRiskSignals, infoSignals } = useMemo(() => {
    const groups = new Map<SignalCategory, Signal[]>();
    const info: Signal[] = [];

    for (const signal of signals) {
      if (signal.weight <= 0) {
        info.push(signal);
        continue;
      }
      const list = groups.get(signal.category) ?? [];
      list.push(signal);
      groups.set(signal.category, list);
    }

    const orderedGroups = CATEGORY_ORDER.filter((cat) => (groups.get(cat)?.length ?? 0) > 0).map(
      (cat) => ({
        category: cat,
        key: CATEGORY_KEYS[cat],
        items: [...(groups.get(cat) ?? [])].sort((a, b) => b.weight - a.weight),
      })
    );

    return {
      groupedRiskSignals: orderedGroups,
      infoSignals: info,
    };
  }, [signals]);

  const toggleGroup = (key: string) => {
    if (focusedCategoryKey === key) {
      onClearFocus?.();
    }
    setCollapsed((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  return (
    <section aria-labelledby="signals-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 id="signals-heading" className="text-base font-semibold text-ink">
          {t('signals.title')}
        </h3>
        <span className="font-mono text-xs font-medium text-muted">
          {t('signals.riskCount', { count: signals.filter((s) => s.weight > 0).length })}
        </span>
      </div>

      {groupedRiskSignals.length === 0 ? (
        <div className="flex items-center gap-2.5 rounded-xl border border-risk-low/40 bg-risk-low-surface px-4 py-3 text-sm font-medium text-risk-low">
          <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" strokeLinecap="round" strokeLinejoin="round" />
            <polyline points="22 4 12 14.01 9 11.01" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{t('signals.empty')}</span>
        </div>
      ) : (
        <div className="space-y-3">
          {/* F21: 'Skora katkı' değerlerinin toplamı skoru açıklamaz — kısa açıklama */}
          <p className="text-xs leading-relaxed text-muted">
            {t('signals.contributionsNote')}
          </p>
          {groupedRiskSignals.map((group) => {
            const isExpanded =
              focusedCategoryKey === group.category || !collapsed[group.category];
            const groupContribution = groupContributions?.[group.category] ?? 0;

            return (
              <div
                key={group.category}
                className="overflow-hidden rounded-xl border border-line bg-surface"
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => toggleGroup(group.category)}
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition hover:bg-card"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-ink">
                      {t(`categories.${group.key}` as const)}
                    </span>
                    <span className="rounded-full border border-line bg-card px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-muted">
                      {group.items.length}
                    </span>
                    {groupContribution > 0 && (
                      <span
                        className="rounded-full border border-risk-high/40 bg-risk-high-surface px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-risk-high"
                        title={t('signals.groupContributionTitle')}
                      >
                        {t('signals.groupContribution', { count: groupContribution })}
                      </span>
                    )}
                  </div>
                  <svg
                    className={`h-4 w-4 text-muted transition-transform ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <polyline points="6 9 12 15 18 9" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>

                {isExpanded && (
                  <div className="space-y-2.5 border-t border-line p-3">
                    {group.items.map((signal) => (
                      <SignalItemCard
                        key={signal.id}
                        signal={signal}
                        isFocused={focusedSignalId === signal.id}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {infoSignals.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-line bg-surface">
          <button
            type="button"
            aria-expanded={focusedCategoryKey === '__info__' || !collapsed.__info__}
            onClick={() => toggleGroup('__info__')}
            className="flex min-h-[44px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition hover:bg-card"
          >
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-ink">{t('signals.info')}</span>
              <span className="rounded-full border border-line bg-card px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-muted">
                {infoSignals.length}
              </span>
            </div>
            <svg
              className={`h-4 w-4 text-muted transition-transform ${
                focusedCategoryKey === '__info__' || !collapsed.__info__ ? 'rotate-180' : ''
              }`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          {(focusedCategoryKey === '__info__' || !collapsed.__info__) && (
            <div className="space-y-2.5 border-t border-line p-3">
              {infoSignals.map((signal) => (
                <SignalItemCard
                  key={signal.id}
                  signal={signal}
                  isFocused={focusedSignalId === signal.id}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
