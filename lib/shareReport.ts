// lib/shareReport.ts — F2: sunucusuz paylaşılabilir rapor özeti.
// Özet JSON → UTF-8 → base64url ile kodlanır; bağlantı '/r#<kod>' biçimindedir
// ve fragment sunucuya hiç gitmez. GİZLİLİK: analiz edilen METİN, tam URL ve
// kişisel veri bu özete ASLA konmaz — yalnız sonuç alanları ve ilk bağlantının
// yalnızca kayıtlı alan adı (registrableDomain) taşınır.
import { APP_NAME } from '@/lib/brand';
import type { AnalysisReport, InputKind, RiskBand } from '@/lib/types';

// Kodlama sürümü; çözücü bilinmeyen sürümü reddeder.
const SHARE_FORMAT_VERSION = 1 as const;

export interface ShareSummary {
  v: typeof SHARE_FORMAT_VERSION;
  /** Risk skoru 0-100 */
  score: number;
  band: RiskBand;
  /** Karar başlığı, örn. 'Yüksek oltalama riski' */
  verdict: string;
  /** Ağırlığı en yüksek sinyallerin başlıkları (en fazla 3) */
  signals: string[];
  /** İlk öneriler (en fazla 3) */
  advice: string[];
  /** Alan adı güveni bileşeni puanı (varsa) */
  domainTrust?: number;
  /** İçerik riski bileşeni puanı (varsa) */
  contentRisk?: number;
  /** Analizin ISO tarihi */
  at: string;
  /** Girdi türleri */
  kinds: InputKind[];
  /** İlk bağlantının kayıtlı alan adı (yalnızca alan adı; tam URL asla) */
  domainName?: string;
}

const BAND_LABELS: Record<RiskBand, string> = {
  low: 'Düşük risk',
  suspicious: 'Şüpheli',
  high: 'Yüksek risk',
};

export function bandLabel(band: RiskBand): string {
  return BAND_LABELS[band] ?? 'Bilinmiyor';
}

/** Rapordan paylaşıma uygun kompakt özet üretir. Saf fonksiyon. */
export function buildShareSummary(report: AnalysisReport): ShareSummary {
  const signals = report.signals
    .filter((s) => s.weight > 0 && typeof s.title === 'string' && s.title.length > 0)
    // Ağırlığı en yüksek olanlar önce (eşit ağırlıkta rapor sırası korunur).
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map((s) => s.title);

  const advice = report.recommendations
    .filter((r) => typeof r === 'string' && r.length > 0)
    .slice(0, 3);

  // GİZLİLİK: yalnızca registrableDomain; yol, sorgu ve şema asla paylaşılmaz.
  const rawDomain = report.urls[0]?.registrableDomain;
  const domainName =
    typeof rawDomain === 'string' && rawDomain.trim().length > 0
      ? rawDomain.trim().toLowerCase()
      : undefined;

  return {
    v: SHARE_FORMAT_VERSION,
    score: Math.max(0, Math.min(100, Math.round(report.riskScore))),
    band: report.band,
    verdict: report.verdictTitle,
    signals,
    advice,
    ...(report.trust && Number.isFinite(report.trust.domain?.score)
      ? { domainTrust: Math.round(report.trust.domain.score) }
      : {}),
    ...(report.trust && Number.isFinite(report.trust.content?.score)
      ? { contentRisk: Math.round(report.trust.content.score) }
      : {}),
    at: report.createdAt,
    kinds: report.inputKinds,
    ...(domainName ? { domainName } : {}),
  };
}

// --- kodlama -----------------------------------------------------------------

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  // Node (>=16) ve tarayıcıda btoa bulunur; test ortamı node'dur.
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(code: string): Uint8Array | null {
  const normalized = code.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

/** Özeti base64url koduna çevirir. Bozuk girdide boş string döner. */
export function encodeShareSummary(summary: ShareSummary): string {
  try {
    const json = JSON.stringify(summary);
    return bytesToBase64Url(new TextEncoder().encode(json));
  } catch {
    return '';
  }
}

const VALID_KINDS: readonly InputKind[] = ['text', 'url', 'image'];

function isValidKindArray(value: unknown): value is InputKind[] {
  return (
    Array.isArray(value) &&
    value.every((k) => VALID_KINDS.includes(k as InputKind))
  );
}

/** Kodu çözer ve doğrulanan özeti döner; bozuk/eksik girdide null döner (çökmez). */
export function decodeShareSummary(code: string): ShareSummary | null {
  if (typeof code !== 'string' || code.trim().length === 0 || code.length > 20000) {
    return null;
  }
  const bytes = base64UrlToBytes(code.trim());
  if (!bytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const s = parsed as Record<string, unknown>;
  if (s.v !== SHARE_FORMAT_VERSION) return null;
  if (typeof s.score !== 'number' || !Number.isFinite(s.score)) return null;
  if (s.band !== 'low' && s.band !== 'suspicious' && s.band !== 'high') return null;
  if (typeof s.verdict !== 'string') return null;
  if (!Array.isArray(s.signals) || !s.signals.every((x) => typeof x === 'string')) return null;
  if (!Array.isArray(s.advice) || !s.advice.every((x) => typeof x === 'string')) return null;
  if (typeof s.at !== 'string') return null;
  if (!isValidKindArray(s.kinds)) return null;

  return {
    v: SHARE_FORMAT_VERSION,
    score: Math.max(0, Math.min(100, Math.round(s.score))),
    band: s.band,
    verdict: s.verdict,
    signals: s.signals.slice(0, 5),
    advice: s.advice.slice(0, 5),
    ...(typeof s.domainTrust === 'number' && Number.isFinite(s.domainTrust)
      ? { domainTrust: s.domainTrust }
      : {}),
    ...(typeof s.contentRisk === 'number' && Number.isFinite(s.contentRisk)
      ? { contentRisk: s.contentRisk }
      : {}),
    at: s.at,
    kinds: s.kinds,
    ...(typeof s.domainName === 'string' && s.domainName.trim().length > 0
      ? { domainName: s.domainName.trim().toLowerCase() }
      : {}),
  };
}

/** Paylaşım bağlantısı: '/r#<kod>' (origin verilirse mutlak URL). */
export function buildShareUrl(summary: ShareSummary, origin?: string): string {
  const code = encodeShareSummary(summary);
  if (!code) return '';
  const base = '/r';
  return origin ? `${origin}${base}#${code}` : `${base}#${code}`;
}

/** navigator.share için hazır metin: "Bu mesajı BaitLens ile kontrol ettim: …" */
export function buildShareText(summary: ShareSummary, url: string): string {
  const reason = summary.signals[0] ?? 'sonuç özeti';
  return `Bu mesajı ${APP_NAME} ile kontrol ettim: ${bandLabel(summary.band)} — ${reason}. Ayrıntı: ${url}`;
}
