// lib/analyzers/officialSource.ts

import { weightOf } from '@/lib/config';
import { findBrandsInText } from '@/lib/data/brands';
import type { Brand, ClaimedBrand, Signal } from '@/lib/types';

// Marka ADINA konuşma iddiası sayılmaması gereken geçişler. Konumlar korunsun
// diye eşleşmeler aynı uzunlukta boşlukla değiştirilir.
const INCIDENTAL_BRAND_PATTERNS: readonly RegExp[] = [
  // Ücretsiz posta adresleri: "etkinlik@gmail.com" Google adına yazıldığı
  // anlamına gelmez (yanlış alarm: Gmail adresinden gönderilen bültenler).
  /@(?:gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|yandex|icloud|me)\.(?:com(?:\.tr)?|net)(?![\w.-])/giu,
  // DNS / e-posta altyapısı kayıt adları: "google._domainkey",
  // "google-site-verification", "aspmx.l.google.com" (teknik metin, iddia değil).
  /(?<![\w.])google(?:\._domainkey|-site-verification)(?![\w-])/giu,
  /(?<![\w.-])(?:alt\d\.)?aspmx\.l\.google\.com(?![\w-])/giu,
  // Takvim/toplantı/harita eklentileri: "Google Takvim'e ekle", "Google Meet".
  /(?<![\w.])google\s+(?:takvim\S*|calendar|meet|maps|harita\S*)/giu,
  // Uygulama indirme alt bilgisi: "App Store ve Google Play'den indirin".
  /(?<![\w.])(?:app\s*store|google\s*play)\S*\s*(?:ve|veya|and|or|&|,|\/)\s*(?:app\s*store|google\s*play)\S*/giu,
];

/** Marka araması öncesi, marka adına konuşma iddiası olmayan geçişleri maskeler. */
export function maskIncidentalBrandMentions(text: string): string {
  let out = text;
  for (const pattern of INCIDENTAL_BRAND_PATTERNS) {
    out = out.replace(pattern, (m) => ' '.repeat(m.length));
  }
  return out;
}

function toClaimedBrand(brand: Brand): ClaimedBrand {
  return {
    brandId: brand.id,
    name: brand.name,
    officialDomains: brand.officialDomains,
    officialChannels: brand.officialChannels,
  };
}

export function checkOfficialSource(
  text: string,
  registrableDomains: string[],
  isOfficial: (d: string) => boolean,
): { claimed?: ClaimedBrand; signals: Signal[] } {
  const brands = findBrandsInText(text);
  const firstBrand = brands[0];
  if (!firstBrand) {
    return { signals: [] };
  }

  const claimed = toClaimedBrand(firstBrand);
  if (registrableDomains.length === 0) {
    return { claimed, signals: [] };
  }

  const brandOfficialSet = new Set(firstBrand.officialDomains.map((d) => d.toLowerCase().trim()));
  const mismatched: string[] = [];
  const seen = new Set<string>();

  for (const rawDomain of registrableDomains) {
    const domain = rawDomain.toLowerCase().trim();
    if (!domain || seen.has(domain)) continue;
    seen.add(domain);

    if (!brandOfficialSet.has(domain) && !isOfficial(domain)) {
      mismatched.push(domain);
    }
  }

  if (mismatched.length === 0) {
    return { claimed, signals: [] };
  }

  const linkedText = mismatched.join(', ');
  const officialList =
    firstBrand.officialDomains.length > 0
      ? firstBrand.officialDomains.join(', ')
      : 'belirtilmemiş';

  const signal: Signal = {
    id: 'official_source.mismatch',
    category: 'official_source',
    severity: 'high',
    weight: weightOf('official_source.mismatch'),
    title: 'Resmi Kaynak Uyuşmazlığı',
    detail: `Mesaj ${firstBrand.name} adına gönderilmiş gibi görünüyor ancak bağlantı resmi olmayan ${linkedText} alan adına yönlendiriyor; resmi alan adları: ${officialList}.`,
    evidence: `iddia: ${firstBrand.name} | link: ${linkedText} | resmi: ${officialList}`,
    source: 'rule',
  };

  return { claimed, signals: [signal] };
}
