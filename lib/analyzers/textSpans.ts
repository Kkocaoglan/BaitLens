import { parse } from 'tldts';
import type { Severity, TextSpan } from '../types';
import type { RawSpan } from './text';
const MAX_SPANS = 8;

const DIACRITIC_FOLD: Record<string, string> = {
  ı: 'i',
  ş: 's',
  ğ: 'g',
  ç: 'c',
  ö: 'o',
  ü: 'u',
  â: 'a',
  î: 'i',
  û: 'u',
};

function foldForMatch(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    // ASCII harflerin çoğu: dile bağlı (yavaş) dönüşüm gerekmez.
    const code = text.charCodeAt(i);
    if (code < 128) {
      out += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : ch;
      continue;
    }
    if (ch === 'İ') {
      out += 'i';
      continue;
    }
    const lower = ch.toLocaleLowerCase('tr-TR');
    const folded = lower.length === 1 ? (DIACRITIC_FOLD[lower] ?? lower) : ch;
    out += folded.length === 1 ? folded : ch;
  }
  return out;
}

// --- Sıfır genişlikli / görünmez biçim karakterleri (F3) ---
// Unicode Cf biçim karakterleri (U+00AD, U+200B–U+200F, U+202A–U+202E,
// U+2060–U+2064, U+FEFF) kelime içine gömülerek regex tabanlı filtreleri atlatır
// ('ş​ifrenizi'). Analizden ÖNCE arındırılır; span'ler index map ile
// orijinal metne geri eşlenir. Varsa text.invisible_chars sinyali üretilir;
// RTLO (U+202E) ayrıca text.rtlo üretir.
// Kod noktaları kaynakta sayısal tutulur; dosyaya literal görünmez karakter yazılmaz.
const INVISIBLE_CHAR_CODES: readonly number[] = [
  0x00ad, // SOFT HYPHEN
  0x200b, 0x200c, 0x200d, 0x200e, 0x200f, // ZWSP..RLM
  0x202a, 0x202b, 0x202c, 0x202d, 0x202e, // bidi embedding..RTLO
  0x2060, 0x2061, 0x2062, 0x2063, 0x2064, // word joiner..invisible plus
  0xfeff, // BOM / ZWNBSP
];
const INVISIBLE_CHAR_SET: ReadonlySet<string> = new Set(
  INVISIBLE_CHAR_CODES.map((code) => String.fromCharCode(code))
);
const RTLO_CHAR_CODE = 0x202e;

interface StrippedText {
  clean: string;
  /** clean metindeki her karakterin orijinal metindeki indeksi. */
  indexMap: number[];
  /** Orijinal metinde çıkarılan görünmez karakterlerin indeksleri (sıralı). */
  removedIndices: number[];
  /** Orijinal metinde çıkarılan RTLO (U+202E) karakterlerinin indeksleri. */
  removedRtloIndices: number[];
}

function stripInvisibleChars(text: string): StrippedText {
  const chars: string[] = [];
  const indexMap: number[] = [];
  const removedIndices: number[] = [];
  const removedRtloIndices: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (INVISIBLE_CHAR_SET.has(ch)) {
      removedIndices.push(i);
      if (ch.charCodeAt(0) === RTLO_CHAR_CODE) {
        removedRtloIndices.push(i);
      }
      continue;
    }
    chars.push(ch);
    indexMap.push(i);
  }
  return { clean: chars.join(''), indexMap, removedIndices, removedRtloIndices };
}

/** Sıralı indeks listesini, orijinal metinde bitişikleri birleştiren span'lere çevirir. */
function indicesToSpans(indices: readonly number[]): RawSpan[] {
  const spans: RawSpan[] = [];
  for (const idx of indices) {
    const last = spans[spans.length - 1];
    if (last && idx === last.end) {
      last.end = idx + 1;
    } else {
      spans.push({ start: idx, end: idx + 1 });
    }
  }
  return spans;
}

/** clean koordinatlarındaki span'i orijinal metin koordinatlarına eşler. */
function remapSpanToOriginal(
  span: RawSpan,
  indexMap: readonly number[]
): RawSpan | null {
  const first = indexMap[span.start];
  const lastChar = indexMap[span.end - 1];
  if (first === undefined || lastChar === undefined) {
    return null;
  }
  return { start: first, end: lastChar + 1 };
}

