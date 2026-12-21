// Veri akışı, geçmiş, bağlantı
// bütçesi, kara liste ve istek sınırı.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/analyze/route';
import { clearUsomCache } from '@/lib/analyzers/usom';
import { addHistory, clearHistory, HISTORY_STORAGE_KEY, loadHistory } from '@/lib/clientConfig';
import { diffReports, findPreviousScan } from '@/lib/compare';
import { MAX_BODY_BYTES } from '@/lib/config';
import { groupHistoryByScanKey } from '@/lib/history';
import { analyze } from '@/lib/pipeline';
import { isRedactedScanKey, redactScanKey, redactUrl } from '@/lib/privacy/minimize';
import { RATE_LIMIT_PER_MINUTE, resetRateLimits } from '@/lib/rateLimit';
import { submitAnalysis } from '@/lib/submitAnalysis';
import type { AnalysisReport, AnalyzeRequest } from '@/lib/types';

type Deps = NonNullable<Parameters<typeof analyze>[1]>;
const quietDeps: Deps = {
  follow: async (u) => ({ chain: [u], finalUrl: u }),
  age: async () => undefined,
  cert: async () => undefined,
  usom: async () => ({ checked: true, listed: false, entries: [] }),
  landing: async () => ({
    fetched: false, passwordFields: 0, cardFields: 0, tcknFields: 0, forms: [], obfuscatedJs: 0,
  }),
};
const OFF = { aiEnabled: false, followRedirects: false };
const post = (body: AnalyzeRequest) =>
  POST(new Request('http://localhost/api/analyze', { method: 'POST', body: JSON.stringify(body) }));

beforeEach(() => {
  resetRateLimits();
  clearUsomCache();
});
afterEach(() => {
  clearHistory();
  vi.unstubAllGlobals();
});

describe('veri akışı', () => {
  it('AI ve ağ kapalıyken hiç istek gönderilmez, rapor yapılmayan kontrolü söyler', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const res = await submitAnalysis({ url: 'https://ornek-deneme.xyz/a', imageBase64: 'GORSEL', options: OFF });
    const report = (await res.json()) as AnalysisReport;
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(report.signals.find((s) => s.id === 'meta.offline')?.weight).toBe(0);
    expect(report.signals.some((s) => s.id === 'threat_intel.usom_clean')).toBe(false);
  });

  it('AI kapalı, ağ açıkken EXIF gider, görsel gitmez', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () => Response.json({}));
    vi.stubGlobal('fetch', fetchSpy);
    await submitAnalysis({
      text: 'x', imageBase64: 'GORSEL', imageMime: 'image/png',
      exif: { present: true, software: 'Photoshop' },
      options: { aiEnabled: false, followRedirects: true },
    });
    const body = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body));
    expect(body.exif.software).toBe('Photoshop');
    expect(body).not.toHaveProperty('imageBase64');
    expect(body).not.toHaveProperty('imageMime');
  });

  it('API: ağ kapalıysa AI istense de dış servislere alan adı sorulmaz', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const res = await post({ url: 'https://ornek-deneme.xyz/a', options: { aiEnabled: true, followRedirects: false } });
    vi.unstubAllEnvs();
    expect(res.status).toBe(200);
    expect(fetchSpy).not.toHaveBeenCalled();
    const report = (await res.json()) as AnalysisReport;
    expect(report.signals.some((s) => s.id === 'meta.offline')).toBe(true);
  });
});

describe('istek sınırı', () => {
  it('uzunluğu bildirilmeyen büyük gövde sonuna kadar okunmadan 413 alır', async () => {
    let sent = 0;
    const chunk = new Uint8Array(1_000_000).fill(120);
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        if (sent > 50) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const res = await POST(
      new Request('http://localhost/api/analyze', { method: 'POST', body, duplex: 'half' } as RequestInit)
    );
    expect(res.status).toBe(413);
    expect(sent * chunk.length).toBeLessThan(MAX_BODY_BYTES + 3 * chunk.length);
  });

  it('kota dolunca gövde okunmadan 429 döner', async () => {
    const make = () => new Request('http://localhost/api/analyze', { method: 'POST', body: 'bozuk' });
    for (let i = 0; i < RATE_LIMIT_PER_MINUTE; i += 1) expect((await POST(make())).status).toBe(400);
    const blocked = make();
    expect((await POST(blocked)).status).toBe(429);
    expect(blocked.bodyUsed).toBe(false);
  });
});

