// tests/shareReport.test.ts — F2: paylaşım özeti kodlama/çözme birim testleri.
import { describe, expect, it } from 'vitest';
import {
  buildShareSummary,
  buildShareText,
  buildShareUrl,
  decodeShareSummary,
  encodeShareSummary,
} from '@/lib/shareReport';
import type { AnalysisReport } from '@/lib/types';

// Tam bir AnalysisReport'un paylaşımla ilgisi olmayan alanlarını dolduran
// minimum örnek. analyzedText ve urls[0].input KASITLI olarak gizli bilgi içerir:
// bunların kodlanan özete asla sızmaması aşağıda doğrulanır.
const SECRET_TEXT = 'KREDİ KARTIM 5555 4444 3333 2222 ve TCKN 12345678901 gizli metin';
const SECRET_URL = 'https://gizli-site.example.com/oturum-ac?token=abc123';

function makeReport(overrides: Partial<AnalysisReport> = {}): AnalysisReport {
  return {
    id: 'rep-1',
    createdAt: '2026-11-29T10:00:00.000Z',
    inputKinds: ['text', 'url'],
    analyzedText: SECRET_TEXT,
    riskScore: 78,
    band: 'high',
    verdictTitle: 'Yüksek oltalama riski',
    summary: 'Özet metni paylaşılmaz.',
    urls: [
      {
        input: SECRET_URL,
        hostname: 'gizli-site.example.com',
        registrableDomain: 'example.com',
        tld: 'com',
        isPunycode: false,
        skeleton: 'example',
        redirectChain: [],
        isShortener: false,
        signals: [],
      },
    ],
    signals: [
      {
        id: 'a',
        category: 'language',
        severity: 'high',
        weight: 0.6,
        title: 'Aciliyet dili',
        detail: 'd',
        source: 'rule',
      },
      {
        id: 'b',
        category: 'domain',
        severity: 'high',
        weight: 0.75,
        title: 'Marka taklidi alan adı',
        detail: 'd',
        source: 'rule',
      },
    ],
    categoryScores: {
      domain: 0,
      redirect: 0,
      language: 0,
      sensitive_data: 0,
      visual: 0,
      metadata: 0,
      official_source: 0,
    },
    recommendations: ['Öneri bir', 'Öneri iki', 'Öneri üç', 'Öneri dört'],
    ai: { used: false },
    engineVersion: '1.0.0',
    ...overrides,
  };
}

describe('shareReport — gidiş-dönüş (roundtrip)', () => {
  it('özet kodlanıp çözüldüğünde aynı alanlarla geri gelir', () => {
    const summary = buildShareSummary(makeReport());
    const code = encodeShareSummary(summary);
    expect(code).not.toBe('');
    expect(decodeShareSummary(code)).toEqual(summary);
  });

  it('ağırlığı en yüksek 3 sinyal ve ilk 3 öneri seçilir', () => {
    const summary = buildShareSummary(makeReport());
    expect(summary.signals).toEqual(['Marka taklidi alan adı', 'Aciliyet dili']);
    expect(summary.advice).toEqual(['Öneri bir', 'Öneri iki', 'Öneri üç']);
    expect(summary.score).toBe(78);
    expect(summary.band).toBe('high');
    expect(summary.domainName).toBe('example.com');
  });

  it('trust bileşenleri varsa özete alınır', () => {
    const report = makeReport({
      trust: {
        domain: {
          score: 90,
          level: 'high',
          factors: [],
          publisherVerified: true,
        },
        content: { score: 65, band: 'suspicious', analyzed: true, sources: ['message'], topSignals: [] },
        confidence: 'limited',
        platformAbuse: true,
        headline: 'x',
      },
    });
    const decoded = decodeShareSummary(encodeShareSummary(buildShareSummary(report)));
    expect(decoded?.domainTrust).toBe(90);
    expect(decoded?.contentRisk).toBe(65);
  });

  it('paylaşım bağlantısı /r#<kod> biçimindedir', () => {
    const url = buildShareUrl(buildShareSummary(makeReport()), 'https://app.example');
    expect(url.startsWith('https://app.example/r#')).toBe(true);
    const fragment = url.split('#')[1] ?? '';
    expect(fragment).not.toContain('/');
    expect(fragment).not.toContain('+');
    expect(decodeShareSummary(fragment)).not.toBeNull();
  });

  it('paylaşım metni bant etiketi, ilk gerekçe ve bağlantıyı içerir', () => {
    const summary = buildShareSummary(makeReport());
    const text = buildShareText(summary, 'https://app.example/r#xyz');
    expect(text).toContain('Yüksek risk');
    expect(text).toContain('Marka taklidi alan adı');
    expect(text).toContain('https://app.example/r#xyz');
  });
});

