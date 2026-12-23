// İçerik betiği ile motorun ortak, bağımlılıksız yardımcıları. Motoru içe
// aktarmaz; böylece posta sayfasına yüklenen betik küçük kalır.

export const MAX_LINKS = 200;
export const MAX_BODY_CHARS = 40000; // motorun metin sınırının altında: başlık ve bağlantılara yer kalır
const BODY_TAIL_CHARS = 12000;

/** Uzun gövdenin başını ve sonunu tutar; yalnız baştan kesmek sondaki tuzağı gizlerdi. */
export function clampBody(text: string): { body: string; truncated: boolean } {
  if (text.length <= MAX_BODY_CHARS) return { body: text, truncated: false };
  const gap = '\n…\n';
  const head = text.slice(0, MAX_BODY_CHARS - BODY_TAIL_CHARS - gap.length);
  return { body: head + gap + text.slice(-BODY_TAIL_CHARS), truncated: true };
}

/** Başlıktaki metinlerden ilk "Ad <adres>" biçimini seçer. */
export function senderFromTexts(texts: string[]): string | undefined {
  for (const text of texts) {
    const m = /^\s*([^<>:@]{0,120}?)\s*<\s*([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)\s*>\s*$/.exec(text);
    if (m) return `${m[1]} <${m[2]}>`.trim();
  }
  return undefined;
}
