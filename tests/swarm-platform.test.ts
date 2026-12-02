// tests/swarm-platform.test.ts
// Kırmızı takım sürüsü — "platform" ailesi koşucusu.
// Rapor amaçlıdır: test her zaman geçer; metrikler konsola yazdırılır.
// Çalıştırma: npx vitest run tests/swarm-platform.test.ts --reporter=verbose
import { describe, expect, it } from 'vitest';
import { runSwarm } from './eval/swarm/runner';
import { CASES } from './eval/swarm/platform';

describe('Kırmızı takım sürüsü — platform ailesi (güvenilir platform istismarı)', () => {
  it('tüm vakaları çalıştırır ve özet metrikleri yazdırır', async () => {
    const { rows, summary } = await runSwarm(CASES);
    console.log(summary);
    expect(rows.length).toBe(CASES.length);
  });
});
