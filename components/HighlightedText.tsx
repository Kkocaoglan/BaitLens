// components/HighlightedText.tsx
'use client';

import React, { useMemo } from 'react';
import { Signal, SignalCategory } from '@/lib/types';
import { useT } from '@/lib/i18n';

export interface HighlightedTextProps {
  analyzedText: string;
  signals: Signal[];
  onSelectSignal?: (signal: Signal) => void;
}

interface RawSpan {
  start: number;
  end: number;
  signal: Signal;
}

interface MergedSpan {
  start: number;
  end: number;
  signals: Signal[];
}

const SEVERITY_RANK: Record<Signal['severity'], number> = {
  critical: 5,
  high: 4,
  medium: 3,
  low: 2,
  info: 1,
};

// i18n: kategori etiketleri sözlükten gelir.
const CATEGORY_KEYS: Record<SignalCategory, 'domain' | 'redirect' | 'language' | 'sensitive_data' | 'visual' | 'metadata' | 'official_source'> = {
  domain: 'domain',
  redirect: 'redirect',
  language: 'language',
  sensitive_data: 'sensitive_data',
  visual: 'visual',
  metadata: 'metadata',
  official_source: 'official_source',
};

const CATEGORY_MARK_CLASS: Record<SignalCategory, string> = {
  domain: 'mark-domain',
  redirect: 'mark-redirect',
  language: 'mark-language',
  sensitive_data: 'mark-sensitive_data',
  visual: 'mark-visual',
  metadata: 'mark-metadata',
  official_source: 'mark-official_source',
};

function pickPrimarySignal(signals: Signal[]): Signal {
  const sorted = [...signals].sort((a, b) => {
    if (b.weight !== a.weight) {
      return b.weight - a.weight;
    }
    return SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
  });
  return sorted[0];
}

export function HighlightedText({
  analyzedText,
  signals,
  onSelectSignal,
}: HighlightedTextProps) {
  const t = useT();
  const { segments, usedCategories } = useMemo(() => {
    const length = analyzedText.length;
    if (length === 0) {
      return { segments: [], usedCategories: [] as SignalCategory[] };
    }

    const rawSpans: RawSpan[] = [];
    for (const signal of signals) {
      if (!signal.spans || signal.spans.length === 0) continue;
      for (const span of signal.spans) {
        const start = Math.max(0, Math.min(length, span.start));
        const end = Math.max(0, Math.min(length, span.end));
        if (start < end) {
          rawSpans.push({ start, end, signal });
        }
      }
    }

    rawSpans.sort((a, b) => {
      if (a.start !== b.start) return a.start - b.start;
      return b.end - b.start - (a.end - a.start);
    });

    const merged: MergedSpan[] = [];
    for (const item of rawSpans) {
      const prev = merged[merged.length - 1];
      if (prev && item.start < prev.end) {
        prev.end = Math.max(prev.end, item.end);
        if (!prev.signals.some((s) => s.id === item.signal.id)) {
          prev.signals.push(item.signal);
        }
      } else {
        merged.push({
          start: item.start,
          end: item.end,
          signals: [item.signal],
        });
      }
    }

    type TextPiece =
      | { kind: 'plain'; text: string; key: string }
      | { kind: 'mark'; text: string; key: string; primary: Signal; tooltip: string };

    const builtSegments: TextPiece[] = [];
    const categorySet = new Set<SignalCategory>();
    let cursor = 0;

    for (const span of merged) {
      if (span.start > cursor) {
        builtSegments.push({
          kind: 'plain',
          text: analyzedText.slice(cursor, span.start),
          key: `plain-${cursor}`,
        });
      }
      const primary = pickPrimarySignal(span.signals);
      categorySet.add(primary.category);
      const tooltip = span.signals.map((s) => s.title).join(' • ');
      builtSegments.push({
        kind: 'mark',
        text: analyzedText.slice(span.start, span.end),
        key: `mark-${span.start}-${span.end}`,
        primary,
        tooltip,
      });
      cursor = span.end;
    }

    if (cursor < length) {
      builtSegments.push({
        kind: 'plain',
        text: analyzedText.slice(cursor),
        key: `plain-${cursor}`,
      });
    }

    return {
      segments: builtSegments,
      usedCategories: Array.from(categorySet),
    };
  }, [analyzedText, signals]);

  const handleMarkActivate = (signal: Signal) => {
    if (onSelectSignal) {
      onSelectSignal(signal);
      return;
    }
    const target = document.getElementById(`sig-${signal.id}`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  if (!analyzedText.trim()) {
    return null;
  }

  return (
    <section aria-labelledby="highlighted-text-heading" className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="highlighted-text-heading" className="text-sm font-semibold text-ink">
          {t('highlighted.title')}
        </h3>
        {usedCategories.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {usedCategories.map((cat) => (
              <span
                key={cat}
                className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium ${CATEGORY_MARK_CLASS[cat]}`}
              >
                {t(`categories.${CATEGORY_KEYS[cat]}` as const)}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-line bg-surface p-4 text-sm leading-7 text-ink whitespace-pre-wrap break-words">
        {segments.map((piece) =>
          piece.kind === 'plain' ? (
            <React.Fragment key={piece.key}>{piece.text}</React.Fragment>
          ) : (
            <mark
              key={piece.key}
              role="button"
              tabIndex={0}
              title={piece.tooltip}
              aria-label={t('highlighted.markAria', { tooltip: piece.tooltip })}
              onClick={() => handleMarkActivate(piece.primary)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleMarkActivate(piece.primary);
                }
              }}
              className={`cursor-pointer rounded px-1 py-0.5 font-medium transition hover:brightness-95 ${
                CATEGORY_MARK_CLASS[piece.primary.category]
              }`}
            >
              {piece.text}
            </mark>
          )
        )}
      </div>

      {usedCategories.length > 0 && (
        <p className="text-xs text-muted">
          {t('highlighted.hint')}
        </p>
      )}
    </section>
  );
}
