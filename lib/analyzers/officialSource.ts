// lib/analyzers/officialSource.ts

import { weightOf } from '@/lib/config';
import { findBrandsInText } from '@/lib/data/brands';
import type { Brand, ClaimedBrand, Signal } from '@/lib/types';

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
