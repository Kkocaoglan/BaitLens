// tests/swarm-kampus.test.ts
// Kırmızı takım sürüsü — 'kampus' ailesi çalıştırıcısı.
// Kural motoru koduna dokunulmaz; yalnızca vaka seti ölçülür.
import { describe, expect, it } from 'vitest';
import { CASES } from './eval/swarm/kampus';
import { runSwarm } from './eval/swarm/runner';

describe('kırmızı takım sürüsü: kampus ailesi', () => {
  it('tüm kampus vakaları çalışır ve özet yazılır', async () => {
    const { rows, summary } = await runSwarm(CASES);
    console.log(summary);
    expect(rows.length).toBe(CASES.length);
  }, 120000);
});
