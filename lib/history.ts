// lib/history.ts
// Kriz 1 — geçmiş gruplama yardımcıları (saf; pencere/localStorage gerekmez).
import type { AnalysisReport } from '@/lib/types';
import { diffReports, scanKeyFor } from '@/lib/compare';
import { redactScanKey } from '@/lib/privacy/minimize';

export interface HistoryGroup {
  scanKey: string;
  reports: AnalysisReport[]; // en yeni önce
}

// Bir raporun scanKey'i: raporda yoksa urls[0].input'tan hesaplanır (eski
// kayıtlar fingerprint/scanKey'siz olabilir).
export function scanKeyOfReport(report: AnalysisReport): string {
  if (report.scanKey && report.scanKey.trim()) {
    return report.scanKey.trim();
  }
  const input = report.urls[0]?.input ?? '';
  return input ? scanKeyFor(input) : '';
}

// Aynı scanKey'e sahip raporları gruplar; grup sırası en yeni taramaya göre
// (reports zaten en yeni önce gelir), grup içinde de en yeni önce.
export function groupHistoryByScanKey(reports: AnalysisReport[]): HistoryGroup[] {
  const groups = new Map<string, HistoryGroup>();
  for (const report of reports) {
    const key = scanKeyOfReport(report);
    if (!key) continue;
    const groupKey = redactScanKey(key);
    const group = groups.get(groupKey);
    if (group) {
      group.reports.push(report);
    } else {
      groups.set(groupKey, { scanKey: key, reports: [report] });
    }
  }
  return [...groups.values()];
}

// Son iki tarama arasında 'Değişti' rozeti: tek kural kaynağı lib/compare.ts —
// diffReports sonucunda herhangi bir alan farkı (skor, parmak izi içeriği, USOM
// vb.) varsa değişim vardır. Eski kayıtların fingerprint'i yoktur; o durumda
// yalnızca skor farkı dikkate alınır (yanlış alarm üretmez).
export function hasChangeBetween(previous: AnalysisReport, current: AnalysisReport): boolean {
  return diffReports(previous, current).changes.length > 0;
}
