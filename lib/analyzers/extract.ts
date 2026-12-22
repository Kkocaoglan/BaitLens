// lib/analyzers/extract.ts
import { parse } from 'tldts';

export interface Extracted {
  urls: string[];
  emails: string[];
  phones: string[];
  ibans: string[];
  /** Refang ile çözülen, gizlenmiş yazımlı ([.] / hxxp / [:]) URL'ler. */
  defangedUrls: string[];
}

interface Span {
  start: number;
  end: number;
}

const MAX_URLS = 10;

const TRAILING_STRIP_CHARS = new Set([
  '.',
  ',',
  ';',
  ':',
  '!',
  '?',
  '"',
  "'",
  '`',
  '”',
  '’',
  '»',
  '«',
]);

const NON_TLD_ABBREVS = new Set([
  'vb',
  'vs',
  'vd',
  'bkz',
  'etc',
  'eg',
  'ie',
  'dr',
  'prof',
  'av',
  'png',
  'jpg',
  'jpeg',
  'gif',
  'svg',
  'webp',
  'bmp',
  'ico',
  'pdf',
  'txt',
  'csv',
  'tsv',
  'log',
  'json',
  'xml',
  'yaml',
  'yml',
  'html',
  'htm',
  'css',
  'scss',
  'tsx',
  'jsx',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'rar',
  '7z',
  'tar',
  'gz',
  'exe',
  'msi',
  'apk',
  'dmg',
  'iso',
  'mp3',
  'mp4',
  'wav',
  'avi',
  'mkv',
  'dll',
  'sys',
  'ini',
  'cfg',
  'env',
  'bak',
  'tmp',
]);

const COMMON_TLDS = new Set([
  'com',
  'net',
  'org',
  'tr',
  'edu',
  'gov',
  'io',
  'ly',
  'co',
  'xyz',
  'info',
  'biz',
  'me',
  'app',
  'dev',
  'online',
  'site',
  'shop',
  'store',
  'uk',
  'de',
  'ru',
  'ai',
  'tv',
  'cc',
  'to',
  'gg',
  'live',
  'club',
  'top',
  'vip',
  'pro',
]);

const ABBREV_PREFIXES = ['e.g.', 'i.e.', 't.c.', 'a.s.', 'a.m.', 'p.m.'];

