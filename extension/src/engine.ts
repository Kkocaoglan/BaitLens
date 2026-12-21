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
import { EMAIL_SERVICE_DOMAINS } from '@/lib/data/emailServices';
import { calibrateForEmail } from '@/lib/emailContext';
import { findBrandByDomain } from '@/lib/data/brands';
import { analyze } from '@/lib/pipeline';
import type { AnalysisReport, Signal, UrlFinding } from '@/lib/types';
import type { AiProviderFn } from './ai/types';
import { MAX_LINKS, clampBody } from './mail';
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
  reasons: string[];
  trusted: boolean;
  /** USOM kaydı ya da bağlantı metni aldatmacası yoksa kullanıcı "güveniyorum" diyebilir. */
  trustable: boolean;
}

export interface MailVerdict {
  report: AnalysisReport;
  /** Gösterilecek bant: bağlantı metni aldatmacası varsa en az 'suspicious'. */
  displayBand: AnalysisReport['band'];
  links: LinkVerdict[];
  extraSignals: Signal[];
  /** Yapılamayan kontroller; düşük puan güvence gibi okunmasın diye gösterilir. */
  notes: string[];
}

const USOM_CONCURRENCY = 6;

/** Gmail (google.com/url?q=) ve Outlook Safe Links sarmalayıcılarını açar. */
export function unwrapLink(href: string): string {
  try {
    const u = new URL(href);
    const host = u.hostname.toLowerCase();
    if ((host === 'www.google.com' || host === 'google.com') && u.pathname === '/url') {
      const q = u.searchParams.get('q') ?? u.searchParams.get('url');
      if (q && /^https?:\/\//i.test(q)) return q;
    }
    if (host.endsWith('.safelinks.protection.outlook.com')) {
      const target = u.searchParams.get('url');
      if (target && /^https?:\/\//i.test(target)) return target;
    }
    return u.toString();
  } catch {
    return href;
  }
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

const INVISIBLE_RE = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;
const SHOWN_DOMAIN_RE =
  /(?<![\p{L}\p{N}@._-])(?:https?:\/\/)?((?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+(?:\p{Ll}{2,}|\p{Lu}{2,}))(?![\p{L}\p{N}@-])/gu;
const SENSITIVE_SECTORS = new Set(['bank', 'government', 'cargo', 'telecom']);

function shownDomains(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(SHOWN_DOMAIN_RE)) {
    try {
      const domain = getDomain(new URL(`https://${m[1]}`).hostname);
      // Yalnız gerçek uzantılar: "Rapor.pdf" alan adı değildir.
      if (domain && parse(domain).isIcann) out.push(domain);
    } catch {
      // Adres olarak ayrıştırılamayan metin atlanır.
    }
  }
  return out;
}

/** Ekranda bir alan adı/URL gösterip başka yere giden bağlantı ("bağlantı metni aldatmacası"). */
export function anchorMismatch(
  link: MailLink
): { shown: string; actual: string; weak?: true } | null {
  const text = link.text.replace(INVISIBLE_RE, '').trim();
  const actual = registrableOf(unwrapLink(link.href));
  if (!actual) return null;

  const m = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[/:?#]\S*)?$/i.exec(text);
  if (m?.[1]) {
    const shown = registrableOf(m[1]);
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

// E-posta pazarlama servislerinin tıklama takip alan adları (lib/data/emailServices.ts):
// bülten bağlantıları görünen adresten farklı bir alana gider ama bu tek başına
// oltalama değildir. Bu durumda uyarı "dikkat" seviyesinde kalır.
export const CLICK_TRACKING_DOMAINS: ReadonlySet<string> = EMAIL_SERVICE_DOMAINS;

export function linkVerdicts(
  report: AnalysisReport,
  links: MailLink[],
  trustedDomains: readonly string[]
): LinkVerdict[] {
  const trusted = new Set(trustedDomains);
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

  for (const [href, rawMismatch] of byHref) {
    const target = unwrapLink(href);
    if (!/^https?:\/\//i.test(target)) continue;

    const domain = trustKeyOf(target);
    const finding = findingFor(report, target);
    const signals = finding?.signals ?? [];
    const official = signals.some((s) => s.id === 'domain.official');
    const usomListed = Boolean(finding?.usom?.listed);
    const viaTracker = Boolean(rawMismatch && CLICK_TRACKING_DOMAINS.has(rawMismatch.actual));
    const tracking = viaTracker && !rawMismatch?.weak;
    const mismatch = viaTracker || rawMismatch?.weak ? null : rawMismatch;
    const weakMismatch = !viaTracker && rawMismatch?.weak ? rawMismatch : null;
    // Google Sites, bit.ly gibi yerlerde sayfa sahibi alan adından anlaşılmaz.
    const sharedHost =
      domain === registrableOf(target) &&
      Boolean(finding?.isUserContentHost || finding?.trustedPlatform || finding?.isShortener);
    const reasons: string[] = [];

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
        `Bağlantı metni "${rawMismatch.shown}" gösteriyor; tıklama önce "${rawMismatch.actual}" takip servisinden geçiyor (bültenlerde yaygın, yine de dikkat).`
      );
    }
    for (const s of signals) {
      if (s.weight > 0 && s.severity !== 'info' && s.id !== 'threat_intel.usom') {
        reasons.push(s.evidence ? `${s.title} — ${s.evidence}` : s.title);
      }
    }

    const strongUrlSignal = signals.some((s) => s.weight > 0 && STRONG.has(s.severity));
    const mediumUrlSignal = signals.some((s) => s.weight > 0 && s.severity === 'medium');

    let risk: LinkRisk = 'none';
    if (usomListed || mismatch || strongUrlSignal || (report.band === 'high' && !official)) {
      risk = 'danger';
    } else if (tracking || weakMismatch || mediumUrlSignal || (report.band === 'suspicious' && !official)) {
      risk = 'caution';
    }
    if (risk !== 'none' && reasons.length === 0) {
      reasons.push(
        report.band === 'high'
          ? 'E-postanın içeriği güçlü oltalama işaretleri taşıyor ve bu bağlantı resmi bir alan adına gitmiyor.'
          : 'E-postanın içeriği şüpheli işaretler taşıyor ve bu bağlantı resmi bir alan adına gitmiyor.'
      );
    }

    // Kullanıcının güvendiği alan adı: USOM kaydı ve metin aldatmacası dışında uyarı verilmez.
    const isTrusted = trusted.has(domain) && !sharedHost;
    if (isTrusted && !usomListed && !mismatch) risk = 'none';

    out.push({ href, target, domain, risk, reasons: [...new Set(reasons)].slice(0, 6), trusted: isTrusted, trustable: !usomListed && !mismatch && !sharedHost });
    if (out.length >= MAX_LINKS) break;
  }
  return out;
}

export interface EngineDeps {
  ai?: AiProviderFn;
  usom?: typeof lookupUsom;
}

export async function analyzeMail(
  mail: MailInput,
  settings: Settings,
  deps: EngineDeps = {}
): Promise<MailVerdict> {
  const clamped = clampBody(mail.body);
  const text = composeText({ ...mail, body: clamped.body });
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

  const extraSignals: Signal[] = [];
  for (const link of mail.links) {
    const mm = anchorMismatch(link);
    if (!mm || mm.weak || CLICK_TRACKING_DOMAINS.has(mm.actual)) continue;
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
  const sender = parseFrom(mail.from);
  const calibration = calibrateForEmail(raw, {
    fromName: sender.name,
    fromAddress: sender.address,
    subject: mail.subject,
    body: mail.body,
    linkTargets: mail.links.map((l) => unwrapLink(l.href)).filter((t) => /^https?:\/\//i.test(t)),
    clientVerifiedSender: mail.clientVerifiedSender,
  });
  const report: AnalysisReport = calibration.changed
    ? {
        ...raw,
        signals: calibration.signals,
        riskScore: calibration.riskScore,
        band: calibration.band,
        summary: calibration.summary,
      }
    : { ...raw, signals: calibration.signals };

  const links = linkVerdicts(report, mail.links, settings.trustedDomains);
  const notes: string[] = [];
  if (mail.senderUnreadable) {
    notes.push('Gönderen adresi okunamadı; gönderen taklidi kontrol edilmedi.');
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
  const m = /^\s*"?([^"<]*?)"?\s*<\s*([^>\s]+@[^>\s]+)\s*>\s*$/.exec(from);
  if (m) return { name: m[1]?.trim() || undefined, address: m[2]?.toLowerCase() };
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
