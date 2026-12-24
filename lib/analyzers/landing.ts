// lib/analyzers/landing.ts
import { createHash } from 'node:crypto';
import { APP_USER_AGENT } from '@/lib/brand';
import { weightOf } from '@/lib/config';
import type { Brand, LandingInfo, PageFingerprint, Signal } from '@/lib/types';
import { checkUrlSafety, pinnedFetchOptions } from '@/lib/analyzers/redirect';
import { isOfficialDomain, severityFor } from '@/lib/analyzers/url';
import { BRANDS } from '@/lib/data/brands';

const TR_SLDS = new Set(['com', 'net', 'org', 'gov', 'edu', 'k12']);
const CARD_FIELD_RE =
  /(?:cc-number|cardnumber|card_number|kart|cvv|cvc|cc-csc|son kullanma|expiry|exp-date)/i;
const TCKN_FIELD_RE = /(?:tckn|tc_kimlik|tckimlik|kimlik no|identity)/i;
const OBFUSCATED_JS_RE =
  /eval\(|atob\(|unescape\(|String\.fromCharCode\(|document\.write\(/g;

const SERVER_TEXT_ONLY_NOTE =
  'Sayfa sunucumuz tarafından yalnızca metin olarak incelendi; hiçbir kod çalıştırılmadı.';

function emptyLanding(partial: Partial<LandingInfo> = {}): LandingInfo {
  return {
    fetched: false,
    passwordFields: 0,
    cardFields: 0,
    tcknFields: 0,
    forms: [],
    obfuscatedJs: 0,
    ...partial,
  };
}

function decodeBasicEntities(input: string): string {
  return input
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&');
}

// --- Kriz 1: sayfa parmak izi -------------------------------------------------

const HIDDEN_OPEN_RE = /<(script|style|noscript|template)\b|<!--/gi;

/** Görünmeyen blokları tek geçişte atar; kapanmamış blok yalnız bir kez aranır. */
function dropHidden(html: string): string {
  const unclosed = new Set<string>();
  let out = '';
  let from = 0;
  for (const open of html.matchAll(HIDDEN_OPEN_RE)) {
    const kind = open[1]?.toLowerCase() ?? '--';
    if (open.index < from || unclosed.has(kind)) continue;
    const close = kind === '--' ? /-->/g : new RegExp(`</${kind}\\s*>`, 'gi');
    close.lastIndex = open.index + open[0].length;
    if (!close.exec(html)) {
      unclosed.add(kind);
      continue;
    }
    out += `${html.slice(from, open.index)} `;
    from = close.lastIndex;
  }
  return out + html.slice(from);
}

// Son ">" işaretinden sonra etiket olamaz. Orada aramak, "<" ile doldurulmuş bir sayfanın
// sunucuyu dakikalarca meşgul etmesine yol açardı.
const tagEnd = (html: string): number => html.lastIndexOf('>') + 1;

// Görünür metin: script/style/noscript/template ve yorumlar atılır, kalan
// etiketler boşluğa düşer, temel HTML varlıkları çözülür, boşluk normalize edilir.
export function extractVisibleText(html: string): string {
  const shown = dropHidden(html);
  const end = tagEnd(shown);
  return decodeBasicEntities(shown.slice(0, end).replace(/<[^>]*>/g, ' ') + shown.slice(end))
    .replace(/\s+/g, ' ')
    .trim();
}

export interface PageFingerprintInput {
  url: string;
  status?: number;
  title?: string;
  visibleText: string;
  passwordFields: number;
  cardFields: number;
  tcknFields: number;
  formActions: string[];
  metaRefresh?: string;
  now?: Date;
}

// contentHash: görünür metin (boşluk normalize) + şifre/kart/TCKN alan sayıları +
// form hedefleri birleşiminin SHA-256 ilk 16 hex'i. Aynı HTML → aynı hash;
// tek bir şifre alanı eklenmesi bile hash'i değiştirir.
export function buildPageFingerprint(input: PageFingerprintInput): PageFingerprint {
  const text = input.visibleText.replace(/\s+/g, ' ').trim();
  const structural = [
    `pw:${input.passwordFields}`,
    `card:${input.cardFields}`,
    `tckn:${input.tcknFields}`,
    ...input.formActions,
    input.metaRefresh ?? '',
  ].join('\n');

  const contentHash = createHash('sha256')
    .update(`${text}\n---\n${structural}`, 'utf8')
    .digest('hex')
    .slice(0, 16);

  return {
    finalUrl: input.url,
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(input.title ? { title: input.title } : {}),
    contentHash,
    passwordFields: input.passwordFields,
    cardFields: input.cardFields,
    tcknFields: input.tcknFields,
    formActions: [...input.formActions],
    ...(input.metaRefresh ? { metaRefresh: input.metaRefresh } : {}),
    textSample: text.slice(0, 300),
    fetchedAt: (input.now ?? new Date()).toISOString(),
  };
}

// Pipeline, inspectLanding'in döndürdüğü LandingInfo'dan (visibleText dahil)
// parmak izini üretir; landing nesnesinin kendisi rapora visibleText'siz girer.
export function pageFingerprintFromLanding(
  info: LandingInfo,
  url: string,
  now?: Date
): PageFingerprint {
  return buildPageFingerprint({
    url,
    status: info.status,
    title: info.title,
    visibleText: info.visibleText ?? '',
    passwordFields: info.passwordFields,
    cardFields: info.cardFields,
    tcknFields: info.tcknFields,
    formActions: info.forms.map((form) => form.action),
    metaRefresh: info.metaRefresh,
    now,
  });
}

function foldTurkishAscii(input: string): string {
  return input
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// meta refresh hedef adresini 'content' değerinden çıkarır: '5;url=https://...'
function extractMetaRefreshTarget(content: string): string | undefined {
  const match = /url\s*=\s*(["']?)([^"'\s;]+)\1/i.exec(content);
  return match?.[2];
}

// Hedef resmi/bilinen-iyi bir alan adına çözümleniyorsa registrable döner.
// Görece adres sayfanın kendi hostuna göre çözümlenir; kendi hostu zaten
// resmi değilse (landingSignals isOfficial=false ile çağrılır) yine null'dır.
function resolveOfficialRefreshTarget(
  target: string | undefined,
  pageHost: string
): string | undefined {
  if (!target) return undefined;
  try {
    const resolved = new URL(target, `https://${pageHost || 'example.invalid'}`);
    const reg = registrableHost(resolved.hostname);
    if (!reg) return undefined;
    return isOfficialDomain(reg, resolved.href) ? reg : undefined;
  } catch {
    return undefined;
  }
}

function registrableHost(hostname: string): string {
  const clean = hostname.trim().toLowerCase().replace(/\.+$/, '');
  if (!clean) return '';
  if (/^\d+\.\d+\.\d+\.\d+$/.test(clean) || clean.includes(':')) {
    return clean;
  }
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const last = parts[parts.length - 1] ?? '';
  const secondLast = parts[parts.length - 2] ?? '';
  if (last === 'tr' && TR_SLDS.has(secondLast) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

function extractAttrs(tag: string, stripSelfClosing: boolean): Record<string, string> {
  let body = tag.replace(/^<\w+\b/i, '').replace(/>$/, '');
  if (stripSelfClosing) {
    body = body.replace(/\s*\/$/, '');
    if (body.endsWith('/') && !/=\s*\/$/.test(body)) {
      body = body.slice(0, -1);
    }
  }
  const attrs: Record<string, string> = {};
  const re =
    /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(body)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    if (!(key in attrs)) {
      attrs[key] = val;
    }
  }
  return attrs;
}

async function readBytesUpTo(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    if (maxBytes <= 0) {
      await reader.cancel().catch(() => {});
      return new Uint8Array(0);
    }
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      const remaining = maxBytes - totalBytes;
      if (remaining <= 0) {
        await reader.cancel().catch(() => {});
        break;
      }
      if (value.byteLength >= remaining) {
        chunks.push(value.subarray(0, remaining));
        totalBytes += remaining;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // okuyucu kilidi zaten serbest bırakılmış olabilir
    }
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

function charsetFromContentType(contentType: string): string | undefined {
  const match = /charset\s*=\s*"?([\w.:-]+)"?/i.exec(contentType);
  const charset = match?.[1]?.trim();
  return charset ? charset.toLowerCase() : undefined;
}

// İlk 2 KB içinde <meta charset="..."> veya
// <meta http-equiv="content-type" content="...; charset=..."> aranır.
function charsetFromBodySnippet(bytes: Uint8Array): string | undefined {
  const snippet = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 2048));
  const metaCharset = /<meta\b[^>]*charset\s*=\s*["']?([\w.:-]+)/i.exec(snippet);
  if (metaCharset?.[1]) {
    return metaCharset[1].toLowerCase();
  }
  const httpEquiv = /<meta\b[^>]*http-equiv\s*=\s*["']?content-type["']?[^>]*>/i.exec(snippet);
  if (httpEquiv) {
    const charset = /charset\s*=\s*"?([\w.:-]+)/i.exec(httpEquiv[0]);
    if (charset?.[1]) {
      return charset[1].toLowerCase();
    }
  }
  return undefined;
}

// Bilinmeyen/desteklenmeyen charset etiketi güvenli şekilde UTF-8'e düşer.
function decodeBodyBytes(bytes: Uint8Array, charset?: string): string {
  const label = charset?.trim().toLowerCase();
  if (label && label !== 'utf-8' && label !== 'utf8') {
    try {
      return new TextDecoder(label, { fatal: false }).decode(bytes);
    } catch {
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

function parseLandingHtml(page: string, pageUrl: string): Omit<LandingInfo, 'fetched' | 'status' | 'error'> {
  const html = page.slice(0, tagEnd(page));
  let title: string | undefined;
  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (titleMatch) {
    const decodedTitle = decodeBasicEntities(titleMatch[1]).trim().slice(0, 120);
    if (decodedTitle) {
      title = decodedTitle;
    }
  }

  let passwordFields = 0;
  let cardFields = 0;
  let tcknFields = 0;

  for (const inputTag of html.match(/<input\b[^>]*>/gi) ?? []) {
    const attrs = extractAttrs(inputTag, true);
    if (attrs.type?.trim().toLowerCase() === 'password') {
      passwordFields += 1;
    }

    const cardCandidates = [
      attrs.name,
      attrs.id,
      attrs.autocomplete,
      attrs.placeholder,
    ];
    if (
      cardCandidates.some(
        (v) => v !== undefined && CARD_FIELD_RE.test(foldTurkishAscii(decodeBasicEntities(v))),
      )
    ) {
      cardFields += 1;
    }

    const tcknCandidates = [attrs.name, attrs.id, attrs.placeholder];
    if (
      tcknCandidates.some(
        (v) => v !== undefined && TCKN_FIELD_RE.test(foldTurkishAscii(decodeBasicEntities(v))),
      )
    ) {
      tcknFields += 1;
    }
  }

  let pageRegistrable = '';
  try {
    pageRegistrable = registrableHost(new URL(pageUrl).hostname);
  } catch {
    pageRegistrable = '';
  }

  const forms: { action: string; external: boolean }[] = [];
  for (const formTag of html.match(/<form\b[^>]*>/gi) ?? []) {
    const attrs = extractAttrs(formTag, false);
    if (!('action' in attrs)) continue;
    const rawAction = decodeBasicEntities(attrs.action).trim();
    if (!rawAction || rawAction.toLowerCase() === 'about:blank') {
      forms.push({ action: rawAction, external: false });
      continue;
    }
    try {
      const resolved = new URL(rawAction, pageUrl);
      if (!resolved.hostname) {
        forms.push({ action: resolved.href, external: false });
        continue;
      }
      const actionReg = registrableHost(resolved.hostname);
      const external = Boolean(actionReg && pageRegistrable && actionReg !== pageRegistrable);
      forms.push({ action: resolved.href, external });
    } catch {
      forms.push({ action: rawAction, external: false });
    }
  }

  let metaRefresh: string | undefined;
  for (const metaTag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs = extractAttrs(metaTag, true);
    if (attrs['http-equiv']?.trim().toLowerCase() === 'refresh' && attrs.content) {
      const content = decodeBasicEntities(attrs.content).trim();
      if (content) {
        metaRefresh = content;
        break;
      }
    }
  }

  const obfuscatedJs = (page.match(OBFUSCATED_JS_RE) ?? []).length;

  return {
    title,
    passwordFields,
    cardFields,
    tcknFields,
    forms,
    metaRefresh,
    obfuscatedJs,
  };
}

export async function inspectLanding(
  url: string,
  opts: { timeoutMs: number; maxBytes: number },
): Promise<LandingInfo> {
  try {
    const safety = await checkUrlSafety(url);
    if (!safety.ok) {
      return emptyLanding({ error: safety.error });
    }

    const res = await fetch(url, {
      ...pinnedFetchOptions(),
      redirect: 'manual',
      signal: AbortSignal.timeout(Math.max(0, opts.timeoutMs)),
      headers: {
        'user-agent': APP_USER_AGENT,
        accept: 'text/html',
      },
    });

    if (res.status !== 200) {
      await res.body?.cancel().catch(() => {});
      return emptyLanding({
        status: res.status,
        error: `HTTP ${res.status} yanıtı alındı`,
      });
    }

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().includes('text/html')) {
      await res.body?.cancel().catch(() => {});
      return emptyLanding({
        status: res.status,
        error: `HTML olmayan içerik türü: ${contentType || 'bilinmiyor'}`,
      });
    }

    // Gövdeyi ham bayt olarak sınırlı tutup, charset bilgisine göre çöz:
    // önce Content-Type charset'i, yoksa ilk 2 KB'taki <meta charset>, yoksa UTF-8.
    let bytes: Uint8Array<ArrayBuffer> = new Uint8Array(0);
    if (res.body) {
      bytes = await readBytesUpTo(res.body, opts.maxBytes);
    } else {
      const buffer = await res.arrayBuffer();
      bytes = new Uint8Array(
        opts.maxBytes > 0 ? buffer.slice(0, opts.maxBytes) : buffer
      );
    }
    const charset =
      charsetFromContentType(contentType) ?? charsetFromBodySnippet(bytes);
    const html = decodeBodyBytes(bytes, charset);

    const parsed = parseLandingHtml(html, url);
    // Kriz 1: görünür metin yalnızca pipeline tarafından kullanılır (kural
    // motoruna verilir, parmak izine girer); raporun landing nesnesine yazılmaz.
    const visibleText = extractVisibleText(html).slice(0, 3000);
    return {
      fetched: true,
      status: res.status,
      ...(visibleText ? { visibleText } : {}),
      ...parsed,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === 'TimeoutError' || err.name === 'AbortError'
          ? 'Sayfa isteği zaman aşımına uğradı'
          : err.message
        : 'Sayfa alınamadı';
    return emptyLanding({ error: message });
  }
}

function makeSignal(
  id: string,
  category: Signal['category'],
  title: string,
  detail: string,
  evidence?: string,
): Signal {
  const weight = weightOf(id);
  return {
    id,
    category,
    severity: severityFor(weight),
    weight,
    title,
    detail,
    evidence,
    source: 'rule',
  };
}

function findMismatchedBrand(title: string, pageRegistrable: string): Brand | undefined {
  const foldedTitle = foldTurkishAscii(title);
  if (!foldedTitle) return undefined;
  const regLower = pageRegistrable.trim().toLowerCase();

  let best: { brand: Brand; aliasLen: number } | undefined;
  for (const brand of BRANDS) {
    const isBrandOfficial = brand.officialDomains.some(
      (domain) => domain.toLowerCase() === regLower,
    );
    if (isBrandOfficial) continue;

    for (const alias of brand.aliases) {
      const foldedAlias = foldTurkishAscii(alias).trim();
      if (foldedAlias.length < 3) continue;
      const pattern = new RegExp(`(?<![a-z0-9])${escapeRegExp(foldedAlias)}(?![a-z0-9])`);
      if (pattern.test(foldedTitle)) {
        if (!best || foldedAlias.length > best.aliasLen) {
          best = { brand, aliasLen: foldedAlias.length };
        }
      }
    }
  }
  return best?.brand;
}

function extractActionHosts(forms: { action: string; external: boolean }[]): string {
  const hosts = new Set<string>();
  for (const form of forms) {
    if (!form.external) continue;
    try {
      const parsed = new URL(form.action);
      if (parsed.hostname) {
        hosts.add(parsed.hostname.toLowerCase());
      }
    } catch {
      if (form.action) {
        hosts.add(form.action);
      }
    }
  }
  return [...hosts].join(', ');
}

export function landingSignals(
  info: LandingInfo,
  ctx: { pageHost: string; pageRegistrable: string; isOfficial: boolean },
): Signal[] {
  if (ctx.isOfficial) return [];

  const signals: Signal[] = [];

  if (info.passwordFields > 0) {
    signals.push(
      makeSignal(
        'page.password_field',
        'sensitive_data',
        'Sayfa şifre giriş alanı içeriyor',
        `Hedef sayfada ${info.passwordFields} adet şifre (password) giriş alanı tespit edildi. ${SERVER_TEXT_ONLY_NOTE}`,
        `${info.passwordFields} şifre alanı`,
      ),
    );
  }

  if (info.cardFields > 0) {
    signals.push(
      makeSignal(
        'page.card_fields',
        'sensitive_data',
        'Sayfa kart bilgisi giriş alanı içeriyor',
        `Hedef sayfada ${info.cardFields} adet kredi veya banka kartı bilgisi isteyen giriş alanı tespit edildi. ${SERVER_TEXT_ONLY_NOTE}`,
        `${info.cardFields} kart alanı`,
      ),
    );
  }

  if (info.tcknFields > 0) {
    signals.push(
      makeSignal(
        'page.tckn_field',
        'sensitive_data',
        'Sayfa T.C. kimlik numarası alanı içeriyor',
        `Hedef sayfada ${info.tcknFields} adet T.C. kimlik numarası isteyen giriş alanı tespit edildi. ${SERVER_TEXT_ONLY_NOTE}`,
        `${info.tcknFields} kimlik alanı`,
      ),
    );
  }

  const externalHosts = extractActionHosts(info.forms);
  if (externalHosts) {
    signals.push(
      makeSignal(
        'page.external_form_action',
        'domain',
        'Form verisi harici bir alan adına gönderiliyor',
        `Sayfadaki bir form, girilen verileri sayfanın kendi alan adı (${ctx.pageRegistrable || ctx.pageHost}) dışındaki bir sunucuya (${externalHosts}) gönderiyor. ${SERVER_TEXT_ONLY_NOTE}`,
        externalHosts,
      ),
    );
  }

  if (info.title) {
    const mismatchedBrand = findMismatchedBrand(info.title, ctx.pageRegistrable);
    if (mismatchedBrand) {
      const officialList = mismatchedBrand.officialDomains.join(', ');
      signals.push(
        makeSignal(
          'page.brand_title_mismatch',
          'official_source',
          `Sayfa başlığı resmi olmayan bir alanda ${mismatchedBrand.name} markasını taklit ediyor`,
          `Sayfa başlığında "${mismatchedBrand.name}" adı geçiyor ancak alan adı (${ctx.pageRegistrable}) markanın resmi alan adlarından (${officialList}) biri değil. ${SERVER_TEXT_ONLY_NOTE}`,
          `başlık: ${info.title} | marka: ${mismatchedBrand.name} | alan adı: ${ctx.pageRegistrable} | resmi: ${officialList}`,
        ),
      );
    }
  }

  if (info.metaRefresh) {
    // DeFacto tipi ticari kısaltıcı zincirleri: meta refresh hedefi resmi /
    // bilinen-iyi bir alan adına ulaşıyorsa (dfurl.com → resmi site) bu
    // bilgiye dönüşür — HTTP yönlendirmesi için uygulanan "Yönlendirme resmi
    // siteye ulaşıyor" yumuşatmasının aynısı (lib/pipeline.ts).
    const refreshTarget = extractMetaRefreshTarget(info.metaRefresh);
    const officialTarget = resolveOfficialRefreshTarget(
      refreshTarget,
      ctx.pageHost
    );
    const weight = officialTarget ? 0 : weightOf('page.meta_refresh');
    signals.push({
      id: 'page.meta_refresh',
      category: 'redirect',
      severity: severityFor(weight),
      weight,
      title: officialTarget
        ? 'Meta refresh resmi siteye ulaşıyor'
        : 'Sayfa otomatik HTML yönlendirmesi (meta refresh) içeriyor',
      detail: officialTarget
        ? `Sayfanın meta refresh yönlendirmesi resmi/bilinen-iyi bir alan adına (${officialTarget}) ulaşıyor; bu yönlendirme bilgi amaçlıdır.`
        : `Sayfa, tarayıcıyı otomatik olarak başka bir adrese yönlendiren meta refresh etiketi içeriyor. ${SERVER_TEXT_ONLY_NOTE}`,
      evidence: info.metaRefresh,
      source: 'rule',
    });
  }

  if (info.obfuscatedJs >= 3) {
    signals.push(
      makeSignal(
        'page.obfuscated_js',
        'metadata',
        'Sayfada gizlenmiş (obfuscated) JavaScript kalıpları var',
        `Sayfa kaynağında ${info.obfuscatedJs} adet dinamik veya gizlenmiş JavaScript çağrısı (eval, atob, unescape, String.fromCharCode veya document.write) tespit edildi. ${SERVER_TEXT_ONLY_NOTE}`,
        `${info.obfuscatedJs} gizlenmiş çağrı`,
      ),
    );
  }

  return signals;
}
