// tests/round6.test.ts
// Wave 2a canlı test boşlukları: defanged bağlantı, telefonla aratma (vishing),
// kripto kurtarma ifadesi talebi ve yeni markalar (papara, mhrs, sahibinden...).
import { describe, expect, it } from 'vitest';
import { analyze } from '@/lib/pipeline';
import { analyzeText } from '@/lib/analyzers/text';
import { extractEntities } from '@/lib/analyzers/extract';
import type { AnalysisReport } from '@/lib/types';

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

describe('extractEntities: refang (gizlenmiş yazım)', () => {
  it("ziraat-bonus[.]xyz ayraçlı yazımdan URL çıkarır ve defanged olarak işaretler", () => {
    const text = 'Ziraat Bankası: bonus puanınız yandı, hemen giriş: ziraat-bonus[.]xyz';
    const extracted = extractEntities(text);
    expect(extracted.urls).toContain('ziraat-bonus.xyz');
    expect(extracted.defangedUrls).toContain('ziraat-bonus.xyz');
  });

  it('hxxp ve (dot) yazımlarını çözümler', () => {
    const extracted = extractEntities('Uyarı: hxxp://ornek-destek(dot)com/giris');
    expect(extracted.urls).toContain('http://ornek-destek.com/giris');
    expect(extracted.defangedUrls).toContain('http://ornek-destek.com/giris');
  });

  it('[:] yazımını çözümler', () => {
    const extracted = extractEntities('Baglanti: http[:]//ornek-bilgi.com');
    expect(extracted.urls).toContain('http://ornek-bilgi.com');
    expect(extracted.defangedUrls).toContain('http://ornek-bilgi.com');
  });

  it('gizlenmiş yazım yoksa defangedUrls boş kalır', () => {
    const extracted = extractEntities('Normal baglanti: https://ornek-temiz.com');
    expect(extracted.defangedUrls).toEqual([]);
    expect(extracted.urls).toContain('https://ornek-temiz.com');
  });
});

describe('pipeline: canlı test boşlukları', () => {
  it("(a) 'Ziraat Bankası ... ziraat-bonus[.]xyz' yakalanır (>= 30) ve domain.defanged sinyali üretir", async () => {
    const report = await score({
      text: 'Ziraat Bankası: bonus puanınız yandı, hemen giriş: ziraat-bonus[.]xyz',
    });
    const ids = report.signals.map((s) => s.id);
    expect(ids).toContain('domain.defanged');
    expect(ids).toContain('domain.brand_keyword');
    expect(report.riskScore).toBeGreaterThanOrEqual(30);
  });

  it("(b) 'Kargonuz teslim edilemedi ... hattımızı arayınız' lang.callback üretir ama tek başına şüpheli eşiğini aşmaz (< 30)", async () => {
    const report = await score({
      text: 'Kargonuz teslim edilemedi. Bilgi için 0850 455 12 12 numaralı hattımızı arayınız.',
    });
    expect(report.signals.map((s) => s.id)).toContain('lang.callback');
    expect(report.riskScore).toBeLessThan(30);
  });

  it('aciliyet/tehdit ile birleşen telefonla aratma şüpheli eşiğini aşar (>= 30)', async () => {
    const report = await score({
      text:
        'Bankanız: Hesabınız kapatılacak! Hemen 0850 455 12 12 numaralı hattımızı arayınız.',
    });
    const ids = report.signals.map((s) => s.id);
    expect(ids).toContain('lang.callback');
    expect(ids).toContain('lang.threat');
    expect(report.riskScore).toBeGreaterThanOrEqual(30);
  });

  it("gerçek banka bilgilendirmesi '444 0 333'ü arayabilirsiniz' tek başına şüpheli değildir (< 30)", async () => {
    const report = await score({
      text: 'Garanti BBVA kartınızla ilgili bilgi için 444 0 333’ü arayabilirsiniz.',
    });
    expect(report.signals.map((s) => s.id)).toContain('lang.callback');
    expect(report.riskScore).toBeLessThan(30);
  });

  it("(c) kripto kurtarma ifadesi talebi sensitive.crypto_seed üretir ve yüksek risklidir (>= 70)", async () => {
    const report = await score({
      text:
        'Cüzdanınız doğrulanmalı. 12 kelimelik seed phrase kurtarma ifadenizi formdaki alana girin.',
    });
    const ids = report.signals.map((s) => s.id);
    expect(ids).toContain('sensitive.crypto_seed');
    expect(report.riskScore).toBeGreaterThanOrEqual(70);
  });

  it("kurtarma ifadesi TALEP ETMEYEN metin sinyal üretmez", () => {
    const signals = analyzeText('Metamask cüzdanınızı güncel tutun ve yedekleyin.');
    expect(signals.find((s) => s.id === 'sensitive.crypto_seed')).toBeUndefined();
  });

  it('(d) papara-destek.com yakalanır (>= 30)', async () => {
    const report = await score({ url: 'https://papara-destek.com' });
    expect(report.signals.map((s) => s.id)).toContain('domain.brand_keyword');
    expect(report.riskScore).toBeGreaterThanOrEqual(30);
  });

  it('(d) mhrs-randevu-iptal.com yakalanır (>= 30)', async () => {
    const report = await score({ url: 'https://mhrs-randevu-iptal.com' });
    expect(report.signals.map((s) => s.id)).toContain('domain.brand_keyword');
    expect(report.riskScore).toBeGreaterThanOrEqual(30);
  });

  it('hgs-ceza-sorgula.net yakalanır (>= 30)', async () => {
    const report = await score({ url: 'https://hgs-ceza-sorgula.net' });
    expect(report.riskScore).toBeGreaterThanOrEqual(30);
  });

  it('gerçek paribu.com sıfır risk döner', async () => {
    const report = await score({ url: 'https://paribu.com' });
    expect(report.riskScore).toBe(0);
  });

  it('gerçek mhrs.gov.tr sıfır risk döner', async () => {
    const report = await score({ url: 'https://mhrs.gov.tr' });
    expect(report.riskScore).toBe(0);
  });

  it('gerçek sahibinden.com sıfır risk döner', async () => {
    const report = await score({ url: 'https://sahibinden.com' });
    expect(report.riskScore).toBe(0);
  });
});
