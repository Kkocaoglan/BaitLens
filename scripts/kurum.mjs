// Resmi adres denetimi: listedeki alan adları hâlâ kurumlara mı ait? Süresi dolup
// satılığa çıkan bir adres "resmi" sayılmaya devam etmesin (22.12.2026'da
// pegasus.com böyle bulundu). Ağa çıkar; CI'da değil, elle ve ara sıra çalıştırılır.
//
//   npm run kurum
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';
import { getDomain } from 'tldts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cache = path.join(root, 'node_modules/.cache');
await mkdir(cache, { recursive: true });
const tmp = await mkdtemp(path.join(cache, 'kurum-'));

async function load(file) {
  const bundle = await rolldown({
    input: path.join(root, file),
    platform: 'node',
    plugins: [
      {
        name: 'kurum-resolve',
        resolveId(id, importer) {
          return id.startsWith('@/') ? this.resolve(path.join(root, id.slice(2)), importer, { skipSelf: true }) : null;
        },
      },
    ],
  });
  const out = path.join(tmp, `${path.basename(file, '.ts')}.mjs`);
  await bundle.write({ file: out, format: 'esm', codeSplitting: false });
  await bundle.close();
  return import(pathToFileURL(out).href);
}

const FOR_SALE = /domain (?:is|may be) for sale|buy this domain|satılık alan adı|domain broker|sedoparking|parkingcrew|hugedomains|afternic/i;

async function visit(domain) {
  for (const url of [`https://www.${domain}/`, `https://${domain}/`]) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(9000), headers: { 'user-agent': 'Mozilla/5.0' } });
      const html = (await res.text()).slice(0, 400000);
      return { host: getDomain(res.url) ?? '', sale: FOR_SALE.test(html), status: res.status };
    } catch {
      // Diğer yazım denenir.
    }
  }
  return undefined;
}

try {
  const { BRANDS } = await load('lib/data/brands.ts');
  const { BRAND_RELATED_DOMAINS } = await load('lib/data/knownGood.ts');
  const queue = BRANDS.flatMap((b) => {
    const own = new Set([...b.officialDomains, ...(BRAND_RELATED_DOMAINS[b.id] ?? [])].map((d) => getDomain(d) ?? d));
    return [...own].map((domain) => ({ brand: b.name, domain, own }));
  });
  const total = queue.length;
  const sale = [];
  const moved = [];
  const silent = [];
  await Promise.all(
    Array.from({ length: 16 }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const seen = await visit(job.domain);
        const line = `${job.domain} (${job.brand})`;
        if (!seen) silent.push(line);
        else if (seen.sale) sale.push(line);
        else if (seen.host && !job.own.has(seen.host)) moved.push(`${line} → ${seen.host}`);
      }
    })
  );
  const print = (title, lines) => console.log(`${title}: ${lines.length}${lines.map((l) => `\n  ${l}`).join('')}`);
  console.log(`${total} adres denendi\n`);
  print('SATILIK GÖRÜNEN (listeden çıkarın)', sale);
  print('BAŞKA SİTEYE GİDEN (elle bakın)', moved);
  print('Yanıt vermeyen (site engelliyor olabilir)', silent);
  process.exitCode = sale.length ? 1 : 0;
} finally {
  await rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
