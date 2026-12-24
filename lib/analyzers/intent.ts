// lib/analyzers/intent.ts
import { weightOf } from '@/lib/config';
import type { Signal } from '@/lib/types';

const BRAND_SIGNAL_IDS = new Set([
  'official_source.mismatch',
  'domain.typosquat',
  'domain.homoglyph',
  'domain.brand_in_subdomain',
  'domain.brand_keyword',
  'threat_intel.usom',
]);

const MENTION_ONLY_WEIGHT = 0.2;

function isBrandSignal(signal: Signal): boolean {
  return BRAND_SIGNAL_IDS.has(signal.id) || signal.id.startsWith('ai.impersonation');
}

function isDataSignal(signal: Signal): boolean {
  if (signal.id === 'intent.credential_harvest') return false;
  // Zayıf işaret yalnız anmadır ("IBAN sütunu"); istek kanıtı sayılmaz.
  return (signal.category === 'sensitive_data' && signal.weight > MENTION_ONLY_WEIGHT) || signal.id === 'lang.payment_request';
}

// QA2 (Q5): marka kanıtı ya da veri kanıtı YALNIZCA AI sinyallerinden
// geliyorsa intent.credential_harvest sinyali source:'ai' olur; böylece AI
// grubuna girer (0,35 tavanı + teyit kuralı) ve yalnız AI ile Yüksek bant
// üretilemez. Her iki kanıt tarafında da en az bir kural kaynaklı sinyal
// varsa kural kaynaklı kalır.
function hasRuleSignal(signals: Signal[]): boolean {
  return signals.some((signal) => signal.source !== 'ai');
}

function summarizeTitles(signals: Signal[], maxItems = 2): string {
  const seen = new Set<string>();
  const titles: string[] = [];

  for (const signal of signals) {
    const title = signal.title.trim();
    if (!title || seen.has(title)) continue;
    seen.add(title);
    titles.push(title);
    if (titles.length >= maxItems) break;
  }

  return titles.join(', ');
}

export function intentSignals(signals: Signal[]): Signal[] {
  const brandSide = signals.filter(isBrandSignal);
  const dataSide = signals.filter(isDataSignal);

  if (brandSide.length === 0 || dataSide.length === 0) {
    return [];
  }

  const brandEvidence = summarizeTitles(brandSide, 2);
  const dataEvidence = summarizeTitles(dataSide, 2);
  const onlyAiEvidence = !hasRuleSignal(brandSide) || !hasRuleSignal(dataSide);

  return [
    {
      id: 'intent.credential_harvest',
      category: 'sensitive_data',
      source: onlyAiEvidence ? 'ai' : 'rule',
      weight: weightOf('intent.credential_harvest'),
      severity: 'critical',
      title: 'Marka taklidi + bilgi toplama niyeti',
      detail:
        'Bir markayı taklit ederken aynı anda parola, kart bilgisi, kimlik numarası veya ödeme talep edilmesi klasik oltalama (kimlik avı) kalıbıdır.',
      evidence: `${brandEvidence} + ${dataEvidence}`,
    },
  ];
}
