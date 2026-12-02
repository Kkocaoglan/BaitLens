// tests/swarm-teknik.test.ts
// Kırmızı takım sürüsü — teknik ailesi. Test her zaman geçer; ölçüm raporu
// console.log(summary) ile yazdırılır (runner.ts ACCEPT kabul matrisi).
import { describe, expect, it } from 'vitest';
import { CASES } from './eval/swarm/teknik';
import { runSwarm } from './eval/swarm/runner';

describe('swarm red team — teknik ailesi', () => {
  it('tüm teknik vaka setini çalıştırır ve raporu yazdırır', async () => {
    const { rows, summary } = await runSwarm(CASES);
    console.log(summary);
    expect(rows.length).toBe(CASES.length);
  });
});
