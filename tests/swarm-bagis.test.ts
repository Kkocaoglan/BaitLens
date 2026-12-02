// tests/swarm-bagis.test.ts
// Kırmızı takım sürüsü — bagis ailesi. Test her zaman geçer; ölçüm summary
// çıktısı üzerinden raporlanır (bkz. docs/swarm/bagis.md).
import { describe, expect, it } from 'vitest';
import { runSwarm } from './eval/swarm/runner';
import { CASES } from './eval/swarm/bagis';

describe('swarm: bagis (bağış ve yardım dolandırıcılığı)', () => {
  it('tüm vakalar analiz edilir ve özet yazdırılır', async () => {
    const { rows, summary } = await runSwarm(CASES);
    console.log(`\n=== SWARM bagis (${rows.length} vaka) ===\n${summary}\n`);
    expect(rows.length).toBe(CASES.length);
  }, 300000);
});
