// tests/k4.test.ts
// Küçük kriz P-K4: homoglif / punycode (xn--) ve karışık alfabe tespiti.
import { describe, expect, it } from 'vitest';
import {
  toSkeleton,
  analyzeConfusables,
  hasSubstitutionSkeletonChange,
} from '@/lib/analyzers/homoglyph';
import { analyzeUrl } from '@/lib/analyzers/url';
import { analyze } from '@/lib/pipeline';
import type { AnalysisReport } from '@/lib/types';

// Karıştırılabilir karakterler code point'lerle üretilir (kaynak kod ASCII güvenli
// kalır; hangi karakter olduğu yoruma yazılmıştır):
const CYRILLIC_A = String.fromCharCode(0x0430); // а U+0430
const CYRILLIC_R = String.fromCharCode(0x0440); // р U+0440
const CYRILLIC_E = String.fromCharCode(0x0435); // е U+0435
const CYRILLIC_PALOCHKA = String.fromCharCode(0x04cf); // ӏ U+04CF
const GREEK_OMICRON = String.fromCharCode(0x03bf); // ο U+03BF
const ARMENIAN_O = String.fromCharCode(0x0585); // օ U+0585

// аррӏе (Kiril apple taklidi)
const CYRILLIC_APPLE_LABEL = `${CYRILLIC_A}${CYRILLIC_R}${CYRILLIC_R}${CYRILLIC_PALOCHKA}${CYRILLIC_E}`;
// яндекс.рф (saf Kiril alan adı)
const PURE_CYRILLIC_DOMAIN = `${String.fromCharCode(0x044f)}${String.fromCharCode(0x043d)}${String.fromCharCode(0x0434)}${String.fromCharCode(0x0435)}${String.fromCharCode(0x043a)}${String.fromCharCode(0x0441)}.${String.fromCharCode(0x0440)}${String.fromCharCode(0x0444)}`;

// Ağsız pipeline bağımlılıkları (precision.test.ts ile aynı stub'lar).
function networkFreeDeps() {
  return {
    gemini: undefined,
    follow: async (u: string) => ({ chain: [u], finalUrl: u }),
    age: async () => undefined,
    usom: async () => ({ checked: true, listed: false, entries: [] }),
    landing: async () => ({
      fetched: false,
      passwordFields: 0,
      cardFields: 0,
      tcknFields: 0,
      forms: [],
      obfuscatedJs: 0,
    }),
    cert: async () => undefined,
    domainAgeLookup: false,
  };
}

async function score(input: { url?: string; text?: string }): Promise<AnalysisReport> {
  return analyze(
    {
      ...(input.text !== undefined ? { text: input.text } : {}),
      ...(input.url !== undefined ? { url: input.url } : {}),
      options: { aiEnabled: false, followRedirects: true },
    },
    networkFreeDeps()
  );
}

