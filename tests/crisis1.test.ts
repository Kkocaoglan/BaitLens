// tests/crisis1.test.ts
// Kriz 1 — zamanla değişen site: parmak izi, demo içeriği, pipeline resmi alan
// parmak izi (sinyalsiz), scanKey, geçmiş gruplama ve eski kayıt uyumluluğu.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { analyzeUrl, isUserContentUrl } from '@/lib/analyzers/url';
import { buildPageFingerprint, extractVisibleText, pageFingerprintFromLanding } from '@/lib/analyzers/landing';
import { checkUrlSafety } from '@/lib/analyzers/redirect';
import { demoContent, parseDemoParams } from '@/lib/demo/demoPage';
import { addHistory, isValidReportShape } from '@/lib/clientConfig';
import { groupHistoryByScanKey, hasChangeBetween, scanKeyOfReport } from '@/lib/history';
import { scanKeyFor } from '@/lib/compare';
import { isOwnHost } from '@/lib/config';
import { analyze } from '@/lib/pipeline';
import type { AnalysisReport, LandingInfo, Signal } from '@/lib/types';

vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(),
}));

import { lookup } from 'node:dns/promises';

const lookupMock = vi.mocked(lookup);

const BASE_SIGNAL: Signal = {
  id: 'domain.typosquat',
  category: 'domain',
  severity: 'medium',
  weight: 0.75,
  title: 'Alan adı taklidi',
  detail: 'Detay',
  source: 'rule',
};

function makeReport(overrides: Partial<AnalysisReport> = {}): AnalysisReport {
  return {
    id: 'report-1',
    createdAt: '2026-01-15T12:00:00.000Z',
    inputKinds: ['url'],
    analyzedText: '',
    riskScore: 45,
    band: 'suspicious',
    verdictTitle: 'Şüpheli içerik',
    summary: 'Özet',
    urls: [
      {
        input: 'https://ornek.com/kampanya',
        hostname: 'ornek.com',
        registrableDomain: 'ornek.com',
        tld: 'com',
        isPunycode: false,
        skeleton: 'ornek',
        redirectChain: [],
        isShortener: false,
        signals: [],
      },
    ],
    signals: [{ ...BASE_SIGNAL }],
    categoryScores: {
      domain: 45,
      redirect: 0,
      language: 0,
      sensitive_data: 0,
      visual: 0,
      metadata: 0,
      official_source: 0,
    },
    recommendations: ['Resmi kanaldan doğrulayın'],
    ai: { used: false },
    engineVersion: '1.0.0',
    ...overrides,
  };
}

describe('Kriz 1 — sayfa parmak izi', () => {
  const CLEAN_HTML =
    '<html><head><title>Kış Kampüs Festivali</title><meta name="robots" content="noindex"></head>' +
    '<body><script>eval(atob("bmV2ZXI="));</script><style>p{color:red}</style>' +
    '<h1>Kış Kampüs Festivali</h1><p>Katılım ücretsizdir. 13:00 stantlar.</p></body></html>';

  const FIXED_NOW = new Date('2026-11-29T15:00:00.000Z');

  function fingerprintFor(html: string, extra: Partial<Parameters<typeof buildPageFingerprint>[0]> = {}) {
    return buildPageFingerprint({
      url: 'https://oltadedektifi.vercel.app/demo/degisen-site',
      status: 200,
      title: 'Kış Kampüs Festivali',
      visibleText: extractVisibleText(html),
      passwordFields: 0,
      cardFields: 0,
      tcknFields: 0,
      formActions: [],
      now: FIXED_NOW,
      ...extra,
    });
  }

  it('aynı HTML → aynı hash; farklı HTML → farklı hash', () => {
    const a = fingerprintFor(CLEAN_HTML);
    const b = fingerprintFor(CLEAN_HTML);
    expect(a.contentHash).toBe(b.contentHash);
    expect(a.contentHash).toMatch(/^[0-9a-f]{16}$/);

    // Şifre alanı eklenince (görünür metin aynı kalsa bile) hash değişir.
    const withPassword = fingerprintFor(CLEAN_HTML, { passwordFields: 1 });
    expect(withPassword.contentHash).not.toBe(a.contentHash);

    // Metin değişince hash değişir.
    const withText = fingerprintFor(CLEAN_HTML + '<p>Yeni satır.</p>');
    expect(withText.contentHash).not.toBe(a.contentHash);
  });

  it('görünür metin script/style/yorum atar ve boşlukları normalize eder', () => {
    const text = extractVisibleText(CLEAN_HTML);
    expect(text).toContain('Kış Kampüs Festivali');
    expect(text).toContain('Katılım ücretsizdir');
    expect(text).not.toContain('eval');
    expect(text).not.toContain('color:red');
    expect(text).not.toMatch(/\s{2,}/);
  });

  it('textSample ilk 300 karakteri alır; formActions ve metaRefresh taşınır', () => {
    const longText = 'a'.repeat(500);
    const fp = fingerprintFor('<p>x</p>', {
      visibleText: longText,
      formActions: ['https://ornek-bank-dogrulama.invalid/topla'],
      metaRefresh: '5; url=elsewhere',
    });
    expect(fp.textSample).toHaveLength(300);
    expect(fp.formActions).toEqual(['https://ornek-bank-dogrulama.invalid/topla']);
    expect(fp.metaRefresh).toBe('5; url=elsewhere');
    expect(fp.fetchedAt).toBe(FIXED_NOW.toISOString());
    expect(fp.finalUrl).toBe('https://oltadedektifi.vercel.app/demo/degisen-site');
  });

  it('pageFingerprintFromLanding LandingInfo üzerinden parmak izi üretir', () => {
    const info: LandingInfo = {
      fetched: true,
      status: 200,
      title: 'Hesap Doğrulama',
      passwordFields: 1,
      cardFields: 1,
      tcknFields: 0,
      forms: [{ action: 'https://ornek-bank-dogrulama.invalid/topla', external: true }],
      obfuscatedJs: 0,
      visibleText: 'Hesabınız askıya alınacaktır! Şifrenizi girin.',
    };
    const fp = pageFingerprintFromLanding(info, 'https://ornek.com/dogrulama', FIXED_NOW);
    expect(fp.passwordFields).toBe(1);
    expect(fp.cardFields).toBe(1);
    expect(fp.title).toBe('Hesap Doğrulama');
    expect(fp.textSample).toContain('askıya');
  });
});

