// lib/scoring.ts
import {
  AI_UNCORROBORATED_CAP,
  AI_WEIGHT_CAP,
  OFFICIAL_DOMAIN_FACTOR,
  type Thresholds,
} from '@/lib/config';
import type { RiskBand, Severity, Signal, SignalCategory, TextSpan } from '@/lib/types';

const MAX_SPANS_PER_SIGNAL = 8;

const ALL_CATEGORIES: readonly SignalCategory[] = [
  'domain',
  'redirect',
  'language',
  'sensitive_data',
  'visual',
  'metadata',
  'official_source',
];

const SEVERITY_RANK: Record<Severity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
  info: 0,
};

// Bağımlı kanıt grupları: aynı olgu hakkında konusan sinyaller (aynı marka
// taklidinin dort farkli gorunumu, aynı sifre talebinin uc farkli tarif'i...)
// bağımsız noisy-OR ile birleştirilirse kanıt sayısı yapay biçimde şişer ve skor
// tavana yaslanır. Bu nedenle sinyaller önce GRUPLARA toplanır; grup skoru
// "en güçlü sinyal + diğerlerinden küçük katkılar" formülüyle hesaplanır,
// ardından grup tavanları uygulanır ve gruplar bağımsız noisy-OR ile birleşir.
const SIGNAL_GROUPS: Record<string, string> = {
  // Marka taklidi kanıtları — hepsi aynı olguyu (bu alan adı bu markayı taklit
  // ediyor) farklı açılardan raporlar.
  'domain.homoglyph': 'impersonation',
  'domain.typosquat': 'impersonation',
  'domain.brand_in_subdomain': 'impersonation',
  'domain.brand_keyword': 'impersonation',
  'domain.brand_alt_tld': 'impersonation',
  'domain.punycode': 'impersonation',
  'domain.mixed_script': 'impersonation',
  'official_source.mismatch': 'impersonation',
  'official_source.phone': 'impersonation',
  'official_source.callback': 'impersonation',
  'page.brand_title_mismatch': 'impersonation',
  // Gönderici taklidi (spoofing): aynı olguyu (gönderici bu markayı taklit
  // ediyor) başlık satırlarından raporlar — lib/analyzers/sender.ts.
  'sender.display_name_mismatch': 'impersonation',
  'sender.reply_to_mismatch': 'impersonation',
  'sender.free_mail_brand': 'impersonation',

  'intent.credential_harvest': 'intent',
  'intent.money_transfer': 'intent',
  'lang.safe_account': 'intent',
  'lang.officer_valuables': 'intent',
  'lang.sextortion': 'intent',

  'lang.remote_access': 'data_request',
  'lang.advance_fee': 'data_request',

  'lang.payment_request': 'data_request',
  'sensitive.crypto_seed': 'data_request',
  'page.password_field': 'data_request',
  'page.card_fields': 'data_request',
  'page.tckn_field': 'data_request',

  'lang.urgency': 'pressure',
  'lang.threat': 'pressure',
  'lang.too_good': 'pressure',
  'lang.callback': 'pressure',
  'lang.authority_pretext': 'pressure',

  'threat_intel.usom': 'threat_intel',

  'lang.guaranteed_return': 'intent',
  'lang.money_mule': 'intent',
  'lang.gift_card_favor': 'intent',
  'lang.stranded_friend': 'intent',
  'lang.return_transfer': 'intent',
  'lang.job_fee': 'data_request',
  'lang.viewing_deposit': 'data_request',
  'lang.archive_invoice': 'infrastructure',
  'lang.bank_change': 'intent',
  'lang.account_lure': 'data_request',

  'sender.invalid_domain': 'infrastructure',
  'sender.throwaway_host': 'infrastructure',
  'sender.generated_domain': 'infrastructure',
  'domain.raw_cloud_host': 'infrastructure',

  'page.external_form_action': 'infrastructure',
  'page.meta_refresh': 'infrastructure',
  'page.obfuscated_js': 'infrastructure',
  'metadata.edited': 'infrastructure',
};

// sensitive.*, redirect.*, qr.* ön ekleri ve kalan domain.* sinyalleri
// altyapı/hassas veri gruplarına düşer; eşleşmeyen her id varsayılan olarak
// infrastructure grubuna gider (weight 0 sinyaller zaten etkisizdir).
function groupOf(signal: Signal): string {
  if (signal.source === 'ai') {
    return 'ai';
  }
  const mapped = SIGNAL_GROUPS[signal.id];
  if (mapped) {
    return mapped;
  }
  if (signal.id.startsWith('sensitive.')) {
    return 'data_request';
  }
  return 'infrastructure';
}

function effectiveWeight(signal: Signal): number {
  if (!Number.isFinite(signal.weight) || signal.weight <= 0) {
    return 0;
  }
  const capped = signal.source === 'ai' ? Math.min(signal.weight, AI_WEIGHT_CAP) : signal.weight;
  return Math.min(1, Math.max(0, capped));
}

