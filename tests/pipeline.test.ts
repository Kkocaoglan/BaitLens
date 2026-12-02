// tests/pipeline.test.ts
import { describe, expect, it, vi } from 'vitest';
import type { AiResult } from '@/lib/ai/gemini';
import { LIMITS } from '@/lib/config';
import { analyze, matchBrandByNameOrAlias } from '@/lib/pipeline';
import type { runGemini } from '@/lib/ai/gemini';

const FIXED_AI_RESULT: AiResult = {
  ocrText: '',
  claimedBrand: 'PTT Kargo',
  tactics: [
    {
      type: 'urgency',
      quote: '24 saat   ICINDE',
      explanation: 'Kullanıcıyı hızlı işlem yapmaya zorlayan yapay süre baskısı.',
      severity: 'medium',
    },
    {
      type: 'threat',
      quote: 'Hesabiniz hemen kapatilacaktir uydurma alinti',
      explanation: 'Metinde yer almayan halüsinasyon alıntısı.',
      severity: 'high',
    },
  ],
  visualIssues: [],
  overallAssessment: 'Şüpheli mesaj örüntüsü.',
  recommendations: ['Bağlantıya tıklamadan resmi kanal üzerinden kargo durumunu doğrulayın.'],
};

function createStubs() {
  const gemini = vi.fn<typeof runGemini>(async () => ({
    result: FIXED_AI_RESULT,
    model: 'gemini-2.5-flash',
  }));
  const follow = vi.fn(async (url: string) => ({
    chain: [url],
    finalUrl: url,
  }));
  const age = vi.fn(async () => 5);
  const usom = vi.fn(async () => ({ checked: true, listed: false, entries: [] }));
  const landing = vi.fn(async () => ({
    fetched: false,
    passwordFields: 0,
    cardFields: 0,
    tcknFields: 0,
    forms: [],
    obfuscatedJs: 0,
  }));
  const cert = vi.fn(async () => undefined);
  const now = () => new Date('2026-01-15T12:00:00.000Z');

  return { gemini, follow, age, usom, landing, cert, now };
}

