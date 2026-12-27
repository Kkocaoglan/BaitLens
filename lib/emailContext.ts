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
import { asksForCode, asksSecretByMessage } from '@/lib/analyzers/text';
import { foldForMatch } from '@/lib/analyzers/textSpans';
import { analyzeUrl, isUserContentUrl } from '@/lib/analyzers/url';
import {
  CARD_OFFER,
  CUSTOMER_RELATION,
  maskIncidentalBrandMentions,
  speaksAsBrand,
} from '@/lib/analyzers/officialSource';
import { DEFAULT_THRESHOLDS } from '@/lib/config';
import { BRANDS, findBrandByDomain, findBrandByExactName, findBrandMentions, findBrandsInText } from '@/lib/data/brands';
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

// Başvuru sürecini kurumlar adına yürüten işe alım yazılımları. İSTİSNA DEĞİLDİR: burada
// herkes hesap açabilir. Yalnız "yüksek" yerine "şüpheli" denir; tıklama yine durdurulur.
const RECRUITMENT_PLATFORMS: ReadonlySet<string> = new Set([
  'gethirex.com', 'greenhouse.io', 'greenhouse-mail.io', 'lever.co', 'smartrecruiters.com',
  'myworkday.com', 'workable.com', 'workablemail.com', 'ashbyhq.com', 'icims.com',
]);
const RECRUITMENT_RE =
  /başvuru|basvuru|mülakat|mulakat|aday(?:lık|lik|ımız|imiz)|işe\s+alım|ise\s+alim|staj|yetenek\s+program|değerlendirme\s+süreci|selection\s+process|application|interview|candidate|recruit|internship|talent\s+program/iu;
const PLATFORM_CLAIM_WEIGHT = 0.4;

// Mağaza kargo firmasını yalnız taşıyıcı olarak anıyor: "Siparişiniz Yurtiçi Kargo ile gönderildi".
const SHIPPED_BY_RE =
  /(?:ile|aracılığıyla|araciligiyla|firmasına|firmasina|kargoya|şubesine|subesine)\s+(?:\p{L}+\s+){0,2}?(?:gönderil|gonderil|teslim\s+edil|veril|yola\s+çık|yola\s+cik)|kargo\s+firması\s*:|shipped\s+(?:via|with|by)/iu;
const CARRIER_NAME_RE = /kargo|cargo|teslimat|gönderi|gonderi|kurye|express|delivery|courier/iu;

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
  /^(?:(?:docs|forms|sites|drive|script|groups|lookerstudio|colab\.research)\.google\.com|(?:forms|sway|customervoice)\.(?:(?:office|microsoft)\.com|cloud\.microsoft)|(?:[a-z0-9-]+\.)*(?:azure\.com|live\.com|blogger\.com|discord\.gg|paypal\.me))$/;
