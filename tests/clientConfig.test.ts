// tests/clientConfig.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidReportShape, bandFor, loadSettings, saveSettings, DEFAULT_SETTINGS } from '@/lib/clientConfig';
import { DEFAULT_THRESHOLDS } from '@/lib/config';
import type { AnalysisReport, Signal } from '@/lib/types';

const BASE_SIGNAL: Signal = {
  id: 'domain.typosquat',
  category: 'domain',
  severity: 'medium',
  weight: 0.75,
  title: 'Alan adı taklidi',
  detail: 'Detay',
  source: 'rule',
};

const VALID_REPORT: AnalysisReport = {
  id: 'report-1',
  createdAt: '2026-01-15T12:00:00.000Z',
  inputKinds: ['text'],
  analyzedText: 'örnek metin',
  riskScore: 45,
  band: 'suspicious',
  verdictTitle: 'Şüpheli içerik',
  summary: 'Özet',
  urls: [
    {
      input: 'https://ornek.com',
      hostname: 'ornek.com',
      registrableDomain: 'ornek.com',
      tld: 'com',
      isPunycode: false,
      skeleton: 'ornek',
      redirectChain: [],
      isShortener: false,
      signals: [],
    },
  ],
  signals: [{ ...BASE_SIGNAL }],
  categoryScores: {
    domain: 45,
    redirect: 0,
    language: 0,
    sensitive_data: 0,
    visual: 0,
    metadata: 0,
    official_source: 0,
  },
  recommendations: ['Resmi kanaldan doğrulayın'],
  ai: { used: false },
  engineVersion: '1.0.0',
};

describe('isValidReportShape', () => {
  it('geçerli raporu kabul eder', () => {
    expect(isValidReportShape(VALID_REPORT)).toBe(true);
  });

  it('urls öğesi nesne değilse reddeder', () => {
    const bad = { ...VALID_REPORT, urls: ['https://ornek.com'] };
    expect(isValidReportShape(bad)).toBe(false);
    expect(isValidReportShape({ ...VALID_REPORT, urls: [{ hostname: 'ornek.com' }] })).toBe(false);
  });

  it('signals öğesi id/title string ve weight number değilse reddeder', () => {
    expect(
      isValidReportShape({ ...VALID_REPORT, signals: [{ ...BASE_SIGNAL, weight: '0.5' }] })
    ).toBe(false);
    expect(
      isValidReportShape({ ...VALID_REPORT, signals: [{ ...BASE_SIGNAL, id: '' }] })
    ).toBe(false);
    expect(
      isValidReportShape({ ...VALID_REPORT, signals: [{ ...BASE_SIGNAL, title: 3 }] })
    ).toBe(false);
  });

  it('recommendations string[] değilse reddeder', () => {
    expect(
      isValidReportShape({ ...VALID_REPORT, recommendations: ['a', 5] })
    ).toBe(false);
  });

  it('geçersiz riskScore / band / ai.used reddeder', () => {
    expect(isValidReportShape({ ...VALID_REPORT, riskScore: Number.NaN })).toBe(false);
    expect(isValidReportShape({ ...VALID_REPORT, band: 'medium' })).toBe(false);
    expect(isValidReportShape({ ...VALID_REPORT, ai: null })).toBe(false);
  });
});

describe('bandFor', () => {
  const thresholds = DEFAULT_THRESHOLDS; // { suspicious: 30, high: 70 }

  it('düşük skor → low', () => {
    expect(bandFor(0, thresholds)).toBe('low');
    expect(bandFor(29, thresholds)).toBe('low');
  });

  it('şüpheli eşiği ve üzeri → suspicious', () => {
    expect(bandFor(30, thresholds)).toBe('suspicious');
    expect(bandFor(69, thresholds)).toBe('suspicious');
  });

  it('yüksek eşiği ve üzeri → high', () => {
    expect(bandFor(70, thresholds)).toBe('high');
    expect(bandFor(100, thresholds)).toBe('high');
  });
});

describe('eşik doğrulama (loadSettings / saveSettings)', () => {
  let storage: Record<string, string>;

  function stubWindow(): void {
    storage = {};
    vi.stubGlobal('window', {
      location: { search: '' },
      localStorage: {
        getItem: (key: string) => storage[key] ?? null,
        setItem: (key: string, value: string) => {
          storage[key] = value;
        },
        removeItem: (key: string) => {
          delete storage[key];
        },
      },
    });
  }

  beforeEach(() => {
    stubWindow();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('bozuk eşikler varsayılana döner (suspicious >= high)', () => {
    storage['od.settings'] = JSON.stringify({ thresholds: { suspicious: 80, high: 40 } });
    expect(loadSettings().thresholds).toEqual(DEFAULT_THRESHOLDS);
  });

  it('aralık dışı eşikler varsayılana döner', () => {
    storage['od.settings'] = JSON.stringify({ thresholds: { suspicious: 0, high: 150 } });
    expect(loadSettings().thresholds).toEqual(DEFAULT_THRESHOLDS);
  });

  it('sayısal olmayan eşik alanı varsayılana döner, geçerli alan korunur', () => {
    storage['od.settings'] = JSON.stringify({ thresholds: { suspicious: 'yirmi', high: 80 } });
    expect(loadSettings().thresholds).toEqual({ suspicious: 30, high: 80 });
  });

  it('geçerli eşikler korunur ve saveSettings yuvarlanmış değer yazar', () => {
    saveSettings({ ...DEFAULT_SETTINGS, thresholds: { suspicious: 25.4, high: 90 } });
    expect(JSON.parse(storage['od.settings']).thresholds).toEqual({ suspicious: 25, high: 90 });
    expect(loadSettings().thresholds).toEqual({ suspicious: 25, high: 90 });
  });
});
