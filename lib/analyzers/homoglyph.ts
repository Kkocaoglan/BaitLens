// lib/analyzers/homoglyph.ts
import { domainToASCII, domainToUnicode } from './idn';
import type { ConfusableChar, ConfusableReport } from '@/lib/types';

const CONFUSABLE_CHAR_MAP: ReadonlyMap<string, string> = new Map<string, string>([
  // Turkish
  ['\u0131', 'i'], // ı
  ['\u0130', 'i'], // İ
  ['\u015f', 's'], // ş
  ['\u011f', 'g'], // ğ
  ['\u00e7', 'c'], // ç
  ['\u00f6', 'o'], // ö
  ['\u00fc', 'u'], // ü

  // Cyrillic lookalikes (a e o p c y x i j s h k m t b and common variants)
  ['\u0430', 'a'], // а
  ['\u04d9', 'a'], // ә
  ['\u04d5', 'ae'], // ӕ
  ['\u0432', 'b'], // в
  ['\u044c', 'b'], // ь
  ['\u0441', 'c'], // с
  ['\u04ab', 'c'], // ҫ
  ['\u0501', 'd'], // ԁ
  ['\u0435', 'e'], // е
  ['\u0451', 'e'], // ё
  ['\u0454', 'e'], // є
  ['\u0493', 'f'], // ғ
  ['\u04bb', 'h'], // һ
  ['\u043d', 'h'], // н
  ['\u0456', 'i'], // і
  ['\u0457', 'i'], // ї
  ['\u04cf', 'l'], // ӏ (palochka lowercase)
  ['\u04c0', 'l'], // Ӏ (palochka uppercase)
  ['\u0458', 'j'], // ј
  ['\u043a', 'k'], // к
  ['\u049b', 'k'], // қ
  ['\u043c', 'm'], // м
  ['\u043f', 'n'], // п
  ['\u043e', 'o'], // о
  ['\u04e9', 'o'], // ө
  ['\u0440', 'p'], // р
  ['\u051b', 'q'], // ԛ
  ['\u0433', 'r'], // г
  ['\u0455', 's'], // ѕ
  ['\u0442', 't'], // т
  ['\u0443', 'y'], // у
  ['\u04af', 'y'], // ү
  ['\u0475', 'v'], // ѵ
  ['\u051d', 'w'], // ԝ
  ['\u0445', 'x'], // х

  // Greek lookalikes
  ['\u03b1', 'a'], // α
  ['\u03b2', 'b'], // β
  ['\u03b3', 'y'], // γ
  ['\u03b5', 'e'], // ε
  ['\u03b6', 'z'], // ζ
  ['\u03b7', 'n'], // η
  ['\u03b9', 'i'], // ι
  ['\u03ba', 'k'], // κ
  ['\u03bc', 'm'], // μ
  ['\u03bd', 'v'], // ν
  ['\u03bf', 'o'], // ο
  ['\u03c1', 'p'], // ρ
  ['\u03f2', 'c'], // ϲ (lunate sigma)
  ['\u03c2', 'c'], // ς (final sigma)
  ['\u03c4', 't'], // τ
  ['\u03c5', 'u'], // υ
  ['\u03c7', 'x'], // χ
  ['\u03c9', 'w'], // ω

  // Latin / IPA / Armenian / Misc lookalikes
  // QA2 (Q14): Türkçe olmayan Latin aksanlı harfler (í ì ï ñ gibi) — görsel
  // aldatma amaçlı alan adı yazımlarında kullanılır ('garantíbbva.com.tr');
  // confusables listesinde 'Latin-accented' alfabesiyle gösterilir (UI: Latin
  // (aksanlı)). Türkçe harfler (ç ğ ı İ ö ş ü) bu gruba girmez; onlar
  // Turkish-Latin-ext olarak muaf tutulur.
  ['á', 'a'],
  ['à', 'a'],
  ['â', 'a'],
  ['ã', 'a'],
  ['ä', 'a'],
  ['å', 'a'],
  ['é', 'e'],
  ['è', 'e'],
  ['ê', 'e'],
  ['ë', 'e'],
  ['í', 'i'],
  ['ì', 'i'],
  ['î', 'i'],
  ['ï', 'i'],
  ['ñ', 'n'],
  ['ó', 'o'],
  ['ò', 'o'],
  ['ô', 'o'],
  ['õ', 'o'],
  ['ú', 'u'],
  ['ù', 'u'],
  ['û', 'u'],
  ['\u0237', 'j'], // ȷ (dotless j)
  ['\u0142', 'l'], // ł
  ['\u00f8', 'o'], // ø
  ['\u00df', 'ss'], // ß
  ['\u00e6', 'ae'], // æ
  ['\u0153', 'oe'], // œ
  ['\u0251', 'a'], // ɑ
  ['\u0261', 'g'], // ɡ
  ['\u0269', 'i'], // ɩ
  ['\u028b', 'v'], // ʋ
  ['\u028f', 'y'], // ʏ
  ['\u1d00', 'a'], // ᴀ
  ['\u1d04', 'c'], // ᴄ
  ['\u1d07', 'e'], // ᴇ
  ['\u1d0a', 'j'], // ᴊ
  ['\u1d0b', 'k'], // ᴋ
  ['\u1d0d', 'm'], // ᴍ
  ['\u1d0f', 'o'], // ᴏ
  ['\u1d18', 'p'], // ᴘ
  ['\u1d1b', 't'], // ᴛ
  ['\u1d1c', 'u'], // ᴜ
  ['\u1d20', 'v'], // ᴠ
  ['\u1d21', 'w'], // ᴡ
  ['\u1d22', 'z'], // ᴢ
  ['\u0570', 'h'], // հ
  ['\u0578', 'n'], // ո
  ['\u057d', 'u'], // ս
  ['\u0585', 'o'], // օ

  // Cherokee lookalikes (F17): UTS #39 confusables'taki en yayg\u0131n \u00c7eroki \u2192 Latin
  // e\u015flemelerinin se\u00e7kisi (glyph benzerli\u011fine g\u00f6re). \u00c7eroki harfleri ASCII Latin
  // harfleriyle neredeyse birebir ayn\u0131 \u00e7izime sahiptir; \u13aa\u13a5\u13a2 gibi etiketler
  // skeleton \u00fczerinden marka taklidine d\u00f6n\u00fc\u015febilir.
  // Anahtarlar k\u00fc\u00e7\u00fck \u00c7eroki bi\u00e7imidir (U+AB70\u2013U+ABFF): toLowerCase, b\u00fcy\u00fck \u00c7eroki
  // (U+13A0\u2013U+13FF) harflerini bu aral\u0131\u011fa indirger.
  ['\uab7a', 'a'], // \u13aa (U+13AA) \u2192 A
  ['\uab75', 'v'], // \u13a5 (U+13A5) \u2192 V
  ['\uab72', 't'], // \u13a2 (U+13A2) \u2192 T
  ['\uab83', 'l'], // \u13b3 (U+13B3) \u2192 L
  ['\uab8b', 'w'], // \u13bb (U+13BB) \u2192 W
  ['\uabaf', 'c'], // \u13df (U+13DF) \u2192 C
  ['\uabaa', 'd'], // \u13da (U+13DA) \u2192 D
  ['\uabae', 'l'], // \u13de (U+13DE) \u2192 L
  ['\uabb2', 'p'], // \u13e2 (U+13E2) \u2192 P
  ['\uabb6', 'k'], // \u13e6 (U+13E6) \u2192 K
  ['\uab7c', 'e'], // \u13ac (U+13AC) \u2192 E
  ['\uab84', 'c'], // \u13b4 (U+13B4) \u2192 C
  ['\uab96', 'b'], // \u13c6 (U+13C6) \u2192 B
  ['\uabc4', 'b'], // \u13f4 (U+13F4) \u2192 B
  ['\uab9c', 's'], // \u13cc (U+13CC) \u2192 S
  ['\uabb9', 'w'], // \u13e9 (U+13E9) \u2192 W
  ['\uabbf', 'y'], // \u13ef (U+13EF) \u2192 Y
  ['\uab91', 'n'], // \u13c1 (U+13C1) \u2192 N
  ['\uaba2', 'r'], // \u13d2 (U+13D2) \u2192 R
  ['\uab77', 'k'], // \u13a7 (U+13A7) \u2192 K

  // Unicode hyphens to ASCII hyphen
  ['\u2010', '-'],
  ['\u2011', '-'],
  ['\u2012', '-'],
  ['\u2013', '-'],
  ['\u2014', '-'],
  ['\u2212', '-'],
]);

