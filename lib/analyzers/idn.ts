import { toUnicode } from 'punycode/';

// WHATWG URL applies the browser's host normalization before label decoding.
export function domainToASCII(host: string): string {
  try { return new URL('https://' + host).hostname; } catch { return ''; }
}

export function domainToUnicode(label: string): string {
  try {
    const decoded = toUnicode(label);
    return domainToASCII(decoded) === label ? decoded : '';
  } catch { return ''; }
}
