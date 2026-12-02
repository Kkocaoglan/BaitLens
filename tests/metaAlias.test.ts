// tests/metaAlias.test.ts
// 'meta' takma adı çok geneldi: IMDS URL yolları (169.254.169.254/latest/meta-data)
// ve 'meta veri' gibi metinler sahte 'Instagram' marka iddiası üretiyordu.
// Alias 'meta platforms' ile değiştirildi; burada üç uç vaka doğrulanır.
import { describe, expect, it, vi } from 'vitest';
import { analyze } from '@/lib/pipeline';

function networkFreeDeps() {
  return {
    gemini: undefined,
    follow: vi.fn(async (u: string) => ({ chain: [u], finalUrl: u })),
    age: vi.fn(async () => undefined),
    usom: vi.fn(async () => ({ checked: true, listed: false, entries: [] })),
    landing: vi.fn(async () => ({
      fetched: false,
      passwordFields: 0,
      cardFields: 0,
      tcknFields: 0,
      forms: [],
      obfuscatedJs: 0,
    })),
    cert: vi.fn(async () => undefined),
    domainAgeLookup: false,
    now: () => new Date('2026-11-30T12:00:00.000Z'),
  };
}

describe('meta alias yanlış marka iddiası', () => {
  it('IMDS URL yolu claimedBrand:Instagram üretmez', async () => {
    const report = await analyze(
      {
        url: 'http://169.254.169.254/latest/meta-data/',
        options: { aiEnabled: false, followRedirects: false },
      },
      networkFreeDeps()
    );
    expect(report.claimedBrand?.brandId).not.toBe('instagram');
  });

  it("'meta veri' metni claimedBrand:Instagram üretmez", async () => {
    const report = await analyze(
      {
        text: 'Fotografin meta verileri silindi.',
        options: { aiEnabled: false, followRedirects: false },
      },
      networkFreeDeps()
    );
    expect(report.claimedBrand?.brandId).not.toBe('instagram');
  });

  it('gerçek Instagram metni hâlâ claimedBrand:Instagram üretir', async () => {
    const report = await analyze(
      {
        text: 'Instagram hesabiniz askiya alindi.',
        options: { aiEnabled: false, followRedirects: false },
      },
      networkFreeDeps()
    );
    expect(report.claimedBrand?.brandId).toBe('instagram');
  });
});
