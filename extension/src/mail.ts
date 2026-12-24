// İçerik betiği ile motorun ortak, bağımlılıksız yardımcıları. Motoru içe
// aktarmaz; böylece posta sayfasına yüklenen betik küçük kalır.

import { squeezeRuns } from '@/lib/textLimits';

export const MAX_LINKS = 200;
export const MAX_BODY_CHARS = 40000; // motorun metin sınırının altında: başlık ve bağlantılara yer kalır
const BODY_TAIL_CHARS = 12000;

// Bülten önizleme dolgusu: gövdenin EN BAŞINDA, ilk görünür karakterden önce en az
// dört kez yinelenen "görünmez karakter + boşluk". Başka yerdeki görünmez karakter
// gizleme işareti sayılmaya devam eder.
const PREVIEW_PADDING_RE = /^\s*(?:[\u00AD\u034F\u200B-\u200D\u2060\uFEFF]+[\s\u00A0]+){4,}/;

/** Uzun gövdenin başını ve sonunu tutar; yalnız baştan kesmek sondaki tuzağı gizlerdi. */
export function clampBody(raw: string): { body: string; truncated: boolean } {
  const text = squeezeRuns(raw.replace(PREVIEW_PADDING_RE, ''));
  if (text.length <= MAX_BODY_CHARS) return { body: text, truncated: false };
  const gap = '\n…\n';
  const head = text.slice(0, MAX_BODY_CHARS - BODY_TAIL_CHARS - gap.length);
  return { body: head + gap + text.slice(-BODY_TAIL_CHARS), truncated: true };
}

const MAX_FROM_CHARS = 600;
const MAX_SUBJECT_CHARS = 1000;

/** Uzun görünen ad kuralları yormasın; adres sonda olduğu için son bölüm hep kalır. */
export function clampFrom(raw: string): string {
  const from = squeezeRuns(raw);
  return from.length <= MAX_FROM_CHARS ? from : `${from.slice(0, 200)} … ${from.slice(-(MAX_FROM_CHARS - 203))}`;
}

export const clampSubject = (raw: string): string => squeezeRuns(raw).slice(0, MAX_SUBJECT_CHARS);

/** Başlıktaki metinlerden ilk "Ad <adres>" biçimini seçer. */
export function senderFromTexts(texts: string[]): string | undefined {
  for (const text of texts) {
    // Ada yazılmış ikinci bir "<adres>" hemen bitişiktir; gerçek adres sondakidir.
    const m = /^\s*([^<>:@]{0,120}?(?:\s*<[^<>:]{1,120}>)?)\s*<\s*([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)\s*>\s*$/.exec(text);
    if (m) return `${m[1]} <${m[2]}>`.trim();
  }
  return undefined;
}
