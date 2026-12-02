// tests/swarm-aile.test.ts
// Kırmızı takım sürüsü 2. tur — AİLE ailesi çalıştırıcısı (her zaman geçer;
// ölçüm değerlendirmesi console.log(summary) ile raporlanır).
import { describe, expect, it } from 'vitest';

import { CASES } from '@/tests/eval/swarm/aile';
import { runSwarm } from '@/tests/eval/swarm/runner';

describe('kırmızı takım sürüsü 2. tur — aile', () => {
  it('tüm aile vakalarını çalıştırır ve özeti yazdırır', async () => {
    expect(CASES.length).toBe(30);
    const { rows, summary } = await runSwarm(CASES);
    console.log(summary);
    expect(rows.length).toBe(CASES.length);
  });
});