// --- İkinci eşleme geçişi: leetspeak + ayrık (araya boşluklu) harf normalizasyonu ---
// 'Hesab1n1z ... $ifren1z1 g1r1n' ve 'Ş i f r e n i z i' gibi yazımlar, eşleştirme
// için katlanmış metnin NORMALİZE bir kopyası üzerinde yakalanır. Yerleşimler
// (span) indexMap ile orijinal metne geri eşlenir; eşleme yapılamayan konumlarda
// span düşer ve sinyal span'siz kalır. Saf sayılar (tckn, teslim kodu, tutar)
// hiçbir koşulda değiştirilmez: rakam→harf dönüşümü yalnızca harf VE rakam
// karışık içeren kelime parçalarına uygulanır.
const LEET_CHAR_MAP: ReadonlyMap<string, string> = new Map<string, string>([
  ['1', 'i'],
  ['3', 'e'],
  ['4', 'a'],
  ['0', 'o'],
  ['$', 's'],
  ['@', 'a'],
]);

const WORD_CHUNK_RE = /[a-z0-9$@]/;
const SINGLE_CHAR_RUN_MIN = 3; // en az bu kadar tek harfli token arka arkaya gelirse birleştir

interface NormalizedMatch {
  text: string;
  indexMap: number[]; // normalize edilmiş karakter -> orijinal indeks (-1: eklenen boşluk)
}

// Tek harfli adı olan ve gerçekten kullanılan kısa adresler (x.com, t.me, g.co).
const SHORT_DOMAIN_SUFFIXES: ReadonlySet<string> = new Set(['com', 'co', 'me', 'net', 'org', 'gg', 'ly', 'io', 'cc']);

function looksLikeAddress(token: string): boolean {
  if (/:\/\/|@|^www\./.test(token)) return true;
  const { isIcann, publicSuffix, domainWithoutSuffix } = parse(token.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ''));
  if (!isIcann || !domainWithoutSuffix) return false;
  return domainWithoutSuffix.length > 1 || SHORT_DOMAIN_SUFFIXES.has(publicSuffix ?? '');
}

/** "ş.ifre", "şif_re", "ş-i-f-r-e": kelimeyi bölmek için konan ayraçların konumları. */
function splitterPositions(token: string): ReadonlySet<number> {
  const out = new Set<number>();
  if (!/[a-z][.,·•*_|~-][a-z]/.test(token) || looksLikeAddress(token)) return out;
  const spelledOut = /(?:^|[^a-z])(?:[a-z]-){3,}/.test(token);
  for (let i = 1; i < token.length - 1; i++) {
    const ch = token.charAt(i);
    if (!('.,·•*_|~'.includes(ch) || (ch === '-' && spelledOut))) continue;
    if (/[a-z]/.test(token.charAt(i - 1)) && /[a-z]/.test(token.charAt(i + 1))) out.add(i);
  }
  return out;
}

