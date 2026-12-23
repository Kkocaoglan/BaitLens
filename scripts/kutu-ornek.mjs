// Etiketleme örneklemi: birkaç gönderen uyarıların çoğunu ürettiği için düz rastgele
// seçim hep aynı iletileri getirir. Uyarılar dört tabakaya bölünür, her tabakadan eşit
// sayıda seçilir; oran hesaplanırken tabakanın gerçek büyüklüğüyle ağırlıklandırılır.

const TOP_SENDERS = 5;

/** @typedef {{ key: string, domain: string, band: string, alarm: boolean, spam: boolean }} Row */

/** @param {readonly Row[]} rows @returns {Record<string, Row[]>} */
export function strataOf(rows) {
  const alarms = rows.filter((r) => r.alarm && !r.spam);
  /** @type {Record<string, number>} */
  const count = {};
  for (const r of alarms) count[r.domain] = (count[r.domain] ?? 0) + 1;
  const top = new Set(Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, TOP_SENDERS).map(([d]) => d));
  /** @type {Record<string, Row[]>} */
  const strata = {
    'çok uyaran gönderen, yüksek': [], 'çok uyaran gönderen, şüpheli': [],
    'diğer gönderen, yüksek': [], 'diğer gönderen, şüpheli': [],
  };
  for (const r of alarms) {
    strata[`${top.has(r.domain) ? 'çok uyaran' : 'diğer'} gönderen, ${r.band === 'high' ? 'yüksek' : 'şüpheli'}`].push(r);
  }
  return strata;
}

/**
 * Anahtar bir özet (hash) olduğundan ona göre sıralamak tekrarlanabilir rastgele seçimdir.
 * @param {readonly Row[]} rows @param {number} size @returns {Row[]}
 */
export function sample(rows, size) {
  const strata = Object.values(strataOf(rows)).filter((s) => s.length);
  const quota = strata.map(() => 0);
  for (let left = Math.min(size, strata.reduce((n, s) => n + s.length, 0)); left > 0; ) {
    for (let i = 0; i < strata.length && left > 0; i++) {
      if (quota[i] < strata[i].length) {
        quota[i] += 1;
        left -= 1;
      }
    }
  }
  return strata
    .flatMap((s, i) => [...s].sort((a, b) => a.key.localeCompare(b.key)).slice(0, quota[i]))
    .sort((a, b) => b.key.slice(4).localeCompare(a.key.slice(4)));
}

/**
 * Uyarıların yüzde kaçı yanlış? "Emin değilim" hesaba katılmaz. Bir tabakada hiç etiket
 * yoksa tüm kutu için oran verilmez: o tabakanın oranı bilinmiyordur.
 * @param {readonly Row[]} rows @param {Record<string, string>} labels
 */
export function estimate(rows, labels) {
  let wrong = 0;
  let variance = 0;
  let used = 0;
  const strata = Object.entries(strataOf(rows)).filter(([, s]) => s.length);
  const all = strata.reduce((n, [, s]) => n + s.length, 0);
  const parts = [];
  for (const [name, s] of strata) {
    const judged = s.filter((r) => labels[r.key] === 'mesru' || labels[r.key] === 'riskli');
    const bad = judged.filter((r) => labels[r.key] === 'mesru').length;
    parts.push({ name, size: s.length, judged: judged.length, wrong: bad });
    if (!judged.length) continue;
    const share = s.length / all;
    // Küçük örneklemde 0/15 "hiç yok" demek değildir: Laplace düzeltmeli belirsizlik.
    const p = (bad + 1) / (judged.length + 2);
    wrong += share * (bad / judged.length);
    variance += share ** 2 * ((p * (1 - p)) / judged.length);
    used += judged.length;
  }
  if (!used) return undefined;
  if (parts.some((part) => !part.judged)) return { used, parts };
  const margin = 1.96 * Math.sqrt(variance);
  return { rate: wrong, low: Math.max(0, wrong - margin), high: Math.min(1, wrong + margin), used, parts };
}
