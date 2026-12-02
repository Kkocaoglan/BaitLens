// tests/swarm-kargo.test.ts
// Kırmızı takım sürüsü — kargo ailesi çalıştırıcı. Motor değişikliği YAPMAZ;
// yalnızca vakaları çalıştırır, özeti yazdırır ve her durumda geçer
// (ölçüm mimara raporla iletilir; bkz. ../docs/swarm/kargo.md).
import { describe, expect, it } from 'vitest';
import { CASES } from '@/tests/eval/swarm/kargo';
import { runSwarm } from '@/tests/eval/swarm/runner';

describe('swarm: kargo ailesi', () => {
  it('tum vakalari calistirir ve ozet uretir', async () => {
    const { rows, summary } = await runSwarm(CASES);
    console.log(summary);
    expect(rows.length).toBe(CASES.length);
  });
});