describe('bağlantı bütçesi ve kara liste', () => {
  it('URL, metin ve QR kaynakları birlikte en fazla beş bağlantı inceletir', async () => {
    const report = await analyze(
      {
        url: 'https://a0.xyz/',
        text: [1, 2, 3, 4, 5, 6].map((i) => `https://a${i}.xyz/`).join(' '),
        qrPayloads: ['https://q1.xyz/', 'https://q2.xyz/'],
        options: OFF,
      },
      quietDeps
    );
    expect(report.urls).toHaveLength(5);
    expect(report.urls[0]?.hostname).toBe('a0.xyz');
  });

  it('yalnız son hedef listedeyse bulunur', async () => {
    const report = await analyze(
      { url: 'https://kisa.xyz/a', options: { aiEnabled: false, followRedirects: true } },
      {
        ...quietDeps,
        follow: async (u) => ({ chain: [u, 'https://kotu.top/x'], finalUrl: 'https://kotu.top/x' }),
        usom: async (target) =>
          target.hostname === 'kotu.top'
            ? { checked: true, listed: true, entries: [{ url: 'kotu.top', type: 'domain', desc: 'PH', descTitle: 'Oltalama', source: 'US', date: '', criticality: 5 }] }
            : { checked: true, listed: false, entries: [] },
      }
    );
    expect(report.signals.some((s) => s.id === 'threat_intel.usom')).toBe(true);
  });

  it('hedeflerden biri sorgulanamadıysa "listede yok" denmez', async () => {
    const report = await analyze(
      { url: 'https://kisa.xyz/a', options: { aiEnabled: false, followRedirects: true } },
      {
        ...quietDeps,
        follow: async (u) => ({ chain: [u, 'https://hedef.top/x'], finalUrl: 'https://hedef.top/x' }),
        usom: async (target) => ({ checked: target.hostname !== 'hedef.top', listed: false, entries: [] }),
      }
    );
    expect(report.signals.some((s) => s.id === 'threat_intel.usom_clean')).toBe(false);
  });
});

describe('geçmiş', () => {
  let store: Record<string, string>;
  const MARKS = ['ISARETMETIN', 'ISARETURL', 'ISARETBASLIK', 'ISARETSAYFA', 'ISARETMODEL', 'ISARETFORM'];
  const SCAN_URL = 'https://ornek-deneme.xyz/giris?kod=ISARETURL';

  beforeEach(() => {
    store = {};
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => { store[k] = v; },
        removeItem: (k: string) => { delete store[k]; },
      },
    });
  });

  async function scan(id: string, createdAt: string, contentHash: string): Promise<AnalysisReport> {
    const report = await analyze({ url: SCAN_URL, text: 'Hesabınız kapanacak ISARETMETIN', options: OFF }, quietDeps);
    report.id = id;
    report.createdAt = createdAt;
    report.urls[0]!.fingerprint = {
      finalUrl: SCAN_URL, title: 'ISARETBASLIK', contentHash, textSample: 'ISARETSAYFA',
      passwordFields: 0, cardFields: 0, tcknFields: 0,
      formActions: ['https://form.xyz/gonder?x=ISARETFORM'], fetchedAt: createdAt,
    };
    report.signals.push({
      id: 'ai.finding', category: 'language', severity: 'low', weight: 0.1, source: 'ai',
      title: 'ISARETMODEL', detail: 'ISARETMODEL', evidence: 'ISARETMODEL',
    });
    report.ai.error = 'ISARETMODEL';
    return report;
  }

  const expectClean = () => {
    const raw = store[HISTORY_STORAGE_KEY] ?? '';
    expect(raw).toContain('ornek-deneme.xyz');
    for (const mark of MARKS) expect(raw).not.toContain(mark);
  };

  it('kişisel içerik depoya yazılmaz, bellekteki rapor tam kalır', async () => {
    const stored = addHistory(await scan('r1', '2026-12-21T10:00:00.000Z', 'aaa'));
    expectClean();
    expect(stored[0]?.analyzedText).toContain('ISARETMETIN');
  });

  it('eski sürümün tam kaydı ilk okumada küçültülür', async () => {
    store[HISTORY_STORAGE_KEY] = JSON.stringify([await scan('r1', '2026-12-21T10:00:00.000Z', 'aaa')]);
    expect(loadHistory()).toHaveLength(1);
    expectClean();
  });

  it('sayfa yenilendikten sonra değişim takibi çalışır, eksik alanı değişiklik saymaz', async () => {
    addHistory(await scan('r1', '2026-12-21T10:00:00.000Z', 'aaa'));
    const saved = store[HISTORY_STORAGE_KEY]!;
    clearHistory(); // bellek boşalır; yenilenen sayfa yalnız depoyu görür
    store[HISTORY_STORAGE_KEY] = saved;

    const same = await scan('r2', '2026-12-21T11:00:00.000Z', 'aaa');
    const prev = findPreviousScan(loadHistory(), same);
    expect(prev?.minimized).toBe(true);
    expect(diffReports(prev!, same).changes).toEqual([]);

    const changed = await scan('r3', '2026-12-21T12:00:00.000Z', 'bbb');
    expect(diffReports(prev!, changed).changes.map((c) => c.field)).toEqual(['contentHash']);
    expect(groupHistoryByScanKey(addHistory(changed))).toHaveLength(1);
  });

  it('anahtar ve adres: sorgu ve kişiye özel yol çıkar, sıradan yol kalır', () => {
    expect(redactScanKey('ornek.com/kampanya')).toBe('ornek.com/kampanya');
    const redacted = redactScanKey('ornek.com/a?tc=1');
    expect(redacted).toMatch(/^ornek\.com\/a\?#[0-9a-f]{8}$/);
    expect(redactScanKey(redacted)).toBe(redacted);
    expect(isRedactedScanKey(redacted)).toBe(true);
    expect(redactScanKey('ornek.com/a?tc=2')).not.toBe(redacted);
    expect(redactScanKey('ornek.com/u/ali@ornek.com')).toMatch(/^ornek\.com\?#/);
    expect(redactUrl('https://u:p@ornek.com/sifirla/12345678901?x=1#y')).toBe('https://ornek.com/');
  });
});
