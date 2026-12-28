// İçerik betiğinin tarayıcı testi: derlenmiş content.js + background.js, sahte
// bir Gmail/Outlook sayfasında gerçek (başsız) Chrome içinde çalışır.
//
//   npm run test:dom        (Chrome bulunamazsa CHROME_PATH verin)
//   npm run test:dom -- --minify    yayımlanan küçültülmüş paketle
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE_TIMEOUT_MS = 100000;
const HOST_CHECK = /location\.hostname\s*={2,3}\s*(["'`])mail\.google\.com\1/;

function findChrome() {
  const roots = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
  return [
    process.env.CHROME_PATH,
    ...roots.map((r) => path.join(r, 'Google/Chrome/Application/chrome.exe')),
    ...roots.map((r) => path.join(r, 'Microsoft/Edge/Application/msedge.exe')),
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find((p) => p && existsSync(p));
}

async function runPage(chrome, dist, client, tmp) {
  const page = await readFile(path.join(here, 'dom-cases.html'), 'utf8');
  const content = await readFile(path.join(dist, 'content.js'), 'utf8');
  if (!HOST_CHECK.test(content)) throw new Error('content.js içinde posta istemcisi seçimi bulunamadı');
  const files = {
    '/': ['text/html', page.replace('data-client=""', `data-client="${client}"`)],
    '/mock-chrome.js': ['text/javascript', await readFile(path.join(here, 'mock-chrome.js'), 'utf8')],
    '/background.js': ['text/javascript', await readFile(path.join(dist, 'background.js'), 'utf8')],
    '/content.js': ['text/javascript', content.replace(HOST_CHECK, String(client === 'gmail'))],
  };

  let child;
  let timer;
  const server = http.createServer();
  try {
    return await new Promise((resolve, reject) => {
      server.on('request', (req, res) => {
        if (req.method === 'POST') {
          let body = '';
          req.on('data', (c) => (body += c));
          req.on('end', () => {
            res.end();
            resolve(JSON.parse(body));
          });
          return;
        }
        const file = files[req.url];
        res.writeHead(file ? 200 : 404, { 'content-type': `${file?.[0] ?? 'text/plain'}; charset=utf-8` });
        res.end(file?.[1]);
      });
      server.listen(0, '127.0.0.1', () => {
        child = spawn(
          chrome,
          [
            '--headless=new',
            '--disable-gpu',
            '--no-first-run',
            ...(process.env.CI ? ['--no-sandbox'] : []),
            `--user-data-dir=${path.join(tmp, client)}`,
            `http://127.0.0.1:${server.address().port}/`,
          ],
          { stdio: 'ignore' }
        );
        child.on('error', reject);
      });
      timer = setTimeout(() => reject(new Error(`${client}: sayfa ${PAGE_TIMEOUT_MS} ms içinde sonuç vermedi`)), PAGE_TIMEOUT_MS);
    });
  } finally {
    clearTimeout(timer);
    if (child && child.exitCode === null) {
      const closed = new Promise((r) => child.once('exit', r));
      child.kill();
      await closed;
    }
    server.closeAllConnections();
    server.close();
  }
}

const chrome = findChrome();
if (!chrome) {
  console.error('Chrome bulunamadı. CHROME_PATH ile yolunu verin.');
  process.exit(1);
}
const tmp = await mkdtemp(path.join(os.tmpdir(), 'baitlens-dom-'));
let failed = 0;
try {
  const dist = path.join(tmp, 'dist');
  const build = spawnSync(process.execPath, [path.join(here, '../build.mjs'), ...process.argv.slice(2)], {
    env: { ...process.env, BAITLENS_EXT_OUT: dist },
    encoding: 'utf8',
  });
  if (build.status !== 0) throw new Error(build.stderr);
  const pages = await Promise.all(['gmail', 'outlook'].map(async (c) => [c, await runPage(chrome, dist, c, tmp)]));
  for (const [client, results] of pages) {
    if (!results.length) failed += 1;
    for (const r of results) {
      if (!r.ok) failed += 1;
      console.log(`${r.ok ? '  ok ' : 'HATA '} ${client}: ${r.name}${r.ok ? '' : ` (${r.detail})`}`);
    }
  }
} finally {
  await rm(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
console.log(failed ? `\n${failed} hata` : '\nTümü geçti');
process.exit(failed ? 1 : 0);
