// lib/analyzers/usom.ts
import { getDomain } from 'tldts';
import { normalizeUrl } from './url';
import type { UrlFinding } from '../types';
import { weightOf } from '@/lib/config';
import type { Signal, UsomEntry, UsomResult } from '@/lib/types';

const USOM_API_BASE = 'https://siberguvenlik.gov.tr/api/address/index';
const USOM_PER_PAGE = 50;
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_KEYS = 500;

export const USOM_DESC_TITLES: Record<string, string> = {
  PH: 'Oltalama',
  BP: 'Bankacılık - Oltalama',
  MD: 'Zararlı Yazılım Barındıran / Yayan Alan Adı',
  MI: 'Zararlı Yazılım Barındıran / Yayan IP',
  MU: 'Zararlı Yazılım Barındıran / Yayan URL',
  MC: 'Zararlı Yazılım - Komuta Kontrol Merkezi',
  CA: 'Siber Saldırı',
};

export const USOM_SOURCES: Record<string, string> = {
  US: 'USOM',
  SO: 'SOME',
  RS: 'RSA',
  IH: 'İhbar',
  SB: 'SGB',
};

interface UsomApiRow {
  url: string;
  type: 'domain' | 'url' | 'ip';
  desc: string;
  source: string;
  date: string;
  criticality_level: number;
}

interface CacheEntry {
  cachedAt: number;
  rows: UsomApiRow[];
}

const usomCache = new Map<string, CacheEntry>();

export function clearUsomCache(): void {
  usomCache.clear();
}

function getCachedRows(query: string): UsomApiRow[] | undefined {
  const entry = usomCache.get(query);
  if (!entry) return undefined;

  if (Date.now() - entry.cachedAt > CACHE_TTL_MS) {
    usomCache.delete(query);
    return undefined;
  }

  // Refresh insertion order so active queries stay cached under the 500-key cap
  usomCache.delete(query);
  usomCache.set(query, entry);
  return entry.rows;
}

function setCachedRows(query: string, rows: UsomApiRow[]): void {
  if (usomCache.has(query)) {
    usomCache.delete(query);
  }
  while (usomCache.size >= CACHE_MAX_KEYS) {
    const oldestKey = usomCache.keys().next().value;
    if (oldestKey === undefined) break;
    usomCache.delete(oldestKey);
  }
  usomCache.set(query, { cachedAt: Date.now(), rows });
}

function normalizeDomain(value: string): string {
  return value.trim().toLowerCase().replace(/\.+$/, '');
}

function normalizeUrlForMatch(value: string): string {
  let normalized = value.trim().toLowerCase().replace(/^https?:\/\//, '');
  if (normalized.startsWith('www.')) {
    normalized = normalized.slice(4);
  }
  return normalized.replace(/\/+$/, '');
}

function isValidUsomType(value: unknown): value is 'domain' | 'url' | 'ip' {
  return value === 'domain' || value === 'url' || value === 'ip';
}

function sanitizeApiRows(models: unknown[]): UsomApiRow[] {
  const rows: UsomApiRow[] = [];
  for (const item of models) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    if (typeof raw.url !== 'string' || !isValidUsomType(raw.type)) continue;

    const url = raw.url.trim();
    if (!url) continue;

    rows.push({
      url,
      type: raw.type,
      desc: typeof raw.desc === 'string' ? raw.desc.trim() : '',
      source: typeof raw.source === 'string' ? raw.source.trim() : '',
      date: typeof raw.date === 'string' ? raw.date.trim() : '',
      criticality_level:
        typeof raw.criticality_level === 'number' && Number.isFinite(raw.criticality_level)
          ? raw.criticality_level
          : 10,
    });
  }
  return rows;
}

function matchesTarget(
  row: UsomApiRow,
  target: { hostname: string; urlNoScheme: string },
): boolean {
  if (row.type === 'domain') {
    const rowDomain = normalizeDomain(row.url);
    if (!rowDomain || !target.hostname) return false;
    return rowDomain === target.hostname || target.hostname.endsWith(`.${rowDomain}`);
  }

  if (row.type === 'ip') {
    const rowIp = row.url.trim().toLowerCase();
    if (!rowIp || !target.hostname) return false;
    return rowIp === target.hostname;
  }

  const normRow = normalizeUrlForMatch(row.url);
  const normTarget = normalizeUrlForMatch(target.urlNoScheme);
  if (!normRow || !normTarget) return false;
  if (normTarget === normRow) return true;
  // Kayıtlı adresin alt sayfası ya da ek parametreli hali de aynı kayıttır.
  if (!normTarget.startsWith(normRow)) return false;
  const next = normTarget[normRow.length];
  return normRow.includes('?') ? next === '&' : next === '/' || next === '?';
}

function toUsomEntry(row: UsomApiRow): UsomEntry {
  return {
    url: row.url,
    type: row.type,
    desc: row.desc,
    descTitle: USOM_DESC_TITLES[row.desc] ?? (row.desc || 'Zararlı Bağlantı'),
    source: USOM_SOURCES[row.source] ?? (row.source || 'USOM'),
    date: row.date,
    criticality: row.criticality_level,
  };
}

function formatUsomDate(rawDate: string): string {
  const trimmed = rawDate.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match && match[1] && match[2] && match[3]) {
    return `${match[3]}.${match[2]}.${match[1]}`;
  }
  return trimmed;
}

