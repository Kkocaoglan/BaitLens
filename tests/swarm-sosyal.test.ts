// tests/swarm-sosyal.test.ts
// Kırmızı takım sürüsü — sosyal ailesi. Test her zaman geçer; ölçüm summary
// çıktısı üzerinden raporlanır (bkz. docs/swarm/sosyal.md).
import { describe, expect, it } from 'vitest';
import { runSwarm } from './eval/swarm/runner';
import { CASES } from './eval/swarm/sosyal';

describe('swarm: sosyal (linksiz sosyal mühendislik)', () => {
  it('tüm vakalar analiz edilir ve özet yazdırılır', async () => {
    const { rows, summary } = await runSwarm(CASES);
    console.log(`\n=== SWARM sosyal (${rows.length} vaka) ===\n${summary}\n`);
    expect(rows.length).toBe(CASES.length);
  });
});
