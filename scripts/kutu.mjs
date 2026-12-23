// Kendi posta kutunuzda ölçüm: Google Takeout'un .mbox dosyasını (ya da .eml
// klasörünü) eklentinin motoruyla, İNTERNETSİZ inceler.
//
//   npm run kutu -- "C:\yol\Gelen Kutusu.mbox" "C:\yol\Spam.mbox"
//
// Uyarıların kaçı yanlış? --ornek 60, puanı göstermeden etiketleyeceğiniz kısa bir
// liste (veri/kutu/etiketle.html) hazırlar; yaklaşık 15 dakika sürer.
// Büyük bir .eml klasöründe örnekleme: --her 6 (ada göre sıralı her 6. dosya).
//
// Terminale yalnız toplamlar yazılır. Gönderen ve konular yerel rapordadır:
// veri/kutu/rapor.html (git'e girmez). Raporda alarmları "doğru / yanlış" diye
// işaretleyip etiketler.json olarak aynı klasöre kaydedin; sonraki çalıştırma
// oranları bu etiketlerden hesaplar.
//
// Gönderenlerin yaklaşık %30'u KAPALI gruba ayrılır: raporda yalnız sayıları
// görünür, kural yazarken bakılmaz (görmek için: --kapali-goster).
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { rolldown } from 'rolldown';
import { getDomain } from 'tldts';
import { readMbox, readMessage } from './kutu-okuyucu.mjs';
import { estimate, sample } from './kutu-ornek.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'kapali-goster': { type: 'boolean', default: false }, cikti: { type: 'string', default: 'veri/kutu' }, her: { type: 'string', default: '1' }, ornek: { type: 'string', default: '0' } },
});
if (!positionals.length) {
  console.error('Kullanım: npm run kutu -- "Gelen Kutusu.mbox" ["Spam.mbox" | eml-klasörü]');
  process.exit(1);
}
const every = Number(args.her);
if (!Number.isInteger(every) || every < 1) {
  console.error('--her 1 ya da daha büyük bir tam sayı olmalı');
  process.exit(1);
}
const sampleSize = Number(args.ornek);
if (!Number.isInteger(sampleSize) || sampleSize < 0) {
  console.error('--ornek sıfır ya da daha büyük bir tam sayı olmalı');
  process.exit(1);
}
const out = path.resolve(root, args.cikti);
const sha = (value) => createHash('sha256').update(value).digest('hex');

async function* messages(source) {
  if ((await stat(source)).isDirectory()) {
    for (const name of (await readdir(source)).filter((n) => n.toLowerCase().endsWith('.eml')).sort().filter((_, i) => i % every === 0)) {
      yield await readFile(path.join(source, name));
    }
  } else yield* readMbox(source);
}

