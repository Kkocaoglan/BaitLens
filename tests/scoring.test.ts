// tests/scoring.test.ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildRecommendations, buildSummary } from '@/lib/advice';
import { domainAgeDays, domainAgeSignal } from '@/lib/analyzers/rdap';
import { followRedirects, redirectSignals } from '@/lib/analyzers/redirect';
import { AI_WEIGHT_CAP, DEFAULT_THRESHOLDS, OFFICIAL_DOMAIN_FACTOR } from '@/lib/config';
import { dedupeSignals, scoreSignals, sortSignals, verdictTitle } from '@/lib/scoring';
import type { ClaimedBrand, Signal, SignalCategory } from '@/lib/types';

const mockLookup = vi.fn();

vi.mock('node:dns/promises', () => ({
  lookup: (...args: unknown[]) => mockLookup(...args),
}));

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

const ALL_CATEGORIES: SignalCategory[] = [
  'domain',
  'redirect',
  'language',
  'sensitive_data',
  'visual',
  'metadata',
  'official_source',
];

afterEach(() => {
  vi.restoreAllMocks();
  mockLookup.mockReset();
});

describe('scoring', () => {
  it('returns 0 and low band when signals array is empty', () => {
    const result = scoreSignals([], {
      thresholds: DEFAULT_THRESHOLDS,
      allDomainsOfficial: false,
    });

    expect(result.riskScore).toBe(0);
    expect(result.band).toBe('low');
    expect(Object.keys(result.categoryScores).sort()).toEqual([...ALL_CATEGORIES].sort());
    for (const cat of ALL_CATEGORIES) {
      expect(result.categoryScores[cat]).toBe(0);
    }
  });

  it('scores a single signal with weight 0.5 as 50', () => {
    const result = scoreSignals([makeSignal({ id: 'domain.young', weight: 0.5 })], {
      thresholds: DEFAULT_THRESHOLDS,
      allDomainsOfficial: false,
    });

    expect(result.riskScore).toBe(50);
    expect(result.band).toBe('suspicious');
    expect(result.categoryScores.domain).toBe(50);
  });

  it('combines two 0.5 weight signals from different groups with noisy-OR to 75', () => {
    const result = scoreSignals(
      [
        makeSignal({ id: 'domain.young', category: 'domain', weight: 0.5 }),
        makeSignal({ id: 'lang.threat', category: 'language', weight: 0.5 }),
      ],
      {
        thresholds: DEFAULT_THRESHOLDS,
        allDomainsOfficial: false,
      },
    );

    expect(result.riskScore).toBe(75);
    expect(result.band).toBe('high');
    expect(result.categoryScores.domain).toBe(50);
    expect(result.categoryScores.language).toBe(50);
  });

  it('two dependent signals in the same group combine sub-additively (group formula)', () => {
    const result = scoreSignals(
      [
        makeSignal({ id: 'domain.young', category: 'domain', weight: 0.5 }),
        makeSignal({ id: 'domain.at_symbol', category: 'domain', weight: 0.5 }),
      ],
      {
        thresholds: DEFAULT_THRESHOLDS,
        allDomainsOfficial: false,
      },
    );

    // g = 1 − (1 − 0.5) · (1 − 0.25 · 0.5) = 0.5625 → 56; bağımsız noisy-OR'daki
    // 75 yerine bağımlı kanıt küçük katkı verir.
    expect(result.riskScore).toBe(56);
    expect(result.categoryScores.domain).toBe(75); // kategori skoru eski mantıkta kalır (UI uyumu)
  });

  it('clamps AI-sourced signal weights to AI_WEIGHT_CAP (0.35)', () => {
    // Şüpheli eşiği 0 → AI teyit kuralı devreye girmez; burada yalnızca
    // tekil AI sinyalinin 0.35'e kırpılması sınanır.
    const result = scoreSignals(
      [makeSignal({ id: 'ai.urgency', category: 'language', source: 'ai', weight: 0.9 })],
      {
        thresholds: { suspicious: 0, high: DEFAULT_THRESHOLDS.high },
        allDomainsOfficial: false,
      },
    );

    expect(result.riskScore).toBe(Math.round(100 * AI_WEIGHT_CAP));
    expect(result.riskScore).toBe(35);
    expect(result.categoryScores.language).toBe(35);
  });

  it('AI teyit kuralı: kural kanıtı yokken tek AI sinyali en fazla 20 (Düşük) verir', () => {
    const result = scoreSignals(
      [makeSignal({ id: 'ai.urgency', category: 'language', source: 'ai', weight: 0.9 })],
      { thresholds: DEFAULT_THRESHOLDS, allDomainsOfficial: false },
    );
    expect(result.riskScore).toBe(20);
    expect(result.band).toBe('low');
  });

  it('caps the whole AI group: three 0.35 AI signals together stay at 35 (AI alone cannot reach high)', () => {
    const result = scoreSignals(
      [
        makeSignal({ id: 'ai.urgency', category: 'language', source: 'ai', weight: 0.35 }),
        makeSignal({ id: 'ai.threat', category: 'language', source: 'ai', weight: 0.35 }),
        makeSignal({ id: 'ai.impersonation', category: 'language', source: 'ai', weight: 0.35 }),
      ],
      {
        thresholds: DEFAULT_THRESHOLDS,
        allDomainsOfficial: false,
      },
    );

    expect(result.riskScore).toBeLessThanOrEqual(35);
  });

  it('groups dependent brand evidence: brand_keyword + mismatch + typosquat stays around 0.8, not 0.97+', () => {
    const result = scoreSignals(
      [
        makeSignal({ id: 'domain.brand_keyword', weight: 0.45 }),
        makeSignal({ id: 'official_source.mismatch', category: 'official_source', weight: 0.7 }),
        makeSignal({ id: 'domain.typosquat', weight: 0.75 }),
      ],
      {
        thresholds: DEFAULT_THRESHOLDS,
        allDomainsOfficial: false,
      },
    );

    expect(result.riskScore).toBeGreaterThanOrEqual(78);
    expect(result.riskScore).toBeLessThanOrEqual(85);
    expect(result.riskScore).toBe(82);
  });

  it('USOM listing alone scores at least 95', () => {
    const result = scoreSignals(
      [makeSignal({ id: 'threat_intel.usom', category: 'metadata', weight: 0.95 })],
      {
        thresholds: DEFAULT_THRESHOLDS,
        allDomainsOfficial: false,
      },
    );

    expect(result.riskScore).toBeGreaterThanOrEqual(95);
  });

  it('writes a marginal integer contribution per signal (group members contribute little)', () => {
    const signals: Signal[] = [
      makeSignal({ id: 'domain.typosquat', weight: 0.75 }),
      makeSignal({ id: 'domain.brand_keyword', weight: 0.45 }),
      makeSignal({ id: 'threat_intel.usom', category: 'metadata', weight: 0.95 }),
    ];

    const result = scoreSignals(signals, {
      thresholds: DEFAULT_THRESHOLDS,
      allDomainsOfficial: false,
    });

    const typosquat = result.contributions.get('domain.typosquat');
    const keyword = result.contributions.get('domain.brand_keyword');
    const usom = result.contributions.get('threat_intel.usom');

    expect(typosquat).toBeDefined();
    expect(Number.isInteger(typosquat)).toBe(true);
    // Aynı grubun zayıf üyesi daha az katkı verir; güçlü sinyal ve bağımsız
    // USOM kanıtı daha çok katkı verir.
    expect(keyword ?? 0).toBeLessThan(typosquat ?? 0);
    expect(usom ?? 0).toBeGreaterThan(keyword ?? 0);
  });

  it('applies OFFICIAL_DOMAIN_FACTOR only when no sensitive_data signal is present', () => {
    const nonSensitive = scoreSignals(
      [makeSignal({ id: 'lang.threat', category: 'language', weight: 0.6 })],
      {
        thresholds: DEFAULT_THRESHOLDS,
        allDomainsOfficial: true,
      },
    );
    expect(nonSensitive.riskScore).toBe(Math.round(60 * OFFICIAL_DOMAIN_FACTOR));

    const withSensitive = scoreSignals(
      [
        makeSignal({
          id: 'sensitive.credentials',
          category: 'sensitive_data',
          weight: 0.6,
        }),
      ],
      {
        thresholds: DEFAULT_THRESHOLDS,
        allDomainsOfficial: true,
      },
    );
    expect(withSensitive.riskScore).toBe(60);
  });

  it('changes band according to provided thresholds', () => {
    const signals = [makeSignal({ id: 'domain.young', weight: 0.5 })];

    const strict = scoreSignals(signals, {
      thresholds: { suspicious: 20, high: 50 },
      allDomainsOfficial: false,
    });
    expect(strict.band).toBe('high');

    const lenient = scoreSignals(signals, {
      thresholds: { suspicious: 60, high: 90 },
      allDomainsOfficial: false,
    });
    expect(lenient.band).toBe('low');
  });

  it('populates every SignalCategory key in categoryScores', () => {
    const result = scoreSignals(
      [
        makeSignal({ id: 'lang.urgency', category: 'language', weight: 0.3 }),
        makeSignal({ id: 'redirect.too_many', category: 'redirect', weight: 0.2 }),
      ],
      {
        thresholds: DEFAULT_THRESHOLDS,
        allDomainsOfficial: false,
      },
    );

    expect(Object.keys(result.categoryScores).sort()).toEqual([...ALL_CATEGORIES].sort());
    expect(result.categoryScores.language).toBe(30);
    expect(result.categoryScores.redirect).toBe(20);
    expect(result.categoryScores.domain).toBe(0);
    expect(result.categoryScores.sensitive_data).toBe(0);
    expect(result.categoryScores.visual).toBe(0);
    expect(result.categoryScores.metadata).toBe(0);
    expect(result.categoryScores.official_source).toBe(0);
  });

  it('deduplicates signals by id keeping highest weight and merging up to 8 unique spans', () => {
    const spansA = Array.from({ length: 5 }, (_, i) => ({
      start: i * 10,
      end: i * 10 + 4,
      text: `a${i}`,
    }));
    const spansB = [
      { start: 0, end: 4, text: 'a0' }, // duplicate of spansA[0]
      ...Array.from({ length: 6 }, (_, i) => ({
        start: 100 + i * 10,
        end: 100 + i * 10 + 4,
        text: `b${i}`,
      })),
    ];

    const deduped = dedupeSignals([
      makeSignal({
        id: 'lang.urgency',
        category: 'language',
        severity: 'low',
        weight: 0.25,
        title: 'Düşük öncelik',
        spans: spansA,
      }),
      makeSignal({
        id: 'lang.urgency',
        category: 'language',
        severity: 'medium',
        weight: 0.4,
        title: 'Yüksek öncelik',
        spans: spansB,
      }),
      makeSignal({ id: 'domain.typosquat', weight: 0.75 }),
    ]);

    expect(deduped).toHaveLength(2);
    const merged = deduped.find((s) => s.id === 'lang.urgency');
    expect(merged?.weight).toBe(0.4);
    expect(merged?.title).toBe('Yüksek öncelik');
    expect(merged?.spans).toHaveLength(8);
  });

  it('sorts signals by weight descending then severity descending and returns Turkish verdict titles', () => {
    const sorted = sortSignals([
      makeSignal({ id: 'a', weight: 0.3, severity: 'low' }),
      makeSignal({ id: 'b', weight: 0.3, severity: 'high' }),
      makeSignal({ id: 'c', weight: 0.7, severity: 'medium' }),
    ]);

    expect(sorted.map((s) => s.id)).toEqual(['c', 'b', 'a']);
    expect(verdictTitle('high')).toBe('Yüksek oltalama riski');
    expect(verdictTitle('suspicious')).toBe('Şüpheli içerik');
    expect(verdictTitle('low')).toBe('Belirgin risk işareti bulunamadı');
  });
});

