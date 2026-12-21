// lib/clientConfig.ts
import { scanKeyFor } from '@/lib/compare';
import { DEFAULT_FLAGS, DEFAULT_THRESHOLDS, Thresholds } from '@/lib/config';
import { minimizeReport } from '@/lib/privacy/minimize';
import { maskPii } from '@/lib/privacy/pii';
import { AnalysisReport, RiskBand } from '@/lib/types';

export interface Settings {
  aiEnabled: boolean;
  followRedirects: boolean;
  // Kriz 2: alan adı güveni / içerik riski ayrımı görünümü (varsayılan açık).
  // Kapatılınca rapor eski tek-skor davranışıyla gösterilir (jüri önce/sonra
  // karşılaştırması için); sunucu hesabı her zaman ayrımı yapar.
  trustSplit: boolean;
  thresholds: Thresholds;
}

export const SETTINGS_STORAGE_KEY = 'od.settings';
export const HISTORY_STORAGE_KEY = 'od.history';
// F1: 'Paylaş → BaitLens' akışı — /paylas sayfası birleştirilen metni
// sessionStorage'a yazar, ana sayfa (?paylasim=1) okuyup siler.
export const PAYLASIM_STORAGE_KEY = 'od.paylasim';
export const MAX_HISTORY_ITEMS = 50; // Kriz 1: geçmiş 30 → 50 rapor

export const DEFAULT_SETTINGS: Settings = {
  aiEnabled: DEFAULT_FLAGS.aiEnabled,
  followRedirects: DEFAULT_FLAGS.followRedirects,
  trustSplit: true,
  thresholds: { ...DEFAULT_THRESHOLDS },
};

export function isAiForcedOff(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const params = new URLSearchParams(window.location.search);
  return params.get('ai') === 'off';
}

// Kriz 3 demo (?ai=fail): tüm analizler Gemini çağrılmadan çökme taklidiyle
// (simulateAiFailure: 'outage') gönderilir. Jüri gerçek bir kesinti olmadan
// yedek yolunu tetikleyebilir.
export function isAiFailDemo(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const params = new URLSearchParams(window.location.search);
  return params.get('ai') === 'fail';
}

function sanitizeThresholds(raw: unknown): Thresholds {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_THRESHOLDS };
  }
  const candidate = raw as Partial<Thresholds>;
  const suspicious = typeof candidate.suspicious === 'number' && Number.isFinite(candidate.suspicious)
    ? Math.round(candidate.suspicious)
    : DEFAULT_THRESHOLDS.suspicious;
  const high = typeof candidate.high === 'number' && Number.isFinite(candidate.high)
    ? Math.round(candidate.high)
    : DEFAULT_THRESHOLDS.high;

  if (suspicious < 1 || high > 99 || suspicious >= high) {
    return { ...DEFAULT_THRESHOLDS };
  }
  return { suspicious, high };
}

export function loadSettings(): Settings {
  const fallback: Settings = {
    aiEnabled: isAiForcedOff() ? false : DEFAULT_FLAGS.aiEnabled,
    followRedirects: DEFAULT_FLAGS.followRedirects,
    trustSplit: true,
    thresholds: { ...DEFAULT_THRESHOLDS },
  };

  if (typeof window === 'undefined') {
    return fallback;
  }

  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<Settings>;
    if (!parsed || typeof parsed !== 'object') {
      return fallback;
    }

    const aiEnabled = isAiForcedOff()
      ? false
      : typeof parsed.aiEnabled === 'boolean'
        ? parsed.aiEnabled
        : DEFAULT_FLAGS.aiEnabled;

    const followRedirects = typeof parsed.followRedirects === 'boolean'
      ? parsed.followRedirects
      : DEFAULT_FLAGS.followRedirects;

    // Kriz 2: anahtar kayıtlı değilse varsayılan açık (eski kayıtlar bozulmaz).
    const trustSplit = typeof parsed.trustSplit === 'boolean' ? parsed.trustSplit : true;

    const thresholds = sanitizeThresholds(parsed.thresholds);

    return {
      aiEnabled,
      followRedirects,
      trustSplit,
      thresholds,
    };
  } catch {
    return fallback;
  }
}

export function saveSettings(s: Settings): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const normalized: Settings = {
      aiEnabled: Boolean(s.aiEnabled),
      followRedirects: Boolean(s.followRedirects),
      trustSplit: s.trustSplit !== false,
      thresholds: sanitizeThresholds(s.thresholds),
    };
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Depolama alanı dolu veya erişim kısıtlıysa sessizce devam et
  }
}

export function bandFor(score: number, thresholds: Thresholds): RiskBand {
  if (score >= thresholds.high) {
    return 'high';
  }
  if (score >= thresholds.suspicious) {
    return 'suspicious';
  }
  return 'low';
}

function isValidSignalItem(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const s = item as Record<string, unknown>;
  return (
    typeof s.id === 'string' &&
    s.id.trim().length > 0 &&
    typeof s.title === 'string' &&
    typeof s.weight === 'number' &&
    Number.isFinite(s.weight)
  );
}

function isValidUrlItem(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const u = item as Record<string, unknown>;
  return typeof u.input === 'string' && typeof u.hostname === 'string';
}

