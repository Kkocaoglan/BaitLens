// tests/url.test.ts
import { describe, it, expect } from 'vitest';
import { damerauLevenshtein } from '@/lib/analyzers/levenshtein';
import { toSkeleton, hasNonAscii } from '@/lib/analyzers/homoglyph';
import {
  BRANDS,
  USER_CONTENT_HOSTS,
  findBrandByDomain,
  findBrandsInText,
} from '@/lib/data/brands';
import {
  normalizeUrl,
  analyzeUrl,
  severityFor,
  isOfficialDomain,
} from '@/lib/analyzers/url';

describe('damerauLevenshtein', () => {
  it('handles adjacent transpositions with cost 1', () => {
    expect(damerauLevenshtein('abcd', 'abdc')).toBe(1);
  });

  it('computes optimal string alignment distance on edge cases', () => {
    expect(damerauLevenshtein('', 'abc')).toBe(3);
    expect(damerauLevenshtein('garantibbva', 'garantibbva')).toBe(0);
    expect(damerauLevenshtein('ca', 'abc')).toBe(3);
  });
});

describe('homoglyph & toSkeleton', () => {
  it('maps Cyrillic lookalikes to ASCII skeleton', () => {
    expect(toSkeleton('\u0440\u0430ypal')).toBe('paypal');
    expect(hasNonAscii('\u0440\u0430ypal.com')).toBe(true);
    expect(hasNonAscii('paypal.com')).toBe(false);
  });

  it('decodes punycode labels, Turkish letters, digits, and multi-char confusables', () => {
    // xn--trendyl-f1a.com decodes to trendyöl.com
    expect(toSkeleton('xn--trendyl-f1a.com')).toBe('trendyol.com');
    expect(toSkeleton('rnicrosoft-1035.vv-cl')).toBe('microsoft-loes.w-d');
    expect(toSkeleton('İğüşöçIı')).toBe('igusocii');
  });
});

