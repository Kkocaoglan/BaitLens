// tests/gemini.test.ts
// runGemini model zinciri ve thinking parametresi testleri — @google/genai stub'lı (ağ yok).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { generateContentMock } = vi.hoisted(() => ({
  generateContentMock: vi.fn(),
}));

vi.mock('@google/genai', () => {
  const Type = {
    OBJECT: 'OBJECT',
    STRING: 'STRING',
    ARRAY: 'ARRAY',
  };
  const ThinkingLevel = {
    MINIMAL: 'MINIMAL',
    LOW: 'LOW',
    MEDIUM: 'MEDIUM',
    HIGH: 'HIGH',
  } as const;
  class GoogleGenAI {
    models = { generateContent: generateContentMock };
  }
  return { GoogleGenAI, Type, ThinkingLevel };
});

import { ThinkingLevel } from '@google/genai';
import { runGemini } from '@/lib/ai/gemini';

const VALID_JSON = JSON.stringify({
  ocrText: '',
  claimedBrand: 'PTT Kargo',
  tactics: [],
  visualIssues: [],
  overallAssessment: 'Genel değerlendirme boş.',
  recommendations: [],
});

function notFoundError(model: string): Error {
  return Object.assign(
    new Error(`models/${model} is not found for API version v1beta, got status: 404 NOT_FOUND`),
    { status: 404 }
  );
}