describe('analyze pipeline', () => {
  it('Demo 1 (PTT Kargo shortener + urgency + fee) -> band is not low and keeps valid AI quote only', async () => {
    const stubs = createStubs();
    const demo1 =
      'PTT Kargo: Gonderiniz adres eksikligi nedeniyle depoda bekletilmektedir. 24 saat icinde 9,90 TL gumruk ucretini odemezseniz iade edilecektir: bit.ly/ptt-tr-teslim';

    const report = await analyze(
      {
        text: demo1,
        options: { aiEnabled: true, followRedirects: true },
      },
      stubs
    );

    expect(report.band).not.toBe('low');
    expect(report.ai.used).toBe(true);
    expect(stubs.follow).toHaveBeenCalledTimes(1);
    expect(stubs.age).toHaveBeenCalledWith('bit.ly', LIMITS.rdapTimeoutMs);

    const aiUrgency = report.signals.find((s) => s.id === 'ai.urgency');
    expect(aiUrgency).toBeDefined();
    expect(aiUrgency?.source).toBe('ai');
    expect(aiUrgency?.spans?.[0]).toBeDefined();
    if (aiUrgency?.spans?.[0]) {
      const span = aiUrgency.spans[0];
      expect(report.analyzedText.slice(span.start, span.end)).toBe(span.text);
      expect(span.text).toBe('24 saat icinde');
    }

    const hallucinatedSignal = report.signals.find((s) => s.id === 'ai.threat');
    expect(hallucinatedSignal).toBeUndefined();
  });

  it('Demo 3 (Garanti BBVA impersonation + suspicious domain + credentials/OTP) -> band high', async () => {
    const stubs = createStubs();
    const demo3 =
      'Sayin musterimiz, hesabiniz guvenlik nedeniyle askiya alinacaktir. Hemen dogrulayin: https://garantibbva-guvenlik.com.tr-giris.xyz/login Internet bankaciligi sifrenizi ve SMS dogrulama kodunu girin.';

    const report = await analyze(
      {
        text: demo3,
        options: { aiEnabled: true, followRedirects: true },
      },
      stubs
    );

    expect(report.band).toBe('high');
    expect(report.riskScore).toBeGreaterThanOrEqual(70);
    expect(report.urls.length).toBeGreaterThanOrEqual(1);
  });

  it('Official URL alone (https://www.garantibbva.com.tr) -> band low and skips RDAP age lookup', async () => {
    const stubs = createStubs();

    const report = await analyze(
      {
        url: 'https://www.garantibbva.com.tr',
        options: { aiEnabled: true, followRedirects: true },
      },
      stubs
    );

    expect(report.band).toBe('low');
    expect(report.urls).toHaveLength(1);
    expect(report.urls[0].registrableDomain).toBe('garantibbva.com.tr');
    expect(stubs.age).not.toHaveBeenCalled();
  });

  it('drops hallucinated quotes that do not exist in analyzedText', async () => {
    const stubs = createStubs();

    const report = await analyze(
      {
        text: 'Kargonuz 24 saat icinde teslim edilecektir.',
        options: { aiEnabled: true, followRedirects: false },
      },
      stubs
    );

    const aiSignalsInReport = report.signals.filter((s) => s.source === 'ai');
    expect(aiSignalsInReport.some((s) => s.id === 'ai.urgency')).toBe(true);
    expect(aiSignalsInReport.some((s) => s.id === 'ai.threat')).toBe(false);
  });

  it('AI disabled -> ai.used is false, still returns report, and adds metadata.ocr_skipped for images', async () => {
    const stubs = createStubs();
    const demo1 =
      'PTT Kargo: Gonderiniz adres eksikligi nedeniyle depoda bekletilmektedir. 24 saat icinde 9,90 TL gumruk ucretini odemezseniz iade edilecektir: bit.ly/ptt-tr-teslim';

    const report = await analyze(
      {
        text: demo1,
        imageBase64: Buffer.from('fake-png-content').toString('base64'),
        imageMime: 'image/png',
        options: { aiEnabled: false, followRedirects: true },
      },
      stubs
    );

    expect(stubs.gemini).not.toHaveBeenCalled();
    expect(report.ai.used).toBe(false);
    expect(report.band).not.toBe('low');
    const ocrSkipped = report.signals.find((s) => s.id === 'metadata.ocr_skipped');
    expect(ocrSkipped).toBeDefined();
    expect(ocrSkipped?.weight).toBe(0);
    expect(ocrSkipped?.severity).toBe('info');
  });

  it('throws empty_input when no text, url, or image is provided', async () => {
    const stubs = createStubs();

    await expect(
      analyze(
        {
          text: '   ',
          url: '',
          options: { aiEnabled: false, followRedirects: false },
        },
        stubs
      )
    ).rejects.toThrow('empty_input');
  });

  it('throws image_too_large when image exceeds LIMITS.maxImageBytes', async () => {
    const stubs = createStubs();
    const oversizedBase64Length = Math.ceil((LIMITS.maxImageBytes + 1024) / 0.75);
    const oversizedBase64 = 'A'.repeat(oversizedBase64Length);

    await expect(
      analyze(
        {
          imageBase64: oversizedBase64,
          imageMime: 'image/png',
          options: { aiEnabled: false, followRedirects: false },
        },
        stubs
      )
    ).rejects.toThrow('image_too_large');
  });
});