describe('Kriz 1 — demo içeriği zamanla değişir', () => {
  const BASLANGIC = 1_700_000_000_000;

  it('süre dolmadan temiz festival duyurusu, dolduktan sonra tuzak', () => {
    const sure = 20;
    const deadline = BASLANGIC + sure * 1000;

    const clean = demoContent(deadline - 1, BASLANGIC, sure);
    expect(clean.phase).toBe('clean');
    expect(clean.title).toContain('Kış Kampüs Festivali');
    expect(clean.form).toBeNull();
    expect(clean.banner).toBeUndefined();
    expect(clean.paragraphs.join(' ')).not.toContain('şifrenizi');

    const trap = demoContent(deadline, BASLANGIC, sure);
    expect(trap.phase).toBe('trap');
    expect(trap.title).toContain('Örnek Bank (kurgusal)');
    expect(trap.paragraphs.join(' ')).toContain('askıya alınacaktır');
    expect(trap.banner).toContain('EĞİTİM DEMOSU');
    expect(trap.form?.action).toBe('https://ornek-bank-dogrulama.invalid/topla');
    expect(trap.form?.fields.map((f) => f.name)).toEqual(['password', 'cardnumber', 'cvv']);
  });

  it('baslangic geçersizse temiz başlar; sure 5–600 aralığına çekilir', () => {
    expect(parseDemoParams(undefined, undefined)).toEqual({
      baslangic: expect.any(Number),
      sure: 20,
    });
    expect(parseDemoParams('abc', '9999').sure).toBe(600);
    expect(parseDemoParams('100', '0').sure).toBe(5);
    expect(parseDemoParams('100', '60').sure).toBe(60);

    // baslangic=NaN → 'now' kabul edilir → temiz faz
    const { baslangic } = parseDemoParams('abc', '20');
    expect(demoContent(baslangic, baslangic, 20).phase).toBe('clean');
  });
});

