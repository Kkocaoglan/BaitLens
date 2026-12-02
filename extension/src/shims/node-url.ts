// Tarayıcı karşılığı: node:url → domainToASCII / domainToUnicode.
// Analizörler (lib/analyzers/url.ts, homoglyph.ts) yalnızca bu iki fonksiyonu
// kullanır. Node'daki gibi geçersiz girdide boş dize döner.

export function domainToASCII(domain: string): string {
  if (!domain) return '';
  try {
    return new URL(`http://${domain}`).hostname;
  } catch {
    return '';
  }
}

// RFC 3492 Punycode çözücü (yalnızca çözme; "xn--" etiketleri için).
const BASE = 36;
const TMIN = 1;
const TMAX = 26;
const SKEW = 38;
const DAMP = 700;
const INITIAL_BIAS = 72;
const INITIAL_N = 128;

function adapt(delta: number, numPoints: number, firstTime: boolean): number {
  let d = firstTime ? Math.floor(delta / DAMP) : delta >> 1;
  d += Math.floor(d / numPoints);
  let k = 0;
  while (d > ((BASE - TMIN) * TMAX) >> 1) {
    d = Math.floor(d / (BASE - TMIN));
    k += BASE;
  }
  return k + Math.floor(((BASE - TMIN + 1) * d) / (d + SKEW));
}

function basicToDigit(code: number): number {
  if (code >= 0x30 && code < 0x3a) return code - 22; // 0-9 → 26-35
  if (code >= 0x41 && code < 0x5b) return code - 0x41; // A-Z
  if (code >= 0x61 && code < 0x7b) return code - 0x61; // a-z
  return BASE;
}

export function punycodeDecode(input: string): string {
  const output: number[] = [];
  const basicEnd = input.lastIndexOf('-');
  const basicLen = basicEnd < 0 ? 0 : basicEnd;
  for (let j = 0; j < basicLen; j++) {
    const code = input.charCodeAt(j);
    if (code >= 0x80) throw new RangeError('not-basic');
    output.push(code);
  }

  let n = INITIAL_N;
  let bias = INITIAL_BIAS;
  let i = 0;
  for (let index = basicLen > 0 ? basicLen + 1 : 0; index < input.length; ) {
    const oldi = i;
    for (let w = 1, k = BASE; ; k += BASE) {
      if (index >= input.length) throw new RangeError('invalid-input');
      const digit = basicToDigit(input.charCodeAt(index++));
      if (digit >= BASE) throw new RangeError('invalid-input');
      i += digit * w;
      const t = k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias;
      if (digit < t) break;
      w *= BASE - t;
    }
    const out = output.length + 1;
    bias = adapt(i - oldi, out, oldi === 0);
    n += Math.floor(i / out);
    i %= out;
    output.splice(i++, 0, n);
  }
  return String.fromCodePoint(...output);
}

export function domainToUnicode(domain: string): string {
  if (!domain) return '';
  try {
    return domain
      .split('.')
      .map((label) =>
        label.toLowerCase().startsWith('xn--') ? punycodeDecode(label.slice(4)) : label
      )
      .join('.');
  } catch {
    return '';
  }
}
