// Eklentinin analiz çekirdeği: web uygulamasıyla AYNI motor (lib/pipeline.ts),
// tarayıcıda çalışacak ayarlarla. Saf modül — chrome.* API'si kullanmaz,
// böylece vitest ile Node'da test edilebilir.
//
// Eklentide KAPALI olan ağ aşamaları: yönlendirme takibi, RDAP alan adı yaşı,
// sertifika yaşı, hedef sayfa incelemesi. Bunlar şüpheli adrese bağlanmayı
// gerektirir; e-posta okunurken kullanıcının haberi olmadan yapılmamalıdır.
// Açık olabilecekler: USOM sorgusu (yalnız alan adı gider), AI (isteğe bağlı).
import { getDomain } from 'tldts';
import { lookupUsom } from '@/lib/analyzers/usom';
import { analyze } from '@/lib/pipeline';
import type { AnalysisReport, Signal, UrlFinding } from '@/lib/types';
import type { AiProviderFn } from './ai/types';
import type { Settings } from './settings';

export interface MailLink {
  href: string;
  /** Bağlantının ekranda görünen metni. */
  text: string;
}

export interface MailInput {
  from?: string;
  subject?: string;
  body: string;
  links: MailLink[];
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
}

const MAX_LINKS = 40;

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

/** Ekranda bir alan adı/URL gösterip başka yere giden bağlantı ("bağlantı metni aldatmacası"). */
export function anchorMismatch(link: MailLink): { shown: string; actual: string } | null {
  const shownRaw = link.text.trim();
  const m = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[/:?#]\S*)?$/i.exec(shownRaw);
  if (!m || !m[1]) return null;
  const shown = registrableOf(m[1]);
  const actual = registrableOf(unwrapLink(link.href));
  if (!shown || !actual || shown === actual) return null;
  return { shown, actual };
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
  return (
    report.urls.find((f) => f.input === target) ??
    report.urls.find((f) => f.hostname.toLowerCase() === host)
  );
}

const STRONG = new Set(['high', 'critical']);

// E-posta pazarlama servislerinin tıklama takip alan adları: bülten bağlantıları
// görünen adresten farklı bir alana gider ama bu tek başına oltalama değildir.
// Bu durumda uyarı "dikkat" seviyesinde kalır (yanlış alarmı azaltmak için).
export const CLICK_TRACKING_DOMAINS: ReadonlySet<string> = new Set([
  'list-manage.com',
  'mailchimp.com',
  'mcusercontent.com',
  'sendgrid.net',
  'hubspotlinks.com',
  'hs-sites.com',
  'exacttarget.com',
  'mlsend.com',
  'sendibt3.com',
  'sendinblue.com',
  'brevo.com',
  'mailjet.com',
  'klaviyo.com',
  'klclick.com',
  'awstrack.me',
  'rs6.net',
  'mandrillapp.com',
  'mailgun.org',
]);

export function linkVerdicts(
  report: AnalysisReport,
  links: MailLink[],
  trustedDomains: readonly string[]
): LinkVerdict[] {
  const trusted = new Set(trustedDomains);
  const out: LinkVerdict[] = [];
  const seen = new Set<string>();

  for (const link of links) {
    const target = unwrapLink(link.href);
    if (!/^https?:\/\//i.test(target) || seen.has(link.href)) continue;
    seen.add(link.href);

    const domain = registrableOf(target);
    const finding = findingFor(report, target);
    const signals = finding?.signals ?? [];
    const official = signals.some((s) => s.id === 'domain.official');
    const usomListed = Boolean(finding?.usom?.listed);
    const rawMismatch = anchorMismatch(link);
    const tracking = Boolean(rawMismatch && CLICK_TRACKING_DOMAINS.has(rawMismatch.actual));
    const mismatch = tracking ? null : rawMismatch;
    const reasons: string[] = [];

    if (usomListed) reasons.push('Bu adres USOM zararlı bağlantılar listesinde kayıtlı.');
    if (mismatch) {
      reasons.push(
        `Bağlantı metni "${mismatch.shown}" gösteriyor ama gerçekte "${mismatch.actual}" adresine gidiyor.`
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
    } else if (tracking || mediumUrlSignal || (report.band === 'suspicious' && !official)) {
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
    const isTrusted = trusted.has(domain);
    if (isTrusted && !usomListed && !mismatch) risk = 'none';

    out.push({ href: link.href, target, domain, risk, reasons: [...new Set(reasons)].slice(0, 6), trusted: isTrusted, trustable: !usomListed && !mismatch });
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
  const text = composeText(mail);
  const aiOn = settings.aiProvider !== 'off' && Boolean(deps.ai);

  const report = await analyze(
    {
      text,
      options: { aiEnabled: aiOn, followRedirects: false, lang: settings.lang },
    },
    {
      ...(aiOn && deps.ai ? { gemini: deps.ai } : {}),
      usom: deps.usom ?? lookupUsom,
      usomLookup: settings.usomLookup,
      domainAgeLookup: false,
      pageInspection: false,
      certLookup: false,
    }
  );

  const extraSignals: Signal[] = [];
  for (const link of mail.links) {
    const mm = anchorMismatch(link);
    if (!mm || CLICK_TRACKING_DOMAINS.has(mm.actual)) continue;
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

  const links = linkVerdicts(report, mail.links, settings.trustedDomains);
  const anyMismatchDanger = extraSignals.length > 0 && links.some((l) => l.risk === 'danger');
  const displayBand =
    report.band === 'low' && anyMismatchDanger ? 'suspicious' : report.band;

  return {
    report,
    displayBand,
    links,
    extraSignals: dedupeById(extraSignals),
  };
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
