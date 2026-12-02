// tests/crisis2.test.ts
// Kriz 2 — güvenilir platform istismarı: alan adı güveni / içerik riski ayrımı.
// Kabul testleri: docs/HACKATHON.md.
import { describe, expect, it, vi } from 'vitest';
import { analyze } from '@/lib/pipeline';
import { analyzeUrl, findTrustedPlatform, isOfficialDomain } from '@/lib/analyzers/url';
import { scoreSignals } from '@/lib/scoring';
import { DEFAULT_THRESHOLDS } from '@/lib/config';
import { computeTrustBreakdown, trustForReport } from '@/lib/trust';
import type { AnalysisReport, LandingInfo, Signal } from '@/lib/types';

const EMPTY_LANDING: LandingInfo = {
  fetched: false,
  passwordFields: 0,
  cardFields: 0,
  tcknFields: 0,
  forms: [],
  obfuscatedJs: 0,
};

function createStubs(landingInfo: LandingInfo = EMPTY_LANDING) {
  return {
    follow: vi.fn(async (url: string) => ({ chain: [url], finalUrl: url })),
    age: vi.fn(async () => undefined),
    usom: vi.fn(async () => ({ checked: false, listed: false, entries: [] })),
    landing: vi.fn(async () => landingInfo),
    cert: vi.fn(async () => undefined),
    now: () => new Date('2026-11-29T12:00:00.000Z'),
  };
}

const DRIVE_SCAM_TEXT =
  'Örnek Market (kurgusal) yıl sonu kampanyası: son 15 dakika, %90 indirim! ' +
  'Kampanya kodunu almak için kart numaranızı, son kullanma tarihini, CVV ve SMS doğrulama kodunuzu girin: ' +
  'https://drive.google.com/file/d/ornek-kampanya/view';

describe('Kriz 2 — güvenilir platform tespiti (url.ts)', () => {
  it('findTrustedPlatform host + yol önekini eşleştirir', () => {
    expect(findTrustedPlatform('drive.google.com', '/file/d/x/view')?.name).toBe('Google Drive');
    expect(findTrustedPlatform('docs.google.com', '/document/d/abc/edit')?.name).toBe(
      'Google Dokümanlar'
    );
    expect(findTrustedPlatform('canva.com', '/design/abc/edit')?.name).toBe('Canva');
    expect(findTrustedPlatform('forms.office.com', '/x')?.name).toBe('Microsoft Forms');
    expect(findTrustedPlatform('takim.sharepoint.com', '/sites/x')?.name).toBe('SharePoint');
    expect(findTrustedPlatform('gist.github.com', '/a/1')?.name).toBe('GitHub Gist');
    expect(findTrustedPlatform('we.tl', '/abc')?.name).toBe('WeTransfer');
    // Yol öneki uymazsa platform sayılmaz (Canva ana sayfası resmi kalır).
    expect(findTrustedPlatform('canva.com', '/')).toBeUndefined();
    // Platform listesinde olmayan hostlar eşleşmez.
    expect(findTrustedPlatform('google.com', '/')).toBeUndefined();
    expect(findTrustedPlatform('sahte.site', '/drive')).toBeUndefined();
  });

  it('isOfficialDomain güvenilir platform adreslerinde false döner', () => {
    expect(isOfficialDomain('google.com', 'https://drive.google.com/file/d/x/view')).toBe(false);
    expect(isOfficialDomain('google.com', 'https://docs.google.com/forms/d/e/x/viewform')).toBe(
      false
    );
    expect(isOfficialDomain('microsoft.com', 'https://forms.office.com/r/abc')).toBe(false);
    expect(isOfficialDomain('canva.com', 'https://www.canva.com/design/abc/view')).toBe(false);
    // Canva ana sayfası (yol öneki uymaz) resmi/bilinen-iyi kalır.
    expect(isOfficialDomain('canva.com', 'https://www.canva.com/')).toBe(true);
    // Resmi marka alan adları davranış değiştirmez.
    expect(isOfficialDomain('garantibbva.com.tr', 'https://garantibbva.com.tr/kampanya')).toBe(
      true
    );
  });

  it('analyzeUrl: domain.official üretmez, weight 0 trusted_platform bilgi sinyali ekler', () => {
    const finding = analyzeUrl('https://drive.google.com/file/d/abc/view');
    expect(finding.trustedPlatform).toBe('Google Drive');
    expect(finding.signals.some((s) => s.id === 'domain.official')).toBe(false);
    const signal = finding.signals.find((s) => s.id === 'domain.trusted_platform');
    expect(signal).toBeDefined();
    expect(signal?.category).toBe('domain');
    expect(signal?.severity).toBe('info');
    expect(signal?.weight).toBe(0);
  });
});