describe('shareReport — bozuk girdi', () => {
  it('boş, geçersiz karakterli ve kırılmış kodlar çökmeden null döner', () => {
    expect(decodeShareSummary('')).toBeNull();
    expect(decodeShareSummary('!!!')).toBeNull();
    expect(decodeShareSummary('bmFtZQ')).toBeNull(); // geçersiz JSON
    expect(decodeShareSummary('WzEsMiwzXQ')).toBeNull(); // JSON ama nesne değil
  });

  it('eksik/yanlış alanlı özetler reddedilir', () => {
    const cases: unknown[] = [
      { v: 1, score: 50 }, // band yok
      { v: 1, score: 'otuz', band: 'low', verdict: '', signals: [], advice: [], at: '', kinds: [] },
      { v: 1, score: 50, band: 'ortada', verdict: '', signals: [], advice: [], at: '', kinds: [] },
      { v: 2, score: 50, band: 'low', verdict: '', signals: [], advice: [], at: '', kinds: [] },
      { v: 1, score: 50, band: 'low', verdict: '', signals: [], advice: [], at: '', kinds: ['ftp'] },
    ];
    for (const c of cases) {
      const code = encodeShareSummary(c as never);
      expect(decodeShareSummary(code)).toBeNull();
    }
  });

  it('JSON parçası (kırık base64 sonu) null döner', () => {
    const code = encodeShareSummary(buildShareSummary(makeReport()));
    expect(decodeShareSummary(code.slice(0, Math.max(1, code.length - 4)))).toBeNull();
  });
});

describe('shareReport — gizlilik: metin ve tam URL ASLA kodlanmaz', () => {
  it('çözülen özette gizli metin ve tam URL yer almaz', () => {
    const decoded = decodeShareSummary(encodeShareSummary(buildShareSummary(makeReport())));
    expect(decoded).not.toBeNull();
    const serialized = JSON.stringify(decoded);
    expect(serialized).not.toContain('KREDİ KARTIM');
    expect(serialized).not.toContain('5555 4444 3333 2222');
    expect(serialized).not.toContain('12345678901');
    expect(serialized).not.toContain('gizli-site');
    expect(serialized).not.toContain('oturum-ac');
    expect(serialized).not.toContain('token=abc123');
    expect(serialized).not.toContain('https://');
    // Yalnızca kayıtlı alan adı taşınır:
    expect(serialized).toContain('example.com');
    // analyzedText alanı hiç üretilmez:
    expect(Object.keys(decoded ?? {})).not.toContain('analyzedText');
    expect(Object.keys(decoded ?? {})).not.toContain('summary');
    expect(Object.keys(decoded ?? {})).not.toContain('urls');
  });

  it('raporun özet alanlarına eklenen hassas içerik kodda görünmez', () => {
    const report = makeReport({
      summary: 'HASSAS ÖZET İÇERİĞİ',
      urls: [
        {
          input: 'https://kisi-adi.example.org/dosya?gizli=1',
          hostname: 'kisi-adi.example.org',
          registrableDomain: 'example.org',
          tld: 'org',
          isPunycode: false,
          skeleton: '',
          redirectChain: [],
          isShortener: false,
          signals: [],
        },
      ],
    });
    const code = encodeShareSummary(buildShareSummary(report));
    // Kod çözülerek kontrol edilir (base64 kendisi her zaman opaktır;
    // önemli olan kodlanmış VERİDE bu dizgelerin olmamasıdır).
    const decodedJson = JSON.stringify(decodeShareSummary(code));
    expect(decodedJson).not.toContain('HASSAS ÖZET İÇERİĞİ');
    expect(decodedJson).not.toContain('kisi-adi');
    expect(decodedJson).not.toContain('dosya');
    expect(decodedJson).not.toContain('gizli=1');
    expect(decodedJson).toContain('example.org');
  });
});
