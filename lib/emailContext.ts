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
//      geçiyorsa ya da alıcının o kurumdaki hesabından/kartından söz ediliyorsa
//      iddiadır; gövdenin derinindeki anma (partner, DNS kaydı) değil.
//   2) Gönderen doğrulanmış (bilinen kurum alanı ya da Gmail'in kimliği
//      doğrulanmış toplu göndericiye gösterdiği "abonelikten çık") veya
//      bağlantılar gönderenin kendi alanı/e-posta servisleriyle tutarlıysa,
//      zayıf dil ve bağlantı hijyeni işaretlerinin ağırlığı düşürülür.
//   3) DOKUNULMAYANLAR: USOM kaydı, hassas veri (şifre/kart/TCKN/OTP) talebi,
//      marka taklidi alan adları; gönderen alanı markayı taklit ediyorsa hiçbir
//      gevşetme uygulanmaz.
// Saf modül: ağ çağrısı yapmaz.
import { getDomain, getDomainWithoutSuffix } from 'tldts';
import { buildSummary } from '@/lib/advice';
import { latinizeLookalikes } from '@/lib/analyzers/homoglyph';
import { analyzeUrl } from '@/lib/analyzers/url';
import {
  CARD_OFFER,
  CUSTOMER_RELATION,
  maskIncidentalBrandMentions,
  speaksAsBrand,
} from '@/lib/analyzers/officialSource';
import { DEFAULT_THRESHOLDS } from '@/lib/config';
import { findBrandByDomain, findBrandByExactName, findBrandMentions, findBrandsInText } from '@/lib/data/brands';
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
  /**
   * Kısaltılmış adres yalnız, başka yere giden bir bağlantının YAZISINDA geçiyor.
   * Bu fark zaten bağlantı uyarısı verir; aynı olgu puana ikinci kez girmez.
   */
  shortenerOnlyShown?: boolean;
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

// Kurum etkinliklerini duyuran platformlar. YALNIZ gönderen olarak ve aşağıdaki dar
// koşullarla geçerlidir; knownGood listesine eklenmez, çünkü orada başkasının
// e-postasındaki bağlantıya da güven verir.
const EVENT_PLATFORM_SENDERS: ReadonlySet<string> = new Set(['coderspace.io']);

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

// Kurum adının yanında kimlik iddiasını değiştirmeyen sözcükler:
// "Garanti BBVA Müşteri Hizmetleri" yine Garanti BBVA'dır.
const NEUTRAL_NAME_WORDS =
  /(?<!\p{L})(?:t\.?c\.?|a\.?ş\.?|türkiye|bankası|bank|banka|kargo|güvenlik|güvenliği|müşteri|hizmetleri|hizmeti|destek|merkezi|birimi|ekibi|bilgi|bilgilendirme|bildirim|bildirimi|duyuru|kurumsal|online|dijital|internet|mobil|şubesi|security|support|team|customer|service|info|no-?reply)(?!\p{L})/giu;

/**
 * Gönderen adı bir kurumun kendisi olduğunu mu söylüyor? "Garanti BBVA Destek"
 * evet; "Halkbank x Gençlik Platformu" (iş birliği) hayır.
 */
function claimsToBeBrand(fromName: string | undefined): boolean {
  if (!fromName) return false;
  if (findBrandByExactName(fromName)) return true;
  const brands = findBrandsInText(fromName);
  if (brands.length === 0) return false;
  let rest = latinizeLookalikes(fromName).text.toLocaleLowerCase('tr-TR');
  const names = brands.flatMap((b) => [b.name, ...b.aliases]).sort((a, b) => b.length - a.length);
  for (const name of names) rest = rest.replaceAll(name.toLocaleLowerCase('tr-TR'), ' ');
  return !/\p{L}{2,}/u.test(rest.replace(NEUTRAL_NAME_WORDS, ' '));
}

// Alıcının o kurumdaki hesabından söz eden cümle, gövdenin neresinde olursa olsun
// kurum adına yazma iddiasıdır.
/**
 * Gönderen adı, alan adının kendisi mi ("n11" → n11.com, "kariyer.net" →
 * kariyer.net)? Yalnız birebir eşitlik sayılır: "GitHub" → github-destek.com
 * ya da example.org eşleşmez.
 */
