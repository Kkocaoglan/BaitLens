// tests/crisis3.test.ts
// Kriz 3 — API Çöktü Yedeği: kabul testleri. Bkz. docs/HACKATHON.md.
// Not: Vitest ortamı 'node' (jsdom/happy-dom yok); render testleri yerine
// bileşenlerin saf görünüm fonksiyonları (aiFallbackView) ve prop iletim
// sözleşmesi (REPORT_CARD_FORWARDED_PROPS) test edilir.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AI_FALLBACK_TITLE, aiFallbackView } from '@/lib/aiFailure';
import type { AiResult, runGemini } from '@/lib/ai/gemini';
import type { AnalysisReport } from '@/lib/types';

// route.test.ts'teki desen: POST handler analyze mock'uyla test edilir.
// Pipeline testleri GERÇEK analyze'ı vi.importActual ile kullanır.
const { analyzeMock } = vi.hoisted(() => ({ analyzeMock: vi.fn() }));
vi.mock('@/lib/pipeline', () => ({ analyze: analyzeMock }));

const { analyze } = await vi.importActual<typeof import('@/lib/pipeline')>('@/lib/pipeline');

function createStubs() {
  const gemini = vi.fn<typeof runGemini>(async () => ({ result: undefined, model: 'stub' }));
  const follow = vi.fn(async (url: string) => ({ chain: [url], finalUrl: url }));
  const age = vi.fn(async () => undefined);
  const usom = vi.fn(async () => ({ checked: false, listed: false, entries: [] }));
  const landing = vi.fn(async () => ({
    fetched: false,
    passwordFields: 0,
    cardFields: 0,
    tcknFields: 0,
    forms: [],
    obfuscatedJs: 0,
  }));
  const cert = vi.fn(async () => undefined);
  const now = () => new Date('2026-11-29T12:00:00.000Z');
  return { gemini, follow, age, usom, landing, cert, now };
}

const SAMPLE_TEXT =
  'TEBRİKLER! Bedava internet fırsatı, son 2 saat içinde kaydolun, kart bilgilerinizi girin!';

function signalIds(report: AnalysisReport): string[] {
  return report.signals.map((s) => s.id).sort();
}