// Telefonda kurumun uygulamasını açan bağlantı servisleri (AppsFlyer, Branch):
// <kurum>.onelink.me, <kurum>.app.link
const APP_LINK_RE = /^([a-z0-9-]+)\.(?:onelink\.me|app\.link)$/;
const OWN_DAMP = 0.25;
const OWN_CARD_WEIGHT = 0.05;
// Doğrulanmış ve kendi adreslerine götüren gönderende zayıf işaretler ("hemen",
// "hediye", telefon, uzun bağlantı) üst üste binip tek başına alarm üretmez.
const SUBSTANTIVE_WEIGHT = 0.25;
const WEAK_ONLY_SCORE = 25;
// 23.12.2026 ölçümü: bu işaretler gerçek bir kutudaki meşru e-postalarda, saldırı
// setindekinden daha sık ya da eşit sıklıkta çıkıyor (uzun bağlantı %74'e %37, "login"
// gibi sözcükler %15'e %3). Başka bir işareti destekler, tek başına kanıt olmazlar.
const SUPPORTING_IDS: ReadonlySet<string> = new Set([
  'domain.long_url', 'domain.phish_keywords', 'domain.many_subdomains', 'lang.urgency', 'lang.too_good', 'text.invisible_chars',
]);
const MENTION_WEIGHT = 0.2;
const CLOSED_SECTORS: ReadonlySet<string> = new Set(['bank', 'government', 'cargo', 'telecom']);
// Kod ya da şifre İSTENİYOR mu, yoksa yalnız anılıyor mu? İstek aynı cümlede aranır.
const SECRET_WORD_RE = /(?:şifre|sifre|parola|(?:doğrulama|dogrulama|onay|güvenlik|guvenlik)\s+kod|tek\s+kullanımlık|\botp\b|\bpin\b|password|passcode|credential|(?:verification|security|one[- ]time|auth\w*|sms)\s+(?:code|password|pin)|kullanıcı\s+ad|giriş\s+bilgi|login\s+(?:info|detail))/iu;
const SECRET_REQUEST_RE = /(?:gir(?:in|iniz|erek|meniz|ip)|yaz(?:ın|in|ınız|iniz)|gönder|gonder|ilet(?:in|iniz|ebil)|paylaş(?:ın|ınız|abil)|paylas(?:in|iniz)|söyle|soyle|bildir|doğrula(?:yın|yınız|manız|mak)|dogrula(?:yin|yiniz|maniz)|güncelle(?:yin|yiniz|meniz)|guncelle(?:yin|yiniz)|onayla(?:yın|yınız|manız)|yanıtla|bekliyoruz|\b(?:enter|provide|submit|confirm|verify|send|share|tell|reply|update|validate|type)\b)/iu;
// "Kimseyle paylaşmayın", "girmenizi istemeyiz", "we never ask you to enter…": yalnız
// olumsuz bölüm çıkarılır. Cümlenin tamamı muaf tutulsaydı "şifrenizi girin ve kimseyle
// paylaşmayın" diyen tuzak kendi alarmını sustururdu.
const DENIED_PART_RE =
  /(?:\p{L}+m[ae]n[ıi]z[ıi](?:\s*,\s*|\s+(?:ve|veya|ya\s+da)\s+|\s+))+(?:\p{L}+\s+){0,3}?(?:istem|talep\s+etm)[ei](?:z|yiz|yoruz|mekte\p{L}*)(?!\p{L})|(?:kimse(?:yle|ye|den)|kimse\s+ile)\s+(?:\p{L}+\s+){0,2}?\p{L}+m[ae]\p{L}*|\p{L}+m[ae](?:y[ıi]n(?:[ıi]z)?|m[ae]n[ıi]z\p{L}*|y[ıi]z)(?!\p{L})|\b(?:never|do\s+not|don['’]t|won['’]t|will\s+not)\b(?:(?!\s(?:and|but|then|so)\s)[^,;:–—])*/giu;
const PRONOUN_RE = /(?<!\p{L})(?:bunu|bunları|onu|onları|it|them)(?!\p{L})/iu;

// Tanınmayan gönderende "şifreni sıfırla", "tıkla" da istektir: sayfayı o hazırlamıştır.
const SECRET_ACTION_RE = /(?:tıkla|tikla|bağlantı|baglanti|sıfırla|sifirla|yenile|belirle|değiştir|degistir|giriş\s+yap|giris\s+yap|\b(?:click|link|reset|change|renew|log\s?in|sign\s?in)\b)/iu;

// Kurum adresini taklit eden iletide dış bağlantıya yönelten istekler.
const ACCOUNT_ACTION_RE = /(?:doğrula|dogrula|teyit|onayla|güncelle(?:yin|yiniz|meniz)|guncelle(?:yin|yiniz)|giriş\s+yap|giris\s+yap|oturum\s+aç|aktifleş|aktiflestir|askıya|bloke|kısıtla|ödeme(?:nizi|yi)?\s+(?:yap|tamamla)|iade\s+al|\b(?:verify|confirm|validate|unlock|suspended|restricted|log\s?in|sign\s?in)\b)/iu;

// Bildirimin gövdesini kullanıcıların yazdığı platformlar. İletiyi gerçekten GitHub gönderir,
// ama yorumu herkes yazabilir: yorumdaki dış bağlantı ne GitHub taklididir ne de GitHub'ın
// güvenini taşır.
const COMMENT_PLATFORM_SENDERS: ReadonlySet<string> = new Set(['github.com']);
// Platformun kendi sayfaları: yazışmanın kendisi ve bildirim ayarları. Depo içeriği ve sürüm
// dosyaları (github.com/x/y/releases) kullanıcının yayımladığı şeylerdir, sayılmaz.
const COMMENT_THREAD_PATH_RE = /^\/(?:notifications\/|[^/]+\/[^/]+\/(?:issues|pull|discussions|commit)\/)/;

