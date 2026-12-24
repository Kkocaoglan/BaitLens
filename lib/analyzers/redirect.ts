// lib/analyzers/redirect.ts
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Agent } from 'undici';
import { APP_USER_AGENT } from '@/lib/brand';
import { LIMITS, weightOf } from '@/lib/config';
import type { Signal } from '@/lib/types';

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);
const ALLOWED_PORTS = new Set(['', '80', '443', '8080', '8443']);
const BLOCKED_ERROR = 'blocked_private_address';

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) {
    return null;
  }

  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) {
      return null;
    }
    octets.push(n);
  }

  if (
    octets[0] === undefined ||
    octets[1] === undefined ||
    octets[2] === undefined ||
    octets[3] === undefined
  ) {
    return null;
  }

  return [octets[0], octets[1], octets[2], octets[3]];
}

function isBlockedIpv4Octets(a: number, b: number, c: number): boolean {
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 0) return true; // 0.0.0.0/8 unspecified
  if (a >= 224 && a <= 239) return true; // 224.0.0.0/4 multicast
  if (a >= 240) return true; // 240.0.0.0/4 reserved & broadcast (255.255.255.255 dahil)
  // F12: özel amaçlı kalan IPv4 aralıkları
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol assignments
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  return false;
}

function parseIpv6Hextets(ip: string): number[] | null {
  const zoneIndex = ip.indexOf('%');
  const clean = (zoneIndex >= 0 ? ip.slice(0, zoneIndex) : ip).toLowerCase();
  if (!clean) {
    return null;
  }

  let normalized = clean;
  if (clean.includes('.')) {
    const lastColon = clean.lastIndexOf(':');
    if (lastColon === -1) {
      return null;
    }
    const ipv4Tail = clean.slice(lastColon + 1);
    const octets = parseIpv4Octets(ipv4Tail);
    if (octets === null) {
      return null;
    }
    const h6 = ((octets[0] << 8) | octets[1]).toString(16);
    const h7 = ((octets[2] << 8) | octets[3]).toString(16);
    normalized = `${clean.slice(0, lastColon + 1)}${h6}:${h7}`;
  }

  const doubleColonParts = normalized.split('::');
  if (doubleColonParts.length > 2) {
    return null;
  }

  let groups: string[];
  if (doubleColonParts.length === 2) {
    const leftRaw = doubleColonParts[0] ?? '';
    const rightRaw = doubleColonParts[1] ?? '';
    const left = leftRaw === '' ? [] : leftRaw.split(':');
    const right = rightRaw === '' ? [] : rightRaw.split(':');
    const missing = 8 - (left.length + right.length);
    if (missing < 1) {
      return null;
    }
    groups = [...left, ...Array<string>(missing).fill('0'), ...right];
  } else {
    groups = normalized.split(':');
    if (groups.length !== 8) {
      return null;
    }
  }

  const hextets: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) {
      return null;
    }
    hextets.push(Number.parseInt(group, 16));
  }

  return hextets.length === 8 ? hextets : null;
}

// F12: gömülü IPv4 çıkarımı — NAT64 (RFC 6052/8215), 6to4 (RFC 3056) ve Teredo
// (RFC 4380) adreslerinin içine gizlenen IPv4'ün aday okumaları. Her aday,
// tünelleme öneki özel bir adres aralığı olduğundan güvenli şekilde engellenir.
function embeddedIpv4Candidates(h: number[]): Array<[number, number, number, number]> {
  const candidates: Array<[number, number, number, number]> = [];
  const h0 = h[0] ?? 0;
  const h1 = h[1] ?? 0;
  const h2 = h[2] ?? 0;
  const h3 = h[3] ?? 0;
  const h4 = h[4] ?? 0;
  const h5 = h[5] ?? 0;
  const h6 = h[6] ?? 0;
  const h7 = h[7] ?? 0;

  const pushFromHextets = (hi: number, lo: number) => {
    const a = (hi >> 8) & 0xff;
    const b = hi & 0xff;
    const c = (lo >> 8) & 0xff;
    const d = lo & 0xff;
    candidates.push([a, b, c, d]);
  };

  // NAT64 well-known öneki 64:ff9b::/96 → IPv4 son 32 bitte (h6,h7)
  if (h0 === 0x64 && h1 === 0xff9b && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0) {
    pushFromHextets(h6, h7);
    return candidates;
  }

  // NAT64 yerel öneki 64:ff9b:1::/48 → hem RFC 8215 "son 32 bit" (h6,h7) hem
  // RFC 6052 /48 yerleşimi (h4,h5) aday olarak denetlenir
  if (h0 === 0x64 && h1 === 0xff9b && h2 === 1) {
    pushFromHextets(h6, h7);
    pushFromHextets(h4, h5);
    return candidates;
  }

  // 6to4 2002::/16 → IPv4 h1,h2
  if (h0 === 0x2002) {
    pushFromHextets(h1, h2);
    return candidates;
  }

  // Teredo 2001:0000::/32 → sunucu IPv4 (h2,h3); istemci IPv4 (h4,h5) obfuscate
  // edilmiştir (~), gerçek adres için bit düzeyinde ters çevrilir
  if (h0 === 0x2001 && h1 === 0) {
    pushFromHextets(h2, h3);
    pushFromHextets(~h4 & 0xffff, ~h5 & 0xffff);
    return candidates;
  }

  return candidates;
}