const GROUP_CAPS: Record<string, number> = {
  // 'ai' grubunun tavanı sabit değildir: kural motoru kanıtı zayıf/yokken
  // AI_UNCORROBORATED_CAP, aksi halde AI_WEIGHT_CAP olur (computeRisk).
  impersonation: 0.97,
  intent: 0.97,
  data_request: 0.97,
  pressure: 0.97,
  infrastructure: 0.97,
  threat_intel: 0.97,
};

const OTHER_CONTRIBUTION_FACTOR = 0.25;

// Grup skoru: en güçlü sinyal tam sayılır, diğerleri yalnızca küçük bir katkı
// verir: g = 1 − (1 − max) · Π(1 − 0.25 · w_diğer).
function groupScore(weights: number[], cap: number): number {
  if (weights.length === 0) return 0;
  const sorted = [...weights].sort((a, b) => b - a);
  const max = sorted[0] ?? 0;
  let complement = 1 - max;
  for (let i = 1; i < sorted.length; i++) {
    const w = sorted[i] ?? 0;
    complement *= 1 - OTHER_CONTRIBUTION_FACTOR * w;
  }
  return Math.min(cap, 1 - complement);
}

// Grupların bağımsız noisy-OR birleşimi: risk = 1 − Π(1 − g_grup).
// aiGroupCap: 'ai' grubunun tavanı (AI_WEIGHT_CAP veya AI_UNCORROBORATED_CAP).
function groupedRisk(
  signals: Signal[],
  aiGroupCap: number,
  allDomainsOfficial: boolean
): number {
  const groups = new Map<string, number[]>();
  for (const signal of signals) {
    const w = effectiveWeight(signal);
    if (w <= 0) continue;
    const group = groupOf(signal);
    const list = groups.get(group) ?? [];
    list.push(w);
    groups.set(group, list);
  }

  let complement = 1;
  for (const [group, weights] of groups) {
    const cap = group === 'ai' ? aiGroupCap : (GROUP_CAPS[group] ?? 0.97);
    const g = groupScore(weights, cap);
    complement *= 1 - g;
  }

  let risk = 1 - complement;
  const hasSensitiveData = signals.some((signal) => signal.category === 'sensitive_data');
  // Tuzak numaradaysa bağlantının resmi olması güvence değildir.
  const foreignPhone = signals.some((signal) => signal.id === 'official_source.phone' || signal.id === 'official_source.callback');
  // Resmî sitenin kendisi zararlı listesine girdiyse "resmî" olması onu aklamaz.
  const listed = signals.some((signal) => signal.id === 'threat_intel.usom' && signal.weight > 0);
  if (allDomainsOfficial && !hasSensitiveData && !foreignPhone && !listed) {
    risk *= OFFICIAL_DOMAIN_FACTOR;
  }
  return risk;
}

// AI teyit kuralı: kural motoru kanıtı zayıf/yokken (AI OLMAYAN sinyallerle
// hesaplanan kural riski Şüpheli eşiğinin altındayken) 'ai' grubunun tavanı
// AI_UNCORROBORATED_CAP olur; aksi halde AI_WEIGHT_CAP. Böylece sıradan
// bilgilendirme mailleri yalnızca AI şüphesiyle Şüpheli banda taşınmaz.
// scoreSignals'ı çağıran her yer (ReportCard, trust.ts) aynı kurala otomatik uyar.
export function aiUncorroboratedCapEngaged(
  signals: Signal[],
  thresholds: Thresholds,
  allDomainsOfficial: boolean
): boolean {
  if (!signals.some((signal) => signal.source === 'ai')) {
    return false;
  }
  const ruleRisk = groupedRisk(
    signals.filter((signal) => signal.source !== 'ai'),
    AI_WEIGHT_CAP,
    allDomainsOfficial
  );
  return 100 * ruleRisk < thresholds.suspicious;
}

function computeRisk(
  signals: Signal[],
  allDomainsOfficial: boolean,
  thresholds: Thresholds
): number {
  const hasAi = signals.some((signal) => signal.source === 'ai');
  let aiGroupCap = AI_WEIGHT_CAP;
  const uncorroborated = hasAi && aiUncorroboratedCapEngaged(signals, thresholds, allDomainsOfficial);
  if (uncorroborated) {
    aiGroupCap = AI_UNCORROBORATED_CAP;
  }
  const combined = groupedRisk(signals, aiGroupCap, allDomainsOfficial);
  if (!uncorroborated) {
    return combined;
  }
  // QA2 (Q3): teyit kuralı devredeyken nihai skor
  // max(kural skoru, min(birleşik skor, Şüpheli eşiği − 1)) ile sınırlanır:
  // teyitsiz AI, kural skorunun bandını YÜKSELTEMEZ (Düşük → Şüpheli/Yüksek),
  // kural motoru kendi başına Şüpheliye ulaşıyorsa aynen kalır.
  const ruleRisk = groupedRisk(
    signals.filter((signal) => signal.source !== 'ai'),
    AI_WEIGHT_CAP,
    allDomainsOfficial
  );
  const ceiling = Math.max(0, (thresholds.suspicious - 1) / 100);
  return Math.max(ruleRisk, Math.min(combined, ceiling));
}

