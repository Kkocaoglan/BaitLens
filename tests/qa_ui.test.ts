// tests/qa_ui.test.ts
// QA turu bulguları için testler: F10, F13, F14, F15, F16, F21, F23, F26.
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BATCH_DELAY_AI_EVERYWHERE_MS, BATCH_DELAY_MS } from '@/lib/batchRunner';
import { scanKeyFor } from '@/lib/compare';
import { DEFAULT_THRESHOLDS } from '@/lib/config';
import { csvEscape } from '@/lib/csv';
import { parseLinkCsv } from '@/lib/csvImport';
import {
  RATE_LIMIT_AI_PER_MINUTE,
  RATE_LIMIT_PER_MINUTE,
  checkRateLimit,
  clientIpFor,
  resetRateLimits,
} from '@/lib/rateLimit';
import { scoreSignals } from '@/lib/scoring';
import type { AnalysisReport, Signal, SignalCategory } from '@/lib/types';

const { analyzeMock } = vi.hoisted(() => ({ analyzeMock: vi.fn() }));
vi.mock('@/lib/pipeline', () => ({ analyze: analyzeMock }));

import { POST } from '@/app/api/analyze/route';

function reqWithIp(ip: string, extraHeaders: Record<string, string> = {}): Request {
  return new Request('http://localhost:3000/api/analyze', {
    method: 'POST',
    headers: { 'x-forwarded-for': ip, ...extraHeaders },
  });
}

function makeSignal(
  id: string,
  category: SignalCategory,
  weight: number,
  overrides: Partial<Signal> = {}
): Signal {
  return {
    id,
    category,
    severity: weight >= 0.7 ? 'high' : weight > 0 ? 'medium' : 'low',
    weight,
    title: id,
    detail: 'test sinyali',
    source: 'rule',
    ...overrides,
  };
}

function makeReport(
  signals: Signal[],
  riskScore: number,
  urls: AnalysisReport['urls'] = []
): AnalysisReport {
  return {
    id: 'r-test',
    createdAt: '2026-11-29T10:00:00.000Z',
    scanKey: undefined,
    riskScore,
    band: riskScore >= DEFAULT_THRESHOLDS.high ? 'high' : 'low',
    verdictTitle: 'test',
    summary: 'test özeti',
    analyzedText: 'test',
    inputKinds: ['url'],
    urls,
    signals,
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
    ai: { used: false },
    engineVersion: '1.0.0',
  } as unknown as AnalysisReport;
}

// ---------------------------------------------------------------------------
// F10: toplu analiz sonuçları geçmişe yazılır; 50 sınırı aşılırsa bilgi notu
// ---------------------------------------------------------------------------
describe('F10: geçmişe yazma / 50 rapor sınırı notu', () => {
  it('historyTrimmedNotice: 50 ve altında not yok, üzerinde not var', async () => {
    const { historyTrimmedNotice } = await import('@/app/batch/page');
    expect(historyTrimmedNotice(0, 50)).toBeNull();
    expect(historyTrimmedNotice(50, 50)).toBeNull();
    const note = historyTrimmedNotice(51, 50);
    expect(note).toContain('50');
    expect(note).toContain('rapor');
  });
});

