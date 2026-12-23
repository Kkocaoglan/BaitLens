// Eklenti derlemesi: web uygulamasının lib/ motorunu (aynı kaynak dosyalar)
// tarayıcı eklentisine paketler. Çıktı: extension/dist → chrome://extensions
// sayfasında "Paketlenmemiş öğe yükle" ile yüklenir.
//
//   npm run ext:build
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { noticesFor, packageDirsOf } from '../scripts/lisans.mjs';
import { rolldown } from 'rolldown';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
// Tarayıcı testi, yüklü eklentinin dist klasörüne dokunmamak için kendi klasörünü verir.
const dist = process.env.BAITLENS_EXT_OUT ?? path.join(here, 'dist');

const SHIMS = {
  '@/lib/ai/gemini': path.join(here, 'src/shims/gemini-server.ts'),
  'node:url': path.join(here, 'src/shims/node-url.ts'),
  'node:crypto': path.join(here, 'src/shims/node-unavailable.ts'),
  'node:dns/promises': path.join(here, 'src/shims/node-unavailable.ts'),
  'node:net': path.join(here, 'src/shims/node-unavailable.ts'),
};

/** '@/...' takma adı + sunucuya özgü modüllerin tarayıcı karşılıkları. */
const resolvePlugin = {
  name: 'baitlens-resolve',
  async resolveId(id, importer) {
    if (SHIMS[id]) return SHIMS[id];
    if (id.startsWith('@/')) {
      const resolved = await this.resolve(path.join(root, id.slice(2)), importer, { skipSelf: true });
      return resolved;
    }
    return null;
  },
};

const ENTRIES = [
  { name: 'background', format: 'esm' },
  { name: 'content', format: 'iife' },
  { name: 'popup', format: 'iife' },
  { name: 'options', format: 'iife' },
  { name: 'offscreen', format: 'iife' },
];

const bundled = new Set();

async function buildEntry({ name, format }) {
  const bundle = await rolldown({
    input: path.join(here, 'src', `${name}.ts`),
    plugins: [resolvePlugin],
    platform: 'browser',
    // Next.js'e özgü 'server-only' gibi koşullar yok; motor saf TypeScript.
    transform: { define: { 'process.env.NODE_ENV': '"production"' } },
  });
  const { output } = await bundle.write({
    file: path.join(dist, `${name}.js`),
    format,
    minify: process.argv.includes('--minify'),
    sourcemap: false,
    codeSplitting: false,
  });
  await bundle.close();
  for (const dir of packageDirsOf(output.flatMap((o) => (o.type === 'chunk' ? o.moduleIds : [])))) bundled.add(dir);
}

// --- simgeler: bağımlılıksız küçük PNG üretici (yuvarlak mercek + çengel) ---
function crc32(buf) {
  let c;
  const table = crc32.table ??= Array.from({ length: 256 }, (_, n) => {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function iconPng(size) {
  const [ar, ag, ab] = [0x0f, 0x52, 0x57];
  const rows = [];
  const c = size / 2;
  const rOuter = size * 0.47;
  const lensC = { x: size * 0.44, y: size * 0.44 };
  const lensR = size * 0.24;
  const ring = Math.max(1.2, size * 0.075);
  for (let y = 0; y < size; y++) {
    const row = [0];
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const dBg = Math.hypot(px - c, py - c);
      let rgba = [0, 0, 0, 0];
      if (dBg <= rOuter) {
        rgba = [ar, ag, ab, 255];
        const dl = Math.hypot(px - lensC.x, py - lensC.y);
        const onRing = Math.abs(dl - lensR) <= ring / 2;
        // Sap: merkezden sağ alta.
        const t = ((px - lensC.x) + (py - lensC.y)) / 2;
        const off = Math.abs((px - lensC.x) - (py - lensC.y)) / Math.SQRT2;
        const onHandle = t > lensR * 0.75 && t < lensR * 1.75 && off <= ring * 0.7;
        if (onRing || onHandle) rgba = [255, 255, 255, 255];
      }
      row.push(...rgba);
    }
    rows.push(Buffer.from(row));
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit derinliği
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function main() {
  await rm(dist, { recursive: true, force: true });
  await mkdir(path.join(dist, 'icons'), { recursive: true });
  await cp(path.join(here, 'static'), dist, { recursive: true });
  await cp(path.join(root, 'LICENSE'), path.join(dist, 'LICENSE'));
  for (const size of [16, 32, 48, 128]) {
    await writeFile(path.join(dist, 'icons', `${size}.png`), iconPng(size));
  }
  for (const entry of ENTRIES) {
    await buildEntry(entry);
  }
  await writeFile(path.join(dist, 'THIRD_PARTY_NOTICES.txt'), await noticesFor(bundled));
  console.log(`Eklenti derlendi → ${path.relative(root, dist)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
