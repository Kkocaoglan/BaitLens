// tests/k9.test.ts
// P-K9 (toplu analiz CSV): parseLinkCsv ayrıştırıcı, runBatch yeniden deneme/
// duraklatma mantığı ve yapay zekâ kota koruması kuralları.
import { describe, expect, it, vi } from 'vitest';
import {
  buildSampleLinkCsv,
  parseLinkCsv,
  looksLikeUrl,
} from '@/lib/csvImport';
import {
  AI_BATCH_FREE_LIMIT,
  BatchHttpError,
  aiEnabledForIndex,
  isAiRateError,
  isRetryableFailure,
  runBatch,
  type BatchEvent,
} from '@/lib/batchRunner';
import { LIMITS } from '@/lib/config';

function makeSleep(calls: number[] = []) {
  return async (ms: number) => {
    calls.push(ms);
  };
}

describe('parseLinkCsv — temel ayrıştırma', () => {
  it('başlıklı CSV: url/text/id sütunlarını eşler, hadHeader=true', () => {
    const csv = 'url,text,id\nhttps://a.com,merhaba,1\nhttps://b.com,dünya,2';
    const res = parseLinkCsv(csv);
    expect(res.hadHeader).toBe(true);
    expect(res.delimiter).toBe(',');
    expect(res.items).toEqual([
      { row: 2, url: 'https://a.com', text: 'merhaba', id: '1' },
      { row: 3, url: 'https://b.com', text: 'dünya', id: '2' },
    ]);
    expect(res.errors).toEqual([]);
  });

  it('başlıksız CSV: ilk sütun URL benziyorsa url olur', () => {
    const res = parseLinkCsv('https://a.com/kampanya\nhttps://b.com');
    expect(res.hadHeader).toBe(false);
    expect(res.items).toHaveLength(2);
    expect(res.items[0].url).toBe('https://a.com/kampanya');
    expect(res.items[0].text).toBeUndefined();
  });

  it('başlıksız CSV: URL benzemeyen ilk sütun metin kabul edilir', () => {
    const res = parseLinkCsv('PTT Kargo: 9,90 TL ödeyin\nYarın toplantı var');
    expect(res.items[0].text).toBe('PTT Kargo: 9,90 TL ödeyin');
    expect(res.items[0].url).toBeUndefined();
  });

  it('başlıksız CSV: ikinci sütun metin olarak alınır', () => {
    const res = parseLinkCsv('https://a.com,merhaba dünya');
    expect(res.items[0]).toEqual({ row: 1, url: 'https://a.com', text: 'merhaba dünya' });
  });

  it('noktalı virgül ayracı otomatik seçilir', () => {
    const res = parseLinkCsv('url;text\nhttps://a.com;merhaba');
    expect(res.delimiter).toBe(';');
    expect(res.items[0].url).toBe('https://a.com');
    expect(res.items[0].text).toBe('merhaba');
  });

  it('sekme ayracı otomatik seçilir', () => {
    const res = parseLinkCsv('url\ttext\nhttps://a.com\tmerhaba');
    expect(res.delimiter).toBe('\t');
    expect(res.items[0].text).toBe('merhaba');
  });

  it('Türkçe başlıklar tanınır (Bağlantı, Metin, Sıra)', () => {
    const res = parseLinkCsv('Bağlantı;Metin;Sıra\nhttps://a.com;merhaba;7');
    expect(res.hadHeader).toBe(true);
    expect(res.items[0]).toEqual({ row: 2, url: 'https://a.com', text: 'merhaba', id: '7' });
  });

  it('BOM atlanır', () => {
    const res = parseLinkCsv('﻿url\nhttps://a.com');
    expect(res.hadHeader).toBe(true);
    expect(res.items).toHaveLength(1);
  });

  it('CRLF satır sonları desteklenir', () => {
    const res = parseLinkCsv('url\r\nhttps://a.com\r\nhttps://b.com\r\n');
    expect(res.items).toHaveLength(2);
    expect(res.items[1].row).toBe(3);
  });

  it('RFC 4180: tırnaklı alan içinde virgül korunur', () => {
    const res = parseLinkCsv('url,text\nhttps://a.com,"merhaba, dünya"');
    expect(res.items[0].text).toBe('merhaba, dünya');
  });

  it('RFC 4180: çift tırnak kaçışı ("" → ")', () => {
    const res = parseLinkCsv('text\n"sayın ""müşterimiz"""');
    expect(res.items[0].text).toBe('sayın "müşterimiz"');
  });

  it('RFC 4180: tırnaklı alan içinde yeni satır tek öğe sayılır', () => {
    const csv = 'url,text\nhttps://a.com,"birinci satır\nikinci satır"\nhttps://b.com,x';
    const res = parseLinkCsv(csv);
    expect(res.items).toHaveLength(2);
    expect(res.items[0].text).toBe('birinci satır\nikinci satır');
    expect(res.items[1].row).toBe(4); // fiziksel satır numarası korunur
  });
});

