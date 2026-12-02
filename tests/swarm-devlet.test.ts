// tests/swarm-devlet.test.ts
// Kırmızı takım sürüsü çalıştırıcısı — AİLE: devlet. Motor değiştirilmez;
// yalnızca vaka seti ölçülür. Test her zaman geçer; ölçüm konsola yazılır.
import { describe, expect, it } from 'vitest';
import { runSwarm } from '@/tests/eval/swarm/runner';
import { CASES } from '@/tests/eval/swarm/devlet';

describe('swarm: devlet (TR kamu kurumları)', () => {
  it('tüm devlet ailesi vakaları çalışır ve özet yazılır', async () => {
    const { rows, summary } = await runSwarm(CASES);
    console.log(summary);
    expect(rows.length).toBe(CASES.length);
  });
});