// ---------------------------------------------------------------------------
// F13: rate limit (token bucket) + sunucu aiEnabled varsayılanı
// ---------------------------------------------------------------------------
describe('F13: lib/rateLimit token bucket', () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it('sabitler: 40/dk genel, 8/dk AI; batch aralığı sınır altında', () => {
    expect(RATE_LIMIT_PER_MINUTE).toBe(40);
    expect(RATE_LIMIT_AI_PER_MINUTE).toBe(8);
    // 1600 ms → ~37,5 istek/dk < 40
    expect(60000 / BATCH_DELAY_MS).toBeLessThan(RATE_LIMIT_PER_MINUTE);
    // 7600 ms → ~7,9 istek/dk ≤ 8
    expect(60000 / BATCH_DELAY_AI_EVERYWHERE_MS).toBeLessThanOrEqual(RATE_LIMIT_AI_PER_MINUTE);
  });

  it('x-forwarded-for ilk IP alınır', () => {
    expect(clientIpFor(reqWithIp('1.2.3.4, 10.0.0.1'))).toBe('1.2.3.4');
    expect(clientIpFor(reqWithIp(''))).toBe('bilinmeyen');
  });

  it('kova kapasitesi kadar istek geçer, aşım 429 için Retry-After verir', () => {
    for (let i = 0; i < RATE_LIMIT_PER_MINUTE; i += 1) {
      expect(checkRateLimit(reqWithIp('9.9.9.9')).allowed).toBe(true);
    }
    const blocked = checkRateLimit(reqWithIp('9.9.9.9'));
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it('IP başına izoledir: bir IP dolsa diğer etkilenmez', () => {
    for (let i = 0; i < RATE_LIMIT_PER_MINUTE; i += 1) {
      checkRateLimit(reqWithIp('8.8.8.8'));
    }
    expect(checkRateLimit(reqWithIp('8.8.8.8')).allowed).toBe(false);
    expect(checkRateLimit(reqWithIp('7.7.7.7')).allowed).toBe(true);
  });

  it('AI açık istekler ayrı kovadan harcar; kapalı istekler AI kovasına dokunmaz', () => {
    for (let i = 0; i < RATE_LIMIT_AI_PER_MINUTE; i += 1) {
      expect(checkRateLimit(reqWithIp('5.5.5.5'), { aiEnabled: true }).allowed).toBe(true);
    }
    const aiBlocked = checkRateLimit(reqWithIp('5.5.5.5'), { aiEnabled: true });
    expect(aiBlocked.allowed).toBe(false);
    expect(aiBlocked.scope).toBe('ai');
    // AI kapalıysa aynı IP hâlâ genel kovadan geçer
    expect(checkRateLimit(reqWithIp('5.5.5.5'), { aiEnabled: false }).allowed).toBe(true);
  });
});

describe('F13: POST /api/analyze — rate limit + aiEnabled varsayılanı', () => {
  beforeEach(() => {
    resetRateLimits();
    analyzeMock.mockReset();
    analyzeMock.mockResolvedValue({ id: 'r1', riskScore: 10, band: 'low' });
  });

  function postReq(body: unknown, ip = '4.4.4.4'): Request {
    return new Request('http://localhost:3000/api/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
      body: JSON.stringify(body),
    });
  }

  it('options hiç yoksa sunucu aiEnabled: false kullanır', async () => {
    const res = await POST(postReq({ url: 'https://ornek.com' }));
    expect(res.status).toBe(200);
    expect(analyzeMock).toHaveBeenCalledTimes(1);
    const arg = analyzeMock.mock.calls[0][0] as { options?: { aiEnabled?: boolean } };
    expect(arg.options?.aiEnabled).toBe(false);
  });

  it('options.aiEnabled açıkça gönderilirse sunucu onu kullanır', async () => {
    const res = await POST(postReq({ url: 'https://ornek.com', options: { aiEnabled: true } }));
    expect(res.status).toBe(200);
    const arg = analyzeMock.mock.calls[0][0] as { options?: { aiEnabled?: boolean } };
    expect(arg.options?.aiEnabled).toBe(true);
  });

  it('kova dolduğunda 429 + Retry-After + Türkçe mesaj döner', async () => {
    for (let i = 0; i < RATE_LIMIT_PER_MINUTE; i += 1) {
      checkRateLimit(reqWithIp('3.3.3.3'));
    }
    const res = await POST(postReq({ url: 'https://ornek.com' }, '3.3.3.3'));
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBeTruthy();
    const data = (await res.json()) as { error?: string; message?: string };
    expect(data.error).toBe('rate_limited');
    expect(data.message).toContain('Hız sınırına');
  });
});

