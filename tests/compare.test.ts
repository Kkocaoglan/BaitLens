// tests/compare.test.ts
import { describe, expect, it } from 'vitest';
import type {
  AnalysisReport,
  PageFingerprint,
  Signal,
  UrlFinding,
} from '@/lib/types';
import {
  diffReports,
  findPreviousScan,
  formatElapsed,
  formatStamp,
  primaryScanKey,
  scanKeyFor,
  scansForKey,
} from '@/lib/compare';

function makeFingerprint(
  overrides: Partial<PageFingerprint> = {},
): PageFingerprint {
  return {
    finalUrl: 'https://ornek-site.com/giris',
    status: 200,
    title: 'Örnek Site',
    contentHash: 'hash-clean-1',
    passwordFields: 0,
    cardFields: 0,
    tcknFields: 0,
    formActions: [],
    fetchedAt: '2026-11-29T10:00:00.000Z',
    ...overrides,
  };
}

function makeUrlFinding(overrides: Partial<UrlFinding> = {}): UrlFinding {
  return {
    input: 'https://www.ornek-site.com/giris',
    finalUrl: 'https://ornek-site.com/giris',
    hostname: 'ornek-site.com',
    registrableDomain: 'ornek-site.com',
    tld: 'com',
    isPunycode: false,
    skeleton: 'ornek-site',
    redirectChain: [],
    isShortener: false,
    signals: [],
    usom: { checked: true, listed: false, entries: [] },
    fingerprint: makeFingerprint(),
    ...overrides,
  };
}

function makeSignal(overrides: Partial<Signal> = {}): Signal {
  return {
    id: 'sig',
    category: 'domain',
    severity: 'medium',
    weight: 10,
    title: 'Sinyal',
    detail: 'Detay',
    source: 'rule',
    ...overrides,
  };
}

function makeReport(overrides: Partial<AnalysisReport> = {}): AnalysisReport {
  return {
    id: 'scan-1',
    createdAt: '2026-11-29T10:00:00.000Z',
    inputKinds: ['url'],
    analyzedText: '',
    riskScore: 10,
    band: 'low',
    verdictTitle: 'Düşük risk',
    summary: 'Özet',
    signals: [],
    urls: [makeUrlFinding()],
    categoryScores: {
      domain: 0,
      redirect: 0,
      language: 0,
      sensitive_data: 0,
      visual: 0,
      metadata: 0,
      official_source: 0,
    },
    recommendations: [],
    ai: { used: false },
    engineVersion: 'test',
    ...overrides,
  };
}

describe('scanKeyFor', () => {
  it('strips scheme and leading www., lowercases host', () => {
    expect(scanKeyFor('HTTP://WWW.Ornek.COM/Giris')).toBe('ornek.com/Giris');
  });

  it('adds https:// when scheme is missing (scheme never enters the key)', () => {
    expect(scanKeyFor('www.banka.com.tr/giris')).toBe('banka.com.tr/giris');
  });

  it('drops default ports and keeps non-default ports', () => {
    expect(scanKeyFor('https://example.com:443/panel')).toBe(
      'example.com/panel',
    );
    expect(scanKeyFor('http://example.com:80/panel')).toBe(
      'example.com/panel',
    );
    expect(scanKeyFor('https://example.com:8443/panel')).toBe(
      'example.com:8443/panel',
    );
  });

  it('drops trailing slash on path and collapses root slash to empty', () => {
    expect(scanKeyFor('https://example.com/')).toBe('example.com');
    expect(scanKeyFor('https://example.com/login/')).toBe(
      'example.com/login',
    );
  });

  it('sorts query parameters and drops hash fragment', () => {
    expect(
      scanKeyFor('  https://example.com/arama?z=2&a=9&a=1#bolum  '),
    ).toBe('example.com/arama?a=1&a=9&z=2');
  });

  it('returns trimmed lowercase raw string for invalid URLs', () => {
    expect(scanKeyFor('   Gecersiz Adres   ')).toBe('gecersiz adres');
    expect(scanKeyFor('mailto:Destek@Ornek.COM')).toBe(
      'mailto:destek@ornek.com',
    );
    expect(scanKeyFor('   ')).toBe('');
  });
});

