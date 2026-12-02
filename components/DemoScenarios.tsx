// components/DemoScenarios.tsx
// Tek "Demo senaryoları" paneli: Kriz 1/2/3 demoları tek kartta satırlar halinde.
// İşleyiciler sayfadan (app/page.tsx) prop olarak gelir; burada yalnız yerleşim ve metin vardır.
'use client';

import React from 'react';
import { useT } from '@/lib/i18n';

export interface DemoScenariosProps {
  /** Kriz 1: sahte sayfanın değişim süresi (sn) */
  demoSure: number;
  onDemoSureChange: (sure: number) => void;
  onBuildDemoLink: () => void;
  onAnalyzeTrustDemoPage: () => void;
  onFillTrustDemoMessage: () => void;
  onRunCrisis3Demo: (mode: 'outage' | 'quota') => void;
}

const DEMO_SURE_OPTIONS = [10, 20, 60];

export function DemoScenarios({
  demoSure,
  onDemoSureChange,
  onBuildDemoLink,
  onAnalyzeTrustDemoPage,
  onFillTrustDemoMessage,
  onRunCrisis3Demo,
}: DemoScenariosProps) {
  const t = useT();
  return (
    <section
      aria-labelledby="demo-scenarios-title"
      className="rounded-2xl border border-line bg-card"
    >
      <div className="p-4 sm:p-5">
        <h2 id="demo-scenarios-title" className="text-base font-medium tracking-tight text-ink">
          {t('demo.title')}
        </h2>
        <p className="mt-0.5 text-xs text-muted">{t('demo.subtitle')}</p>
      </div>

      {/* Kriz 1: zamanla değişen site */}
      <div className="flex flex-col gap-3 border-t border-line p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:p-5">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-ink">{t('demo.crisis1.title')}</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            {t('demo.crisis1.description')}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label htmlFor="demo-sure-select" className="text-xs font-medium text-ink">
              {t('demo.crisis1.durationLabel')}
            </label>
            <select
              id="demo-sure-select"
              value={demoSure}
              onChange={(e) => onDemoSureChange(Number(e.target.value))}
              className="min-h-[44px] rounded-lg border border-line bg-card px-2 py-1.5 text-xs font-semibold text-ink focus:border-accent focus:ring-2 focus:ring-accent/20"
            >
              {DEMO_SURE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {t('demo.crisis1.seconds', { count: option })}
                </option>
              ))}
            </select>
          </div>
          <p className="mt-2 text-xs text-muted">{t('demo.crisis1.flow')}</p>
        </div>
        <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
          <span className="text-[11px] text-muted sm:text-right">{t('demo.crisis1.badge')}</span>
          <button
            type="button"
            onClick={onBuildDemoLink}
            className="btn-secondary w-full px-3 text-xs sm:w-auto"
          >
            {t('demo.crisis1.buildLink')}
          </button>
        </div>
      </div>

      {/* Kriz 2: güvenilir platformda sahte kampanya */}
      <div className="flex flex-col gap-3 border-t border-line p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:p-5">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-ink">{t('demo.crisis2.title')}</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            {t('demo.crisis2.description')}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
          <span className="text-[11px] text-muted sm:text-right">{t('demo.crisis2.badge')}</span>
          <button
            type="button"
            onClick={onAnalyzeTrustDemoPage}
            className="btn-secondary w-full px-3 text-xs sm:w-auto"
          >
            {t('demo.crisis2.analyzePage')}
          </button>
          <button
            type="button"
            onClick={onFillTrustDemoMessage}
            className="btn-secondary w-full px-3 text-xs sm:w-auto"
          >
            {t('demo.crisis2.driveMessage')}
          </button>
        </div>
      </div>

      {/* Kriz 3: yapay zekâ servisi çöktüğünde */}
      <div className="flex flex-col gap-3 border-t border-line p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:p-5">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-ink">{t('demo.crisis3.title')}</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            {t('demo.crisis3.description')}
          </p>
          <p className="mt-2 text-xs text-muted">
            {t('demo.crisis3.hint')}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
          <span className="text-[11px] text-muted sm:text-right">{t('demo.crisis3.badge')}</span>
          <button
            type="button"
            onClick={() => onRunCrisis3Demo('outage')}
            className="btn-secondary w-full px-3 text-xs sm:w-auto"
          >
            {t('demo.crisis3.simulateOutage')}
          </button>
          <button
            type="button"
            onClick={() => onRunCrisis3Demo('quota')}
            className="btn-secondary w-full px-3 text-xs sm:w-auto"
          >
            {t('demo.crisis3.simulateQuota')}
          </button>
        </div>
      </div>
    </section>
  );
}
