// tests/text.test.ts

import { describe, it, expect } from 'vitest';
import { extractEntities } from '@/lib/analyzers/extract';
import { analyzeText } from '@/lib/analyzers/text';
import type { Signal } from '@/lib/types';

const DEMO_1_CARGO =
  'PTT Kargo: Gonderiniz adres eksikligi nedeniyle depoda bekletilmektedir. 24 saat icinde 9,90 TL gumruk ucretini odemezseniz iade edilecektir: bit.ly/ptt-tr-teslim';

const DEMO_2_SCHOLARSHIP =
  'TEBRIKLER! TOBB ETU 2026 karsiliksiz burs programina secildiniz. Son 2 saat! Basvuru icin T.C. kimlik numaranizi ve IBAN bilgilerinizi forma girin.';

const DEMO_3_BANK =
  'Sayin musterimiz, hesabiniz guvenlik nedeniyle askiya alinacaktir. Hemen dogrulayin: https://garantibbva-guvenlik.com.tr-giris.xyz/login Internet bankaciligi sifrenizi ve SMS dogrulama kodunu girin.';

function assertValidSpans(original: string, signals: Signal[]): void {
  for (const signal of signals) {
    expect(signal.source).toBe('rule');
    expect(signal.spans).toBeDefined();
    expect(signal.spans!.length).toBeGreaterThan(0);
    expect(signal.spans!.length).toBeLessThanOrEqual(8);
    for (const span of signal.spans!) {
      expect(original.slice(span.start, span.end)).toBe(span.text);
    }
  }
}

describe('analyzeText', () => {
  it('detects urgency and payment request in Demo 1 (cargo SMS)', () => {
    const signals = analyzeText(DEMO_1_CARGO);
    const ids = signals.map((s) => s.id);
    expect(ids).toContain('lang.urgency');
    expect(ids).toContain('lang.payment_request');
    assertValidSpans(DEMO_1_CARGO, signals);
  });

  it('detects too_good, urgency, tckn, and iban in Demo 2 (scholarship)', () => {
    const signals = analyzeText(DEMO_2_SCHOLARSHIP);
    const ids = signals.map((s) => s.id);
    expect(ids).toContain('lang.too_good');
    expect(ids).toContain('lang.urgency');
    expect(ids).toContain('sensitive.tckn');
    expect(ids).toContain('sensitive.iban');
    assertValidSpans(DEMO_2_SCHOLARSHIP, signals);
  });

  it('detects threat, urgency, credentials, and otp in Demo 3 (bank e-mail)', () => {
    const signals = analyzeText(DEMO_3_BANK);
    const ids = signals.map((s) => s.id);
    expect(ids).toContain('lang.threat');
    expect(ids).toContain('lang.urgency');
    expect(ids).toContain('sensitive.credentials');
    expect(ids).toContain('sensitive.otp');
    assertValidSpans(DEMO_3_BANK, signals);
  });

  it('returns no signals for a benign meeting reminder', () => {
    const benign = 'Yarin saat 14:00 toplantimiz var, gorusmek uzere.';
    expect(analyzeText(benign)).toEqual([]);
  });

  it('does not falsely trigger urgency on Turkish verb açıldı (opened)', () => {
    const benignTurkish = 'Bugün öğleden sonra yeni şubemiz açıldı, çay içmeye bekleriz.';
    expect(analyzeText(benignTurkish)).toEqual([]);
  });

  it('detects a valid TC Kimlik number via checksum (10000000146)', () => {
    const text = 'Başvuru kaydınız için 10000000146 numarasını kontrol edin.';
    const signals = analyzeText(text);
    const tckn = signals.find((s) => s.id === 'sensitive.tckn');
    expect(tckn).toBeDefined();
    expect(tckn?.spans?.[0]?.text).toBe('10000000146');
    assertValidSpans(text, signals);
  });

  it('ignores an invalid 11-digit number failing TC Kimlik checksum (12345678901)', () => {
    const text = 'Sipariş takip numaranız 12345678901 olarak oluşturulmuştur.';
    const signals = analyzeText(text);
    expect(signals.find((s) => s.id === 'sensitive.tckn')).toBeUndefined();
  });

  it('matches real Turkish characters in threat phrases with exact original spans', () => {
    const text = 'Hesabınız askıya alınacaktır';
    const signals = analyzeText(text);
    const threat = signals.find((s) => s.id === 'lang.threat');
    expect(threat).toBeDefined();
    expect(threat?.spans?.[0]).toEqual({
      start: 10,
      end: 28,
      text: 'askıya alınacaktır',
    });
    assertValidSpans(text, signals);
  });

  it('handles real Turkish lowercase/uppercase İ, Ş, Ğ, Ç, Ö, Ü while preserving span offsets', () => {
    const text = 'Ücretsiz hediye çekilişinden %85 indirim kazandınız, son 30 dakika!';
    const signals = analyzeText(text);
    const ids = signals.map((s) => s.id);
    expect(ids).toContain('lang.too_good');
    expect(ids).toContain('lang.urgency');
    assertValidSpans(text, signals);
  });

  it('preserves span offsets with Turkish capital İ and detects payment, urgency, and threat', () => {
    const text =
      'İBRAHİM BEY, GÜMRÜK ÜCRETİNİ HEMEN ÖDEYİN YOKSA YASAL İŞLEM BAŞLATILACAKTIR.';
    const signals = analyzeText(text);
    const ids = signals.map((s) => s.id);
    expect(ids).toContain('lang.payment_request');
    expect(ids).toContain('lang.urgency');
    expect(ids).toContain('lang.threat');
    assertValidSpans(text, signals);
  });

  it('detects Turkish card, credentials, and OTP requests with Turkish characters', () => {
    const text =
      'Lütfen kredi kartı numaranızı, CVV ve son kullanma tarihini, ayrıca şifrenizi ve doğrulama kodunu paylaşın.';
    const signals = analyzeText(text);
    const ids = signals.map((s) => s.id);
    expect(ids).toContain('sensitive.card');
    expect(ids).toContain('sensitive.credentials');
    expect(ids).toContain('sensitive.otp');
    assertValidSpans(text, signals);
  });

  it('triggers lang.too_good for >=70% discount near indirim and ignores 50%', () => {
    const highDiscount = 'Sadece bugün %75 indirim fırsatı!';
    const normalDiscount = 'Sezon sonu %50 indirim başladı.';
    expect(analyzeText(highDiscount).map((s) => s.id)).toContain('lang.too_good');
    expect(analyzeText(normalDiscount).map((s) => s.id)).not.toContain('lang.too_good');
  });

  it('detects English phishing urgency, threat, reward, and sensitive data requests', () => {
    const text =
      'URGENT: Your account has been suspended! Act now for a free gift or verify password, card number, and verification code.';
    const signals = analyzeText(text);
    const ids = signals.map((s) => s.id);
    expect(ids).toContain('lang.urgency');
    expect(ids).toContain('lang.threat');
    expect(ids).toContain('lang.too_good');
    expect(ids).toContain('sensitive.credentials');
    expect(ids).toContain('sensitive.card');
    expect(ids).toContain('sensitive.otp');
    assertValidSpans(text, signals);
  });

  it('caps spans per signal id at 8 and emits one signal per id', () => {
    const text = Array.from({ length: 12 }, () => 'hemen').join(' ');
    const signals = analyzeText(text);
    const urgencySignals = signals.filter((s) => s.id === 'lang.urgency');
    expect(urgencySignals).toHaveLength(1);
    expect(urgencySignals[0]?.spans).toHaveLength(8);
    assertValidSpans(text, signals);
  });
});

