// Özel hazırlanmış metin incelemeyi kilitlememeli: bant gelmezse uyarı da gelmez.
import { describe, expect, it } from 'vitest';
import { analyzeMail } from '@/extension/src/engine';
import { clampBody, clampFrom, MAX_BODY_CHARS } from '@/extension/src/mail';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';
import { extractVisibleText } from '@/lib/analyzers/landing';
import { maskForAi } from '@/lib/privacy/pii';
import { squeezeRuns } from '@/lib/textLimits';

const run = (body: string, from = 'Ornek <a@ornekuygulama7.com>', subject = 'Bilgi') =>
  analyzeMail({ from, subject, body, links: [] }, { ...DEFAULT_SETTINGS, usomLookup: false });
const fill = (unit: string, n = MAX_BODY_CHARS) => unit.repeat(Math.ceil(n / unit.length)).slice(0, n);
// Yerelde 1 saniyenin altındadır; sınır, yavaş sunucuda oynamasın diye geniş.
const LIMIT_MS = 3000;
const timed = async (job: () => unknown) => {
  const start = performance.now();
  await job();
  return performance.now() - start;
};

describe('yinelenen metin', () => {
  it.each(['1,1.', '1.000,', '1', 'а', 'kart', '%11a', 'www.', 'hesabınız', 'appstore-', 'a@', ' ', '\n', ' \u200b', '%11aaaaaaaaaaaaaaaaaaa'])(
    '%j ile dolu gövde sınırın altında incelenir',
    async (unit) => {
      expect(await timed(() => run(fill(unit)))).toBeLessThan(LIMIT_MS);
    },
    20_000
  );
  it.each(['kod', 'gunde 1', 'Kimden:', '%11a'])('"%s" ardından binlerce boşluk', async (word) => {
    expect(await timed(() => run(`${word}${fill(' ')}x`))).toBeLessThan(LIMIT_MS);
  }, 20_000);
  it('uzun gönderen adı ve konu', async () => {
    expect(await timed(() => run('Merhaba', `${fill(' a ')} <a@ornekuygulama7.com>`, fill('1,1.')))).toBeLessThan(LIMIT_MS);
    expect(await timed(() => run('Merhaba', `x${fill(' ')}x`, fill(' ')))).toBeLessThan(LIMIT_MS);
  }, 20_000);
  it.each(['а', 'а.', '1', '1-', 'a@', 'kod '])('yapay zekâ maskelemesi: %j', async (unit) => {
    expect(await timed(() => maskForAi(fill(unit)))).toBeLessThan(LIMIT_MS);
  }, 20_000);
});

describe('boşluk kısaltma', () => {
  it('sıradan metne dokunmaz', () => {
    const text = 'Merhaba,\n\n  Siparişiniz   hazır.\n\n\nİyi günler';
    expect(squeezeRuns(text)).toBe(text);
  });
  it('satır sonunu ve görünmez karakterin varlığını korur', () => {
    expect(squeezeRuns(`a${' '.repeat(50)}b`)).toBe('a b');
    expect(squeezeRuns(`a${' \n'.repeat(50)}b`)).toBe('a\n\nb');
    expect(squeezeRuns(`şif${'\u200b'.repeat(50)}re`)).toBe('şif\u200bre');
  });
  it('boşlukla incelenmeyen bölüme itilen tuzak görülür', async () => {
    const trap = 'Garanti BBVA hesabınız kapatılacak. Kart numaranızı ve CVV kodunuzu yanıtlayarak gönderin.';
    const body = `Merhaba${'\n '.repeat(20_000)}${trap}${'\n '.repeat(20_000)}İyi günler`;
    expect(clampBody(body).truncated).toBe(false);
    expect((await run(body)).displayBand).not.toBe('low');
  });
  it('bülten önizleme dolgusu işaret değildir, sözcüğü bölen dizi işarettir', async () => {
    const hidden = async (body: string) => (await run(body)).report.signals.some((s) => s.id === 'text.invisible_chars');
    expect(await hidden(`${'\u200c '.repeat(80)}Haftanın yazıları yayımlandı.`)).toBe(false);
    expect(await hidden(`Lütfen şif${'\u200b'.repeat(80)}renizi yenileyin.`)).toBe(true);
  });
  it('uzun görünen ad adresi gizleyemez', () => {
    expect(clampFrom(`${'a'.repeat(5000)} <x@ornek7.com>`)).toMatch(/<x@ornek7\.com>$/);
  });
});

describe('incelenen web sayfası', () => {
  it.each(['<script ', '<!--', '<style>'])('kapanmamış %s blokları', async (unit) => {
    expect(await timed(() => extractVisibleText(fill(unit, 300_000)))).toBeLessThan(LIMIT_MS);
  }, 20_000);
  it('görünmeyen bloklar yazıya karışmaz', () => {
    const html = 'a<script>gizli<!-- </SCRIPT >b<!-- <style> gizli -->c<style>x</style>d<template><b>y</b></template>e<script>açık';
    expect(extractVisibleText(html)).toBe('a b c d e açık');
  });
  it('"<" ile doldurulmuş sayfa sunucuyu kilitlemez, yazısı yine okunur', async () => {
    let text = '';
    expect(await timed(() => { text = extractVisibleText(`<p>Şifrenizi girin</p>${fill('<', 300_000)}`); })).toBeLessThan(LIMIT_MS);
    expect(text).toContain('Şifrenizi girin');
    expect(extractVisibleText('<b>a</b> 1 < 2')).toBe('a 1 < 2');
  }, 20_000);
});