function nameMatchesDomain(fromName: string | undefined, senderDomain: string): boolean {
  const plain = (s: string) =>
    s.toLocaleLowerCase('tr-TR').normalize('NFKD').replace(/ı/g, 'i').replace(/[^a-z0-9]/g, '');
  // Yabancı harfle yazılmış ad eşleşme sayılmaz.
  if (!fromName || latinizeLookalikes(fromName).text !== fromName) return false;
  const name = plain(fromName.replace(NEUTRAL_NAME_WORDS, ' '));
  const label = plain(getDomainWithoutSuffix(senderDomain) ?? '');
  return name.length > 1 && (name === label || plain(fromName) === plain(senderDomain));
}

// Şifreyi soran değil, yeni şifre belirleme sayfasına götüren mesaj.
const PASSWORD_RESET_RE =
  /s[ıi]f[ıi]rla|yeni\s+(?:[sş]ifre|parola)|(?:[sş]ifre|parola)\S*\s+(?:yenile|de[gğ]i[sş]tir|belirle|olu[sş]tur)|reset\s+(?:your\s+)?password|new\s+password/i;
const OTHER_SECRET_IDS: ReadonlySet<string> = new Set([
  'sensitive.card',
  'sensitive.otp',
  'sensitive.crypto_seed',
  'sensitive.tckn',
  'sensitive.iban',
]);
const RESET_WEIGHT = 0.15;

function claimedDeepInBody(body: string, brand: string): boolean {
  return maskIncidentalBrandMentions(body)
    .split(/[.!?\n]+/)
    .some(
      (sentence) =>
        CUSTOMER_RELATION.test(sentence) &&
        !CARD_OFFER.test(sentence) &&
        findBrandsInText(sentence).some((b) => b.name === brand)
    );
}

// Bankanın kendi yazdığı izlenimini veren konu: "Akbank ekstre", "Garanti BBVA güvenlik".
// "Halkbank Genç Yetenek Programı" gibi iş birliği duyuruları kapsam dışıdır.
const BANK_SUBJECT_RE =
  /(?<!\p{L})(?:ekstre|dekont|hesa[bp]|kart(?!on|al)|şifre|sifre|parola|güvenlik|guvenlik|bloke|limit|borc|borç|havale|eft|işlem|islem|uyarı|uyari|bildirim|bilgilendirme|belge|evrak|onay|doğrula|dogrula)/iu;

// Bankayı anan üçüncü taraf bildirimleri. Yalnız KONUDA aranır: gövdede aransaydı
// saldırgan aynı sözcüğü metne ekleyip kuralı susturabilirdi.
const THIRD_PARTY_RE =
  /[iİ]şe alım|staj başvurusu|seminer|kariyer günleri|hayat sigortası|maaş hesabı bildirimi|kart hareketleri|POS işlem raporu|hesabınız bağlandı/iu;

function subjectSpeaksAsBank(subject: string | undefined, brandName: string | undefined): boolean {
  if (!subject || !brandName) return false;
  const mention = findBrandMentions(subject).find((m) => m.brand.name === brandName);
  if (!mention || mention.brand.sector !== 'bank' || CARD_OFFER.test(subject) || THIRD_PARTY_RE.test(subject)) return false;
  const leads = !/[\p{L}\p{N}]/u.test(subject.slice(0, mention.start));
  return speaksAsBrand(subject, mention.brand.id) || (leads && BANK_SUBJECT_RE.test(subject.slice(mention.end)));
}

function claimedBrandName(signal: Signal): string | undefined {
  const m = /iddia:\s*([^|]+?)\s*\|/.exec(signal.evidence ?? '');
  return m?.[1]?.trim();
}

