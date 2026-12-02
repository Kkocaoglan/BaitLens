// lib/localizeReport.ts
// i18n — report (engine output) localization. The rule engine's DETECTION
// behavior, signal ids and scores do NOT change; only presentation strings
// (title/detail/verdict/summary-support/trust labels/AI failure message) are
// translated. analyzedText, evidence and span fields stay untouched.
import {
  failureMessageEnFor,
} from '@/lib/aiFailure';
import {
  AI_TACTIC_TITLES_EN,
  AI_VISUAL_TITLE_EN,
  LANDING_PAGE_DETAIL_SUFFIX_EN,
  LANDING_PAGE_DETAIL_SUFFIX_TR,
  SIGNALS_EN,
  SOFTENED_OFFICIAL_REDIRECT_TITLE_EN,
  SOFTENED_OFFICIAL_REDIRECT_TITLE_TR,
  VERDICT_TITLES_EN,
  trustFactorLabelEn,
  trustHeadlineEn,
  type SignalEnContext,
  type SignalEnText,
} from '@/lib/i18n/report-en';
import type { AnalysisReport, Signal, TrustBreakdown } from '@/lib/types';

export type ReportLang = 'tr' | 'en';

function entriesFor(id: string): SignalEnText[] {
  const entry = SIGNALS_EN[id];
  if (entry === undefined) return [];
  return Array.isArray(entry) ? entry : [entry];
}

function pickEntry(id: string, trTitle: string): SignalEnText | undefined {
  const list = entriesFor(id);
  return list.find((entry) => entry.titleMatch === trTitle) ?? list[0];
}

function applySignalText(signal: Signal): void {
  // Pipeline'ın resmi hedef yumuşatması: başlığın kendisi değişir (id korunur).
  const softened =
    signal.title === SOFTENED_OFFICIAL_REDIRECT_TITLE_TR
      ? SOFTENED_OFFICIAL_REDIRECT_TITLE_EN
      : undefined;

  // AI sinyalleri: id kalıbı ai.<tactic> / ai.visual.<n>; ayrıntı metni AI
  // çıktısıdır (EN istendiğinde İngilizce gelir), yalnız başlık sözlükten gelir.
  if (softened === undefined && signal.id.startsWith('ai.')) {
    if (signal.id.startsWith('ai.visual.')) {
      signal.title = AI_VISUAL_TITLE_EN;
    } else {
      const tacticTitle = AI_TACTIC_TITLES_EN[signal.id.slice('ai.'.length)];
      if (tacticTitle !== undefined) {
        signal.title = tacticTitle;
      }
    }
    return;
  }

  const entry = pickEntry(signal.id, signal.title);
  if (!entry) return; // çeviri yok → Türkçe metin kalır (test kapsar)

  const hadLandingSuffix = signal.detail.endsWith(LANDING_PAGE_DETAIL_SUFFIX_TR);
  const baseDetail = hadLandingSuffix
    ? signal.detail.slice(0, signal.detail.length - LANDING_PAGE_DETAIL_SUFFIX_TR.length)
    : signal.detail;

  const ctx: SignalEnContext = {
    title: signal.title,
    detail: baseDetail,
    evidence: signal.evidence,
  };

  if (softened !== undefined) {
    signal.title = softened;
  } else {
    signal.title =
      typeof entry.title === 'function' ? entry.title(ctx) : entry.title;
  }

  const detail = typeof entry.detail === 'function' ? entry.detail(ctx) : entry.detail;
  signal.detail = hadLandingSuffix ? detail + LANDING_PAGE_DETAIL_SUFFIX_EN : detail;
}

// Sinyalleri yerinde İngilizceleştir (özet, önerilerden ÖNCE çağrılır; özet
// sinyal başlıklarını alıntılar). Skorlama öncesi çağrılmamalıdır: title/detail
// kozmetiktir ama yine de sıralama/puanlamadan sonra çağrılmalıdır.
export function localizeSignals(signals: Signal[]): void {
  for (const signal of signals) {
    applySignalText(signal);
  }
}

function localizeTrust(trust: TrustBreakdown): void {
  trust.headline = trustHeadlineEn(trust.headline);
  for (const factor of trust.domain.factors) {
    factor.label = trustFactorLabelEn(factor.label);
  }
  for (const top of trust.content.topSignals) {
    const entry = pickEntry(top.id, top.title);
    if (!entry) continue;
    top.title =
      typeof entry.title === 'function'
        ? entry.title({ title: top.title, detail: '', evidence: undefined })
        : entry.title;
  }
}

// Raporun SONunda çağrılır: verdictTitle, trust başlık/etiketleri ve AI yedek
// mesajını İngilizceleştirir. Sinyaller için pipeline localizeSignals'ı özet
// üretiminden önce çağırır (özet, sinyal başlıklarını alıntıladığı için).
export function localizeReport(
  report: AnalysisReport,
  lang: ReportLang = 'tr'
): AnalysisReport {
  if (lang !== 'en') return report;

  report.verdictTitle = VERDICT_TITLES_EN[report.band] ?? report.verdictTitle;

  if (report.trust) {
    localizeTrust(report.trust);
  }

  if (
    report.ai?.fallback === true &&
    report.ai.failureKind !== undefined &&
    report.ai.failureMessage !== undefined
  ) {
    report.ai.failureMessage = failureMessageEnFor(
      report.ai.failureKind,
      report.ai.failureMessage
    );
  }

  return report;
}
