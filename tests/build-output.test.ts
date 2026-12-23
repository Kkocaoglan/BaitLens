// Derleme, çıktı klasörünü siler: yanlış verilen yol kullanıcının dosyalarını silmemeli.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'baitlens-cikti-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const build = (out: string) =>
  spawnSync(process.execPath, [path.join(root, 'extension/build.mjs')], { env: { ...process.env, BAITLENS_EXT_OUT: out }, encoding: 'utf8' });

describe('derleme çıktısı klasörü', () => {
  it('içinde başka dosya olan klasör silinmez', () => {
    const dir = path.join(tmp, 'belgeler');
    mkdirSync(dir);
    writeFileSync(path.join(dir, 'tez.txt'), 'x');
    expect(build(dir).status).not.toBe(0);
    expect(existsSync(path.join(dir, 'tez.txt'))).toBe(true);
  }, 30_000);
  it('boş klasöre ve kendi önceki çıktısının üstüne derler', () => {
    const dir = path.join(tmp, 'dist');
    expect(build(dir).status).toBe(0);
    expect(build(dir).status).toBe(0);
    expect(existsSync(path.join(dir, 'content.js'))).toBe(true);
    writeFileSync(path.join(dir, 'not.txt'), 'x');
    expect(build(dir).status).not.toBe(0);
    expect(existsSync(path.join(dir, 'not.txt'))).toBe(true);
  }, 60_000);
});