describe('brands & text matching', () => {
  it('contains at least 22 real brands and finds domains accurately', () => {
    expect(BRANDS.length).toBeGreaterThanOrEqual(22);
    expect(findBrandByDomain('garantibbva.com.tr')?.id).toBe('garanti');
    expect(isOfficialDomain('turkiye.gov.tr')).toBe(true);
    expect(isOfficialDomain('turkiye.gov.tr.evil.top')).toBe(false);
  });

  it('finds Turkish-cased brands in text uniquely with longest alias first', () => {
    const matches = findBrandsInText(
      'GARANTİ BBVA ve İş Bankası hesabınız için PTT Kargo ödemesi'
    );
    const ids = matches.map((b) => b.id);
    expect(ids).toContain('garanti');
    expect(ids).toContain('isbank');
    expect(ids).toContain('ptt');
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('normalizeUrl & severityFor', () => {
  it('normalizes missing schemes, trims trailing punctuation, and rejects non-http(s)', () => {
    expect(normalizeUrl('garantibbva.com.tr),.')?.href).toBe('https://garantibbva.com.tr/');
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('ftp://example.com/file')).toBeNull();
    expect(normalizeUrl('   ')).toBeNull();
  });

  it('maps weights to expected severities', () => {
    expect(severityFor(0.85)).toBe('high');
    expect(severityFor(0.7)).toBe('high');
    expect(severityFor(0.45)).toBe('medium');
    expect(severityFor(0.2)).toBe('low');
    expect(severityFor(0.1)).toBe('info');
  });
});

describe('analyzeUrl', () => {
  it('marks garantibbva.com.tr as official with only domain.official signal', () => {
    const result = analyzeUrl('garantibbva.com.tr');
    expect(result.matchedBrand).toEqual({
      brandId: 'garanti',
      officialDomain: 'garantibbva.com.tr',
      distance: 0,
      kind: 'exact_official',
    });
    expect(result.signals).toHaveLength(1);
    expect(result.signals[0]?.id).toBe('domain.official');
    expect(result.signals[0]?.weight).toBe(0);
    expect(result.signals[0]?.severity).toBe('info');
    expect(result.redirectChain).toEqual(['garantibbva.com.tr']);
    expect(result.domainAgeDays).toBeUndefined();
  });

  it('marks www.google.com as official', () => {
    const result = analyzeUrl('www.google.com');
    expect(result.matchedBrand?.kind).toBe('exact_official');
    expect(result.matchedBrand?.brandId).toBe('google');
    expect(result.signals.map((s) => s.id)).toEqual(['domain.official']);
  });

  it('detects typosquat or homoglyph on garantlbbva.com.tr', () => {
    const result = analyzeUrl('garantlbbva.com.tr');
    const ids = result.signals.map((s) => s.id);
    expect(ids.some((id) => id === 'domain.typosquat' || id === 'domain.homoglyph')).toBe(true);
    expect(result.matchedBrand?.brandId).toBe('garanti');
  });

  it('xn--trendyl-f1a.com (trendyöl.com) → homoglif DEĞİL, zayıf brand_alt_tld sinyali', () => {
    // Yalnızca Türkçe aksanlı etiket (ö) gerçek karıştırılabilir karakter değildir;
    // resmi etiket iskeletine eşitse zayıf brand_alt_tld sinyali verilir.
    const result = analyzeUrl('https://xn--trendyl-f1a.com');
    const ids = result.signals.map((s) => s.id);
    expect(result.isPunycode).toBe(true);
    expect(ids).toContain('domain.punycode');
    expect(ids).not.toContain('domain.homoglyph');
    expect(ids).toContain('domain.brand_alt_tld');
    expect(result.matchedBrand?.brandId).toBe('trendyol');
  });

  it('detects brand_in_subdomain, suspicious_tld, and phish_keywords on ziraatbank subdomain impersonation', () => {
    const result = analyzeUrl('https://ziraatbank.com.tr.hesap-dogrula.top/login');
    const ids = result.signals.map((s) => s.id);
    expect(ids).toContain('domain.brand_in_subdomain');
    expect(ids).toContain('domain.suspicious_tld');
    expect(ids).toContain('domain.phish_keywords');
    expect(result.matchedBrand?.brandId).toBe('ziraat');
    expect(result.matchedBrand?.kind).toBe('subdomain');
  });

  it('detects ip_host and no_https on http://192.168.1.10/odeme', () => {
    const result = analyzeUrl('http://192.168.1.10/odeme');
    const ids = result.signals.map((s) => s.id);
    expect(ids).toContain('domain.ip_host');
    expect(ids).toContain('domain.no_https');
    expect(ids).toContain('domain.phish_keywords');
  });

  it('detects shortener on bit.ly/abc', () => {
    const result = analyzeUrl('bit.ly/abc');
    const ids = result.signals.map((s) => s.id);
    expect(result.isShortener).toBe(true);
    expect(ids).toContain('domain.shortener');
  });

  it('detects brand_keyword on ptt-kargo-takip.com without double-emitting typosquat/homoglyph', () => {
    const result = analyzeUrl('ptt-kargo-takip.com');
    const ids = result.signals.map((s) => s.id);
    expect(ids).toContain('domain.brand_keyword');
    expect(ids).not.toContain('domain.typosquat');
    expect(ids).not.toContain('domain.homoglyph');
    expect(result.matchedBrand?.brandId).toBe('ptt');
    expect(result.matchedBrand?.kind).toBe('keyword');
  });

  it('detects homoglyph or typosquat on trendyoI.com (capital I)', () => {
    const result = analyzeUrl('trendyoI.com');
    const ids = result.signals.map((s) => s.id);
    expect(ids.some((id) => id === 'domain.homoglyph' || id === 'domain.typosquat')).toBe(true);
    expect(result.matchedBrand?.brandId).toBe('trendyol');
  });

  it('emits no high or critical signals for benign example.com', () => {
    const result = analyzeUrl('example.com');
    expect(result.matchedBrand).toBeUndefined();
    expect(
      result.signals.every((s) => s.severity !== 'high' && s.severity !== 'critical')
    ).toBe(true);
  });

  it('detects @ symbol in authority, many subdomains, and long URLs', () => {
    const atResult = analyzeUrl('https://garantibbva.com.tr@evil.top/giris');
    expect(atResult.signals.map((s) => s.id)).toContain('domain.at_symbol');
    expect(atResult.signals.map((s) => s.id)).toContain('domain.suspicious_tld');

    const longSubResult = analyzeUrl(`https://a.b.c.d.example.com/${'x'.repeat(90)}`);
    const longIds = longSubResult.signals.map((s) => s.id);
    expect(longIds).toContain('domain.many_subdomains');
    expect(longIds).toContain('domain.long_url');
  });

  it('flags docs.google.com/forms/d/x as trusted platform with no user_content_host or domain.official', () => {
    expect(USER_CONTENT_HOSTS).toContain('docs.google.com');
    expect(USER_CONTENT_HOSTS).toContain('web.app');

    // QA2 (Q4): güvenilir platform adreslerinde user_content_host çift cezası
    // üretilmez; yerine ağırlık 0 domain.trusted_platform bilgi sinyali gelir.
    const result = analyzeUrl('docs.google.com/forms/d/x');
    const ids = result.signals.map((s) => s.id);
    expect(ids).toContain('domain.trusted_platform');
    expect(ids).not.toContain('domain.user_content_host');
    expect(ids).not.toContain('domain.official');
    expect(result.isUserContentHost).toBeUndefined();
    expect(result.trustedPlatform).toBe('Google Dokümanlar');
    expect(result.matchedBrand).toBeUndefined();
    // URL bağlamında güvenilir platform eşleşmesi resmi muameleyi kaldırır
    // (×0.5 alan adı indirimi uygulanmaz).
    expect(isOfficialDomain('google.com', 'https://docs.google.com/forms/d/x')).toBe(false);
  });

  it('still treats https://www.google.com as official', () => {
    const result = analyzeUrl('https://www.google.com');
    const ids = result.signals.map((s) => s.id);
    expect(ids).toEqual(['domain.official']);
    expect(ids).not.toContain('domain.user_content_host');
    expect(result.matchedBrand?.kind).toBe('exact_official');
    expect(result.matchedBrand?.brandId).toBe('google');
    expect(isOfficialDomain('google.com', 'https://www.google.com')).toBe(true);
  });

  it('detects user_content_host and brand_keyword on garanti-bonus.web.app', () => {
    const result = analyzeUrl('garanti-bonus.web.app');
    const ids = result.signals.map((s) => s.id);
    expect(ids).toContain('domain.user_content_host');
    expect(ids).toContain('domain.brand_keyword');
    expect(ids).not.toContain('domain.official');
    expect(result.isUserContentHost).toBe(true);
    expect(result.matchedBrand?.brandId).toBe('garanti');
    expect(result.matchedBrand?.kind).toBe('keyword');
  });
});