describe('primaryScanKey, findPreviousScan, and scansForKey', () => {
  it('uses report.scanKey when present and falls back to urls[0].input', () => {
    const withKey = makeReport({ scanKey: 'ozel.com' });
    const withoutKey = makeReport({
      urls: [makeUrlFinding({ input: 'www.ozel.com/' })],
    });
    const noUrls = makeReport({ urls: [] });

    expect(primaryScanKey(withKey)).toBe('ozel.com');
    expect(primaryScanKey(withoutKey)).toBe('ozel.com');
    expect(primaryScanKey(noUrls)).toBeUndefined();
  });

  it('findPreviousScan picks most recent earlier same-key report', () => {
    const older = makeReport({
      id: 'scan-old',
      createdAt: '2026-11-29T09:00:00.000Z',
    });
    const recent = makeReport({
      id: 'scan-recent',
      createdAt: '2026-11-29T09:30:00.000Z',
      urls: [makeUrlFinding({ input: 'ornek-site.com/giris/' })],
    });
    const otherSite = makeReport({
      id: 'scan-other',
      createdAt: '2026-11-29T09:45:00.000Z',
      urls: [makeUrlFinding({ input: 'https://baska-site.com' })],
    });
    const future = makeReport({
      id: 'scan-future',
      createdAt: '2026-11-29T11:00:00.000Z',
    });
    const current = makeReport({
      id: 'scan-current',
      createdAt: '2026-11-29T10:00:00.000Z',
    });

    const picked = findPreviousScan(
      [older, future, otherSite, current, recent],
      current,
    );
    expect(picked?.id).toBe('scan-recent');
  });

  it('findPreviousScan returns undefined when no earlier matching scan exists', () => {
    const current = makeReport({
      id: 'scan-1',
      createdAt: '2026-11-29T10:00:00.000Z',
    });
    const later = makeReport({
      id: 'scan-2',
      createdAt: '2026-11-29T12:00:00.000Z',
    });

    expect(findPreviousScan([current, later], current)).toBeUndefined();
  });

  it('scansForKey returns matching reports sorted oldest to newest', () => {
    const r3 = makeReport({
      id: 's3',
      createdAt: '2026-11-29T12:00:00.000Z',
    });
    const r1 = makeReport({
      id: 's1',
      createdAt: '2026-11-29T08:00:00.000Z',
    });
    const r2 = makeReport({
      id: 's2',
      createdAt: '2026-11-29T10:00:00.000Z',
    });
    const other = makeReport({
      id: 'other',
      createdAt: '2026-11-29T09:00:00.000Z',
      urls: [makeUrlFinding({ input: 'https://farkli.com' })],
    });

    const list = scansForKey([r3, other, r1, r2], 'ornek-site.com/giris');
    expect(list.map((item) => item.id)).toEqual(['s1', 's2', 's3']);
  });
});

