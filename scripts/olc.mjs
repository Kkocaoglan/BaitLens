// Önce/sonra ölçümü: aynı mesajları eski ve yeni motorla inceler, neyin
// değiştiğini listeler. Ağ ve yapay zekâ kapalıdır.
//
//   npm run olc                              commit'lenmemiş değişiklik ↔ HEAD
//   npm run olc -- --base main               main dalına göre
//   npm run olc -- --veri veri/sms.jsonl     kendi mesajlarınız: {"id","label":"phish"|"benign","text"}
//   npm run olc -- --veri kapali.jsonl --yalniz-toplam    tek tek mesaj göstermez
//
// Yeni kaçan mesaj ya da yeni yanlış alarm varsa çıkış kodu 1 olur.
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { rolldown } from 'rolldown';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'HEAD' },
    veri: { type: 'string' },
    'yalniz-toplam': { type: 'boolean', default: false },
  },
});

const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });

/** measure.ts'i, motoru `engineRoot` klasöründen alarak paketler. */
async function load(engineRoot, out) {
  const bundle = await rolldown({
    input: path.join(root, 'tests/eval/measure.ts'),
    platform: 'node',
    plugins: [
      {
        name: 'olc-resolve',
        resolveId(id, importer) {
          if (id === '@/lib/ai/gemini') return path.join(root, 'extension/src/shims/gemini-server.ts');
          if (id.startsWith('@/')) return this.resolve(path.join(engineRoot, id.slice(2)), importer, { skipSelf: true });
          return null;
        },
      },
    ],
  });
  await bundle.write({ file: out, format: 'esm', codeSplitting: false });
  await bundle.close();
  return import(pathToFileURL(out).href);
}

function readCases(text) {
  return text.split(/\r?\n/).filter((l) => l.trim()).map((line, i) => {
    const row = JSON.parse(line);
    if (!['phish', 'benign'].includes(row.label) || typeof row.text !== 'string' || !row.text.trim()) {
      throw new Error(`${args.veri}:${i + 1}: "label" (phish|benign) ve "text" gerekli`);
    }
    return { id: String(row.id ?? i + 1), label: row.label, text: row.text };
  });
}

/** Wilson %95 aralığı: küçük sette tek sayıya güvenilmesin. */
function rate(hit, total) {
  if (!total) return '-';
  const z = 1.96;
  const p = hit / total;
  const mid = (p + (z * z) / (2 * total)) / (1 + (z * z) / total);
  const half = (z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))) / (1 + (z * z) / total);
  const pct = (v) => (100 * v).toFixed(1).replace('.', ',');
  return `${hit}/${total} = %${pct(p)} (%${pct(Math.max(0, mid - half))}–${pct(Math.min(1, mid + half))})`;
}

const flagged = { web: (r) => r.web !== 'low', mail: (r) => r.mail !== 'low', stopped: (r) => r.stopped === true };
const METRICS = [
  ['Yakalama, metin', 'phish', 'web'],
  ['Yakalama, e-posta', 'phish', 'mail'],
  ['Tıklaması durdurulan oltalama', 'phish', 'stopped'],
  ['Yanlış alarm, metin', 'benign', 'web'],
  ['Yanlış alarm, e-posta', 'benign', 'mail'],
  ['Tıklaması durdurulan meşru', 'benign', 'stopped'],
];
const pick = (rows, label, key) => rows.filter((r) => r.label === label && (key !== 'stopped' || r.stopped !== null));

const cache = path.join(root, 'node_modules/.cache');
await mkdir(cache, { recursive: true });
// node_modules altında: eski motorun paketleri de aynı bağımlılıkları bulur.
const tmp = await mkdtemp(path.join(cache, 'olc-'));
let regressions = 0;
try {
  const sha = git('rev-parse', '--short', args.base).trim();
  git('archive', '-o', path.join(tmp, 'eski.tar'), sha, 'lib', 'extension/src');
  execFileSync('tar', ['-xf', 'eski.tar'], { cwd: tmp });

  const [before, after] = await Promise.all([load(tmp, path.join(tmp, 'eski.mjs')), load(root, path.join(tmp, 'yeni.mjs'))]);
  const cases = args.veri ? readCases(await readFile(args.veri, 'utf8')) : after.BUILTIN;
  const old = await before.measure(cases);
  const now = await after.measure(cases);

  console.log(`${cases.length} mesaj · önce: ${sha} · sonra: çalışma klasörü · parantez: %95 aralık\n`);
  for (const [name, label, key] of METRICS) {
    const [a, b] = [pick(old, label, key), pick(now, label, key)];
    console.log(name);
    console.log(`  önce   ${rate(a.filter(flagged[key]).length, a.length)}`);
    console.log(`  sonra  ${rate(b.filter(flagged[key]).length, b.length)}`);
  }

  const changes = { 'YENİ KAÇAN': [], 'YENİ YANLIŞ ALARM': [], 'yeni yakalanan': [], 'düzelen yanlış alarm': [] };
  now.forEach((row, i) => {
    for (const [key, where] of [['web', 'metin'], ['mail', 'e-posta'], ['stopped', 'tıklama']]) {
      const [was, is] = [flagged[key](old[i]), flagged[key](row)];
      if (was === is) continue;
      const kind = row.label === 'phish' ? (is ? 'yeni yakalanan' : 'YENİ KAÇAN') : is ? 'YENİ YANLIŞ ALARM' : 'düzelen yanlış alarm';
      changes[kind].push(`${row.id} (${where})`);
    }
  });
  regressions = changes['YENİ KAÇAN'].length + changes['YENİ YANLIŞ ALARM'].length;
  console.log('');
  for (const [kind, ids] of Object.entries(changes)) {
    console.log(`${kind}: ${ids.length}${ids.length && !args['yalniz-toplam'] ? `\n  ${ids.join('\n  ')}` : ''}`);
  }

  console.log('\nYazım oyunları (metin; yakalama | yanlış alarm)');
  for (const [name, change] of Object.entries(after.VARIANTS)) {
    const varied = cases.map((c) => ({ ...c, text: change(c.text) }));
    const cell = (rows) =>
      ['phish', 'benign'].map((l) => `${pick(rows, l, 'web').filter(flagged.web).length}/${pick(rows, l, 'web').length}`).join(' | ');
    console.log(`  ${name.padEnd(20)} önce ${cell(await before.measure(varied))}   sonra ${cell(await after.measure(varied))}`);
  }
} finally {
  await rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
if (regressions) console.log(`\n${regressions} gerileme var; düzeltin ya da PR'da gerekçesini yazın.`);
process.exitCode = regressions ? 1 : 0;