/** Bağlantı, bildirimi gönderen platformun yazışma ya da bildirim sayfasına mı gidiyor? */
export function isPlatformThread(url: string, senderDomain: string): boolean {
  if (!COMMENT_PLATFORM_SENDERS.has(senderDomain) || hostOf(url) !== senderDomain) return false;
  return COMMENT_THREAD_PATH_RE.test(new URL(url).pathname);
}

// Yorum okuyanı hesabıyla ilgili bir işleme mi çağırıyor? "Please verify the fix" değil,
// "verify your account", "oturumunuzu doğrulayın", "security alert".
const COMMENT_LURE_OBJECT_RE =
  /hesab|hesap|oturum|kimli[kğ]|cüzdan|cuzdan|giriş\s+yap|giris\s+yap|\b(?:account|identity|session|credentials?|wallet|sign[\s-]?in|log[\s-]?in)\b/iu;
const COMMENT_ALERT_RE = /güvenlik\s+(?:uyarısı|ihlali)|guvenlik\s+(?:uyarisi|ihlali)|yetkisiz\s+eri[sş]im|\bsecurity\s+alert\b|\b(?:unusual|unauthori[sz]ed)\s+(?:access|activity|sign|login)/iu;

function commentLures(text: string): boolean {
  return (
    COMMENT_ALERT_RE.test(text) ||
    text.split(/[.!?]\s+|\n+/).some((s) => ACCOUNT_ACTION_RE.test(s) && COMMENT_LURE_OBJECT_RE.test(s))
  );
}

function requestsSecret(text: string): boolean {
  return text
    .split(/[.!?]\s+|\n+/)
    .some((s) => {
      if (!SECRET_WORD_RE.test(s)) return false;
      const rest = s.replace(DENIED_PART_RE, ' ');
      return SECRET_REQUEST_RE.test(rest) && (SECRET_WORD_RE.test(rest) || PRONOUN_RE.test(rest));
    });
}

// Sözcüğün içine gizlenmiş görünmez karakter; bülten dolgusu sözcük arasındadır.
const INVISIBLE_IN_WORD_RE = /\p{L}[\u00AD\u034F\u200B-\u200D\u2060\uFEFF]+\p{L}/u;
const INVISIBLE_ALL_RE = /[\u00AD\u034F\u200B-\u200D\u2060\uFEFF]+/gu;
const HIDDEN_KEYWORD_RE = /şifre|sifre|parola|hesab|hesap|banka|kart|kimlik|ödeme|odeme|doğrula|dogrula|onay|güvenli|guvenli|password|account|verif|bank|card|payment|secur|login|invoice|wallet/iu;

// Filtreyi atlatmak isteyen "şif​re", "acc​ount" gibi sözcükleri böler. Bazı bültenler ise
// adresler kendiliğinden bağlantıya dönüşmesin diye sıradan sözcüklere karakter koyar.
function hidesKeyword(body: string): boolean {
  return body
    .split(/\s+/)
    .some((word) => INVISIBLE_IN_WORD_RE.test(word) && HIDDEN_KEYWORD_RE.test(word.replace(INVISIBLE_ALL_RE, '')));
}

// "Kredi kartınızla 6 taksit" bir kampanyadır; kart numarası, CVV ya da "bize yazın,
// yanıtlayın" varsa bilgi isteniyordur ve işaret gevşetilmez.
const REPLY_WITH_DATA_RE =
  /yan[ıi]tla(?:y[ıi]n(?:[ıi]z)?|yarak|y[ıi]p|man[ıi]z|rsan[ıi]z)?(?!\p{L})|cevap\s*(?:ver|yaz|la)(?!m[ae])|cevaben|(?:ilet|g[öo]nder|payla[şs]|s[öo]yle|bildir)(?:y?[iıuü]n(?:[iıuü]z)?)(?!\p{L})|whats\s?app[^.!?\n]{0,40}yaz|(?:hatt|adres|numara)\p{L}{0,20}\s+yaz[ıi]n|(?<!\b(?:not|don['’]t|no|never|cannot|can['’]t)[\s-]+)\b(?:reply|respond)\b|(?:send|e-?mail|text|message)\s+us/iu;