describe('P-K4: analyzeConfusables (homoglif/punycode raporu)', () => {
  it('Kiril "а" tek harf (g' + CYRILLIC_A + 'rantibbva) → mixed_script + U+0430', () => {
    const report = analyzeConfusables('g' + CYRILLIC_A + 'rantibbva.com.tr');
    expect(report.mixedScript).toBe(true);
    expect(report.confusables.length).toBeGreaterThan(0);
    const first = report.confusables[0]!;
    expect(first.char).toBe(CYRILLIC_A);
    expect(first.codePoint).toBe('U+0430');
    expect(first.script).toBe('Cyrillic');
    expect(first.looksLike).toBe('a');
    expect(report.scripts).toContain('Latin');
    expect(report.scripts).toContain('Cyrillic');
    expect(report.isPunycode).toBe(true);
    expect(report.asciiHost).toContain('xn--');
    expect(report.unicodeHost).toBe('g' + CYRILLIC_A + 'rantibbva.com.tr');
  });

  it('tamamen Kiril etiket (' + CYRILLIC_APPLE_LABEL + ') mixed_script DEĞİL ama confusables dolu', () => {
    const report = analyzeConfusables(CYRILLIC_APPLE_LABEL + '.com');
    expect(report.mixedScript).toBe(false);
    expect(report.confusables.length).toBeGreaterThanOrEqual(4);
    expect(report.skeleton).toBe('apple.com');
    expect(report.isPunycode).toBe(true);
  });

  it('xn-- girdisi → isPunycode, unicodeHost doğru', () => {
    const report = analyzeConfusables('xn--80ak6aa92e.com');
    expect(report.isPunycode).toBe(true);
    expect(report.unicodeHost).toBe(CYRILLIC_APPLE_LABEL + '.com');
    expect(report.asciiHost).toBe('xn--80ak6aa92e.com');
    expect(report.skeleton).toBe('apple.com');
  });

  it('Yunan omikron (g' + GREEK_OMICRON + 'ogle.com) → yakalanır', () => {
    const report = analyzeConfusables('g' + GREEK_OMICRON + 'ogle.com');
    expect(report.mixedScript).toBe(true);
    const omicron = report.confusables.find((c) => c.script === 'Greek');
    expect(omicron).toBeDefined();
    expect(omicron?.codePoint).toBe('U+03BF');
    expect(omicron?.looksLike).toBe('o');
  });

  it('Ermeni օ (g' + ARMENIAN_O + 'ogle.com) → yakalanır', () => {
    const report = analyzeConfusables('g' + ARMENIAN_O + 'ogle.com');
    expect(report.mixedScript).toBe(true);
    const armenian = report.confusables.find((c) => c.script === 'Armenian');
    expect(armenian).toBeDefined();
    expect(armenian?.codePoint).toBe('U+0585');
    expect(armenian?.looksLike).toBe('o');
  });

  it('Türkçe IDN (türkiye.gov.tr) → mixed_script yok, Türkçe harfler confusables listesinde değil', () => {
    const report = analyzeConfusables('türkiye.gov.tr');
    expect(report.mixedScript).toBe(false);
    expect(report.confusables).toEqual([]);
    expect(report.scripts).not.toContain('Cyrillic');
    expect(report.skeleton).toBe('turkiye.gov.tr');
  });

  it('saf Kiril alan adı (' + PURE_CYRILLIC_DOMAIN + ') → mixed_script yok, Kiril alfabe raporlanır', () => {
    const report = analyzeConfusables(PURE_CYRILLIC_DOMAIN);
    expect(report.mixedScript).toBe(false);
    expect(report.scripts).toContain('Cyrillic');
    expect(report.isPunycode).toBe(true);
  });

  it('ASCII normal alan adı → confusables boş, punycode yok', () => {
    const report = analyzeConfusables('example.com');
    expect(report.isPunycode).toBe(false);
    expect(report.mixedScript).toBe(false);
    expect(report.confusables).toEqual([]);
    expect(report.scripts).toEqual(['Latin']);
    expect(report.unicodeHost).toBe('example.com');
    expect(report.asciiHost).toBe('example.com');
  });

  it('Türkçe IDN punycode girdisi (xn--trendyl-f1a.com) → unicodeHost çözülür, confusables boş', () => {
    const report = analyzeConfusables('xn--trendyl-f1a.com');
    expect(report.isPunycode).toBe(true);
    expect(report.unicodeHost).toBe('trendyöl.com');
    expect(report.mixedScript).toBe(false);
    expect(report.confusables).toEqual([]);
    expect(report.skeleton).toBe(toSkeleton('trendyöl.com'));
  });

  it('raporun iskeleti unicodeHost iskeletiyle tutarlı', () => {
    const report = analyzeConfusables('g' + CYRILLIC_A + 'rantibbva.com.tr');
    expect(report.skeleton).toBe(toSkeleton(report.unicodeHost));
  });
});

