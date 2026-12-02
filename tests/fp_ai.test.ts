// tests/fp_ai.test.ts
// FP düzeltmesi: AI teyit kuralı (AI_UNCORROBORATED_CAP) ve zayıf kimlik
// bilgisi ifadesi (CREDENTIALS_WEAK_WEIGHT) testleri. Örnek metinler canlıda
// yanlış 'Şüpheli' alarmı üreten zararsız bilgilendirme mailleridir.
import { describe, expect, it, vi } from 'vitest';
import type { AiResult } from '@/lib/ai/gemini';
import type { runGemini } from '@/lib/ai/gemini';
import { analyzeText } from '@/lib/analyzers/text';
import { AI_UNCORROBORATED_CAP, AI_WEIGHT_CAP, DEFAULT_THRESHOLDS } from '@/lib/config';
import { analyze } from '@/lib/pipeline';
import { scoreSignals } from '@/lib/scoring';
import type { Signal } from '@/lib/types';

const FATURA =
  'Merhaba,\n\nKasım dönemine ait faturanız oluşturulmuştur.\n\nMuhasebe kayıtlarımızın güncel tutulabilmesi için fatura bilgilerinizi kontrol etmenizi rica ederiz.\n\nHerhangi bir tutarsızlık olması durumunda ilgili birimimizle iletişime geçebilirsiniz.\n\nİyi günler.';
const BASVURU =
  'Sayın Başvuru Sahibi,\n\nBaşvuru süreciniz kapsamında iletilen bilgilerin güncelliğinin kontrol edilmesi gerekmektedir.\n\nDeğerlendirme sürecinde herhangi bir gecikme yaşanmaması için başvuru bilgilerinizin doğruluğunu kontrol etmenizi rica ederiz.\n\nİyi çalışmalar.';
const SIFRE_DEGISTI =
  "Merhaba,\n\nHesabınızın şifresi bugün 14:32'de değiştirildi. Bu işlemi siz yaptıysanız herhangi bir işlem yapmanıza gerek yoktur. Siz yapmadıysanız lütfen destek ekibimizle iletişime geçin.\n\nTeşekkürler.";
const OBS =
  'Merhaba,\n\nÖğrenci bilgi sistemimizde gerçekleştirilen bakım çalışması sonrasında bazı kullanıcıların oturum bilgilerinin yeniden doğrulanması gerekebilir.\n\nDers kayıt döneminde erişim problemi yaşamamanız için sisteme giriş yaparak profil bilgilerinizi kontrol etmenizi öneriyoruz.\n\nİyi çalışmalar.';

function makeSignal(overrides: Partial<Signal> = {}): Signal {
  return {
    id: 'test.signal',
    category: 'domain',
    severity: 'medium',
    weight: 0.5,
    title: 'Test sinyali',
    detail: 'Test detayı',
    source: 'rule',
    ...overrides,
  };
}

function aiSensitiveRequest(weight = 0.25): Signal {
  return makeSignal({
    id: 'ai.sensitive_request',
    category: 'sensitive_data',
    severity: 'medium',
    weight,
    source: 'ai',
  });
}

function aiUrgency(weight = 0.25): Signal {
  return makeSignal({
    id: 'ai.urgency',
    category: 'language',
    severity: 'medium',
    weight,
    source: 'ai',
  });
}

describe('AI teyit kuralı (AI_UNCORROBORATED_CAP)', () => {
  it('yalnızca AI sinyalleri: skor ≤ 20 ve band low (AI şüphesi tek başına Şüpheli yapamaz)', () => {
    const result = scoreSignals([aiSensitiveRequest(), aiUrgency()], {
      thresholds: DEFAULT_THRESHOLDS,
      allDomainsOfficial: false,
    });

    expect(result.riskScore).toBeLessThanOrEqual(Math.round(100 * AI_UNCORROBORATED_CAP));
    expect(result.band).toBe('low');
  });

  it('zayıf kural (0.25) + AI: Q3 bant kilidi → band low, skor ≤ 29', () => {
    const weakRule = makeSignal({
      id: 'lang.urgency',
      category: 'language',
      severity: 'low',
      weight: 0.25,
    });
    const result = scoreSignals([weakRule, aiSensitiveRequest(), aiUrgency()], {
      thresholds: DEFAULT_THRESHOLDS,
      allDomainsOfficial: false,
    });

    // Teyit kuralı devrede (kural riski 25 < 30): nihai skor
    // max(kural, min(birleşik, Şüpheli eşiği − 1)) ile sınırlanır → 29.
    // Teyitsiz AI, zayıf kuralın bandını Düşük'ten yükseltemez.
    expect(result.band).toBe('low');
    expect(result.riskScore).toBeLessThanOrEqual(DEFAULT_THRESHOLDS.suspicious - 1);
  });

  it('güçlü kural (sensitive.card 0.6) + AI: skor eski formülle birebir aynı (72)', () => {
    const strongRule = makeSignal({
      id: 'sensitive.card',
      category: 'sensitive_data',
      severity: 'medium',
      weight: 0.6,
    });
    const result = scoreSignals([strongRule, aiSensitiveRequest(), aiUrgency()], {
      thresholds: DEFAULT_THRESHOLDS,
      allDomainsOfficial: false,
    });

    // Eski formül: kural grubu 0.6 + AI grubu (AI_WEIGHT_CAP'siz, iki 0.25 sinyal)
    // 1 − (1−0.25)·(1−0.25·0.25) = 0.296875; noisy-OR: 1 − 0.4 · 0.703125 = 0.71875 → 72.
    const aiGroupOld = 1 - (1 - 0.25) * (1 - 0.25 * 0.25);
    const expectedOld = Math.round(100 * (1 - (1 - 0.6) * (1 - aiGroupOld)));
    expect(expectedOld).toBe(72);
    expect(result.riskScore).toBe(expectedOld);
    // Kural motoru kendi başına Şüpheliye ulaştığı için AI tavanı AI_WEIGHT_CAP'tir.
    expect(result.riskScore).toBeGreaterThan(100 * AI_UNCORROBORATED_CAP);
    expect(result.riskScore).toBeLessThanOrEqual(100 * AI_WEIGHT_CAP + 40);
  });

  it('AI tavanı kural riski Şüpheli eşiğine ulaştığında kalkar; eşiğin altında Q3 bant kilidi devrede', () => {
    // Kural riski tam 30 (Şüpheli eşiği): tavan devreye girmez, AI eski tavanla eklenir.
    const ruleAtThreshold = makeSignal({
      id: 'lang.urgency',
      category: 'language',
      severity: 'low',
      weight: 0.3,
    });
    const withThresholdRule = scoreSignals([ruleAtThreshold, aiUrgency()], {
      thresholds: DEFAULT_THRESHOLDS,
      allDomainsOfficial: false,
    });
    // Eski formül: 1 − (1−0.3)·(1−0.25) = 0.475 → 48 (AI tavanı 0.35 zaten aşmıyor).
    expect(withThresholdRule.riskScore).toBe(48);

    // Eşiğin hemen altı: kural 25 + AI → Q3 bant kilidi 29 (band low) —
    // teyitsiz AI, kural skorunun bandını artık Şüpheli'ye taşıyamaz.
    const belowThresholdRule = makeSignal({
      id: 'lang.urgency',
      category: 'language',
      severity: 'low',
      weight: 0.25,
    });
    const below = scoreSignals([belowThresholdRule, aiUrgency()], {
      thresholds: DEFAULT_THRESHOLDS,
      allDomainsOfficial: false,
    });
    expect(below.riskScore).toBe(29);
    expect(below.band).toBe('low');
  });
});