describe('extractEntities', () => {
  it('finds the bit.ly link in Demo 1', () => {
    const extracted = extractEntities(DEMO_1_CARGO);
    expect(extracted.urls).toContain('bit.ly/ptt-tr-teslim');
    expect(extracted.emails).toEqual([]);
  });

  it('finds the suspicious URL domain in Demo 3', () => {
    const extracted = extractEntities(DEMO_3_BANK);
    expect(extracted.urls).toContain('https://garantibbva-guvenlik.com.tr-giris.xyz/login');
    expect(extracted.urls[0]).toContain('garantibbva-guvenlik.com.tr-giris.xyz');
  });

  it('extracts http(s), www, and bare domains while trimming punctuation and excluding emails/abbreviations', () => {
    const text =
      'Detaylar (https://ptt-kargo.com/takip), www.ornek.com.tr; ve bit.ly/x9! E-posta: destek@garanti.com.tr (e.g. T.C. kimlik, vb. saat 14.00, dosya.pdf).';
    const extracted = extractEntities(text);
    expect(extracted.urls).toEqual([
      'https://ptt-kargo.com/takip',
      'www.ornek.com.tr',
      'bit.ly/x9',
    ]);
    expect(extracted.emails).toEqual(['destek@garanti.com.tr']);
  });

  it('extracts Turkish phone variants and TR IBANs without leaking IBAN digits as phones', () => {
    const text =
      'Bize +90 532 123 45 67, 0532 987 65 43, 0850 222 11 00 veya 444 0 333 hatlarindan ulasin. IBAN: TR33 0006 1005 1978 6457 8413 26 ve TR120006200111122223333444.';
    const extracted = extractEntities(text);
    expect(extracted.phones).toEqual([
      '+90 532 123 45 67',
      '0532 987 65 43',
      '0850 222 11 00',
      '444 0 333',
    ]);
    expect(extracted.ibans).toEqual([
      'TR33 0006 1005 1978 6457 8413 26',
      'TR120006200111122223333444',
    ]);
  });

  it('deduplicates URLs and limits extracted URLs to 10', () => {
    const links = Array.from({ length: 12 }, (_, idx) => `site-${idx + 1}.com/a`);
    const text = `${links.join(' ')} site-1.com/a`;
    const extracted = extractEntities(text);
    expect(extracted.urls).toHaveLength(10);
    expect(extracted.urls[0]).toBe('site-1.com/a');
    expect(extracted.urls[9]).toBe('site-10.com/a');
  });
});
