// tests/sender.test.ts — Gönderici taklidi (spoofing) analizi (lib/analyzers/sender.ts)
import { describe, expect, it, vi } from 'vitest';
import { WEIGHTS } from '@/lib/config';
import { senderSignals } from '@/lib/analyzers/sender';
import { analyze } from '@/lib/pipeline';

const GARANTI_PHISH_HEADERS =
  'From: Garanti BBVA <guvenlik@garanti-bbva-destek.com>\n' +
  'Reply-To: destekkayit@gmail.com\n\n' +
  'Sayın müşterimiz, hesabınız güvenlik nedeniyle askıya alınacaktır. Hemen doğrulayın.';

const OFFICIAL_HEADERS =
  'From: Garanti BBVA <bilgi@garantibbva.com.tr>\n\n' +
  'Ekstreniz hazırlandı; mobil uygulamadan görüntüleyebilirsiniz.';

describe('senderSignals (gönderici taklidi analizi)', () => {
  it('Garanti örneği (From + Reply-To gmail) → display_name_mismatch ve reply_to_mismatch üretilmeli', () => {
    const signals = senderSignals(GARANTI_PHISH_HEADERS);
    const ids = signals.map((s) => s.id);
    expect(ids).toContain('sender.display_name_mismatch');
    expect(ids).toContain('sender.reply_to_mismatch');

    const mismatch = signals.find((s) => s.id === 'sender.display_name_mismatch');
    expect(mismatch?.weight).toBe(WEIGHTS['sender.display_name_mismatch']);
    expect(mismatch?.category).toBe('official_source');
    expect(mismatch?.evidence).toContain('guvenlik@garanti-bbva-destek.com');

    const reply = signals.find((s) => s.id === 'sender.reply_to_mismatch');
    expect(reply?.weight).toBe(WEIGHTS['sender.reply_to_mismatch']);
    expect(reply?.category).toBe('domain');
    expect(reply?.evidence).toContain('destekkayit@gmail.com');
  });

  it('Resmi Garanti BBVA adresi → sinyal yok', () => {
    expect(senderSignals(OFFICIAL_HEADERS)).toHaveLength(0);
  });

  it('Başlıksız metin → sinyal yok', () => {
    expect(senderSignals('Hesabınız güvenlik nedeniyle askıya alınacaktır.')).toHaveLength(0);
    expect(senderSignals('')).toHaveLength(0);
  });

  it('Marka iddiası + ücretsiz posta göndericisi → free_mail_brand üretilmeli', () => {
    const signals = senderSignals(
      'From: Garanti BBVA <garanti.destek@gmail.com>\n\nKampanya detayları ektedir.'
    );
    expect(signals.map((s) => s.id)).toContain('sender.free_mail_brand');
  });

  it('From satırı olmayan başlıklar → sinyal yok (From yoksa değerlendirme yapılmaz)', () => {
    expect(
      senderSignals('Reply-To: destekkayit@gmail.com\nReturn-Path: <bounce@gmail.com>')
    ).toHaveLength(0);
  });
});

describe('pipeline: gönderici başlık sinyalleri metin analizine bağlanmalı', () => {
  it('Başlıklı metin → raporda sender.* sinyalleri var', async () => {
    const follow = vi.fn(async (url: string) => ({ chain: [url], finalUrl: url }));
    const age = vi.fn(async () => undefined);
    const usom = vi.fn(async () => ({ checked: false, listed: false, entries: [] }));
    const landing = vi.fn(async () => ({
      fetched: false,
      passwordFields: 0,
      cardFields: 0,
      tcknFields: 0,
      forms: [],
      obfuscatedJs: 0,
    }));
    const cert = vi.fn(async () => undefined);

    const report = await analyze(
      { text: GARANTI_PHISH_HEADERS, options: { aiEnabled: false, followRedirects: true } },
      {
        follow,
        age,
        usom,
        landing,
        cert,
        domainAgeLookup: false,
        usomLookup: false,
        pageInspection: false,
        certLookup: false,
      }
    );
    const ids = report.signals.map((s) => s.id);
    expect(ids).toContain('sender.display_name_mismatch');
    expect(ids).toContain('sender.reply_to_mismatch');
  });
});