function isBlockedIp(address: string): boolean {
  const trimmed = address.trim();
  const unbracketed =
    trimmed.startsWith('[') && trimmed.endsWith(']') ? trimmed.slice(1, -1) : trimmed;

  const zoneIndex = unbracketed.indexOf('%');
  const withoutZone = zoneIndex >= 0 ? unbracketed.slice(0, zoneIndex) : unbracketed;
  const family = isIP(withoutZone);

  if (family === 4) {
    const octets = parseIpv4Octets(withoutZone);
    if (octets === null) {
      return true;
    }
    return isBlockedIpv4Octets(octets[0]!, octets[1]!, octets[2]!);
  }

  if (family === 6) {
    const h = parseIpv6Hextets(withoutZone);
    if (h === null) {
      return true;
    }

    const h0 = h[0] ?? 0;
    const h1 = h[1] ?? 0;
    const h2 = h[2] ?? 0;
    const h3 = h[3] ?? 0;
    const h4 = h[4] ?? 0;
    const h5 = h[5] ?? 0;
    const h6 = h[6] ?? 0;
    const h7 = h[7] ?? 0;

    const allZeroPrefix = h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0;

    if (allZeroPrefix && h5 === 0 && h6 === 0 && (h7 === 0 || h7 === 1)) {
      return true; // :: and ::1
    }
    if ((h0 & 0xfe00) === 0xfc00) {
      return true; // fc00::/7 unique local
    }
    if ((h0 & 0xffc0) === 0xfe80) {
      return true; // fe80::/10 link-local
    }
    if ((h0 & 0xff00) === 0xff00) {
      return true; // ff00::/8 multicast
    }
    if (allZeroPrefix && (h5 === 0xffff || h5 === 0)) {
      const v4A = (h6 >> 8) & 0xff;
      const v4B = h6 & 0xff;
      const v4C = (h7 >> 8) & 0xff;
      return isBlockedIpv4Octets(v4A, v4B, v4C);
    }

    // F12: NAT64 / 6to4 / Teredo tünellemelerinin içindeki gömülü IPv4 özel
    // bir adrese düşüyorsa reddet (SSRF atlatma kapısı).
    for (const [a, b, c] of embeddedIpv4Candidates(h)) {
      if (isBlockedIpv4Octets(a, b, c)) {
        return true;
      }
    }

    return false;
  }

  return true;
}

function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/\.+$/, '');
  if (!normalized) {
    return true;
  }
  if (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized === 'local' ||
    normalized.endsWith('.local') ||
    normalized === 'internal' ||
    normalized.endsWith('.internal')
  ) {
    return true;
  }
  return false;
}

// DNS çözümlemesi takıldığında tüm analiz boru hattını bloklamasın:
// tekil lookup sınırlı bir zaman aşımıyla yarıştırılır.
async function lookupWithTimeout(
  host: string
): Promise<Array<{ address: string; family: number }>> {
  const lookupPromise = lookup(host, { all: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      lookupPromise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('dns_timeout'));
        }, Math.max(1, LIMITS.dnsLookupTimeoutMs));
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    // Yarışı kaybeden (geç gelen) promise reddi process'i düşürmesin.
    lookupPromise.catch(() => undefined);
  }
}

async function validateHopTarget(targetUrl: string): Promise<string | undefined> {
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return 'invalid_url';
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    return BLOCKED_ERROR;
  }

  if (!ALLOWED_PORTS.has(parsed.port)) {
    return BLOCKED_ERROR;
  }

  const rawHost = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  const host =
    rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;

  if (isBlockedHostname(host)) {
    return BLOCKED_ERROR;
  }

  if (isIP(host) !== 0) {
    return isBlockedIp(host) ? BLOCKED_ERROR : undefined;
  }

  let resolved: Array<{ address: string; family: number }>;
  try {
    const result = await lookupWithTimeout(host);
    resolved = Array.isArray(result) ? result : [result];
  } catch (err) {
    return err instanceof Error && err.message ? err.message : 'dns_lookup_failed';
  }

  if (resolved.length === 0) {
    return 'dns_no_records';
  }

  for (const record of resolved) {
    if (isBlockedIp(record.address)) {
      return BLOCKED_ERROR;
    }
  }

  return undefined;
}

type LookupCallback = (err: Error | null, address: string | { address: string; family: number }[], family?: number) => void;

