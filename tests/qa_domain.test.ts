// tests/qa_domain.test.ts
// QA turu (qa/domain dalı): F4 Türkçe ı/İ homoglifi, F6 İstanbulkart NFC/U+0307,
// F17 Çeroki confusables, F28 ayraçsız marka birleşimi, F12 SSRF gömülü IPv4,
// F20 registrableDomain özel-PSL gösterimi.
import { describe, expect, it } from 'vitest';
import {
  analyzeConfusables,
  isTurkishOnlyIdn,
  toSkeleton,
} from '@/lib/analyzers/homoglyph';
import { analyzeUrl } from '@/lib/analyzers/url';
import { checkUrlSafety } from '@/lib/analyzers/redirect';
import { analyze } from '@/lib/pipeline';
import type { AnalysisReport } from '@/lib/types';

// Karışık alfabede test için Kiril 'а' (U+0430)
const CYRILLIC_A = String.fromCharCode(0x0430);

// Ağsız pipeline bağımlılıkları (k4.test.ts ile aynı stub'lar).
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

describe('F4: Türkçe ı/İ homoglifi', () => {
  it('ziraatbankası.com.tr → domain.homoglyph (Ziraat alias iskeleti birebir)', () => {
    const finding = analyzeUrl('https://ziraatbankası.com.tr');
    const ids = finding.signals.map((s) => s.id);
    expect(ids).toContain('domain.homoglyph');
    expect(finding.matchedBrand?.brandId).toBe('ziraat');
    expect(finding.matchedBrand?.kind).toBe('homoglyph');
    // Marka taklidi varken punycode tam ağırlık (0.6).
    const punycode = finding.signals.find((s) => s.id === 'domain.punycode');
    expect(punycode?.weight).toBe(0.6);
  });

  it('İ ikamesi (garantİbbva.com) → domain.homoglyph (Garanti)', () => {
    // URL üzerinden İ, UTS#46 ile 'i + U+0307' olur; katlanış bunu i'ye indirger.
    const finding = analyzeUrl('https://garantİbbva.com');
    const ids = finding.signals.map((s) => s.id);
    expect(ids).toContain('domain.homoglyph');
    expect(finding.matchedBrand?.brandId).toBe('garanti');
  });

  it('mesafe 1 (ziraatbanası.com.tr) → domain.homoglyph', () => {
    const finding = analyzeUrl('https://ziraatbanası.com.tr');
    const ids = finding.signals.map((s) => s.id);
    expect(ids).toContain('domain.homoglyph');
    expect(finding.matchedBrand?.brandId).toBe('ziraat');
  });

  it('ü/ö/ç/ş/ğ ikameleri homoglif DEĞİL: türkiye.com.tr brand_alt_tld kalır', () => {
    const finding = analyzeUrl('https://türkiye.com.tr');
    const ids = finding.signals.map((s) => s.id);
    expect(ids).not.toContain('domain.homoglyph');
    expect(ids).toContain('domain.brand_alt_tld');
  });

  it('meşru Türkçe IDN sıfırlanır: türkiye.gov.tr ve çiçeksepeti.com taklit sinyali üretmez', () => {
    for (const url of ['https://türkiye.gov.tr', 'https://çiçeksepeti.com']) {
      const finding = analyzeUrl(url);
      const ids = finding.signals.map((s) => s.id);
      expect(ids).not.toContain('domain.homoglyph');
      expect(ids).not.toContain('domain.typosquat');
    }
  });

  it('pipeline: ziraatbankası.com.tr → high bandı (homoglif 0.85)', async () => {
    const report = await score({ url: 'https://ziraatbankası.com.tr' });
    expect(report.band).toBe('high');
    const urlFinding = report.urls[0];
    expect(urlFinding?.signals.some((s) => s.id === 'domain.homoglyph')).toBe(true);
  });
});

// Örnek ad bir kurum olmamalı: İstanbulkart kurum listesinde ve .com adresi yok.
describe('F6: İstanbulrehberi NFC / U+0307', () => {
  it('İstanbulrehberi.com → punycode yalnız bilgi (0.1), mixed_script yok', () => {
    const finding = analyzeUrl('https://İstanbulrehberi.com');
    const ids = finding.signals.map((s) => s.id);
    expect(ids).toContain('domain.punycode');
    expect(ids).not.toContain('domain.mixed_script');
    const punycode = finding.signals.find((s) => s.id === 'domain.punycode');
    expect(punycode?.weight).toBe(0.1);
    expect(punycode?.severity).toBe('info');
  });

  it('isTurkishOnlyIdn: i + U+0307 bozunumu Türkçe kabul edilir', () => {
    expect(isTurkishOnlyIdn('i̇stanbulrehberi.com')).toBe(true);
    expect(isTurkishOnlyIdn('İstanbulrehberi.com')).toBe(true);
    expect(isTurkishOnlyIdn('mírkertes.com')).toBe(false); // yabancı aksan hâlâ reddedilir
  });

  it('pipeline: İstanbulrehberi.com → düşük risk (< 30)', async () => {
    const report = await score({ url: 'https://İstanbulrehberi.com' });
    expect(report.riskScore).toBeLessThan(30);
  });
});

