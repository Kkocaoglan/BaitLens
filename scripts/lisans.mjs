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
  if (![...dirs].length) throw new Error('Bildirim için paket bulunamadı');
  const parts = [];
  for (const dir of [...dirs].sort()) {
    const pkg = JSON.parse(await readFile(path.join(dir, 'package.json'), 'utf8'));
    const files = (await readdir(dir)).filter((n) => /^(?:licen[sc]e|copying|notice)(?:[.-]|$)/i.test(n)).sort();
    if (!pkg.license && !files.length) throw new Error(`${pkg.name}: lisans bulunamadı`);
    const source = typeof pkg.repository === 'string' ? pkg.repository : (pkg.repository?.url ?? pkg.homepage ?? '');
    parts.push([
      `${pkg.name} ${pkg.version} (${pkg.license ?? 'lisans metni aşağıda'})`,
      source,
      '',
      files.length
        ? (await Promise.all(files.map((n) => readFile(path.join(dir, n), 'utf8')))).map((t) => t.trim()).join('\n\n')
        : 'Pakette ayrı bir lisans metni yok.',
    ].join('\n'));
  }
  return `Bu paket aşağıdaki üçüncü taraf yazılımları içerir.\n\n${parts.join(`\n\n${'-'.repeat(72)}\n\n`)}\n`;
}
