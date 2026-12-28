// lib/analyzers/url.ts
import { domainToUnicode } from './idn';
import { parse as parseTld } from 'tldts';
import type { Brand, BrandMatch, Severity, Signal, UrlFinding } from '@/lib/types';
import { isOwnHost, weightOf } from '@/lib/config';
import { damerauLevenshtein } from '@/lib/analyzers/levenshtein';
import {
  analyzeConfusables,
  hasNonAscii,
  hasSubstitutionSkeletonChange,
  isTurkishOnlyIdn,
  toSkeleton,
} from '@/lib/analyzers/homoglyph';
import {
  BRANDS,
  FRAMEWORK_USER_CONTENT_HOSTS,
  SHORTENERS,
  SUSPICIOUS_TLDS,
  USER_CONTENT_HOSTS,
  findBrandByDomain,
  matchTrustedPlatformHost,
} from '@/lib/data/brands';
import type { TrustedPlatformHost } from '@/lib/data/brands';
import { DOMAIN_VERIFICATION } from '@/lib/data/brandVerification';
import { isBrandRelatedDomain, isKnownGood } from '@/lib/data/knownGood';

const PHISH_KEYWORDS: readonly string[] = [
  'login',
  'signin',
  'verify',
  'verification',
  'secure',
  'account',
  'update',
  'guncelle',
  'dogrula',
  'giris',
  'onay',
  'odeme',
  'iade',
  'kampanya',
  'hediye',
];

// brand_keyword kuralının (2) numaralı dalı: marka alias'ı bitişik geçse bile
// yalnızca KALAN kısımda bu oltalama kelimelerinden biri varsa sinyal üretilir.
// Türkçe karakterler ascii-fold karşılaştırmada bu biçimde yazılır.
const BRAND_KEYWORD_PHISH_WORDS: readonly string[] = [
  'giris',
  'odeme',
  'iade',
  'destek',
  'bonus',
  'hediye',
  'onay',
  'guvenlik',
  'dogrula',
  'kampanya',
  'basvuru',
  'burs',
  'ceza',
  'sorgu',
  'takip',
  'teslimat',
  'gumruk',
  'hesap',
  'sifre',
  'login',
  'secure',
  'verify',
  'update',
  // Bitişik 'marka+ek' taklit kalıbı: hacettepeedu.net, yök-gov.top,
  // universitesinet.com tarzı — resmi etikete işlem/ek kelimesi bitişik yazılır.
  'edu',
  'gov',
];

// F28: ayraçsız marka birleşimi (ör. pttkargo-xyz.com) — etiket bir marka
// alias'ıyla BAŞLIYOR ve kalan kısım (ayraç dahil) bu işlem/oltalama
// kelimelerinden birini içeriyorsa brand_keyword üretilir. 'avm', 'bees',
// 'blog' gibi meşru ekler bu listede olmadığı için pttavm/applebees/googleblog
// sinyalsiz kalır.
const BRAND_PREFIX_PHISH_WORDS: readonly string[] = [
  'kargo',
  'odeme',
  'giris',
  'iade',
  'takip',
  'destek',
  'bonus',
  'kampanya',
  'hediye',
  'onay',
  'guvenlik',
  'basvuru',
  'sorgu',
  'teslimat',
  'gumruk',
];

interface OfficialLabelEntry {
  brand: Brand;
  officialDomain: string;
  officialLabel: string;
  officialSkeleton: string;
}

const OFFICIAL_LABEL_ENTRIES: OfficialLabelEntry[] = BRANDS.flatMap((brand) =>
  brand.officialDomains.map((officialDomain) => {
    const parsed = parseTld(officialDomain);
    const officialLabel = (parsed.domainWithoutSuffix ?? officialDomain).toLowerCase();
    return {
      brand,
      officialDomain: officialDomain.toLowerCase(),
      officialLabel,
      officialSkeleton: toSkeleton(officialLabel),
    };
  })
);

// F4 (P-K4 sonrası QA): Türkçe noktasız ı (U+0131) ve noktalı büyük İ (U+0130),
// i/I ile görsel olarak karışan klasik homogliflerdir. Katlanışta SADECE bu iki
// harf i'ye indirgenir; ü/ö/ç/ş/ğ görsel olarak ayırt edilebilir olduğundan
// ayrık tutulur (onlar brand_alt_tld zayıf sinyalinde kalır).
// UTS#46, İ harfini 'i + U+0307' (artık nokta) bozunumuna çevirir (F6); katlanış
// bu biçimi de i'ye indirger.
function strictTurkishIFold(text: string): string {
  return text
    .replace(/İ/g, 'i')
    .replace(/i̇/g, 'i')
    .toLowerCase()
    .replace(/ı/g, 'i');
}

interface TurkishITarget {
  brand: Brand;
  officialDomain: string;
  officialLabel: string;
  officialSkeleton: string;
}

// F4 eşleşme hedefleri: resmi etiket iskeletleri + marka alias'larının
// ayraçsız (boşluk/tire/nokta temizli) iskeletleri. Ör. Ziraat alias'ı
// 'ziraat-bankasi' → 'ziraatbankasi'; 'ziraatbankası' birebir eşleşir.
const TURKISH_I_TARGETS: TurkishITarget[] = (() => {
  const targets = new Map<string, TurkishITarget>();
  for (const brand of BRANDS) {
    for (const officialDomain of brand.officialDomains) {
      const lower = officialDomain.toLowerCase();
      const parsed = parseTld(lower);
      const label = parsed.domainWithoutSuffix ?? lower;
      const skeleton = strictTurkishIFold(label);
      if (skeleton && !targets.has(skeleton)) {
        targets.set(skeleton, {
          brand,
          officialDomain: lower,
          officialLabel: label,
          officialSkeleton: skeleton,
        });
      }
    }
    for (const rawAlias of brand.aliases) {
      const compact = rawAlias.trim().toLowerCase().replace(/[\s\-.]+/g, '');
      if (compact.length < 3) continue;
      const skeleton = strictTurkishIFold(compact);
      if (skeleton && !targets.has(skeleton)) {
        targets.set(skeleton, {
          brand,
          officialDomain: (brand.officialDomains[0] ?? '').toLowerCase(),
          officialLabel: compact,
          officialSkeleton: skeleton,
        });
      }
    }
  }
  return Array.from(targets.values());
})();

// Tüm markaların resmi etiketleri: aday etiket başka bir markanın resmi etiketiyle
// aynıysa typosquat sinyali üretilmez (ör. papara gibi listede olan meşru marka).
const OFFICIAL_LABEL_SET: ReadonlySet<string> = new Set(
  OFFICIAL_LABEL_ENTRIES.map((entry) => entry.officialLabel)
);