describe('Kriz 1 — resmi alanda parmak izi ama sinyal yok', () => {
  beforeEach(() => {
    lookupMock.mockReset();
    lookupMock.mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as never);
  });

  it('resmi alandaki birincil URL için fingerprint üretilir, landing/sinyal üretilmez', async () => {
    const landing = vi.fn(async () => ({
      fetched: true,
      status: 200,
      title: 'Hesap Doğrulama',
      passwordFields: 1,
      cardFields: 1,
      tcknFields: 0,
      forms: [{ action: 'https://ornek-bank-dogrulama.invalid/topla', external: true }],
      obfuscatedJs: 0,
      visibleText: 'Hesabınız askıya alınacaktır! İnternet bankacılığı şifrenizi, kart numaranızı ve CVV kodunuzu girin.',
    }));

    const report = await analyze(
      {
        url: 'https://garantibbva.com.tr/hesap',
        options: { aiEnabled: false, followRedirects: true },
      },
      {
        follow: vi.fn(async () => ({
          chain: ['https://garantibbva.com.tr/hesap'],
          finalUrl: 'https://garantibbva.com.tr/hesap',
        })),
        landing,
        domainAgeLookup: false,
        usomLookup: false,
        certLookup: false,
      }
    );

    const finding = report.urls[0];
    expect(finding?.fingerprint).toBeDefined();
    expect(finding?.fingerprint?.contentHash).toMatch(/^[0-9a-f]{16}$/);
    expect(finding?.fingerprint?.passwordFields).toBe(1);
    // Resmi alanda sayfa incelemesi sinyal üretmez (mevcut davranış korunur).
    expect(finding?.landing).toBeUndefined();
    expect(report.signals.some((s) => s.id === 'page.password_field')).toBe(false);
    expect(
      report.signals.some((s) => s.detail.includes('(hedef sayfa içeriğinde)'))
    ).toBe(false);
    // Tarama anahtarı birincil URL'den üretilir.
    expect(report.scanKey).toBe('garantibbva.com.tr/hesap');
  });

  it('kendi alanımızda parmak izi + landing + sayfa metni sinyalleri gelir, user_content sinyali gelmez', async () => {
    const landing = vi.fn(async () => ({
      fetched: true,
      status: 200,
      title: 'Örnek Bank (kurgusal) — Hesap Doğrulama',
      passwordFields: 1,
      cardFields: 1,
      tcknFields: 0,
      forms: [{ action: 'https://ornek-bank-dogrulama.invalid/topla', external: true }],
      obfuscatedJs: 0,
      visibleText:
        'Hesabınız askıya alınacaktır! Son 2 saat içinde doğrulamazsanız kartınız bloke edilecek. İnternet bankacılığı şifrenizi, kart numaranızı ve CVV kodunuzu girin.',
    }));

    const report = await analyze(
      {
        url: 'https://oltadedektifi.vercel.app/demo/degisen-site?baslangic=1&sure=10',
        options: { aiEnabled: false, followRedirects: true },
      },
      {
        follow: vi.fn(async () => ({
          chain: ['https://oltadedektifi.vercel.app/demo/degisen-site?baslangic=1&sure=10'],
          finalUrl: 'https://oltadedektifi.vercel.app/demo/degisen-site?baslangic=1&sure=10',
        })),
        landing,
        domainAgeLookup: false,
        usomLookup: false,
        certLookup: false,
      }
    );

    const finding = report.urls[0];
    expect(finding?.fingerprint).toBeDefined();
    expect(finding?.landing?.passwordFields).toBe(1);
    // Görünür metin rapora sızmaz (yalnızca pipeline kullanır).
    expect(JSON.stringify(finding?.landing)).not.toContain('visibleText');
    expect(finding?.signals.some((s) => s.id === 'page.password_field')).toBe(true);
    expect(finding?.signals.some((s) => s.id === 'page.external_form_action')).toBe(true);
    const pageTextSignal = finding?.signals.find((s) =>
      s.detail.includes('(hedef sayfa içeriğinde)')
    );
    expect(pageTextSignal).toBeDefined();
    expect(pageTextSignal?.spans).toBeUndefined();
    expect(report.signals.some((s) => s.id === 'domain.user_content_host')).toBe(false);
    // Tarama anahtarı yol+sorguyu korur.
    expect(report.scanKey).toBe(
      'oltadedektifi.vercel.app/demo/degisen-site?baslangic=1&sure=10'
    );
  });
});

describe('Kriz 1 — kendi alanlarımız kullanıcı içeriği sayılmaz', () => {
  it('oltadedektifi.vercel.app ve localhost user_content sinyali üretmez', () => {
    const finding = analyzeUrl('https://oltadedektifi.vercel.app/demo/degisen-site?baslangic=1&sure=10');
    expect(finding.signals.some((s) => s.id === 'domain.user_content_host')).toBe(false);
    expect(isUserContentUrl('https://oltadedektifi.vercel.app/x')).toBe(false);
    expect(isUserContentUrl('http://localhost:3000/demo')).toBe(false);
    // Diğer vercel.app alanları yine kullanıcı içeriğidir.
    expect(isUserContentUrl('https://baskasi.vercel.app/x')).toBe(true);
    expect(isUserContentUrl('https://sahteadedektifi.vercel.app/x')).toBe(true);
  });

  it('yeni canlı adres baitlens.vercel.app eski adresle aynı davranır', () => {
    // Demo sayfaları yeni adreste kullanıcı-içeriği sinyali ALMAMALI
    // (eski adresle birebir aynı davranış; bkz. OWN_HOSTS).
    for (const host of ['baitlens.vercel.app', 'oltadedektifi.vercel.app']) {
      expect(isOwnHost(host)).toBe(true);
      expect(isOwnHost(`www.${host}`)).toBe(true);
      expect(isOwnHost(`alt.${host}`)).toBe(true);
      expect(isUserContentUrl(`https://${host}/demo/degisen-site`)).toBe(false);
      expect(isUserContentUrl(`https://${host}/demo/guvenilir-platform`)).toBe(false);
    }
    // İki adresin demo URL'leri aynı sinyal kümesini üretir.
    for (const path of ['/demo/degisen-site', '/demo/guvenilir-platform']) {
      const yeni = analyzeUrl(`https://baitlens.vercel.app${path}`);
      const eski = analyzeUrl(`https://oltadedektifi.vercel.app${path}`);
      expect(yeni.signals.map((s) => s.id)).toEqual(eski.signals.map((s) => s.id));
      expect(yeni.signals.some((s) => s.id === 'domain.user_content_host')).toBe(false);
    }
  });

  it('kendi public alanımız SSRF korumasına takılmaz (public IP)', async () => {
    lookupMock.mockResolvedValue([{ address: '76.76.21.21', family: 4 }] as never);
    const res = await checkUrlSafety(
      'https://oltadedektifi.vercel.app/demo/degisen-site?baslangic=1&sure=10'
    );
    expect(res).toEqual({ ok: true });
  });
});

