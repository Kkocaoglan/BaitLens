// Hata tarayıcı: gerçek mesaj gerektirmeyen dört test, tek komut.
//
//   npm run tara               sayılar ve ilk hatalar
//   npm run tara -- --hepsi    tüm hatalar
//   npm run tara -- --hizli    sözcük taraması olmadan (birkaç saniye)
//
// Sınırı aşan bir sayı varsa çıkış kodu 1 olur.
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

if (!isMainThread) {
  const { wordScan } = await import(workerData.bundle);
  parentPort.postMessage(await wordScan(workerData.words));
} else {
  const { rolldown } = await import('rolldown');
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const show = process.argv.includes('--hepsi') ? Infinity : 4;
  const cache = path.join(root, 'node_modules/.cache');
  await mkdir(cache, { recursive: true });
  const tmp = await mkdtemp(path.join(cache, 'tara-'));
  let broken = 0;

  const pct = (r) => (100 * r.failed) / r.total;
  const print = (name, r, limit) => {
    const bad = limit !== undefined && pct(r) > limit;
    if (bad) broken += 1;
    console.log(`${bad ? 'AŞTI ' : '     '}${name}: ${r.failed}/${r.total}${limit === undefined ? '' : ` (sınır %${limit})`}`);
    r.failures.slice(0, show).forEach((f) => console.log(`         ${f}`));
  };
  const sum = (results) =>
    Object.values(results).reduce((a, r) => ({ failed: a.failed + r.failed, total: a.total + r.total, failures: [] }), {
      failed: 0,
      total: 0,
      failures: [],
    });

  try {
    const bundle = await rolldown({
      input: path.join(root, 'tests/eval/probes.ts'),
      platform: 'node',
      plugins: [
        {
          name: 'tara-resolve',
          resolveId(id, importer) {
            if (id === '@/lib/ai/gemini') return path.join(root, 'extension/src/shims/gemini-server.ts');
            return id.startsWith('@/') ? this.resolve(path.join(root, id.slice(2)), importer, { skipSelf: true }) : null;
          },
        },
      ],
    });
    const file = path.join(tmp, 'probes.mjs');
    await bundle.write({ file, format: 'esm', codeSplitting: false });
    await bundle.close();
    const url = pathToFileURL(file).href;
    const probes = await import(url);

    // Tarama ayrı iş parçacıklarında, diğer testlerle aynı anda yürür.
    let scan;
    if (!process.argv.includes('--hizli')) {
      const sources = ['text', 'financeFraud', 'textSpans'].map((f) => readFile(path.join(root, `lib/analyzers/${f}.ts`), 'utf8'));
      const words = probes.vocabulary((await Promise.all(sources)).join('\n'));
      const n = Math.max(1, Math.min(4, os.availableParallelism() - 1));
      scan = Promise.all(
        Array.from(
          { length: n },
          (_, part) =>
            new Promise((resolve, reject) => {
              const w = new Worker(new URL(import.meta.url), {
                workerData: { bundle: url, words: words.filter((_, i) => i % n === part) },
              });
              w.once('message', resolve);
              w.once('error', reject);
            })
        )
      ).then((parts) => ({
        words: words.length,
        silencers: parts.flatMap((p) => p.silencers),
        triggers: parts.flatMap((p) => p.triggers),
      }));
    }

    console.log('1) Kimlik matrisi (yanlış karar)');
    const listed = await probes.identityMatrix(probes.LISTED_BRANDS);
    print('Kurum listesindekiler, toplam', sum(listed), 5);
    for (const [name, r] of Object.entries(listed)) print(`  ${name}`, r);
    const unlisted = await probes.identityMatrix(probes.UNLISTED_BRANDS);
    // Bilinen eksik: listede olmayan kurumun taklidi. Yalnız izlenir.
    print('Listede olmayanlar, toplam', sum(unlisted));
    for (const [name, r] of Object.entries(unlisted)) print(`  ${name}`, r);

    console.log('\n2) Ek cümleyle kaybolan alarm');
    for (const [name, r] of Object.entries(await probes.additions())) print(name, r, 5);

    console.log('\n3) Maskelemeden sızan sır');
    print('sızıntı', probes.masking(), 0);

    if (scan) {
      const { words, silencers, triggers } = await scan;
      console.log(`\n4) Sözcük taraması (${words} sözcük)`);
      print('kuralı susturan sözcük', { failed: silencers.length, total: words, failures: [silencers.join(', ')] }, 0);
      print('tek başına alarm veren sözcük', { failed: triggers.length, total: words, failures: [triggers.join(', ')] });
    }
  } finally {
    await rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  console.log(broken ? `\n${broken} sınır aşıldı` : '\nTüm sınırların içinde');
  process.exitCode = broken ? 1 : 0;
}
