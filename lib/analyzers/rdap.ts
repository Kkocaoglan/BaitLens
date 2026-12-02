// lib/analyzers/rdap.ts
import { weightOf } from '@/lib/config';
import type { Severity, Signal } from '@/lib/types';

interface RdapEvent {
  eventAction?: unknown;
  eventDate?: unknown;
}

interface RdapResponse {
  events?: unknown;
}

const MS_PER_DAY = 86_400_000;
const YOUNG_DOMAIN_THRESHOLD_DAYS = 30;

function severityFromWeight(weight: number): Severity {
  if (weight >= 0.8) return 'critical';
  if (weight >= 0.6) return 'high';
  if (weight >= 0.3) return 'medium';
  if (weight >= 0.15) return 'low';
  return 'info';
}

export async function domainAgeDays(
  registrableDomain: string,
  timeoutMs: number,
): Promise<number | undefined> {
  const domain = registrableDomain.trim().toLowerCase();
  if (!domain || !/^[a-z0-9.-]+$/.test(domain) || !domain.includes('.')) {
    return undefined;
  }

  try {
    const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
      method: 'GET',
      headers: { accept: 'application/rdap+json, application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return undefined;
    }

    const data = (await res.json()) as RdapResponse;
    if (!data || !Array.isArray(data.events)) {
      return undefined;
    }

    for (const rawEvent of data.events) {
      const event = rawEvent as RdapEvent;
      if (
        typeof event?.eventAction === 'string' &&
        event.eventAction.toLowerCase() === 'registration' &&
        typeof event.eventDate === 'string'
      ) {
        const regMs = Date.parse(event.eventDate);
        if (!Number.isFinite(regMs)) {
          return undefined;
        }
        const diffMs = Date.now() - regMs;
        return Math.max(0, Math.floor(diffMs / MS_PER_DAY));
      }
    }

    return undefined;
  } catch {
    return undefined;
  }
}

export function domainAgeSignal(days: number | undefined, domain: string): Signal | null {
  if (days === undefined || !Number.isFinite(days) || days >= YOUNG_DOMAIN_THRESHOLD_DAYS) {
    return null;
  }

  const age = Math.max(0, Math.floor(days));
  const weight = weightOf('domain.young');

  return {
    id: 'domain.young',
    category: 'domain',
    severity: severityFromWeight(weight),
    weight,
    title: 'Yeni kayıt edilmiş alan adı',
    detail: `${domain} alan adı yalnızca ${age} gün önce kayıt edilmiş. Yeni kayıtlı alan adları oltalama saldırılarında sıkça kullanılır.`,
    evidence: `${domain} (${age} gün)`,
    source: 'rule',
  };
}
