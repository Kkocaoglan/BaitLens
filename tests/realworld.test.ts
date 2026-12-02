// tests/realworld.test.ts
// QA2 (madde 13): denge seti ölçümü — AI KAPALI, ağ mock'lu (yönlendirme zincirleri
// stub). Hedefler:
// - Zararsız setin ≥ %95'i Düşük (< 30), HİÇBİRİ Yüksek değil.
// - Oltalama setinin ≥ %90'ı ≥ Şüpheli, ≥ %70'i Yüksek.
// - Mevcut tests/eval metrikleri bozulmaz (eval.test.ts ayrı çalışır).
import { describe, expect, it } from 'vitest';
import { analyze } from '@/lib/pipeline';
import type { AnalysisReport } from '@/lib/types';
import { REALWORLD_BENIGN, REALWORLD_PHISH, type RealworldCase } from './eval/realworld';

function networkDepsFor(rwCase: RealworldCase) {
  const chain = rwCase.chain;
  const finalUrl = rwCase.finalUrl ?? (chain ? chain[chain.length - 1] : undefined);
  return {
    gemini: undefined,
    follow: async (u: string) => {
      if (chain && chain[0] === u) {
        return { chain, finalUrl: finalUrl ?? chain[chain.length - 1] ?? u };
      }
      return { chain: [u], finalUrl: u };
    },
    age: async () => undefined,
    usom: async () => ({ checked: true, listed: false, entries: [] }),
    landing: async () => ({
      fetched: false,
      passwordFields: 0,
      cardFields: 0,
      tcknFields: 0,
      forms: [],
      obfuscatedJs: 0,
      ...(rwCase.landingVisibleText
        ? { fetched: true, status: 200, visibleText: rwCase.landingVisibleText }
        : {}),
    }),
    cert: async () => undefined,
    domainAgeLookup: false,
  };
}

async function analyzeCase(rwCase: RealworldCase): Promise<AnalysisReport> {
  return analyze(
    {
      ...(rwCase.text !== undefined ? { text: rwCase.text } : {}),
      ...(rwCase.url !== undefined ? { url: rwCase.url } : {}),
      options: { aiEnabled: false, followRedirects: true },
    },
    networkDepsFor(rwCase)
  );
}

interface RowResult {
  id: string;
  expected: 'benign' | 'phish';
  score: number;
  band: string;
  topSignals: string[];
}

function topSignalIds(report: AnalysisReport): string[] {
  return [...report.signals]
    .filter((s) => s.weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map((s) => s.id);
}

describe('QA2 denge seti (AI kapalı, ağ mock\'lu)', () => {
  it('set boyutları: zararsız ≥ 30, oltalama ≥ 30', () => {
    expect(REALWORLD_BENIGN.length).toBeGreaterThanOrEqual(30);
    expect(REALWORLD_PHISH.length).toBeGreaterThanOrEqual(30);
  });

  it('zararsız set: hiçbiri Yüksek değil, ≥ %95 Düşük', async () => {
    const results: RowResult[] = [];
    for (const rwCase of REALWORLD_BENIGN) {
      const report = await analyzeCase(rwCase);
      results.push({
        id: rwCase.id,
        expected: 'benign',
        score: report.riskScore,
        band: report.band,
        topSignals: topSignalIds(report),
      });
    }

    const highCount = results.filter((r) => r.band === 'high').length;
    const lowCount = results.filter((r) => r.band === 'low').length;
    const failures = results.filter((r) => r.band !== 'low');

    const table = results
      .map(
        (r) =>
          `| ${r.id} | ${r.expected} | ${r.score} | ${r.band} | ${r.topSignals.join(', ')} |`
      )
      .join('\n');
    console.log(
      `ZARARSIZ SET (${results.length} vaka):\n| id | beklenen | skor | bant | ana sinyaller |\n|---|---|---|---|---|\n${table}`
    );

    expect(highCount, `Yüksek banda çıkan zararsızlar: ${JSON.stringify(failures)}`).toBe(0);
    expect(lowCount / results.length, `Düşük olmayanlar: ${JSON.stringify(failures)}`).toBeGreaterThanOrEqual(0.95);
  });

  it('oltalama set: ≥ %90 Şüpheli+, ≥ %70 Yüksek', async () => {
    const results: RowResult[] = [];
    for (const rwCase of REALWORLD_PHISH) {
      const report = await analyzeCase(rwCase);
      results.push({
        id: rwCase.id,
        expected: 'phish',
        score: report.riskScore,
        band: report.band,
        topSignals: topSignalIds(report),
      });
    }

    const caught = results.filter((r) => r.band !== 'low');
    const high = results.filter((r) => r.score >= 70);
    const misses = results.filter((r) => r.band === 'low');

    const table = results
      .map(
        (r) =>
          `| ${r.id} | ${r.expected} | ${r.score} | ${r.band} | ${r.topSignals.join(', ')} |`
      )
      .join('\n');
    console.log(
      `OLTALAMA SET (${results.length} vaka):\n| id | beklenen | skor | bant | ana sinyaller |\n|---|---|---|---|---|\n${table}`
    );

    expect(
      caught.length / results.length,
      `Kaçanlar (Düşük): ${JSON.stringify(misses)}`
    ).toBeGreaterThanOrEqual(0.9);
    expect(high.length / results.length, `Yüksek altında kalanlar: ${JSON.stringify(results.filter((r) => r.score < 70))}`).toBeGreaterThanOrEqual(0.7);
  });
});