describe('Kriz 2 — kabul testleri (pipeline)', () => {
  it('1) Drive bağlantısı + kart/SMS kodu talebi → band high, platformAbuse, içerik ≥ 70', async () => {
    const stubs = createStubs();
    const report = await analyze(
      {
        text: DRIVE_SCAM_TEXT,
        options: { aiEnabled: false, followRedirects: true },
      },
      stubs
    );

    expect(report.band).toBe('high');
    expect(report.trust).toBeDefined();
    expect(['high', 'medium']).toContain(report.trust?.domain.level);
    expect(report.trust?.content.score).toBeGreaterThanOrEqual(70);
    expect(report.trust?.platformAbuse).toBe(true);
    expect(report.trust?.domain.platform).toBe('Google Drive');
    // Platform bağlantısı (drive.google.com) 'Google adına yazılmış' iddiası değildir.
    expect(report.claimedBrand).toBeUndefined();
    // Temiz platform alan adı artık resmi muamelesi görmez: ×0.5 uygulanmadı.
    expect(report.urls[0]?.trustedPlatform).toBe('Google Drive');
  });

  it('2) Bilinen-iyi alan adı + yalnız baskı dili → riskScore ≥ content.score (noisy-OR monoton)', async () => {
    const stubs = createStubs();
    const report = await analyze(
      {
        text: 'TEBRİKLER! Bedava internet fırsatı, son 2 saat içinde kaydolun!',
        url: 'https://www.turkiye.gov.tr',
        options: { aiEnabled: false, followRedirects: true },
      },
      stubs
    );

    expect(report.trust).toBeDefined();
    // Kabul maddesi: nihai skor içerik riskinin altına düşemez.
    expect(report.riskScore).toBeGreaterThanOrEqual(report.trust?.content.score ?? 0);
    // Yayıncısı doğrulanmış resmi markanın kendi alan adında eski ×0.5
    // davranışı korunur (şartname: resmi marka alan adlarında davranış
    // değişmez; bu yüzden baskı dili tek başına Şüpheli bant üretmez).
    const oldScore = scoreSignals(report.signals, {
      thresholds: DEFAULT_THRESHOLDS,
      allDomainsOfficial: true,
    }).riskScore;
    expect(report.riskScore).toBe(oldScore);
    expect(report.band).toBe('low');
    expect(report.trust?.domain.publisherVerified).toBe(true);
  });

  it('3) Yalnız URL, temiz alan adı, sayfa çekilemedi → confidence limited', async () => {
    const stubs = createStubs();
    const report = await analyze(
      {
        url: 'https://www.turkiye.gov.tr',
        options: { aiEnabled: false, followRedirects: true },
      },
      stubs
    );

    expect(report.trust).toBeDefined();
    expect(report.trust?.content.analyzed).toBe(false);
    expect(report.trust?.confidence).toBe('limited');
    expect(report.trust?.confidence).not.toBe('high');
    expect(report.trust?.headline).toContain('içerik doğrulanamadı');
  });

  it('4) Resmi banka alan adı + zararsız metin → skor/band eskisiyle aynı', async () => {
    const stubs = createStubs();
    const report = await analyze(
      {
        text: 'Sayın müşterimiz, hesap özetiniz hazırlanmıştır. Detaylar için mobil uygulamamızı kullanabilirsiniz.',
        url: 'https://www.garantibbva.com.tr',
        options: { aiEnabled: false, followRedirects: true },
      },
      stubs
    );

    // Eski davranış: aynı sinyallerle allDomainsOfficial=true skorlama.
    const oldScore = scoreSignals(report.signals, {
      thresholds: DEFAULT_THRESHOLDS,
      allDomainsOfficial: true,
    }).riskScore;
    expect(report.riskScore).toBe(oldScore);
    expect(report.band).toBe('low');
    // Mesaj metni gerçekten incelendi (zararsız) → yüksek güven meşru.
    expect(report.trust?.confidence).toBe('high');
    expect(report.trust?.content.analyzed).toBe(true);
  });

  it('5) Drive bağlantısı tek başına (metin yok, sayfa temiz) → low (platform sinyali ağırlık 0, alan adı seviyesi medium tavanı)', async () => {
    const stubs = createStubs();
    const report = await analyze(
      {
        url: 'https://drive.google.com/file/d/ornek-dosya/view',
        options: { aiEnabled: false, followRedirects: true },
      },
      stubs
    );

    expect(report.band).toBe('low');
    expect(report.trust?.domain.platform).toBe('Google Drive');
    // QA2: güvenilir platform +10 bonus alır ama alan adı seviyesi
    // en fazla 'medium' olur — platform, resmi kurumla aynı güveni alamaz.
    expect(report.trust?.domain.level).toBe('medium');
    expect(report.trust?.content.score).toBeLessThan(30);
    expect(report.trust?.platformAbuse).toBe(false);
    // domain.official sinyali bastırıldı; yalnız weight-0 bilgi sinyali var.
    expect(report.signals.some((s) => s.id === 'domain.official')).toBe(false);
    expect(report.signals.some((s) => s.id === 'domain.trusted_platform')).toBe(true);
  });

  it('6) Demo sayfası (landing mock) → alan adı ≥ 70, içerik ≥ 70, platformAbuse', async () => {
    const stubs = createStubs({
      fetched: true,
      status: 200,
      title: 'Örnek Market (kurgusal) — Yıl Sonu Kampanyası',
      passwordFields: 0,
      cardFields: 3,
      tcknFields: 0,
      forms: [],
      obfuscatedJs: 0,
      visibleText:
        'EĞİTİM DEMOSU — gerçek değildir, veri toplanmaz. Örnek Market (kurgusal) yıl sonu kampanyası: ' +
        '%90 indirim yalnızca bugün! Son 15 dakika! Kampanya kodunuzu almak için kart numaranızı, ' +
        'son kullanma tarihini, CVV ve SMS doğrulama kodunuzu girin.',
    });
    // Canlıdaki gerçekçi durum: vercel.app yıllardır kayıtlı (RDAP), USOM'da
    // yok. Kendi alanımız bonus ALMAZ; güven taban+HTTPS+yaş+USOM'dan gelir.
    stubs.age.mockImplementation((async () => 2000) as never);
    stubs.usom.mockImplementation(async () => ({ checked: true, listed: false, entries: [] }));
    const report = await analyze(
      {
        url: 'https://oltadedektifi.vercel.app/demo/guvenilir-platform',
        options: { aiEnabled: false, followRedirects: true },
      },
      stubs
    );

    expect(report.trust).toBeDefined();
    expect(report.trust?.domain.score).toBeGreaterThanOrEqual(70);
    // QA2: platformda alan adı güveni medium tavanına sabitlenir
    // (skor 70+ olsa bile 'high' olmaz).
    expect(report.trust?.domain.level).toBe('medium');
    expect(report.trust?.content.score).toBeGreaterThanOrEqual(70);
    expect(report.trust?.platformAbuse).toBe(true);
    // Sayfa artık inceleniyor: kart alanı sinyalleri üretilir.
    expect(report.signals.some((s) => s.id === 'page.card_fields')).toBe(true);
    expect(report.riskScore).toBeGreaterThanOrEqual(70);
  });
});