const FOREIGN_SCRIPT_RE = /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Cherokee}]/u;

/**
 * Metindeki Latin görünümlü yabancı harfleri (Kiril "а", Yunan "ο") Latin
 * karşılığına çevirir. Uzunluk değişmez, konumlar aynı kalır. Gerçek Rusça ya da
 * Yunanca sözcüğe dokunulmaz: sözcükte Latin harf olmalı ya da Latin ağırlıklı
 * metinde sözcüğün TÜM harfleri benzer görünmelidir.
 */
export function latinizeLookalikes(text: string): {
  text: string;
  /** Latin ve yabancı harfleri karıştıran sözcükler: yalnız gizleme amacıyla görülür. */
  mixedWords: { start: number; end: number }[];
} {
  const mixedWords: { start: number; end: number }[] = [];
  if (!FOREIGN_SCRIPT_RE.test(text)) return { text, mixedWords };
  const latinCount = text.match(/\p{Script=Latin}/gu)?.length ?? 0;
  const mostlyLatin = latinCount * 2 > (text.match(/\p{L}/gu)?.length ?? 0);

  const lookalike = (ch: string): string | undefined => {
    if (!FOREIGN_SCRIPT_RE.test(ch)) return undefined;
    const mapped = CONFUSABLE_CHAR_MAP.get(ch.toLowerCase());
    return mapped?.length === 1 && ch.length === 1 ? mapped : undefined;
  };
  const out = text.replace(/\p{L}{2,}/gu, (word, start: number) => {
    const foreign = [...word].filter((ch) => FOREIGN_SCRIPT_RE.test(ch));
    if (foreign.length === 0) return word;
    const mixed = foreign.length < [...word].length;
    if (!mixed && !(mostlyLatin && foreign.every((ch) => lookalike(ch)))) return word;
    // "μm" gibi birimler gizleme değildir.
    if (mixed && word.length < 3) return word;
    const replaced = [...word].map((ch) => lookalike(ch) ?? ch).join('');
    if (mixed && replaced !== word) mixedWords.push({ start, end: start + word.length });
    return replaced;
  });
  return { text: out, mixedWords };
}

