// tests/i18n-report.test.ts
// i18n — rapor (motor çıktısı) dil katmanı testleri.
// Kural motorunun tespit davranışı/skorları DEĞİŞMEZ; yalnız sunum dili değişir.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { diffReports } from '@/lib/compare';
import type { AiResult } from '@/lib/ai/gemini';
import type { runGemini } from '@/lib/ai/gemini';
import { WEIGHTS } from '@/lib/config';
import { SIGNALS_EN } from '@/lib/i18n/report-en';
import { localizeSignals } from '@/lib/localizeReport';
import { analyze } from '@/lib/pipeline';
import { POST } from '@/app/api/analyze/route';
import type { AnalyzeOptions, AnalysisReport, Signal } from '@/lib/types';

const TURKISH_CHARS = /[ğşıİçöüĞŞÖÜÇ]/;

// Sinyal id listesi: WEIGHTS anahtarları + kaynakta `id: '…'` geçen tanımlar +
// url.ts/landing.ts'deki makeSignal ilk argümanları (lib/analyzers/*, pipeline).
function collectKnownSignalIds(): Set<string> {
  const ids = new Set<string>(Object.keys(WEIGHTS));
  const analyzerDir = join(process.cwd(), 'lib', 'analyzers');
  const files = [
    ...readdirSync(analyzerDir)
      .filter((name) => name.endsWith('.ts'))
      .map((name) => join(analyzerDir, name)),
    join(process.cwd(), 'lib', 'pipeline.ts'),
  ];
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/\bid: '([a-z0-9_.]+)'/g)) {
      ids.add(match[1]);
    }
    for (const match of source.matchAll(/makeSignal\(\s*'([a-z0-9_.]+)'/g)) {
      ids.add(match[1]);
    }
  }
  return ids;
}

const PHISH_TEXT =
  'Sayin musterimiz, hesabiniz guvenlik nedeniyle askiya alinacaktir. Hemen dogrulayin: https://garantibbva-guvenlik.com.tr-giris.xyz/login Internet bankaciligi sifrenizi ve SMS dogrulama kodunu girin.';

function createStubs() {
  const gemini = vi.fn<typeof runGemini>(async () => ({
    result: {
      ocrText: '',
      claimedBrand: '',
      tactics: [],
      visualIssues: [],
      overallAssessment: '',
      recommendations: [],
    } satisfies AiResult,
    model: 'stub',
  }));
  const follow = vi.fn(async (url: string) => ({ chain: [url], finalUrl: url }));
  const age = vi.fn(async () => 4); // genç alan adı → domain.young
  const usom = vi.fn(async () => ({ checked: true, listed: false, entries: [] }));
  const landing = vi.fn(async () => ({
    fetched: false,
    passwordFields: 0,
    cardFields: 0,
    tcknFields: 0,
    forms: [],
    obfuscatedJs: 0,
  }));
  const cert = vi.fn(async () => undefined);
  const now = () => new Date('2026-01-15T12:00:00.000Z');
  return { gemini, follow, age, usom, landing, cert, now };
}

async function runReport(
  lang?: 'tr' | 'en',
  extraOptions: Partial<AnalyzeOptions> = {}
): Promise<AnalysisReport> {
  const stubs = createStubs();
  return analyze(
    {
      text: PHISH_TEXT,
      options: {
        aiEnabled: false,
        followRedirects: false,
        ...(lang !== undefined ? { lang } : {}),
        ...extraOptions,
      } satisfies AnalyzeOptions,
    },
    stubs
  );
}

// Kanıt alanları ve özel adlar (marka adı/resmi kanallar) hariç tutulur.
// Önce kanallar/alan adları, en son marka adı çıkarılır (iç içe geçen dizeler).
function stripProperNames(text: string, report: AnalysisReport): string {
  let out = text;
  const claimed = report.claimedBrand;
  if (claimed) {
    for (const value of [
      ...claimed.officialDomains,
      ...claimed.officialChannels,
      claimed.name,
    ]) {
      if (value) out = out.split(value).join('');
    }
  }
  return out;
}

