// Bağımsız Türkçe e-posta setiyle ölçüm (tests/eval/bagimsiz/*.jsonl).
//
//   npm run bagimsiz                 yalnız toplamlar
//   npm run bagimsiz -- --goster     yanlış sonuçları da listeler
//   npm run bagimsiz -- veri/kor-set henüz yayımlanmamış, kimsenin bakmadığı bir klasör
//
// Bu set kural yazarken kullanılmaz. --goster ile bakılan bir dosya artık bağımsız
// değildir: klasördeki README'ye not düşülür ve yerine yeni dosya yazılır.
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const show = process.argv.includes('--goster');
const dir = path.resolve(root, process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'tests/eval/bagimsiz');

async function loadEngine() {
  const cache = path.join(root, 'node_modules/.cache');
  await mkdir(cache, { recursive: true });
  const tmp = await mkdtemp(path.join(cache, 'bagimsiz-'));
  try {
    const bundle = await rolldown({
      input: path.join(root, 'extension/src/engine.ts'),
      platform: 'node',
      plugins: [
        {
          name: 'bagimsiz-resolve',
          resolveId(id, importer) {
            if (id === '@/lib/ai/gemini') return path.join(root, 'extension/src/shims/gemini-server.ts');
            return id.startsWith('@/') ? this.resolve(path.join(root, id.slice(2)), importer, { skipSelf: true }) : null;
          },
        },
      ],
    });
    const file = path.join(tmp, 'engine.mjs');
    await bundle.write({ file, format: 'esm', codeSplitting: false });
    await bundle.close();
    return await import(pathToFileURL(file).href);
  } finally {
    await rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

const { analyzeMail } = await loadEngine();
globalThis.fetch = () => {
  throw new Error('bağımsız ölçüm ağa çıkmaz');
};
const settings = {
  aiProvider: 'off', geminiApiKey: '', geminiModel: '', usomLookup: false, clickGuard: true,
  guardCaution: false, compactLow: true, trustedDomains: [], lang: 'tr',
};

const interval = (hit, n) => {
  const z = 1.96;
  const p = hit / n;
  const mid = (p + z ** 2 / (2 * n)) / (1 + z ** 2 / n);
  const half = (z * Math.sqrt((p * (1 - p)) / n + z ** 2 / (4 * n ** 2))) / (1 + z ** 2 / n);
  return `%${(100 * p).toFixed(0)} (%95 aralık %${(100 * Math.max(0, mid - half)).toFixed(0)}–${(100 * Math.min(1, mid + half)).toFixed(0)})`;
};
const line = (name, rows, hit) => rows.length && console.log(`  ${name}: ${rows.filter(hit).length}/${rows.length} = ${interval(rows.filter(hit).length, rows.length)}`);

for (const name of (await readdir(dir)).filter((n) => n.endsWith('.jsonl')).sort()) {
  const rows = [];
  for (const text of (await readFile(path.join(dir, name), 'utf8')).split(/\r?\n/).filter(Boolean)) {
    const c = JSON.parse(text);
    const v = await analyzeMail({ from: c.from, subject: c.subject, body: c.body, links: c.links }, settings);
    rows.push({ ...c, alarm: v.displayBand !== 'low', high: v.displayBand === 'high', score: v.report.riskScore });
  }
  const traps = rows.filter((r) => r.label === 'tuzak');
  const real = rows.filter((r) => r.label === 'mesru');
  console.log(name);
  line('yakalanan tuzak', traps, (r) => r.alarm);
  for (const level of ['kolay', 'orta', 'zor']) line(`  ${level}`, traps.filter((r) => r.zorluk === level), (r) => r.alarm);
  line('  bağlantısız', traps.filter((r) => !r.links.length), (r) => r.alarm);
  line('meşru iletide uyarı', real, (r) => r.alarm);
  line('meşru iletide yüksek risk', real, (r) => r.high);
  if (show) for (const r of rows.filter((x) => x.alarm !== (x.label === 'tuzak'))) console.log(`    ${r.id} ${r.label} ${r.score} ${r.konu_alani}: ${r.subject}`);
}