const DIGIT_SWAP_MAP: ReadonlyMap<string, string> = new Map<string, string>([
  ['0', 'o'],
  ['1', 'l'],
  ['3', 'e'],
  ['5', 's'],
]);

function decodePunycodeLabels(input: string): string {
  return input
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

export function toSkeleton(input: string): string {
  if (!input) return '';

  const decoded = decodePunycodeLabels(input);
  const folded = decoded
    .replace(/\u0130/g, 'i')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');

  let mappedChars = '';
  for (const ch of folded) {
    mappedChars += CONFUSABLE_CHAR_MAP.get(ch) ?? ch;
  }

  const multiCharReplaced = mappedChars
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')
    .replace(/cl/g, 'd');

  let result = '';
  for (const ch of multiCharReplaced) {
    result += DIGIT_SWAP_MAP.get(ch) ?? ch;
  }

  return result;
}

export function hasNonAscii(host: string): boolean {
  for (let i = 0; i < host.length; i++) {
    if (host.charCodeAt(i) > 127) {
      return true;
    }
  }
  return false;
}

// ---- Küçük kriz P-K4: homoglif / punycode raporu ----

// Türkçe Latin genişletme karakterleri: meşru IDN'in parçasıdır, tek başına
// şüpheli DEĞİLDİR (mixed-script tespitinde Latin ailesiyle birlikte sayılır).
const TURKISH_CHARS: ReadonlySet<string> = new Set([
  'ç', // ç
  'Ç', // Ç
  'ğ', // ğ
  'Ğ', // Ğ
  'ı', // ı
  'İ', // İ
  'ö', // ö
  'Ö', // Ö
  'ş', // ş
  'Ş', // Ş
  'ü', // ü
  'Ü', // Ü
  // U+0307 (combining dot above): UTS#46, büyük İ'yi 'i + U+0307' bozunumuna
  // çevirir (ör. İstanbulkart → i̇stanbulkart). Bu artık karakter Türkçe kökenli
  // bir yazım parçasıdır; tek başına karıştırılabilir alfabe sayılmaz (F6).
  '̇',
]);

// QA2 (Q14): Türkçe olmayan Latin aksanlı harfler — ayrı alfabe adıyla
// ('Latin-accented'; UI: 'Latin (aksanlı)') raporlanır; Türkçe IDN harfleriyle
// karışmaz.
const LATIN_ACCENTED_CHARS: ReadonlySet<string> = new Set([
  'á', 'à', 'â', 'ã', 'ä', 'å',
  'é', 'è', 'ê', 'ë',
  'í', 'ì', 'î', 'ï',
  'ñ',
  'ó', 'ò', 'ô', 'õ',
  'ú', 'ù', 'û',
]);

// Alfabe tespiti: Unicode blok aralıklarıyla (yalnızca harf aralıkları).
function scriptOfChar(ch: string): string {
  const code = ch.codePointAt(0) ?? 0;
  if (TURKISH_CHARS.has(ch)) return 'Turkish-Latin-ext';
  if (LATIN_ACCENTED_CHARS.has(ch)) return 'Latin-accented';
  if ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)) return 'Latin';
  // Latin-1 Supplement (ç hariç Türkçe olanlar ayrı işaretlenir) + Latin Extended-A/B
  if ((code >= 0xc0 && code <= 0xff) || (code >= 0x100 && code <= 0x24f)) return 'Latin';
  if ((code >= 0x370 && code <= 0x3ff) || (code >= 0x1f00 && code <= 0x1fff)) return 'Greek';
  if (
    (code >= 0x400 && code <= 0x52f) ||
    (code >= 0x2de0 && code <= 0x2dff) ||
    (code >= 0xa640 && code <= 0xa69f)
  ) {
    return 'Cyrillic';
  }
  if (code >= 0x530 && code <= 0x58f) return 'Armenian';
  if ((code >= 0x13a0 && code <= 0x13ff) || (code >= 0xab70 && code <= 0xabff)) return 'Cherokee';
  return 'Other';
}

