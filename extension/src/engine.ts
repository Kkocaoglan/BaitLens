// Eklentinin analiz çekirdeği: web uygulamasıyla AYNI motor (lib/pipeline.ts),
// tarayıcıda çalışacak ayarlarla. Saf modül — chrome.* API'si kullanmaz,
// böylece vitest ile Node'da test edilebilir.
//
// Eklentide KAPALI olan ağ aşamaları: yönlendirme takibi, RDAP alan adı yaşı,
// sertifika yaşı, hedef sayfa incelemesi. Bunlar şüpheli adrese bağlanmayı
// gerektirir; e-posta okunurken kullanıcının haberi olmadan yapılmamalıdır.
// Açık olabilecekler: USOM sorgusu (yalnız alan adı gider), AI (isteğe bağlı).
import { getDomain, parse } from 'tldts';
import { lookupUsom } from '@/lib/analyzers/usom';
import { latinizeLookalikes } from '@/lib/analyzers/homoglyph';
import { foldForMatch } from '@/lib/analyzers/textSpans';
import { EMAIL_SERVICE_DOMAINS } from '@/lib/data/emailServices';
import { brandOfDomain, calibrateForEmail, isPlatformThread, isSharedPage } from '@/lib/emailContext';
import { isGoogleLinkDomain, isKnownGood } from '@/lib/data/knownGood';
import { BRANDS, findBrandByDomain, SHORTENERS } from '@/lib/data/brands';
import { analyze } from '@/lib/pipeline';
import { buildRecommendations } from '@/lib/advice';
import { verdictTitle } from '@/lib/scoring';
import type { AnalysisReport, Signal, UrlFinding } from '@/lib/types';
import type { AiProviderFn } from './ai/types';
import { MAX_LINKS, clampBody, clampFrom, clampSubject } from './mail';
import type { Settings } from './settings';

export interface MailLink {
  href: string;
  /** Bağlantının ekranda görünen metni. */
  text: string;
}

export interface MailInput {
  /** 'Ad <adres@alan>' ya da 'adres@alan'. */
  from?: string;
  subject?: string;
  /** Posta istemcisi gönderenin kimliğini doğruluyor mu (Gmail'in başlıktaki "abonelikten çık" bağlantısı). */
  clientVerifiedSender?: boolean;
  body: string;
  links: MailLink[];
  /** Posta arayüzünden gelen e-postada gönderen adresi bulunamadı. */
  senderUnreadable?: boolean;
  /** Gövdede yazı yok, yalnız görsel var. */
  imageOnly?: boolean;
  bodyTruncated?: boolean;
  linksTruncated?: boolean;
}

export type LinkRisk = 'danger' | 'caution' | 'none';

export interface LinkVerdict {
  href: string;
  /** Gmail/Outlook sarmalayıcısından çıkarılmış gerçek hedef. */
  target: string;
  domain: string;
  risk: LinkRisk;
  /** Varsayılan ayarla tıklama durdurulur mu? */
  stop: boolean;
  reasons: string[];
  trusted: boolean;
  /** USOM kaydı ya da bağlantı metni aldatmacası yoksa kullanıcı "güveniyorum" diyebilir. */
  trustable: boolean;
}

export interface MailVerdict {
  report: AnalysisReport;
  /** Gösterilecek bant: bağlantı metni aldatmacası varsa en az 'suspicious'. */
  displayBand: AnalysisReport['band'];
  /** Bandı mesajın puanı değil, aldatıcı bir bağlantı yükseltti. */
  raisedByLink: boolean;
  links: LinkVerdict[];
  extraSignals: Signal[];
  /** Yapılamayan kontroller; düşük puan güvence gibi okunmasın diye gösterilir. */
  notes: string[];
}

const USOM_CONCURRENCY = 6;
const MAX_LINK_TEXT_CHARS = 300;

