// lib/privacy/pii.ts

export type PiiCategory = 'tckn' | 'iban' | 'card' | 'phone' | 'email';

export interface PiiMaskResult {
  masked: string;
  counts: Record<PiiCategory, number>;
}

const URL_REGEX =
  /(?:https?:\/\/[^\s<>'"()[\]{}]+|(?<![A-Za-z0-9._%+-]@)(?<!@)www\.[^\s<>'"()[\]{}]+|(?<=^|[\s(\["':])(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}\/[^\s<>'"()[\]{}]*)/gi;

const EMAIL_REGEX =
  /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}_%+-][\p{L}\p{N}._%+-]*@((?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+[\p{L}]{2,})(?![\p{L}\p{N}-]|\.[\p{L}\p{N}])/gu;

const IBAN_REGEX = /(?<![A-Za-z0-9])TR(?:[ \t\u00A0.-]*\d){24}(?![A-Za-z0-9])/gi;

const CARD_CANDIDATE_REGEX = /(?<!\d)\d+(?:[ \t\u00A0-]\d+)*(?!\d)/g;

const CARD_GROUPED_REGEX = /(?<!\d)\d{4}[ \t\u00A0.-]?\d{4}[ \t\u00A0.-]?\d{4}[ \t\u00A0.-]?\d{4}(?!\d)/g;

const TCKN_CANDIDATE_REGEX = /(?<!\d)\d{11}(?!\d)/g;

const TR_PHONE_MAIN_REGEX =
  /(?<![\d+])(?:(?:\+90[ \t\u00A0-]?(?:0[ \t\u00A0-]?)?|0[ \t\u00A0-]?)(?:\([ \t\u00A0]*(?:5\d{2}|[234]\d{2}|850)[ \t\u00A0]*\)|(?:5\d{2}|[234]\d{2}|850))|\([ \t\u00A0]*0[ \t\u00A0-]?(?:5\d{2}|[234]\d{2}|850)[ \t\u00A0]*\))[ \t\u00A0-]?\d(?:[ \t\u00A0-]?\d){6}(?!\d)/g;

const TR_PHONE_444_REGEX = /(?<![\d+])444(?:[ \t\u00A0-]?\d){4}(?!\d)/g;

/**
 * Validates an 11-digit Turkish Republic Identification Number (TCKN).
 */
function isValidTckn(digits: string): boolean {
  if (digits.length !== 11) return false;

  const d1 = digits.charCodeAt(0) - 48;
  if (d1 === 0) return false;

  let oddSum = d1;
  let evenSum = 0;

  for (let i = 1; i < 9; i++) {
    const d = digits.charCodeAt(i) - 48;
    // 1-indexed positions: i=2,4,6,8 are odd (d3,d5,d7,d9); i=1,3,5,7 are even (d2,d4,d6,d8)
    if (i % 2 === 0) {
      oddSum += d;
    } else {
      evenSum += d;
    }
  }

  const d10 = digits.charCodeAt(9) - 48;
  const d11 = digits.charCodeAt(10) - 48;

  const expectedD10 = (((oddSum * 7 - evenSum) % 10) + 10) % 10;
  if (d10 !== expectedD10) return false;

  const sumFirstTen = oddSum + evenSum + d10;
  return d11 === sumFirstTen % 10;
}

/**
 * Validates a 13-19 digit payment card number using the Luhn checksum.
 */
function isValidLuhn(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19) return false;

  let sum = 0;
  let shouldDouble = false;

  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = digits.charCodeAt(i) - 48;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}

function is850PrefixPhone(matched: string): boolean {
  const digits = matched.replace(/\D/g, '');
  if (digits.length === 11) return digits.startsWith('0850');
  if (digits.length === 12) return digits.startsWith('90850');
  if (digits.length === 13) return digits.startsWith('900850');
  return false;
}