function codePointLabel(ch: string): string {
  const cp = ch.codePointAt(0) ?? 0;
  return `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
}

const LATIN_FAMILY: ReadonlySet<string> = new Set(['Latin', 'Turkish-Latin-ext', 'Latin-accented']);
const SUSPICIOUS_SCRIPTS: ReadonlySet<string> = new Set([
  'Cyrillic',
  'Greek',
  'Armenian',
  'Cherokee',
]);

// Host'taki ASCII dışı karakterlerin TÜMÜ Türkçe Latin harfleriyse (meşru
// Türkçe IDN, ör. türkiye.gov.tr) true döner; diğer aksanlı Latin harfleri
// (ör. í) görsel aldatma amaçlı olabileceğinden false döner.
// NFC normalizasyonu ile İ → i + U+0307 gibi bozunumlu biçimler (F6) Türkçe
// kümesindeki karakterlerle tutarlı biçimde değerlendirilir.
export function isTurkishOnlyIdn(unicodeHost: string): boolean {
  for (const ch of unicodeHost.normalize('NFC')) {
    if (ch.charCodeAt(0) > 127 && !TURKISH_CHARS.has(ch)) {
      return false;
    }
  }
  return true;
}

// Rakam/rn-vv-cl ikamesi tespiti: iskelet değişimi yalnızca Türkçe aksanlardan
// mı geliyor, yoksa gerçek taklit ikamesi mi var? Türkçe aksanlar (ç ğ ı İ ö ş ü)
// meşru IDN parçasıdır ve ikame SAYILMAZ; rakam (0→o, 1→l, 3→e, 5→s) veya
// rn→m / vv→w / cl→d birleşmeleri ise taklit işaretidir. Karıştırılabilir alfabe
// karakterleri (Kiril/Yunan/Ermeni vb.) analyzeConfusables'in confusables
// listesinde ayrıca raporlanır; bu fonksiyon onları kapsamaz.
export function hasSubstitutionSkeletonChange(decodedLabel: string): boolean {
  if (!decodedLabel) return false;
  const folded = decodedLabel
    .replace(/İ/g, 'i')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ı/g, 'i');
  const collapsed = folded
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')
    .replace(/cl/g, 'd');
  if (collapsed !== folded) return true;
  for (const ch of folded) {
    if (DIGIT_SWAP_MAP.has(ch)) return true;
  }
  return false;
}

function toAsciiHost(host: string): string {
  const whole = domainToASCII(host);
  if (whole && whole.length > 0) return whole;
  return host
    .split('.')
    .map((label) => {
      const ascii = domainToASCII(label);
      return ascii && ascii.length > 0 ? ascii : label;
    })
    .join('.');
}

export function analyzeConfusables(host: string): ConfusableReport {
  // NFC (F6): diğer denetimlerden önce bozunumlu biçimler (ör. UTS#46'nın
  // İ → i + U+0307 dönüşümü) bileşik/kararlı biçime getirilir.
  const normalized = host
    .trim()
    .normalize('NFC')
    .toLowerCase()
    .replace(/\.+$/, '');
  if (!normalized) {
    return {
      unicodeHost: '',
      asciiHost: '',
      isPunycode: false,
      scripts: [],
      mixedScript: false,
      confusables: [],
      skeleton: '',
    };
  }

  const unicodeHost = decodePunycodeLabels(normalized);
  const asciiHost = toAsciiHost(normalized);
  const isPunycode = asciiHost.includes('xn--') || hasNonAscii(unicodeHost);

  const scripts: string[] = [];
  const confusables: ConfusableChar[] = [];
  let mixedScript = false;
  // QA2 (Q14): tüm ASCII dışı karakterler tek alfabeli Yunan ya da Kiril ise
  // (meşru yerel IDN, ör. ελλάδα.gr / яндекс.рф) karakterler 'bilgi' olarak
  // gösterilir. Marka eşleşmesi varsa url.ts bu bayrağı false yapar.
  const nonAsciiScripts = new Set<string>();

  let charIndex = 0;
  let labelStart = 0;
  for (const label of unicodeHost.split('.')) {
    const scriptsInLabel = new Set<string>();
    for (const ch of label) {
      const script = scriptOfChar(ch);
      if (script !== 'Other') {
        scriptsInLabel.add(script);
      }
      if (ch.charCodeAt(0) > 127 && script !== 'Other') {
        nonAsciiScripts.add(script);
      }
      const mapped = CONFUSABLE_CHAR_MAP.get(ch);
      // Türkçe karakterler meşru IDN harfleridir; şüpheli listesine girmez.
      if (mapped !== undefined && script !== 'Turkish-Latin-ext' && script !== 'Other') {
        confusables.push({
          char: ch,
          codePoint: codePointLabel(ch),
          script,
          looksLike: mapped,
          index: labelStart + charIndex,
        });
      }
      charIndex += ch.length;
    }

    const hasLatinFamily = Array.from(scriptsInLabel).some((s) => LATIN_FAMILY.has(s));
    const hasOtherScript = Array.from(scriptsInLabel).some((s) => SUSPICIOUS_SCRIPTS.has(s));
    if (hasLatinFamily && hasOtherScript) {
      mixedScript = true;
    }

    for (const script of scriptsInLabel) {
      if (!scripts.includes(script)) {
        scripts.push(script);
      }
    }

    charIndex = 0;
    labelStart += label.length + 1;
  }

  const nonAsciiScriptList = Array.from(nonAsciiScripts);
  const singleScriptLegit =
    nonAsciiScriptList.length === 1 &&
    (nonAsciiScriptList[0] === 'Greek' || nonAsciiScriptList[0] === 'Cyrillic');

  return {
    unicodeHost,
    asciiHost,
    isPunycode,
    scripts,
    mixedScript,
    confusables,
    skeleton: toSkeleton(unicodeHost),
    ...(singleScriptLegit ? { legitSingleScript: true } : {}),
  };
}