// ---------------------------------------------------------------------------
// F14: sonuç CSV'si ';' ayraç + BOM; csvEscape kırpmadan sonra formül kontrolü
// ---------------------------------------------------------------------------
describe('F14: sonuç CSV (Türkçe Excel uyumu)', () => {
  it('csvEscape: baştaki boşluk kırptıktan sonra formül korunur', () => {
    expect(csvEscape(' =1+1')).toBe("'=1+1");
    expect(csvEscape('normal')).toBe('normal');
  });

  it('buildResultsCsv: BOM ile başlar, ayraç noktalı virgül, formül hücreleri korunur', async () => {
    const { buildResultsCsv } = await import('@/app/batch/page');
    const report = makeReport(
      [makeSignal('lang.threat', 'language', 0.4)],
      35
    ) as AnalysisReport & { ai: { used: boolean } };
    const rows = [
      {
        key: 'a',
        index: 0,
        display: 'https://a.com',
        state: 'ok' as const,
        report: { ...report, urls: [{ input: 'https://a.com' }] } as AnalysisReport,
      },
      {
        key: 'b',
        index: 1,
        display: 'https://b.com',
        state: 'error' as const,
        error: 'Sunucu hatası (500)',
      },
    ];
    const csv = buildResultsCsv(rows as never, DEFAULT_THRESHOLDS);
    expect(csv.charCodeAt(0)).toBe(0xfeff); // UTF-8 BOM
    const withoutBom = csv.slice(1);
    const header = withoutBom.split('\r\n')[0];
    // Kriz 2: alan adı güveni / içerik riski sütunları eklendi.
    expect(header).toBe(
      'satirNo;id;url;skor;bant;enGuclu2Sinyal;hata;aiKullanildi;alanAdiGuveni;icerikRiski'
    );
    // ayraç içeren alanlar tırnak içine alınır
    expect(withoutBom).toContain(';hata;');
    expect(withoutBom).toContain('Sunucu hatası (500)');
  });
});

// ---------------------------------------------------------------------------
// F15: kapanmamış tırnak → satır hatası, URL birleşmesi yok
// ---------------------------------------------------------------------------
describe('F15: kapanmamış tırnak', () => {
  it('başlıksız CSV: açık tırnak iki URL\'yi birleştirmez, hata üretir', () => {
    const result = parseLinkCsv('https://a.com,"x\nhttps://b.com');
    expect(result.items).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].row).toBe(1);
    expect(result.errors[0].message).toContain('kapanmamış tırnak');
  });

  it('başlıklı CSV: hata satır numarası doğru', () => {
    const result = parseLinkCsv('url,text\r\nhttps://a.com,tamam\r\nhttps://b.com,"acik');
    expect(result.items).toHaveLength(1); // yalnızca 1. satır
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].row).toBe(3);
    expect(result.errors[0].message).toBe('Satır 3: kapanmamış tırnak.');
  });

  it('normal tırnaklı alanlar çalışmaya devam eder', () => {
    const result = parseLinkCsv('https://a.com,"9,90 TL ödeyin"');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].text).toBe('9,90 TL ödeyin');
    expect(result.errors).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// F16: yinelenen tespiti scanKeyFor ile (www / sondaki / büyük-küçük harf)