async function loadEngine() {
  const cache = path.join(root, 'node_modules/.cache');
  await mkdir(cache, { recursive: true });
  const tmp = await mkdtemp(path.join(cache, 'kutu-'));
  try {
    const bundle = await rolldown({
      input: path.join(root, 'extension/src/engine.ts'),
      platform: 'node',
      plugins: [
        {
          name: 'kutu-resolve',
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

const readJson = async (file) => {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return undefined;
  }
};

const { analyzeMail } = await loadEngine();
// Motor ağsız ayarla çağrılır; yine de bir istek denenirse dursun.
globalThis.fetch = () => {
  throw new Error('kutu taraması ağa çıkmaz');
};
const settings = {
  aiProvider: 'off', geminiApiKey: '', geminiModel: '', usomLookup: false, clickGuard: true,
  guardCaution: false, compactLow: true, trustedDomains: [], lang: 'tr',
};

const rows = [];
const seen = new Set();
let duplicates = 0;
let unreadable = 0;
for (const source of positionals) {
  const fromSpamFile = /spam|istenmeyen/i.test(path.basename(source));
  for await (const raw of messages(source)) {
    try {
      const m = await readMessage(raw);
      if (!m.input.body && !m.input.links.length && !m.input.imageOnly && !m.input.from) {
        unreadable += 1;
        continue;
      }
      const key = sha(`${m.id}\n${m.input.from}\n${m.input.subject}\n${m.input.body}`).slice(0, 16);
      if (seen.has(key)) {
        duplicates += 1;
        continue;
      }
      seen.add(key);
      const v = await analyzeMail(m.input, settings);
      const address = /<([^>]*)>/.exec(m.input.from ?? '')?.[1] ?? '';
      const domain = getDomain(address.split('@')[1] ?? '') ?? address;
      rows.push({
        key,
        // Takeout dosyasının adında "Spam" geçebilir ("Spam ve Çöp Kutusu dahil"): etiket varsa o geçerli.
        spam: m.labels ? /(?:^|,)\s*"?(?:spam|istenmeyen)/i.test(m.labels) : fromSpamFile,
        // Aynı gönderenin e-postaları hep aynı grupta: benzerleri iki tarafa dağılmaz.
        closed: parseInt(sha(domain.toLowerCase()).slice(0, 8), 16) % 100 < 30,
        domain: domain.toLowerCase(),
        from: m.input.from ?? '(okunamadı)',
        subject: m.input.subject ?? '',
        date: m.date,
        score: v.report.riskScore,
        band: v.displayBand,
        alarm: v.displayBand !== 'low',
        stops: v.links.filter((l) => l.stop).length,
        links: v.links.length,
        hosts: sampleSize ? [...new Set(v.links.map((l) => l.domain))].slice(0, 6) : [],
        excerpt: sampleSize && v.displayBand !== 'low' ? m.input.body.replace(/\s+/g, ' ').slice(0, 420) : '',
        rules: [
          ...v.extraSignals.map((s) => ({ id: s.id, text: s.evidence ?? '' })),
          ...v.report.signals.filter((s) => s.weight > 0).map((s) => ({ id: s.id, text: `${s.weight.toFixed(2)} ${s.evidence ?? ''}`.slice(0, 160) })),
        ],
      });
    } catch {
      // İçerik yazılmaz: hata iletisi e-postadan parça taşıyabilir.
      unreadable += 1;
    }
  }
}

await mkdir(out, { recursive: true });
const previous = await readJson(path.join(out, 'sonuc.json'));
const labels = (await readJson(path.join(out, 'etiketler.json'))) ?? {};
await writeFile(
  path.join(out, 'sonuc.json'),
  JSON.stringify(Object.fromEntries(rows.map((r) => [r.key, { alarm: r.alarm, stop: r.stops > 0, score: r.score }])))
);

const pct = (n, d) => (d ? `${n}/${d} (%${((100 * n) / d).toFixed(1).replace('.', ',')})` : '-');
const groups = [
  ['Gelen kutusu', rows.filter((r) => !r.spam)],
  ['Spam klasörü', rows.filter((r) => r.spam)],
];
console.log(`${rows.length} e-posta incelendi · tekrar ${duplicates} · okunamayan ${unreadable}\n`);
for (const [name, all] of groups) {
  if (!all.length) continue;
  console.log(name);
  for (const [part, list] of [['  açık grup  ', all.filter((r) => !r.closed)], ['  kapalı grup', all.filter((r) => r.closed)]]) {
    console.log(`${part}  alarm ${pct(list.filter((r) => r.alarm).length, list.length)} · tıklaması duran ${pct(list.filter((r) => r.stops).length, list.length)}`);
  }
}
console.log('\nSpam klasörü doğruluk etiketi değildir: içinde reklam da vardır, gelen kutusunda oltalama da olabilir.');

const labelled = rows.filter((r) => labels[r.key]);
if (labelled.length) {
  const wrong = labelled.filter((r) => r.alarm && labels[r.key] === 'mesru').length;
  console.log(`\nElle etiketlenen ${labelled.length}: yanlış alarm ${wrong}, doğru alarm ${labelled.filter((r) => r.alarm && labels[r.key] === 'riskli').length}, kaçan ${labelled.filter((r) => !r.alarm && labels[r.key] === 'riskli').length}`);
}
const judged = estimate(rows, labels);
if (judged) {
  const p = (x) => `%${(100 * x).toFixed(0)}`;
  console.log(
    judged.rate === undefined
      ? `\n${judged.used} etiket var, ama bazı gruplarda hiç yok: tüm kutu için oran verilemez.`
      : `\nUyarıların tahminen ${p(judged.rate)} kadarı yanlış (%95 aralık ${p(judged.low)}–${p(judged.high)}; ${judged.used} etiket)`
  );
  for (const s of judged.parts) console.log(`  ${s.name}: ${s.wrong}/${s.judged} yanlış (toplam ${s.size} uyarı)`);
}
const blame = {};
for (const r of rows) if (r.alarm && !r.spam && !r.closed) for (const id of new Set(r.rules.map((x) => x.id))) blame[id] = (blame[id] ?? 0) + 1;
const top = Object.entries(blame).sort((a, b) => b[1] - a[1]).slice(0, 12);
if (top.length) console.log(`\nGelen kutusu alarmlarında en sık kurallar (açık grup)\n${top.map(([id, n]) => `  ${String(n).padStart(4)}  ${id}`).join('\n')}`);
if (previous) {
  const both = rows.filter((r) => previous[r.key]);
  console.log(`\nÖnceki taramaya göre: yeni alarm ${both.filter((r) => r.alarm && !previous[r.key].alarm).length}, kapanan alarm ${both.filter((r) => !r.alarm && previous[r.key].alarm).length}`);
}

// --- yerel rapor ---
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const shown = rows
  .filter((r) => args['kapali-goster'] || !r.closed)
  // Alarmlar ve spam klasöründe susulanlar önce; kalan gelen kutusundan 100 örnek.
  .sort((a, b) => a.key.localeCompare(b.key));
const silentInbox = shown.filter((r) => !r.alarm && !r.spam).slice(0, 100);
const sections = [
  ['Gelen kutusunda alarm verenler', shown.filter((r) => r.alarm && !r.spam).sort((a, b) => b.score - a.score)],
  ['Spam klasöründe susulanlar (kaçırma adayı)', shown.filter((r) => !r.alarm && r.spam)],
  ['Gelen kutusunda susulanlardan rastgele 100', silentInbox],
  ['Spam klasöründe alarm verenler', shown.filter((r) => r.alarm && r.spam)],
];
const nonce = randomBytes(16).toString('base64');
const row = (r) => `<tr data-k="${r.key}"><td>${r.score}${r.stops ? ' ⛔' : ''}</td><td>${esc(r.from)}<br><b>${esc(r.subject)}</b><br><small>${esc(r.date)}</small></td><td><small>${r.rules.map((x) => `${esc(x.id)} <i>${esc(x.text)}</i>`).join('<br>')}</small></td><td><button data-v="mesru">Meşru</button> <button data-v="riskli">Riskli</button></td></tr>`;
await writeFile(
  path.join(out, 'rapor.html'),
  `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'"><title>BaitLens kutu raporu</title>
<style>body{font:14px/1.45 system-ui,sans-serif;margin:24px;max-width:1200px;color:#1f2a30}table{border-collapse:collapse;width:100%}td{border-top:1px solid #dde3e6;padding:8px;vertical-align:top;overflow-wrap:anywhere}td:first-child,td:last-child{white-space:nowrap}i{color:#5d6b73}button{font:inherit;padding:3px 9px;border:1px solid #b8c3c8;border-radius:6px;background:#fff;cursor:pointer}button.on{background:#0f5257;color:#fff}summary{font-size:17px;font-weight:600;margin:18px 0 6px;cursor:pointer}#bar{position:sticky;top:0;background:#fff;padding:8px 0;border-bottom:1px solid #dde3e6}</style></head><body>
<h1>Kutu raporu</h1><p>Bu dosya kişisel yazışmalarınızdan gönderen ve konu içerir; kimseyle paylaşmayın. ⛔ tıklaması durdurulan bağlantı var demektir. Kapalı gruptaki ${rows.filter((r) => r.closed).length} e-posta burada ${args['kapali-goster'] ? 'gösteriliyor' : 'gösterilmiyor'}.</p>
<div id="bar"><button id="save">Etiketleri indir (etiketler.json)</button> <span id="count"></span></div>
${sections.map(([t, list], i) => `<details ${i < 2 ? 'open' : ''}><summary>${t}: ${list.length}</summary><table>${list.map(row).join('')}</table></details>`).join('')}
<script nonce="${nonce}">const L=${JSON.stringify(labels).replace(/</g, '\\u003c')};try{Object.assign(L,JSON.parse(localStorage.getItem('baitlens-kutu')||'{}'))}catch{}
const paint=()=>{document.querySelectorAll('tr[data-k]').forEach(t=>t.querySelectorAll('button').forEach(b=>b.classList.toggle('on',L[t.dataset.k]===b.dataset.v)));document.getElementById('count').textContent=Object.keys(L).length+' etiket'};
document.addEventListener('click',e=>{const b=e.target.closest('button[data-v]');if(b){const k=b.closest('tr').dataset.k;if(L[k]===b.dataset.v)delete L[k];else L[k]=b.dataset.v;try{localStorage.setItem('baitlens-kutu',JSON.stringify(L))}catch{}paint()}
if(e.target.id==='save'){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(L)],{type:'application/json'}));a.download='etiketler.json';a.click()}});paint()</script></body></html>`
);
if (sampleSize) {
  const picked = sample(rows, sampleSize);
  const card = (r, i) => `<article data-k="${r.key}"><p class="n">${i + 1} / ${picked.length} · ${esc(r.date).slice(0, 10)}</p><h2>${esc(r.subject) || '(konu yok)'}</h2><p class="f">${esc(r.from)}</p><p>${esc(r.excerpt) || '(yazı yok)'}</p><p class="h">Bağlantılar: ${esc(r.hosts.join(', ')) || 'yok'}</p><p><button data-v="mesru">Meşru</button> <button data-v="riskli">Oltalama / dolandırıcılık</button> <button data-v="belirsiz">Emin değilim</button></p></article>`;
  await writeFile(
    path.join(out, 'etiketle.html'),
    `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'"><title>Etiketleme</title>
<style>body{font:16px/1.5 system-ui,sans-serif;margin:0 auto;max-width:760px;padding:24px;color:#1f2a30}article{border-top:1px solid #dde3e6;padding:18px 0;overflow-wrap:anywhere}h1{font-size:24px}h2{font-size:18px;margin:2px 0}.n,.f,.h{color:#5d6b73;font-size:14px;margin:2px 0}button{font:inherit;padding:8px 14px;border:1px solid #b8c3c8;border-radius:6px;background:#fff;cursor:pointer}button.on{background:#0f5257;border-color:#0f5257;color:#fff}#bar{position:sticky;top:0;background:#fff;padding:12px 0;border-bottom:1px solid #dde3e6}</style></head><body>
<h1>Bu ileti gerçekten tehlikeli mi?</h1><p>İstenmeyen reklam da <b>Meşru</b> sayılır: soru "sizi kandırmaya çalışıyor mu?". BaitLens'in puanı bilerek gösterilmiyor. Bu dosya özel yazışmalarınızı içerir, kimseyle paylaşmayın.</p>
<div id="bar"><button id="save">Bitirdim, etiketleri indir</button> <span id="count"></span></div>${picked.map(card).join('')}
<script nonce="${nonce}">const L=${JSON.stringify(labels).replace(/</g, '\\u003c')},N=${picked.length};try{Object.assign(L,JSON.parse(localStorage.getItem('baitlens-etiket')||'{}'))}catch{}
const all=()=>[...document.querySelectorAll('article')];const paint=()=>{all().forEach(t=>t.querySelectorAll('button').forEach(b=>b.classList.toggle('on',L[t.dataset.k]===b.dataset.v)));document.getElementById('count').textContent=all().filter(t=>L[t.dataset.k]).length+' / '+N+' etiketlendi'};
document.addEventListener('click',e=>{const b=e.target.closest('button[data-v]');if(b){const a=b.closest('article');L[a.dataset.k]=b.dataset.v;try{localStorage.setItem('baitlens-etiket',JSON.stringify(L))}catch{}paint();const n=all().find(t=>!L[t.dataset.k]);if(n)n.scrollIntoView({block:'center'})}
if(e.target.id==='save'){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(L)],{type:'application/json'}));a.download='etiketler.json';a.click()}});paint()</script></body></html>`
  );
  console.log(`\nEtiketleme listesi (${picked.length} ileti, yalnız bu bilgisayarda): ${path.join(out, 'etiketle.html')}`);
}
console.log(`\nAyrıntılı rapor (yalnız bu bilgisayarda): ${path.join(out, 'rapor.html')}`);