describe('advice', () => {
  it('returns 4-7 unique recommendations and mentions officialDomains when claimed is given', () => {
    const claimed: ClaimedBrand = {
      brandId: 'garanti',
      name: 'Garanti BBVA',
      officialDomains: ['garantibbva.com.tr'],
      officialChannels: ['Garanti BBVA Mobil', '444 0 333'],
    };

    const highRecs = buildRecommendations({
      signals: [
        makeSignal({ id: 'sensitive.card', category: 'sensitive_data', weight: 0.6 }),
        makeSignal({ id: 'sensitive.otp', category: 'sensitive_data', weight: 0.6 }),
        makeSignal({ id: 'domain.typosquat', category: 'domain', weight: 0.75 }),
      ],
      band: 'high',
      claimed,
      hasUrl: true,
    });

    expect(highRecs.length).toBeGreaterThanOrEqual(4);
    expect(highRecs.length).toBeLessThanOrEqual(7);
    expect(new Set(highRecs).size).toBe(highRecs.length);
    expect(highRecs.some((r) => r.includes('garantibbva.com.tr'))).toBe(true);
    expect(highRecs.some((r) => r.includes('Garanti BBVA Mobil'))).toBe(true);

    const lowRecs = buildRecommendations({
      signals: [],
      band: 'low',
      hasUrl: false,
    });
    expect(lowRecs.length).toBeGreaterThanOrEqual(4);
    expect(lowRecs.length).toBeLessThanOrEqual(7);
    expect(new Set(lowRecs).size).toBe(lowRecs.length);
  });

  it('builds a deterministic 2-3 sentence summary citing top signal titles', () => {
    const summary = buildSummary({
      band: 'high',
      riskScore: 84,
      topSignals: [
        makeSignal({ id: 'domain.homoglyph', title: 'Benzer karakterli sahte alan adı' }),
        makeSignal({ id: 'sensitive.otp', title: 'Tek kullanımlık kod talebi' }),
        makeSignal({ id: 'lang.urgency', title: 'Aciliyet baskısı' }),
      ],
    });

    expect(summary).toContain('84/100');
    expect(summary).toContain('Benzer karakterli sahte alan adı');
    expect(summary).toContain('Tek kullanımlık kod talebi');
    expect(summary).toContain('Aciliyet baskısı');
  });
});

