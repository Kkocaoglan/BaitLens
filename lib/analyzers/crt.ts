// lib/analyzers/crt.ts
import { APP_USER_AGENT } from '@/lib/brand';

const MAX_CRT_BYTES = 2 * 1024 * 1024;
const MS_PER_DAY = 86_400_000;

interface CrtEntry {
  not_before?: unknown;
  entry_timestamp?: unknown;
  name_value?: unknown;
}

function parseCrtTimestamp(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  let iso = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso)) {
    iso += 'Z';
  }
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : undefined;
}

async function readJsonStreamUpTo(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<string | undefined> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      if (totalBytes + value.byteLength > maxBytes) {
        await reader.cancel().catch(() => {});
        return undefined;
      }
      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // okuyucu kilidi zaten serbest bırakılmış olabilir
    }
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(combined);
}

export async function certAgeDays(
  registrableDomain: string,
  timeoutMs: number,
  now?: Date,
): Promise<number | undefined> {
  try {
    const domain = registrableDomain.trim().toLowerCase();
    if (!domain) return undefined;

    const url = `https://crt.sh/?q=${encodeURIComponent(domain)}&output=json`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(Math.max(0, timeoutMs)),
      headers: {
        accept: 'application/json',
        'user-agent': APP_USER_AGENT,
      },
    });

    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return undefined;
    }

    let rawText: string | undefined;
    if (res.body) {
      rawText = await readJsonStreamUpTo(res.body, MAX_CRT_BYTES);
    } else if (typeof res.text === 'function') {
      const text = await res.text();
      if (new TextEncoder().encode(text).byteLength <= MAX_CRT_BYTES) {
        rawText = text;
      }
    }

    if (!rawText) return undefined;

    const parsed: unknown = JSON.parse(rawText);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return undefined;
    }

    let earliestMs: number | undefined;
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as CrtEntry;
      const ms = parseCrtTimestamp(entry.not_before);
      if (ms !== undefined && (earliestMs === undefined || ms < earliestMs)) {
        earliestMs = ms;
      }
    }

    if (earliestMs === undefined) return undefined;

    const nowMs = (now ?? new Date()).getTime();
    return Math.max(0, Math.floor((nowMs - earliestMs) / MS_PER_DAY));
  } catch {
    return undefined;
  }
}
