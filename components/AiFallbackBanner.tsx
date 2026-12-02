// components/AiFallbackBanner.tsx
// Kriz 3 — yedek analiz bandı: AI istendi ama yapılamadıysa raporun en
// üstünde gösterilen dürüst uyarı. Görünüm modeli lib/aiFailure.ts içindeki
// saf aiFallbackView() fonksiyonundan türetilir (node test ortamında test
// edilebilir); bkz. docs/HACKATHON.md.
'use client';

import React from 'react';
import { aiFallbackView } from '@/lib/aiFailure';
import type { AnalysisReport } from '@/lib/types';
import { useLang, useT } from '@/lib/i18n';

export interface AiFallbackBannerProps {
  report: Pick<AnalysisReport, 'ai'>;
  // Verilirse ('Yapay zekâ ile tekrar dene') düğmesi gösterilir: son isteği
  // AI açık ve simülasyonsuz tekrar gönderir.
  onRetry?: () => void;
  retrying?: boolean;
}

export function AiFallbackBanner({ report, onRetry, retrying }: AiFallbackBannerProps) {
  const { lang } = useLang();
  const t = useT();
  // Çerçeve metinleri dile göre; failureMessage (motor üretimi) aynen kalır.
  const view = aiFallbackView(report, lang);

  if (view.kind === 'none') {
    return null;
  }

  if (view.kind === 'ai-off') {
    // Kullanıcı seçimi: bant değil, nötr bilgi satırı.
    return (
      <p
        role="status"
        className="rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs font-medium text-muted"
      >
        {view.note}
      </p>
    );
  }

  return (
    <div
      role="status"
      aria-label={view.title}
      className="rounded-2xl border border-risk-suspicious/40 bg-risk-suspicious-surface p-4 text-sm sm:p-5"
    >
      <div className="flex items-start gap-2.5">
        <svg
          className="mt-0.5 h-5 w-5 shrink-0 text-risk-suspicious"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path
            d="M12 9v4M12 17h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="font-bold text-ink">{view.title}</p>
          <p className="text-xs font-semibold text-risk-suspicious sm:text-sm">{view.reason}</p>
          <p className="text-xs leading-relaxed text-muted">{view.info}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={retrying}
              className="btn-secondary mt-1 px-3.5 py-2 text-xs disabled:opacity-50"
            >
              {retrying ? t('input.aiRetrying') : view.retryLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