describe('diffReports', () => {
  it('flags clean to phishing transition as danger with expected changes and headline', () => {
    const prevSample = 'Kampanya duyurusu: puanlarınız biriktirildi, katalog yakında yayınlanacak.';
    const currSample =
      'Hesabınız doğrulanamadı! Son 15 dakika içinde kart numaranızı ve SMS doğrulama kodunuzu ' +
      'girin; aksi halde hesabınız kapatılacak ve tüm bakiyeniz yakılacak.';
    const prev = makeReport({
      id: 'prev',
      createdAt: '2026-11-29T10:00:00.000Z',
      riskScore: 10,
      band: 'low',
      urls: [
        makeUrlFinding({
          fingerprint: makeFingerprint({
            title: 'Bilgilendirme Sayfası',
            contentHash: 'hash-clean',
            passwordFields: 0,
            textSample: prevSample,
          }),
        }),
      ],
    });

    const curr = makeReport({
      id: 'curr',
      createdAt: '2026-11-29T10:05:00.000Z',
      riskScore: 85,
      band: 'high',
      urls: [
        makeUrlFinding({
          fingerprint: makeFingerprint({
            title: 'Hesap Doğrulama Girişi',
            contentHash: 'hash-phish',
            passwordFields: 1,
            textSample: currSample,
          }),
        }),
      ],
    });

    const diff = diffReports(prev, curr);

    expect(diff.level).toBe('danger');
    expect(diff.contentChanged).toBe(true);
    expect(diff.riskDirection).toBe('up');
    expect(diff.elapsedMs).toBe(300_000);
    expect(diff.headline).toBe(
      'Dikkat: Bu bağlantı önceki taramadan bu yana oltalama tuzağına dönüşmüş olabilir.',
    );

    expect(diff.changes).toEqual(
      expect.arrayContaining([
        {
          field: 'riskScore',
          label: 'Risk skoru',
          before: '10',
          after: '85',
          severity: 'danger',
        },
        {
          field: 'band',
          label: 'Risk bandı',
          before: 'Düşük',
          after: 'Yüksek',
          severity: 'danger',
        },
        {
          field: 'title',
          label: 'Sayfa başlığı',
          before: 'Bilgilendirme Sayfası',
          after: 'Hesap Doğrulama Girişi',
          severity: 'warning',
        },
        {
          field: 'contentHash',
          label: 'Sayfa içeriği',
          // QA2 (Q16): yer tutucu yerine gerçek metin örneği — ilk 80 karakter,
          // gerekirse '…' ile kısaltılmış.
          before: prevSample,
          after: `${currSample.slice(0, 80)}…`,
          severity: 'warning',
        },
        {
          field: 'passwordFields',
          label: 'Şifre alanı',
          before: '0',
          after: '1',
          severity: 'danger',
        },
      ]),
    );
  });

  it('returns level none and no changes for identical reports', () => {
    const prev = makeReport({
      id: 'a',
      createdAt: '2026-11-29T10:00:00.000Z',
    });
    const curr = makeReport({
      id: 'b',
      createdAt: '2026-11-29T10:10:00.000Z',
    });

    const diff = diffReports(prev, curr);
    expect(diff.level).toBe('none');
    expect(diff.contentChanged).toBe(false);
    expect(diff.riskDirection).toBe('same');
    expect(diff.changes).toEqual([]);
    expect(diff.headline).toBe(
      'Önceki taramaya göre anlamlı bir değişiklik yok.',
    );
  });

  it('returns warning risk headline for +6 risk-only change with same content', () => {
    const prev = makeReport({
      id: 'a',
      createdAt: '2026-11-29T10:00:00.000Z',
      riskScore: 10,
      band: 'low',
    });
    const curr = makeReport({
      id: 'b',
      createdAt: '2026-11-29T10:02:00.000Z',
      riskScore: 16,
      band: 'low',
    });

    const diff = diffReports(prev, curr);
    expect(diff.level).toBe('warning');
    expect(diff.contentChanged).toBe(false);
    expect(diff.riskDirection).toBe('up');
    expect(diff.headline).toBe(
      'Risk değerlendirmesi önceki taramaya göre değişti.',
    );
    expect(diff.changes).toEqual([
      {
        field: 'riskScore',
        label: 'Risk skoru',
        before: '10',
        after: '16',
        severity: 'info',
      },
    ]);
  });

  it('returns warning content headline when content changes without danger escalation', () => {
    const prev = makeReport({
      id: 'a',
      createdAt: '2026-11-29T10:00:00.000Z',
      riskScore: 10,
      band: 'low',
      urls: [
        makeUrlFinding({
          fingerprint: makeFingerprint({ contentHash: 'v1' }),
        }),
      ],
    });
    const curr = makeReport({
      id: 'b',
      createdAt: '2026-11-29T10:01:00.000Z',
      riskScore: 10,
      band: 'low',
      urls: [
        makeUrlFinding({
          fingerprint: makeFingerprint({ contentHash: 'v2' }),
        }),
      ],
    });

    const diff = diffReports(prev, curr);
    expect(diff.level).toBe('warning');
    expect(diff.contentChanged).toBe(true);
    expect(diff.headline).toBe('Sayfa içeriği önceki taramaya göre değişti.');
  });

  it('flags USOM transition from not listed to listed as danger', () => {
    const prev = makeReport({
      id: 'a',
      createdAt: '2026-11-29T10:00:00.000Z',
      urls: [makeUrlFinding({ usom: { checked: true, listed: false, entries: [] } })],
    });
    const curr = makeReport({
      id: 'b',
      createdAt: '2026-11-29T10:05:00.000Z',
      urls: [makeUrlFinding({ usom: { checked: true, listed: true, entries: [] } })],
    });

    const diff = diffReports(prev, curr);
    expect(diff.level).toBe('danger');
    expect(diff.changes).toContainEqual({
      field: 'usom',
      label: 'USOM',
      before: 'Listede değil',
      after: 'Kara listede',
      severity: 'danger',
    });
  });

  it('detects card, tckn fields and new external form target', () => {
    const prev = makeReport({
      id: 'a',
      createdAt: '2026-11-29T10:00:00.000Z',
      urls: [
        makeUrlFinding({
          fingerprint: makeFingerprint({
            cardFields: 0,
            tcknFields: 0,
            formActions: ['/giris'],
          }),
        }),
      ],
    });
    const curr = makeReport({
      id: 'b',
      createdAt: '2026-11-29T10:05:00.000Z',
      urls: [
        makeUrlFinding({
          fingerprint: makeFingerprint({
            cardFields: 1,
            tcknFields: 1,
            formActions: ['/giris', 'https://toplayici.example.net/post'],
          }),
        }),
      ],
    });

    const diff = diffReports(prev, curr);
    expect(diff.level).toBe('danger');
    expect(diff.changes).toEqual(
      expect.arrayContaining([
        {
          field: 'cardFields',
          label: 'Kart alanı',
          before: '0',
          after: '1',
          severity: 'danger',
        },
        {
          field: 'tcknFields',
          label: 'TC kimlik alanı',
          before: '0',
          after: '1',
          severity: 'danger',
        },
        {
          field: 'formActions',
          label: 'Form hedefleri',
          before: '/giris',
          after: '/giris, https://toplayici.example.net/post',
          severity: 'warning',
        },
      ]),
    );
  });

  it('tracks added and removed signals only for weight > 0', () => {
    const prev = makeReport({
      id: 'a',
      createdAt: '2026-11-29T10:00:00.000Z',
      signals: [
        makeSignal({ id: 'sig-old', title: 'Eski bulgu', weight: 10 }),
        makeSignal({ id: 'sig-zero', title: 'Bilgi sinyali', weight: 0 }),
      ],
    });
    const curr = makeReport({
      id: 'b',
      createdAt: '2026-11-29T10:01:00.000Z',
      signals: [
        makeSignal({ id: 'sig-new', title: 'Yeni şifre formu', weight: 25 }),
        makeSignal({ id: 'sig-zero-new', title: 'Ağırlıksız sinyal', weight: 0 }),
      ],
    });

    const diff = diffReports(prev, curr);
    expect(diff.addedSignals).toEqual([
      { id: 'sig-new', title: 'Yeni şifre formu' },
    ]);
    expect(diff.removedSignals).toEqual([
      { id: 'sig-old', title: 'Eski bulgu' },
    ]);
  });
});

