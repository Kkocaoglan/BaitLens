// Bağımsız setin biçimi. Başarı oranı burada sınanmaz: eşik koymak, kuralların
// sete göre ayarlanmasına yol açar. Ölçüm: npm run bagimsiz
import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const DIR = 'tests/eval/bagimsiz';
const files = readdirSync(DIR).filter((n) => n.endsWith('.jsonl'));
const rows = files.flatMap((n) => readFileSync(`${DIR}/${n}`, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)));

it('her kayıt eksiksiz, kimlikler tekil', () => {
  expect(rows.length).toBeGreaterThan(0);
  for (const r of rows) {
    expect(['tuzak', 'mesru'], r.id).toContain(r.label);
    expect(['kolay', 'orta', 'zor'], r.id).toContain(r.zorluk);
    for (const key of ['id', 'from', 'subject', 'body', 'kaynak', 'kampanya', 'konu_alani']) expect(r[key], `${r.id} ${key}`).toBeTruthy();
    for (const l of r.links) expect(l.href, r.id).toMatch(/^https?:\/\//);
  }
  expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
});

it('kişisel veriye benzeyen bir şey yok', () => {
  for (const r of rows) {
    const text = JSON.stringify([r.from, r.subject, r.body]);
    expect(text, r.id).not.toMatch(/(?<!\d)[1-9]\d{10}(?!\d)|TR\d{2}[ \d]{20,}|@(?:gmail|hotmail|outlook|yahoo)\./);
  }
});