const IBAN_RE = /(?<![a-zA-Z0-9])[tT][rR](?:[ \t]*\d){24}(?![a-zA-Z0-9])/g;
const HTTP_URL_RE = /https?:\/\/[^\s"'<>]+/gi;
const EMAIL_RE =
  /(?<![a-zA-Z0-9._%+-])[a-zA-Z0-9](?:[a-zA-Z0-9._%+-]*[a-zA-Z0-9])?@(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,24}(?![a-zA-Z0-9])/g;
const WWW_URL_RE =
  /(?<![a-zA-Z0-9./_@-])www\.(?:[\p{L}\p{N}-]+\.)+(?:[a-zA-Z]{2,24}|xn--[a-zA-Z0-9]{2,59})(?::\d{1,5})?(?:[/?#][^\s"'<>]*)?/giu;
const BARE_DOMAIN_RE =
  /(?<![a-zA-Z0-9./_@-])(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+([a-zA-Z]{2,24}|xn--[a-zA-Z0-9]{2,59})(?::\d{1,5})?(?:[/?#][^\s"'<>]*)?(?![\p{L}0-9@_-]|\.[a-zA-Z0-9])/gu;
const PHONE_RE =
  /(?<![a-zA-Z0-9.])(?:(?:\+|00)[ \t]*90[ \t.-]?\(?0?[2-589]\d{2}\)?(?:[ \t.-]?\d{3}[ \t.-]?\d{2}[ \t.-]?\d{2}|[ \t.-]?\d{3}[ \t.-]?\d{4}|[ \t.-]?\d{7})|0[ \t.-]?\(?[2-589]\d{2}\)?(?:[ \t.-]?\d{3}[ \t.-]?\d{2}[ \t.-]?\d{2}|[ \t.-]?\d{3}[ \t.-]?\d{4}|[ \t.-]?\d{7})|444(?:[ \t.-]?\d[ \t.-]?\d{3}|[ \t.-]?\d{2}[ \t.-]?\d{2}|[ \t.-]?\d{4}))(?!\d)/g;

// Defang (gizlenmiş yazım) çözümlemesi: oltacılar (ve güvenlik araştırmacıları)
// bağlantıları '[.]', '(dot)', 'hxxp' gibi yazarak otomatik çıkarımı engellemeye
// çalışır. Refang YALNIZCA çıkarım için uygulanır; analyzedText olduğu gibi kalır.
// QA2 (Q11): boşluklu nokta yazımı ('ziraat-guvenlik . com') — TLD öncesinde
// boşluklu nokta da defang sayılır ve refang ile çıkarılır. Sonra gelen kelime
// bilinen bir TLD olmalıdır ('kelime . kelime' yanılsaması olmasın).
const SPACED_DOT_TLDS = [
  'com',
  'net',
  'org',
  'gov',
  'edu',
  'tr',
  'xyz',
  'info',
  'biz',
  'io',
  'app',
  'dev',
  'me',
  'co',
  'site',
  'online',
  'top',
  'shop',
  'live',
  'club',
  'link',
  'vip',
  'icu',
  'cyou',
  'click',
  'store',
  'pro',
  'tv',
  'cc',
  'gg',
  'to',
  'ly',
  'ai',
];

const DEFANG_RE = new RegExp(
  [
    /\[\s*\.\s*\]/.source,
    /\(\s*\.\s*\)/.source,
    /\{\s*\.\s*\}/.source,
    /\[\s*dot\s*\]/.source,
    /\(\s*dot\s*\)/.source,
    /\[:\]/.source,
    /hxxp/.source,
    `\\s+\\.\\s+(?=(?:${SPACED_DOT_TLDS.join('|')})\\b)`,
  ].join('|'),
  'gi'
);

function refangReplacement(matched: string): string {
  if (/^hxxp$/i.test(matched)) return 'http';
  if (matched === '[:]') return ':';
  return '.';
}

// Tek geçişte refang: çıktı metnini ve gizlenmiş nokta/şema konumlarını (çıktı
// koordinatlarında) döndürür; bu konumlarla örtüşen URL'ler 'defanged' sayılır.
function refangForExtraction(text: string): { refanged: string; marks: Span[] } {
  let out = '';
  let last = 0;
  const marks: Span[] = [];
  for (const match of text.matchAll(DEFANG_RE)) {
    const idx = match.index ?? 0;
    out += text.slice(last, idx);
    const replacement = refangReplacement(match[0]);
    marks.push({ start: out.length, end: out.length + replacement.length });
    out += replacement;
    last = idx + match[0].length;
  }
  if (marks.length === 0) {
    return { refanged: text, marks };
  }
  out += text.slice(last);
  return { refanged: out, marks };
}

function countChar(str: string, target: string): number {
  let count = 0;
  for (let i = 0; i < str.length; i++) {
    if (str.charAt(i) === target) count++;
  }
  return count;
}

function trimUrlTrailing(raw: string): string {
  let s = raw.trim();
  while (s.length > 0) {
    const last = s.charAt(s.length - 1);
    if (TRAILING_STRIP_CHARS.has(last)) {
      s = s.slice(0, -1);
      continue;
    }
    if (last === ')' && countChar(s, ')') > countChar(s, '(')) {
      s = s.slice(0, -1);
      continue;
    }
    if (last === ']' && countChar(s, ']') > countChar(s, '[')) {
      s = s.slice(0, -1);
      continue;
    }
    break;
  }
  return s;
}

function overlapsAny(start: number, end: number, spans: readonly Span[]): boolean {
  for (const span of spans) {
    if (start < span.end && end > span.start) {
      return true;
    }
  }
  return false;
}

function isLikelyBareDomain(candidate: string, tld: string): boolean {
  const lowerCandidate = candidate.toLowerCase();
  for (const prefix of ABBREV_PREFIXES) {
    if (lowerCandidate.startsWith(prefix)) {
      return false;
    }
  }

  const lowerTld = tld.toLowerCase();
  if (NON_TLD_ABBREVS.has(lowerTld)) {
    return false;
  }

  // "k.argo", "ulaştı.takip": gerçek uzantı değilse alan adı da değildir.
  if (!parse(candidate).isIcann) return false;

  if (/^[A-Z][a-z]+$/.test(tld) && !COMMON_TLDS.has(lowerTld)) {
    return false;
  }

  return true;
}

function isInsideHttpAuthority(start: number, end: number, httpSpans: readonly Span[], text: string): boolean {
  for (const span of httpSpans) {
    if (start >= span.start && end <= span.end) {
      const rawUrl = text.slice(span.start, span.end);
      const schemeEnd = rawUrl.indexOf('://');
      if (schemeEnd === -1) continue;
      const afterScheme = rawUrl.slice(schemeEnd + 3);
      const pathIdx = afterScheme.search(/[/?#]/);
      const authorityEnd = span.start + schemeEnd + 3 + (pathIdx === -1 ? afterScheme.length : pathIdx);
      if (end <= authorityEnd) {
        return true;
      }
    }
  }
  return false;
}

export function extractEntities(text: string): Extracted {
  // Refang yalnızca çıkarım için: tüm regex'ler refang edilmiş metin üzerinde
  // çalışır, çağıranın orijinal metni hiçbir yerde değişmez.
  const { refanged, marks } = refangForExtraction(text);

  const ibans: string[] = [];
  const ibanSeen = new Set<string>();
  const ibanSpans: Span[] = [];

  for (const match of refanged.matchAll(IBAN_RE)) {
    const start = match.index ?? 0;
    const value = match[0];
    ibanSpans.push({ start, end: start + value.length });
    if (!ibanSeen.has(value)) {
      ibanSeen.add(value);
      ibans.push(value);
    }
  }

  const urlCandidates: Array<{ start: number; value: string }> = [];
  const httpSpans: Span[] = [];
  const urlSpans: Span[] = [];

  for (const match of refanged.matchAll(HTTP_URL_RE)) {
    const start = match.index ?? 0;
    const trimmed = trimUrlTrailing(match[0]);
    if (trimmed.length <= 'https://'.length || /^https?:\/\/$/i.test(trimmed)) {
      continue;
    }
    const span = { start, end: start + trimmed.length };
    httpSpans.push(span);
    urlSpans.push(span);
    urlCandidates.push({ start, value: trimmed });
  }

  const emails: string[] = [];
  const emailSeen = new Set<string>();
  const emailSpans: Span[] = [];

  for (const match of refanged.matchAll(EMAIL_RE)) {
    const start = match.index ?? 0;
    const value = match[0];
    const end = start + value.length;
    if (isInsideHttpAuthority(start, end, httpSpans, refanged)) {
      continue;
    }
    emailSpans.push({ start, end });
    if (!emailSeen.has(value)) {
      emailSeen.add(value);
      emails.push(value);
    }
  }

  for (const match of refanged.matchAll(WWW_URL_RE)) {
    const start = match.index ?? 0;
    const trimmed = trimUrlTrailing(match[0]);
    const end = start + trimmed.length;
    if (overlapsAny(start, end, urlSpans) || overlapsAny(start, end, emailSpans)) {
      continue;
    }
    urlSpans.push({ start, end });
    urlCandidates.push({ start, value: trimmed });
  }

  for (const match of refanged.matchAll(BARE_DOMAIN_RE)) {
    const start = match.index ?? 0;
    const tld = match[1];
    if (!tld) continue;
    const trimmed = trimUrlTrailing(match[0]);
    const end = start + trimmed.length;
    if (
      overlapsAny(start, end, urlSpans) ||
      overlapsAny(start, end, emailSpans) ||
      overlapsAny(start, end, ibanSpans)
    ) {
      continue;
    }
    if (!isLikelyBareDomain(trimmed, tld)) {
      continue;
    }
    urlSpans.push({ start, end });
    urlCandidates.push({ start, value: trimmed });
  }

  urlCandidates.sort((a, b) => a.start - b.start);
  const urls: string[] = [];
  const urlSeen = new Set<string>();
  for (const candidate of urlCandidates) {
    if (!urlSeen.has(candidate.value)) {
      urlSeen.add(candidate.value);
      urls.push(candidate.value);
      if (urls.length >= MAX_URLS) break;
    }
  }

  const phones: string[] = [];
  const phoneSeen = new Set<string>();
  for (const match of refanged.matchAll(PHONE_RE)) {
    const start = match.index ?? 0;
    const value = match[0].trim();
    const end = start + value.length;
    if (
      overlapsAny(start, end, ibanSpans) ||
      overlapsAny(start, end, urlSpans) ||
      overlapsAny(start, end, emailSpans)
    ) {
      continue;
    }
    if (!phoneSeen.has(value)) {
      phoneSeen.add(value);
      phones.push(value);
    }
  }

  // Gizlenmiş yazımlı URL'ler: refang işaretiyle örtüşen adaylar.
  const defangedUrls: string[] = [];
  if (marks.length > 0) {
    for (const candidate of urlCandidates) {
      const end = candidate.start + candidate.value.length;
      const overlapsMark = marks.some(
        (mark) => candidate.start < mark.end && end > mark.start
      );
      if (overlapsMark && !defangedUrls.includes(candidate.value)) {
        defangedUrls.push(candidate.value);
      }
    }
  }

  return { urls, emails, phones, ibans, defangedUrls };
}
