// tests/swarm-saglik.test.ts
// Kırmızı takım sürüsü çalıştırıcısı — AİLE: saglik. Motor değiştirilmez;
// yalnızca vaka seti ölçülür. Test her zaman geçer; ölçüm konsola yazılır.
import { describe, expect, it } from 'vitest';
import { runSwarm } from '@/tests/eval/swarm/runner';
import { CASES } from '@/tests/eval/swarm/saglik';

describe('swarm: saglik (TR sağlık ailesi)', () => {
  it('tüm saglik ailesi vakaları çalışır ve özet yazılır', async () => {
    const { rows, summary } = await runSwarm(CASES);
    console.log(summary);
    expect(rows.length).toBe(CASES.length);
  });
});
