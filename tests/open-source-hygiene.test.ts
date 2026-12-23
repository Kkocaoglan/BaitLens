// Gizlilik ve dağıtım sözleri: paylaşılan metin sunucuya gitmez, posta dosyası
// repoya girmez, pakette üçüncü taraf lisansları bulunur.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import manifest from '@/app/manifest';
import { analyzeUrl } from '@/lib/analyzers/url';
import { DEFAULT_THRESHOLDS } from '@/lib/config';
import { localizeSignals } from '@/lib/localizeReport';
import { buildTrustBreakdown } from '@/lib/trust';
import { noticesFor, packageDirsOf } from '../scripts/lisans.mjs';

const ORIGIN = 'https://baitlens.example';

function serviceWorker() {
  const handlers: Record<string, (event: unknown) => void> = {};
  const fetch = vi.fn(async () => new Response('ağ'));
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (name: string, fn: (event: unknown) => void) => (handlers[name] = fn),
  };
  vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, fetch, URL, URLSearchParams, Response });
  return async (path: string, init: { method?: string; body?: URLSearchParams } = {}) => {
    let answer: Promise<Response> | undefined;
    const base = new Request(ORIGIN + path, init);
    // 'navigate' kipi Node'da kurulamaz; yalnız okunan alanlar verilir.
    const request = { url: base.url, method: base.method, mode: 'navigate', formData: () => base.formData() };
    handlers.fetch({ request, respondWith: (r: Promise<Response>) => (answer = r) });
    return { response: await answer, fetch };
  };
}

describe('Paylaş → BaitLens', () => {
  const SECRET = 'Kodunuz 482913 & şifreniz #7';

  it('manifest metni adrese yazdırmaz', () => {
    expect(manifest().share_target?.method).toBe('POST');
  });

  it.each([
    ['POST', '/paylas', { method: 'POST', body: new URLSearchParams({ text: SECRET }) }],
    ['eski GET', `/paylas?${new URLSearchParams({ text: SECRET })}`, {}],
  ])('%s: ağa çıkmaz, metni yalnız # sonrasında taşır', async (_ad, path, init) => {
    const { response, fetch } = await serviceWorker()(path, init);
    expect(fetch).not.toHaveBeenCalled();
    expect(response?.status).toBe(303);
    const target = new URL(response?.headers.get('location') ?? '');
    expect(target.pathname + target.search).toBe('/paylas');
    expect(new URLSearchParams(target.hash.slice(1)).get('text')).toBe(SECRET);
  });

  it('diğer sayfalar ve API isteği eskisi gibi', async () => {
    const page = await serviceWorker()('/about');
    expect(page.fetch).toHaveBeenCalledOnce();
    const api = await serviceWorker()('/api/analyze', { method: 'POST', body: new URLSearchParams() });
    expect(api.response).toBeUndefined();
  });
});

it.each(['kutu.mbox', 'alt/klasor/ileti.eml', 'Takeout/Gelen.MBOX', 'veri/x.jsonl'])('%s git tarafından yok sayılır', (file) => {
  expect(execFileSync('git', ['check-ignore', file], { encoding: 'utf8' }).trim()).toBe(file);
});

it('yeniden doğrulanamayan kurum adresi bunu söyler', () => {
  const detail = (url: string) => analyzeUrl(url).signals.find((s) => s.id === 'domain.official')?.detail;
  expect(detail('https://www.amazon.com.tr/')).toContain('yeniden doğrulanamadı');
  expect(detail('https://www.akbank.com/')).not.toContain('doğrulanamadı');
});

it('yeniden doğrulanamayan adres kurum ayrıcalığı almaz, İngilizcesi de bunu söyler', () => {
  const trust = (url: string) =>
    buildTrustBreakdown({
      urls: [analyzeUrl(url)], signals: [], hasMessageText: false, landingFetched: false, imageAnalyzed: false,
      thresholds: DEFAULT_THRESHOLDS, contentAllDomainsOfficial: false,
    }).domain;
  const weak = trust('https://www.amazon.com.tr/');
  const known = trust('https://www.akbank.com/');
  expect(weak.publisherVerified).toBe(false);
  expect(known.publisherVerified).toBe(true);
  expect(weak.score).toBeLessThan(known.score);
  const signals = analyzeUrl('https://www.amazon.com.tr/').signals;
  localizeSignals(signals);
  expect(signals.find((s) => s.id === 'domain.official')?.detail).toContain('could not be re-verified');
});

it('paketlenen kütüphanelerin lisans metni bildirime girer', async () => {
  const dirs = packageDirsOf([`${process.cwd()}/node_modules/tldts/dist/index.js`, `${process.cwd()}/lib/pipeline.ts`]);
  expect(dirs.size).toBe(1);
  expect(await noticesFor(dirs)).toMatch(/tldts [\d.]+ \(MIT\)[\s\S]+Permission is hereby granted/);
});