function expectNoTurkishChars(value: string, label: string): void {
  const match = TURKISH_CHARS.exec(value);
  expect(
    match === null,
    `${label} contains Turkish character "${match?.[0] ?? ''}" in: ${value}`
  ).toBe(true);
}

describe('report-en sözlük kapsamı', () => {
  it('bilinen TÜM sinyal id’leri report-en.ts içinde İngilizce karşılık taşır', () => {
    const ids = collectKnownSignalIds();
    // Kaynak tarama gerçekte id yakalıyor olmalı (sağlam kontrol).
    expect(ids.size).toBeGreaterThan(40);
    const missing = [...ids].filter((id) => SIGNALS_EN[id] === undefined);
    expect(missing).toEqual([]);
  });
});

describe('analyze(lang) — İngilizce rapor', () => {
  it('verdictTitle, summary, öneriler, sinyal metinleri ve trust Türkçesiz', async () => {
    const report = await runReport('en');

    expectNoTurkishChars(report.verdictTitle, 'verdictTitle');
    expectNoTurkishChars(report.summary, 'summary');
    for (const rec of report.recommendations) {
      expectNoTurkishChars(stripProperNames(rec, report), 'recommendation');
    }
    for (const signal of report.signals) {
      expectNoTurkishChars(signal.title, `signal ${signal.id} title`);
      expectNoTurkishChars(signal.detail, `signal ${signal.id} detail`);
    }
    expect(report.trust).toBeDefined();
    expectNoTurkishChars(report.trust?.headline ?? '', 'trust.headline');
    for (const factor of report.trust?.domain.factors ?? []) {
      expectNoTurkishChars(factor.label, 'trust factor label');
    }
    for (const top of report.trust?.content.topSignals ?? []) {
      expectNoTurkishChars(top.title, 'trust content top signal title');
    }
    // analyzedText asla değişmez.
    expect(report.analyzedText).toContain(PHISH_TEXT);
  });

  it('EN ve TR raporlarda riskScore, band, sinyal id kümesi ve trust skorları birebir aynı', async () => {
    const tr = await runReport('tr');
    const en = await runReport('en');

    expect(en.riskScore).toBe(tr.riskScore);
    expect(en.band).toBe(tr.band);
    expect(en.signals.map((s) => s.id).sort().join(',')).toBe(
      tr.signals.map((s) => s.id).sort().join(',')
    );
    expect(en.trust?.domain.score).toBe(tr.trust?.domain.score);
    expect(en.trust?.content.score).toBe(tr.trust?.content.score);
    expect(en.trust?.confidence).toBe(tr.trust?.confidence);
    expect(en.analyzedText).toBe(tr.analyzedText);
    // lang belirtilmezse varsayılan TR davranışı korunur.
    const def = await runReport(undefined);
    expect(def.verdictTitle).toBe(tr.verdictTitle);
  });

  it('lang:en iken Gemini istemine dil bilgisi taşınır ve AI yedek mesajı İngilizce olur', async () => {
    const stubs = createStubs();
    const report = await analyze(
      {
        text: PHISH_TEXT,
        options: { aiEnabled: true, followRedirects: false, lang: 'en' },
      },
      stubs
    );
    expect(stubs.gemini).toHaveBeenCalledTimes(1);
    expect(report.ai.used).toBe(true);
    const sentInput = stubs.gemini.mock.calls[0][0];
    expect(sentInput.lang).toBe('en');

    // AI yedeği (simulated quota): failureMessage İngilizce olmalı.
    const fallbackReport = await runReport('en', {
      aiEnabled: true,
      simulateAiFailure: 'quota',
    });
    expect(fallbackReport.ai.fallback).toBe(true);
    expectNoTurkishChars(fallbackReport.ai.failureMessage ?? '', 'ai.failureMessage');
    expect(fallbackReport.ai.failureMessage).toMatch(/quota/i);
  });
});