describe('parseLinkCsv — hata ve sınır yönetimi', () => {
  it('boş satırlar atlanır', () => {
    const res = parseLinkCsv('url\nhttps://a.com\n\n   \nhttps://b.com\n');
    expect(res.items).toHaveLength(2);
    expect(res.errors).toEqual([]);
  });

  it('başlıklı modda URL olmayan hücre satır hatası olur, iş durmaz', () => {
    const res = parseLinkCsv('url\nhttps://a.com\nnot-a-url\nhttps://b.com');
    expect(res.items).toHaveLength(2);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0].row).toBe(3);
    expect(res.errors[0].message).toContain('geçerli bir URL değil');
  });

  it('URL’si de metni de olmayan satır hataya düşer', () => {
    const res = parseLinkCsv('url,text,id\n,,x\nhttps://a.com,merhaba,1');
    expect(res.items).toHaveLength(1);
    expect(res.errors[0].row).toBe(2);
    expect(res.errors[0].message).toContain('URL veya metin gerekli');
  });

  it('yinelenen URL’ler tekilleştirilir ve sayısı bildirilir', () => {
    const res = parseLinkCsv('url\nhttps://a.com\nhttps://a.com\nhttps://A.com');
    expect(res.items).toHaveLength(1);
    expect(res.duplicatesSkipped).toBe(2);
  });

  it(`tam ${LIMITS.batchMaxItems} benzersiz bağlantı kabul edilir`, () => {
    const rows = ['url'];
    for (let i = 1; i <= LIMITS.batchMaxItems; i += 1) {
      rows.push(`https://ornek-${i}.com`);
    }
    const res = parseLinkCsv(rows.join('\n'));
    expect(res.items).toHaveLength(50);
  });

  it('51 benzersiz bağlantı hata fırlatır ve analiz başlamaz', () => {
    const rows = ['url'];
    for (let i = 1; i <= 51; i += 1) {
      rows.push(`https://ornek-${i}.com`);
    }
    expect(() => parseLinkCsv(rows.join('\n'))).toThrowError(
      'CSV en fazla 50 bağlantı içerebilir (dosyada 51 var).'
    );
  });

  it('1 MB üstü dosya hata fırlatır', () => {
    const big = 'x'.repeat(1024 * 1024 + 1);
    expect(() => parseLinkCsv(big)).toThrowError('CSV dosyası en fazla 1 MB olabilir.');
  });

  it('looksLikeUrl yalnızca http(s):// veya www. ile başlayanları onaylar', () => {
    expect(looksLikeUrl('https://a.com')).toBe(true);
    expect(looksLikeUrl('http://a.com')).toBe(true);
    expect(looksLikeUrl('www.a.com')).toBe(true);
    expect(looksLikeUrl('bit.ly/abc')).toBe(false);
    expect(looksLikeUrl('merhaba dünya')).toBe(false);
  });

  it('örnek CSV 50 benzersiz satır üretir ve kendi ayrıştırıcısından geçer', () => {
    const csv = buildSampleLinkCsv();
    const res = parseLinkCsv(csv);
    expect(res.hadHeader).toBe(true);
    expect(res.items).toHaveLength(50);
    expect(res.errors).toEqual([]);
    expect(res.duplicatesSkipped).toBe(0);
    // Meşru ve oltalama örnekleri karışık olmalı
    const phishy = res.items.filter(
      (it) => it.text?.includes('ödeyin') || it.text?.includes('şifrenizi') || it.text?.includes('Şifrenizi') || it.text?.includes('T.C. kimlik')
    );
    expect(phishy.length).toBeGreaterThan(0);
    const legit = res.items.filter((it) => it.url?.includes('turkiye.gov.tr'));
    expect(legit.length).toBeGreaterThan(0);
  });
});

