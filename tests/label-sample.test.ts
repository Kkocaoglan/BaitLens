import { describe, expect, it } from 'vitest';
import { estimate, sample, strataOf } from '../scripts/kutu-ornek.mjs';

const row = (i: number, domain: string, band: string, extra = {}) => ({ key: `${(i * 7919).toString(16).padStart(8, '0')}`, domain, band, alarm: true, spam: false, ...extra });
// 5 gönderen 100'er uyarı üretir, 40 gönderen birer tane.
const rows = [
  ...Array.from({ length: 500 }, (_, i) => row(i, `cok${i % 5}.com`, i % 2 ? 'high' : 'suspicious')),
  ...Array.from({ length: 40 }, (_, i) => row(1000 + i, `az${i}.com`, i % 4 ? 'high' : 'suspicious')),
  row(5000, 'x.com', 'low', { alarm: false }),
  row(5001, 'y.com', 'high', { spam: true }),
];

describe('etiketleme örneklemi', () => {
  it('çok uyaran gönderenler listeyi kaplamaz, seçim tekrarlanabilir', () => {
    const picked = sample(rows, 40);
    expect(picked).toHaveLength(40);
    expect(new Set(picked.map((r) => r.key)).size).toBe(40);
    expect(picked.filter((r) => r.domain.startsWith('az')).length).toBe(20);
    expect(picked.every((r) => r.alarm && !r.spam)).toBe(true);
    expect(sample([...rows].reverse(), 40).map((r) => r.key).sort()).toEqual(picked.map((r) => r.key).sort());
  });
  it('istenenden az uyarı varsa hepsini verir', () => {
    expect(sample(rows.slice(0, 3), 60)).toHaveLength(3);
    expect(sample([], 60)).toEqual([]);
  });
  it('oranı tabaka büyüklüğüyle ağırlıklandırır', () => {
    const labels = Object.fromEntries(sample(rows, 40).map((r) => [r.key, r.domain.startsWith('cok') ? 'mesru' : 'riskli']));
    const result = estimate(rows, labels);
    // Etiketlerin yarısı "yanlış alarm", ama o gönderenler uyarıların 500/540'ı.
    expect(result?.rate).toBeCloseTo(500 / 540, 5);
    expect(result?.low).toBeLessThan(result?.rate ?? 0);
    expect(strataOf(rows)['diğer gönderen, yüksek']).toHaveLength(30);
  });
  it('bir tabakada hiç etiket yoksa tüm kutu için oran vermez', () => {
    const labels = Object.fromEntries(sample(rows, 40).filter((r) => r.domain.startsWith('cok')).map((r) => [r.key, 'mesru']));
    const result = estimate(rows, labels);
    expect(result?.used).toBe(20);
    expect(result?.rate).toBeUndefined();
    expect(result?.parts.filter((p) => !p.judged)).toHaveLength(2);
  });
  it('etiket yoksa ya da hepsi belirsizse tahmin vermez', () => {
    expect(estimate(rows, {})).toBeUndefined();
    expect(estimate(rows, { [rows[0].key]: 'belirsiz' })).toBeUndefined();
  });
});