describe('localizeSignals — AI sinyal başlıkları', () => {
  it('ai.* taktik ve ai.visual.* başlıkları İngilizceye çevrilir', () => {
    const signals = [
      { id: 'ai.urgency', title: 'Sahte aciliyet baskısı (Yapay Zeka)', detail: 'x' },
      { id: 'ai.visual.0', title: 'Görsel tutarsızlık (Yapay Zeka)', detail: 'y' },
    ] as unknown as Signal[];
    localizeSignals(signals);
    expect(signals[0]?.title).toBe('Artificial urgency pressure (AI)');
    expect(signals[1]?.title).toBe('Visual inconsistency (AI)');
    expectNoTurkishChars(signals[0]?.title ?? '', 'ai.urgency title');
    expectNoTurkishChars(signals[1]?.title ?? '', 'ai.visual.0 title');
  });
});

describe('diffReports(prev, cur, lang) — İngilizce fark kartı', () => {
  it('başlık ve sabit etiketler İngilizce olur, varsayılan TR kalır', () => {
    const base = {
      id: 'a',
      createdAt: '2026-01-01T00:00:00.000Z',
      band: 'low',
      riskScore: 10,
      signals: [],
      urls: [
        {
          input: 'https://ornek.example/',
          hostname: 'ornek.example',
          registrableDomain: 'ornek.example',
          tld: 'example',
          isPunycode: false,
          skeleton: 'ornek',
          redirectChain: ['https://ornek.example/'],
          isShortener: false,
          signals: [],
        },
      ],
    } as unknown as AnalysisReport;
    const prev = base;
    const curr = {
      ...base,
      id: 'b',
      createdAt: '2026-01-02T00:00:00.000Z',
      riskScore: 85,
      band: 'high',
    } as unknown as AnalysisReport;

    const en = diffReports(prev, curr, 'en');
    expect(en.headline).toMatch(/phishing trap/);
    expectNoTurkishChars(en.headline, 'diff headline');
    const scoreChange = en.changes.find((c) => c.field === 'riskScore');
    expect(scoreChange?.label).toBe('Risk score');
    const bandChange = en.changes.find((c) => c.field === 'band');
    expect(bandChange?.label).toBe('Risk band');
    expect(bandChange?.before).toBe('Low');
    expect(bandChange?.after).toBe('High');
    for (const change of en.changes) {
      expectNoTurkishChars(change.label, `diff change ${change.field} label`);
      expectNoTurkishChars(change.before, `diff change ${change.field} before`);
      expectNoTurkishChars(change.after, `diff change ${change.field} after`);
    }

    // Varsayılan (lang yok) TR davranışı aynen korunur.
    const tr = diffReports(prev, curr);
    expect(tr.headline).toBe(
      'Dikkat: Bu bağlantı önceki taramadan bu yana oltalama tuzağına dönüşmüş olabilir.'
    );
    const trBand = tr.changes.find((c) => c.field === 'band');
    expect(trBand?.before).toBe('Düşük');
    expect(trBand?.after).toBe('Yüksek');
  });
});

describe('POST /api/analyze — options.lang doğrulaması', () => {
  function makeRequest(body: unknown): Request {
    return new Request('http://localhost:3000/api/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("lang:'xx' → 400 invalid_type döner", async () => {
    const res = await POST(
      makeRequest({ text: 'merhaba', options: { aiEnabled: false, lang: 'xx' } })
    );
    expect(res.status).toBe(400);
    const data = (await res.json()) as { error?: string };
    expect(data.error).toBe('invalid_type');
  });

  it("lang:'tr' ve lang:'en' kabul edilir (200)", async () => {
    for (const lang of ['tr', 'en'] as const) {
      const res = await POST(
        makeRequest({
          text: 'merhaba',
          options: { aiEnabled: false, followRedirects: false, lang },
        })
      );
      expect(res.status).toBe(200);
    }
  });
});