describe('runGemini model zinciri', () => {
  beforeEach(() => {
    generateContentMock.mockReset();
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    vi.stubEnv('GEMINI_MODEL', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('ilk model 404 verirse sıradaki model kullanılır ve model rapora yazılır', async () => {
    generateContentMock
      .mockRejectedValueOnce(notFoundError('gemini-3.5-flash-lite'))
      .mockResolvedValueOnce({ text: VALID_JSON });

    const res = await runGemini({ text: 'merhaba', ruleContext: '' }, 22000);

    expect(generateContentMock).toHaveBeenCalledTimes(2);
    expect(generateContentMock.mock.calls[0][0].model).toBe('gemini-3.5-flash-lite');
    expect(generateContentMock.mock.calls[1][0].model).toBe('gemini-3.8-flash');
    expect(res.error).toBeUndefined();
    expect(res.result).toBeDefined();
    expect(res.model).toBe('gemini-3.8-flash');
  });

  it('zincirdeki tüm modeller 404 verirse hata döner ve son model raporlanır', async () => {
    generateContentMock
      .mockRejectedValueOnce(notFoundError('gemini-3.5-flash-lite'))
      .mockRejectedValueOnce(notFoundError('gemini-3.8-flash'))
      .mockRejectedValueOnce(notFoundError('gemini-3.6-flash'));

    const res = await runGemini({ text: 'merhaba', ruleContext: '' }, 22000);

    expect(generateContentMock).toHaveBeenCalledTimes(3);
    expect(res.result).toBeUndefined();
    expect(res.model).toBe('gemini-3.6-flash');
    expect(res.error).toContain('404');
    expect(res.error!.length).toBeLessThanOrEqual(300);
  });

  it('GEMINI_MODEL tanımlıysa zincirin başına alınır ve ilk o denenir', async () => {
    vi.stubEnv('GEMINI_MODEL', 'gemini-ozel-model');
    generateContentMock.mockResolvedValueOnce({ text: VALID_JSON });

    const res = await runGemini({ text: 'merhaba', ruleContext: '' }, 22000);

    expect(generateContentMock).toHaveBeenCalledTimes(1);
    expect(generateContentMock.mock.calls[0][0].model).toBe('gemini-ozel-model');
    expect(res.model).toBe('gemini-ozel-model');
  });
});

describe('runGemini thinking parametresi', () => {
  beforeEach(() => {
    generateContentMock.mockReset();
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    vi.stubEnv('GEMINI_MODEL', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('400 INVALID_ARGUMENT alınınca aynı model parametresiz bir kez tekrar denenir', async () => {
    generateContentMock
      .mockRejectedValueOnce(
        Object.assign(
          new Error(' thinkingConfig is not supported for this model (400 INVALID_ARGUMENT)'),
          { status: 400 }
        )
      )
      .mockResolvedValueOnce({ text: VALID_JSON });

    const res = await runGemini({ text: 'merhaba', ruleContext: '' }, 22000);

    expect(generateContentMock).toHaveBeenCalledTimes(2);
    expect(generateContentMock.mock.calls[0][0].model).toBe('gemini-3.5-flash-lite');
    expect(generateContentMock.mock.calls[1][0].model).toBe('gemini-3.5-flash-lite');

    const firstConfig = generateContentMock.mock.calls[0][0].config;
    const secondConfig = generateContentMock.mock.calls[1][0].config;
    expect(firstConfig.thinkingConfig).toBeDefined();
    expect(secondConfig.thinkingConfig).toBeUndefined();

    expect(res.error).toBeUndefined();
    expect(res.result).toBeDefined();
    expect(res.model).toBe('gemini-3.5-flash-lite');
  });

  it('ilk istek thinkingConfig ile gönderilir', async () => {
    generateContentMock.mockResolvedValueOnce({ text: VALID_JSON });

    await runGemini({ text: 'merhaba', ruleContext: '' }, 22000);

    const config = generateContentMock.mock.calls[0][0].config;
    expect(config.thinkingConfig).toEqual({ thinkingLevel: ThinkingLevel.MINIMAL });
    expect(config.responseMimeType).toBe('application/json');
    expect(config.responseSchema).toBeDefined();
  });
});

describe('runGemini geçici servis hataları ve zaman aşımı bütçesi', () => {
  beforeEach(() => {
    generateContentMock.mockReset();
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    vi.stubEnv('GEMINI_MODEL', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  function serviceError(status: number, message: string): Error {
    return Object.assign(new Error(message), { status });
  }

  it('ilk model 503 UNAVAILABLE verirse sıradaki model kullanılır', async () => {
    generateContentMock
      .mockRejectedValueOnce(
        serviceError(
          503,
          '503 UNAVAILABLE: models/gemini-3.5-flash-lite is currently experiencing high demand. Please try again later.'
        )
      )
      .mockResolvedValueOnce({ text: VALID_JSON });

    const res = await runGemini({ text: 'merhaba', ruleContext: '' }, 22000);

    expect(generateContentMock).toHaveBeenCalledTimes(2);
    expect(generateContentMock.mock.calls[0][0].model).toBe('gemini-3.5-flash-lite');
    expect(generateContentMock.mock.calls[1][0].model).toBe('gemini-3.8-flash');
    expect(res.error).toBeUndefined();
    expect(res.result).toBeDefined();
    expect(res.model).toBe('gemini-3.8-flash');
  });

  it('ilk model 429 RESOURCE_EXHAUSTED verirse sıradaki model kullanılır', async () => {
    generateContentMock
      .mockRejectedValueOnce(
        serviceError(
          429,
          '429 RESOURCE_EXHAUSTED: Quota exceeded for models/gemini-3.5-flash-lite.'
        )
      )
      .mockResolvedValueOnce({ text: VALID_JSON });

    const res = await runGemini({ text: 'merhaba', ruleContext: '' }, 22000);

    expect(generateContentMock).toHaveBeenCalledTimes(2);
    expect(generateContentMock.mock.calls[1][0].model).toBe('gemini-3.8-flash');
    expect(res.error).toBeUndefined();
    expect(res.result).toBeDefined();
    expect(res.model).toBe('gemini-3.8-flash');
  });

  it('ilk model 500 INTERNAL verirse sıradaki model kullanılır', async () => {
    generateContentMock
      .mockRejectedValueOnce(serviceError(500, '500 INTERNAL: An internal error has occurred.'))
      .mockResolvedValueOnce({ text: VALID_JSON });

    const res = await runGemini({ text: 'merhaba', ruleContext: '' }, 22000);

    expect(generateContentMock).toHaveBeenCalledTimes(2);
    expect(generateContentMock.mock.calls[1][0].model).toBe('gemini-3.8-flash');
    expect(res.error).toBeUndefined();
    expect(res.result).toBeDefined();
    expect(res.model).toBe('gemini-3.8-flash');
  });

  it('ilk deneme zaman aşımına uğrarsa ikinci model kalan sürede denenir', async () => {
    vi.useFakeTimers();
    // İlk model hiç yanıt vermez → ilk deneme bütçenin %60'ında zaman aşımına uğrar.
    generateContentMock
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValueOnce({ text: VALID_JSON });

    const promise = runGemini({ text: 'merhaba', ruleContext: '' }, 1000);
    await vi.advanceTimersByTimeAsync(600);
    const res = await promise;

    expect(generateContentMock).toHaveBeenCalledTimes(2);
    expect(generateContentMock.mock.calls[0][0].model).toBe('gemini-3.5-flash-lite');
    expect(generateContentMock.mock.calls[1][0].model).toBe('gemini-3.8-flash');
    expect(res.error).toBeUndefined();
    expect(res.result).toBeDefined();
    expect(res.model).toBe('gemini-3.8-flash');
  });

  it('ilk iki model de zaman aşımına uğrarsa tek son tarih aşılır ve timeout hatası döner', async () => {
    vi.useFakeTimers();
    // Her çağrı hiç yanıt vermez → toplam süre tek son tarihi aşamaz.
    generateContentMock.mockImplementation(() => new Promise(() => {}));

    const promise = runGemini({ text: 'merhaba', ruleContext: '' }, 1000);
    await vi.advanceTimersByTimeAsync(1000);
    const res = await promise;

    // İkinci model kalan bütçeyle denendi; üçüncü modele süre kalmadı.
    expect(generateContentMock).toHaveBeenCalledTimes(2);
    expect(generateContentMock.mock.calls[1][0].model).toBe('gemini-3.8-flash');
    expect(res.result).toBeUndefined();
    expect(res.error).toBe('timeout');
    expect(res.model).toBe('gemini-3.8-flash');
  });
});