// Gerçek hedefi kendi adresinin içinde taşıyan yönlendiriciler. Yalnız sahibi
// belli servisler: başkasının açabildiği bir alan burada olsaydı, "hedef" diye
// zararsız bir adres gösterip asıl sayfayı gizleyebilirdi.
const REDIRECTORS: readonly { host: RegExp; path: RegExp; params: readonly string[] }[] = [
  { host: /^(?:www\.)?google\.(?:com|[a-z]{2}|com?\.[a-z]{2})$/, path: /^\/url$/, params: ['q', 'url'] },
  { host: /\.safelinks\.protection\.outlook\.com$/, path: /^/, params: ['url'] },
  { host: /^lm?\.(?:facebook|instagram|messenger)\.com$/, path: /^/, params: ['u'] },
  { host: /^(?:www\.)?youtube\.com$/, path: /^\/redirect$/, params: ['q'] },
  { host: /^(?:[a-z]+\.)?linkedin\.com$/, path: /^\/(?:redir\/redirect|safety\/go)\/?$/, params: ['url'] },
];
const GOOGLE_AMP_PATH = /^\/amp\/(s\/)?(.+)$/;
const MAX_UNWRAP = 5;

/** Yönlendiricinin taşıdığı hedefler; Google gibi aynı parametrede sonuncusu önce gelir. */
function wrappedTargets(u: URL): string[] {
  const host = u.hostname.toLowerCase().replace(/\.+$/, '');
  const r = REDIRECTORS.find((x) => x.host.test(host) && x.path.test(u.pathname));
  return r ? r.params.flatMap((p) => u.searchParams.getAll(p).reverse()).filter((t) => /^https?:\/\//i.test(t)) : [];
}

function unwrapOnce(u: URL): string | undefined {
  const host = u.hostname.toLowerCase().replace(/\.+$/, '');
  const [target] = wrappedTargets(u);
  if (target) return target;
  const amp = REDIRECTORS[0].host.test(host) && GOOGLE_AMP_PATH.exec(u.pathname);
  return amp ? `${amp[1] ? 'https' : 'http'}://${amp[2]}${u.search}` : undefined;
}

/** Bilinen yönlendiricileri (iç içe olsalar da) açıp gerçek hedefi verir. Ağa çıkmaz. */
export function unwrapLink(href: string): string {
  let current = href;
  try {
    for (let i = 0; i < MAX_UNWRAP; i++) {
      const next = unwrapOnce(new URL(current));
      if (!next) break;
      current = next;
    }
    return current === href ? new URL(href).toString() : current;
  } catch {
    return current;
  }
}

/**
 * Bağlantı birden çok siteyi birden mi gösteriyor (q=banka&q=tuzak)? Hangisinin
 * açılacağı yönlendiriciye bağlıdır; meşru bağlantıda böyle bir belirsizlik olmaz.
 */
function hasConflictingTargets(href: string): boolean {
  let current = href;
  try {
    for (let i = 0; i < MAX_UNWRAP; i++) {
      const url = new URL(current);
      if (new Set(wrappedTargets(url).map(registrableOf)).size > 1) return true;
      const next = unwrapOnce(url);
      if (!next) return false;
      current = next;
    }
  } catch {
    // Ayrıştırılamayan adres aşağıda zaten incelenemez.
  }
  return false;
}

export function registrableOf(urlOrHost: string): string {
  try {
    const host = /^[a-z]+:\/\//i.test(urlOrHost) ? new URL(urlOrHost).hostname : urlOrHost;
    return (getDomain(host) ?? host).toLowerCase();
  } catch {
    return '';
  }
}

/**
 * "Bu alan adına güveniyorum" kaydının anahtarı. Herkesin sayfa açabildiği
 * platformlarda (vercel.app, github.io…) tek bir sayfayı, platformu değil, gösterir.
 */
export function trustKeyOf(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return getDomain(host, { allowPrivateDomains: true }) ?? host;
  } catch {
    return '';
  }
}

/**
 * Platformun bir kullanıcıya ayırdığı site (ali.github.io); sıradan adreste ve platformun
 * kendi adresinde boş. Kayıtlı alan adı aynı olsa da iki kullanıcının sitesi farklıdır.
 */