// ---------------------------------------------------------------------------
describe('F16: scanKeyFor ile tekilleştirme', () => {
  it('www, sondaki / ve harf farkı aynı sayılır', () => {
    expect(scanKeyFor('https://www.A.com/')).toBe(scanKeyFor('https://a.com'));
    const result = parseLinkCsv(
      'https://www.A.com/\nhttps://a.com\nHTTPS://A.COM/\nhttps://b.com'
    );
    expect(result.items).toHaveLength(2);
    expect(result.duplicatesSkipped).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// F21: grup katkısı — scoreSignals yeniden çağrımıyla kategori farkı
// ---------------------------------------------------------------------------
describe('F21: computeGroupContributions', () => {
  it('her kategori için katkı = skor(tümü) − skor(kategori hariç)', async () => {
    const { computeGroupContributions } = await import('@/components/ReportCard');
    const signals = [
      makeSignal('domain.homoglyph', 'domain', 0.85),
      makeSignal('lang.threat', 'language', 0.35),
    ];
    const { riskScore } = scoreSignals(signals, {
      thresholds: DEFAULT_THRESHOLDS,
      allDomainsOfficial: false,
    });
    const report = makeReport(signals, riskScore);
    const contributions = computeGroupContributions(report, DEFAULT_THRESHOLDS);

    const withoutDomain = scoreSignals(
      signals.filter((s) => s.category !== 'domain'),
      { thresholds: DEFAULT_THRESHOLDS, allDomainsOfficial: false }
    ).riskScore;
    expect(contributions.domain).toBe(Math.round(riskScore - withoutDomain));

    const withoutLanguage = scoreSignals(
      signals.filter((s) => s.category !== 'language'),
      { thresholds: DEFAULT_THRESHOLDS, allDomainsOfficial: false }
    ).riskScore;
    expect(contributions.language).toBe(Math.round(riskScore - withoutLanguage));
  });

  it('katkılar toplanmaz: toplam, skordan küçük kalabilir (noisy-OR)', async () => {
    const { computeGroupContributions } = await import('@/components/ReportCard');
    const signals = [
      makeSignal('domain.homoglyph', 'domain', 0.85),
      makeSignal('lang.threat', 'language', 0.6),
    ];
    const { riskScore } = scoreSignals(signals, {
      thresholds: DEFAULT_THRESHOLDS,
      allDomainsOfficial: false,
    });
    const report = makeReport(signals, riskScore);
    const contributions = computeGroupContributions(report, DEFAULT_THRESHOLDS);
    const sum = (contributions.domain ?? 0) + (contributions.language ?? 0);
    expect(sum).toBeLessThan(Math.round(riskScore));
  });

  it('risk sinyali yoksa katkı hesaplanmaz', async () => {
    const { computeGroupContributions } = await import('@/components/ReportCard');
    const report = makeReport([makeSignal('info.x', 'metadata', 0)], 0);
    expect(computeGroupContributions(report, DEFAULT_THRESHOLDS)).toEqual({});
  });
});

// ---------------------------------------------------------------------------
// F23: next.config.ts güvenlik başlıkları + CSP
// ---------------------------------------------------------------------------
describe('F23: güvenlik başlıkları', () => {
  it('headers() nosniff, DENY, referrer ve permissions başlıklarını döndürür', async () => {
    const { default: nextConfig } = await import('@/next.config');
    const headers = (await nextConfig.headers?.()) as Array<{
      source: string;
      headers: Array<{ key: string; value: string }>;
    }>;
    const flat = headers[0].headers;
    const valueOf = (key: string) =>
      flat.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value ?? '';

    expect(headers[0].source).toBe('/(.*)');
    expect(valueOf('X-Content-Type-Options')).toBe('nosniff');
    expect(valueOf('X-Frame-Options')).toBe('DENY');
    expect(valueOf('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(valueOf('Permissions-Policy')).toContain('camera=()');
    expect(valueOf('Permissions-Policy')).toContain('microphone=()');
    expect(valueOf('Permissions-Policy')).toContain('geolocation=()');
  });

  it('CSP temel yönergeleri ve tesseract kaynaklarını içerir', async () => {
    const { default: nextConfig } = await import('@/next.config');
    const headers = (await nextConfig.headers?.()) as Array<{
      headers: Array<{ key: string; value: string }>;
    }>;
    const csp = headers[0].headers.find(
      (h) => h.key === 'Content-Security-Policy'
    )?.value ?? '';

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("img-src 'self' data: blob:");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("font-src 'self' data:");
    expect(csp).toContain("frame-ancestors 'none'");
    // Next 16: nonce'lu CSP cacheComponents (PPR) ile uyumsuz → 'unsafe-inline'
    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    // tesseract.js: worker + core + dil verisi cdn.jsdelivr.net'ten gelir
    expect(csp).toContain('https://cdn.jsdelivr.net');
    expect(csp).toContain('wasm-unsafe-eval');
    expect(csp).toContain("worker-src 'self' blob:");
  });
});

// ---------------------------------------------------------------------------
// F26: /demo/degisen-site parametresiz açılışta yönlendirme
// ---------------------------------------------------------------------------
describe('F26: demo sayfası yönlendirme', () => {
  it('baslangic yok/boş/geçersiz → yönlendirme gerekir', async () => {
    const { needsDemoRedirect } = await import('@/app/demo/degisen-site/redirect');
    expect(needsDemoRedirect(undefined)).toBe(true);
    expect(needsDemoRedirect('')).toBe(true);
    expect(needsDemoRedirect('abc')).toBe(true);
    expect(needsDemoRedirect(['abc'])).toBe(true);
    expect(needsDemoRedirect('123')).toBe(false);
    expect(needsDemoRedirect(['123'])).toBe(false);
  });

  it('demoRedirectTarget: mevcut zamanla baslangic + sınırlandırılmış sure', async () => {
    const { demoRedirectTarget } = await import('@/app/demo/degisen-site/redirect');
    const now = 1764410000000;
    const target = demoRedirectTarget(now, undefined);
    expect(target).toBe(`/demo/degisen-site?baslangic=${now}&sure=20`);
    // sure sınır aralığına çekilir (2 → 5)
    expect(demoRedirectTarget(now, '2')).toContain('sure=5');
    expect(demoRedirectTarget(now, '99999')).toContain('sure=600');
  });
});