describe('F17: Çeroki confusables', () => {
  it('ᎪᎥᎢ.com → 3 Çeroki confusable, skeleton avt.com (saf Çeroki etikette mixed_script yok)', () => {
    const report = analyzeConfusables('ᎪᎥᎢ.com');
    expect(report.scripts).toContain('Cherokee');
    expect(report.scripts).toContain('Latin');
    // mixed_script etiket-bazlıdır: saf Çeroki etiket, saf Kiril alan adı gibi
    // tek alfabe sayılır (bkz. k4.test.ts saf Kiril testi).
    expect(report.mixedScript).toBe(false);
    expect(report.confusables.length).toBe(3);
    for (const entry of report.confusables) {
      expect(entry.script).toBe('Cherokee');
    }
    expect(report.skeleton).toBe('avt.com');
    expect(report.isPunycode).toBe(true);
  });

  it('küçük Çeroki (U+AB70 aralığı) da eşlenir: ꭺꭵꭲ.com → avt.com', () => {
    expect(toSkeleton('ꭺꭵꭲ.com')).toBe('avt.com');
  });

  it('ᎪᏢᏢᏞᎬ.com (apple) → domain.homoglyph, Apple taklidi', () => {
    const finding = analyzeUrl('https://ᎪᏢᏢᏞᎬ.com');
    const ids = finding.signals.map((s) => s.id);
    expect(ids).toContain('domain.homoglyph');
    expect(finding.matchedBrand?.brandId).toBe('apple');
    expect(finding.confusables?.skeleton).toBe('apple.com');
  });

  it('melez Kiril + Çeroki (g' + CYRILLIC_A + 'rantiᏟ.com) → mixed_script, iki alfabe raporlanır', () => {
    const report = analyzeConfusables('g' + CYRILLIC_A + 'rantiᏟ.com');
    expect(report.mixedScript).toBe(true);
    expect(report.scripts).toContain('Cyrillic');
    expect(report.scripts).toContain('Cherokee');
    const cherokee = report.confusables.find((c) => c.script === 'Cherokee');
    expect(cherokee).toBeDefined();
    expect(cherokee?.looksLike).toBe('c');
  });
});

describe('F28: ayraçsız marka birleşimi', () => {
  it('pttkargo-xyz.com → domain.brand_keyword (PTT)', () => {
    const finding = analyzeUrl('https://pttkargo-xyz.com');
    const ids = finding.signals.map((s) => s.id);
    expect(ids).toContain('domain.brand_keyword');
    expect(finding.matchedBrand?.brandId).toBe('ptt');
    const kw = finding.signals.find((s) => s.id === 'domain.brand_keyword');
    expect(kw?.weight).toBe(0.45);
  });

  it('pttkargo.com → domain.brand_keyword', () => {
    const finding = analyzeUrl('https://pttkargo.com');
    expect(finding.signals.map((s) => s.id)).toContain('domain.brand_keyword');
  });

  it('meşru birleşimler sinyalsiz: pttavmornek.com, applebeesblog.com', () => {
    for (const url of ['https://pttavmornek.com', 'https://applebeesblog.com']) {
      const finding = analyzeUrl(url);
      expect(finding.signals.map((s) => s.id)).not.toContain('domain.brand_keyword');
    }
  });

  it('known-good her zaman 0: pttavm.com ve googleblog.com sinyal üretmez', () => {
    for (const url of ['https://pttavm.com', 'https://googleblog.com']) {
      const finding = analyzeUrl(url);
      expect(finding.signals.map((s) => s.id)).not.toContain('domain.brand_keyword');
      expect(finding.signals.map((s) => s.id)).not.toContain('domain.typosquat');
    }
  });

  it('regresyon: kural (2) hâlâ çalışır — trendyolkampanya.com → brand_keyword', () => {
    const finding = analyzeUrl('https://trendyolkampanya.com');
    expect(finding.signals.map((s) => s.id)).toContain('domain.brand_keyword');
    expect(finding.matchedBrand?.brandId).toBe('trendyol');
  });

  it('pipeline: pttkargo-xyz.com → şüpheli (>= 30)', async () => {
    const report = await score({ url: 'https://pttkargo-xyz.com' });
    expect(report.riskScore).toBeGreaterThanOrEqual(30);
  });
});

