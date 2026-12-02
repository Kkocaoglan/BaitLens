// tests/pii.test.ts
import { describe, expect, it } from 'vitest';
import { maskPii } from '@/lib/privacy/pii';

describe('maskPii', () => {
  it('masks a valid TCKN (10000000146)', () => {
    const result = maskPii('Kimlik numaraniz: 10000000146');
    expect(result.masked).toBe('Kimlik numaraniz: [TCKN]');
    expect(result.counts.tckn).toBe(1);
  });

  it('keeps an invalid 11-digit TCKN (12345678901) untouched', () => {
    const input = 'Referans: 12345678901';
    const result = maskPii(input);
    expect(result.masked).toBe(input);
    expect(result.counts.tckn).toBe(0);
  });

  it('keeps 11-digit numbers starting with 0 untouched by TCKN', () => {
    const input = 'Belge no: 01234567890';
    const result = maskPii(input);
    expect(result.masked).toBe(input);
    expect(result.counts.tckn).toBe(0);
  });

  it('handles TCKN checksum properly when odd*7 - even is negative', () => {
    const result = maskPii('TC: 19090909018');
    expect(result.masked).toBe('TC: [TCKN]');
    expect(result.counts.tckn).toBe(1);
  });

  it('masks Turkish IBAN with spaces', () => {
    const result = maskPii('Odeme icin IBAN: TR33 0006 1005 1978 6457 8413 26');
    expect(result.masked).toBe('Odeme icin IBAN: [IBAN]');
    expect(result.counts.iban).toBe(1);
  });

  it('masks Turkish IBAN without spaces', () => {
    const result = maskPii('TR330006100519786457841326 hesabina gonderin');
    expect(result.masked).toBe('[IBAN] hesabina gonderin');
    expect(result.counts.iban).toBe(1);
  });

  it('masks Luhn-valid card number (4111 1111 1111 1111) with spaces and dashes', () => {
    const withSpaces = maskPii('Kart no: 4111 1111 1111 1111');
    expect(withSpaces.masked).toBe('Kart no: [KART]');
    expect(withSpaces.counts.card).toBe(1);

    const withDashes = maskPii('Kart no: 4111-1111-1111-1111');
    expect(withDashes.masked).toBe('Kart no: [KART]');
    expect(withDashes.counts.card).toBe(1);
  });

  it('keeps 16-digit numbers failing Luhn untouched', () => {
    const input = 'Kodlar: 4111 1111 1111 1112 ve 1234 5678 9012 3456';
    const result = maskPii(input);
    expect(result.masked).toBe(input);
    expect(result.counts.card).toBe(0);
  });

  it('masks 15-digit Luhn-valid Amex card and ignores 20-digit sequences', () => {
    const result = maskPii('Amex: 3782 822463 10005, Uzun: 1234 5678 9012 3456 7890');
    expect(result.masked).toBe('Amex: [KART], Uzun: 1234 5678 9012 3456 7890');
    expect(result.counts.card).toBe(1);
  });

  it('masks standard Turkish mobile and landline phone numbers', () => {
    const result = maskPii('Bizi arayin: 0532 123 45 67 veya +90 532 1234567 veya 0212 345 67 89');
    expect(result.masked).toBe('Bizi arayin: [TELEFON] veya [TELEFON] veya [TELEFON]');
    expect(result.counts.phone).toBe(3);
  });

  it('masks 0850 numbers while preserving the 0850 prefix category', () => {
    const result = maskPii('Musteri hatti: 0850 455 12 12 ve +90 850 455 12 12');
    expect(result.masked).toBe('Musteri hatti: 0850 [TELEFON] ve 0850 [TELEFON]');
    expect(result.counts.phone).toBe(2);
  });

  it('masks 444 numbers while preserving the 444 prefix category', () => {
    const result = maskPii('Cagri merkezi: 444 0 333 veya 4440333');
    expect(result.masked).toBe('Cagri merkezi: 444 [TELEFON] veya 444 [TELEFON]');
    expect(result.counts.phone).toBe(2);
  });

  it('masks mobile numbers whose subscriber digits start with 444 as a single phone', () => {
    const result = maskPii('Tel: 0532 444 12 34');
    expect(result.masked).toBe('Tel: [TELEFON]');
    expect(result.counts.phone).toBe(1);
  });

  it('masks email local part while keeping domain for spoofing analysis', () => {
    const result = maskPii('Iletisim: ahmet.yilmaz@gmail.com ve 05321234567@gmail.com');
    expect(result.masked).toBe('Iletisim: [E-POSTA]@gmail.com ve [E-POSTA]@gmail.com');
    expect(result.counts.email).toBe(2);
    expect(result.counts.phone).toBe(0);
  });

  it('leaves URLs untouched including https://ptt-kargo.com/odeme', () => {
    const input =
      'Kargonuz icin https://ptt-kargo.com/odeme adresine veya https://sahte-site.com/10000000146 tiklayin.';
    const result = maskPii(input);
    expect(result.masked).toBe(input);
    expect(result.counts).toEqual({ tckn: 0, iban: 0, card: 0, phone: 0, email: 0 });
  });

  it('leaves money amounts like 9,90 TL untouched', () => {
    const input = 'Kargo ucreti 9,90 TL ve sigorta bedeli 1.250,00 TL olarak yansitilacaktir.';
    const result = maskPii(input);
    expect(result.masked).toBe(input);
    expect(result.counts).toEqual({ tckn: 0, iban: 0, card: 0, phone: 0, email: 0 });
  });

  it('leaves dates, times, and short OTP codes untouched', () => {
    const input = 'Tarih 29.11.2026 15:07 itibariyla tek kullanimlik onay kodunuz 482913.';
    const result = maskPii(input);
    expect(result.masked).toBe(input);
    expect(result.counts).toEqual({ tckn: 0, iban: 0, card: 0, phone: 0, email: 0 });
  });

  it('returns accurate counts when multiple PII types and safe tokens appear together', () => {
    const input =
      'Sayin musterimiz (TCKN: 10000000146), ahmet.yilmaz@gmail.com adresinizle iliskili ' +
      '4111 1111 1111 1111 nolu kartinizdan 9,90 TL iade icin TR33 0006 1005 1978 6457 8413 26 ' +
      'hesabina veya https://ptt-kargo.com/odeme adresine gidiniz. Kodunuz 482913. ' +
      'Destek: 0850 455 12 12 / +90 532 1234567 / 0532 123 45 67.';

    const result = maskPii(input);

    expect(result.masked).toBe(
      'Sayin musterimiz (TCKN: [TCKN]), [E-POSTA]@gmail.com adresinizle iliskili ' +
        '[KART] nolu kartinizdan 9,90 TL iade icin [IBAN] ' +
        'hesabina veya https://ptt-kargo.com/odeme adresine gidiniz. Kodunuz 482913. ' +
        'Destek: 0850 [TELEFON] / [TELEFON] / [TELEFON].',
    );
    expect(result.counts).toEqual({
      tckn: 1,
      iban: 1,
      card: 1,
      phone: 3,
      email: 1,
    });
  });
});

