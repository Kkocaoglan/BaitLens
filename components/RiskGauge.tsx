// components/RiskGauge.tsx
'use client';

import React, { useEffect, useState } from 'react';
import { RiskBand } from '@/lib/types';
import { useT } from '@/lib/i18n';

export interface RiskGaugeProps {
  score: number;
  band: RiskBand;
}

// i18n: bant etiketleri sözlükten gelir (report.bands).
const BAND_META: Record<
  RiskBand,
  {
    key: 'low' | 'suspicious' | 'high';
    stroke: string;
    badgeClass: string;
    numberClass: string;
  }
> = {
  low: {
    key: 'low',
    stroke: 'var(--color-risk-low)',
    badgeClass: 'border-risk-low/40 bg-risk-low-surface text-risk-low',
    numberClass: 'text-risk-low',
  },
  suspicious: {
    key: 'suspicious',
    stroke: 'var(--color-risk-suspicious)',
    badgeClass: 'border-risk-suspicious/40 bg-risk-suspicious-surface text-risk-suspicious',
    numberClass: 'text-risk-suspicious',
  },
  high: {
    key: 'high',
    stroke: 'var(--color-risk-high)',
    badgeClass: 'border-risk-high/40 bg-risk-high-surface text-risk-high',
    numberClass: 'text-risk-high',
  },
};

function BandIcon({ band }: { band: RiskBand }) {
  if (band === 'low') {
    return (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" strokeLinecap="round" strokeLinejoin="round" />
        <path d="m9 12 2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (band === 'suspicious') {
    return (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" strokeLinecap="round" strokeLinejoin="round" />
        <line x1="12" y1="9" x2="12" y2="13" strokeLinecap="round" />
        <line x1="12" y1="17" x2="12.01" y2="17" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="12" y1="8" x2="12" y2="12" strokeLinecap="round" />
      <line x1="12" y1="16" x2="12.01" y2="16" strokeLinecap="round" />
    </svg>
  );
}

export function RiskGauge({ score, band }: RiskGaugeProps) {
  const t = useT();
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const [animatedScore, setAnimatedScore] = useState(0);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setAnimatedScore(clamped);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [clamped]);

  const meta = BAND_META[band];
  const bandLabel = t(`bands.${meta.key}` as const);
  const radius = 84;
  const arcLength = Math.PI * radius;
  const dashOffset = arcLength * (1 - animatedScore / 100);
  const needleAngleDeg = (animatedScore / 100) * 180 - 90;

  return (
    <div
      className="flex flex-col items-center justify-center"
      aria-label={t('gauge.aria', { score: clamped, band: bandLabel })}
    >
      <svg
        viewBox="0 0 220 128"
        className="w-52 max-w-full overflow-visible"
        role="img"
        aria-label={t('gauge.svgAria', { score: clamped, band: bandLabel })}
      >
        {/* Arka plan yayı */}
        <path
          d="M 26 110 A 84 84 0 0 1 194 110"
          fill="none"
          style={{ stroke: 'var(--color-line)' }}
          strokeWidth="15"
          strokeLinecap="round"
        />

        {/* Değer yayı */}
        <path
          d="M 26 110 A 84 84 0 0 1 194 110"
          fill="none"
          style={{ stroke: meta.stroke }}
          strokeWidth="15"
          strokeLinecap="round"
          strokeDasharray={arcLength}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset,stroke] duration-700 ease-out motion-reduce:transition-none"
        />

        {/* İbre */}
        <g transform="translate(110, 110)">
          <g
            style={{ transform: `rotate(${needleAngleDeg}deg)` }}
            className="transition-transform duration-700 ease-out motion-reduce:transition-none"
          >
            <polygon points="-3.5,0 0,-64 3.5,0" style={{ fill: 'var(--color-ink)' }} />
          </g>
          <circle cx="0" cy="0" r="6.5" style={{ fill: 'var(--color-ink)' }} />
          <circle cx="0" cy="0" r="2.5" style={{ fill: 'var(--color-card)' }} />
        </g>

        <text x="16" y="126" textAnchor="middle" className="fill-muted text-[10px] font-medium">
          0
        </text>
        <text x="110" y="14" textAnchor="middle" className="fill-muted text-[10px] font-medium">
          50
        </text>
        <text x="204" y="126" textAnchor="middle" className="fill-muted text-[10px] font-medium">
          100
        </text>
      </svg>

      <div className="-mt-1 flex flex-col items-center gap-2">
        <span className={`font-mono text-4xl font-medium tracking-tight tabular-nums ${meta.numberClass}`}>
          {clamped} / 100
        </span>
        <span className="text-[11px] font-medium text-muted">{t('gauge.scoreLabel')}</span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${meta.badgeClass}`}
        >
          <BandIcon band={band} />
          <span>{bandLabel}</span>
        </span>
      </div>
    </div>
  );
}