function maskChunk(chunk: string, counts: Record<PiiCategory, number>): string {
  let result = chunk;

  // Mask emails first so numeric local parts (e.g. 05321234567@gmail.com) are treated as emails.
  result = result.replace(EMAIL_REGEX, (_match, domain: string) => {
    counts.email += 1;
    return `[E-POSTA]@${domain}`;
  });

  // Mask IBAN before card/TCKN/phone so its 24 digits are never split into smaller matches.
  result = result.replace(IBAN_REGEX, () => {
    counts.iban += 1;
    return '[IBAN]';
  });

  // Yaygın kart yazımı (4-4-4-4) önce aranır: ardından gelen "12 28" gibi sayılar
  // aynı diziye katılıp sağlama toplamını bozmasın.
  result = result.replace(CARD_GROUPED_REGEX, (match) => {
    if (!isValidLuhn(match.replace(/\D/g, ''))) return match;
    counts.card += 1;
    return '[KART]';
  });

  // Mask Luhn-valid cards before 444/TCKN checks.
  result = result.replace(CARD_CANDIDATE_REGEX, (match) => {
    const digits = match.replace(/\D/g, '');
    if (isValidLuhn(digits)) {
      counts.card += 1;
      return '[KART]';
    }
    return match;
  });

  // Mask valid TCKNs.
  result = result.replace(TCKN_CANDIDATE_REGEX, (match) => {
    if (isValidTckn(match)) {
      counts.tckn += 1;
      return '[TCKN]';
    }
    return match;
  });

  // Mask main +90 / 0 Turkish phones before 444 so numbers like 0532 444 12 34 stay whole.
  result = result.replace(TR_PHONE_MAIN_REGEX, (match) => {
    counts.phone += 1;
    return is850PrefixPhone(match) ? '0850 [TELEFON]' : '[TELEFON]';
  });

  result = result.replace(TR_PHONE_444_REGEX, () => {
    counts.phone += 1;
    return '444 [TELEFON]';
  });

  return result;
}

/**
 * Masks Turkish and general PII in text before sending it to an external AI model (KVKK),
 * while preserving URLs, money amounts, dates/times, short OTP codes, and email domains.
 */
export function maskPii(text: string): PiiMaskResult {
  const counts: Record<PiiCategory, number> = {
    tckn: 0,
    iban: 0,
    card: 0,
    phone: 0,
    email: 0,
  };

  if (!text) {
    return { masked: text, counts };
  }

  const protectedSpans: Array<{ start: number; end: number }> = [];
  for (const match of text.matchAll(URL_REGEX)) {
    const trimmed = match[0].replace(/[.,;:!?]+$/, '');
    if (trimmed.length > 0 && match.index !== undefined) {
      protectedSpans.push({
        start: match.index,
        end: match.index + trimmed.length,
      });
    }
  }

  if (protectedSpans.length === 0) {
    return { masked: maskChunk(text, counts), counts };
  }

  const parts: string[] = [];
  let cursor = 0;

  for (const span of protectedSpans) {
    if (span.start > cursor) {
      parts.push(maskChunk(text.slice(cursor, span.start), counts));
    }
    parts.push(text.slice(span.start, span.end));
    cursor = span.end;
  }

  if (cursor < text.length) {
    parts.push(maskChunk(text.slice(cursor), counts));
  }

  return { masked: parts.join(''), counts };
}

// Bağlantının gizli olabilecek kısmı (yol, sorgu, #parça, kullanıcı:parola) modele
// gitmez; alan adı kalır. Adresin tamamı kural motorunda zaten incelenmiştir.
const AI_URL_REGEX =
  /(?:h(?:tt|xx)ps?:\/\/|(?<![\w@.-])www\.)[^\s<>"]+|(?<![\p{L}\p{N}_@.-])(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}[/?#][^\s<>"]*/giu;

