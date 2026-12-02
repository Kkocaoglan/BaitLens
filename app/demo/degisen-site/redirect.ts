// app/demo/degisen-site/redirect.ts
// F26 (QA): /demo/degisen-site baslangıç parametresi olmadan açılırsa
// (ör. paylaşılan parametresiz bağlantı) sayfa her zaman "şimdi" başlayan
// bir demo göstermelidir — yoksa süre dolmuş tuzak fazı sabit görünür.
// Saf yardımcılar: sayfa, yönlendirme hedefini buradan üretir.

import { parseDemoParams } from '@/lib/demo/demoPage';

type ParamValue = string | string[] | undefined;

function firstValue(v: ParamValue): string {
  return Array.isArray(v) ? (v[0] ?? '') : (v ?? '');
}

// baslangic parametresi yoksa/boşsa/geçerli bir tam sayı değilse yönlendirme
// gerekir (parseDemoParams bunları sessizce 'now' kabul eder; ancak o zaman
// URL'de taşınabilir bir başlangıç olmaz ve sayfa paylaşılamaz kalır).
export function needsDemoRedirect(baslangicRaw: ParamValue): boolean {
  const raw = firstValue(baslangicRaw).trim();
  if (raw === '') return true;
  const parsed = Number.parseInt(raw, 10);
  return !Number.isFinite(parsed) || String(parsed) !== raw;
}

// Yönlendirme hedefi: mevcut zamanla baslangic + (sınır aralığına çekilmiş) sure.
export function demoRedirectTarget(nowMs: number, sureRaw: ParamValue): string {
  const { sure } = parseDemoParams(undefined, firstValue(sureRaw));
  const params = new URLSearchParams({
    baslangic: String(nowMs),
    sure: String(sure),
  });
  return `/demo/degisen-site?${params.toString()}`;
}
