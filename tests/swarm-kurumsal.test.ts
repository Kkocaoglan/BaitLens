// tests/swarm-kurumsal.test.ts
// Kırmızı takım sürüsü — AİLE: kurumsal. runSwarm raporu yazdırır; test her zaman
// geçer (ölçüm amaçlı, geçme/kalma testi değil). Çalıştırma:
// npx vitest run tests/swarm-kurumsal.test.ts --reporter=verbose
import { expect, it } from 'vitest';
import { runSwarm } from './eval/swarm/runner';
import { CASES } from './eval/swarm/kurumsal';

it('kurumsal ailesi vaka seti çalıştırılır ve özet raporlanır', async () => {
  const { rows, summary } = await runSwarm(CASES);
  console.log(`\n=== SWARM kurumsal (${CASES.length} vaka) ===\n${summary}\n`);
  expect(rows.length).toBe(CASES.length);
  expect(CASES.length).toBeGreaterThanOrEqual(30);
}, 120000);
