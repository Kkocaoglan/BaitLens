// lib/compare.ts
import { COMPARE_EN } from '@/lib/i18n/report-en';
import { minimizeReport, redactScanKey } from '@/lib/privacy/minimize';
import type {
  AnalysisReport,
  RiskBand,
  ScanChange,
  ScanDiff,
  UrlFinding,
} from '@/lib/types';

// i18n: rapor/fark dili (varsayılan 'tr'; mevcut çağrılar bozulmaz).
export type CompareLang = 'tr' | 'en';

const BAND_RANK: Record<RiskBand, number> = {
  low: 0,
  suspicious: 1,
  high: 2,
};

const BAND_LABELS: Record<RiskBand, string> = {
  low: 'Düşük',
  suspicious: 'Şüpheli',
  high: 'Yüksek',
};

const NON_HIERARCHICAL_SCHEME_RE =
  /^(mailto|javascript|data|tel|sms|about|blob):/i;
const SCHEME_WITH_SLASHES_RE = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//;

export function bandLabel(band: RiskBand, lang: CompareLang = 'tr'): string {
  return lang === 'en' ? COMPARE_EN.bandLabels[band] : BAND_LABELS[band];
}

// Kriz 1 tarama kimliği (docs/HACKATHON.md): küçük harf host, 'www.' yok,
// sondaki '/' yok, yol + sorgu korunur, şema (http/https) anahtara girmez.
// Sorgu parametreleri sıralanır, varsayılan portlar düşer, geçersiz adresler
// için küçük harfe indirilmiş ham metin döner. lib/scanKey.ts bu modülle
// birleştirildi — tek kaynak burası.
export function scanKeyFor(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return '';
  }

  let candidate = trimmed;
  if (trimmed.startsWith('//')) {
    candidate = `https:${trimmed}`;
  } else if (
    !SCHEME_WITH_SLASHES_RE.test(trimmed) &&
    !NON_HIERARCHICAL_SCHEME_RE.test(trimmed)
  ) {
    candidate = `https://${trimmed}`;
  }

  try {
    const parsed = new URL(candidate);
    const rawHost = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!rawHost) {
      return trimmed.toLowerCase();
    }

    const portPart = parsed.port ? `:${parsed.port}` : '';
    const path = parsed.pathname.replace(/\/+$/, '');

    const sortedParams = Array.from(parsed.searchParams.entries()).sort(
      (a, b) => {
        if (a[0] !== b[0]) {
          return a[0] < b[0] ? -1 : 1;
        }
        if (a[1] !== b[1]) {
          return a[1] < b[1] ? -1 : 1;
        }
        return 0;
      },
    );
    const serializedQuery = new URLSearchParams(sortedParams).toString();
    const query = serializedQuery ? `?${serializedQuery}` : '';

    return `${rawHost}${portPart}${path}${query}`;
  } catch {
    return trimmed.toLowerCase();
  }
}

export function primaryScanKey(report: AnalysisReport): string | undefined {
  if (report.scanKey) {
    return report.scanKey;
  }
  const primary = report.urls[0];
  if (!primary) {
    return undefined;
  }
  const normalized = scanKeyFor(primary.input);
  return normalized || undefined;
}

export function findPreviousScan(
  history: AnalysisReport[],
  current: AnalysisReport,
): AnalysisReport | undefined {
  const key = primaryScanKey(current);
  if (!key) {
    return undefined;
  }

  // Saklanan kayıtların anahtarı küçültülmüştür; iki taraf aynı biçimde karşılaştırılır.
  const storedKey = redactScanKey(key);
  const currentMs = Date.parse(current.createdAt);
  if (Number.isNaN(currentMs)) {
    return undefined;
  }

  let best: AnalysisReport | undefined;
  let bestMs = -Infinity;

  for (const item of history) {
    if (item.id === current.id) {
      continue;
    }
    if (redactScanKey(primaryScanKey(item) ?? '') !== storedKey) {
      continue;
    }
    const itemMs = Date.parse(item.createdAt);
    if (Number.isNaN(itemMs) || itemMs >= currentMs) {
      continue;
    }
    if (itemMs > bestMs) {
      best = item;
      bestMs = itemMs;
    }
  }

  return best;
}

