// components/SettingsDrawer.tsx
'use client';

import React, { useEffect, useRef, useState } from 'react';
import { DEFAULT_THRESHOLDS } from '@/lib/config';
import {
  Settings,
  addHistory,
  clearHistory,
  exportJson,
  importReports,
  isAiFailDemo,
  isAiForcedOff,
  loadHistory,
} from '@/lib/clientConfig';
import { minimizeReport } from '@/lib/privacy/minimize';
import { useT } from '@/lib/i18n';

export interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  onChangeSettings: (next: Settings) => void;
  onHistoryChange?: () => void;
}

type ServerHealth =
  | { status: 'loading' }
  | { status: 'ready'; ok: boolean; aiAvailable: boolean; engineVersion?: string }
  | { status: 'error' };

function SettingsDrawerInner({
  onClose,
  settings,
  onChangeSettings,
  onHistoryChange,
}: Omit<SettingsDrawerProps, 'open'>) {
  const t = useT();
  const [suspiciousDraft, setSuspiciousDraft] = useState(settings.thresholds.suspicious);
  const [highDraft, setHighDraft] = useState(settings.thresholds.high);
  const [thresholdError, setThresholdError] = useState<string | null>(null);
  const [health, setHealth] = useState<ServerHealth>({ status: 'loading' });
  const [historyFeedback, setHistoryFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const aiForcedOff = isAiForcedOff();
  const aiFailDemo = isAiFailDemo();

  useEffect(() => {
    // Kapanınca odağı çekmeceyi açan düğmeye geri ver.
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      // Odak tuzağı: Tab/Shift+Tab çekmece içinde döngüde kalır.
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.getClientRects().length > 0);
        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        const activeInside =
          active instanceof HTMLElement && dialogRef.current.contains(active);

        if (e.shiftKey) {
          if (!activeInside || active === first) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const controller = new AbortController();
    fetch('/api/analyze', { cache: 'no-store', signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error('Sunucu hatası');
        const data = (await res.json()) as {
          ok?: boolean;
          aiAvailable?: boolean;
          engineVersion?: string;
        };
        setHealth({
          status: 'ready',
          ok: Boolean(data.ok),
          aiAvailable: Boolean(data.aiAvailable),
          engineVersion: data.engineVersion,
        });
      })
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') {
          setHealth({ status: 'error' });
        }
      });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      controller.abort();
      previouslyFocused?.focus();
    };
  }, [onClose]);

  const applyThresholds = (nextSuspicious: number, nextHigh: number) => {
    setSuspiciousDraft(nextSuspicious);
    setHighDraft(nextHigh);

    if (nextSuspicious >= nextHigh) {
      setThresholdError(t('settings.thresholds.error'));
      return;
    }

    setThresholdError(null);
    onChangeSettings({
      ...settings,
      thresholds: {
        suspicious: nextSuspicious,
        high: nextHigh,
      },
    });
  };

  const handleExportHistory = () => {
    const items = loadHistory();
    if (items.length === 0) {
      setHistoryFeedback({ type: 'error', text: t('settings.history.feedback.emptyExport') });
      return;
    }
    exportJson(items.map(minimizeReport), 'baitlens-gecmis.json');
    setHistoryFeedback({
      type: 'success',
      text: t('settings.history.feedback.exported', { count: items.length }),
    });
  };

  const handleImportFile = async (file: File) => {
    setHistoryFeedback(null);
    try {
      const imported = await importReports(file);
      for (let i = imported.length - 1; i >= 0; i -= 1) {
        addHistory(imported[i]);
      }
      onHistoryChange?.();
      setHistoryFeedback({
        type: 'success',
        text: t('settings.history.feedback.imported', { count: imported.length }),
      });
    } catch (err) {
      setHistoryFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : t('settings.history.feedback.importFailed'),
      });
    } finally {
      if (importInputRef.current) {
        importInputRef.current.value = '';
      }
    }
  };

  const handleClearHistory = () => {
    clearHistory();
    setConfirmClear(false);
    onHistoryChange?.();
    setHistoryFeedback({ type: 'success', text: t('settings.history.feedback.cleared') });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 backdrop-blur-[1px] sm:items-stretch sm:justify-end"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-drawer-title"
        className="flex max-h-[90vh] w-full flex-col rounded-t-2xl bg-card shadow-xl sm:h-full sm:max-h-none sm:max-w-md sm:rounded-none sm:rounded-l-2xl"
      >
        {/* Başlık */}
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 id="settings-drawer-title" className="text-lg font-semibold text-ink">
            {t('settings.title')}
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={t('settings.close')}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-muted transition hover:bg-surface hover:text-ink"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* İçerik */}
        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {/* Sunucu durumu */}
          <div className="rounded-xl border border-line bg-surface p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">
                {t('settings.server.title')}
              </span>
              {health.status === 'ready' && health.engineVersion && (
                <span className="font-mono text-xs text-muted">
                  v{health.engineVersion}
                </span>
              )}
            </div>
            <div className="mt-2 flex items-center gap-2 text-sm font-semibold">
              {health.status === 'loading' && (
                <span className="text-muted">{t('settings.server.checking')}</span>
              )}
              {health.status === 'error' && (
                <span className="text-risk-high">{t('settings.server.error')}</span>
              )}
              {health.status === 'ready' && health.aiAvailable && (
                <>
                  <span className="h-2.5 w-2.5 rounded-full bg-risk-low" aria-hidden="true" />
                  <span className="text-risk-low">{t('settings.server.geminiOk')}</span>
                </>
              )}
              {health.status === 'ready' && !health.aiAvailable && (
                <>
                  <span className="h-2.5 w-2.5 rounded-full bg-risk-suspicious" aria-hidden="true" />
                  <span className="text-risk-suspicious">{t('settings.server.geminiMissing')}</span>
                </>
              )}
            </div>
          </div>

          {/* Anahtarlar */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p id="label-ai-enabled" className="text-sm font-semibold text-ink">
                  {t('settings.ai.title')}
                </p>
                <p className="text-xs text-muted">
                  {t('settings.ai.description')}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.aiEnabled}
                aria-labelledby="label-ai-enabled"
                // Sunucuda kurulu değilse açılamaz; durum yukarıdaki kutuda yazar.
                disabled={aiForcedOff || (health.status === 'ready' && !health.aiAvailable && !settings.aiEnabled)}
                onClick={() =>
                  onChangeSettings({ ...settings, aiEnabled: !settings.aiEnabled })
                }
                className={`relative inline-flex h-11 w-16 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                  settings.aiEnabled ? 'bg-accent' : 'bg-surface border border-line'
                }`}
              >
                <span
                  className={`h-8 w-8 rounded-full bg-card shadow-xs transition-transform ${
                    settings.aiEnabled ? 'translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {aiForcedOff && (
              <p className="rounded-lg border border-risk-suspicious/40 bg-risk-suspicious-surface px-3 py-2 text-xs text-risk-suspicious">
                {t('settings.aiForcedOff.before')}
                <code className="font-mono">?ai=off</code>
                {t('settings.aiForcedOff.after')}
              </p>
            )}

            {/* Kriz 3 demo (?ai=fail): tüm analizler çökme taklidiyle gönderilir. */}
            {aiFailDemo && (
              <p className="rounded-lg border border-risk-suspicious/40 bg-risk-suspicious-surface px-3 py-2 text-xs text-risk-suspicious">
                {t('settings.aiFailDemo.before')}
                <code className="font-mono">?ai=fail</code>
                {t('settings.aiFailDemo.middle')}
                {t('settings.aiFailDemo.after')}
              </p>
            )}

            <div className="flex items-center justify-between gap-4">
              <div>
                <p id="label-follow-redirects" className="text-sm font-semibold text-ink">
                  {t('settings.redirects.title')}
                </p>
                <p className="text-xs text-muted">
                  {t('settings.redirects.description')}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.followRedirects}
                aria-labelledby="label-follow-redirects"
                onClick={() =>
                  onChangeSettings({
                    ...settings,
                    followRedirects: !settings.followRedirects,
                  })
                }
                className={`relative inline-flex h-11 w-16 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors ${
                  settings.followRedirects ? 'bg-accent' : 'bg-surface border border-line'
                }`}
              >
                <span
                  className={`h-8 w-8 rounded-full bg-card shadow-xs transition-transform ${
                    settings.followRedirects ? 'translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Kriz 2: alan adı güveni / içerik riski ayrımı görünümü */}
            <div className="flex items-center justify-between gap-4">
              <div>
                <p id="label-trust-split" className="text-sm font-semibold text-ink">
                  {t('settings.trustSplit.title')}
                </p>
                <p className="text-xs text-muted">
                  {t('settings.trustSplit.description')}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.trustSplit}
                aria-labelledby="label-trust-split"
                onClick={() =>
                  onChangeSettings({
                    ...settings,
                    trustSplit: !settings.trustSplit,
                  })
                }
                className={`relative inline-flex h-11 w-16 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors ${
                  settings.trustSplit ? 'bg-accent' : 'bg-surface border border-line'
                }`}
              >
                <span
                  className={`h-8 w-8 rounded-full bg-card shadow-xs transition-transform ${
                    settings.trustSplit ? 'translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Risk eşikleri */}
          <div className="space-y-4 border-t border-line pt-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">{t('settings.thresholds.title')}</h3>
              <button
                type="button"
                onClick={() =>
                  applyThresholds(DEFAULT_THRESHOLDS.suspicious, DEFAULT_THRESHOLDS.high)
                }
                className="min-h-[44px] rounded-lg px-2.5 text-xs font-semibold text-accent hover:bg-accent/10"
              >
                {t('settings.thresholds.reset')}
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-ink">
                <label htmlFor="threshold-suspicious">{t('settings.thresholds.suspicious')}</label>
                <span className="rounded bg-risk-suspicious-surface px-2 py-0.5 font-mono tabular-nums text-risk-suspicious">
                  %{suspiciousDraft}
                </span>
              </div>
              <input
                id="threshold-suspicious"
                type="range"
                min={5}
                max={95}
                step={1}
                value={suspiciousDraft}
                onChange={(e) => applyThresholds(Number(e.target.value), highDraft)}
                className="mt-2 h-8 w-full cursor-pointer accent-risk-suspicious"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-ink">
                <label htmlFor="threshold-high">{t('settings.thresholds.high')}</label>
                <span className="rounded bg-risk-high-surface px-2 py-0.5 font-mono tabular-nums text-risk-high">
                  %{highDraft}
                </span>
              </div>
              <input
                id="threshold-high"
                type="range"
                min={10}
                max={99}
                step={1}
                value={highDraft}
                onChange={(e) => applyThresholds(suspiciousDraft, Number(e.target.value))}
                className="mt-2 h-8 w-full cursor-pointer accent-risk-high"
              />
            </div>

            {thresholdError && (
              <p role="alert" className="rounded-lg border border-risk-high/40 bg-risk-high-surface px-3 py-2 text-xs font-medium text-risk-high">
                {thresholdError}
              </p>
            )}
          </div>

          {/* Geçmiş yönetimi */}
          <div className="space-y-3 border-t border-line pt-5">
            <h3 className="text-sm font-semibold text-ink">{t('settings.history.title')}</h3>

            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleImportFile(file);
                }
              }}
              className="sr-only"
            />

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={handleExportHistory}
                className="btn-secondary w-full text-xs"
              >
                {t('settings.history.export')}
              </button>

              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="btn-secondary w-full text-xs"
              >
                {t('settings.history.import')}
              </button>

              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-[10px] border border-risk-high/40 bg-risk-high-surface px-4 text-xs font-semibold text-risk-high transition hover:bg-risk-high-surface/70"
                >
                  {t('settings.history.clear')}
                </button>
              ) : (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleClearHistory}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[10px] bg-danger-bg px-3 text-xs font-semibold text-danger-ink transition hover:brightness-110"
                  >
                    {t('settings.history.confirmClear')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="btn-secondary flex-1 text-xs"
                  >
                    {t('settings.history.cancel')}
                  </button>
                </div>
              )}
            </div>

            {historyFeedback && (
              <p
                role="status"
                className={`rounded-lg px-3 py-2 text-xs font-medium ${
                  historyFeedback.type === 'success'
                    ? 'border border-risk-low/40 bg-risk-low-surface text-risk-low'
                    : 'border border-risk-high/40 bg-risk-high-surface text-risk-high'
                }`}
              >
                {historyFeedback.text}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SettingsDrawer({
  open,
  onClose,
  settings,
  onChangeSettings,
  onHistoryChange,
}: SettingsDrawerProps) {
  if (!open) {
    return null;
  }

  return (
    <SettingsDrawerInner
      onClose={onClose}
      settings={settings}
      onChangeSettings={onChangeSettings}
      onHistoryChange={onHistoryChange}
    />
  );
}
