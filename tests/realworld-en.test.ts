// tests/realworld-en.test.ts
// İngilizce denge seti ölçümü — AI KAPALI, ağ mock'lu. Hedefler:
// - Zararsız setin ≥ %95'i Düşük (< 30), HİÇBİRİ Yüksek değil.
// - Oltalama setinin ≥ %90'ı ≥ Şüpheli (bant low değil).
// Hedef altındaysa test BAŞARISIZ olur.
import { describe, expect, it } from 'vitest';
import { analyze } from '@/lib/pipeline';
import type { AnalysisReport } from '@/lib/types';
import {
  REALWORLD_EN_BENIGN,
  REALWORLD_EN_PHISH,
  type RealworldEnCase,
} from './eval/realworld-en';

function networkDeps() {
  return {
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
  };
}

async function analyzeCase(rwCase: RealworldEnCase): Promise<AnalysisReport> {
  return analyze(
    {
      ...(rwCase.text !== undefined ? { text: rwCase.text } : {}),
      ...(rwCase.url !== undefined ? { url: rwCase.url } : {}),
      options: { aiEnabled: false, followRedirects: true },
    },
    networkDeps()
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

describe('İngilizce denge seti (AI kapalı, ağ mock\'lu)', () => {
  it('set boyutları: zararsız ≥ 20, oltalama ≥ 20', () => {
    expect(REALWORLD_EN_BENIGN.length).toBeGreaterThanOrEqual(20);
    expect(REALWORLD_EN_PHISH.length).toBeGreaterThanOrEqual(20);
  });

  it('zararsız set: hiçbiri Yüksek değil, ≥ %95 Düşük', async () => {
    const results: RowResult[] = [];
    for (const rwCase of REALWORLD_EN_BENIGN) {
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
      `EN ZARARSIZ SET (${results.length} vaka):\n| id | beklenen | skor | bant | ana sinyaller |\n|---|---|---|---|---|\n${table}`
    );

    expect(highCount, `Yüksek banda çıkan zararsızlar: ${JSON.stringify(failures)}`).toBe(0);
    expect(
      lowCount / results.length,
      `Düşük olmayanlar: ${JSON.stringify(failures)}`
    ).toBeGreaterThanOrEqual(0.95);
  });

  it('oltalama set: ≥ %90 ≥ Şüpheli', async () => {
    const results: RowResult[] = [];
    for (const rwCase of REALWORLD_EN_PHISH) {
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
    const misses = results.filter((r) => r.band === 'low');

    const table = results
      .map(
        (r) =>
          `| ${r.id} | ${r.expected} | ${r.score} | ${r.band} | ${r.topSignals.join(', ')} |`
      )
      .join('\n');
    console.log(
      `EN OLTALAMA SET (${results.length} vaka):\n| id | beklenen | skor | bant | ana sinyaller |\n|---|---|---|---|---|\n${table}`
    );

    expect(
      caught.length / results.length,
      `Kaçanlar (Düşük): ${JSON.stringify(misses)}`
    ).toBeGreaterThanOrEqual(0.9);
  });

  it('mimarın ölçtüğü 3 kaçan vaka artık Şüpheli veya üzeri', async () => {
    const bankOtp = await analyzeCase(
      REALWORLD_EN_PHISH.find((c) => c.id === 'en-phish-01') as RealworldEnCase
    );
    const mailbox = await analyzeCase(
      REALWORLD_EN_PHISH.find((c) => c.id === 'en-phish-02') as RealworldEnCase
    );
    const mum = await analyzeCase(
      REALWORLD_EN_PHISH.find((c) => c.id === 'en-phish-03') as RealworldEnCase
    );
    expect(bankOtp.band).not.toBe('low');
    expect(mailbox.band).not.toBe('low');
    expect(mum.band).not.toBe('low');
    // Linksiz OTP isteme hassas veri sinyali üretmeli.
    expect(bankOtp.signals.map((s) => s.id)).toContain('sensitive.otp');
  });
});