describe('Kriz 3 — yedeğe düşme (pipeline)', () => {
  it('1) Gemini istisna fırlatır → rapor üretilir; skor/sinyaller kural-only ile birebir aynı', async () => {
    const failingStubs = createStubs();
    failingStubs.gemini = vi.fn(async () => {
      throw new Error('fetch failed');
    });
    const fallbackReport = await analyze(
      { text: SAMPLE_TEXT, options: { aiEnabled: true, followRedirects: false } },
      failingStubs
    );

    expect(failingStubs.gemini).toHaveBeenCalledTimes(1);
    expect(fallbackReport.ai.requested).toBe(true);
    expect(fallbackReport.ai.fallback).toBe(true);
    expect(fallbackReport.ai.failureKind).toBe('unavailable');
    expect(fallbackReport.ai.failureMessage).toBe('Yapay zekâ servisine ulaşılamadı');

    // Aynı girdinin aiEnabled:false çalıştırmasıyla birebir aynı skor ve sinyaller.
    const rulesOnlyStubs = createStubs();
    const rulesOnlyReport = await analyze(
      { text: SAMPLE_TEXT, options: { aiEnabled: false, followRedirects: false } },
      rulesOnlyStubs
    );
    expect(rulesOnlyStubs.gemini).not.toHaveBeenCalled();

    expect(fallbackReport.riskScore).toBe(rulesOnlyReport.riskScore);
    expect(fallbackReport.band).toBe(rulesOnlyReport.band);
    expect(signalIds(fallbackReport)).toEqual(signalIds(rulesOnlyReport));
  });

  it('2) Hata sınıflandırma: 429 → quota, timeout → timeout, anahtar yok → no_key, bozuk JSON → invalid_response', async () => {
    // 429 / RESOURCE_EXHAUSTED → quota
    const quotaStubs = createStubs();
    quotaStubs.gemini = vi.fn(async () => ({
      model: 'stub',
      error: '429 RESOURCE_EXHAUSTED: quota exceeded',
    }));
    const quotaReport = await analyze(
      { text: SAMPLE_TEXT, options: { aiEnabled: true, followRedirects: false } },
      quotaStubs
    );
    expect(quotaReport.ai.failureKind).toBe('quota');
    expect(quotaReport.ai.failureMessage).toBe('Yapay zekâ servisinin ücretsiz kotası doldu');

    // Zaman aşımı → timeout
    const timeoutStubs = createStubs();
    timeoutStubs.gemini = vi.fn(async () => {
      throw new Error('timeout');
    });
    const timeoutReport = await analyze(
      { text: SAMPLE_TEXT, options: { aiEnabled: true, followRedirects: false } },
      timeoutStubs
    );
    expect(timeoutReport.ai.failureKind).toBe('timeout');
    expect(timeoutReport.ai.failureMessage).toBe('Yapay zekâ servisi zamanında yanıt vermedi');

    // Anahtar yok (gerçek runGemini, stub yok; anahtar yokken ağa çıkmaz) → no_key
    vi.stubEnv('GEMINI_API_KEY', '');
    try {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- gemini stub'ı bilinçli çıkarılır
      const { gemini: _omitted, ...noKeyDeps } = createStubs();
      const noKeyReport = await analyze(
        { text: SAMPLE_TEXT, options: { aiEnabled: true, followRedirects: false } },
        noKeyDeps
      );
      expect(noKeyReport.ai.failureKind).toBe('no_key');
      expect(noKeyReport.ai.fallback).toBe(true);
      expect(noKeyReport.ai.requested).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }

    // Bozuk JSON → invalid_response
    const invalidStubs = createStubs();
    invalidStubs.gemini = vi.fn(async () => ({
      model: 'stub',
      error: 'invalid_ai_json',
    }));
    const invalidReport = await analyze(
      { text: SAMPLE_TEXT, options: { aiEnabled: true, followRedirects: false } },
      invalidStubs
    );
    expect(invalidReport.ai.failureKind).toBe('invalid_response');
    expect(invalidReport.ai.failureMessage).toBe('Yapay zekâ servisi geçersiz yanıt döndürdü');
  });

  it("3) simulateAiFailure:'outage' → Gemini mock'u hiç çağrılmaz, failureKind='simulated'", async () => {
    const stubs = createStubs();
    const report = await analyze(
      {
        text: SAMPLE_TEXT,
        options: { aiEnabled: true, followRedirects: false, simulateAiFailure: 'outage' },
      },
      stubs
    );

    expect(stubs.gemini).not.toHaveBeenCalled();
    expect(report.ai.used).toBe(false);
    expect(report.ai.requested).toBe(true);
    expect(report.ai.fallback).toBe(true);
    expect(report.ai.failureKind).toBe('simulated');
    expect(report.ai.failureMessage).toBe('Demo: yapay zekâ servisinin çöktüğü taklit edildi');
    // Rapor yine de eksiksiz üretilir.
    expect(report.analyzedText).toContain('Bedava internet');
    expect(report.band).toBeDefined();
  });

  it("3b) simulateAiFailure:'quota' → Kota dolması taklidi mesajı", async () => {
    const stubs = createStubs();
    const report = await analyze(
      {
        text: SAMPLE_TEXT,
        options: { aiEnabled: true, followRedirects: false, simulateAiFailure: 'quota' },
      },
      stubs
    );
    expect(stubs.gemini).not.toHaveBeenCalled();
    expect(report.ai.failureKind).toBe('simulated');
    expect(report.ai.failureMessage).toBe(
      'Demo: yapay zekâ servisinin ücretsiz kotasının dolduğu taklit edildi'
    );
  });

  it('4) aiEnabled:false → requested=false, fallback tanımsız, bant yok', async () => {
    const stubs = createStubs();
    const report = await analyze(
      { text: SAMPLE_TEXT, options: { aiEnabled: false, followRedirects: false } },
      stubs
    );

    expect(stubs.gemini).not.toHaveBeenCalled();
    expect(report.ai.used).toBe(false);
    expect(report.ai.requested).toBe(false);
    expect(report.ai.fallback).toBeUndefined();
    // Kullanıcı seçimi: bant yerine nötr satır görünümü.
    expect(aiFallbackView(report).kind).toBe('ai-off');
  });

  it('5) summary: yedek kullanıldığında not eklenir, aksi halde eklenmez', async () => {
    const fallbackStubs = createStubs();
    fallbackStubs.gemini = vi.fn(async () => {
      throw new Error('fetch failed');
    });
    const fallbackReport = await analyze(
      { text: SAMPLE_TEXT, options: { aiEnabled: true, followRedirects: false } },
      fallbackStubs
    );
    expect(fallbackReport.summary).toContain(
      '(Yapay zekâ analizi yapılamadı; sonuç kural tabanlı yedek analizle üretildi.)'
    );

    const okResult: AiResult = {
      ocrText: '',
      claimedBrand: '',
      tactics: [],
      visualIssues: [],
      overallAssessment: '',
      recommendations: [],
    };
    const okStubs = createStubs();
    okStubs.gemini = vi.fn(async () => ({ result: okResult, model: 'stub' }));
    const okReport = await analyze(
      { text: SAMPLE_TEXT, options: { aiEnabled: true, followRedirects: false } },
      okStubs
    );
    expect(okReport.ai.used).toBe(true);
    expect(okReport.summary).not.toContain('yedek analizle üretildi');
  });

  it('7) Kalan bütçe < 3 sn → AI çağrılmaz, timeout yedeği verilir', async () => {
    const stubs = createStubs();
    const report = await analyze(
      { text: SAMPLE_TEXT, options: { aiEnabled: true, followRedirects: false } },
      // Global bütçe 2500 ms: AI aşamasına gelindiğinde kalan süre 3 sn'nin
      // altında kalır → AI atlanır, 'timeout' yedeği verilir.
      { ...stubs, totalBudgetMs: 2500 }
    );

    expect(stubs.gemini).not.toHaveBeenCalled();
    expect(report.ai.used).toBe(false);
    expect(report.ai.fallback).toBe(true);
    expect(report.ai.failureKind).toBe('timeout');
    expect(report.ai.failureMessage).toBe('Yapay zekâ servisi zamanında yanıt vermedi');
  });
});

