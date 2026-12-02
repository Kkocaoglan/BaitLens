// tests/eval/swarm/runner.ts
// Kırmızı takım sürüsü ortak çalıştırıcısı (mimar yazdı; DEĞİŞTİRME).
// Ağ mock'lu, AI kapalı: motorun kural katmanı ölçülür. Bir vaka için
// yönlendirme/landing davranışı gerekiyorsa vaka alanlarıyla verilir.
import { analyze } from '@/lib/pipeline';
import type { LandingInfo, RiskBand } from '@/lib/types';

export type SwarmLabel = 'phish' | 'benign' | 'gray-benign' | 'gray-risky';
export interface SwarmCase {
  id: string;
  label: SwarmLabel;
  lang: 'tr' | 'en';
  text?: string;
  url?: string;
  // İsteğe bağlı ağ taklidi: kısaltıcı → son URL zinciri ve son sayfa içeriği
  redirectTo?: string[]; // ör. ['https://run.mlink.com.tr/x', 'https://www.migros.com.tr/kampanya']
  landing?: Partial<LandingInfo>;
  usomListed?: boolean;
  domainAgeDays?: number;
  pattern: string; // hangi gerçek kalıp
  source: string; // kaynak (URL ya da 'genel')
}

const ACCEPT: Record<SwarmLabel, RiskBand[]> = {
  phish: ['suspicious', 'high'],
  benign: ['low'],
  'gray-benign': ['low', 'suspicious'],
  'gray-risky': ['suspicious', 'high'],
};

export interface SwarmRow { id: string; label: SwarmLabel; lang: string; score: number; band: RiskBand; ok: boolean; signals: string; }

export async function runSwarm(cases: SwarmCase[]): Promise<{ rows: SwarmRow[]; summary: string }> {
  const rows: SwarmRow[] = [];
  for (const c of cases) {
    const chain = c.redirectTo ?? [];
    const report = await analyze(
      { ...(c.text ? { text: c.text } : {}), ...(c.url ? { url: c.url } : {}), options: { aiEnabled: false, followRedirects: true } },
      {
        follow: async (u: string) => (chain.length ? { chain: [u, ...chain], finalUrl: chain[chain.length - 1] } : { chain: [u], finalUrl: u }),
        age: async () => c.domainAgeDays,
        usom: async () => ({ checked: true, listed: Boolean(c.usomListed), entries: [] }),
        landing: async () => ({ fetched: Boolean(c.landing), passwordFields: 0, cardFields: 0, tcknFields: 0, forms: [], obfuscatedJs: 0, ...(c.landing ?? {}) }) as LandingInfo,
        cert: async () => undefined,
      },
    );
    const signals = [...report.signals].filter((s) => s.weight > 0).sort((a, b) => b.weight - a.weight).map((s) => `${s.id}:${s.weight}`).join(' ');
    rows.push({ id: c.id, label: c.label, lang: c.lang, score: report.riskScore, band: report.band, ok: ACCEPT[c.label].includes(report.band), signals });
  }
  const n = (f: (r: SwarmRow) => boolean) => rows.filter(f).length;
  const ph = rows.filter((r) => r.label === 'phish');
  const bn = rows.filter((r) => r.label === 'benign');
  const summary = [
    `oltalama yakalama: ${n((r) => r.label === 'phish' && r.ok)}/${ph.length}, yuksek: ${n((r) => r.label === 'phish' && r.band === 'high')}/${ph.length}`,
    `zararsiz yanlis alarm: ${n((r) => r.label === 'benign' && !r.ok)}/${bn.length}, yuksek cikan zararsiz: ${n((r) => r.label === 'benign' && r.band === 'high')}`,
    `gri-mesru yuksek: ${n((r) => r.label === 'gray-benign' && !r.ok)}; gri-riskli dusuk: ${n((r) => r.label === 'gray-risky' && !r.ok)}`,
    ...rows.map((r) => `${r.ok ? '  ' : 'X '}${r.id.padEnd(16)} ${r.label.padEnd(12)} ${r.lang} ${String(r.score).padStart(3)} ${r.band.padEnd(10)} ${r.signals}`),
  ].join('\n');
  return { rows, summary };
}