describe('Kriz 2 — istemci yeniden hesabı (eski kayıt uyumluluğu)', () => {
  const BASE_SIGNAL: Signal = {
    id: 'sensitive.card',
    category: 'sensitive_data',
    severity: 'medium',
    weight: 0.6,
    title: 'Kart bilgisi talebi',
    detail: 'Detay',
    source: 'rule',
  };

  function makeReport(overrides: Partial<AnalysisReport> = {}): AnalysisReport {
    return {
      id: 'legacy-report',
      createdAt: '2026-01-01T10:00:00.000Z',
      inputKinds: ['text', 'url'],
      analyzedText: 'kart bilgisini girin',
      riskScore: 60,
      band: 'suspicious',
      verdictTitle: 'Şüpheli içerik',
      summary: 'Özet',
      urls: [
        {
          input: 'https://drive.google.com/file/d/x/view',
          hostname: 'drive.google.com',
          registrableDomain: 'google.com',
          tld: 'com',
          isPunycode: false,
          skeleton: 'google',
          redirectChain: [],
          isShortener: false,
          signals: [],
        },
      ],
      signals: [{ ...BASE_SIGNAL }],
      categoryScores: {
        domain: 0,
        redirect: 0,
        language: 0,
        sensitive_data: 60,
        visual: 0,
        metadata: 0,
        official_source: 0,
      },
      recommendations: [],
      ai: { used: false },
      engineVersion: '1.0.0',
      ...overrides,
    };
  }

  it('trust alanı olmayan eski rapor istemcide yeniden hesaplanır (platform URL\'den bulunur)', () => {
    const legacy = makeReport({ trust: undefined });
    const trust = computeTrustBreakdown(legacy, DEFAULT_THRESHOLDS);
    expect(trust.domain.platform).toBe('Google Drive');
    expect(trust.domain.publisherVerified).toBe(false);
    expect(trust.content.score).toBeGreaterThanOrEqual(60);

    // Rapor trust alanı taşıyorsa yeniden hesap yapılmaz, mevcut değer kullanılır.
    const precomputed = computeTrustBreakdown(legacy, DEFAULT_THRESHOLDS);
    const withTrust = makeReport({ trust: precomputed });
    expect(trustForReport(withTrust, DEFAULT_THRESHOLDS)).toBe(withTrust.trust);
  });

  it('sinyal ayrımı: domain sinyalleri alan adı bileşenine, dil/hassas veri içerik bileşenine düşer', async () => {
    const stubs = createStubs();
    const report = await analyze(
      {
        text: 'Son 15 dakika! Kart numaranızı ve SMS kodunu girin: https://drive.google.com/file/d/x/view',
        options: { aiEnabled: false, followRedirects: true },
      },
      stubs
    );
    const trust = trustForReport(report, DEFAULT_THRESHOLDS);
    // Hassas veri talebi içerik bileşenine yansır; alan adı bileşeni bu
    // sinyalleri göremez (temiz platform alan adı içerik riskini taşımez).
    expect(trust.content.score).toBeGreaterThanOrEqual(60);
    expect(trust.domain.factors.some((f) => f.kind === 'minus')).toBe(false);
  });
});
