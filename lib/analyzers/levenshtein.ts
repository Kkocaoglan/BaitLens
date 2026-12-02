// lib/analyzers/levenshtein.ts

export function damerauLevenshtein(a: string, b: string): number {
  if (a === b) return 0;

  const charsA = Array.from(a);
  const charsB = Array.from(b);
  const m = charsA.length;
  const n = charsB.length;

  if (m === 0) return n;
  if (n === 0) return m;

  const width = n + 1;
  const dp = new Array<number>((m + 1) * width).fill(0);

  for (let i = 0; i <= m; i++) {
    dp[i * width] = i;
  }
  for (let j = 0; j <= n; j++) {
    dp[j] = j;
  }

  for (let i = 1; i <= m; i++) {
    const aCurr = charsA[i - 1];
    const aPrev = i > 1 ? charsA[i - 2] : undefined;

    for (let j = 1; j <= n; j++) {
      const bCurr = charsB[j - 1];
      const cost = aCurr === bCurr ? 0 : 1;

      const del = (dp[(i - 1) * width + j] ?? 0) + 1;
      const ins = (dp[i * width + (j - 1)] ?? 0) + 1;
      const sub = (dp[(i - 1) * width + (j - 1)] ?? 0) + cost;

      let best = del < ins ? del : ins;
      if (sub < best) best = sub;

      if (i > 1 && j > 1) {
        const bPrev = charsB[j - 2];
        if (aCurr !== undefined && aCurr === bPrev && aPrev === bCurr) {
          const trans = (dp[(i - 2) * width + (j - 2)] ?? 0) + 1;
          if (trans < best) best = trans;
        }
      }

      dp[i * width + j] = best;
    }
  }

  return dp[m * width + n] ?? 0;
}
