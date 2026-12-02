// tests/swarm-oyun.test.ts
// Kırmızı takım sürüsü — oyun ailesi çalıştırıcı. Motor değişikliği YAPMAZ;
// yalnızca vakaları çalıştırır, özeti yazdırır ve her durumda geçer
// (ölçüm mimara raporla iletilir; bkz. ../docs/swarm/oyun.md).
import { describe, expect, it } from 'vitest';
import { CASES } from '@/tests/eval/swarm/oyun';
import { runSwarm } from '@/tests/eval/swarm/runner';

describe('swarm: oyun ailesi', () => {
  it('tum vakalari calistirir ve ozet uretir', async () => {
    const { rows, summary } = await runSwarm(CASES);
    console.log(summary);
    expect(rows.length).toBe(CASES.length);
  });
});
