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
import { asksSecretByMessage } from '@/lib/analyzers/text';
import { foldForMatch } from '@/lib/analyzers/textSpans';
import { analyzeUrl, isUserContentUrl } from '@/lib/analyzers/url';
import {
  CARD_OFFER,
  CUSTOMER_RELATION,
  maskIncidentalBrandMentions,
  speaksAsBrand,
} from '@/lib/analyzers/officialSource';
import { DEFAULT_THRESHOLDS } from '@/lib/config';
import { findBrandByDomain, findBrandByExactName, findBrandMentions, findBrandsInText } from '@/lib/data/brands';
import { EMAIL_SERVICE_DOMAINS, FREE_MAIL_PROVIDER_DOMAINS } from '@/lib/data/emailServices';
import { BRAND_RELATED_DOMAINS, isBrandRelatedDomain, isGoogleLinkDomain, isKnownGood } from '@/lib/data/knownGood';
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

// Hemen her bültenin altındaki uygulama mağazası ve sosyal medya bağlantıları. Yalnız
// bu dar adresler: docs.google.com gibi herkesin sayfa açabildiği yerler sayılmaz.
const STORE_HOSTS: ReadonlySet<string> = new Set(['apps.apple.com', 'itunes.apple.com', 'play.google.com']);
const SOCIAL_DOMAINS: ReadonlySet<string> = new Set([
  'facebook.com', 'instagram.com', 'twitter.com', 'x.com', 'linkedin.com', 'youtube.com', 'youtu.be',
]);
const SOCIAL_BRAND_IDS: ReadonlySet<string> = new Set([
  'instagram', 'whatsapp', 'facebook', 'linkedin', 'youtube', 'twitter', 'telegram', 'tiktok',
]);
// Kurumun alanında olsa da içeriğini başkasının hazırlayabildiği adresler: form, grup,
// davet, profil ve ödeme sayfaları. "Kendi sitesi" sayılmaz.
const SHARED_HOST_RE =
  /^(?:(?:docs|forms|sites|drive|script|groups|lookerstudio|colab\.research)\.google\.com|(?:forms|sway|customervoice)\.(?:office|microsoft)\.com|(?:[a-z0-9-]+\.)*(?:azure\.com|live\.com|blogger\.com|discord\.gg|paypal\.me))$/;
// AppsFlyer'ın uygulama açma bağlantısı: <kurum>.onelink.me
const APP_LINK_DOMAIN = 'onelink.me';
const OWN_DAMP = 0.25;
const OWN_CARD_WEIGHT = 0.05;
// Doğrulanmış ve kendi adreslerine götüren gönderende zayıf işaretler ("hemen",
// "hediye", telefon, uzun bağlantı) üst üste binip tek başına alarm üretmez.
const SUBSTANTIVE_WEIGHT = 0.25;
const WEAK_ONLY_SCORE = 25;
// Sözcüğün içine gizlenmiş görünmez karakter; bülten dolgusu sözcük arasındadır.
const INVISIBLE_IN_WORD_RE = /\p{L}[\u00AD\u034F\u200B-\u200D\u2060\uFEFF]+\p{L}/u;

// "Kredi kartınızla 6 taksit" bir kampanyadır; kart numarası, CVV ya da "bize yazın,
// yanıtlayın" varsa bilgi isteniyordur ve işaret gevşetilmez.
const REPLY_WITH_DATA_RE =
  /yan[ıi]tla(?!ma)|cevap\s*(?:ver|yaz|la)(?!m[ae])|cevaben|(?:ilet|g[öo]nder|payla[şs]|s[öo]yle|bildir)(?:y?[iıuü]n(?:[iıuü]z)?)(?!\p{L})|whats\s?app[^.!?\n]{0,40}yaz|(?:hatt|adres|numara)\p{L}*\s+yaz[ıi]n|(?<!\b(?:not|don['’]t|no|never|cannot|can['’]t)[\s-]+)\b(?:reply|respond)\b|(?:send|e-?mail|text|message)\s+us/iu;
// "… için 0850 … numarayı arayın"
const CALL_NUMBER_RE = /0\s?\(?[2358]\d{2}\)?[\d\s-]{5,12}[^.!?\n]{0,40}\baray[ıi]n/iu;
function onlyMentionsCard(s: Signal, body: string): boolean {
  const parts = (s.evidence ?? '').split(', ').filter(Boolean);
  return (
    parts.length > 0 &&
    parts.every((p) => /^(?:kredi|banka)\s+kart/iu.test(p.trim())) &&
    !/cvv|cvc|kart\s+numara|son\s+kullanma/iu.test(body) &&
    !REPLY_WITH_DATA_RE.test(body)
  );
}