describe('Kriz 1 — scanKey üretimi', () => {
  it('küçük harf host, www yok, sondaki / yok, yol+sorgu korunur', () => {
    expect(scanKeyFor('https://www.Ornek.com/kampanya/?utm=x')).toBe('ornek.com/kampanya?utm=x');
    expect(scanKeyFor('ornek.com/sayfa/')).toBe('ornek.com/sayfa');
    expect(scanKeyFor('https://ornek.com/')).toBe('ornek.com');
    expect(scanKeyFor('https://ornek.com')).toBe('ornek.com');
    expect(
      scanKeyFor('https://oltadedektifi.vercel.app/demo/degisen-site?baslangic=1&sure=10')
    ).toBe('oltadedektifi.vercel.app/demo/degisen-site?baslangic=1&sure=10');
    expect(scanKeyFor('')).toBe('');
  });
});

describe('Kriz 1 — geçmiş gruplama ve eski kayıt uyumluluğu', () => {
  it('scanKey/fingerprint içermeyen eski rapor geçerli sayılır ve addHistory anahtar ekler', () => {
    const legacy = makeReport({ scanKey: undefined });
    const bare = { ...legacy } as Record<string, unknown>;
    delete bare.scanKey;
    expect(isValidReportShape(bare as unknown as AnalysisReport)).toBe(true);

    const stored = addHistory(legacy);
    expect(stored[0]?.scanKey).toBe('ornek.com/kampanya');
  });

  it('aynı scanKey raporları gruplanır; URL içermeyenler grup dışında kalır', () => {
    const older = makeReport({
      id: 'r2',
      createdAt: '2026-01-14T10:00:00.000Z',
      scanKey: 'ornek.com/kampanya',
    });
    const newer = makeReport({
      id: 'r1',
      createdAt: '2026-01-15T12:00:00.000Z',
      scanKey: 'ornek.com/kampanya',
      riskScore: 80,
    });
    const textOnly = makeReport({ id: 'r3', inputKinds: ['text'], urls: [] });

    const groups = groupHistoryByScanKey([newer, older, textOnly]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.scanKey).toBe('ornek.com/kampanya');
    expect(groups[0]?.reports.map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(scanKeyOfReport(textOnly)).toBe('');
  });

  it('skor VEYA parmak izi içeriği değişince Değişti rozeti koşulu doğrudur', () => {
    const withFingerprint = (report: AnalysisReport, hash: string): AnalysisReport => ({
      ...report,
      urls: [
        {
          ...report.urls[0],
          fingerprint: {
            finalUrl: 'https://ornek.com/kampanya',
            contentHash: hash,
            passwordFields: 0,
            cardFields: 0,
            tcknFields: 0,
            formActions: [],
            fetchedAt: '2026-01-15T12:00:00.000Z',
          },
        },
      ],
    });

    const prev = withFingerprint(makeReport({ riskScore: 45 }), 'aaaaaaaaaaaaaaaa');
    const sameScoreSameFp = withFingerprint(
      makeReport({ id: 'r2', riskScore: 45 }),
      'aaaaaaaaaaaaaaaa'
    );
    const sameScoreNewFp = withFingerprint(
      makeReport({ id: 'r3', riskScore: 45 }),
      'bbbbbbbbbbbbbbbb'
    );
    // Eski kayıtlarda parmak izi yok: içerik karşılaştırılamaz, skor aynıysa
    // yanlış alarm üretilmez.
    const legacySameScore = makeReport({ id: 'r5', riskScore: 45 });

    expect(hasChangeBetween(prev, sameScoreSameFp)).toBe(false);
    expect(hasChangeBetween(prev, sameScoreNewFp)).toBe(true);
    expect(hasChangeBetween(prev, legacySameScore)).toBe(false);

    const higherScore = makeReport({ id: 'r4', riskScore: 72 });
    expect(hasChangeBetween(prev, higherScore)).toBe(true);
  });
});