function tenantOf(urlOrHost: string): string {
  try {
    const host = (/^[a-z]+:\/\//i.test(urlOrHost) ? new URL(urlOrHost).hostname : urlOrHost).toLowerCase();
    const own = getDomain(host, { allowPrivateDomains: true });
    return own && own !== getDomain(host) ? own : '';
  } catch {
    return '';
  }
}

/** Yazıda bir kullanıcının sitesi gösterilip aynı platformdaki başka birine mi gidiliyor? */
function otherTenant(shownHost: string, target: string): { shown: string; actual: string } | null {
  const [shown, actual] = [tenantOf(shownHost), tenantOf(target)];
  return shown && actual && shown !== actual && registrableOf(shownHost) === registrableOf(target) ? { shown, actual } : null;
}

// Nokta gibi görünen işaretler: "banka․com" okuyana adres gibi görünür.
const DOT_LOOKALIKE_RE = /[\u2024\u3002\uA4F8\uFE52\uFF0E\uFF61]/g;
const INVISIBLE_RE = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;
const SHOWN_DOMAIN_RE =
  /(?<![\p{L}\p{N}@._-])(?:https?:\/\/)?((?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+(?:\p{Ll}{2,}|\p{Lu}{2,}))(?![\p{L}\p{N}@-])/gu;
const SENSITIVE_SECTORS = new Set(['bank', 'government', 'cargo', 'telecom']);

// Ziyaretçinin kendi sayfasını yayınlayamadığı siteler: banka, kamu, kargo ve
// operatörler ile bu havayolları. Google, GitHub gibi platformlar bilerek yoktur.
const CLOSED_SITE_IDS: ReadonlySet<string> = new Set(['thy', 'ajet', 'pegasus', 'sunexpress']);

// Bültende başkasının sitesi adıyla anılıp gönderenin kendi sayfasına götürülür (Medium
// yazı başlığı, Coursera'daki eğitmen). Yalnız bilinen siteler: tanınmayan bir gönderen
// listede olmayan bir okulu bu yolla taklit edebilir.
const isEstablished = (domain: string): boolean => isKnownGood(domain) || brandOfDomain(domain) !== undefined;

/**
 * Metindeki adres hedeften farklı, ama hedef gönderenin kendisi mi? Tek dar durum:
 * kimliği doğrulanmış kayıtlı kurum kendi kapalı sitesine gönderiyor ve metin başka
 * bir kayıtlı kurumu göstermiyor (milesandsmiles.com → turkishairlines.com).
 */
function leadsToSender(
  mm: { shown: string; actual: string },
  mail: { domain: string; verified: boolean; target: string }
): boolean {
  if (mail.verified && mm.actual === mail.domain && !brandOfDomain(mm.shown) && isEstablished(mm.actual) && !isSharedPage(mail.target)) return true;
  const owner = findBrandByDomain(mm.actual);
  return Boolean(
    mail.verified &&
      owner &&
      (SENSITIVE_SECTORS.has(owner.sector) || CLOSED_SITE_IDS.has(owner.id)) &&
      findBrandByDomain(mail.domain)?.id === owner.id &&
      !findBrandByDomain(mm.shown)
  );
}

function shownHosts(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(SHOWN_DOMAIN_RE)) {
    try {
      const host = new URL(`https://${m[1]}`).hostname;
      const domain = getDomain(host);
      // Yalnız gerçek uzantılar: "Rapor.pdf" alan adı değildir.
      if (domain && parse(domain).isIcann) out.push(host);
    } catch {
      // Adres olarak ayrıştırılamayan metin atlanır.
    }
  }
  return out;
}

const shownDomains = (text: string): string[] => shownHosts(text).map(registrableOf);

const DOCUMENT_NAME_RE = /\.(?:pdf|docx?|xlsx?|pptx?|zip|rar|7z|html?|exe|msi|apk|iso|img)$/i;

/** Ekranda bir alan adı/URL gösterip başka yere giden bağlantı ("bağlantı metni aldatmacası"). */
export function anchorMismatch(
  link: MailLink
): { shown: string; actual: string; weak?: true } | null {
  const text = link.text.replace(INVISIBLE_RE, '').replace(DOT_LOOKALIKE_RE, '.').trim();
  const actual = registrableOf(unwrapLink(link.href));
  if (!actual) return null;

  const m = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[/:?#]\S*)?$/i.exec(text);
  if (m?.[1]) {
    // "Node.js" ve "ad.soyad" adres değildir: uzantı gerçekten var olmalı. Belge adı
    // ("dava-184782.pdf") ise başka siteye götürüyorsa yine aldatmadır.
    if (!parse(m[1]).isIcann && !/^https?:/i.test(text) && !DOCUMENT_NAME_RE.test(text)) return null;
    const shown = registrableOf(m[1]);
    const tenant = otherTenant(m[1], unwrapLink(link.href));
    if (tenant) return tenant;
    // Google ve Kaggle bildirimlerindeki c.gle, Google'ın kendi kısa bağlantısıdır.
    if (/^(?:google|kaggle)\.com$/.test(shown) && isGoogleLinkDomain(actual)) return null;
    // slack.com yazıp slackhq.com'a gitmek aynı kurumun iki adresidir.
    const owner = brandOfDomain(shown);
    if (owner && owner === brandOfDomain(actual) && !isSharedPage(unwrapLink(link.href))) return null;
    return shown && shown !== actual ? { shown, actual } : null;
  }

  // Adres bir cümlenin içinde: hassas bir kurumunki ise güçlü, değilse zayıf işaret.
  const shown = shownDomains(text);
  const impersonated = shown.find((domain) => {
    const brand = findBrandByDomain(domain);
    return (
      brand && SENSITIVE_SECTORS.has(brand.sector) && findBrandByDomain(actual)?.id !== brand.id
    );
  });
  if (impersonated) return { shown: impersonated, actual };
  const tenant = shownHosts(text).slice(0, 1).map((host) => otherTenant(host, unwrapLink(link.href)))[0];
  if (tenant) return { ...tenant, weak: true };
  return shown[0] && shown[0] !== actual ? { shown: shown[0], actual, weak: true } : null;
}

/** Motorun beklediği metin: başlık satırları (gönderen analizörü için) + gövde + gövdede görünmeyen hedefler. */
export function composeText(mail: MailInput): string {
  const lines: string[] = [];
  if (mail.from) lines.push(`Kimden: ${mail.from}`);
  if (mail.subject) lines.push(`Konu: ${mail.subject}`);
  if (lines.length) lines.push('');
  lines.push(mail.body.trim());

  const hidden = uniqueTargets(mail.links).filter((t) => !mail.body.includes(t));
  if (hidden.length) {
    lines.push('', 'Bağlantılar:', ...hidden);
  }
  return lines.join('\n');
}

function uniqueTargets(links: MailLink[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const link of links) {
    const target = unwrapLink(link.href);
    if (!/^https?:\/\//i.test(target) || seen.has(target)) continue;
    seen.add(target);
    out.push(target);
    if (out.length >= MAX_LINKS) break;
  }
  return out;
}

function findingFor(report: AnalysisReport, target: string): UrlFinding | undefined {
  let host = '';
  try {
    host = new URL(target).hostname.toLowerCase();
  } catch {
    return undefined;
  }
  const normalized = new URL(target).href;
  return (
    report.urls.find((f) => f.input === target || f.input === normalized) ??
    report.urls.find((f) => f.hostname.toLowerCase() === host)
  );
}

const STRONG = new Set(['high', 'critical']);
// Yalnız bağlantı adresinden gelen kanıt: metnin ne istediğini anlatmaz.
const ADDRESS_EVIDENCE_RE = /^(?:domain|redirect|qr)\./;
const CONTENT_WEIGHT = 0.25;

/** Adresin kendisi banka, kamu, kargo ya da operatör adı taşıyor ama resmi değil. */
function imitatesSensitiveBrand(finding: UrlFinding | undefined): boolean {
  const brand = BRANDS.find((b) => b.id === finding?.matchedBrand?.brandId);
  return Boolean(
    brand &&
      SENSITIVE_SECTORS.has(brand.sector) &&
      finding?.signals.some((s) => s.id === 'domain.brand_keyword' && s.weight > 0)
  );
}

// E-posta pazarlama servislerinin tıklama takip alan adları (lib/data/emailServices.ts):
// bülten bağlantıları görünen adresten farklı bir alana gider ama bu tek başına
// oltalama değildir. Bu durumda uyarı "dikkat" seviyesinde kalır.
export const CLICK_TRACKING_DOMAINS: ReadonlySet<string> = EMAIL_SERVICE_DOMAINS;

const UNSUBSCRIBE_RE = /unsubscribe|opt-?out|preferences|abonelik|listeden\s*(?:çık|cik)|uyelik-?iptal/i;

/**
 * Tanımadığımız bir ölçüm alanına inanılabilir mi? Küçük bir gönderen kendi adresini
 * gösterip bütün tıklamaları ölçümden geçirebilir. İki durumda bu açıklama geçersizdir:
 * bilinen kurumlar (GitHub yorumuna "github.com" yazan saldırgan da bu yolu kullanır) ve
 * başka bağlantısı doğrudan kendi sitesine giden ileti — ölçüm kullansaydı o da geçerdi.
 */
function mayUseOwnTracker(links: readonly MailLink[], senderDomain: string, verified: boolean): boolean {
  if (!verified || !senderDomain || isEstablished(senderDomain)) return false;
  return !links.some((l) => {
    const target = unwrapLink(l.href);
    return registrableOf(target) === senderDomain && !UNSUBSCRIBE_RE.test(`${target} ${l.text}`);
  });
}

/**
 * Görünen adres ile hedefin farkı yalnız bülten takibinden mi geliyor? Banka
 * adresi gösterip başka gönderenin takip bağlantısına giden metin aldatmadır.
 */
function isTrackedLink(mm: { shown: string; actual: string }, senderDomain: string, ownTracker = false): boolean {
  if (ownTracker && senderDomain && mm.shown === senderDomain) return true;
  if (!CLICK_TRACKING_DOMAINS.has(mm.actual)) return false;
  const brand = findBrandByDomain(mm.shown);
  return !(
    senderDomain &&
    brand &&
    SENSITIVE_SECTORS.has(brand.sector) &&
    findBrandByDomain(senderDomain)?.id !== brand.id
  );
}

export function linkVerdicts(
  report: AnalysisReport,
  links: MailLink[],
  trustedDomains: readonly string[],
  senderDomain = '',
  senderVerified = false
): LinkVerdict[] {
  const trusted = new Set(trustedDomains);
  // İletinin puanı yalnız bir bağlantının adresinden geliyorsa, bu kusur aynı iletideki
  // bilinen ve ilgisiz bir siteye (YouTube, kurumun kendi sayfası) geçmez. Metin bilgi,
  // para ya da acele istiyorsa ya da adres USOM listesindeyse her bağlantı etkilenir.
  const addressOnly = !report.signals.some((s) => s.weight >= CONTENT_WEIGHT && !ADDRESS_EVIDENCE_RE.test(s.id));
  const flaggedSites = new Set(
    report.urls.filter((u) => u.signals.some((s) => s.weight > 0 && s.severity !== 'info')).map((u) => registrableOf(u.input))
  );
  const ownTracker = mayUseOwnTracker(links, senderDomain, senderVerified);
  const out: LinkVerdict[] = [];

  // Aynı adres birden çok metinle verilebilir; en güçlü aldatma işareti geçerlidir.
  const byHref = new Map<string, ReturnType<typeof anchorMismatch>>();
  for (const link of links) {
    const found = anchorMismatch(link);
    const known = byHref.get(link.href);
    if (!byHref.has(link.href) || (found && (!known || (known.weak && !found.weak)))) {
      byHref.set(link.href, found);
    }
  }

  for (const [href, found] of byHref) {
    const rawMismatch =
      found && leadsToSender(found, { domain: senderDomain, verified: senderVerified, target: unwrapLink(href) }) ? null : found;
    const target = unwrapLink(href);
    if (!/^https?:\/\//i.test(target)) continue;

    const domain = trustKeyOf(target);
    const finding = findingFor(report, target);
    const signals = finding?.signals ?? [];
    // İletideki başka bir bağlantının riski, bildirimin kendi yazışma sayfasına geçmez.
    const official = isPlatformThread(target, senderDomain) || signals.some((s) => s.id === 'domain.official');
    const usomListed = Boolean(finding?.usom?.listed);
    const viaTracker = Boolean(rawMismatch && isTrackedLink(rawMismatch, senderDomain, ownTracker));
    const tracking = viaTracker && !rawMismatch?.weak;
    const mismatch = viaTracker || rawMismatch?.weak ? null : rawMismatch;
    const weakMismatch = !viaTracker && rawMismatch?.weak ? rawMismatch : null;
    // Google Sites, bit.ly gibi yerlerde sayfa sahibi alan adından anlaşılmaz.
    const sharedHost =
      domain === registrableOf(target) &&
      Boolean(finding?.isUserContentHost || finding?.trustedPlatform || finding?.isShortener);
    const reasons: string[] = [];
    const conflicting = hasConflictingTargets(href);

    if (conflicting) reasons.push('Bağlantı, içinde birden çok farklı siteyi birden taşıyor; hangisinin açılacağı gizleniyor.');
    if (usomListed) reasons.push('Bu adres USOM zararlı bağlantılar listesinde kayıtlı.');
    if (mismatch) {
      reasons.push(
        `Bağlantı metni "${mismatch.shown}" gösteriyor ama gerçekte "${mismatch.actual}" adresine gidiyor.`
      );
    }
    if (weakMismatch) {
      reasons.push(
        `Bağlantı metninde "${weakMismatch.shown}" geçiyor, bağlantı "${weakMismatch.actual}" adresine gidiyor.`
      );
    }
    if (tracking && rawMismatch) {
      reasons.push(
        CLICK_TRACKING_DOMAINS.has(rawMismatch.actual)
          ? `Bağlantı metni "${rawMismatch.shown}" gösteriyor; tıklama önce "${rawMismatch.actual}" takip servisinden geçiyor (bültenlerde yaygın, yine de dikkat).`
          : `Bağlantı metni "${rawMismatch.shown}" gösteriyor ama "${rawMismatch.actual}" adresine gidiyor. Gönderenin tıklama ölçümü olabilir; bu, bilinen bir takip servisi değil.`
      );
    }
    for (const s of signals) {
      if (s.weight > 0 && s.severity !== 'info' && s.id !== 'threat_intel.usom') {
        reasons.push(s.evidence ? `${s.title} — ${s.evidence}` : s.title);
      }
    }

    const strongUrlSignal = signals.some((s) => s.weight > 0 && STRONG.has(s.severity));
    const mediumUrlSignal = signals.some((s) => s.weight > 0 && s.severity === 'medium');

    const site = registrableOf(target);
    const unrelated = addressOnly && !sharedHost && isEstablished(site) && !flaggedSites.has(site);
    const band = unrelated ? 'low' : report.band;

    let risk: LinkRisk = 'none';
    if (conflicting || usomListed || mismatch || strongUrlSignal || imitatesSensitiveBrand(finding) || (band === 'high' && !official)) {
      risk = 'danger';
    } else if (tracking || weakMismatch || mediumUrlSignal || (band === 'suspicious' && !official)) {
      risk = 'caution';
    }
    if (risk !== 'none' && reasons.length === 0) {
      const content = `E-postanın içeriği ${report.band === 'high' ? 'güçlü oltalama işaretleri' : 'şüpheli işaretler'} taşıyor`;
      reasons.push(
        finding?.trustedPlatform
          ? `${content}. Bağlantı ${finding.trustedPlatform} adresine gidiyor; orada herkes içerik yayımlayabilir.`
          : isEstablished(registrableOf(target))
            ? `${content}. Bağlantı bilinen bir siteye gidiyor, yine de sizden isteneni kurumun kendi kanalından doğrulayın.`
            : `${content} ve bu bağlantı resmi bir alan adına gitmiyor.`
      );
    }

    // Kullanıcının güvendiği alan adı: USOM kaydı ve metin aldatmacası dışında uyarı verilmez.
    const isTrusted = trusted.has(domain) && !sharedHost;
    if (isTrusted && !usomListed && !mismatch && !conflicting) risk = 'none';

    // Tek başına "dikkat" yalnız işaretlenir; e-postanın kendisi de şüpheliyse durdurulur.
    const stop = risk === 'danger' || (risk === 'caution' && report.band !== 'low');
    out.push({ href, target, domain, risk, stop, reasons: [...new Set(reasons)].slice(0, 6), trusted: isTrusted, trustable: !usomListed && !mismatch && !conflicting && !sharedHost });
    if (out.length >= MAX_LINKS) break;
  }
  return out;
}

// İstisna bilerek tek servisle sınırlıdır: bit.ly gibi yaygın kısaltıcılarda puanın
// düşmesi, aynı e-postadaki ikinci bağlantının engelini kaldırıyordu.
const SHOWN_ONLY_SHORTENER = 'mth.tc';

/**
 * Kısaltılmış adres yalnız, başka yere giden bir bağlantının yazısında mı geçiyor?
 * Gönderen doğrulanmış olmalı ve diğer bağlantılar onun kendi alanına gitmeli;
 * yoksa puanın düşmesi başka bir bağlantının engelini kaldırabilirdi.
 */
function shortenerOnlyShown(mail: MailInput, senderDomain: string): boolean {
  if (mail.clientVerifiedSender !== true || !senderDomain) return false;
  const isShort = (domain: string) => SHORTENERS.includes(domain);
  let rest = mail.body;
  let found = false;
  for (const link of mail.links) {
    const target = registrableOf(unwrapLink(link.href));
    if (isShort(target)) return false;
    const mm = anchorMismatch(link);
    if (mm && !mm.weak && mm.shown === SHOWN_ONLY_SHORTENER) {
      found = true;
      rest = rest.replace(link.text.trim(), ' ');
    } else if (target !== senderDomain) return false;
  }
  // Gövdede bağlantı yazısı dışında kısaltılmış adres kaldıysa işaret sürer.
  return found && !shownDomains(rest).some(isShort);
}

// E-posta kendi içine "BaitLens: risk bulunamadı" yazıp sonucu taklit edebilir.
const FAKE_RESULT_RE = /baitlens[^\n]{0,120}(?:bulunamadi|guvenli(?!k)|temiz|sorun\s+yok|kesin\s+hukum|\d\s?\/\s?100|\bsafe\b)/;

const imitatesResult = (body: string): boolean =>
  FAKE_RESULT_RE.test(foldForMatch(latinizeLookalikes(body.replace(INVISIBLE_RE, '')).text));

export interface EngineDeps {
  ai?: AiProviderFn;
  usom?: typeof lookupUsom;
}

export async function analyzeMail(
  input: MailInput,
  settings: Settings,
  deps: EngineDeps = {}
): Promise<MailVerdict> {
  const clamped = clampBody(input.body);
  const mail: MailInput = {
    ...input,
    // Satır sonu, ada ya da konuya sahte bir "Kimden:" satırı ekletebilirdi.
    from: input.from && clampFrom(input.from.replace(/\s+/g, ' ')),
    subject: input.subject && clampSubject(input.subject.replace(/\s+/g, ' ')),
    body: clamped.body,
    links: input.links.map((l) => ({ ...l, text: l.text.slice(0, MAX_LINK_TEXT_CHARS) })),
  };
  // Yalnız görselli, göndereni okunamayan e-postada motora verilecek metin kalmayabilir.
  const text = composeText(mail) || (mail.imageOnly ? '[Görsel]' : '');
  const targets = uniqueTargets(mail.links);
  const aiOn = settings.aiProvider !== 'off' && Boolean(deps.ai);

  const raw = await analyze(
    {
      text,
      options: { aiEnabled: aiOn, followRedirects: false, lang: settings.lang },
    },
    {
      ...(aiOn && deps.ai ? { gemini: deps.ai } : {}),
      usom: limitConcurrency(deps.usom ?? lookupUsom, USOM_CONCURRENCY),
      linkUrls: targets,
      maxUrls: MAX_LINKS,
      usomLookup: settings.usomLookup,
      domainAgeLookup: false,
      pageInspection: false,
      certLookup: false,
    }
  );

  const sender = parseFrom(mail.from);
  const senderDomain = registrableOf(sender.address?.split('@')[1] ?? '');
  const ownTracker = mayUseOwnTracker(mail.links, senderDomain, Boolean(mail.clientVerifiedSender));
  const extraSignals: Signal[] = [];
  for (const link of mail.links) {
    if (hasConflictingTargets(link.href)) {
      extraSignals.push({
        id: 'link.conflicting_targets',
        category: 'domain',
        severity: 'high',
        weight: 0,
        title: 'Bağlantı birden çok hedef taşıyor',
        detail: 'Yönlendirme adresinin içinde farklı siteler var; hangisinin açılacağı görünmüyor.',
        evidence: registrableOf(unwrapLink(link.href)),
        source: 'rule',
      });
    }
    const mm = anchorMismatch(link);
    if (!mm || mm.weak || isTrackedLink(mm, senderDomain, ownTracker)) continue;
    if (leadsToSender(mm, { domain: senderDomain, verified: Boolean(mail.clientVerifiedSender), target: unwrapLink(link.href) })) continue;
    extraSignals.push({
      id: 'link.text_mismatch',
      category: 'domain',
      severity: 'high',
      weight: 0,
      title: 'Bağlantı metni ile gerçek hedef farklı',
      detail: 'E-postada görünen adres ile tıklayınca gidilecek adres aynı değil.',
      evidence: `${mm.shown} → ${mm.actual}`,
      source: 'rule',
    });
  }

  // E-posta bağlamı kalibrasyonu (lib/emailContext.ts): gövdenin derinindeki
  // marka anmaları iddia sayılmaz; doğrulanmış/tutarlı göndericide zayıf
  // işaretler gevşetilir. Puan yalnızca düşebilir.
  const calibration = calibrateForEmail(raw, {
    fromName: sender.name,
    fromAddress: sender.address,
    subject: mail.subject,
    body: mail.body,
    linkTargets: mail.links.map((l) => unwrapLink(l.href)).filter((t) => /^https?:\/\//i.test(t)),
    clientVerifiedSender: mail.clientVerifiedSender,
    shortenerOnlyShown: shortenerOnlyShown(mail, senderDomain),
  });
  // Düşük puanda zayıf işaretler öneri üretmez.
  const telling = calibration.signals.filter((s) => s.weight > (calibration.band === 'low' ? 0.25 : 0));
  const report: AnalysisReport = calibration.changed
    ? {
        ...raw,
        signals: calibration.signals,
        riskScore: calibration.riskScore,
        band: calibration.band,
        summary: calibration.summary,
        // Başlık ve öneriler de son karara göredir; eski puandan kalan "ihbar edin" yanıltır.
        verdictTitle: verdictTitle(calibration.band),
        recommendations: buildRecommendations({
          signals: telling,
          band: calibration.band,
          claimed: telling.some((s) => s.id === 'official_source.mismatch') ? raw.claimedBrand : undefined,
          hasUrl: raw.urls.length > 0,
          lang: settings.lang,
        }),
      }
    : { ...raw, signals: calibration.signals };

  const links = linkVerdicts(report, mail.links, settings.trustedDomains, senderDomain, Boolean(mail.clientVerifiedSender));
  const notes: string[] = [];
  if (imitatesResult(mail.body)) {
    notes.push('E-postanın içinde BaitLens sonucu gibi görünen bir yazı var. Gerçek sonuç yalnız bu kutudadır.');
  }
  if (mail.senderUnreadable) {
    notes.push('Gönderen adresi okunamadı; gönderen taklidi kontrol edilmedi.');
  }
  if (mail.imageOnly) {
    notes.push('E-posta görsellerden oluşuyor; görseldeki yazı incelenmedi.');
  }
  if (settings.usomLookup && report.urls.some((u) => u.usom && !u.usom.checked && !u.usom.listed)) {
    notes.push('Bazı bağlantılar için USOM yanıtı alınamadı.');
  }
  if (mail.bodyTruncated || clamped.truncated) {
    notes.push('E-posta çok uzun; orta bölümü incelenmedi.');
  }
  if (mail.linksTruncated || new Set(mail.links.map((l) => l.href)).size > MAX_LINKS) {
    notes.push(`Yalnızca ilk ${MAX_LINKS} bağlantı incelendi.`);
  }
  const anyMismatchDanger = extraSignals.length > 0 && links.some((l) => l.risk === 'danger');
  const displayBand =
    report.band === 'low' && anyMismatchDanger ? 'suspicious' : report.band;

  return {
    report,
    displayBand,
    raisedByLink: displayBand !== report.band,
    links,
    extraSignals: dedupeById(extraSignals),
    notes,
  };
}

/** Çok bağlantılı e-posta USOM'a aynı anda onlarca istek göndermesin. */
function limitConcurrency(lookup: typeof lookupUsom, limit: number): typeof lookupUsom {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async (...args) => {
    if (active >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
    else active += 1;
    try {
      return await lookup(...args);
    } finally {
      // Sıradaki varsa yer ona devredilir; sayaç değişmez.
      const next = waiting.shift();
      if (next) next();
      else active -= 1;
    }
  };
}

export function parseFrom(from?: string): { name?: string; address?: string } {
  if (!from) return {};
  // Gerçek adres EN SONDAKİ ayraçtadır; adın içine de "<bilgi@banka.com>" yazılabilir.
  const m = /^(.*)<\s*([^<>\s]+@[^<>\s]+)\s*>\s*$/s.exec(from);
  if (m) return { name: m[1].trim().replace(/^"|"$/g, '').trim() || undefined, address: m[2].toLowerCase() };
  const bare = /([^\s<>]+@[^\s<>]+)/.exec(from);
  return bare ? { address: bare[1]?.toLowerCase() } : { name: from.trim() };
}

function dedupeById(signals: Signal[]): Signal[] {
  const seen = new Set<string>();
  return signals.filter((s) => {
    const key = `${s.id}|${s.evidence ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