// Bir markanın adıyla aynı ya da ona bir harf uzaklıktaki sıradan sözcükler: cloud.com
// iCloud'un, kariyer.sirket.com.tr Kariyer.net'in taklidi değildir. Yalnız etiketin
// TAMAMI bu sözcükse geçerlidir (lcloud.com ve icloud.baska.com yakalanır).
const ORDINARY_WORD_LABELS: ReadonlySet<string> = new Set([
  'cloud', 'clouds', 'kariyer', 'bilet', 'booking', 'finance', 'finans', 'turkiye', 'office', 'apply',
]);
// Adı başka bir kuruma benzeyen gerçek şirketler (kendi sitelerinde görüldü, 28.12.2026):
// Mobilet bilet satar (obilet değil), AXA Sigorta ayrı bir sigorta şirketidir (Aksigorta değil).
const OTHER_COMPANY_DOMAINS: ReadonlySet<string> = new Set(['mobilet.com', 'axasigorta.com.tr']);

// Markayla ilgili (BRAND_RELATED) bir alan adını sahibi markaya bağlar:
// önce resmi etiketle birebir eşleşme, sonra alias eşleşmesi, sonra kısa bir
// ön-ek eşleşmesi (qnbpay → QNB, pttavm → PTT, googleblog → Google).
function findBrandRelatedBrand(registrableDomain: string): Brand | undefined {
  const parsed = parseTld(registrableDomain.trim().toLowerCase());
  const label = parsed.domainWithoutSuffix ?? registrableDomain.trim().toLowerCase();
  if (!label) return undefined;

  for (const brand of BRANDS) {
    for (const officialDomain of brand.officialDomains) {
      const officialParsed = parseTld(officialDomain.toLowerCase());
      const officialLabel = officialParsed.domainWithoutSuffix ?? officialDomain.toLowerCase();
      if (label === officialLabel) return brand;
    }
  }

  for (const brand of BRANDS) {
    for (const rawAlias of brand.aliases) {
      const alias = rawAlias.trim().toLowerCase();
      if (!alias || alias.includes(' ')) continue;
      if (label === alias) return brand;
      if (alias.length >= 3 && label.startsWith(alias) && label.length <= alias.length + 6) {
        return brand;
      }
    }
  }

  return undefined;
}

function foldTurkishAscii(text: string): string {
  return text
    .replace(/\u0130/g, 'i')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0131/g, 'i');
}

// Leetspeak ikamesi (z1raat-onay.com \u2192 ziraat-onay): marka e\u015fle\u015ftirmede rakam\u2192harf
// d\u00f6n\u00fc\u015f\u00fcm\u00fc yaln\u0131zca etiket hem harf hem rakam i\u00e7erdi\u011finde uygulan\u0131r; saf rakaml\u0131
// etiketlere (\u00f6r. r10) dokunulmaz.
const LEET_DIGIT_MAP: ReadonlyMap<string, string> = new Map<string, string>([
  ['1', 'i'],
  ['3', 'e'],
  ['4', 'a'],
  ['0', 'o'],
  ['5', 's'],
]);

