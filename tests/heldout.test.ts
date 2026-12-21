// tests/heldout.test.ts
// Bağımsız (held-out) ölçüm. Kalite eşiği koymaz; yalnız Hakkında sayfasındaki
// sayılar (lib/data/metrics.ts) eskidiyse kırılır. Bu sete göre kural/ağırlık ayarı yapılmaz (bkz. tests/eval/heldout.ts başlığı).
// Çalıştırma: npx vitest run tests/heldout.test.ts --reporter=verbose
import { describe, expect, it } from 'vitest';
import { analyze } from '@/lib/pipeline';
import { METRICS } from '@/lib/data/metrics';
import type { RiskBand } from '@/lib/types';
import { HELDOUT_CASES, type HeldoutLabel } from './eval/heldout';

const ACCEPT: Record<HeldoutLabel, RiskBand[]> = {
  phish: ['suspicious', 'high'],
  benign: ['low'],
  'gray-benign': ['low', 'suspicious'],
  'gray-risky': ['suspicious', 'high'],
};

describe('Bağımsız ölçüm seti (held-out, AI kapalı)', () => {
  it('sonuç tablosunu ve metrikleri raporlar', async () => {
    const rows: { id: string; label: HeldoutLabel; score: number; band: RiskBand; ok: boolean; top: string }[] = [];
    for (const c of HELDOUT_CASES) {
      const report = await analyze(
        { ...(c.text ? { text: c.text } : {}), ...(c.url ? { url: c.url } : {}), options: { aiEnabled: false, followRedirects: true } },
        {
          follow: async (u: string) => ({ chain: [u], finalUrl: u }),
          age: async () => undefined,
          usom: async () => ({ checked: true, listed: false, entries: [] }),
          landing: async () => ({ fetched: false, passwordFields: 0, cardFields: 0, tcknFields: 0, forms: [], obfuscatedJs: 0 }),
          cert: async () => undefined,
        },
      );
      const top = [...report.signals].filter((s) => s.weight > 0).sort((a, b) => b.weight - a.weight).slice(0, 3).map((s) => s.id).join(', ');
      rows.push({ id: c.id, label: c.label, score: report.riskScore, band: report.band, ok: ACCEPT[c.label].includes(report.band), top });
    }

    const by = (l: HeldoutLabel) => rows.filter((r) => r.label === l);
    const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : '-');
    const phish = by('phish');
    const benign = by('benign');
    const gb = by('gray-benign');
    const gr = by('gray-risky');
    const lines = [
      `Oltalama yakalama (≥ Şüpheli): ${phish.filter((r) => r.ok).length}/${phish.length} = ${pct(phish.filter((r) => r.ok).length, phish.length)}; Yüksek: ${pct(phish.filter((r) => r.band === 'high').length, phish.length)}`,
      `Zararsız yanlış alarm (≠ Düşük): ${benign.filter((r) => !r.ok).length}/${benign.length} = ${pct(benign.filter((r) => !r.ok).length, benign.length)}`,
      `Gri-meşru Yüksek çıkan (hata): ${gb.filter((r) => !r.ok).length}/${gb.length}`,
      `Gri-riskli Düşük kalan (yumuşak kaçırma): ${gr.filter((r) => !r.ok).length}/${gr.length}`,
      '',
      ...rows.map((r) => `${r.ok ? '  ' : '✗ '}${r.id.padEnd(13)} ${r.label.padEnd(12)} ${String(r.score).padStart(3)} ${r.band.padEnd(10)} ${r.top}`),
    ];
    console.log(`\n=== HELD-OUT (${rows.length} vaka) ===\n${lines.join('\n')}\n`);
    const ratio = (n: number, all: unknown[]) => `${n}/${all.length}`;
    const caught = phish.filter((r) => r.ok).length;
    const alarms = benign.filter((r) => !r.ok).length;
    expect(METRICS.heldoutSet).toEqual({
      caseCount: rows.length,
      phishCaught: ratio(caught, phish),
      phishCaughtRate: pct(caught, phish.length),
      phishHighRate: pct(phish.filter((r) => r.band === 'high').length, phish.length),
      benignFalseAlarm: ratio(alarms, benign),
      benignFalseAlarmRate: pct(alarms, benign.length),
      grayBenignHigh: ratio(gb.filter((r) => !r.ok).length, gb),
      grayRiskyLow: ratio(gr.filter((r) => !r.ok).length, gr),
    });
    expect(METRICS.knownMisses.map((m) => m.id).sort()).toEqual(
      rows.filter((r) => !r.ok).map((r) => r.id).sort()
    );
  }, 120000);
});