function hasValidReportSkeleton(item: unknown): item is AnalysisReport {
  if (!item || typeof item !== 'object') {
    return false;
  }
  const r = item as Record<string, unknown>;
  if (typeof r.id !== 'string' || r.id.trim().length === 0) return false;
  if (typeof r.createdAt !== 'string' || r.createdAt.trim().length === 0) return false;
  if (typeof r.riskScore !== 'number' || !Number.isFinite(r.riskScore)) return false;
  if (r.band !== 'low' && r.band !== 'suspicious' && r.band !== 'high') return false;
  if (typeof r.verdictTitle !== 'string') return false;
  if (typeof r.summary !== 'string') return false;
  if (typeof r.analyzedText !== 'string') return false;
  if (!Array.isArray(r.inputKinds)) return false;
  if (!Array.isArray(r.urls)) return false;
  if (!Array.isArray(r.signals)) return false;
  if (!Array.isArray(r.recommendations)) return false;
  if (!r.categoryScores || typeof r.categoryScores !== 'object') return false;
  if (!r.ai || typeof r.ai !== 'object') return false;
  if (typeof (r.ai as Record<string, unknown>).used !== 'boolean') return false;
  if (typeof r.engineVersion !== 'string') return false;
  return true;
}

// Tam doğrulama: iskelet + tüm urls/signals/recommendations öğeleri geçerli.
export function isValidReportShape(item: unknown): item is AnalysisReport {
  if (!hasValidReportSkeleton(item)) return false;
  const r = item as AnalysisReport;
  if (!r.inputKinds.every((k) => k === 'text' || k === 'url' || k === 'image')) return false;
  if (!r.urls.every(isValidUrlItem)) return false;
  if (!r.signals.every(isValidSignalItem)) return false;
  if (!r.recommendations.every((rec) => typeof rec === 'string')) return false;
  return true;
}

// Geçerli iskelete sahip ama içinde bozuk öğeler barındıran raporlar için:
// geçersiz urls/signals öğeleri ve metin olmayan öneriler ayıklanır; raporun
// geri kalanı korunur.
function sanitizeReportItems(report: AnalysisReport): AnalysisReport {
  const inputKinds = report.inputKinds.filter(
    (k): k is AnalysisReport['inputKinds'][number] => k === 'text' || k === 'url' || k === 'image'
  );
  const urls = report.urls.filter(isValidUrlItem);
  const signals = report.signals.filter(isValidSignalItem);
  const recommendations = report.recommendations.filter(
    (rec): rec is string => typeof rec === 'string'
  );
  return { ...report, inputKinds, urls, signals, recommendations };
}

// Tam raporlar yalnızca sayfanın belleğinde durur; diske küçültülmüş kayıt yazılır.
let recent: AnalysisReport[] = [];

function writeStored(reports: AnalysisReport[]): void {
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(reports));
  } catch {
    // Depolama hatası durumunda bellek içi sonuç kullanılır
  }
}

function withScanKey(report: AnalysisReport): AnalysisReport {
  return report.scanKey || !report.urls[0]?.input
    ? report
    : { ...report, scanKey: scanKeyFor(report.urls[0].input) };
}

function loadStored(): AnalysisReport[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const valid = parsed
      .filter(hasValidReportSkeleton)
      .map(sanitizeReportItems)
      .slice(0, MAX_HISTORY_ITEMS);
    if (valid.every((r) => r.minimized)) return valid;
    // Eski sürümlerin tam kayıtları ilk okumada küçültülüp yerine yazılır.
    const reduced = valid.map((r) => minimizeReport(withScanKey(r)));
    writeStored(reduced);
    return reduced;
  } catch {
    return [];
  }
}

export function loadHistory(): AnalysisReport[] {
  if (typeof window === 'undefined') return [];
  const ids = new Set(recent.map((r) => r.id));
  return [...recent, ...loadStored().filter((r) => !ids.has(r.id))].slice(0, MAX_HISTORY_ITEMS);
}

export function addHistory(r: AnalysisReport): AnalysisReport[] {
  // F24: bellekteki kopyada da analyzedText maskelidir (TCKN/IBAN/kart/telefon/e-posta).
  const entry = withScanKey({ ...r, analyzedText: maskPii(r.analyzedText).masked });
  const next = [entry, ...loadHistory().filter((item) => item.id !== entry.id)].slice(
    0,
    MAX_HISTORY_ITEMS
  );
  if (typeof window !== 'undefined') {
    recent = next.filter((item) => !item.minimized);
    writeStored(next.map(minimizeReport));
  }
  return next;
}

export function clearHistory(): void {
  recent = [];
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // Sessizce yoksay
  }
}

export function exportJson(data: unknown, filename: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  const content = JSON.stringify(data, null, 2);
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

export async function importReports(file: File): Promise<AnalysisReport[]> {
  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new Error('Dosya okunamadı.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Seçilen dosya geçerli bir JSON belgesi değil.');
  }

  const candidates = Array.isArray(parsed) ? parsed : [parsed];
  const valid = candidates
    .filter(hasValidReportSkeleton)
    .map(sanitizeReportItems);

  if (valid.length === 0) {
    throw new Error('Dosya içinde geçerli analiz raporu bulunamadı.');
  }

  return valid.slice(0, MAX_HISTORY_ITEMS);
}