function leetFoldLabel(label: string): string {
  if (!/[a-z]/.test(label) || !/\d/.test(label)) return label;
  let out = '';
  for (const ch of label) {
    out += LEET_DIGIT_MAP.get(ch) ?? ch;
  }
  return out;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function decodeDomainLabels(domain: string): string {
  return domain
    .split('.')
    .map((label) => {
      if (/^xn--/i.test(label)) {
        const decoded = domainToUnicode(label.toLowerCase());
        return decoded.length > 0 ? decoded : label;
      }
      return label;
    })
    .join('.');
}

function safeDecodePath(pathname: string): string {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
}

function extractRawAuthority(raw: string): string {
  const trimmed = raw
    .trim()
    .replace(/^[<(\["']+/, '')
    .replace(/[).,;:!?'"\]>]+$/, '');
  const withoutScheme = trimmed.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '');
  const match = /^([^/?#]*)/.exec(withoutScheme);
  return match?.[1] ?? '';
}

function isIpHost(hostname: string, tldtsIsIp: boolean | null): boolean {
  if (tldtsIsIp === true) return true;
  if (hostname.startsWith('[') && hostname.endsWith(']')) return true;
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname);
}

function extractUserContentSubdomain(hostname: string, matchedHost: string): string {
  const host = hostname.toLowerCase();
  const matched = matchedHost.toLowerCase();
  if (host === matched) return '';
  const suffix = `.${matched}`;
  if (host.endsWith(suffix)) {
    return host.slice(0, host.length - suffix.length);
  }
  return '';
}

function matchesAliasInUserContent(alias: string, target: string): boolean {
  if (!target) return false;
  if (alias.length > 4) {
    return target.includes(alias);
  }
  // Dört harfli ad sözcüğün ortasında aranmaz: "bugbountywriteup" Boğaziçi (boun) değildir.
  if (alias.length === 4) {
    const edge = escapeRegex(alias);
    return new RegExp(`(?:^|[^a-z0-9])${edge}|${edge}(?:$|[^a-z0-9])`).test(target);
  }
  const pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(alias)}(?:$|[^a-z0-9])`);
  return pattern.test(target);
}

function makeSignal(
  id: string,
  title: string,
  detail: string,
  evidence?: string,
  explicitWeight?: number
): Signal {
  const weight = explicitWeight ?? weightOf(id);
  const signal: Signal = {
    id,
    category: 'domain',
    severity: severityFor(weight),
    weight,
    title,
    detail,
    source: 'rule',
  };
  if (evidence !== undefined) {
    signal.evidence = evidence;
  }
  return signal;
}

export function severityFor(weight: number): Severity {
  if (weight >= 0.7) return 'high';
  if (weight >= 0.45) return 'medium';
  if (weight >= 0.2) return 'low';
  return 'info';
}

export function findUserContentHost(hostname: string, pathname = '/'): string | undefined {
  const host = hostname.trim().toLowerCase().replace(/\.+$/, '');
  if (!host) return undefined;
  // Kendi alanlarımız (demo ana sayfası vb.) kullanıcı-içeriği barındırma
  // sinyali üretmez (Kriz 1: yanlış 'şüpheli' başlangıç olmasın).
  if (isOwnHost(host)) return undefined;
  // QA2 (Q4): güvenilir platformla eşleşen adreslerde user_content_host
  // üretilmez — platform kuralı (domain.trusted_platform) içeriğin tam
  // incelenmesini zaten zorunlu kılar; çift ceza ve yanlış alarm olmasın
  // (docs.google.com/forms, sites.google.com, forms.gle, *.notion.site).
  if (matchTrustedPlatformHost(host, pathname)) return undefined;
  const path = pathname.toLowerCase();

  for (const entry of USER_CONTENT_HOSTS) {
    const normalizedEntry = entry.toLowerCase();
    if (host === normalizedEntry || host.endsWith(`.${normalizedEntry}`)) {
      if (normalizedEntry === 'docs.google.com') {
        if (path.startsWith('/forms')) {
          return normalizedEntry;
        }
        continue;
      }
      return normalizedEntry;
    }
  }

  return undefined;
}

export function isUserContentUrl(rawUrl: string): boolean {
  const normalized = normalizeUrl(rawUrl);
  if (!normalized) return false;
  return findUserContentHost(normalized.hostname, normalized.pathname) !== undefined;
}

// Kriz 2: güvenilir platform eşleştirmesi (host + isteğe bağlı yol öneki).
// USER_CONTENT_HOSTS gibi URL analizinde kullanılır; isOfficialDomain bu
// adreslerde false döner → ×0.5 uygulanmaz, sayfa normal incelenir.
export function findTrustedPlatform(
  hostname: string,
  pathname = '/'
): TrustedPlatformHost | undefined {
  return matchTrustedPlatformHost(hostname, pathname);
}

// Şemalı URL veya şemasız host[/yol] girdisinden güvenilir platform eşleşmesi.
function trustedPlatformFromRaw(raw: string): TrustedPlatformHost | undefined {
  const parsed = normalizeUrl(raw);
  if (parsed) {
    return findTrustedPlatform(parsed.hostname, parsed.pathname);
  }
  // normalizeUrl edemeydiği (ör. 'drive.google.com/file/d/x') şemasız biçim
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || /\s|@/.test(trimmed)) return undefined;
  const withoutScheme = trimmed.replace(/^https?:\/\//, '');
  const slashIndex = withoutScheme.indexOf('/');
  const hostPart = slashIndex >= 0 ? withoutScheme.slice(0, slashIndex) : withoutScheme;
  const pathPart = slashIndex >= 0 ? withoutScheme.slice(slashIndex) : '/';
  if (!hostPart.includes('.')) return undefined;
  return findTrustedPlatform(hostPart, pathPart);
}

export function isOfficialDomain(registrableDomain: string, urlOrHost?: string): boolean {
  if (urlOrHost && isUserContentUrl(urlOrHost)) {
    return false;
  }
  // Kriz 2: güvenilir platform (Google Drive, Microsoft Forms, Canva /design,
  // SharePoint vb.) — alan adı güvenilir olsa bile içerik üçüncü kişilere
  // aittir; resmi alan adı muamelesi görmez.
  if (urlOrHost && trustedPlatformFromRaw(urlOrHost)) {
    return false;
  }
  const trimmed = registrableDomain.trim();
  if (!trimmed) return false;

  if (trimmed.includes('/') || trimmed.includes(':')) {
    if (isUserContentUrl(trimmed)) {
      return false;
    }
    const parsed = normalizeUrl(trimmed);
    if (parsed) {
      const tldInfo = parseTld(parsed.hostname.toLowerCase());
      const domain = (tldInfo.domain ?? parsed.hostname).toLowerCase();
      return (
        findBrandByDomain(domain) !== undefined ||
        isBrandRelatedDomain(domain) ||
        // Meşru Türkçe IDN'ler (P-K4): tarayıcıda xn-- biçimine dönüşür,
        // kayıtlı iyi alan adı kontrolü çözülmüş Unicode biçimle de yapılır.
        isKnownGood(decodeDomainLabels(domain))
      );
    }
  }

  if (findUserContentHost(trimmed, '/') !== undefined) {
    return false;
  }

  return (
    findBrandByDomain(trimmed) !== undefined ||
    isBrandRelatedDomain(trimmed) ||
    isKnownGood(decodeDomainLabels(trimmed))
  );
}

export function normalizeUrl(raw: string): URL | null {
  let cleaned = raw
    .trim()
    .replace(/^[<(\["']+/, '')
    .replace(/[).,;:!?'"\]>]+$/, '');

  if (!cleaned) return null;

  const hasExplicitHttpScheme = /^https?:\/\//i.test(cleaned);

  if (!hasExplicitHttpScheme) {
    if (cleaned.startsWith('//')) {
      cleaned = `https:${cleaned}`;
    } else if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//i.test(cleaned)) {
      return null;
    } else if (/^[a-zA-Z][a-zA-Z0-9+.-]*:(?!\d+(?:[/?#]|$))/.test(cleaned)) {
      return null;
    } else {
      cleaned = `https://${cleaned}`;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  if (!parsed.hostname) {
    return null;
  }

  if (
    !hasExplicitHttpScheme &&
    !parsed.hostname.includes('.') &&
    parsed.hostname.toLowerCase() !== 'localhost' &&
    !parsed.hostname.startsWith('[')
  ) {
    return null;
  }

  return parsed;
}

// --- Gömülü/kodlu ikincil hedef (base64 sorgu parametresi) ---
// 'https://mail.bildirim-x.org/l/238?aHR0cHM6Ly9iaXQubHkveHl6MTIz' — görünürde
// nötr bir adres, sorgu parametresinde base64 kodlu gerçek hedef. Çözüm yalnızca
// sonuç GEÇERLİ bir http(s) URL'si olduğunda rapora girer: rastgele base64/hex
// izleme kimlikleri (bülten bağlantıları) sessizce atlanır.
const BASE64_PARAM_RE = /^[A-Za-z0-9+/]{16,}={0,2}$/;
const BASE64_ALPHA =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function tryDecodeBase64Url(value: string): string | undefined {
  if (!BASE64_PARAM_RE.test(value)) return undefined;
  const clean = value.replace(/=+$/, '');
  let bits = 0;
  let acc = 0;
  let out = '';
  for (const ch of clean) {
    const idx = BASE64_ALPHA.indexOf(ch);
    if (idx < 0) return undefined;
    acc = (acc << 6) | idx;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((acc >> bits) & 0xff);
    }
  }
  return /^https?:\/\/[^\s]+$/i.test(out) ? out : undefined;
}

export function analyzeUrl(raw: string, depth = 0): UrlFinding {
  const normalized = normalizeUrl(raw);
  if (!normalized) {
    return {
      input: raw,
      hostname: '',
      registrableDomain: '',
      tld: '',
      isPunycode: false,
      skeleton: '',
      redirectChain: [raw],
      isShortener: false,
      signals: [],
    };
  }

  const hostname = normalized.hostname.toLowerCase();
  const rawAuthority = extractRawAuthority(raw);
  const rawAuthorityHasAt =
    normalized.username.length > 0 ||
    normalized.password.length > 0 ||
    rawAuthority.includes('@');

  // F20: kayıtlı (registrable) alan adı gösterimi özel-PSL uzantıları için
  // çözümlenir (ör. foo.vercel.app → 'foo.vercel.app', 'vercel.app' değil).
  // USER_CONTENT_HOSTS ve OWN_HOSTS mantığı hostname tabanlı olduğundan bu
  // değişiklik onları etkilemez; yalnızca gösterim/evidence alanı iyileşir.
  const tldInfo = parseTld(hostname, { allowPrivateDomains: true });
  const ipHost = isIpHost(hostname, tldInfo.isIp);

  const registrableDomain = ipHost ? '' : (tldInfo.domain ?? hostname).toLowerCase();
  const tld = ipHost ? '' : (tldInfo.publicSuffix ?? '').toLowerCase();
  const label = ipHost ? '' : (tldInfo.domainWithoutSuffix ?? registrableDomain).toLowerCase();
  const subdomain = ipHost ? '' : (tldInfo.subdomain ?? '').toLowerCase();

  const decodedLabel = label ? decodeDomainLabels(label) : '';
  const skeletonSource = registrableDomain || hostname;
  const skeleton = toSkeleton(skeletonSource);
  const skeletonLabel = label ? toSkeleton(label) : '';

  const isPunycode =
    hostname.split('.').some((part) => part.startsWith('xn--')) ||
    hasNonAscii(hostname) ||
    hasNonAscii(rawAuthority);

  // P-K4: homoglif / punycode analizi — her geçerli bulguda üretilir.
  const confusablesReport = analyzeConfusables(hostname);

  const isShortener =
    !ipHost &&
    (SHORTENERS.includes(registrableDomain) || SHORTENERS.includes(hostname));

  const matchedUserContentHost = !ipHost
    ? findUserContentHost(hostname, normalized.pathname)
    : undefined;
  const isUserContent = matchedUserContentHost !== undefined;
  // Kriz 2: güvenilir platform (Google Drive, Microsoft Forms, Canva /design...)
  const matchedTrustedPlatform = !ipHost
    ? findTrustedPlatform(hostname, normalized.pathname)
    : undefined;

  const signals: Signal[] = [];
  let matchedBrand: BrandMatch | undefined;

  if (ipHost) {
    signals.push(
      makeSignal(
        'domain.ip_host',
        'Alan adı yerine IP adresi kullanılıyor',
        'Bağlantı alan adı yerine doğrudan bir IP adresine yönlendiriyor; bu durum oltalama bağlantılarında sık görülür.',
        hostname
      )
    );
  }

  if (rawAuthorityHasAt) {
    signals.push(
      makeSignal(
        'domain.at_symbol',
        'Adres bölümünde "@" karakteri var',
        'URL yetki kısmındaki "@" işareti önceki bölümü kullanıcı adı gibi gizleyerek kullanıcıyı başka bir alan adına yönlendirebilir.',
        rawAuthority
      )
    );
  }

  // Punycode sinyali: marka taklidi varsa tam ağırlık (0.6), marka eşleşmesi
  // yoksa yalnızca bilgi sinyali (saf Kiril/Yunan/Ermeni alan adı 0.2, yalnızca
  // Türkçe Latin karakterli meşru IDN 0.1). Ağırlık, marka taklidi sinyalleri
  // hesaplandıktan sonra fonun sonunda güncellenir.
  let punycodeSignal: Signal | undefined;
  if (isPunycode) {
    punycodeSignal = makeSignal(
      'domain.punycode',
      'Uluslararası / Punycode karakterler tespit edildi',
      'Alan adı ASCII dışı veya xn-- kodlamalı karakterler içeriyor; benzer görünümlü sahte alan adı saldırılarında kullanılabilir.',
      `${hostname} -> ${decodeDomainLabels(hostname)}`
    );
    signals.push(punycodeSignal);
  }

  if (confusablesReport.mixedScript) {
    signals.push(
      makeSignal(
        'domain.mixed_script',
        'Karışık alfabe (mixed-script) tespit edildi',
        'Aynı alan adı etiketinde Latin harflerle Kiril/Yunan/Ermeni gibi başka bir alfabenin harfleri karışık kullanılmış; meşru sitelerde neredeyse hiç görülmeyen, homoglif taklit saldırılarının tipik işareti.',
        `${confusablesReport.unicodeHost} (${confusablesReport.confusables
          .map((c) => `${c.char} ${c.codePoint}`)
          .join(', ')})`
      )
    );
  }

  if (isUserContent) {
    const hostDisplay =
      matchedUserContentHost === 'docs.google.com' ? `${hostname}/forms` : hostname;
    const isFrameworkHost =
      matchedUserContentHost !== undefined &&
      FRAMEWORK_USER_CONTENT_HOSTS.includes(matchedUserContentHost);
    signals.push(
      makeSignal(
        'domain.user_content_host',
        'Ücretsiz barındırma / kullanıcı içeriği',
        `Bu adres (${hostDisplay}) herkesin ücretsiz sayfa veya form yayınlayabildiği bir platform üzerinde barındırılıyor; güvenilir görünen üst alan adı (${registrableDomain || hostname}) sayfanın resmi bir kuruma ait olduğunu kanıtlamaz.`,
        hostDisplay,
        isFrameworkHost ? weightOf('domain.user_content_host_framework') : undefined
      )
    );
  }

  const officialBrand =
    !ipHost && !isUserContent && !matchedTrustedPlatform && registrableDomain
      ? findBrandByDomain(registrableDomain)
      : undefined;

  // Kriz 2: güvenilir platform bilgi sinyali (ağırlık 0). Platform tek başına
  // riski artırmaz ama güvenini de içeriğe devretmez: içerik riski ayrı
  // bileşen olarak hesaplanır ve raporda ayrı gösterilir.
  if (matchedTrustedPlatform) {
    signals.push(
      makeSignal(
        'domain.trusted_platform',
        'Güvenilir platform',
        `Bu adres ${matchedTrustedPlatform.name} platformunda barındırılıyor. Platformun alan adı güvenilir olsa da yayımlanan içerik üçüncü kişilere aittir; alan adının güvenilirliği sayfanın güvenli olduğunu kanıtlamaz. İçerik riski ayrı bir bileşen olarak incelenir.`,
        matchedTrustedPlatform.name
      )
    );
  }

  if (officialBrand) {
    matchedBrand = {
      brandId: officialBrand.id,
      officialDomain: registrableDomain,
      distance: 0,
      kind: 'exact_official',
    };
    signals.push(
      makeSignal(
        'domain.official',
        'Resmi alan adı',
        `Bu alan adı ${officialBrand.name} kurumunun kaydımızdaki resmi alan adlarından biridir.${
          DOMAIN_VERIFICATION[registrableDomain] === 'unverified' ? ' Bu kayıt son denetimde yeniden doğrulanamadı.' : ''
        }`,
        registrableDomain,
        0
      )
    );
  } else if (isUserContent && matchedUserContentHost) {
    // User-content hosts: do not treat parent platform as official; inspect user-controlled subdomain and path for brand keywords
    const userSubdomain = extractUserContentSubdomain(hostname, matchedUserContentHost);
    const decodedUserSubdomain = userSubdomain ? decodeDomainLabels(userSubdomain) : '';
    const decodedPath = safeDecodePath(normalized.pathname);

    const foldedUserSubdomain = foldTurkishAscii(decodedUserSubdomain);
    const skeletonUserSubdomain = decodedUserSubdomain ? toSkeleton(decodedUserSubdomain) : '';
    const foldedUserPath = foldTurkishAscii(decodedPath);

    let matchedKeyword: { brand: Brand; alias: string; inPath: boolean } | undefined;
    for (const brand of BRANDS) {
      for (const rawAlias of brand.aliases) {
        const alias = foldTurkishAscii(rawAlias.trim());
        if (alias.includes(' ') || alias.length < 3) continue;

        const inSubdomain =
          matchesAliasInUserContent(alias, foldedUserSubdomain) ||
          matchesAliasInUserContent(alias, skeletonUserSubdomain);
        const inPath = matchesAliasInUserContent(alias, foldedUserPath);

        if (inSubdomain || inPath) {
          if (!matchedKeyword || alias.length > matchedKeyword.alias.length) {
            matchedKeyword = { brand, alias, inPath: !inSubdomain && inPath };
          }
        }
      }
    }

    if (matchedKeyword) {
      matchedBrand = {
        brandId: matchedKeyword.brand.id,
        officialDomain: matchedKeyword.brand.officialDomains[0] ?? '',
        distance: 0,
        kind: 'keyword',
      };
      const targetDisplay = matchedKeyword.inPath
        ? `${hostname}${normalized.pathname}`
        : hostname;
      signals.push(
        makeSignal(
          'domain.brand_keyword',
          'Resmi olmayan alan adında marka kelimesi',
          `Kullanıcı içeriği barındıran adres ${matchedKeyword.brand.name} markasına ait "${matchedKeyword.alias}" ifadesini içeriyor ancak resmi kurum sayfası değil.`,
          `${targetDisplay} (eşleşen: ${matchedKeyword.alias})`
        )
      );
    }
  } else if (matchedTrustedPlatform && !isShortener) {
    // QA2 (Q4/Kriz 2): güvenilir platformda yayımlanan bir sayfanın yolu veya
    // (wildcard platformlarda) kiracı alt alan adı bir marka alias'ı içeriyorsa
    // zayıf marka-kelimesi sinyali üretilir. Platformun kendisi riski
    // artırmaz; ama 'garanti-bonus-giris' gibi yollar bu şekilde görünür kalır.
    const wildcardBase = matchedTrustedPlatform.host.startsWith('*.')
      ? matchedTrustedPlatform.host.slice(2)
      : undefined;
    const platformSub = wildcardBase
      ? extractUserContentSubdomain(hostname, wildcardBase)
      : '';
    const platformUserPart = `${platformSub}${safeDecodePath(normalized.pathname)}`;
    const foldedPlatformPart = foldTurkishAscii(platformUserPart);
    const skeletonPlatformPart = platformSub ? toSkeleton(platformUserPart) : '';

    let matchedPlatformKeyword: { brand: Brand; alias: string } | undefined;
    for (const brand of BRANDS) {
      for (const rawAlias of brand.aliases) {
        const alias = foldTurkishAscii(rawAlias.trim());
        if (alias.includes(' ') || alias.length < 3) continue;
        const hit =
          matchesAliasInUserContent(alias, foldedPlatformPart) ||
          (skeletonPlatformPart && matchesAliasInUserContent(alias, skeletonPlatformPart));
        if (hit && (!matchedPlatformKeyword || alias.length > matchedPlatformKeyword.alias.length)) {
          matchedPlatformKeyword = { brand, alias };
        }
      }
    }

    if (matchedPlatformKeyword) {
      matchedBrand = {
        brandId: matchedPlatformKeyword.brand.id,
        officialDomain: matchedPlatformKeyword.brand.officialDomains[0] ?? '',
        distance: 0,
        kind: 'keyword',
      };
      signals.push(
        makeSignal(
          'domain.brand_keyword',
          'Güvenilir platformda marka kelimesi',
          `${matchedTrustedPlatform.name} platformundaki bu adres (${hostname}${normalized.pathname}) ${matchedPlatformKeyword.brand.name} markasına ait "${matchedPlatformKeyword.alias}" ifadesini içeriyor; platformdaki içerik markayla ilişiği doğrulamaz. Sayfa içeriği mutlaka incelenmelidir.`,
          `${hostname}${normalized.pathname} (eşleşen: ${matchedPlatformKeyword.alias})`
        )
      );
    }
  } else if (!ipHost && registrableDomain && !isShortener) {
    const impersonatedBrandIds = new Set<string>();
    const foldedDecodedLabel = foldTurkishAscii(decodedLabel);
    const leetFoldedLabel = leetFoldLabel(foldedDecodedLabel);
    // Homoglif kapısı: yalnızca punycode/Türkçe aksan olması yetmez (türkiye.com.tr
    // yanlış alarmı). Taklit ikamesi gerekir: gerçek karıştırılabilir karakter
    // (Kiril/Yunan/Ermeni vb., Türkçe harfler confusables listesine girmez) veya
    // rakam (0→o, 1→l, 3→e, 5→s) / rn→m / vv→w / cl→d ikamesi. Yalnızca Türkçe
    // aksanlı etiket, resmi etiket iskeletiyle eşitse zayıf brand_alt_tld sinyali
    // verir (aşağıda 2b).
    const labelConfusables = decodedLabel ? analyzeConfusables(decodedLabel).confusables : [];
    const hasConfusableChange =
      labelConfusables.length > 0 ||
      (skeletonLabel.length > 0 && hasSubstitutionSkeletonChange(decodedLabel));

    // Kesinlik önlemi: doğrulanmış iyi / markayla ilgili alan adları hiçbir
    // marka-taklidi sinyali üretmez (canlı test yanlış alarmları: amazon.de,
    // paypal.me, pttavm.com, applebees.com, ...). Markayla ilgili alan adları
    // eşleşen marka 'exact_official' gibi değerlendirilir.
    const isBrandRelated = isBrandRelatedDomain(registrableDomain);
    // Meşru Türkçe IDN'ler (ör. türkiye.gov.tr) tarayıcıda xn-- biçimine dönüşür;
    // kayıtlı iyi alan adı kontrolü çözülmüş Unicode biçimle de yapılır.
    const isGoodDomain =
      isKnownGood(registrableDomain) || isKnownGood(decodeDomainLabels(registrableDomain));

    if (isBrandRelated) {
      const relatedBrand = findBrandRelatedBrand(registrableDomain);
      if (relatedBrand) {
        matchedBrand = {
          brandId: relatedBrand.id,
          officialDomain: registrableDomain,
          distance: 0,
          kind: 'exact_official',
        };
      }
    } else if (!isGoodDomain) {
      // 1. Homoglyph detection — yalnızca gerçek taklit ikamesi varsa (karıştırılabilir
      // alfabe karakteri veya rn/vv/cl/rakam ikamesi; salt punycode/Türkçe aksan
      // yetmez) VE iskelet resmi etiketle eşit ya da mesafe ≤ 1 ise. Aynı etiketin
      // yalnızca farklı uzantısı (amazon.de, vodafone.com) ve meşru Türkçe IDN
      // (türkiye.com.tr) homoglyph DEĞİLDİR (bkz. brand_alt_tld).
      let bestHomoglyph: { entry: OfficialLabelEntry; dist: number } | undefined;
      if (hasConfusableChange && skeletonLabel.length > 0) {
        // Yalnız harf çifti (rn, vv, cl) varsa çift doğal da olabilir: "cloud" sözcüğü
        // iskelette "doud" olur ve iCloud'un iskeletine benzer. Çift ancak adresi markaya
        // YAKLAŞTIRIYORSA taklittir (arnazon → amazon).
        const onlyLetterPairs = labelConfusables.length === 0 && !/\d/.test(decodedLabel);
        for (const entry of OFFICIAL_LABEL_ENTRIES) {
          const dist = damerauLevenshtein(skeletonLabel, entry.officialSkeleton);
          if (onlyLetterPairs && dist >= damerauLevenshtein(foldedDecodedLabel, entry.officialLabel)) continue;
          const isExactSkeleton = dist === 0;
          const isNearSkeletonWithConfusable =
            dist === 1 &&
            (skeletonLabel.length >= 4 || entry.officialSkeleton.length >= 4);

          if (isExactSkeleton || isNearSkeletonWithConfusable) {
            if (!bestHomoglyph || dist < bestHomoglyph.dist) {
              bestHomoglyph = { entry, dist };
            }
          }
        }
      }

      // F4: Türkçe ı/İ homoglifi — etiket ı (U+0131) veya İ (U+0130) içeriyor ve
      // yalnızca bu harfler i'ye katlanmış iskelet bir markanın resmi etiket veya
      // alias iskeletine birebir eşitse (veya ≥4 uzunlukta etikette ≤1 mesafede)
      // Türkçe-IDN istisnası uygulanmaz; domain.homoglyph üretilir.
      // Ör. ziraatbankası.com.tr → 'ziraatbankasi' ~= Ziraat alias'ı.
      // türkiye.com.tr gibi ü/ö/ç/ş/ğ ikameleri bu kola girmez (brand_alt_tld).
      // ı (U+0131), İ (U+0130) veya İ'nin punycode artığı i + U+0307
      const labelHasTurkishI = /[ıİ̇]/.test(decodedLabel);
      if (!bestHomoglyph && labelHasTurkishI && decodedLabel) {
        const strictSkeleton = strictTurkishIFold(decodedLabel);
        if (strictSkeleton) {
          for (const target of TURKISH_I_TARGETS) {
            const dist = damerauLevenshtein(strictSkeleton, target.officialSkeleton);
            const isExact = dist === 0;
            const isNear =
              dist === 1 &&
              (strictSkeleton.length >= 4 || target.officialSkeleton.length >= 4);
            if (isExact || isNear) {
              if (!bestHomoglyph || dist < bestHomoglyph.dist) {
                bestHomoglyph = {
                  entry: {
                    brand: target.brand,
                    officialDomain: target.officialDomain,
                    officialLabel: target.officialLabel,
                    officialSkeleton: target.officialSkeleton,
                  },
                  dist,
                };
              }
            }
          }
        }
      }

      if (bestHomoglyph) {
        const { entry, dist } = bestHomoglyph;
        impersonatedBrandIds.add(entry.brand.id);
        matchedBrand = {
          brandId: entry.brand.id,
          officialDomain: entry.officialDomain,
          distance: dist,
          kind: 'homoglyph',
        };
        signals.push(
          makeSignal(
            'domain.homoglyph',
            'Benzer görünümlü karakter (Homoglyph) taklidi',
            `Alan adı, ${entry.brand.name} resmi alan adı (${entry.officialDomain}) ile görsel olarak neredeyse aynı iskelete sahip.`,
            `${registrableDomain} (iskelet: ${skeletonLabel}) ~= ${entry.officialDomain} (mesafe: ${dist})`
          )
        );
      }

      // 2. Typosquatting detection — uzunluk kuralı: etiket < 5 ise sinyal yok;
      // 5–8 için mesafe tam 1; ≥ 9 için mesafe ≤ 2. Aday etiket başka bir markanın
      // resmi etiketiyle aynıysa sinyal yok (meşru marka adı, ör. papara).
      let bestTyposquat: { entry: OfficialLabelEntry; dist: number } | undefined;
      if (leetFoldedLabel.length >= 5 && !OFFICIAL_LABEL_SET.has(leetFoldedLabel) && !ORDINARY_WORD_LABELS.has(foldedDecodedLabel) && !OTHER_COMPANY_DOMAINS.has(registrableDomain)) {
        const maxAllowed = leetFoldedLabel.length <= 8 ? 1 : 2;
        for (const entry of OFFICIAL_LABEL_ENTRIES) {
          if (impersonatedBrandIds.has(entry.brand.id)) continue;

          const labelDist = damerauLevenshtein(leetFoldedLabel, entry.officialLabel);

          if (labelDist >= 1 && labelDist <= maxAllowed) {
            if (!bestTyposquat || labelDist < bestTyposquat.dist) {
              bestTyposquat = { entry, dist: labelDist };
            }
          }
        }
      }

      if (bestTyposquat) {
        const { entry, dist } = bestTyposquat;
        impersonatedBrandIds.add(entry.brand.id);
        if (!matchedBrand) {
          matchedBrand = {
            brandId: entry.brand.id,
            officialDomain: entry.officialDomain,
            distance: dist,
            kind: 'typosquat',
          };
        }
        signals.push(
          makeSignal(
            'domain.typosquat',
            'Yazım hatası (Typosquatting) taklidi',
            `Alan adı, ${entry.brand.name} resmi alan adına (${entry.officialDomain}) çok küçük karakter farkıyla benziyor.`,
            `${registrableDomain} <-> ${entry.officialDomain} (mesafe: ${dist})`
          )
        );
      }

      // 2b. Aynı etiketin farklı uzantısı (amazon.de, vodafone.com gibi) homoglyph
      // değildir: zayıf bir sinyal verir. Uzantı şüpheli TLD'lerdense ağırlık 0.5.
      if (!bestHomoglyph && !bestTyposquat) {
        const altTldEntry = OFFICIAL_LABEL_ENTRIES.find(
          (entry) =>
            registrableDomain !== entry.officialDomain &&
            (entry.officialLabel === foldedDecodedLabel ||
              entry.officialSkeleton === skeletonLabel)
        );
        if (altTldEntry) {
          const lastTldPart = tld.split('.').pop() ?? tld;
          const altTldWeight =
            SUSPICIOUS_TLDS.includes(tld) || SUSPICIOUS_TLDS.includes(lastTldPart)
              ? 0.5
              : weightOf('domain.brand_alt_tld');
          if (!matchedBrand) {
            matchedBrand = {
              brandId: altTldEntry.brand.id,
              officialDomain: altTldEntry.officialDomain,
              distance: 0,
              kind: 'keyword',
            };
          }
          signals.push(
            makeSignal(
              'domain.brand_alt_tld',
              'Markanın farklı uzantılı alan adı',
              `"${registrableDomain}" alan adının etiketi ${altTldEntry.brand.name} markasının resmi etiketiyle aynı ancak farklı bir uzantı kullanıyor (resmi: ${altTldEntry.officialDomain}). Bu, markanın kendi bölgesel veya altyapı alan adı da olabilir; işlem yapmadan önce markanın resmi sitesinden doğrulayın.`,
              `${registrableDomain} (resmi etiket: ${altTldEntry.officialLabel}, resmi alan: ${altTldEntry.officialDomain})`,
              altTldWeight
            )
          );
        }
      }

      // 3. Brand in subdomain detection
      if (subdomain.length > 0) {
        const decodedSubdomain = foldTurkishAscii(decodeDomainLabels(subdomain));
        // Sıradan sözcük, adı giriş/doğrulama sayfası gibi olan ya da şüpheli uzantılı bir
        // sitede yine işarettir: office.login-dogrula.com.
        const baitSite =
          PHISH_KEYWORDS.some((kw) => foldedDecodedLabel.includes(kw)) || SUSPICIOUS_TLDS.includes(registrableDomain.split('.').pop() ?? '');
        const brandLabels = baitSite
          ? decodedSubdomain
          : decodedSubdomain.split('.').filter((label) => !ORDINARY_WORD_LABELS.has(label)).join('.');
        let matchedSubBrand: { brand: Brand; token: string } | undefined;

        for (const brand of BRANDS) {
          for (const officialDomain of brand.officialDomains) {
            if (decodedSubdomain.includes(officialDomain.toLowerCase())) {
              if (!matchedSubBrand || officialDomain.length > matchedSubBrand.token.length) {
                matchedSubBrand = { brand, token: officialDomain };
              }
            }
          }

          for (const rawAlias of brand.aliases) {
            const alias = foldTurkishAscii(rawAlias.trim());
            if (!alias || alias.includes(' ')) continue;
            const boundaryMatch =
              alias.length >= 4
                ? brandLabels.includes(alias)
                : new RegExp(`(?:^|[.-])${escapeRegex(alias)}(?:$|[.-])`).test(
                    brandLabels
                  );

            if (boundaryMatch) {
              if (!matchedSubBrand || alias.length > matchedSubBrand.token.length) {
                matchedSubBrand = { brand, token: alias };
              }
            }
          }
        }

        // QA2 (Q11): alt alan adı etiketlerinde yazım hatalı marka — resmi
        // marka etiketiyle Levenshtein mesafesi ≤ 1 olan ≥ 5 harfli etiketler
        // (ör. turklye.gov.tr.verify-user.com → 'turklye' ≈ 'turkiye').
        if (!matchedSubBrand) {
          const subLabels = brandLabels
            .split('.')
            .filter((lbl) => lbl.length >= 5);
          let bestFuzzy: { brand: Brand; token: string; dist: number } | undefined;
          for (const lbl of subLabels) {
            const lblSkeleton = toSkeleton(lbl);
            for (const entry of OFFICIAL_LABEL_ENTRIES) {
              if (impersonatedBrandIds.has(entry.brand.id)) continue;
              const dist = Math.min(
                damerauLevenshtein(lbl, entry.officialLabel),
                damerauLevenshtein(lblSkeleton, entry.officialSkeleton)
              );
              if (dist <= 1 && (!bestFuzzy || dist < bestFuzzy.dist)) {
                bestFuzzy = { brand: entry.brand, token: entry.officialLabel, dist };
              }
            }
          }
          if (bestFuzzy) {
            matchedSubBrand = { brand: bestFuzzy.brand, token: bestFuzzy.token };
          }
        }

        if (matchedSubBrand) {
          impersonatedBrandIds.add(matchedSubBrand.brand.id);
          if (!matchedBrand) {
            matchedBrand = {
              brandId: matchedSubBrand.brand.id,
              officialDomain: matchedSubBrand.brand.officialDomains[0] ?? '',
              distance: 0,
              kind: 'subdomain',
            };
          }
          signals.push(
            makeSignal(
              'domain.brand_in_subdomain',
              'Alt alan adında marka adı geçiyor',
              `Resmi olmayan "${registrableDomain}" alan adının alt alan adında ${matchedSubBrand.brand.name} markası geçiyor.`,
              `alt alan: ${subdomain} | ana alan: ${registrableDomain}`
            )
          );
        }
      }

      // 4. Brand keyword in registrable label detection — kesinlik kuralları:
      // (1) marka alias'ı etikette ayraçla ayrılmış bir token olarak geçmeli
      //     (ptt-kargo, kargo-ptt, ptt2) VEYA
      // (2) bitişik geçip KALAN kısımda bir oltalama kelimesi bulunmalı
      //     (trendyolkampanya gibi) VEYA
      // (3) F28: etiket alias'ıyla BAŞLIYOR ve kalan kısım (ayraç dahil) bir
      //     işlem/oltalama kelimesi içeriyor (pttkargo-xyz gibi). Aksi halde
      //     (pttavm, applebees, googleblog) sinyal üretilmez.
      let matchedKeyword: { brand: Brand; alias: string } | undefined;
      for (const brand of BRANDS) {
        if (impersonatedBrandIds.has(brand.id)) continue;

        for (const rawAlias of brand.aliases) {
          const alias = foldTurkishAscii(rawAlias.trim());
          if (alias.includes(' ') || alias.length < 3) continue;

          const tokenPattern = new RegExp(`(?<![a-z])${escapeRegex(alias)}(?![a-z])`);
          const isToken = tokenPattern.test(leetFoldedLabel);
          const remainder = leetFoldedLabel.split(alias).join('');
          const remainderHasPhishWord = BRAND_KEYWORD_PHISH_WORDS.some((word) =>
            remainder.includes(word)
          );

          // (3) F28: ayraçsız başlangıç birleşimi; kalan kısım ayraçları da içerir.
          const prefixRemainder = leetFoldedLabel.startsWith(alias)
            ? leetFoldedLabel.slice(alias.length)
            : '';
          const prefixHasPhishWord =
            prefixRemainder.length > 0 &&
            BRAND_PREFIX_PHISH_WORDS.some((word) => prefixRemainder.includes(word));

          if (
            (isToken ||
              (remainderHasPhishWord && leetFoldedLabel.includes(alias)) ||
              prefixHasPhishWord) &&
            (!matchedKeyword || alias.length > matchedKeyword.alias.length)
          ) {
            matchedKeyword = { brand, alias };
          }
        }
      }

      if (matchedKeyword) {
        if (!matchedBrand) {
          matchedBrand = {
            brandId: matchedKeyword.brand.id,
            officialDomain: matchedKeyword.brand.officialDomains[0] ?? '',
            distance: 0,
            kind: 'keyword',
          };
        }
        signals.push(
          makeSignal(
            'domain.brand_keyword',
            'Resmi olmayan alan adında marka kelimesi',
            `Alan adı ${matchedKeyword.brand.name} markasına ait "${matchedKeyword.alias}" ifadesini içeriyor ancak resmi alan adı değil.`,
            `${registrableDomain} (eşleşen: ${matchedKeyword.alias})`
          )
        );
      }
    }
  }

  if (!ipHost && tld && !matchedTrustedPlatform) {
    // QA2 (Q4): güvenilir platform eşleşmelerine (.site TLD'li notion.site dahil)
    // suspicious_tld uygulanmaz — platform kuralı içeriği zaten inceler.
    const lastTldPart = tld.split('.').pop() ?? tld;
    if (SUSPICIOUS_TLDS.includes(tld) || SUSPICIOUS_TLDS.includes(lastTldPart)) {
      signals.push(
        makeSignal(
          'domain.suspicious_tld',
          'Şüpheli üst düzey alan adı (TLD)',
          `".${tld}" uzantısı oltalama ve tek kullanımlık sahte sitelerde sıkça tercih ediliyor.`,
          `.${tld}`
        )
      );
    }
  }

  if (isShortener) {
    signals.push(
      makeSignal(
        'domain.shortener',
        'Kısaltılmış bağlantı servisi kullanılıyor',
        'URL kısaltıcılar gerçek hedef alan adını gizlemek amacıyla oltalama mesajlarında yaygın olarak kullanılır.',
        registrableDomain || hostname
      )
    );
  }

  if (normalized.protocol === 'http:') {
    signals.push(
      makeSignal(
        'domain.no_https',
        'Şifresiz HTTP bağlantısı',
        'Bağlantı HTTPS yerine şifresiz HTTP protokolünü kullanıyor.',
        normalized.protocol
      )
    );
  }

  if (!ipHost && subdomain) {
    const subdomainLabels = subdomain.split('.').filter(Boolean);
    if (subdomainLabels.length >= 4) {
      signals.push(
        makeSignal(
          'domain.many_subdomains',
          'Çok katmanlı alt alan adı yapısı',
          `Alan adından önce ${subdomainLabels.length} adet alt alan adı etiketi bulunuyor; bu yapı gerçek adresi gizlemek için kullanılabilir.`,
          subdomain
        )
      );
    }
  }

  if (normalized.href.length > 100) {
    signals.push(
      makeSignal(
        'domain.long_url',
        'Alışılmadık derecede uzun bağlantı',
        `Bağlantı uzunluğu (${normalized.href.length} karakter) 100 karakter sınırını aşıyor.`,
        `${normalized.href.length} karakter`
      )
    );
  }

  if (punycodeSignal) {
    const brandImpersonated = signals.some(
      (s) =>
        s.id === 'domain.homoglyph' ||
        s.id === 'domain.typosquat' ||
        s.id === 'domain.brand_in_subdomain' ||
        s.id === 'domain.brand_keyword'
    );
    const hasNonLatinScript = confusablesReport.scripts.some((s) =>
      ['Cyrillic', 'Greek', 'Armenian', 'Cherokee'].includes(s)
    );
    // Marka taklidi varken mevcut ağırlık korunur (0.6). Marka eşleşmesi yoksa:
    // saf Kiril/Yunan/Ermeni alan adı 0.2, yalnızca Türkçe Latin karakterli
    // meşru IDN 0.1; diğer aksanlı Latin punycode (tírendyl gibi aldatıcı
    // yazımlar) varsayılan ağırlıkta kalır.
    punycodeSignal.weight = brandImpersonated
      ? weightOf('domain.punycode')
      : hasNonLatinScript
        ? 0.2
        : isTurkishOnlyIdn(confusablesReport.unicodeHost)
          ? 0.1
          : weightOf('domain.punycode');
    punycodeSignal.severity = severityFor(punycodeSignal.weight);
  }

  const hostAndPath = foldTurkishAscii(
    `${decodeDomainLabels(hostname)}${safeDecodePath(normalized.pathname)}`
  );
  const matchedPhishWords = PHISH_KEYWORDS.filter((kw) => hostAndPath.includes(kw));

  if (matchedPhishWords.length > 0) {
    signals.push(
      makeSignal(
        'domain.phish_keywords',
        'Oltalama ile ilişkili anahtar kelimeler',
        'Alan adı veya yol bölümünde giriş, doğrulama, ödeme veya kampanya temalı ifadeler bulundu.',
        matchedPhishWords.join(', ')
      )
    );
  }

  // QA2 (Q14): marka taklidi/taklit sinyali varsa tek-alfabe 'meşru IDN'
  // muafiyeti kalkar (ör. saf Kiril аррӏе.com taklidi bilgi değil şüphelidir).
  if (
    confusablesReport.legitSingleScript &&
    (matchedBrand ||
      signals.some(
        (s) =>
          s.id === 'domain.mixed_script' ||
          s.id === 'domain.homoglyph' ||
          s.id === 'domain.typosquat' ||
          s.id === 'domain.brand_in_subdomain' ||
          s.id === 'domain.brand_keyword'
      ))
  ) {
    confusablesReport.legitSingleScript = false;
  }

  // Gömülü/kodlu ikincil hedef taraması (yalnızca ilk seviye; derinlik koruması).
  if (!ipHost && depth === 0 && normalized.search.length > 0) {
    const candidates = normalized.search
      .replace(/^[?]/, '')
      .split(/[&=]/)
      .map((part) => part.trim())
      .filter(Boolean);
    for (const candidate of candidates) {
      const decoded = tryDecodeBase64Url(candidate);
      if (!decoded) continue;
      const inner = analyzeUrl(decoded, 1);
      if (!inner.hostname || !inner.registrableDomain) continue;
      if (inner.registrableDomain === registrableDomain) continue;
      signals.push(
        makeSignal(
          'redirect.cross_domain',
          'Gömülü kodlu yönlendirme hedefi',
          `Sorgu parametresinde base64 kodlanmış bir adres gizli (${decoded}); kullanıcı asıl olarak bu alan adına yönlendiriliyor. Görünürdeki adres ile gerçek hedef farklı alan adlarında.`,
          `${hostname} -> ${inner.registrableDomain}`
        )
      );
      for (const innerSignal of inner.signals) {
        const existing = signals.find((s) => s.id === innerSignal.id);
        if (!existing || innerSignal.weight > existing.weight) {
          if (existing) {
            signals.splice(signals.indexOf(existing), 1);
          }
          signals.push(innerSignal);
        }
      }
      break;
    }
  }

  return {
    input: raw,
    hostname,
    registrableDomain,
    tld,
    isPunycode,
    skeleton,
    confusables: confusablesReport,
    ...(matchedBrand ? { matchedBrand } : {}),
    redirectChain: [raw],
    isShortener,
    ...(isUserContent ? { isUserContentHost: true } : {}),
    ...(matchedTrustedPlatform ? { trustedPlatform: matchedTrustedPlatform.name } : {}),
    signals,
  };
}