export function scansForKey(
  history: AnalysisReport[],
  key: string,
): AnalysisReport[] {
  if (!key) {
    return [];
  }
  return history
    .filter((item) => primaryScanKey(item) === key)
    .sort((a, b) => {
      const ta = Date.parse(a.createdAt);
      const tb = Date.parse(b.createdAt);
      const safeA = Number.isNaN(ta) ? 0 : ta;
      const safeB = Number.isNaN(tb) ? 0 : tb;
      return safeA - safeB;
    });
}

function formatRedirectChain(chain: string[], lang: CompareLang = 'tr'): string {
  if (chain.length === 0) {
    return lang === 'en' ? COMPARE_EN.redirectChainNone : 'Yok (0)';
  }
  return `${chain.join(' → ')} (${chain.length})`;
}

function countChangeSeverity(
  prevCount: number,
  currCount: number,
): ScanChange['severity'] {
  if (prevCount === 0 && currCount > 0) {
    return 'danger';
  }
  if (currCount > prevCount) {
    return 'warning';
  }
  return 'info';
}

function isExternalFormTarget(
  action: string,
  baseUrl: string,
  registrableDomain: string,
): boolean {
  const trimmed = action.trim();
  if (!trimmed || trimmed.startsWith('#')) {
    return false;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return false;
  }
  if (
    !trimmed.startsWith('//') &&
    !SCHEME_WITH_SLASHES_RE.test(trimmed) &&
    !NON_HIERARCHICAL_SCHEME_RE.test(trimmed)
  ) {
    return false;
  }

  try {
    const base = new URL(
      SCHEME_WITH_SLASHES_RE.test(baseUrl) ? baseUrl : `https://${baseUrl}`,
    );
    const target = new URL(trimmed, base);
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
      return false;
    }
    const targetHost = target.hostname.toLowerCase().replace(/^www\./, '');
    const baseHost = base.hostname.toLowerCase().replace(/^www\./, '');
    const regDomain = registrableDomain.toLowerCase().replace(/^www\./, '');

    if (targetHost === baseHost) {
      return false;
    }
    if (
      regDomain &&
      (targetHost === regDomain || targetHost.endsWith(`.${regDomain}`))
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function activeSignalMap(report: AnalysisReport): Map<string, string> {
  const map = new Map<string, string>();
  for (const signal of report.signals) {
    if (signal.weight > 0 && !map.has(signal.id)) {
      map.set(signal.id, signal.title);
    }
  }
  return map;
}

function resolveFinalUrl(finding: UrlFinding): string | undefined {
  return finding.finalUrl ?? finding.fingerprint?.finalUrl;
}

// QA2 (Q16): 'Sayfa içeriği' fark satırı için metin örneği özeti — ilk 80
// karakter, gerekirse '…' ile kısaltılmış. Örnek yoksa 'metin örneği yok'.
const DIFF_SAMPLE_MAX_CHARS = 80;

function textSampleForDiff(sample: string | undefined, lang: CompareLang = 'tr'): string {
  const trimmed = (sample ?? '').replace(/\s+/g, ' ').trim();
  if (!trimmed) {
    return lang === 'en' ? COMPARE_EN.textSampleNone : 'metin örneği yok';
  }
  if (trimmed.length <= DIFF_SAMPLE_MAX_CHARS) {
    return trimmed;
  }
  return `${trimmed.slice(0, DIFF_SAMPLE_MAX_CHARS)}…`;
}

export function diffReports(
  previous: AnalysisReport,
  current: AnalysisReport,
  lang: CompareLang = 'tr',
): ScanDiff {
  const en = lang === 'en';
  const scanKey = primaryScanKey(current) ?? primaryScanKey(previous) ?? '';
  // Biri saklanan küçültülmüş kayıtsa eksik alanlar değişiklik sanılmasın.
  const reduce = Boolean(previous.minimized) !== Boolean(current.minimized);
  const prev = reduce ? minimizeReport(previous) : previous;
  const curr = reduce ? minimizeReport(current) : current;
  const rawElapsed = Date.parse(curr.createdAt) - Date.parse(prev.createdAt);
  const elapsedMs = Number.isFinite(rawElapsed) ? rawElapsed : 0;

  const bandChanged = prev.band !== curr.band;
  const bandIncreased = BAND_RANK[curr.band] > BAND_RANK[prev.band];
  const bandWentHigh = prev.band !== 'high' && curr.band === 'high';
  const scoreDelta = curr.riskScore - prev.riskScore;
  const riskDirection: ScanDiff['riskDirection'] =
    scoreDelta > 0 ? 'up' : scoreDelta < 0 ? 'down' : 'same';

  const changes: ScanChange[] = [];

  if (prev.riskScore !== curr.riskScore) {
    let severity: ScanChange['severity'] = 'info';
    if (scoreDelta >= 15 || bandWentHigh) {
      severity = 'danger';
    } else if (bandChanged) {
      severity = 'warning';
    }
    changes.push({
      field: 'riskScore',
      label: en ? COMPARE_EN.changeLabels.riskScore : 'Risk skoru',
      before: String(prev.riskScore),
      after: String(curr.riskScore),
      severity,
    });
  }

  if (bandChanged) {
    const severity: ScanChange['severity'] = bandWentHigh
      ? 'danger'
      : bandIncreased
        ? 'warning'
        : 'info';
    changes.push({
      field: 'band',
      label: en ? COMPARE_EN.changeLabels.band : 'Risk bandı',
      before: bandLabel(prev.band, lang),
      after: bandLabel(curr.band, lang),
      severity,
    });
  }

  let contentHashDiffers = false;
  let titleDiffers = false;
  let fieldCountDiffers = false;
  let finalUrlDiffers = false;

  const pUrl = prev.urls[0];
  const cUrl = curr.urls[0];

  if (pUrl && cUrl) {
    const prevFinal = resolveFinalUrl(pUrl);
    const currFinal = resolveFinalUrl(cUrl);

    if (prevFinal && currFinal && prevFinal !== currFinal) {
      finalUrlDiffers = true;
      changes.push({
        field: 'finalUrl',
        label: en ? COMPARE_EN.changeLabels.finalUrl : 'Son adres',
        before: prevFinal,
        after: currFinal,
        severity: 'warning',
      });
    } else if (!prevFinal && currFinal && currFinal !== pUrl.input) {
      finalUrlDiffers = true;
      changes.push({
        field: 'finalUrl',
        label: en ? COMPARE_EN.changeLabels.finalUrl : 'Son adres',
        before: pUrl.input,
        after: currFinal,
        severity: 'warning',
      });
    }

    const chainChanged =
      pUrl.redirectChain.length !== cUrl.redirectChain.length ||
      pUrl.redirectChain.some((step, idx) => step !== cUrl.redirectChain[idx]);

    if (chainChanged) {
      changes.push({
        field: 'redirectChain',
        label: en ? COMPARE_EN.changeLabels.redirectChain : 'Yönlendirme zinciri',
        before: formatRedirectChain(pUrl.redirectChain, lang),
        after: formatRedirectChain(cUrl.redirectChain, lang),
        severity:
          cUrl.redirectChain.length > pUrl.redirectChain.length
            ? 'warning'
            : 'info',
      });
    }

    const pFp = pUrl.fingerprint;
    const cFp = cUrl.fingerprint;

    if (pFp && cFp) {
      const prevTitle = pFp.title?.trim() ?? '';
      const currTitle = cFp.title?.trim() ?? '';
      if (prevTitle !== currTitle) {
        titleDiffers = true;
        changes.push({
          field: 'title',
          label: en ? COMPARE_EN.changeLabels.title : 'Sayfa başlığı',
          before: prevTitle || '—',
          after: currTitle || '—',
          severity: 'warning',
        });
      }

      if (
        pFp.contentHash &&
        cFp.contentHash &&
        pFp.contentHash !== cFp.contentHash
      ) {
        contentHashDiffers = true;
        // QA2 (Q16): yer tutucu metin yerine gerçek metin örneği gösterilir
        // (ilk 80 karakter, '…' ile kısaltılmış); örnek yoksa açıkça yazılır.
        changes.push({
          field: 'contentHash',
          label: en ? COMPARE_EN.changeLabels.contentHash : 'Sayfa içeriği',
          before: textSampleForDiff(pFp.textSample, lang),
          after: textSampleForDiff(cFp.textSample, lang),
          severity: 'warning',
        });
      }

      if (pFp.passwordFields !== cFp.passwordFields) {
        fieldCountDiffers = true;
        changes.push({
          field: 'passwordFields',
          label: en ? COMPARE_EN.changeLabels.passwordFields : 'Şifre alanı',
          before: String(pFp.passwordFields),
          after: String(cFp.passwordFields),
          severity: countChangeSeverity(
            pFp.passwordFields,
            cFp.passwordFields,
          ),
        });
      }

      if (pFp.cardFields !== cFp.cardFields) {
        fieldCountDiffers = true;
        changes.push({
          field: 'cardFields',
          label: en ? COMPARE_EN.changeLabels.cardFields : 'Kart alanı',
          before: String(pFp.cardFields),
          after: String(cFp.cardFields),
          severity: countChangeSeverity(pFp.cardFields, cFp.cardFields),
        });
      }

      if (pFp.tcknFields !== cFp.tcknFields) {
        fieldCountDiffers = true;
        changes.push({
          field: 'tcknFields',
          label: en ? COMPARE_EN.changeLabels.tcknFields : 'TC kimlik alanı',
          before: String(pFp.tcknFields),
          after: String(cFp.tcknFields),
          severity: countChangeSeverity(pFp.tcknFields, cFp.tcknFields),
        });
      }

      const prevActions = new Set(pFp.formActions);
      const currActions = new Set(cFp.formActions);
      const addedActions = cFp.formActions.filter((a) => !prevActions.has(a));
      const actionsChanged =
        prevActions.size !== currActions.size || addedActions.length > 0;

      if (actionsChanged) {
        const baseForActions = cFp.finalUrl || cUrl.finalUrl || cUrl.input;
        const hasNewExternal = addedActions.some((action) =>
          isExternalFormTarget(action, baseForActions, cUrl.registrableDomain),
        );
        changes.push({
          field: 'formActions',
          label: en ? COMPARE_EN.changeLabels.formActions : 'Form hedefleri',
          before: pFp.formActions.length > 0 ? pFp.formActions.join(', ') : (en ? COMPARE_EN.none : 'Yok'),
          after: cFp.formActions.length > 0 ? cFp.formActions.join(', ') : (en ? COMPARE_EN.none : 'Yok'),
          severity: hasNewExternal ? 'warning' : 'info',
        });
      }

      const prevMeta = pFp.metaRefresh?.trim() ?? '';
      const currMeta = cFp.metaRefresh?.trim() ?? '';
      if (prevMeta !== currMeta) {
        changes.push({
          field: 'metaRefresh',
          label: en ? COMPARE_EN.changeLabels.metaRefresh : 'Meta yenileme',
          before: prevMeta || (en ? COMPARE_EN.none : 'Yok'),
          after: currMeta || (en ? COMPARE_EN.none : 'Yok'),
          severity: currMeta ? 'warning' : 'info',
        });
      }

      if (
        pFp.status !== undefined &&
        cFp.status !== undefined &&
        pFp.status !== cFp.status
      ) {
        changes.push({
          field: 'status',
          label: en ? COMPARE_EN.changeLabels.status : 'HTTP durumu',
          before: String(pFp.status),
          after: String(cFp.status),
          severity: 'info',
        });
      }
    }

    if (pUrl.usom?.checked && cUrl.usom?.checked) {
      if (pUrl.usom.listed !== cUrl.usom.listed) {
        const listedLabel = en ? COMPARE_EN.usomListed : 'Kara listede';
        const notListedLabel = en ? COMPARE_EN.usomNotListed : 'Listede değil';
        changes.push({
          field: 'usom',
          label: en ? COMPARE_EN.changeLabels.usom : 'USOM',
          before: pUrl.usom.listed ? listedLabel : notListedLabel,
          after: cUrl.usom.listed ? listedLabel : notListedLabel,
          severity: cUrl.usom.listed ? 'danger' : 'info',
        });
      }
    } else if (
      (!pUrl.usom || !pUrl.usom.checked) &&
      cUrl.usom?.checked &&
      cUrl.usom.listed
    ) {
      changes.push({
        field: 'usom',
        label: en ? COMPARE_EN.changeLabels.usom : 'USOM',
        before: en ? COMPARE_EN.usomUnchecked : 'Kontrol edilmedi',
        after: en ? COMPARE_EN.usomListed : 'Kara listede',
        severity: 'danger',
      });
    }
  }

  const prevSignals = activeSignalMap(prev);
  const currSignals = activeSignalMap(curr);

  const addedSignals: { id: string; title: string }[] = [];
  for (const [id, title] of currSignals) {
    if (!prevSignals.has(id)) {
      addedSignals.push({ id, title });
    }
  }

  const removedSignals: { id: string; title: string }[] = [];
  for (const [id, title] of prevSignals) {
    if (!currSignals.has(id)) {
      removedSignals.push({ id, title });
    }
  }

  const contentChanged =
    contentHashDiffers || titleDiffers || fieldCountDiffers || finalUrlDiffers;

  const hasDangerChange = changes.some((c) => c.severity === 'danger');
  const hasWarningChange = changes.some((c) => c.severity === 'warning');

  let level: ScanDiff['level'] = 'none';
  if (hasDangerChange || bandIncreased) {
    level = 'danger';
  } else if (
    contentChanged ||
    hasWarningChange ||
    Math.abs(scoreDelta) >= 5
  ) {
    level = 'warning';
  }

  let headline: string;
  if (en) {
    if (level === 'danger') {
      headline = COMPARE_EN.headlines.danger;
    } else if (level === 'warning' && contentChanged) {
      headline = COMPARE_EN.headlines.contentChanged;
    } else if (level === 'warning') {
      headline = COMPARE_EN.headlines.riskChanged;
    } else {
      headline = COMPARE_EN.headlines.none;
    }
  } else if (level === 'danger') {
    headline =
      'Dikkat: Bu bağlantı önceki taramadan bu yana oltalama tuzağına dönüşmüş olabilir.';
  } else if (level === 'warning' && contentChanged) {
    headline = 'Sayfa içeriği önceki taramaya göre değişti.';
  } else if (level === 'warning') {
    headline = 'Risk değerlendirmesi önceki taramaya göre değişti.';
  } else {
    headline = 'Önceki taramaya göre anlamlı bir değişiklik yok.';
  }

  return {
    scanKey,
    previousAt: prev.createdAt,
    currentAt: curr.createdAt,
    elapsedMs,
    scoreBefore: prev.riskScore,
    scoreAfter: curr.riskScore,
    bandBefore: prev.band,
    bandAfter: curr.band,
    riskDirection,
    contentChanged,
    changes,
    addedSignals,
    removedSignals,
    level,
    headline,
  };
}

// i18n: süre biçimi dile göre (varsayılan 'tr' — mevcut davranış; testler
// Türkçe birimleri doğrular). 'en' → en-GB kısa birimleri (s/min/hr/day).
export function formatElapsed(ms: number, lang: 'tr' | 'en' = 'tr'): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return lang === 'en' ? '0 s' : '0 sn';
  }

  const totalSeconds = Math.floor(ms / 1000);
  if (totalSeconds < 60) {
    return lang === 'en' ? `${totalSeconds} s` : `${totalSeconds} sn`;
  }

  const totalMinutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (totalMinutes < 60) {
    if (seconds === 0) {
      return lang === 'en' ? `${totalMinutes} min` : `${totalMinutes} dk`;
    }
    return lang === 'en'
      ? `${totalMinutes} min ${String(seconds).padStart(2, '0')} s`
      : `${totalMinutes} dk ${String(seconds).padStart(2, '0')} sn`;
  }

  const totalHours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (totalHours < 24) {
    if (minutes === 0) {
      return lang === 'en' ? `${totalHours} hr` : `${totalHours} sa`;
    }
    return lang === 'en' ? `${totalHours} hr ${minutes} min` : `${totalHours} sa ${minutes} dk`;
  }

  const totalDays = Math.floor(totalHours / 24);
  return lang === 'en' ? `${totalDays} days` : `${totalDays} gün`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }

  const day = pad2(date.getDate());
  const month = pad2(date.getMonth() + 1);
  const year = date.getFullYear();
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  const seconds = pad2(date.getSeconds());

  return `${day}.${month}.${year} ${hours}:${minutes}:${seconds}`;
}