describe('runBatch — yeniden deneme ve geri çekilme', () => {
  it('429 sonrası yeniden dener ve başarıya ulaşır (1 sn geri çekilme)', async () => {
    const sleeps: number[] = [];
    let calls = 0;
    const result = await runBatch(
      ['a'],
      async () => {
        calls += 1;
        if (calls === 1) throw new BatchHttpError('Kota aşıldı', 429);
        return 'ok';
      },
      { sleep: makeSleep(sleeps), delayMs: 0 }
    );
    expect(result.outcomes[0].status).toBe('ok');
    expect(result.outcomes[0].attempts).toBe(2);
    expect(sleeps).toContain(1000);
  });

  it('üstel geri çekilme: 1 sn, 2 sn, 4 sn', async () => {
    const sleeps: number[] = [];
    const result = await runBatch(
      ['a'],
      async () => {
        throw new BatchHttpError('Sunucu hatası', 503);
      },
      { sleep: makeSleep(sleeps), delayMs: 0 }
    );
    expect(result.outcomes[0].status).toBe('error');
    expect(sleeps).toEqual([1000, 2000, 4000]);
    expect(result.outcomes[0].attempts).toBe(4); // 1 ilk + 3 yeniden deneme
  });

  it('3 başarısız denemeden sonra öğe hata olur ve iş DEVAM eder', async () => {
    const processed: string[] = [];
    const result = await runBatch(
      ['kötü', 'iyi'],
      async (item) => {
        processed.push(item);
        if (item === 'kötü') throw new BatchHttpError('Ağ hatası');
        return `sonuç:${item}`;
      },
      { sleep: makeSleep(), delayMs: 0 }
    );
    expect(result.outcomes[0].status).toBe('error');
    expect(result.outcomes[1]).toEqual({ index: 1, status: 'ok', value: 'sonuç:iyi', attempts: 1 });
    // 'kötü' 3 yeniden denemeyle toplam 4 kez çağrılır; sonra 'iyi' işlenir
    expect(processed).toEqual(['kötü', 'kötü', 'kötü', 'kötü', 'iyi']);
    expect(result.stopped).toBe(false);
  });

  it('400 yeniden denenmez (attempts=1)', async () => {
    const sleeps: number[] = [];
    const result = await runBatch(
      ['a'],
      async () => {
        throw new BatchHttpError('Geçersiz istek', 400);
      },
      { sleep: makeSleep(sleeps), delayMs: 0 }
    );
    expect(result.outcomes[0].status).toBe('error');
    expect(result.outcomes[0].attempts).toBe(1);
    expect(sleeps).toEqual([]);
  });

  it('Retry-After başlığı varsa geri çekilme süresi ona göre ayarlanır', async () => {
    const sleeps: number[] = [];
    await runBatch(
      ['a'],
      async () => {
        throw new BatchHttpError('Çok istek', 429, 7500);
      },
      { sleep: makeSleep(sleeps), delayMs: 0 }
    );
    expect(sleeps).toEqual([7500, 7500, 7500]);
  });

  it('istekler arası delayMs beklenir', async () => {
    const sleeps: number[] = [];
    await runBatch(
      ['a', 'b', 'c'],
      async () => 'ok',
      { sleep: makeSleep(sleeps), delayMs: 400 }
    );
    expect(sleeps).toEqual([400, 400]);
  });
});

describe('runBatch — duraklatma ve iptal', () => {
  it('ardışık 5 hata sonrası duraklar, devam edilince kaldığı yerden sürer', async () => {
    const sleeps: number[] = [];
    const events: BatchEvent<string>[] = [];
    let gateResolve: (() => void) | null = null;
    const pauseGate = () =>
      new Promise<void>((resolve) => {
        gateResolve = resolve;
      });

    const runPromise = runBatch(
      ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
      async (item) => {
        if (item === 'h6') return 'tamam';
        throw new BatchHttpError('Ağ hatası');
      },
      {
        sleep: makeSleep(sleeps),
        delayMs: 0,
        pauseGate,
        onEvent: (e) => events.push(e),
      }
    );

    await vi.waitFor(() => expect(gateResolve).not.toBeNull());
    expect(events.some((e) => e.type === 'paused')).toBe(true);

    gateResolve!();
    const result = await runPromise;
    expect(result.outcomes).toHaveLength(6);
    expect(result.outcomes[5]).toEqual({ index: 5, status: 'ok', value: 'tamam', attempts: 1 });
    expect(result.stopped).toBe(false);
  });

  it('iptal edilince kalan öğeler işlenmez ve stopped=true döner', async () => {
    const controller = new AbortController();
    const processed: string[] = [];
    const result = await runBatch(
      ['a', 'b', 'c', 'd'],
      async (item, _index, signal) => {
        processed.push(item);
        if (item === 'b') controller.abort();
        if (signal.aborted) throw new DOMException('durduruldu', 'AbortError');
        return 'ok';
      },
      { signal: controller.signal, sleep: makeSleep(), delayMs: 0 }
    );
    expect(result.stopped).toBe(true);
    expect(processed).toEqual(['a', 'b']);
  });
});