describe('redirect and rdap analyzers', () => {
  const stubRegistrableDomain = (u: string): string => {
    const hostname = new URL(u).hostname.toLowerCase();
    const parts = hostname.split('.');
    return parts.slice(-2).join('.');
  };

  it('detects cross-domain and too-many redirect signals', () => {
    const crossSignals = redirectSignals(
      ['https://www.a.com/start', 'https://a.com/mid', 'https://login.b.xyz/form'],
      stubRegistrableDomain,
    );

    expect(crossSignals).toHaveLength(1);
    expect(crossSignals[0]?.id).toBe('redirect.cross_domain');
    expect(crossSignals[0]?.evidence).toBe('a.com -> b.xyz');
    expect(crossSignals[0]?.category).toBe('redirect');
    expect(crossSignals[0]?.source).toBe('rule');

    const manySignals = redirectSignals(
      [
        'https://a.com/1',
        'https://a.com/2',
        'https://a.com/3',
        'https://b.xyz/4',
      ],
      stubRegistrableDomain,
    );

    expect(manySignals.map((s) => s.id)).toEqual(['redirect.cross_domain', 'redirect.too_many']);
  });

  it('blocks SSRF targets in followRedirects and preserves chain so far', async () => {
    const directLoopback = await followRedirects('http://127.0.0.1/admin', {
      maxHops: 5,
      timeoutMs: 1000,
    });
    expect(directLoopback.error).toBe('blocked_private_address');
    expect(directLoopback.chain).toEqual([]);

    const localhostBlocked = await followRedirects('http://localhost:8080/', {
      maxHops: 5,
      timeoutMs: 1000,
    });
    expect(localhostBlocked.error).toBe('blocked_private_address');

    const ipv6Mapped = await followRedirects('http://[::ffff:10.0.0.1]/', {
      maxHops: 5,
      timeoutMs: 1000,
    });
    expect(ipv6Mapped.error).toBe('blocked_private_address');

    mockLookup
      .mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }])
      .mockResolvedValueOnce([{ address: '169.254.169.254', family: 4 }]);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: 'https://metadata.example.com/latest' },
      }),
    );

    const redirectedToPrivate = await followRedirects('https://public.example.com/go', {
      maxHops: 5,
      timeoutMs: 1000,
    });
    expect(redirectedToPrivate.error).toBe('blocked_private_address');
    expect(redirectedToPrivate.chain).toEqual(['https://public.example.com/go']);
  });

  it('evaluates domain age from RDAP and emits domain.young below 30 days', async () => {
    const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000).toISOString();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          events: [{ eventAction: 'registration', eventDate: tenDaysAgo }],
        }),
        { status: 200 },
      ),
    );

    const days = await domainAgeDays('yeni-site.xyz', 1000);
    expect(days).toBe(10);

    const youngSignal = domainAgeSignal(days, 'yeni-site.xyz');
    expect(youngSignal?.id).toBe('domain.young');
    expect(youngSignal?.detail).toContain('10');

    expect(domainAgeSignal(120, 'eski-site.com')).toBeNull();
    expect(domainAgeSignal(undefined, 'bilinmeyen.com')).toBeNull();
  });
});