describe('zayıf kimlik bilgisi ifadesi (CREDENTIALS_WEAK_WEIGHT)', () => {
  it('OBS: yalnızca genel oturum bilgisi kalıbı → credentials ağırlığı 0.25 ve zayıf işaret notu', () => {
    const signals = analyzeText(OBS);
    const credentials = signals.find((s) => s.id === 'sensitive.credentials');

    expect(credentials).toBeDefined();
    expect(credentials?.weight).toBe(0.25);
    expect(credentials?.severity).toBe('low');
    expect(credentials?.detail).toContain('(Açık şifre/kod talebi ve bağlantı yok; zayıf işaret.)');
  });

  it('FATURA/BASVURU/SIFRE_DEGISTI: ağırlığı >0 kural sinyali yok', () => {
    for (const text of [FATURA, BASVURU, SIFRE_DEGISTI]) {
      const signals = analyzeText(text);
      expect(signals.find((s) => s.id === 'sensitive.credentials')).toBeUndefined();
      expect(signals.filter((s) => s.weight > 0)).toHaveLength(0);
    }
  });

  it('açık şifre/kod talebi olan vakalar 0.6 ile güçlü kalır', () => {
    const withPassword = analyzeText('İnternet bankacılığı şifrenizi ve SMS kodunu girin');
    const passwordCredentials = withPassword.find((s) => s.id === 'sensitive.credentials');
    expect(passwordCredentials?.weight).toBe(0.6);
    expect(passwordCredentials?.detail).not.toContain('zayıf işaret');

    const withLink = analyzeText(
      'oturum bilgilerinizi https://ornek.xyz/login adresinden doğrulayın'
    );
    const linkCredentials = withLink.find((s) => s.id === 'sensitive.credentials');
    expect(linkCredentials?.weight).toBe(0.6);
    expect(linkCredentials?.detail).not.toContain('zayıf işaret');
  });
});

describe('pipeline: AI teyit kuralı rapor sinyali', () => {
  function createStubs(aiResult: AiResult) {
    const gemini = vi.fn<typeof runGemini>(async () => ({
      result: aiResult,
      model: 'stub',
    }));
    const follow = vi.fn(async (url: string) => ({ chain: [url], finalUrl: url }));
    const age = vi.fn(async () => undefined);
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

  it('FATURA + AI (sensitive_request + urgency, medium): band low ve ai.uncorroborated sinyali var', async () => {
    const aiResult: AiResult = {
      ocrText: '',
      claimedBrand: '',
      tactics: [
        {
          type: 'sensitive_request',
          quote: 'fatura bilgilerinizi kontrol etmenizi rica ederiz',
          explanation: 'Bilgi güncelleme talebi tespit edildi.',
          severity: 'medium',
        },
        {
          type: 'urgency',
          quote: 'Herhangi bir tutarsızlık olması durumunda ilgili birimimizle iletişime geçebilirsiniz',
          explanation: 'İşlem baskısı kurulan ifade.',
          severity: 'medium',
        },
      ],
      visualIssues: [],
      overallAssessment: '',
      recommendations: [],
    };
    const stubs = createStubs(aiResult);

    const report = await analyze(
      { text: FATURA, options: { aiEnabled: true, followRedirects: false } },
      stubs
    );

    expect(report.ai.used).toBe(true);
    expect(report.riskScore).toBeLessThanOrEqual(20);
    expect(report.band).toBe('low');

    const uncorroborated = report.signals.find((s) => s.id === 'ai.uncorroborated');
    expect(uncorroborated).toBeDefined();
    expect(uncorroborated?.weight).toBe(0);
    expect(uncorroborated?.severity).toBe('info');
    expect(uncorroborated?.source).toBe('rule');
  });
});