describe('runBatch — olay akışı', () => {
  it('item-start, item-ok ve progress olaylarını sırayla yayar', async () => {
    const events: BatchEvent<string>[] = [];
    await runBatch(
      ['a', 'b'],
      async () => 'değer',
      { sleep: makeSleep(), delayMs: 0, onEvent: (e) => events.push(e) }
    );
    expect(events.map((e) => e.type)).toEqual([
      'item-start',
      'item-ok',
      'progress',
      'item-start',
      'item-ok',
      'progress',
    ]);
    expect(events[1]).toMatchObject({ index: 0, value: 'değer', attempts: 1 });
    expect(events[2]).toMatchObject({ done: 1, total: 2 });
  });
});

describe('yapay zekâ kota koruması (P-K9)', () => {
  it('isRetryableFailure: 429/5xx/ağ hatası yeniden denenebilir, 400 denemez', () => {
    expect(isRetryableFailure(undefined)).toBe(true); // ağ hatası
    expect(isRetryableFailure(429)).toBe(true);
    expect(isRetryableFailure(500)).toBe(true);
    expect(isRetryableFailure(503)).toBe(true);
    expect(isRetryableFailure(408)).toBe(true);
    expect(isRetryableFailure(400)).toBe(false);
    expect(isRetryableFailure(404)).toBe(false);
  });

  it('isAiRateError: rate/429 içerir, diğer hatalar içermez', () => {
    expect(isAiRateError('rate limit exceeded')).toBe(true);
    expect(isAiRateError('API hatası: 429 RESOURCE_EXHAUSTED')).toBe(true);
    expect(isAiRateError('RESOURCE_EXHAUSTED: 429 kota aşıldı')).toBe(true);
    expect(isAiRateError('kimlik doğrulama başarısız')).toBe(false);
    expect(isAiRateError(undefined)).toBe(false);
    expect(isAiRateError('')).toBe(false);
  });

  it('aiEnabledForIndex: ilk 10 öğe AI’lı, sonrası kapalı', () => {
    const base = { aiEnabled: true, useAiEverywhere: false, aiDisabledByRate: false };
    expect(aiEnabledForIndex(0, base)).toBe(true);
    expect(aiEnabledForIndex(AI_BATCH_FREE_LIMIT - 1, base)).toBe(true);
    expect(aiEnabledForIndex(AI_BATCH_FREE_LIMIT, base)).toBe(false);
    expect(aiEnabledForIndex(49, base)).toBe(false);
  });

  it('aiEnabledForIndex: “Tümünde yapay zekâ kullan” anahtarı sınırı kaldırır', () => {
    const opts = { aiEnabled: true, useAiEverywhere: true, aiDisabledByRate: false };
    expect(aiEnabledForIndex(0, opts)).toBe(true);
    expect(aiEnabledForIndex(30, opts)).toBe(true);
  });

  it('aiEnabledForIndex: kullanıcı ayarı kapalıysa hiçbir öğede AI kullanılmaz', () => {
    const opts = { aiEnabled: false, useAiEverywhere: true, aiDisabledByRate: false };
    expect(aiEnabledForIndex(0, opts)).toBe(false);
  });

  it('aiEnabledForIndex: kota hatası sonrası tüm öğelerde AI kapalıdır', () => {
    const opts = { aiEnabled: true, useAiEverywhere: true, aiDisabledByRate: true };
    expect(aiEnabledForIndex(0, opts)).toBe(false);
    expect(aiEnabledForIndex(20, opts)).toBe(false);
  });
});

describe('duraklamışken durdurma', () => {
  it('"Durdur" beklemeyi bitirir', async () => {
    const controller = new AbortController();
    let paused = false;
    const run = runBatch(
      ['a', 'b', 'c', 'd', 'e', 'f'],
      async () => {
        throw new BatchHttpError('kalıcı', 400);
      },
      {
        signal: controller.signal,
        sleep: async () => {},
        pauseGate: () => new Promise<void>(() => {}), // "Devam" hiç basılmaz
        onEvent: (e) => {
          if (e.type === 'paused') paused = true;
        },
      }
    );
    await vi.waitFor(() => expect(paused).toBe(true));
    controller.abort();
    const result = await run;
    expect(result.stopped).toBe(true);
    expect(result.outcomes).toHaveLength(5);
  });

  it('CSV: sırası gelmeyen satır hata yazılmaz', async () => {
    const { buildResultsCsv } = await import('@/app/batch/page');
    const row = { key: 'k', display: 'x', inputUrl: 'https://ornek7.com' };
    const csv = buildResultsCsv(
      [
        { ...row, index: 0, state: 'pending' },
        { ...row, index: 1, state: 'error', error: 'Ağ hatası' },
      ] as never,
      { suspicious: 30, high: 70 }
    );
    const [, waiting, failed] = csv.split(/\r?\n/);
    expect(waiting).toContain('incelenmedi');
    expect(waiting).not.toContain('hata');
    expect(failed).toMatch(/hata.*Ağ hatası/);
  });
});
