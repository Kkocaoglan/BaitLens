// tests/swarm-banka.test.ts
// Kırmızı takım sürüsü — AİLE: banka. runSwarm raporu yazdırır; test her zaman
// geçer (ölçüm amaçlı, geçme/kalma testi değil). Çalıştırma:
// npx vitest run tests/swarm-banka.test.ts --reporter=verbose
import { expect, it } from 'vitest';
import { runSwarm } from './eval/swarm/runner';
import { CASES } from './eval/swarm/banka';

it('banka ailesi vaka seti çalıştırılır ve özet raporlanır', async () => {
  const { rows, summary } = await runSwarm(CASES);
  console.log(`\n=== SWARM banka (${CASES.length} vaka) ===\n${summary}\n`);
  expect(rows.length).toBe(CASES.length);
  expect(CASES.length).toBeGreaterThanOrEqual(30);
}, 120000);
