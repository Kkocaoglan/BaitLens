// Dağıtılan pakete giren üçüncü taraf kodun lisans bildirimleri.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

/** Paketlenen modül yollarından paket klasörleri (@kapsam/ad dahil). */
export function packageDirsOf(moduleIds) {
  const dirs = new Set();
  for (const id of moduleIds) {
    const m = /^(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(id);
    if (m) dirs.add(m[1]);
  }
  return dirs;
}

/** Lisans dosyası olmayan pakette package.json'daki lisans adı ve kaynak yazılır. */
export async function noticesFor(dirs) {
  const parts = [];
  for (const dir of [...dirs].sort()) {
    const pkg = JSON.parse(await readFile(path.join(dir, 'package.json'), 'utf8'));
    const file = (await readdir(dir)).find((n) => /^(?:licen[sc]e|copying)(?:[.-]|$)/i.test(n));
    if (!pkg.license && !file) throw new Error(`${pkg.name}: lisans bulunamadı`);
    const source = typeof pkg.repository === 'string' ? pkg.repository : (pkg.repository?.url ?? pkg.homepage ?? '');
    parts.push([
      `${pkg.name} ${pkg.version} (${pkg.license ?? 'lisans metni aşağıda'})`,
      source,
      '',
      file ? (await readFile(path.join(dir, file), 'utf8')).trim() : 'Pakette ayrı bir lisans metni yok.',
    ].join('\n'));
  }
  return `Bu paket aşağıdaki üçüncü taraf yazılımları içerir.\n\n${parts.join(`\n\n${'-'.repeat(72)}\n\n`)}\n`;
}
