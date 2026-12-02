// tests/round3.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { primaryAction } from '@/lib/actionCard';
import { intentSignals } from '@/lib/analyzers/intent';
import { classifyQrPayload, decodeQrFromImageData, qrSignals } from '@/lib/analyzers/qr';
import { clearUsomCache, lookupUsom, usomNote, usomSignal } from '@/lib/analyzers/usom';
import type { AnalysisReport, Signal, UsomResult } from '@/lib/types';

function makeSignal(overrides: Partial<Signal> & Pick<Signal, 'id' | 'title'>): Signal {
  return {
    category: 'domain',
    severity: 'medium',
    weight: 0.5,
    detail: 'Detay',
    source: 'rule',
    ...overrides,
  };
}

function makeReport(overrides: Partial<AnalysisReport> = {}): AnalysisReport {
  return {
    id: 'rep-1',
    createdAt: '2026-11-29T10:00:00.000Z',
    inputKinds: ['url'],
    analyzedText: 'https://ornek.com',
    riskScore: 10,
    band: 'low',
    verdictTitle: 'Durum',
    summary: 'Özet',
    urls: [],
    signals: [],
    categoryScores: {
      domain: 0,
      redirect: 0,
      language: 0,
      sensitive_data: 0,
      visual: 0,
      metadata: 0,
      official_source: 0,
    },
    recommendations: [],
    ai: { used: false },
    engineVersion: '1.0.0',
    ...overrides,
  };
}

