// tests/swarm-en.test.ts
// Kırmızı takım sürüsü — İngilizce küresel (EN) ailesi çalıştırıcısı.
// Test her zaman geçer; ölçüm konsola yazdırılır (bkz. tests/eval/swarm/runner.ts).
// Çalıştırma: npx vitest run tests/swarm-en.test.ts --reporter=verbose
import { describe, expect, it } from 'vitest';
import { runSwarm } from './eval/swarm/runner';
import { CASES } from './eval/swarm/en';

describe('Kırmızı takım sürüsü — İngilizce küresel (EN, AI kapalı)', () => {
  it('vaka sonuçlarını ve metrikleri raporlar', async () => {
    const { rows, summary } = await runSwarm(CASES);
    console.log(`\n=== SWARM/EN (${rows.length} vaka) ===\n${summary}\n`);
    expect(rows.length).toBe(CASES.length);
  }, 120000);
});