function buildNormalizedMatchText(folded: string): NormalizedMatch {
  // 1) Leet geçişi (1:1 karakter dönüşümü, harflerin ve rakamların karıştığı parçalarda)
  let leeted = '';
  const leetMap: number[] = [];
  let i = 0;
  while (i < folded.length) {
    if (WORD_CHUNK_RE.test(folded.charAt(i))) {
      let j = i;
      while (j < folded.length && WORD_CHUNK_RE.test(folded.charAt(j))) j++;
      const chunk = folded.slice(i, j);
      const hasLetter = /[a-z]/.test(chunk);
      const hasDigit = /\d/.test(chunk);
      for (let k = 0; k < chunk.length; k++) {
        const ch = chunk.charAt(k);
        leeted += hasLetter && hasDigit ? (LEET_CHAR_MAP.get(ch) ?? ch) : ch;
        leetMap.push(i + k);
      }
      i = j;
    } else {
      leeted += folded.charAt(i);
      leetMap.push(i);
      i++;
    }
  }

  // 2) Ayrık harf geçişi: tek harf + boşluk dizilerini birleştir, boşluk dizilerini
  //    tek boşluğa indir (regex'ler \s+ kullandığından anlam korunur).
  interface Token {
    text: string;
    start: number;
  }
  const tokens: Token[] = [];
  for (let p = 0; p < leeted.length; ) {
    if (/\s/.test(leeted.charAt(p))) {
      p++;
      continue;
    }
    let q = p;
    while (q < leeted.length && !/\s/.test(leeted.charAt(q))) q++;
    tokens.push({ text: leeted.slice(p, q), start: p });
    p = q;
  }

  let out = '';
  const indexMap: number[] = [];
  const pushChar = (ch: string, mappedIndex: number): void => {
    out += ch;
    indexMap.push(mappedIndex);
  };
  const pushGap = (): void => {
    if (out.length > 0 && out.charAt(out.length - 1) !== ' ') {
      pushChar(' ', -1);
    }
  };

  let t = 0;
  while (t < tokens.length) {
    const token = tokens[t] as Token;
    if (token.text.length === 1) {
      // Tek harfli token dizisi: ardışık TEK boşlukla ayrılmış tek harfler
      // birleştirilir (komşu token tam 2 karakter sonra başlar: harf + boşluk).
      let runEnd = t;
      while (
        runEnd + 1 < tokens.length &&
        (tokens[runEnd] as Token).text.length === 1 &&
        (tokens[runEnd + 1] as Token).text.length === 1 &&
        (tokens[runEnd + 1] as Token).start === (tokens[runEnd] as Token).start + 2
      ) {
        runEnd++;
      }
      const runLength = runEnd - t + 1;
      if (runLength >= SINGLE_CHAR_RUN_MIN) {
        for (let r = t; r <= runEnd; r++) {
          const runToken = tokens[r] as Token;
          pushChar(runToken.text.charAt(0), leetMap[runToken.start] ?? -1);
        }
        t = runEnd + 1;
        pushGap();
        continue;
      }
    }
    pushGap();
    const splitters = splitterPositions(token.text);
    for (let k = 0; k < token.text.length; k++) {
      if (splitters.has(k)) continue;
      pushChar(token.text.charAt(k), leetMap[token.start + k] ?? -1);
    }
    t++;
  }

  return { text: out, indexMap };
}

function mapSpanBack(
  indexMap: readonly number[],
  start: number,
  end: number
): RawSpan | null {
  let first = -1;
  let last = -1;
  for (let i = Math.max(0, start); i < end && i < indexMap.length; i++) {
    const mapped = indexMap[i] ?? -1;
    if (mapped >= 0) {
      if (first < 0) first = mapped;
      last = mapped + 1;
    }
  }
  if (first < 0 || last <= first) return null;
  return { start: first, end: last };
}

function severityFromWeight(weight: number): Severity {
  if (weight >= 0.7) return 'high';
  if (weight >= 0.45) return 'medium';
  if (weight >= 0.2) return 'low';
  return 'info';
}

function collectRegexSpans(folded: string, patterns: readonly RegExp[]): RawSpan[] {
  const spans: RawSpan[] = [];
  for (const pattern of patterns) {
    const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
    const re = new RegExp(pattern.source, flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(folded)) !== null) {
      const matched = m[0];
      if (matched.length === 0) {
        re.lastIndex++;
        continue;
      }
      spans.push({ start: m.index, end: m.index + matched.length });
    }
  }
  return spans;
}

function mergeAndBuildSpans(rawSpans: readonly RawSpan[], original: string): TextSpan[] {
  if (rawSpans.length === 0) return [];

  const sorted = [...rawSpans].sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return b.end - b.start - (a.end - a.start);
  });

  const merged: RawSpan[] = [];
  for (const current of sorted) {
    const prev = merged[merged.length - 1];
    if (prev && current.start < prev.end) {
      if (current.end > prev.end) {
        prev.end = current.end;
      }
    } else {
      merged.push({ start: current.start, end: current.end });
    }
  }

  return merged.slice(0, MAX_SPANS).map((s) => ({
    start: s.start,
    end: s.end,
    text: original.slice(s.start, s.end),
  }));
}


export { foldForMatch, stripInvisibleChars, indicesToSpans, remapSpanToOriginal, buildNormalizedMatchText, mapSpanBack, severityFromWeight, collectRegexSpans, mergeAndBuildSpans };