describe('USOM threat intelligence', () => {
  beforeEach(() => {
    clearUsomCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('does not match substring-only domain rows like ptt-avm-sepet-alisveris.com against ptt.gov.tr', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        totalCount: 1,
        models: [
          {
            id: 1,
            url: 'ptt-avm-sepet-alisveris.com',
            type: 'domain',
            desc: 'BP',
            source: 'SB',
            date: '2026-11-29 02:32:51.4218',
            criticality_level: 4,
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await lookupUsom(
      {
        hostname: 'ptt.gov.tr',
        registrableDomain: 'ptt.gov.tr',
        urlNoScheme: 'ptt.gov.tr/giris',
      },
      2500,
    );

    expect(res.checked).toBe(true);
    expect(res.listed).toBe(false);
    expect(res.entries).toEqual([]);
  });

  it('matches exact domain and subdomains for domain-type USOM entries', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        totalCount: 1,
        models: [
          {
            id: 1,
            url: 'ptt-avm-sepet-alisveris.com',
            type: 'domain',
            desc: 'BP',
            source: 'SB',
            date: '2026-11-29 02:32:51.4218',
            criticality_level: 4,
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await lookupUsom(
      {
        hostname: 'odeme.ptt-avm-sepet-alisveris.com',
        registrableDomain: 'ptt-avm-sepet-alisveris.com',
        urlNoScheme: 'odeme.ptt-avm-sepet-alisveris.com/kart',
      },
      2500,
    );

    expect(res.checked).toBe(true);
    expect(res.listed).toBe(true);
    expect(res.entries[0]).toMatchObject({
      url: 'ptt-avm-sepet-alisveris.com',
      type: 'domain',
      desc: 'BP',
      descTitle: 'Bankacılık - Oltalama',
      source: 'SGB',
      criticality: 4,
    });
  });

  it('matches url-type entries after normalization and avoids prefix false positives', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        totalCount: 1,
        models: [
          {
            id: 2,
            url: 'bit.ly/VAKIFBANK',
            type: 'url',
            desc: 'BP',
            source: 'IH',
            date: '2026-11-29 01:00:00',
            criticality_level: 2,
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const exactHit = await lookupUsom(
      {
        hostname: 'bit.ly',
        registrableDomain: 'bit.ly',
        urlNoScheme: 'https://bit.ly/VAKIFBANK',
      },
      2500,
    );
    expect(exactHit.listed).toBe(true);
    expect(exactHit.entries[0]?.source).toBe('İhbar');

    const nonMatch = await lookupUsom(
      {
        hostname: 'bit.ly',
        registrableDomain: 'bit.ly',
        urlNoScheme: 'bit.ly/VAKIFBANK2',
      },
      2500,
    );
    expect(nonMatch.listed).toBe(false);
  });

  it('uses hostname when registrableDomain is empty and matches ip entries', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        totalCount: 1,
        models: [
          {
            id: 3,
            url: '185.10.20.30',
            type: 'ip',
            desc: 'MI',
            source: 'US',
            date: '2026-11-28 12:00:00',
            criticality_level: 1,
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await lookupUsom(
      {
        hostname: '185.10.20.30',
        registrableDomain: '',
        urlNoScheme: '185.10.20.30/panel',
      },
      2500,
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('q=185.10.20.30');
    expect(res.listed).toBe(true);
    expect(res.entries[0]?.descTitle).toBe('Zararlı Yazılım Barındıran / Yayan IP');
  });

  it('returns checked: false on timeout or fetch error without throwing', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('Request timed out'));
    vi.stubGlobal('fetch', fetchMock);

    const res = await lookupUsom(
      {
        hostname: 'zamanasimi.com',
        registrableDomain: 'zamanasimi.com',
        urlNoScheme: 'zamanasimi.com',
      },
      100,
    );

    expect(res.checked).toBe(false);
    expect(res.listed).toBe(false);
    expect(res.entries).toEqual([]);
    expect(res.error).toContain('timed out');
  });

  it('serves cached responses for repeated lookups on the same query', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        totalCount: 1,
        models: [
          {
            id: 10,
            url: 'sahte-kargo.com',
            type: 'domain',
            desc: 'PH',
            source: 'US',
            date: '2026-11-29 04:15:00',
            criticality_level: 3,
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const target = {
      hostname: 'sahte-kargo.com',
      registrableDomain: 'sahte-kargo.com',
      urlNoScheme: 'sahte-kargo.com',
    };

    const first = await lookupUsom(target, 2500);
    const second = await lookupUsom(target, 2500);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first.listed).toBe(true);
    expect(second.listed).toBe(true);
  });

  it('builds usomSignal with Turkish details and usomNote with non-safety disclaimer', () => {
    const listedResult: UsomResult = {
      checked: true,
      listed: true,
      entries: [
        {
          url: 'ptt-avm-sepet-alisveris.com',
          type: 'domain',
          desc: 'BP',
          descTitle: 'Bankacılık - Oltalama',
          source: 'SGB',
          date: '2026-11-29 02:32:51.4218',
          criticality: 4,
        },
      ],
    };

    const sig = usomSignal(listedResult, 'ptt-avm-sepet-alisveris.com');
    expect(sig).not.toBeNull();
    expect(sig?.id).toBe('threat_intel.usom');
    expect(sig?.category).toBe('official_source');
    expect(sig?.severity).toBe('critical');
    expect(sig?.weight).toBe(0.95);
    expect(sig?.title).toBe('USOM kara listesinde');
    expect(sig?.detail).toContain('Bankacılık - Oltalama');
    expect(sig?.detail).toContain('29.11.2026');
    expect(sig?.evidence).toBe(
      'usom: ptt-avm-sepet-alisveris.com | BP | SGB | 2026-11-29 02:32:51.4218',
    );
    expect(usomNote(listedResult)).toBeNull();

    const cleanResult: UsomResult = { checked: true, listed: false, entries: [] };
    expect(usomSignal(cleanResult, 'ornek.com')).toBeNull();

    const note = usomNote(cleanResult);
    expect(note).not.toBeNull();
    expect(note?.id).toBe('threat_intel.usom_clean');
    expect(note?.weight).toBe(0);
    expect(note?.severity).toBe('info');
    expect(note?.detail.toLowerCase()).toContain('güvenli olduğu anlamına gelmez');
  });
});

describe('intentSignals', () => {
  it('emits intent.credential_harvest when brand impersonation and credential/payment intent coexist', () => {
    const signals: Signal[] = [
      makeSignal({ id: 'domain.typosquat', title: 'Benzer alan adı' }),
      makeSignal({ id: 'ai.impersonation.logo', title: 'Yapay zekâ marka taklidi', source: 'ai' }),
      makeSignal({ id: 'domain.brand_keyword', title: 'Alan adında marka' }),
      makeSignal({
        id: 'sensitive.credentials',
        category: 'sensitive_data',
        weight: 0.6,
        title: 'Şifre talebi',
      }),
      makeSignal({
        id: 'lang.payment_request',
        category: 'language',
        weight: 0.35,
        title: 'Ödeme talebi',
      }),
    ];

    const result = intentSignals(signals);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: 'intent.credential_harvest',
      category: 'sensitive_data',
      source: 'rule',
      severity: 'critical',
      weight: 0.8,
      title: 'Marka taklidi + bilgi toplama niyeti',
      evidence: 'Benzer alan adı, Yapay zekâ marka taklidi + Şifre talebi, Ödeme talebi',
    });
  });

  it('returns empty array when only one side is present or sensitive_data has weight 0', () => {
    expect(
      intentSignals([makeSignal({ id: 'domain.homoglyph', title: 'Homoglyph alan adı' })]),
    ).toEqual([]);

    expect(
      intentSignals([
        makeSignal({
          id: 'sensitive.card',
          category: 'sensitive_data',
          weight: 0.6,
          title: 'Kart bilgisi',
        }),
      ]),
    ).toEqual([]);

    expect(
      intentSignals([
        makeSignal({ id: 'threat_intel.usom', title: 'USOM kara listesinde' }),
        makeSignal({
          id: 'sensitive.info',
          category: 'sensitive_data',
          weight: 0,
          title: 'Bilgi notu',
        }),
      ]),
    ).toEqual([]);
  });
});

describe('QR analyzer', () => {
  it('classifies https and bare domain payloads as url with normalized href', () => {
    const httpsInfo = classifyQrPayload('  https://garantibbva.com.tr/giris  ');
    expect(httpsInfo.kind).toBe('url');
    expect(httpsInfo.url).toBe('https://garantibbva.com.tr/giris');

    const bareInfo = classifyQrPayload('ptt-kargo-takip.com/onay');
    expect(bareInfo.kind).toBe('url');
    expect(bareInfo.url).toBe('https://ptt-kargo-takip.com/onay');
  });

  it('classifies sms: and SMSTO: payloads with phone number and premium fee warning', () => {
    const smsInfo = classifyQrPayload('sms:+905551234567?body=ONAY');
    expect(smsInfo.kind).toBe('sms');
    expect(smsInfo.warnings[0]).toContain('+905551234567');
    expect(smsInfo.warnings[0]?.toLowerCase()).toContain('ücretli/premium');

    const smstoInfo = classifyQrPayload('SMSTO:3456:ABONE');
    expect(smstoInfo.kind).toBe('sms');
    expect(smstoInfo.warnings[0]).toContain('3456');
  });

  it('classifies WIFI payloads, exposes SSID, and masks password completely', () => {
    const wifiInfo = classifyQrPayload('WIFI:T:WPA;S:Ucretsiz_Kafe;P:CokGizliSifre99;;');
    expect(wifiInfo.kind).toBe('wifi');
    expect(wifiInfo.display).toContain('Ucretsiz_Kafe');
    expect(wifiInfo.display).not.toContain('CokGizliSifre99');
    expect(wifiInfo.warnings.join(' ')).toContain('Ucretsiz_Kafe');
    expect(wifiInfo.warnings.join(' ')).toContain('ortadaki adam');
    expect(wifiInfo.warnings.join(' ')).not.toContain('CokGizliSifre99');
  });

  it('classifies dangerous schemes as dangerous without setting url', () => {
    const jsInfo = classifyQrPayload('javascript:alert(1)');
    expect(jsInfo.kind).toBe('dangerous');
    expect(jsInfo.url).toBeUndefined();
    expect(jsInfo.warnings[0]?.toLowerCase()).toContain('tehlikeli şema');
  });

  it('classifies plain text and sanitizes control characters and length in display', () => {
    const textInfo = classifyQrPayload('Merhaba\n\tDünya 123.45');
    expect(textInfo.kind).toBe('text');
    expect(textInfo.display).toBe('Merhaba Dünya 123.45');

    const longText = classifyQrPayload('a'.repeat(250));
    expect(longText.kind).toBe('text');
    expect(longText.display.length).toBe(200);
    expect(longText.display.endsWith('…')).toBe(true);
  });

  it('emits qrSignals for dangerous and non-url (sms/tel/wifi) payloads', () => {
    const infos = [
      classifyQrPayload('javascript:alert(1)'),
      classifyQrPayload('tel:+908501234567'),
      classifyQrPayload('https://ornek.com'),
    ];
    const signals = qrSignals(infos);

    expect(signals).toHaveLength(2);
    expect(signals[0]?.id).toBe('qr.dangerous_scheme');
    expect(signals[0]?.category).toBe('domain');
    expect(signals[0]?.weight).toBe(0.7);
    expect(signals[1]?.id).toBe('qr.non_url_payload');
    expect(signals[1]?.category).toBe('language');
    expect(signals[1]?.weight).toBe(0.3);
  });

  it('decodes QR from a quadrant when full image decoder returns null', () => {
    const width = 100;
    const height = 100;
    const pixels = new Uint8ClampedArray(width * height * 4);
    // Mark pixel (75, 75) inside the bottom-right quadrant (50..100, 50..100)
    const markerIndex = (75 * width + 75) * 4;
    pixels[markerIndex] = 255;

    const fakeDecoder = vi.fn((buf: Uint8ClampedArray, w: number, h: number) => {
      if (w === 100 && h === 100) {
        return null;
      }
      if (w === 50 && h === 50) {
        const localIdx = (25 * w + 25) * 4;
        if (buf[localIdx] === 255) {
          return { data: 'https://poster-qr.example/kampanya' };
        }
      }
      return null;
    });

    const decoded = decodeQrFromImageData(pixels, width, height, fakeDecoder);
    expect(decoded).toEqual(['https://poster-qr.example/kampanya']);
    expect(fakeDecoder).toHaveBeenCalled();
  });
});

describe('primaryAction', () => {
  it('builds danger action with curated officialUrl when high band has claimedBrand', () => {
    const report = makeReport({
      band: 'high',
      riskScore: 85,
      claimedBrand: {
        brandId: 'garanti',
        name: 'Garanti BBVA',
        officialDomains: ['garantibbva.com.tr'],
        officialChannels: ['Garanti BBVA Mobil'],
      },
    });

    const action = primaryAction(report);
    expect(action.tone).toBe('danger');
    expect(action.title).toBe('Bu bağlantıyı açmayın, bilgi girmeyin');
    expect(action.officialUrl).toBe('https://garantibbva.com.tr');
    expect(action.officialLabel).toBe('Resmi siteye git: garantibbva.com.tr');
    expect(action.body).toContain('Garanti BBVA');
  });

  it('starts body with USOM notice and adds secondary recovery advice for sensitive_data', () => {
    const report = makeReport({
      band: 'high',
      riskScore: 95,
      signals: [
        makeSignal({
          id: 'threat_intel.usom',
          category: 'official_source',
          severity: 'critical',
          weight: 0.95,
          title: 'USOM kara listesinde',
        }),
        makeSignal({
          id: 'sensitive.card',
          category: 'sensitive_data',
          severity: 'high',
          weight: 0.6,
          title: 'Kart bilgisi talebi',
        }),
      ],
    });

    const action = primaryAction(report);
    expect(action.tone).toBe('danger');
    expect(action.body.startsWith('Bu adres USOM kara listesinde.')).toBe(true);
    expect(action.secondary).toBe(
      'Bilgi girdiyseniz: bankanızı hemen arayın, şifrenizi değiştirin, kartınızı kapattırın.',
    );
  });

  it('returns caution action for suspicious band', () => {
    const report = makeReport({
      band: 'suspicious',
      riskScore: 45,
      claimedBrand: {
        brandId: 'ptt',
        name: 'PTT',
        officialDomains: ['ptt.gov.tr'],
        officialChannels: ['444 1 788'],
      },
    });

    const action = primaryAction(report);
    expect(action.tone).toBe('caution');
    expect(action.title).toBe('Emin olmadan tıklamayın');
    expect(action.body).toContain('PTT');
    expect(action.officialUrl).toBe('https://ptt.gov.tr');
  });

  it('returns ok action for low band and never claims the content is safe/güvenli', () => {
    const report = makeReport({ band: 'low', riskScore: 5 });

    const action = primaryAction(report);
    expect(action.tone).toBe('ok');
    expect(action.title).toBe('Belirgin bir oltalama izi yok');
    expect(action.title.toLowerCase()).not.toContain('güvenli');
    expect(action.body.toLowerCase()).not.toContain('güvenli');
    expect(action.body.toLowerCase()).not.toContain('safe');
  });
});