describe('F12: SSRF gömülü IPv4 ve ek özel aralıklar', () => {
  it('NAT64 well-known (64:ff9b::/96) gömülü 127.0.0.1 → reddedilir', async () => {
    const result = await checkUrlSafety('http://[64:ff9b::7f00:1]/');
    expect(result).toEqual({ ok: false, error: 'blocked_private_address' });
  });

  it('NAT64 yerel (64:ff9b:1::/48) gömülü 192.0.2.1 → reddedilir', async () => {
    const result = await checkUrlSafety('http://[64:ff9b:1::c000:201]/');
    expect(result).toEqual({ ok: false, error: 'blocked_private_address' });
  });

  it('6to4 (2002::/16) gömülü 127.0.0.1 → reddedilir', async () => {
    const result = await checkUrlSafety('http://[2002:7f00:0001::]/');
    expect(result).toEqual({ ok: false, error: 'blocked_private_address' });
  });

  it('Teredo obfuscate istemci IPv4 (127.x) → reddedilir', async () => {
    // 2001:0:4136:e378:8000:63bf:fff1:ddfa → istemci ~8000:63bf = 127.156.64.x
    const result = await checkUrlSafety(
      'http://[2001:0000:4136:e378:8000:63bf:fff1:ddfa]/'
    );
    expect(result).toEqual({ ok: false, error: 'blocked_private_address' });
  });

  it('198.18.0.1 (benchmarking) → reddedilir', async () => {
    const result = await checkUrlSafety('http://198.18.0.1/');
    expect(result).toEqual({ ok: false, error: 'blocked_private_address' });
  });

  it('TEST-NET ve protokol aralıkları → reddedilir', async () => {
    for (const ip of ['192.0.0.9', '192.0.2.5', '198.51.100.7', '203.0.113.9', '255.255.255.255']) {
      const result = await checkUrlSafety(`http://${ip}/`);
      expect(result).toEqual({ ok: false, error: 'blocked_private_address' });
    }
  });

  it('::ffff:0:0/96 tam kapsam: ::ffff:198.51.100.25 → reddedilir', async () => {
    const result = await checkUrlSafety('http://[::ffff:198.51.100.25]/');
    expect(result).toEqual({ ok: false, error: 'blocked_private_address' });
  });

  it('gömülü IPv4 genel adresse izin verilir (8.8.8.8)', async () => {
    expect(await checkUrlSafety('http://[2002:0808:0808::]/')).toEqual({ ok: true });
    expect(await checkUrlSafety('http://[64:ff9b::808:808]/')).toEqual({ ok: true });
    expect(await checkUrlSafety('http://8.8.8.8/')).toEqual({ ok: true });
  });

  it('Teredo genel istemci IPv4 (143.255.x) → izin verilir', async () => {
    // ~7000:7000 = 8fff:8fff = 143.255.143.255 (genel)
    const result = await checkUrlSafety(
      'http://[2001:0000:4136:e378:7000:7000:0000:0001]/'
    );
    expect(result).toEqual({ ok: true });
  });
});

describe('F20: registrableDomain özel-PSL gösterimi', () => {
  it('foo.vercel.app → registrableDomain foo.vercel.app + user_content sinyali', () => {
    const finding = analyzeUrl('https://foo.vercel.app/sahte-giris');
    expect(finding.registrableDomain).toBe('foo.vercel.app');
    expect(finding.isUserContentHost).toBe(true);
    expect(finding.signals.map((s) => s.id)).toContain('domain.user_content_host');
  });

  // Kendi alanımız: hostname tabanlı OWN_HOSTS kontrolü bozulmaz.
  it('oltadedektifi.vercel.app → user_content sinyali üretmez', () => {
    const finding = analyzeUrl('https://oltadedektifi.vercel.app/demo/degisen-site');
    expect(finding.signals.map((s) => s.id)).not.toContain('domain.user_content_host');
    expect(finding.registrableDomain).toBe('oltadedektifi.vercel.app');
  });

  it('normal alan adları değişmez: www.garantibbva.com.tr → garantibbva.com.tr', () => {
    const finding = analyzeUrl('https://www.garantibbva.com.tr');
    expect(finding.registrableDomain).toBe('garantibbva.com.tr');
    expect(finding.signals.map((s) => s.id)).toContain('domain.official');
  });

  it('eu.org alt alan adları doğru kayıtlı alan adı verir', () => {
    const finding = analyzeUrl('https://ornek.eu.org/x');
    expect(finding.registrableDomain).toBe('ornek.eu.org');
  });

  it('kısaltıcı tespiti bozulmaz: bit.ly ve linktr.ee alt alan adları', () => {
    expect(analyzeUrl('https://bit.ly/abc').isShortener).toBe(true);
    const linktr = analyzeUrl('https://kullanici.linktr.ee/profil');
    expect(linktr.isShortener).toBe(true);
    expect(linktr.signals.map((s) => s.id)).toContain('domain.shortener');
  });
});
