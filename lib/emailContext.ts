// lib/emailContext.ts
// E-posta bağlamı kalibrasyonu.
//
// Motorun kuralları, kullanıcının şüphelenip yapıştırdığı kısa mesajlar (SMS,
// tek e-posta) için ayarlandı. Bir e-posta istemcisinde HER mesaj otomatik
// incelendiğinde temel oran farklıdır: gelen kutusunun çoğu meşru bülten ve
// bildirimdir. Gerçek kullanıcı bildirimleri (02.12.2026):
//   - Coderspace bülteni: gövdedeki partner listesinde "Türkiye İş Bankası" →
//     "İş Bankası taklidi" (70/100)
//   - GitHub bildirimi: metinde "google._domainkey" DNS kaydı → "Google taklidi"
//   - LinkedIn daveti / GitHub yorumu: "ücretsiz", "son tarihi", http: → 37-40
//
// Bu modül pipeline raporunu e-posta üst verisiyle yeniden değerlendirir:
//   1) Marka iddiası yalnızca gönderen adı, konu ya da gövdenin başında
//      geçiyorsa iddiadır; gövdenin derinindeki anma (partner, DNS kaydı) değil.
//   2) Gönderen doğrulanmış (bilinen kurum alanı ya da Gmail'in kimliği
//      doğrulanmış toplu göndericiye gösterdiği "abonelikten çık") veya
//      bağlantılar gönderenin kendi alanı/e-posta servisleriyle tutarlıysa,
//      zayıf dil ve bağlantı hijyeni işaretlerinin ağırlığı düşürülür.
//   3) DOKUNULMAYANLAR: USOM kaydı, hassas veri (şifre/kart/TCKN/OTP) talebi,
//      marka taklidi alan adları; gönderen alanı markayı taklit ediyorsa hiçbir
//      gevşetme uygulanmaz.
// Saf modül: ağ çağrısı yapmaz.
import { getDomain } from 'tldts';
import { buildSummary } from '@/lib/advice';
import { analyzeUrl } from '@/lib/analyzers/url';
import { maskIncidentalBrandMentions } from '@/lib/analyzers/officialSource';
import { DEFAULT_THRESHOLDS } from '@/lib/config';
import { findBrandsInText } from '@/lib/data/brands';
import { EMAIL_SERVICE_DOMAINS, FREE_MAIL_PROVIDER_DOMAINS } from '@/lib/data/emailServices';
import { isBrandRelatedDomain, isKnownGood } from '@/lib/data/knownGood';
import { bandForScore, scoreSignals, sortSignals } from '@/lib/scoring';
import { deriveAllDomainsOfficialForReport } from '@/lib/trust';
import type { AnalysisReport, RiskBand, Signal } from '@/lib/types';

export interface EmailMeta {
  fromName?: string;
  fromAddress?: string;
  subject?: string;
  body: string;
  /** Bağlantıların gerçek hedefleri (sarmalayıcılardan çıkarılmış). */
  linkTargets: string[];
  /**
   * Posta istemcisi gönderenin kimliğini doğruladığını gösteriyor mu? Gmail,
   * başlıktaki "Abonelikten çık / E-posta listesinden çık" bağlantısını yalnızca
   * kimliği doğrulanmış toplu göndericilere gösterir.
   */
  clientVerifiedSender?: boolean;
}

export interface EmailCalibration {
  signals: Signal[];
  riskScore: number;
  band: RiskBand;
  summary: string;
  changed: boolean;
  senderDomain?: string;
  senderVerified: boolean;
  aligned: boolean;
}

/** Marka iddiası sayılan bölge: gövdenin ilk bu kadar karakteri. */
export const CLAIM_ZONE_BODY_CHARS = 400;

const WEAK_DAMP = 0.5;
const UNTOUCHABLE_PREFIXES = ['threat_intel.', 'sensitive.', 'intent.', 'link.'];
// Gevşetilebilecek alan adı işaretleri yalnızca "bağlantı hijyeni"dir. Marka
// taklidi, IP adresli host, @ hilesi, genç alan adı vb. asla gevşetilmez.
const DAMPABLE_DOMAIN_SIGNALS: ReadonlySet<string> = new Set([
  'domain.no_https',
  'domain.long_url',
  'domain.shortener',
  'domain.many_subdomains',
  'domain.phish_keywords',
]);

function registrable(hostOrUrl: string): string {
  try {
    const host = /^[a-z]+:\/\//i.test(hostOrUrl) ? new URL(hostOrUrl).hostname : hostOrUrl;
    return (getDomain(host) ?? host).toLowerCase();
  } catch {
    return '';
  }
}

function untouchable(s: Signal): boolean {
  if (s.category === 'sensitive_data') return true;
  return UNTOUCHABLE_PREFIXES.some((p) => s.id.startsWith(p));
}

/** Gönderen alan adı bir markayı taklit ediyor mu (typosquat, homoglif, marka kelimesi…)? */
export function senderLooksLikeBrand(senderDomain: string): boolean {
  if (!senderDomain) return false;
  const finding = analyzeUrl(`https://${senderDomain}/`);
  if (finding.matchedBrand && finding.matchedBrand.kind !== 'exact_official') return true;
  return finding.signals.some(
    (s) => s.weight > 0 && (s.severity === 'high' || s.severity === 'critical')
  );
}

