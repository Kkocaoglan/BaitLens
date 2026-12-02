// lib/privacy/pii.ts

export type PiiCategory = 'tckn' | 'iban' | 'card' | 'phone' | 'email';

export interface PiiMaskResult {
  masked: string;
  counts: Record<PiiCategory, number>;
}

const URL_REGEX =
  /(?:https?:\/\/[^\s<>'"()[\]{}]+|(?<![A-Za-z0-9._%+-]@)(?<!@)www\.[^\s<>'"()[\]{}]+|(?<=^|[\s(\["':])(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}\/[^\s<>'"()[\]{}]*)/gi;

const EMAIL_REGEX =
  /(?<![A-Za-z0-9._%+-])[A-Za-z0-9_%+-][A-Za-z0-9._%+-]*@((?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,})(?![A-Za-z0-9.-])/g;

const IBAN_REGEX = /(?<![A-Za-z0-9])TR(?:[ \t\u00A0]*\d){24}(?![A-Za-z0-9])/gi;

const CARD_CANDIDATE_REGEX = /(?<!\d)\d+(?:[ \t\u00A0-]\d+)*(?!\d)/g;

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