/**
 * Bağlantı kurulurken yapılan DNS sorgusu. Denetim ile istek ayrı sorgu yapsaydı, saldırgan
 * ilkine genel, ikincisine iç ağ adresi döndürebilirdi (DNS rebinding). Burada bağlanılacak
 * adresin kendisi denetlenir.
 */
export function guardedLookup(host: string, options: { all?: boolean }, callback: LookupCallback): void {
  lookupWithTimeout(host).then(
    (records) => {
      if (records.length === 0 || records.some((r) => isBlockedIp(r.address))) callback(new Error(BLOCKED_ERROR), []);
      else if (options.all) callback(null, records);
      else callback(null, records[0].address, records[0].family);
    },
    (err: Error) => callback(err, [])
  );
}

let agent: Agent | undefined;

/** Şüpheli adrese giden her istek bu seçenekle yapılır. */
export function pinnedFetchOptions(): RequestInit {
  agent ??= new Agent({ connect: { lookup: guardedLookup as never } });
  return { dispatcher: agent } as RequestInit;
}

/**
 * followRedirects'in her adımda kullandığı SSRF korumasının dışa açılmış hali:
 * şema, port, engellenen hostname ve DNS çözümlemesiyle özel IP denetimi.
 * Ayrı bir kopya değil; validateHopTarget ile aynı ortak mantığı çalıştırır.
 */
export async function checkUrlSafety(
  url: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const error = await validateHopTarget(url);
  return error === undefined ? { ok: true } : { ok: false, error };
}

function formatFetchError(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'TimeoutError') {
      return 'timeout';
    }
    return err.message || err.name || 'fetch_failed';
  }
  return String(err);
}

export async function followRedirects(
  url: string,
  opts: { maxHops: number; timeoutMs: number },
): Promise<{ chain: string[]; finalUrl: string; error?: string }> {
  const chain: string[] = [];
  const maxHops = Math.max(0, Math.floor(opts.maxHops));
  let currentUrl = url;

  for (let hop = 0; hop <= maxHops; hop++) {
    const targetError = await validateHopTarget(currentUrl);
    if (targetError !== undefined) {
      return {
        chain,
        finalUrl: chain[chain.length - 1] ?? url,
        error: targetError,
      };
    }

    chain.push(currentUrl);

    let res: Response;
    try {
      res = await fetch(currentUrl, {
        ...pinnedFetchOptions(),
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(opts.timeoutMs),
        headers: { 'user-agent': APP_USER_AGENT },
      });
    } catch (err) {
      return {
        chain,
        finalUrl: currentUrl,
        error: formatFetchError(err),
      };
    }

    const location = res.headers.get('location');
    await res.body?.cancel().catch(() => {});

    if (res.status < 300 || res.status >= 400 || !location) {
      return {
        chain,
        finalUrl: currentUrl,
      };
    }

    if (hop === maxHops) {
      return {
        chain,
        finalUrl: currentUrl,
        error: 'max_redirects_exceeded',
      };
    }

    let nextUrl: string;
    try {
      nextUrl = new URL(location, currentUrl).toString();
    } catch {
      return {
        chain,
        finalUrl: currentUrl,
        error: 'invalid_redirect_url',
      };
    }

    currentUrl = nextUrl;
  }

  return {
    chain,
    finalUrl: chain[chain.length - 1] ?? url,
  };
}

export function redirectSignals(
  chain: string[],
  registrableDomainOf: (u: string) => string,
): Signal[] {
  const signals: Signal[] = [];
  const domains: string[] = [];

  for (const entry of chain) {
    const domain = registrableDomainOf(entry).trim().toLowerCase();
    if (domain) {
      domains.push(domain);
    }
  }

  const distinctDomains = new Set(domains);
  if (distinctDomains.size > 1) {
    const transitions: string[] = [];
    for (const domain of domains) {
      if (transitions[transitions.length - 1] !== domain) {
        transitions.push(domain);
      }
    }
    const evidence = transitions.join(' -> ');

    signals.push({
      id: 'redirect.cross_domain',
      category: 'redirect',
      severity: 'medium',
      weight: weightOf('redirect.cross_domain'),
      title: 'Farklı alan adına yönlendirme',
      detail: `Bağlantı farklı alan adları arasında yönlendiriliyor (${evidence}).`,
      evidence,
      source: 'rule',
    });
  }

  const hops = Math.max(0, chain.length - 1);
  if (hops >= 3) {
    signals.push({
      id: 'redirect.too_many',
      category: 'redirect',
      severity: 'low',
      weight: weightOf('redirect.too_many'),
      title: 'Çoklu yönlendirme zinciri',
      detail: `Bağlantı hedef adrese ulaşmadan önce ${hops} kez yönlendirme yapıyor.`,
      evidence: `${hops} yönlendirme`,
      source: 'rule',
    });
  }

  return signals;
}
