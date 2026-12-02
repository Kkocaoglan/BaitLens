// lib/analyzers/qr.ts
import { normalizeUrl, severityFor } from '@/lib/analyzers/url';
import { weightOf } from '@/lib/config';
import type { Signal } from '@/lib/types';

export type QrKind = 'url' | 'sms' | 'tel' | 'mailto' | 'wifi' | 'geo' | 'text' | 'dangerous';

export interface QrPayloadInfo {
  raw: string;
  kind: QrKind;
  url?: string;
  display: string;
  warnings: string[];
}

const MAX_RAW_CHARS = 2000;
const MAX_DISPLAY_CHARS = 200;
const MAX_DECODED_QRS = 3;

const DANGEROUS_SCHEMES = [
  'javascript:',
  'data:',
  'vbscript:',
  'file:',
  'intent:',
  'about:',
  'blob:',
];

function sanitizeDisplay(value: string): string {
  const singleLine = value
    .replace(/[\u0000-\u001F\u007F-\u009F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (singleLine.length <= MAX_DISPLAY_CHARS) {
    return singleLine;
  }
  return `${singleLine.slice(0, MAX_DISPLAY_CHARS - 1)}…`;
}

function splitUnescaped(input: string, delimiter: string): string[] {
  const parts: string[] = [];
  let current = '';
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (escaped) {
      current += ch;
      escaped = false;
    } else if (ch === '\\') {
      escaped = true;
    } else if (ch === delimiter) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts;
}

function parseWifiPayload(trimmed: string): { ssid: string; hasPassword: boolean } {
  const body = trimmed.replace(/^wifi:/i, '');
  const tokens = splitUnescaped(body, ';');
  let ssid = '';
  let hasPassword = false;

  for (const token of tokens) {
    const colonIdx = token.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = token.slice(0, colonIdx).trim().toUpperCase();
    const val = token.slice(colonIdx + 1);
    if (key === 'S') {
      ssid = val;
    } else if (key === 'P' && val.length > 0) {
      hasPassword = true;
    }
  }

  return { ssid, hasPassword };
}

/**
 * WIFI: payload'ındaki P:<şifre> alanını P:**** ile değiştirir; diğer tüm
 * alanlar (SSID, güvenlik türü, kaçış karakterleri dahil) bayt-bayt korunur.
 * Maskeli sürümün kendisi de geçerli bir WIFI payload'ıdır (P:**** boş değil).
 */
export function maskWifiPassword(raw: string): string {
  const trimmed = raw.trim();
  const match = /^wifi:/i.exec(trimmed);
  if (!match) {
    return raw;
  }

  const prefixLen = match[0].length;
  let out = trimmed.slice(0, prefixLen);
  const body = trimmed.slice(prefixLen);

  let currentKey = '';
  let inValue = false;
  let masking = false;
  let maskedOnce = false;
  let i = 0;
  while (i < body.length) {
    const ch = body[i]!;
    if (ch === '\\') {
      // Kaçış dizisi: P değerindeyse maskelenir, değilse aynen kopyalanır.
      if (!masking) {
        out += ch + (body[i + 1] ?? '');
      }
      i += 2;
      continue;
    }
    if (ch === ';') {
      out += ch;
      currentKey = '';
      inValue = false;
      masking = false;
      maskedOnce = false;
      i += 1;
      continue;
    }
    if (ch === ':') {
      out += ch;
      inValue = true;
      masking = currentKey.trim().toUpperCase() === 'P';
      maskedOnce = false;
      i += 1;
      continue;
    }
    if (!inValue) {
      currentKey += ch;
      out += ch;
      i += 1;
      continue;
    }
    if (masking) {
      if (!maskedOnce) {
        // P değerinin ilk karakteri yerine maske yazılır; değer sonuna kadar
        // (kaçış dizileri dahil) hiçbir karakter kopyalanmaz.
        out += '****';
        maskedOnce = true;
      }
    } else {
      out += ch;
    }
    i += 1;
  }
  return out;
}

function looksLikeBareDomain(text: string): boolean {
  if (!text || /\s/.test(text)) return false;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return false;

  const authority = text.split(/[/?#]/)[0] ?? '';
  if (!authority || authority.includes('@')) return false;

  const portMatch = authority.match(/^([^:]+)(?::(\d{1,5}))?$/);
  if (!portMatch || !portMatch[1]) return false;

  const host = portMatch[1];
  if (host.startsWith('.') || host.endsWith('.')) return false;

  const labels = host.split('.');
  if (labels.length < 2) return false;

  const labelPattern = /^[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?$/u;
  if (!labels.every((label) => labelPattern.test(label))) return false;

  const tld = labels[labels.length - 1] ?? '';
  return /^[a-z]{2,24}$/i.test(tld) || /^xn--[a-z0-9-]{2,}$/i.test(tld);
}

function hasDangerousScheme(trimmed: string): boolean {
  const compactLower = trimmed.replace(/[\u0000-\u0020\u007F-\u009F]/g, '').toLowerCase();
  const directLower = trimmed.toLowerCase();
  return DANGEROUS_SCHEMES.some(
    (scheme) => compactLower.startsWith(scheme) || directLower.startsWith(scheme),
  );
}

export function classifyQrPayload(raw: string): QrPayloadInfo {
  const trimmed = raw.trim().slice(0, MAX_RAW_CHARS);

  if (!trimmed) {
    return {
      raw: '',
      kind: 'text',
      display: '',
      warnings: [],
    };
  }

  if (hasDangerousScheme(trimmed)) {
    return {
      raw: trimmed,
      kind: 'dangerous',
      display: sanitizeDisplay(trimmed),
      warnings: ['Bu QR kod tarayıcıda kod çalıştırabilecek tehlikeli şema içeriyor.'],
    };
  }

  if (/^sms(?:to)?:/i.test(trimmed)) {
    const rest = trimmed.replace(/^sms(?:to)?:/i, '').replace(/^\/+/, '');
    const numberPart = (rest.split(/[?:;&]/)[0] ?? '').trim();
    const safeNumber = numberPart ? sanitizeDisplay(numberPart) : '';
    const warning = safeNumber
      ? `QR kısa mesaj göndermeye yönlendiriyor; numara: ${safeNumber}; ücretli/premium olabilir.`
      : 'QR kısa mesaj göndermeye yönlendiriyor; ücretli/premium olabilir.';

    return {
      raw: trimmed,
      kind: 'sms',
      display: sanitizeDisplay(trimmed),
      warnings: [warning],
    };
  }

  if (/^tel:/i.test(trimmed)) {
    const numberPart = sanitizeDisplay(trimmed.replace(/^tel:/i, '').replace(/^\/+/, ''));
    const warning = numberPart
      ? `QR telefon araması başlatmaya yönlendiriyor; numara: ${numberPart}; tanımadığınız veya ücretli numaralara dikkat edin.`
      : 'QR telefon araması başlatmaya yönlendiriyor; tanımadığınız veya ücretli numaralara dikkat edin.';

    return {
      raw: trimmed,
      kind: 'tel',
      display: sanitizeDisplay(trimmed),
      warnings: [warning],
    };
  }

  if (/^mailto:/i.test(trimmed)) {
    return {
      raw: trimmed,
      kind: 'mailto',
      display: sanitizeDisplay(trimmed),
      warnings: [],
    };
  }

  if (/^wifi:/i.test(trimmed)) {
    const { ssid, hasPassword } = parseWifiPayload(trimmed);
    const safeSsid = sanitizeDisplay(ssid) || 'Bilinmeyen ağ';
    const maskedDisplay = sanitizeDisplay(
      `Wi-Fi: ${safeSsid}${hasPassword ? ' (şifre: ****)' : ''}`,
    );
    const warning = `Bilinmeyen Wi-Fi ağına otomatik bağlanma - ortadaki adam riski (ağ: ${safeSsid}${
      hasPassword ? '; şifre: ****' : ''
    }).`;

    return {
      raw: trimmed,
      kind: 'wifi',
      display: maskedDisplay,
      warnings: [warning],
    };
  }

  if (/^geo:/i.test(trimmed)) {
    return {
      raw: trimmed,
      kind: 'geo',
      display: sanitizeDisplay(trimmed),
      warnings: [],
    };
  }

  if (/^https?:\/\//i.test(trimmed) || looksLikeBareDomain(trimmed)) {
    const parsed = normalizeUrl(trimmed);
    if (parsed && (parsed.protocol === 'http:' || parsed.protocol === 'https:')) {
      return {
        raw: trimmed,
        kind: 'url',
        url: parsed.href,
        display: sanitizeDisplay(parsed.href),
        warnings: [],
      };
    }
  }

  return {
    raw: trimmed,
    kind: 'text',
    display: sanitizeDisplay(trimmed),
    warnings: [],
  };
}

function nonUrlTitleForKind(kind: 'sms' | 'tel' | 'wifi'): string {
  switch (kind) {
    case 'sms':
      return 'QR kod kısa mesaj göndermeye yönlendiriyor';
    case 'tel':
      return 'QR kod telefon araması başlatmaya yönlendiriyor';
    case 'wifi':
      return 'QR kod Wi-Fi ağına bağlanmaya yönlendiriyor';
  }
}

export function qrSignals(infos: QrPayloadInfo[]): Signal[] {
  const signals: Signal[] = [];

  for (const info of infos) {
    if (info.kind === 'dangerous') {
      const weight = weightOf('qr.dangerous_scheme');
      signals.push({
        id: 'qr.dangerous_scheme',
        category: 'domain',
        source: 'rule',
        weight,
        severity: severityFor(weight),
        title: 'QR kodda tehlikeli bağlantı şeması',
        detail:
          info.warnings[0] ??
          'QR kod tarayıcıda kod çalıştırabilecek tehlikeli şema içeriyor; bu bağlantıyı açmayın.',
        evidence: info.display,
      });
    } else if (info.kind === 'sms' || info.kind === 'tel' || info.kind === 'wifi') {
      const weight = weightOf('qr.non_url_payload');
      signals.push({
        id: 'qr.non_url_payload',
        category: 'language',
        source: 'rule',
        weight,
        severity: severityFor(weight),
        title: nonUrlTitleForKind(info.kind),
        detail:
          info.warnings.join(' ') ||
          'QR kod doğrudan web bağlantısı yerine cihaz eylemi tetikleyen bir komut içeriyor.',
        evidence: info.display,
      });
    }
  }

  return signals;
}

function cropRgba(
  data: Uint8ClampedArray,
  imgWidth: number,
  x: number,
  y: number,
  w: number,
  h: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < h; row++) {
    const start = ((y + row) * imgWidth + x) * 4;
    const end = start + w * 4;
    out.set(data.subarray(start, end), row * w * 4);
  }
  return out;
}

export function decodeQrFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  decoder: (d: Uint8ClampedArray, w: number, h: number) => { data: string } | null,
): string[] {
  if (width <= 0 || height <= 0 || data.length < width * height * 4) {
    return [];
  }

  const results: string[] = [];
  const seen = new Set<string>();

  const recordResult = (decoded: { data: string } | null): boolean => {
    if (!decoded || typeof decoded.data !== 'string' || decoded.data.length === 0) {
      return false;
    }
    if (!seen.has(decoded.data)) {
      seen.add(decoded.data);
      results.push(decoded.data);
    }
    return results.length >= MAX_DECODED_QRS;
  };

  if (recordResult(decoder(data, width, height))) {
    return results;
  }

  const halfW = Math.floor(width / 2);
  const halfH = Math.floor(height / 2);

  const regions: Array<{ x: number; y: number; w: number; h: number }> = [
    { x: 0, y: 0, w: halfW, h: halfH },
    { x: halfW, y: 0, w: width - halfW, h: halfH },
    { x: 0, y: halfH, w: halfW, h: height - halfH },
    { x: halfW, y: halfH, w: width - halfW, h: height - halfH },
    {
      x: Math.floor((width - halfW) / 2),
      y: Math.floor((height - halfH) / 2),
      w: halfW,
      h: halfH,
    },
  ];

  for (const region of regions) {
    if (region.w <= 0 || region.h <= 0) continue;
    const cropped = cropRgba(data, width, region.x, region.y, region.w, region.h);
    if (recordResult(decoder(cropped, region.w, region.h))) {
      return results;
    }
  }

  return results;
}