function claimedBrandName(signal: Signal): string | undefined {
  const m = /iddia:\s*([^|]+?)\s*\|/.exec(signal.evidence ?? '');
  return m?.[1]?.trim();
}

export function calibrateForEmail(report: AnalysisReport, meta: EmailMeta): EmailCalibration {
  const senderDomain = meta.fromAddress ? registrable(meta.fromAddress.split('@')[1] ?? '') : '';
  const freeMailSender = FREE_MAIL_PROVIDER_DOMAINS.has(senderDomain);
  const lookalike = senderLooksLikeBrand(senderDomain);

  const linkDomains = [...new Set(meta.linkTargets.map(registrable).filter(Boolean))];
  const aligned =
    Boolean(senderDomain) &&
    !freeMailSender &&
    linkDomains.every(
      (d) => d === senderDomain || EMAIL_SERVICE_DOMAINS.has(d) || isKnownGood(d) || isBrandRelatedDomain(d)
    );
  const senderVerified =
    !lookalike &&
    !freeMailSender &&
    Boolean(senderDomain) &&
    (isKnownGood(senderDomain) || isBrandRelatedDomain(senderDomain) || Boolean(meta.clientVerifiedSender));
  const relax = !lookalike && (senderVerified || aligned);

  // Marka iddiası bölgesi: gönderen adı + konu + gövdenin başı.
  const zone = maskIncidentalBrandMentions(
    [meta.fromName ?? '', meta.subject ?? '', meta.body.slice(0, CLAIM_ZONE_BODY_CHARS)].join('\n')
  );
  const zoneBrands = new Set(findBrandsInText(zone).map((b) => b.name));

  let changed = false;
  const signals: Signal[] = [];
  for (const original of report.signals) {
    const s = { ...original };

    if (s.id === 'official_source.mismatch') {
      const brand = claimedBrandName(s);
      if (brand && !zoneBrands.has(brand)) {
        // Marka yalnızca gövdenin derinlerinde anılıyor: iddia değil.
        changed = true;
        continue;
      }
      if (relax) {
        s.weight = Math.min(s.weight, senderVerified ? 0.2 : 0.35);
        s.severity = senderVerified ? 'low' : 'medium';
        s.detail = `${s.detail} Gönderen (${senderDomain}) kendi alan adından ve tutarlı bağlantılarla yazıyor; kurum adı bir iş birliği ya da duyuru bağlamında geçiyor olabilir.`;
        changed = true;
      }
    } else if (s.id === 'sender.display_name_mismatch' && senderVerified) {
      s.weight = Math.min(s.weight, 0.1);
      s.severity = 'low';
      changed = true;
    } else if (
      relax &&
      !untouchable(s) &&
      s.weight > 0 &&
      (s.severity === 'low' || s.severity === 'medium') &&
      (s.category === 'language' || DAMPABLE_DOMAIN_SIGNALS.has(s.id))
    ) {
      s.weight = s.weight * WEAK_DAMP;
      changed = true;
    }
    signals.push(s);
  }

  if (relax) {
    signals.push({
      id: 'email.consistent_sender',
      category: 'official_source',
      severity: 'info',
      weight: 0,
      title: senderVerified ? 'Gönderen doğrulanmış görünüyor' : 'Gönderen ile bağlantılar tutarlı',
      detail: senderVerified
        ? `Gönderen alan adı (${senderDomain}) bilinen bir kuruluşa ait ya da e-posta istemcisi gönderenin kimliğini doğruluyor. Zayıf işaretlerin ağırlığı azaltıldı; bu, e-postanın güvenli olduğu anlamına gelmez.`
        : `Bağlantılar gönderenin kendi alan adına (${senderDomain}) ya da bilinen e-posta servislerine gidiyor. Zayıf işaretlerin ağırlığı azaltıldı.`,
      evidence: senderDomain,
      source: 'rule',
    });
  }

  if (!changed) {
    return {
      signals,
      riskScore: report.riskScore,
      band: report.band,
      summary: report.summary,
      changed: false,
      senderDomain: senderDomain || undefined,
      senderVerified,
      aligned,
    };
  }

  const scored = scoreSignals(signals, {
    thresholds: DEFAULT_THRESHOLDS,
    allDomainsOfficial: deriveAllDomainsOfficialForReport(report.urls),
  });
  // Kalibrasyon yalnızca gevşetir: puan hiçbir zaman artmaz.
  const riskScore = Math.min(report.riskScore, scored.riskScore);
  const band = bandForScore(riskScore, DEFAULT_THRESHOLDS);
  const keepClaim = signals.some((s) => s.id === 'official_source.mismatch');
  const summary = buildSummary({
    band,
    riskScore,
    topSignals: sortSignals(signals),
    ...(keepClaim && report.claimedBrand ? { claimed: report.claimedBrand } : {}),
  });

  return {
    signals: sortSignals(signals),
    riskScore,
    band,
    summary,
    changed: true,
    senderDomain: senderDomain || undefined,
    senderVerified,
    aligned,
  };
}