/**
 * Verilen USOM satırlarını tek bir hedef (hostname + urlNoScheme) ile eşleştirir.
 * Sorgu (q, ağ çağrısı/önbellek) ile eşleştirmeyi ayırır: aynı registrable alan
 * adına ait birden çok URL için satırlar bir kez çekilir, her URL kendi
 * urlNoScheme'i ile ayrı değerlendirilir.
 */
function matchUsomRows(
  rows: UsomApiRow[],
  target: { hostname: string; urlNoScheme: string },
): UsomEntry[] {
  return rows
    .filter((row) =>
      matchesTarget(row, {
        hostname: normalizeDomain(target.hostname),
        urlNoScheme: target.urlNoScheme,
      })
    )
    .map(toUsomEntry)
    .sort((a, b) => {
      const critA = a.criticality > 0 ? a.criticality : 99;
      const critB = b.criticality > 0 ? b.criticality : 99;
      return critA - critB;
    });
}

export async function lookupUsom(
  target: { hostname: string; registrableDomain: string; urlNoScheme: string },
  timeoutMs: number,
): Promise<UsomResult> {
  const hostname = normalizeDomain(target.hostname);
  const registrable = normalizeDomain(target.registrableDomain);
  const query = registrable || hostname;

  if (!query) {
    return {
      checked: false,
      listed: false,
      entries: [],
      error: 'Geçersiz alan adı',
    };
  }

  try {
    let rows = getCachedRows(query);

    if (!rows) {
      const endpoint = `${USOM_API_BASE}?q=${encodeURIComponent(query)}&per-page=${USOM_PER_PAGE}`;
      const effectiveTimeout = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 3000;

      const response = await fetch(endpoint, {
        signal: AbortSignal.timeout(effectiveTimeout),
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) {
        return {
          checked: false,
          listed: false,
          entries: [],
          error: `USOM API hatası: HTTP ${response.status}`,
        };
      }

      const payload: unknown = await response.json();
      if (
        !payload ||
        typeof payload !== 'object' ||
        !Array.isArray((payload as { models?: unknown }).models)
      ) {
        return {
          checked: false,
          listed: false,
          entries: [],
          error: 'Geçersiz USOM API yanıtı',
        };
      }

      rows = sanitizeApiRows((payload as { models: unknown[] }).models);
      setCachedRows(query, rows);
    }

    const entries = matchUsomRows(rows, { hostname, urlNoScheme: target.urlNoScheme });

    return {
      checked: entries.length > 0 || rows.length < USOM_PER_PAGE,
      listed: entries.length > 0,
      entries,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'USOM sorgusu başarısız oldu';
    return {
      checked: false,
      listed: false,
      entries: [],
      error: message,
    };
  }
}

export function usomSignal(result: UsomResult, hostname: string): Signal | null {
  const primary = result.entries[0];
  if (!result.listed || !primary) {
    return null;
  }

  const formattedDate = formatUsomDate(primary.date);
  const datePart = formattedDate ? ` (${formattedDate})` : '';

  return {
    id: 'threat_intel.usom',
    category: 'official_source',
    source: 'rule',
    weight: weightOf('threat_intel.usom'),
    severity: 'critical',
    title: 'USOM kara listesinde',
    detail: `Bu adres T.C. Siber Güvenlik Başkanlığı (USOM) zararlı bağlantılar listesinde ${primary.descTitle} olarak kayıtlı${datePart}.`,
    evidence: `usom: ${primary.url || hostname} | ${primary.desc} | ${primary.source} | ${primary.date}`,
  };
}

export function usomNote(result: UsomResult): Signal | null {
  if (!result.checked || result.listed) {
    return null;
  }

  return {
    id: 'threat_intel.usom_clean',
    category: 'official_source',
    source: 'rule',
    weight: 0,
    severity: 'info',
    title: 'USOM listesinde yok',
    detail:
      'Bu adres USOM zararlı bağlantılar listesinde bulunamadı; ancak listede olmaması güvenli olduğu anlamına gelmez — yeni açılmış oltalama siteleri henüz listede olmayabilir.',
  };
}

/** Check both endpoints. Never report clean on a failed or incomplete lookup. */
export async function checkTargets(
  findings: UrlFinding[], lookup: typeof lookupUsom, budget: () => number
) {
  const queues = new Map<string, Promise<void>>();
  await Promise.all(findings.map(async finding => {
    const targets = new Map<string, URL>();
    for (const raw of [finding.input, finding.finalUrl]) {
      const parsed = raw && normalizeUrl(raw);
      if (parsed) targets.set(parsed.host + parsed.pathname + parsed.search, parsed);
    }
    const results: UsomResult[] = [];
    for (const [urlNoScheme, parsed] of targets) {
      const hostname = parsed.hostname;
      const registrableDomain = getDomain(hostname) ?? hostname;
      // Serialize per domain so the second request can reuse the first page.
      const task = (queues.get(registrableDomain) ?? Promise.resolve()).then(async () => {
        try {
          const ms = budget();
          if (ms > 0) {
            results.push(await lookup({ hostname, registrableDomain, urlNoScheme: urlNoScheme.replace(/\/+$/, '') }, ms));
            return;
          }
        } catch { /* preserve the other endpoint's result */ }
        results.push({ checked: false, listed: false, entries: [] });
      });
      queues.set(registrableDomain, task);
      await task;
    }
    if (!results.length) return;
    const hit = results.find(r => r.listed);
    const result = hit ?? results.find(r => !r.checked) ?? results[0];
    finding.usom = result;
    const signal = usomSignal(result, finding.hostname) ?? usomNote(result);
    if (signal) finding.signals.push(signal);
  }));
}