describe('analyze pipeline PII masking (KVKK)', () => {
  const PII_TEXT =
    'Sayin musterimiz kimlik numaraniz 10000000146, iade icin IBAN TR33 0006 1005 1978 6457 8413 26 hesabina gonderilecektir.';

  it('sends masked text to Gemini and keeps report.analyzedText unmasked', async () => {
    const stubs = createStubs();

    const report = await analyze(
      { text: PII_TEXT, options: { aiEnabled: true, followRedirects: false } },
      stubs
    );

    expect(stubs.gemini).toHaveBeenCalledTimes(1);
    const sentInput = stubs.gemini.mock.calls[0][0];
    expect(sentInput.text).not.toContain('10000000146');
    expect(sentInput.text).toContain('[TCKN]');
    expect(sentInput.text).not.toContain('TR33 0006');
    expect(sentInput.text).toContain('[IBAN]');
    // Kullanıcı kendi metnini raporda maskesiz görür.
    expect(report.analyzedText).toContain('10000000146');
    expect(report.analyzedText).toContain('TR33 0006 1005 1978 6457 8413 26');
  });

  it('reports ai.piiMasked item count when AI is used', async () => {
    const stubs = createStubs();

    const report = await analyze(
      { text: PII_TEXT, options: { aiEnabled: true, followRedirects: false } },
      stubs
    );

    expect(report.ai.used).toBe(true);
    expect(report.ai.piiMasked).toBe(2); // 1 TCKN + 1 IBAN
  });

  it('keeps a mask-containing AI quote as a spanless signal', async () => {
    const stubs = createStubs();
    stubs.gemini = vi.fn(async () => ({
      result: {
        ocrText: '',
        claimedBrand: 'PTT Kargo',
        tactics: [
          {
            type: 'sensitive_request' as const,
            // Model maskeli metni gördü; alıntısı maske etiketi içeriyor ve
            // orijinal metne eşlenemez — sinyal korunmalı, span boş kalmalı.
            quote: 'kimlik numaraniz [TCKN]',
            explanation: 'Hassas kimlik numarası talep eden taktik.',
            severity: 'high' as const,
          },
        ],
        visualIssues: [],
        overallAssessment: '',
        recommendations: [],
      },
      model: 'stub',
    }));

    const report = await analyze(
      { text: PII_TEXT, options: { aiEnabled: true, followRedirects: false } },
      stubs
    );

    const signal = report.signals.find((s) => s.id === 'ai.sensitive_request');
    expect(signal).toBeDefined();
    expect(signal?.spans).toBeUndefined();
    expect(signal?.evidence).toContain('[TCKN]');
    // Rapordaki analyzedText hâlâ maskesiz.
    expect(report.analyzedText).toContain('10000000146');
  });
});

describe('matchBrandByNameOrAlias', () => {
  it('tam eşleşme ile markayı bulur (Türkçe büyük/küçük harf duyarsız)', () => {
    expect(matchBrandByNameOrAlias('PTT Kargo')?.id).toBe('ptt');
    expect(matchBrandByNameOrAlias('garanti')?.id).toBe('garanti');
    expect(matchBrandByNameOrAlias('  ZİRAAT  ')?.id).toBe('ziraat');
  });

  it('kelime sınırlı eşleşme: alias sorgu içinde bağımsız kelimeyse bulur', () => {
    expect(matchBrandByNameOrAlias('PTT Kargo uygulamasından duyuru')?.id).toBe('ptt');
    expect(matchBrandByNameOrAlias('Garanti BBVA kurumu adına sms')?.id).toBe('garanti');
  });

  it('genel kelimeler tek başına markaya bağlanmaz', () => {
    expect(matchBrandByNameOrAlias('kargo')).toBeUndefined();
    expect(matchBrandByNameOrAlias('banka')).toBeUndefined();
    expect(matchBrandByNameOrAlias('destek')).toBeUndefined();
    expect(matchBrandByNameOrAlias('müşteri hizmetleri')).toBeUndefined();
  });

  it('marka adının yalnızca alt dizesi geçen sorgu eşleşmez', () => {
    // 'pta' gibi bir alt dize veya bitişik yazım kelime sınırlı eşleşmez.
    expect(matchBrandByNameOrAlias('pttkargo')).toBeUndefined();
    expect(matchBrandByNameOrAlias('bankacılık işlemi')).toBeUndefined();
    expect(matchBrandByNameOrAlias('')).toBeUndefined();
    expect(matchBrandByNameOrAlias('hiçbir kurum adı geçmiyor')).toBeUndefined();
  });
});
