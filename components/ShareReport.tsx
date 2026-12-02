// components/ShareReport.tsx — F2: 'Ailene gönder' paylaşım düğmeleri.
// Rapor kartının eylem düğmeleri arasına yerleşir. Özet lib/shareReport.ts ile
// kodlanır; /r#<kod> bağlantısı navigator.share, WhatsApp veya panoyla paylaşılır.
'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AnalysisReport, RiskBand } from '@/lib/types';
import {
  buildShareSummary,
  buildShareText,
  buildShareUrl,
} from '@/lib/shareReport';
import { useLang, useT } from '@/lib/i18n';

interface ShareReportProps {
  report: AnalysisReport;
  /** Kullanıcının gördüğü (eşiklere göre ayarlanmış) bant. */
  band: RiskBand;
  /** Kullanıcının gördüğü karar başlığı. */
  verdictTitle: string;
}

type ShareMode = 'loading' | 'native' | 'fallback';

export function ShareReport({ report, band, verdictTitle }: ShareReportProps) {
  const t = useT();
  const { lang } = useLang();
  const [mode, setMode] = useState<ShareMode>('loading');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // navigator.share yalnızca güvenli bağlamda ve kullanıcı etkileşiminde
    // çağrılabilir; varlığı mount sonrası saptanır (hydration uyumu için
    // ilk render her zaman loading sonrası fallback'tir).
    // eslint-disable-next-line react-hooks/set-state-in-effect -- yalnızca tarayıcı API varlığı ile bir kez saptanır
    setMode(
      typeof navigator !== 'undefined' && typeof navigator.share === 'function'
        ? 'native'
        : 'fallback'
    );
  }, []);

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const summary = { ...buildShareSummary(report), band, verdict: verdictTitle };
    return buildShareUrl(summary, window.location.origin);
  }, [report, band, verdictTitle]);

  const shareText = useMemo(() => {
    if (!shareUrl) return '';
    const summary = { ...buildShareSummary(report), band, verdict: verdictTitle };
    // i18n: TR metni lib/shareReport.ts (testlerle sabitlenmiş) üretir; EN için
    // aynı yapı sözlük şablonuyla kurulur.
    if (lang === 'en') {
      const reason = summary.signals[0] ?? 'result summary';
      return t('share.text', {
        band: t(`shared.bands.${summary.band}` as const),
        reason,
        url: shareUrl,
      });
    }
    return buildShareText(summary, shareUrl);
  }, [report, band, verdictTitle, shareUrl, lang, t]);

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: t('share.nativeTitle'),
        text: shareText,
        url: shareUrl,
      });
      setError(null);
    } catch {
      // Kullanıcı paylaşımı iptal edebilir — hata gösterilmez.
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
      setError(null);
    } catch {
      setError(t('share.copyError'));
    }
  };

  const handleWhatsApp = () => {
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener');
  };

  if (mode === 'loading' || !shareUrl || !shareText) {
    return null;
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {mode === 'native' ? (
          <button
            type="button"
            onClick={() => void handleNativeShare()}
            className="btn-primary px-3.5 py-2 text-xs"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <line x1="8.6" y1="10.5" x2="15.4" y2="6.5" strokeLinecap="round" />
              <line x1="8.6" y1="13.5" x2="15.4" y2="17.5" strokeLinecap="round" />
            </svg>
            {t('share.nativeSend')}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="btn-secondary px-3.5 py-2 text-xs"
            >
              {copied ? t('share.linkCopied') : t('share.copyLink')}
            </button>
            <button
              type="button"
              onClick={handleWhatsApp}
              className="btn-primary px-3.5 py-2 text-xs"
            >
              {t('share.whatsapp')}
            </button>
          </>
        )}
      </div>
      <p className="text-right text-[11px] leading-snug text-muted">
        {t('share.note')}
      </p>
      {error && (
        <p role="alert" className="text-right text-[11px] font-medium text-risk-suspicious">
          {error}
        </p>
      )}
    </div>
  );
}