describe('maskPii performance (catastrophic backtracking guard)', () => {
  // Adversarial inputs that force every candidate regex (URL, e-posta, IBAN,
  // kart, TCKN, telefon) to backtrack repeatedly over near-miss patterns.
  function buildAdversarialInput(targetLength: number): string {
    const chunk =
      '1111 1111 1111 1112 1234 5678 9012 3456 7890 ' +
      'TR33 0006 1005 1978 6457 8413 2 ' +
      'www.aaaaa.com www.bbbbb.org 0532 123 45 6 ';
    let input = chunk.repeat(Math.ceil(targetLength / chunk.length) + 1);
    input = input.slice(0, targetLength);
    // Ensure the last token is not cut mid-way (a truncated TCKN is still a
    // valid adversarial near-miss; correctness below uses dedicated sentences).
    return input;
  }

  it('masks an 8000-character near-miss digit/URL soup in under 1 second', () => {
    const input = buildAdversarialInput(8000);
    const start = Date.now();
    const result = maskPii(input);
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(1000);
    // No Luhn-valid cards, no complete IBANs, no phones in the generated soup.
    expect(result.counts.card).toBe(0);
    expect(result.counts.iban).toBe(0);
    expect(result.counts.phone).toBe(0);
  });

  it('masks an 8000-character space-separated digit run in under 1 second', () => {
    const input = '1 '.repeat(4000);
    const start = Date.now();
    const result = maskPii(input);
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(1000);
    expect(result.counts.card).toBe(0);
    expect(result.counts.iban).toBe(0);
  });

  it('still masks real PII correctly inside an 8000-character input', () => {
    const chunk =
      '1111 1111 1111 1112 1234 5678 9012 3456 ' +
      'TR33 0006 1005 1978 6457 8413 2 ' +
      'www.aaaaa.com 0532 123 45 6 ';
    const filler = chunk.repeat(30).slice(0, 7600);
    const input =
      filler +
      ' Kimlik 10000000146 ve IBAN TR33 0006 1005 1978 6457 8413 26 burada. ';
    const start = Date.now();
    const result = maskPii(input);
    expect(Date.now() - start).toBeLessThan(1000);
    expect(result.counts.tckn).toBe(1);
    expect(result.counts.iban).toBe(1);
    expect(result.masked).toContain('[TCKN]');
    expect(result.masked).toContain('[IBAN]');
  });
});