export function calibrateForEmail(report: AnalysisReport, meta: EmailMeta): EmailCalibration {
  const senderDomain = meta.fromAddress ? registrable(meta.fromAddress.split('@')[1] ?? '') : '';
  const freeMailSender = FREE_MAIL_PROVIDER_DOMAINS.has(senderDomain);
  // Abonelikten çık bağlantısı yalnız "bu alan adından geldi" der, "bu kurum" demez.
  const knownSender =
    isKnownGood(senderDomain) ||
    isBrandRelatedDomain(senderDomain) ||
    Boolean(findBrandByDomain(senderDomain));
  const lookalike =
    senderLooksLikeBrand(senderDomain) || (!knownSender && claimsToBeBrand(meta.fromName));

  const linkDomains = [...new Set(meta.linkTargets.map(registrable).filter(Boolean))];
  const aligned =
    Boolean(senderDomain) &&
    !freeMailSender &&
    // Bağlantı yoksa tutarlılık da yoktur; ortak platforma (Drive, Forms) giden
    // bağlantı gönderen hakkında bir şey söylemez.
    linkDomains.some((d) => d === senderDomain || EMAIL_SERVICE_DOMAINS.has(d)) &&
    linkDomains.every(
      (d) => d === senderDomain || EMAIL_SERVICE_DOMAINS.has(d) || isKnownGood(d) || isBrandRelatedDomain(d)
    );
  const senderVerified =
    !lookalike &&
    !freeMailSender &&
    Boolean(senderDomain) &&
    (knownSender || Boolean(meta.clientVerifiedSender));
  const relax = !lookalike && (senderVerified || aligned);

  // Marka iddiası bölgesi: gönderen adı + konu + gövdenin başı.
  const zone = maskIncidentalBrandMentions(
    [meta.fromName ?? '', meta.subject ?? '', meta.body.slice(0, CLAIM_ZONE_BODY_CHARS)].join('\n')
  );
  const zoneBrands = new Set(findBrandsInText(zone).map((b) => b.name));
  const exactSender = findBrandByExactName(meta.fromName ?? '');
  if (exactSender) zoneBrands.add(exactSender.name);

  // Kendi sitesine götüren şifre sıfırlama e-postası. Bağlantının gönderenle aynı
  // alanda olması tek başına yetmez (saldırgan da kendi alanından yazar): gönderen
  // adı ya bilinen kurumun ya da o alan adının kendisi olmalı.
  const ownReset =
    !lookalike &&
    !freeMailSender &&
    linkDomains.length > 0 &&
    linkDomains.every((d) => d === senderDomain || EMAIL_SERVICE_DOMAINS.has(d)) &&
    (knownSender || nameMatchesDomain(meta.fromName, senderDomain)) &&
    PASSWORD_RESET_RE.test(`${meta.subject ?? ''}\n${meta.body}`) &&
    !report.signals.some(
      (s) => s.weight > 0 && (OTHER_SECRET_IDS.has(s.id) || s.id === 'official_source.mismatch' || s.id === 'lang.threat')
    );

  let changed = false;
  const signals: Signal[] = [];
  for (const original of report.signals) {
    const s = { ...original };

    if (s.id === 'domain.shortener' && meta.shortenerOnlyShown) {
      changed = true;
      continue;
    }

    if (s.id === 'official_source.mismatch') {
      const brand = claimedBrandName(s);
      if (brand && !zoneBrands.has(brand) && !claimedDeepInBody(meta.body, brand)) {
        // Marka yalnızca gövdenin derinlerinde anılıyor: iddia değil.
        changed = true;
        continue;
      }
      // Doğrulanmış gönderen kendi adıyla ve kendi bağlantılarıyla yazıyor; kurumun
      // adına konuşmuyor, onu yalnız anıyor ("Fibabanka Fintern başvurun").
      if (
        (knownSender || EVENT_PLATFORM_SENDERS.has(senderDomain)) &&
        meta.clientVerifiedSender === true &&
        aligned &&
        !lookalike &&
        nameMatchesDomain(meta.fromName, senderDomain) &&
        !speaksAsBrand([meta.subject ?? '', '', meta.body].join('\n'), report.claimedBrand?.brandId ?? '') &&
        !report.signals.some((x) => x.weight >= 0.3 && x.id !== s.id)
      ) {
        s.weight = Math.min(s.weight, 0.15);
        s.severity = 'info';
        changed = true;
      } else if (relax) {
        // Kurumun kendi adresi görünüyor ama bağlantı ilgisiz bir siteye gidiyorsa
        // gönderen adresi taklit edilmiş olabilir: işaret korunur.
        const strayLink = knownSender && !aligned;
        // "Listeden çık" yalnız gönderenin kendi alanını doğrular. Tanınmayan gönderen
        // konuda banka adına konuşuyorsa bu, iddiayı zayıflatmaz.
        const bankSubject = !knownSender && subjectSpeaksAsBank(meta.subject, brand);
        const trusted = senderVerified && !strayLink && !bankSubject;
        s.weight = Math.min(s.weight, trusted ? 0.2 : 0.35);
        s.severity = trusted ? 'low' : 'medium';
        s.detail = `${s.detail} Gönderen (${senderDomain}) kendi alan adından ve tutarlı bağlantılarla yazıyor; kurum adı bir iş birliği ya da duyuru bağlamında geçiyor olabilir.`;
        changed = true;
      }
    } else if (s.id === 'sensitive.credentials' && ownReset && s.weight > RESET_WEIGHT) {
      s.weight = RESET_WEIGHT;
      s.severity = 'info';
      s.detail = `${s.detail} Gönderen (${senderDomain}) sizi kendi sitesinde yeni şifre belirlemeye yönlendiriyor. Bu isteği siz yapmadıysanız bağlantıyı kullanmayın.`;
      changed = true;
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
