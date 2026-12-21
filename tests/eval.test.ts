// tests/eval.test.ts
import { describe, it, expect } from 'vitest';
import { METRICS } from '@/lib/data/metrics';
import { analyze } from '@/lib/pipeline';
import type { AnalysisReport } from '@/lib/types';
import { CASES, type EvalCase } from './eval/cases';

interface EvalOutcome {
  evalCase: EvalCase;
  report: AnalysisReport;
}

interface Metrics {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  recall: number;
  precision: number;
  fpr: number;
  accuracy: number;
  misclassified: {
    id: string;
    kind: 'FP' | 'FN';
    score: number;
    topSignals: string[];
  }[];
}

function computeMetrics(
  outcomes: EvalOutcome[],
  isPositive: (report: AnalysisReport) => boolean,
): Metrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  const misclassified: Metrics['misclassified'] = [];

  for (const { evalCase, report } of outcomes) {
    const predicted = isPositive(report);
    const actual = evalCase.label === 'phish';
    const topSignals = [...report.signals]
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 5)
      .map((s) => s.id);

    if (actual && predicted) {
      tp += 1;
    } else if (!actual && predicted) {
      fp += 1;
      misclassified.push({
        id: evalCase.id,
        kind: 'FP',
        score: report.riskScore,
        topSignals,
      });
    } else if (!actual && !predicted) {
      tn += 1;
    } else {
      fn += 1;
      misclassified.push({
        id: evalCase.id,
        kind: 'FN',
        score: report.riskScore,
        topSignals,
      });
    }
  }

  const total = tp + fp + tn + fn;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const fpr = fp + tn > 0 ? fp / (fp + tn) : 0;
  const accuracy = total > 0 ? (tp + tn) / total : 0;

  return { tp, fp, tn, fn, recall, precision, fpr, accuracy, misclassified };
}

function formatPct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function formatTableRow(label: string, m: Metrics): string {
  return `| ${label} | ${m.tp} | ${m.fp} | ${m.tn} | ${m.fn} | ${formatPct(m.recall)} | ${formatPct(m.precision)} | ${formatPct(m.fpr)} | ${formatPct(m.accuracy)} |`;
}

function formatMisclassified(label: string, m: Metrics): string {
  if (m.misclassified.length === 0) {
    return `${label} hatalı sınıflandırmalar: Yok`;
  }
  const items = m.misclassified.map(
    (item) =>
      `- [${item.kind}] ${item.id} (skor=${item.score}, sinyaller=[${item.topSignals.join(', ')}])`,
  );
  return `${label} hatalı sınıflandırmalar:\n${items.join('\n')}`;
}

describe('OltaDedektifi değerlendirme seti', () => {
  it('60 sentetik vakayı ağ çağrısı olmadan analiz eder ve eşik metriklerini raporlar', async () => {
    const phishCount = CASES.filter((c) => c.label === 'phish').length;
    const benignCount = CASES.filter((c) => c.label === 'benign').length;
    expect(phishCount).toBe(30);
    expect(benignCount).toBe(30);
    expect(new Set(CASES.map((c) => c.id)).size).toBe(60);

    const outcomes: EvalOutcome[] = [];
    for (const evalCase of CASES) {
      const report = await analyze(
        {
          ...(evalCase.text !== undefined ? { text: evalCase.text } : {}),
          ...(evalCase.url !== undefined ? { url: evalCase.url } : {}),
          options: { aiEnabled: false, followRedirects: true },
        },
        {
          gemini: undefined,
          follow: async (u: string) => ({ chain: [u], finalUrl: u }),
          age: async () => undefined,
          usom: async () => ({ checked: true, listed: false, entries: [] }),
          landing: async () => ({
            fetched: false,
            passwordFields: 0,
            cardFields: 0,
            tcknFields: 0,
            forms: [],
            obfuscatedJs: 0,
          }),
          cert: async () => undefined,
          domainAgeLookup: false,
        },
      );
      outcomes.push({ evalCase, report });
    }

    const metricsA = computeMetrics(outcomes, (r) => r.band !== 'low');
    const metricsB = computeMetrics(outcomes, (r) => r.riskScore >= 70);

    const lines = [
      '| Eşik | TP | FP | TN | FN | Duyarlılık | Kesinlik | Yanlış alarm | Doğruluk |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
      formatTableRow("A (band !== 'low', >= 30)", metricsA),
      formatTableRow('B (score >= 70)', metricsB),
      '',
      formatMisclassified('Eşik A', metricsA),
      formatMisclassified('Eşik B', metricsB),
    ];
    console.log(lines.join('\n'));

    // Hakkında sayfasındaki tablo bu koşuyla aynı kalmalı.
    expect(METRICS.tuningSet.thresholds.map(({ tp, fp, tn, fn }) => ({ tp, fp, tn, fn }))).toEqual(
      [metricsA, metricsB].map(({ tp, fp, tn, fn }) => ({ tp, fp, tn, fn }))
    );
    expect(metricsA.recall).toBeGreaterThanOrEqual(0.85);
    expect(metricsA.fpr).toBeLessThanOrEqual(0.2);
  });
});