// "… için 0850 … numarayı arayın"
const CALL_NUMBER_RE = /0\s?\(?[2358]\d{2}\)?[\d\s-]{5,12}[^.!?\n]{0,40}\baray[ıi]n/iu;
// "Kartınızı doğrulayın / güncelleyin": anma değil, istek.
const CARD_ACTION_RE = /kart\p{L}{0,20}[^.!?\n]{0,40}(?:doğrula|dogrula|güncelle|guncelle|onayla|bloke|askıya|iptal\s+edil|aktifleş|aktiflestir|yenile|geçersiz|reddedil|doldur|sona\s+er|süresi\s+(?:dol|bit|geç))|(?:doğrula|dogrula|güncelle|guncelle)\p{L}{0,20}[^.!?\n]{0,40}kart/iu;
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
  /(?:kod\p{L}{0,20}|code|pin|otp)\s*(?:is|:|=|-)?\s*\n*\s*(?:\d{4,8}|\d{3}[ -]\d{3})(?!\d)|^\s*(?:\d{4,8}|\d{3}[ -]\d{3}|(?:\d ){3,7}\d)\s*$/imu;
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
  const label = APP_LINK_RE.exec(hostOf(url))?.[1];
  return label ? (findBrandByExactName(label) ?? findBrandsInText(label)[0])?.id : undefined;
}