const BODY_URL_RE = /https?:\/\/[^\s<>"')\]]+/giu;
// "Kodunuz: 482913", "Your code is 123-456" ya da tek başına bir satırda duran kod.
const CODE_DELIVERED_RE =
  /(?:kod\p{L}*|code|pin|otp)\s*(?:is|:|=|-)?\s*\n*\s*(?:\d{4,8}|\d{3}[ -]\d{3})(?!\d)|^\s*(?:\d{4,8}|\d{3}[ -]\d{3}|(?:\d ){3,7}\d)\s*$/imu;
const FOLLOW_US_RE = /takip\s+ed|takipte|follow\s+us|sosyal\s+medya|social\s+media/iu;

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

const isFooterLink = (url: string): boolean =>
  STORE_HOSTS.has(hostOf(url)) || SOCIAL_DOMAINS.has(registrable(url));

/** Gönderen alanının ait olduğu kayıtlı kurum (ek adresleriyle birlikte). */
export function brandOfDomain(domain: string): string | undefined {
  return (
    findBrandByDomain(domain)?.id ??
    Object.keys(BRAND_RELATED_DOMAINS).find((id) => BRAND_RELATED_DOMAINS[id].includes(domain))
  );
}

/** midas.onelink.me → midas */
function appLinkBrand(url: string): string | undefined {
  const host = hostOf(url);
  if (!host.endsWith(`.${APP_LINK_DOMAIN}`)) return undefined;
  const label = host.slice(0, -APP_LINK_DOMAIN.length - 1);
  return (findBrandByExactName(label) ?? findBrandsInText(label)[0])?.id;
}

/** Sayfayı kurumun değil, herhangi birinin hazırlamış olabileceği adres. */
export function isSharedPage(url: string): boolean {
  return SHARED_HOST_RE.test(hostOf(url)) || SOCIAL_DOMAINS.has(registrable(url)) || isUserContentUrl(url);
}

/** Bağlantı gönderenin kendi alanına ya da aynı kurumun kayıtlı başka adresine mi gidiyor? */
function isOwnLink(url: string, senderDomain: string, senderBrand: string | undefined): boolean {
  const domain = registrable(url);
  if (senderBrand && isSharedPage(url)) return false;
  if (domain === senderDomain) return true;
  if (!senderBrand) return false;
  if (senderBrand === 'google' && (isGoogleLinkDomain(domain) || hostOf(url) === 'notifications.googleapis.com')) return true;
  return brandOfDomain(domain) === senderBrand;
}

/**
 * Sosyal medya adı yalnız "bizi takip edin" türünden mi geçiyor? Konuda ya da gönderen
 * adında geçiyorsa, hesaptan söz ediyorsa ya da o kurum adına konuşuyorsa iddiadır.
 */
function onlyFollowUs(meta: EmailMeta, brandId: string, brandName: string): boolean {
  if (!SOCIAL_BRAND_IDS.has(brandId)) return false;
  const named = (text: string) => findBrandsInText(text).some((b) => b.id === brandId);
  if (named(`${meta.fromName ?? ''}\n${meta.subject ?? ''}`) || claimedDeepInBody(meta.body, brandName)) return false;
  // Tek başına duran tek bir ad simge dizisi değil, imzadır ("… itiraz edin.\nInstagram").
  if (new Set(findBrandsInText(meta.body).filter((b) => SOCIAL_BRAND_IDS.has(b.id)).map((b) => b.id)).size < 2 && !FOLLOW_US_RE.test(meta.body)) return false;
  // Yalnız site adlarından oluşan satırlar (altbilgi simgeleri) çıkarılır.
  const prose = meta.body
    .split('\n')
    .filter((line) => /\p{L}{2,}/u.test(line.replace(/instagram|whatsapp|facebook|linkedin|youtube|twitter|telegram|tiktok/giu, ' ')))
    .join('\n');
  return !named(prose) || !speaksAsBrand(prose, brandId);
}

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

// Tanınmayan gönderenin konusu bir sosyal medya hesabına yaptırım bildiriyor:
// "Instagram telif hakkı ihlali". "Instagram'da büyüme rehberi" kapsam dışıdır.
const SOCIAL_SANCTION_RE =
  /telif\s+(?:hakk[ıi]\s+)?ihlal|askıya|kapatıl|kısıtlan|devre\s+dışı|doğrulayın|copyright\s+(?:violation|infringement)|suspend|disabled|restricted|verify\s+your/iu;

function subjectSanctionsAccount(subject: string | undefined, brandName: string | undefined): boolean {
  if (!subject || !SOCIAL_SANCTION_RE.test(subject)) return false;
  return findBrandsInText(subject).some((b) => b.name === brandName && SOCIAL_BRAND_IDS.has(b.id));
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

  // Bilinen kurum yalnız kendi adreslerine (ve altbilgi bağlantılarına) götürüyor.
  // Gönderen adresi taklit edilmiş olsa bile tıklanacak sahte bir yer yoktur.
  const senderBrand = brandOfDomain(senderDomain);
  const ownLink = (url: string) =>
    isOwnLink(url, senderDomain, senderBrand) ||
    (meta.clientVerifiedSender === true && senderBrand !== undefined && appLinkBrand(url) === senderBrand);
  const bodyUrls = (meta.body.match(BODY_URL_RE) ?? []).filter((url) => !SOCIAL_DOMAINS.has(registrable(url)));
  const ownLinksOnly =
    !lookalike &&
    !freeMailSender &&
    meta.linkTargets.some(ownLink) &&
    meta.linkTargets.every((url) => ownLink(url) || isFooterLink(url));
  // İstemci göndereni doğruladıysa bültenin gönderim servisi de kurumun seçimidir.
  const viaService =
    meta.clientVerifiedSender === true &&
    !lookalike &&
    !freeMailSender &&
    meta.linkTargets.some(ownLink) &&
    meta.linkTargets.every((url) => ownLink(url) || isFooterLink(url) || EMAIL_SERVICE_DOMAINS.has(registrable(url)));
  // Google davetinde bağlantı Google'ındır, ama davet edenin yazdığı metinde form adresi durur.
  const sharedInBody = senderBrand !== undefined && bodyUrls.some(isSharedPage);
  const ownVoice = knownSender && !sharedInBody && (ownLinksOnly || viaService);
  const has = (id: string) => report.signals.some((s) => s.id === id && s.weight > 0);
  const hasThreat = has('lang.threat');
  // "Hesabınız kapatılacak, şu numarayı arayın": tuzak bağlantı değil numaradır, gönderen
  // adresi de taklit edilebilir. İstemci göndereni doğrulamadıysa ikisi de gevşetilmez.
  const phoneThreat = hasThreat && has('lang.callback') && meta.clientVerifiedSender !== true;
  // Bağlantı kuruma gitse de "bu numarayı arayın, yoksa…" ya da "bilginizi yanıtlayın"
  // taklit gönderenle işleyen bir tuzaktır: gevşetme uygulanmaz.
  const asksBack =
    ((has('lang.callback') || CALL_NUMBER_RE.test(meta.body)) && (hasThreat || has('sensitive.credentials') || has('sensitive.otp'))) ||
    REPLY_WITH_DATA_RE.test(meta.body) ||
    asksSecretByMessage(foldForMatch(meta.body));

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
    (ownVoice || linkDomains.every((d) => d === senderDomain || EMAIL_SERVICE_DOMAINS.has(d))) &&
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
      const claimedId = report.claimedBrand?.brandId ?? '';
      if (
        // Kurum kendi adına yazıyor: iddia doğru.
        (ownVoice && senderBrand !== undefined && claimedId === senderBrand) ||
        (meta.clientVerifiedSender === true && !lookalike && !freeMailSender && brand && onlyFollowUs(meta, claimedId, brand))
      ) {
        changed = true;
        continue;
      }
      // Kendi bağlantılarıyla yazan kurum başkasını anıyor (VakıfBank "World kart" der).
      if (ownVoice && senderBrand !== undefined && !findBrandsInText(meta.fromName ?? '').some((b) => b.id === claimedId)) {
        s.weight = Math.min(s.weight, 0.1);
        s.severity = 'info';
        changed = true;
        signals.push(s);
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
        const bankSubject = !knownSender && (subjectSpeaksAsBank(meta.subject, brand) || subjectSanctionsAccount(meta.subject, brand));
        const trusted = senderVerified && !strayLink && !bankSubject;
        s.weight = Math.min(s.weight, trusted ? 0.2 : 0.35);
        s.severity = trusted ? 'low' : 'medium';
        s.detail = `${s.detail} Gönderen (${senderDomain}) kendi alan adından ve tutarlı bağlantılarla yazıyor; kurum adı bir iş birliği ya da duyuru bağlamında geçiyor olabilir.`;
        changed = true;
      }
    } else if (s.id === 'sensitive.credentials' && ownReset && !asksBack && s.weight > RESET_WEIGHT) {
      s.weight = RESET_WEIGHT;
      s.severity = 'info';
      s.detail = `${s.detail} Gönderen (${senderDomain}) sizi kendi sitesinde yeni şifre belirlemeye yönlendiriyor. Bu isteği siz yapmadıysanız bağlantıyı kullanmayın.`;
      changed = true;
    } else if (
      (s.id === 'sensitive.credentials' || s.id === 'sensitive.otp') &&
      ownVoice &&
      senderBrand !== undefined &&
      !asksBack &&
      !hasThreat
    ) {
      // Kurumun kendi güvenlik bildirimi: "şifreniz değişti", "giriş kodunuz".
      // "Hesabınız kapatılacak, şifrenizi girin" bildirim değildir.
      s.weight = Math.min(s.weight, RESET_WEIGHT);
      s.severity = 'info';
      changed = true;
    } else if (
      s.id === 'sensitive.otp' &&
      aligned &&
      !lookalike &&
      !asksBack &&
      !hasThreat &&
      !has('sensitive.credentials') &&
      !has('sensitive.card') &&
      !has('official_source.mismatch') &&
      CODE_DELIVERED_RE.test(meta.body)
    ) {
      // Kod iletinin İÇİNDE veriliyor, sizden istenmiyor ve bağlantı gönderenin kendi sitesi.
      s.weight = Math.min(s.weight, RESET_WEIGHT);
      s.severity = 'info';
      changed = true;
    } else if (s.id === 'text.invisible_chars' && senderVerified && (aligned || ownVoice) && !INVISIBLE_IN_WORD_RE.test(meta.body)) {
      s.weight = Math.min(s.weight, 0.05);
      s.severity = 'info';
      changed = true;
    } else if (
      s.id === 'domain.brand_in_subdomain' &&
      meta.clientVerifiedSender === true &&
      knownSender &&
      senderBrand !== undefined &&
      report.urls
        .filter((u) => u.signals.some((x) => x.id === s.id && x.weight > 0))
        .every((u) => appLinkBrand(u.input) === senderBrand)
    ) {
      // Kurum kendi uygulamasını açan bağlantıyı gönderiyor (midas.onelink.me).
      s.weight = Math.min(s.weight, 0.05);
      s.severity = 'info';
      changed = true;
    } else if (s.id === 'domain.brand_keyword' && meta.clientVerifiedSender === true && ownLinksOnly) {
      // Yayın platformunun kendi bülteni: yazı başlığında kurum adı geçmesi olağandır.
      s.weight = Math.min(s.weight, 0.05);
      s.severity = 'info';
      changed = true;
    } else if (s.id === 'sensitive.card' && ownVoice && senderBrand !== undefined && onlyMentionsCard(s, meta.body)) {
      // Bankanın kendi kampanyası "kredi kartı" der; bilgi girilecek yabancı bir yer yok.
      s.weight = Math.min(s.weight, OWN_CARD_WEIGHT);
      s.severity = 'info';
      changed = true;
    } else if (s.id === 'sender.display_name_mismatch' && senderVerified) {
      s.weight = Math.min(s.weight, 0.1);
      s.severity = 'low';
      changed = true;
    } else if (
      relax &&
      !untouchable(s) &&
      !(phoneThreat && (s.id === 'lang.threat' || s.id === 'lang.callback')) &&
      s.weight > 0 &&
      (s.severity === 'low' || s.severity === 'medium') &&
      (s.category === 'language' || DAMPABLE_DOMAIN_SIGNALS.has(s.id))
    ) {
      // Takip bağlantısı uzun olur; kendi adresine götüren kurumda diğer zayıf işaretler
      // de az şey söyler. Tehdit ve tehditle gelen "arayın" isteği daha az gevşetilir.
      const keep = s.id === 'lang.threat' || (s.id === 'lang.callback' && hasThreat);
      s.weight *= s.id === 'domain.long_url' || (ownVoice && !keep) ? OWN_DAMP : WEAK_DAMP;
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

  // Tanınmayan gönderende "listeden çık" yalnız alan adını doğrular: tehdit, ödeme
  // isteği ya da başka kurumdaki hesabınızdan söz ediyorsa zayıf işaretler de toplanmaya devam eder.
  const strangerClaims =
    !knownSender &&
    (hasThreat ||
      has('lang.payment_request') ||
      signals.some((s) => {
        const brand = s.id === 'official_source.mismatch' ? claimedBrandName(s) : undefined;
        return brand !== undefined && claimedDeepInBody(`${meta.subject ?? ''}\n${meta.body}`, brand);
      }));
  const weakOnly =
    senderVerified &&
    (aligned || ownVoice) &&
    !sharedInBody &&
    // Doğrulanmış gönderende "bize yazın" olağandır; gizli bilgi isteniyorsa o işaret zaten zayıf değildir.
    (meta.clientVerifiedSender === true ? !(hasThreat && has('lang.callback')) : !asksBack) &&
    !strangerClaims &&
    signals.every((s) => s.weight < SUBSTANTIVE_WEIGHT);
  if (weakOnly && report.riskScore > WEAK_ONLY_SCORE) changed = true;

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
  const riskScore = Math.min(report.riskScore, scored.riskScore, weakOnly ? WEAK_ONLY_SCORE : 100);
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
