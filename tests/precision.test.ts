// tests/precision.test.ts
// Kesinlik (precision) regresyonları: bağımsız canlı testte yanlış alarm üreten
// alan adları ve metinler artık DÜŞÜK risk (< 30) dönmeli; buna karşılık bilinen
// oltalama örnekleri yakalanmaya devam etmeli (>= 30).
import { describe, expect, it } from 'vitest';
import { analyze } from '@/lib/pipeline';
import type { AnalysisReport } from '@/lib/types';
import { analyzeText } from '@/lib/analyzers/text';

// Ağsız deps: eval.test.ts ile aynı stub'lar (dış dünyaya istek gitmez).
function networkFreeDeps() {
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

async function score(input: { url?: string; text?: string }): Promise<AnalysisReport> {
  return analyze(
    {
      ...(input.text !== undefined ? { text: input.text } : {}),
      ...(input.url !== undefined ? { url: input.url } : {}),
      options: { aiEnabled: false, followRedirects: true },
    },
    networkFreeDeps()
  );
}

describe('kesinlik: canlı testte yanlış alarm üreten alan adları', () => {
  const FALSE_ALARM_URLS: readonly [string, string][] = [
    ['amazon.de', 'homoglyph+mismatch yanlış alarmı'],
    ['https://isbank.com', 'isbank.com yanlış alarmı'],
    ['https://vodafone.com', 'vodafone.com yanlış alarmı'],
    ['https://paypal.me', 'paypal.me yanlış alarmı'],
    ['https://garanti.com.tr', 'garanti.com.tr yanlış alarmı'],
    ['https://papara.com', 'typosquat→paypal yanlış alarmı'],
    ['https://trendyolgo.com', 'typosquat→trendyol yanlış alarmı'],
    ['https://pttavm.com', 'brand_keyword yanlış alarmı'],
    ['https://akbanksanat.com', 'brand_keyword yanlış alarmı'],
    ['https://qnbpay.com.tr', 'brand_keyword yanlış alarmı'],
    ['https://applebees.com', 'apple ile ilgisiz meşru marka'],
    ['https://googleblog.com', 'brand_keyword yanlış alarmı'],
  ];

  for (const [url, why] of FALSE_ALARM_URLS) {
    it(`${url} düşük risk dönmeli (< 30) — ${why}`, async () => {
      const report = await score({ url });
      expect(report.riskScore).toBeLessThan(30);
    });
  }

  it('markayla ilgili alan adları resmi sayılır ve taklit sinyali üretmez', async () => {
    const report = await score({ url: 'https://amazon.de' });
    const impersonation = report.signals.filter((s) =>
      [
        'domain.homoglyph',
        'domain.typosquat',
        'domain.brand_keyword',
        'domain.brand_in_subdomain',
        'domain.brand_alt_tld',
        'official_source.mismatch',
      ].includes(s.id)
    );
    expect(impersonation).toEqual([]);
    expect(report.urls[0]?.matchedBrand?.kind).toBe('exact_official');
    expect(report.urls[0]?.matchedBrand?.brandId).toBe('amazon');
  });
});

describe('kesinlik: bilinen oltalama örnekleri yakalanmaya devam etmeli', () => {
  const PHISH_URLS: readonly string[] = [
    'https://garantlbbva.com.tr',
    'https://ptt-kargo-takip.com',
    'https://ziraatbank.com.tr.hesap-dogrula.top',
    'https://xn--trendyl-7ya.com',
    'https://hepsiburda.com',
    'https://trendyoI.com',
    'https://garantibbva-guvenlik.com.tr-giris.xyz',
    'https://ptt-avm-sepet-alisveris.com',
  ];

  for (const url of PHISH_URLS) {
    it(`${url} şüpheli veya yüksek risk dönmeli (>= 30)`, async () => {
      const report = await score({ url });
      expect(report.riskScore).toBeGreaterThanOrEqual(30);
    });
  }

  it('ptt-avm-sepet-alisveris.com ayraçla ayrılmış ptt tokenı ile yakalanır', async () => {
    const report = await score({ url: 'https://ptt-avm-sepet-alisveris.com' });
    const ids = report.signals.map((s) => s.id);
    expect(ids).toContain('domain.brand_keyword');
  });
});

describe('kesinlik: sensitive.tckn bağlam kuralı', () => {
  it("'Kimlik kartınızı getirmeyi unutmayın' TCKN sinyali üretmemeli", () => {
    const signals = analyzeText('Randevunuz için kimlik kartınızı getirmeyi unutmayın.');
    expect(signals.find((s) => s.id === 'sensitive.tckn')).toBeUndefined();
  });

  it("'kimlik kartınızı yanınızda bulundurun' TCKN sinyali üretmemeli", () => {
    const signals = analyzeText('Girişte kimlik kartınızı yanınızda bulundurun.');
    expect(signals.find((s) => s.id === 'sensitive.tckn')).toBeUndefined();
  });

  it('numara + istek fiili bağlamı TCKN sinyali üretmeli', () => {
    const signals = analyzeText('Kimlik numaranızı forma yazın ve gönderin.');
    expect(signals.find((s) => s.id === 'sensitive.tckn')).toBeDefined();
  });

  it('geçerli 11 haneli TCKN tek başına sinyal üretmeli', () => {
    const signals = analyzeText('Kayıt numaranız 10000000146 olarak oluşturulmuştur.');
    expect(signals.find((s) => s.id === 'sensitive.tckn')).toBeDefined();
  });
});