const CODE_WORD = 'kod|şifre|sifre|parola|pin|otp|code|password|passcode';
const NEAR_CODE_WORD = new RegExp(`(?<!\\p{L})(?:${CODE_WORD})`, 'iu');
// "Parola: gizli" — iki noktadan sonraki her şey; "Şifreniz Kx7pQ2" — rakam içeren sözcük.
const LABELLED_SECRET_REGEX = new RegExp(
  `((?<!\\p{L})(?:${CODE_WORD})\\p{L}*\\s*(?:(?:is|olarak)\\s+)?)(?:([:=]\\s*)(\\S+)|(\\s*)((?=[^\\s]*\\d)[\\p{L}\\d-]{4,}))`,
  'giu'
);
// Rakamsız ama şifreye benzeyen değer: "parolanız MaviLale!", "code is ABCDEF". Etiketle aynı
// satırda ya da "Parolanız aşağıdadır:" satırının altında tek başına durabilir.
const WORD_AFTER_LABEL_REGEX = new RegExp(
  `((?<!\\p{L})(?:${CODE_WORD})\\p{L}*[ \\t]+(?:(?:is|ise|olarak)[ \\t]+)?)([^\\s\\[]\\S{3,})`,
  'giu'
);
const LINE_AFTER_LABEL_REGEX = new RegExp(
  `((?<!\\p{L})(?:${CODE_WORD})[^\\n]{0,60}\\n\\s*)([^\\s\\[]\\S{3,63})(?=[ \\t]*(?:\\n|$))`,
  'giu'
);
/** İçinde büyük harf, rakam ya da "_" gibi bir işaret var mı? Sıradan sözcük gizlenmez. */
const looksSecret = (value: string): boolean =>
  /\p{Ll}\p{Lu}|[_!@#$%^&*+=\d]|^\p{Lu}{4,}$/u.test(value.replace(/[.,:;!?)]+$/, ''));
const SHORT_NUMBER_REGEX =
  /(?<![\p{L}\d.,:])(?:\d{3}[ -]\d{3}|\d{4,8})(?![\p{L}\d]|[.,:]\d| \[TELEFON\])/gu;
// "Kodunuz: 98 76 54" / "4 8 2 9 1 3": tarih de böyle yazılabildiği için yalnız kod
// sözcüğünün yanında gizlenir.
const SPACED_CODE_REGEX = /(?<![\p{L}\d.,:])(?:\d{2}(?:[ \u00A0-]\d{2}){1,3}|\d(?:[ \u00A0-]\d){3,7})(?![\p{L}\d]|[.,:]\d|[ -]\d)/gu;
// Sağlaması tutmayan ya da tanınmayan uzun numara (kart, kimlik, hesap) da gitmez.
const LONG_NUMBER_REGEX = /(?<![\p{L}\d])\d(?:[ \t\u00A0-]?\d){8,}(?![\p{L}\d])/gu;
const AMOUNT_AFTER = /^\s*(?:tl|₺|lira|usd|eur|dolar|euro|\$|€|gb|mb|puan)/i;

function hideUrlSecrets(url: string): string {
  const scheme = /^h(?:tt|xx)ps?:\/\//i.exec(url)?.[0] ?? '';
  const rest = url.slice(scheme.length);
  const end = rest.search(/[/?#\\]/);
  const authority = end < 0 ? rest : rest.slice(0, end);
  const at = authority.lastIndexOf('@');
  const host = at < 0 ? authority : `[…]@${authority.slice(at + 1)}`;
  // Yalnız "/" ya da sondaki noktalama: gizlenecek bir şey yok.
  return scheme + host + (end < 0 || /^\/?[.,;:!?)]*$/.test(rest.slice(end)) ? rest.slice(end < 0 ? rest.length : end) : '/…');
}

/** Yapay zekâya gidecek metin: kişisel verilere ek olarak bağlantı sırları, kod ve şifreler gizlenir. */
export function maskForAi(text: string): { masked: string; count: number } {
  let count = 0;
  const hide = (before: string, after: string): string => {
    if (before !== after) count += 1;
    return after;
  };
  const noUrls = text.replace(AI_URL_REGEX, (url) => hide(url, hideUrlSecrets(url)));
  const pii = maskPii(noUrls);
  count += Object.values(pii.counts).reduce((a, b) => a + b, 0);
  const masked = pii.masked
    .replace(LABELLED_SECRET_REGEX, (m, label: string, colon?: string, _value?: string, gap?: string) =>
      hide(m, `${label}${colon ?? gap ?? ''}[KOD]`)
    )
    .replace(WORD_AFTER_LABEL_REGEX, (m, label: string, value: string) => (looksSecret(value) ? hide(m, `${label}[KOD]`) : m))
    .replace(LINE_AFTER_LABEL_REGEX, (m, label: string, value: string) => (looksSecret(value) ? hide(m, `${label}[KOD]`) : m))
    .replace(LONG_NUMBER_REGEX, (m) => hide(m, '[NUMARA]'))
    .replace(SPACED_CODE_REGEX, (digits, offset: number, whole: string) => {
      const after = whole.slice(offset + digits.length);
      const near = `${whole.slice(Math.max(0, offset - 40), offset)} ${after.slice(0, 40)}`;
      return !AMOUNT_AFTER.test(after) && NEAR_CODE_WORD.test(near) ? hide(digits, '[KOD]') : digits;
    })
    .replace(SHORT_NUMBER_REGEX, (digits, offset: number, whole: string) => {
      const after = whole.slice(offset + digits.length);
      const nearCode = NEAR_CODE_WORD.test(whole.slice(Math.max(0, offset - 40), offset) + ' ' + after.slice(0, 40));
      const harmless = AMOUNT_AFTER.test(after) || /₺\s*$/.test(whole.slice(0, offset)) || (!nearCode && /^(?:19|20)\d\d$/.test(digits));
      return harmless ? digits : hide(digits, '[KOD]');
    });
  return { masked, count };
}