describe('P-K4: analyzeUrl bulguları ve sinyaller', () => {
  it('Kiril garanti → domain.mixed_script + domain.homoglyph + confusables raporu', () => {
    const finding = analyzeUrl('https://g' + CYRILLIC_A + 'rantibbva.com.tr');
    const ids = finding.signals.map((s) => s.id);
    expect(ids).toContain('domain.mixed_script');
    expect(ids).toContain('domain.homoglyph');
    expect(ids).toContain('domain.punycode');
    expect(finding.confusables?.mixedScript).toBe(true);
    // Marka taklidi varken punycode sinyali tam ağırlığını korur (0.6).
    const punycodeSignal = finding.signals.find((s) => s.id === 'domain.punycode');
    expect(punycodeSignal?.weight).toBe(0.6);
    const mixedSignal = finding.signals.find((s) => s.id === 'domain.mixed_script');
    expect(mixedSignal?.weight).toBe(0.7);
  });

  it('xn--80ak6aa92e.com (аррӏе) → homoglif, apple taklidi, isPunycode', () => {
    const finding = analyzeUrl('https://xn--80ak6aa92e.com');
    const ids = finding.signals.map((s) => s.id);
    expect(ids).toContain('domain.homoglyph');
    expect(finding.matchedBrand?.brandId).toBe('apple');
    expect(finding.matchedBrand?.kind).toBe('homoglyph');
    expect(finding.confusables?.isPunycode).toBe(true);
    expect(finding.confusables?.unicodeHost).toBe(CYRILLIC_APPLE_LABEL + '.com');
  });

  it('p' + CYRILLIC_A + 'ypal.com → homoglif paypal + karışık alfabe', () => {
    const finding = analyzeUrl('https://p' + CYRILLIC_A + 'ypal.com');
    const ids = finding.signals.map((s) => s.id);
    expect(ids).toContain('domain.homoglyph');
    expect(finding.matchedBrand?.brandId).toBe('paypal');
    expect(ids).toContain('domain.mixed_script');
  });

  it('Yunan g' + GREEK_OMICRON + 'ogle.com → domain.mixed_script üretilir', () => {
    const finding = analyzeUrl('https://g' + GREEK_OMICRON + 'ogle.com');
    const ids = finding.signals.map((s) => s.id);
    expect(ids).toContain('domain.mixed_script');
    expect(ids).toContain('domain.homoglyph');
  });

  it('meşru Türkçe IDN (türkiye.gov.tr) → mixed_script yok, punycode yalnız bilgi (0.1)', () => {
    const finding = analyzeUrl('https://türkiye.gov.tr');
    const ids = finding.signals.map((s) => s.id);
    expect(ids).not.toContain('domain.mixed_script');
    expect(ids).not.toContain('domain.homoglyph');
    expect(finding.confusables?.mixedScript).toBe(false);
    const punycodeSignal = finding.signals.find((s) => s.id === 'domain.punycode');
    expect(punycodeSignal?.weight).toBe(0.1);
    expect(punycodeSignal?.severity).toBe('info');
  });

  it('meşru Türkçe IDN (çiçeksepeti.com) → düşük sinyal, taklit yok', () => {
    const finding = analyzeUrl('https://çiçeksepeti.com');
    const ids = finding.signals.map((s) => s.id);
    expect(ids).not.toContain('domain.mixed_script');
    expect(ids).not.toContain('domain.homoglyph');
    const punycodeSignal = finding.signals.find((s) => s.id === 'domain.punycode');
    expect(punycodeSignal?.weight).toBe(0.1);
  });

  it('saf Kiril alan adı (' + PURE_CYRILLIC_DOMAIN + ') → mixed_script yok, punycode ağırlığı 0.2', () => {
    const finding = analyzeUrl('https://' + PURE_CYRILLIC_DOMAIN);
    const ids = finding.signals.map((s) => s.id);
    expect(ids).not.toContain('domain.mixed_script');
    expect(finding.confusables?.mixedScript).toBe(false);
    const punycodeSignal = finding.signals.find((s) => s.id === 'domain.punycode');
    expect(punycodeSignal?.weight).toBe(0.2);
  });

  it('rakam ikamesi (g00gle.com) mevcut davranış: homoglif, unicode confusables boş', () => {
    const finding = analyzeUrl('https://g00gle.com');
    const ids = finding.signals.map((s) => s.id);
    expect(ids).toContain('domain.homoglyph');
    expect(finding.isPunycode).toBe(false);
    expect(finding.confusables?.confusables).toEqual([]);
    expect(finding.confusables?.mixedScript).toBe(false);
  });

  it('Türkçe IDN (türkiye.com.tr) → homoglif YOK, zayıf brand_alt_tld (0.2), punycode 0.1', () => {
    // Türkçe 'ü' meşru IDN harfidir; karıştırılabilir karakter değildir. İskelet
    // e-devlet resmi etiketi (turkiye) ile eşit olsa da homoglif üretilmez;
    // yalnızca zayıf brand_alt_tld sinyali verilir.
    const finding = analyzeUrl('https://türkiye.com.tr');
    const ids = finding.signals.map((s) => s.id);
    expect(ids).not.toContain('domain.homoglyph');
    expect(ids).not.toContain('domain.mixed_script');
    expect(ids).toContain('domain.brand_alt_tld');
    const altTld = finding.signals.find((s) => s.id === 'domain.brand_alt_tld');
    expect(altTld?.weight).toBe(0.2);
    const punycodeSignal = finding.signals.find((s) => s.id === 'domain.punycode');
    expect(punycodeSignal?.weight).toBe(0.1);
    expect(finding.confusables?.confusables).toEqual([]);
  });

  it('hasSubstitutionSkeletonChange: rakam/rn-vv-cl ikamesi evet, Türkçe aksan hayır', () => {
    expect(hasSubstitutionSkeletonChange('g00gle')).toBe(true);
    expect(hasSubstitutionSkeletonChange('rnapple')).toBe(true);
    expect(hasSubstitutionSkeletonChange('apple')).toBe(false);
    expect(hasSubstitutionSkeletonChange('türkiye')).toBe(false);
    expect(hasSubstitutionSkeletonChange('çiçeksepeti')).toBe(false);
    expect(hasSubstitutionSkeletonChange('')).toBe(false);
  });

  it('UI veri şekli: confusables raporu tüm alanları taşır', () => {
    const finding = analyzeUrl('https://g' + CYRILLIC_A + 'rantibbva.com.tr');
    const report = finding.confusables;
    expect(report).toBeDefined();
    expect(typeof report!.unicodeHost).toBe('string');
    expect(typeof report!.asciiHost).toBe('string');
    expect(typeof report!.isPunycode).toBe('boolean');
    expect(Array.isArray(report!.scripts)).toBe(true);
    expect(typeof report!.mixedScript).toBe('boolean');
    expect(Array.isArray(report!.confusables)).toBe(true);
    expect(typeof report!.skeleton).toBe('string');
    const entry = report!.confusables[0]!;
    expect(typeof entry.char).toBe('string');
    expect(typeof entry.codePoint).toBe('string');
    expect(typeof entry.script).toBe('string');
    expect(typeof entry.looksLike).toBe('string');
    expect(typeof entry.index).toBe('number');
  });
});

describe('P-K4: pipeline', () => {
  it('Kiril homoglif garanti → band high', async () => {
    const report = await score({ url: 'https://g' + CYRILLIC_A + 'rantibbva.com.tr' });
    expect(report.band).toBe('high');
  });

  it('meşru Türkçe IDN türkiye.gov.tr → düşük risk (< 30)', async () => {
    const report = await score({ url: 'https://türkiye.gov.tr' });
    expect(report.riskScore).toBeLessThan(30);
  });

  it('meşru Türkçe IDN çiçeksepeti.com → düşük risk (< 30)', async () => {
    const report = await score({ url: 'https://çiçeksepeti.com' });
    expect(report.riskScore).toBeLessThan(30);
  });

  it('Türkçe IDN türkiye.com.tr → düşük risk (< 30), homoglif yok', async () => {
    const report = await score({ url: 'https://türkiye.com.tr' });
    expect(report.riskScore).toBeLessThan(30);
    const urlFinding = report.urls[0];
    expect(urlFinding?.signals.some((s) => s.id === 'domain.homoglyph')).toBe(false);
  });
});