function noisyOrPercent(signals: Signal[]): number {
  let complementProduct = 1;
  for (const signal of signals) {
    const w = effectiveWeight(signal);
    if (w > 0) {
      complementProduct *= 1 - w;
    }
  }
  return 100 * (1 - complementProduct);
}

function clampScore(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  if (value >= 100) {
    return 100;
  }
  const rounded = Math.round(value);
  return rounded === 0 ? 0 : rounded;
}

function mergeSpans(first?: TextSpan[], second?: TextSpan[]): TextSpan[] | undefined {
  if (first === undefined && second === undefined) {
    return undefined;
  }

  const seen = new Set<string>();
  const merged: TextSpan[] = [];

  for (const span of [...(first ?? []), ...(second ?? [])]) {
    if (merged.length >= MAX_SPANS_PER_SIGNAL) {
      break;
    }
    const key = `${span.start}:${span.end}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push({ ...span });
  }

  return merged;
}

export function dedupeSignals(signals: Signal[]): Signal[] {
  const byId = new Map<string, Signal>();

  for (const signal of signals) {
    const existing = byId.get(signal.id);
    if (existing === undefined) {
      const spans = mergeSpans(signal.spans, undefined);
      const copy: Signal = { ...signal };
      if (spans !== undefined) {
        copy.spans = spans;
      }
      byId.set(signal.id, copy);
      continue;
    }

    const winner = signal.weight > existing.weight ? signal : existing;
    const other = winner === signal ? existing : signal;
    const mergedSpans = mergeSpans(existing.spans, signal.spans);
    const evidence = winner.evidence ?? other.evidence;

    const merged: Signal = { ...winner };
    if (evidence !== undefined) {
      merged.evidence = evidence;
    }
    if (mergedSpans !== undefined) {
      merged.spans = mergedSpans;
    } else {
      delete merged.spans;
    }

    byId.set(signal.id, merged);
  }

  return Array.from(byId.values());
}

export function scoreSignals(
  signals: Signal[],
  opts: { thresholds: Thresholds; allDomainsOfficial: boolean },
): {
  riskScore: number;
  band: RiskBand;
  categoryScores: Record<SignalCategory, number>;
  contributions: Map<string, number>;
} {
  const riskScore = clampScore(
    100 * computeRisk(signals, opts.allDomainsOfficial, opts.thresholds)
  );
  const band: RiskBand = bandForScore(riskScore, opts.thresholds);

  const byCategory: Record<SignalCategory, Signal[]> = {
    domain: [],
    redirect: [],
    language: [],
    sensitive_data: [],
    visual: [],
    metadata: [],
    official_source: [],
  };

  for (const signal of signals) {
    byCategory[signal.category].push(signal);
  }

  const categoryScores: Record<SignalCategory, number> = {
    domain: 0,
    redirect: 0,
    language: 0,
    sensitive_data: 0,
    visual: 0,
    metadata: 0,
    official_source: 0,
  };

  for (const category of ALL_CATEGORIES) {
    const bucket = byCategory[category];
    if (bucket.length > 0) {
      categoryScores[category] = clampScore(noisyOrPercent(bucket));
    }
  }

  // Marjinal katkı: her sinyal için skor(tümü) − skor(o sinyal hariç).
  // Grup tavanları nedeniyle aynı gruptaki ikinci/üçüncü sinyalin katkısı
  // doğal olarak küçük çıkar; kullanıcıya "gerçek ek katkı" gösterilir.
  const contributions = new Map<string, number>();
  const positiveSignals = signals.filter((s) => effectiveWeight(s) > 0);
  for (const signal of positiveSignals) {
    if (contributions.has(signal.id)) continue;
    const without = signals.filter((s) => s !== signal && s.id !== signal.id);
    const withoutScore = clampScore(
      100 * computeRisk(without, opts.allDomainsOfficial, opts.thresholds)
    );
    contributions.set(signal.id, riskScore - withoutScore);
  }

  return { riskScore, band, categoryScores, contributions };
}

// Skor → bant eşlemesi (eşikler ayarlanabilir; scoreSignals ile aynı kural).
// Kriz 2: pipeline nihai skor = max(kural skoru, içerik riski) uyguladıktan
// sonra bandı bu tek kural kaynağından üretir.
export function bandForScore(score: number, thresholds: Thresholds): RiskBand {
  return score >= thresholds.high ? 'high' : score >= thresholds.suspicious ? 'suspicious' : 'low';
}

export function sortSignals(signals: Signal[]): Signal[] {
  return [...signals].sort((a, b) => {
    if (b.weight !== a.weight) {
      return b.weight - a.weight;
    }
    return SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
  });
}

export function verdictTitle(band: RiskBand): string {
  switch (band) {
    case 'high':
      return 'Yüksek oltalama riski';
    case 'suspicious':
      return 'Şüpheli içerik';
    case 'low':
      return 'Belirgin risk işareti bulunamadı';
  }
}