// ---------------------------------------------------------------------------
// 6) route.ts istek doğrulaması
// ---------------------------------------------------------------------------
import { POST } from '@/app/api/analyze/route';

function postReq(body: unknown): Request {
  return new Request('http://localhost:3000/api/analyze', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '7.7.7.7' },
    body: JSON.stringify(body),
  });
}

describe('Kriz 3 — route doğrulaması', () => {
  beforeEach(() => {
    analyzeMock.mockReset();
    analyzeMock.mockResolvedValue({ id: 'r1', riskScore: 10, band: 'low' });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("simulateAiFailure:'bozuk' → 400", async () => {
    const res = await POST(
      postReq({
        text: 'merhaba',
        options: { aiEnabled: true, followRedirects: false, simulateAiFailure: 'bozuk' },
      })
    );
    expect(res.status).toBe(400);
    const data = (await res.json()) as { error?: string };
    expect(data.error).toBe('invalid_type');
  });

  it("trustSplit:'x' → 400 (QA Q15)", async () => {
    const res = await POST(
      postReq({
        text: 'merhaba',
        options: { aiEnabled: false, followRedirects: false, trustSplit: 'x' },
      })
    );
    expect(res.status).toBe(400);
    const data = (await res.json()) as { error?: string };
    expect(data.error).toBe('invalid_type');
  });

  it("geçerli simulateAiFailure:'outage' → 200 ve sunucuya aynen iletilir", async () => {
    const res = await POST(
      postReq({
        text: 'merhaba',
        options: { aiEnabled: true, followRedirects: false, simulateAiFailure: 'outage' },
      })
    );
    expect(res.status).toBe(200);
    expect(analyzeMock).toHaveBeenCalledTimes(1);
    const arg = analyzeMock.mock.calls[0][0] as { options?: { simulateAiFailure?: string } };
    expect(arg.options?.simulateAiFailure).toBe('outage');
  });
});

// ---------------------------------------------------------------------------
// 8) Render verisi (node ortamında saf fonksiyon testleri)
// ---------------------------------------------------------------------------
describe('Kriz 3 — yedek bandı görünüm modeli (aiFallbackView)', () => {
  it('fallback:true → birebir başlık + neden + bilgi metni', () => {
    const view = aiFallbackView({
      ai: {
        used: false,
        requested: true,
        fallback: true,
        failureKind: 'quota',
        failureMessage: 'Yapay zekâ servisinin ücretsiz kotası doldu',
      },
    });
    expect(view.kind).toBe('fallback');
    if (view.kind === 'fallback') {
      expect(view.title).toBe(AI_FALLBACK_TITLE);
      expect(view.title).toBe('AI analizi yapılamadı, kural tabanlı yedek analiz kullanıldı');
      expect(view.reason).toBe('Yapay zekâ servisinin ücretsiz kotası doldu');
      expect(view.info).toContain('USOM kara listesi');
      expect(view.retryLabel).toBe('Yapay zekâ ile tekrar dene');
    }
  });

  it('requested:false → bant yok, "AI kapalı modu" satırı görünür', () => {
    const view = aiFallbackView({ ai: { used: false, requested: false } });
    expect(view.kind).toBe('ai-off');
    if (view.kind === 'ai-off') {
      expect(view.note).toContain('AI kapalı modu');
      expect(view.note).toContain('sizin seçiminiz');
    }
  });

  it('AI başarılı veya eski raporlar → görünüm yok', () => {
    expect(aiFallbackView({ ai: { used: true, requested: true } }).kind).toBe('none');
    // Geçmişteki eski kayıtlar requested alanı olmadan okunur.
    expect(aiFallbackView({ ai: { used: false } }).kind).toBe('none');
  });

  it('failureMessage yoksa failureKind üzerinden Türkçe metin türetilir', () => {
    const view = aiFallbackView({
      ai: { used: false, requested: true, fallback: true, failureKind: 'no_key' },
    });
    expect(view.kind).toBe('fallback');
    if (view.kind === 'fallback') {
      expect(view.reason).toBe('Yapay zekâ servisi yapılandırılmamış');
    }
  });
});

// ---------------------------------------------------------------------------
// Q2: ReportCard sarmalayıcı prop iletimi (render yapılamadığından sözleşme
// listesi üzerinden test edilir)
// ---------------------------------------------------------------------------
describe('Kriz 3 — QA Q2: ReportCard prop iletimi', () => {
  it('sarmalayıcı trustSplit dahil tüm prop\'ları iç bileşene iletmeli', async () => {
    const { REPORT_CARD_FORWARDED_PROPS } = await import('@/components/ReportCard');
    expect(REPORT_CARD_FORWARDED_PROPS).toContain('trustSplit');
    expect(REPORT_CARD_FORWARDED_PROPS).toContain('report');
    expect(REPORT_CARD_FORWARDED_PROPS).toContain('thresholds');
    expect(REPORT_CARD_FORWARDED_PROPS).toContain('onRetryAi');
  });

  it('trustSplit kapalıyken iki bileşen kartı gösterilmez (görünürlük kuralı)', async () => {
    // ReportCardInner'ın kullandığı saf kural: kapalı → kart render edilmez
    // (render'ın kendisi jsdom gerektirir; kural fonksiyonu test edilir).
    const { showTrustBreakdownCard } = await import('@/components/ReportCard');
    expect(showTrustBreakdownCard(false)).toBe(false);
    expect(showTrustBreakdownCard(true)).toBe(true);
    // Tanımsız = varsayılan açık (eski kayıtlar/çağrılar bozulmaz).
    expect(showTrustBreakdownCard(undefined)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Toplu analiz: CSV AI sütunu 'evet'/'hayır'/'yedek'
// ---------------------------------------------------------------------------
describe('Kriz 3 — toplu analiz CSV AI sütunu', () => {
  it('yedeğe düşen satırda AI sütunu "yedek" olur', async () => {
    const { buildResultsCsv } = await import('@/app/batch/page');
    const baseReport = {
      id: 'r1',
      createdAt: '2026-11-29T10:00:00.000Z',
      riskScore: 35,
      band: 'suspicious',
      verdictTitle: 'test',
      summary: 'test özeti',
      analyzedText: 'test',
      inputKinds: ['text'] as AnalysisReport['inputKinds'],
      urls: [],
      signals: [],
      recommendations: [],
      categoryScores: {
        domain: 0,
        redirect: 0,
        language: 0,
        sensitive_data: 0,
        visual: 0,
        metadata: 0,
        official_source: 0,
      },
      engineVersion: '1.0.0',
    };
    const rows = [
      {
        key: 'a',
        index: 0,
        display: 'satır 1',
        state: 'ok' as const,
        report: {
          ...baseReport,
          ai: { used: true, requested: true },
        } as AnalysisReport,
      },
      {
        key: 'b',
        index: 1,
        display: 'satır 2',
        state: 'ok' as const,
        report: {
          ...baseReport,
          ai: {
            used: false,
            requested: true,
            fallback: true,
            failureKind: 'unavailable' as const,
            failureMessage: 'Yapay zekâ servisine ulaşılamadı',
          },
        } as AnalysisReport,
      },
      {
        key: 'c',
        index: 2,
        display: 'satır 3',
        state: 'ok' as const,
        report: { ...baseReport, ai: { used: false, requested: false } } as AnalysisReport,
      },
    ];
    const csv = buildResultsCsv(rows as never, { suspicious: 30, high: 70 });
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0].split(';')[0]).toBe('satirNo'); // başlık
    expect(lines[1].split(';')[7]).toBe('evet');
    expect(lines[2].split(';')[7]).toBe('yedek');
    expect(lines[3].split(';')[7]).toBe('hayır');
  });
});