describe('entegrasyon: geçmiş + yeni rapor', () => {
  it('addHistory çıktısı (en yeni önce) verildiğinde doğru önceki tarama ve diff seviyesi bulunur', () => {
    // 1) İlk tarama: temiz festival sayfası (addHistory boş geçmişe ekler →
    //    dizi [ilkTarama] olur; önceki tarama yoktur).
    const first = makeReport({
      id: 'scan-first',
      createdAt: '2026-11-29T10:00:00.000Z',
      riskScore: 8,
      urls: [
        makeUrlFinding({
          input: 'https://oltadedektifi.vercel.app/demo/degisen-site?baslangic=1&sure=10',
          fingerprint: makeFingerprint({
            title: 'Kış Kampüs Festivali',
            contentHash: 'hash-festival',
            passwordFields: 0,
          }),
        }),
      ],
    });
    const historyAfterFirst = [first];
    expect(findPreviousScan(historyAfterFirst, first)).toBeUndefined();
    expect(primaryScanKey(first)).toBe(
      'oltadedektifi.vercel.app/demo/degisen-site?baslangic=1&sure=10',
    );

    // 2) İkinci tarama: aynı anahtar, tuzak fazı (addHistory sonrası geçmiş
    //    [ikinci, ilk] sırasındadır). Önceki tarama 'scan-first' olmalı ve diff
    //    danger seviyesinde dönmeli.
    const second = makeReport({
      id: 'scan-second',
      createdAt: '2026-11-29T10:00:20.000Z',
      riskScore: 82,
      band: 'high',
      urls: [
        makeUrlFinding({
          input: 'https://oltadedektifi.vercel.app/demo/degisen-site?baslangic=1&sure=10',
          fingerprint: makeFingerprint({
            title: 'Örnek Bank (kurgusal) — Hesap Doğrulama',
            contentHash: 'hash-trap',
            passwordFields: 1,
          }),
        }),
      ],
    });
    const historyAfterSecond = [second, first];

    const prev = findPreviousScan(historyAfterSecond, second);
    expect(prev?.id).toBe('scan-first');

    const diff = diffReports(prev!, second);
    expect(diff.level).toBe('danger');
    expect(diff.riskDirection).toBe('up');
    expect(diff.elapsedMs).toBe(20_000);
    expect(diff.contentChanged).toBe(true);
    expect(scansForKey(historyAfterSecond, primaryScanKey(second)!).map((r) => r.id)).toEqual([
      'scan-first',
      'scan-second',
    ]);
  });
});

describe('formatElapsed and formatStamp', () => {
  it('formats elapsed durations in Turkish across seconds, minutes, hours, and days', () => {
    expect(formatElapsed(12_000)).toBe('12 sn');
    expect(formatElapsed(185_000)).toBe('3 dk 05 sn');
    expect(formatElapsed((2 * 3600 + 4 * 60) * 1000)).toBe('2 sa 4 dk');
    expect(formatElapsed(3 * 86_400 * 1000)).toBe('3 gün');
  });

  it('formats ISO timestamps in gg.aa.yyyy SS:dd:ss local time', () => {
    const localIso = new Date(2026, 4, 7, 9, 5, 3).toISOString();
    expect(formatStamp(localIso)).toBe('07.05.2026 09:05:03');
  });
});