/** Alt alan kurumun adının birebir kendisi mi? "twitch-giris.app.link" değildir. */
function exactAppLinkBrand(url: string): string | undefined {
  const label = APP_LINK_RE.exec(hostOf(url))?.[1];
  return label ? BRANDS.find((b) => b.aliases.includes(label))?.id : undefined;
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
  // Adın içinde bir kurumun adresi: "Hesap <bilgi@banka.com>" kimlik iddiasıdır.
  for (const [, host] of fromName.matchAll(/@((?:[\p{L}\p{N}-]+\.)+\p{L}{2,})/gu)) {
    if (brandOfDomain(registrable(host))) return true;
  }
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
  /s[ıi]f[ıi]rla|yeni\s+(?:[sş]ifre|parola)|(?:[sş]ifre|parola)\S{0,30}\s+(?:yenile|de[gğ]i[sş]tir|belirle|olu[sş]tur)|reset\s+(?:your\s+)?password|new\s+password/i;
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
  const closedSector = CLOSED_SECTORS.has(BRANDS.find((b) => b.id === senderBrand)?.sector ?? '');
  // Kurum adresinden gelen, bilgi ya da para istemeyen ve tehdit etmeyen ileti. Adres
  // taklit edilmiş olsa bile okuyanı bir şey yapmaya zorlamıyordur.
  const ownOrApp = (url: string) => ownLink(url) || (senderBrand !== undefined && exactAppLinkBrand(url) === senderBrand);
  const strayTargets = meta.linkTargets.filter((url) => !ownOrApp(url) && !isFooterLink(url));
  const strayIsClean = !report.urls.some(
    (u) => strayTargets.includes(u.input) && u.signals.some((x) => x.weight >= SUBSTANTIVE_WEIGHT && x.id !== 'domain.no_https')
  );
  // Banka, kamu, kargo ve operatör kapsam dışıdır: adları en çok bunların taklit edilir ve
  // "uygulamamızı indirin", "borcunuzu inceleyin" gibi sakin cümleler de tuzaktır.
  const quietOwn =
    senderBrand !== undefined &&
    !closedSector &&
    !lookalike &&
    !freeMailSender &&
    meta.linkTargets.some(ownLink) &&
    meta.linkTargets.filter(ownOrApp).length > strayTargets.length &&
    strayIsClean &&
    !REPLY_WITH_DATA_RE.test(meta.body) &&
    !ACCOUNT_ACTION_RE.test(`${meta.subject ?? ''}\n${meta.body}`) &&
    !report.signals.some(
      (x) => x.weight > 0 && (x.category === 'sensitive_data' || ['lang.threat', 'lang.payment_request', 'official_source.phone'].includes(x.id))
    );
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
  const closedInstitution = meta.clientVerifiedSender === true && ownVoice && closedSector;
  const has = (id: string) => report.signals.some((s) => s.id === id && s.weight > 0);
  const hasThreat = has('lang.threat');
  // "Hesabınız kapatılacak, şu numarayı arayın": tuzak bağlantı değil numaradır, gönderen
  // adresi de taklit edilebilir. İstemci göndereni doğrulamadıysa ikisi de gevşetilmez.
  const phoneThreat = hasThreat && has('lang.callback') && meta.clientVerifiedSender !== true;
  // Bağlantı kuruma gitse de "bu numarayı arayın, yoksa…" ya da "bilginizi yanıtlayın"
  // taklit gönderenle işleyen bir tuzaktır: gevşetme uygulanmaz.
  const wholeText = `${meta.subject ?? ''}\n${meta.body}`;
  const asksBack =
    ((has('lang.callback') || CALL_NUMBER_RE.test(wholeText)) && (hasThreat || has('sensitive.credentials') || has('sensitive.otp'))) ||
    REPLY_WITH_DATA_RE.test(wholeText) ||
    asksSecretByMessage(foldForMatch(wholeText));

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
    // Yalnız ölçüm servisine giden bağlantı, sayfanın gönderene ait olduğunu göstermez.
    (ownVoice || (linkDomains.includes(senderDomain) && linkDomains.every((d) => d === senderDomain || EMAIL_SERVICE_DOMAINS.has(d)))) &&
    (knownSender || nameMatchesDomain(meta.fromName, senderDomain)) &&
    PASSWORD_RESET_RE.test(`${meta.subject ?? ''}\n${meta.body}`) &&
    !report.signals.some(
      (s) => s.weight > 0 && (OTHER_SECRET_IDS.has(s.id) || s.id === 'official_source.mismatch' || s.id === 'lang.threat')
    );

  // Bilgi, para ya da tehdit içeren iletide aşağıdaki iki yumuşatma da uygulanmaz.
  const pressing =
    asksBack || hasThreat || report.signals.some((s) => s.weight > MENTION_WEIGHT && (s.category === 'sensitive_data' || s.id === 'lang.payment_request' || s.id === 'lang.account_lure' || s.id.startsWith('intent.')));
  // GitHub bildirimindeki yorum: gönderen doğrulanmış ya da bağlantıların çoğu platformun
  // kendisine gidiyor, yorum da bilgi, para ya da hesap işlemi istemiyor. "Reply to this
  // email directly" her bildirimin altında durduğu için yanıt çağrısı burada sayılmaz.
  const fromCommentPlatform = COMMENT_PLATFORM_SENDERS.has(senderDomain) && !lookalike;
  const quietComment =
    fromCommentPlatform &&
    (meta.clientVerifiedSender === true || meta.linkTargets.filter(ownLink).length > strayTargets.length) &&
    strayIsClean &&
    !hasThreat &&
    !commentLures(wholeText) &&
    !report.signals.some((s) => s.weight > MENTION_WEIGHT && (s.category === 'sensitive_data' || s.id === 'lang.payment_request' || s.id === 'lang.account_lure' || s.id.startsWith('intent.')));
  const claimedSector = BRANDS.find((b) => b.id === report.claimedBrand?.brandId)?.sector;
  const viaRecruiter =
    RECRUITMENT_PLATFORMS.has(senderDomain) &&
    !pressing &&
    RECRUITMENT_RE.test(wholeText) &&
    meta.linkTargets.every((url) => registrable(url) === senderDomain || isFooterLink(url));
  const onlyCarrier =
    claimedSector === 'cargo' &&
    aligned &&
    !lookalike &&
    !pressing &&
    SHIPPED_BY_RE.test(wholeText) &&
    !ACCOUNT_ACTION_RE.test(wholeText) &&
    !CARRIER_NAME_RE.test(`${meta.fromName ?? ''} ${senderDomain}`);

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
      if (viaRecruiter) {
        s.weight = Math.min(s.weight, PLATFORM_CLAIM_WEIGHT);
        s.severity = 'medium';
        s.title = 'Kurum adına bir işe alım platformundan gönderilmiş';
        s.detail = `İleti ${brand ?? 'bir kurum'} adına yazılmış ama ${senderDomain} üzerinden geliyor. Kurumlar bu platformları kullanır, ancak herkes hesap açabildiği için yetkisi doğrulanamaz. Başvurunuzu kurumun kendi kariyer sayfasından kontrol edin.`;
        changed = true;
        signals.push(s);
        continue;
      }
      if (fromCommentPlatform && claimedId === senderBrand && !ownLinksOnly) {
        s.weight = Math.min(s.weight, quietComment ? 0.1 : 0.35);
        s.severity = quietComment ? 'info' : 'medium';
        s.title = 'Yorumdaki bağlantı dış siteye gidiyor';
        s.detail = `İletiyi ${brand ?? 'platform'} gönderiyor, ama metni bir kullanıcı yazıyor ve bağlantı ${brand ?? 'platform'} dışına çıkıyor.${
          quietComment ? '' : ' Hesabınızla ilgili bir işlem yapmanız isteniyorsa bağlantıyı kullanmayın, siteyi kendiniz açın.'
        }`;
        changed = true;
        signals.push(s);
        continue;
      }
      if (onlyCarrier) {
        s.weight = Math.min(s.weight, 0.15);
        s.severity = 'info';
        changed = true;
        signals.push(s);
        continue;
      }
      if (
        // Kurum kendi adına yazıyor: iddia doğru.
        (ownVoice && senderBrand !== undefined && claimedId === senderBrand) ||
        (meta.clientVerifiedSender === true && !lookalike && !freeMailSender && brand && onlyFollowUs(meta, claimedId, brand))
      ) {
        changed = true;
        continue;
      }
      // Kurum kendi adresinden yazıyor ve arada bir dış bağlantı var (iş ortağı, anket).
      // Gmail göndereni doğruladıysa iddia doğrudur. Doğrulamadıysa adres taklit
      // edilmiş olabilir: bağlantıların çoğu kurumun olmalı ve ileti ne bilgi ne para
      // istemeli, ne de tehdit etmeli.
      if (!lookalike && !freeMailSender && senderBrand !== undefined && claimedId === senderBrand && !sharedInBody && (meta.clientVerifiedSender === true || quietOwn)) {
        s.weight = Math.min(s.weight, 0.1);
        s.severity = 'info';
        changed = true;
        signals.push(s);
        continue;
      }
      // Kendi bağlantılarıyla yazan kurum başkasını anıyor (VakıfBank "World kart" der).
      if ((ownVoice || (quietOwn && !sharedInBody)) && senderBrand !== undefined && !findBrandsInText(meta.fromName ?? '').some((b) => b.id === claimedId)) {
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
    } else if (
      (s.id === 'sensitive.otp' || s.id === 'sensitive.credentials') &&
      s.weight > MENTION_WEIGHT &&
      !lookalike &&
      !asksBack &&
      !hasThreat &&
      // "Listeden çık" yalnız alan adını doğrular: tanınmayan gönderenin "şifrenizi yenilemek
      // için tıklayın" demesi istektir. Kod isteği aşağıda ayrıca aranır.
      ((senderVerified && (knownSender || s.id === 'sensitive.otp')) || ((senderVerified || aligned) && !SECRET_ACTION_RE.test(`${meta.subject ?? ''}\n${meta.body}`))) &&
      !sharedInBody &&
      !asksForCode(foldForMatch(`${meta.subject ?? ''}\n${meta.body}`)) &&
      !requestsSecret(`${meta.subject ?? ''}\n${meta.body}`)
    ) {
      s.weight = MENTION_WEIGHT;
      s.severity = 'low';
      changed = true;
    } else if (s.id === 'text.invisible_chars' && senderVerified && (aligned || ownVoice) && !hidesKeyword(meta.body)) {
      s.weight = Math.min(s.weight, 0.05);
      s.severity = 'info';
      changed = true;
    } else if (
      (s.id === 'domain.brand_in_subdomain' || s.id === 'domain.suspicious_tld') &&
      senderBrand !== undefined &&
      !sharedInBody &&
      ((meta.clientVerifiedSender === true && knownSender) || quietOwn) &&
      report.urls
        .filter((u) => u.signals.some((x) => x.id === s.id && x.weight > 0))
        .every((u) => (meta.clientVerifiedSender === true ? appLinkBrand(u.input) : exactAppLinkBrand(u.input)) === senderBrand)
    ) {
      // Kurum kendi uygulamasını açan bağlantıyı gönderiyor (midas.onelink.me, twitch.app.link).
      s.weight = Math.min(s.weight, 0.05);
      s.severity = 'info';
      changed = true;
    } else if (s.id === 'domain.brand_keyword' && meta.clientVerifiedSender === true && ownLinksOnly) {
      // Yayın platformunun kendi bülteni: yazı başlığında kurum adı geçmesi olağandır.
      s.weight = Math.min(s.weight, 0.05);
      s.severity = 'info';
      changed = true;
    } else if (
      s.id === 'sensitive.card' &&
      ((ownVoice && senderBrand !== undefined) || (senderVerified && aligned && !hasThreat && !has('official_source.mismatch') && !CARD_ACTION_RE.test(wholeText))) &&
      onlyMentionsCard(s, wholeText)
    ) {
      // Bankanın kendi kampanyası "kredi kartı" der; bilgi girilecek yabancı bir yer yok.
      s.weight = Math.min(s.weight, OWN_CARD_WEIGHT);
      s.severity = 'info';
      changed = true;
    } else if (
      closedInstitution &&
      !asksBack &&
      s.weight > MENTION_WEIGHT &&
      (s.category === 'language' || s.category === 'sensitive_data' || s.id.startsWith('intent.')) &&
      s.id !== 'lang.remote_access'
    ) {
      // Gmail göndereni doğruladı, alan adı kayıtlı bir banka/kamu/operatöre ait ve
      // bağlantılar kendi sitesine gidiyor: iletiyi kurumun kendisi yazmıştır. Google,
      // PayPal gibi başkasının metnini taşıyan platformlar bu kapsamda değildir.
      s.weight = MENTION_WEIGHT;
      s.severity = 'low';
      changed = true;
    } else if (s.id === 'sender.display_name_mismatch' && viaRecruiter) {
      // Aynı olgunun ikinci anlatımı: uyuşmazlık yukarıda zaten sayıldı.
      s.weight = Math.min(s.weight, MENTION_WEIGHT);
      s.severity = 'low';
      changed = true;
    } else if (s.id === 'lang.account_lure' && (ownVoice || quietOwn)) {
      s.weight = Math.min(s.weight, 0.1);
      s.severity = 'info';
      changed = true;
    } else if (s.id === 'sender.display_name_mismatch' && senderVerified) {
      s.weight = Math.min(s.weight, 0.1);
      s.severity = 'low';
      changed = true;
    } else if (
      relax &&
      !untouchable(s) &&
      // Kendi alanından yazmak bu tuzağı aklamaz: sayfayı da o alanda gönderen hazırlamıştır.
      (s.id !== 'lang.account_lure' || knownSender) &&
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

  // "Bilgi hırsızlığı niyeti" iki kanıtın birleşimidir: kurum taklidi VE bilgi isteği.
  // Biri yukarıda çürütüldüyse sonuç da ayakta kalmaz.
  const intent = signals.find((s) => s.id === 'intent.credential_harvest');
  if (intent && intent.weight > MENTION_WEIGHT) {
    const before = (test: (s: Signal) => boolean) => report.signals.some((s) => s.weight >= 0.3 && test(s));
    const after = (test: (s: Signal) => boolean) => signals.some((s) => s.weight >= 0.3 && test(s));
    const claim = (s: Signal) => s.id === 'official_source.mismatch' || s.id.startsWith('sender.') || s.id.startsWith('domain.brand') || s.id === 'domain.typosquat' || s.id === 'domain.homoglyph';
    const data = (s: Signal) => s.category === 'sensitive_data';
    if ((before(claim) && !after(claim)) || (before(data) && !after(data))) {
      intent.weight = MENTION_WEIGHT;
      intent.severity = 'low';
      changed = true;
    }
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
  // Gönderen kim olursa olsun: yalnız destekleyici işaretler uyarı üretmez. "Ödülünüz
  // hazır, cüzdanınızı doğrulayın" ise reklam değildir: işlem isteği muafiyeti kaldırır.
  const onlySupporting =
    !hidesKeyword(meta.body) && 
    !ACCOUNT_ACTION_RE.test(`${meta.subject ?? ''}\n${meta.body}`) &&
    signals.every((s) => s.weight <= 0.1 || (SUPPORTING_IDS.has(s.id) && !(s.id === 'lang.too_good' && s.weight >= 0.3)));
  const capped = weakOnly || onlySupporting;
  if (capped && report.riskScore > WEAK_ONLY_SCORE) changed = true;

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
  for (const s of signals) {
    const contribution = scored.contributions.get(s.id);
    if (contribution === undefined) delete s.contribution;
    else s.contribution = contribution;
  }
  // Kalibrasyon yalnızca gevşetir: puan hiçbir zaman artmaz.
  const riskScore = Math.min(report.riskScore, scored.riskScore, capped ? WEAK_ONLY_SCORE : 100);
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
