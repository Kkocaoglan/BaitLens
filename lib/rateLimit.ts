// lib/rateLimit.ts
// F13 (QA): bellek içi, IP başına token bucket hız sınırı.
// - Genel sınır: dakikada 40 istek (toplu analizin 1600 ms aralığıyla
//   çalışabilmesi için 40/dk seçildi: 1600 ms → ~37,5 istek/dk).
// - AI açık istekler için ek sınır: dakikada 8 (ücretsiz Gemini kotası).
// - Aşımda 429 + Retry-After (saniye) döner; mesaj Türkçedir.
//
// ÖNEMLİ SINIR (raporda belirtildi): Bu sayaç bellek içidir ve Vercel
// serverless'ta örnekler (lambda instance) arasında PAYLAŞILMAZ. Her örnek
// kendi bütçesine sahiptir; gerçek bir global hız sınırı için Redis/Upstash
// gibi paylaşımlı bir depo gerekir. Buradaki amaç savunma derinliği:
// kötü niyetli istemciyi tek örnek içinde frenlemek.

export const RATE_LIMIT_PER_MINUTE = 40;
export const RATE_LIMIT_AI_PER_MINUTE = 8;

const MAX_TRACKED_KEYS = 5000; // Map'in sınırsız büyümesini engelleyen basit üst sınır

interface Bucket {
  tokens: number;
  updatedAt: number;
}

interface TakeResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

const buckets = new Map<string, Bucket>();

// Token bucket: kapasite = dakikalık limit; dolum hızı = limit / 60000 token/ms.
// İlk istekte kova tam doludur (kısa patlamalara izin verir) ama ortalama hız
// limitin üstüne çıkamaz.
function takeToken(key: string, perMinute: number, now: number): TakeResult {
  const refillPerMs = perMinute / 60000;
  const bucket = buckets.get(key) ?? { tokens: perMinute, updatedAt: now };
  const elapsedMs = Math.max(0, now - bucket.updatedAt);
  bucket.tokens = Math.min(perMinute, bucket.tokens + elapsedMs * refillPerMs);

  let allowed: boolean;
  let retryAfterSeconds = 0;
  if (bucket.tokens >= 1) {
    bucket.tokens -= 1;
    allowed = true;
  } else {
    allowed = false;
    retryAfterSeconds = Math.max(1, Math.ceil((1 - bucket.tokens) / refillPerMs / 1000));
  }
  bucket.updatedAt = now;
  buckets.set(key, bucket);
  return { allowed, retryAfterSeconds };
}

// IP anahtarı önceliği (QA2/Q12): önce Vercel'in istemci tarafından üzerine
// yazılamayan x-vercel-forwarded-for başlığı; sahtelenemeyen x-real-ip; en son
// x-forwarded-for'un İLK IP'si (proxy zincirinin başı). Hiçbiri yoksa
// 'bilinmeyen' (tek kova paylaşılır — en kötü durum).
export function clientIpFor(req: Request): string {
  const vercelForwarded = req.headers.get('x-vercel-forwarded-for');
  if (vercelForwarded) {
    const first = vercelForwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return 'bilinmeyen';
}

export type RateLimitScope = 'general' | 'ai';

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  scope: RateLimitScope;
}

/**
 * İstek için hız sınırı denetimi. Her istek genel kovadan, AI açık istekler
 * ayrıca AI kovasından token harcar; kova boşsa 429 için Retry-After döner.
 */
export function checkRateLimit(
  req: Request,
  opts: { aiEnabled?: boolean } = {}
): RateLimitDecision {
  const now = Date.now();
  const ip = clientIpFor(req);

  // Basit üst sınır: anahtar sayısı aşılırsa temizle (bellek koruması;
  // saldırı altında sınırın sıfırlanması, OOM'dan daha kabul edilebilir).
  if (buckets.size >= MAX_TRACKED_KEYS) {
    buckets.clear();
  }

  const general = takeToken(`general:${ip}`, RATE_LIMIT_PER_MINUTE, now);
  if (!general.allowed) {
    return { allowed: false, retryAfterSeconds: general.retryAfterSeconds, scope: 'general' };
  }
  if (opts.aiEnabled) return checkAiRateLimit(req);
  return { allowed: true, retryAfterSeconds: 0, scope: 'general' };
}

/** Yalnızca AI kovası; genel kova gövde okunmadan önce harcanmış olmalıdır. */
export function checkAiRateLimit(req: Request): RateLimitDecision {
  const ai = takeToken(`ai:${clientIpFor(req)}`, RATE_LIMIT_AI_PER_MINUTE, Date.now());
  return { allowed: ai.allowed, retryAfterSeconds: ai.retryAfterSeconds, scope: 'ai' };
}

// Yalnızca testler için: tüm kovaları sıfırlar.
export function resetRateLimits(): void {
  buckets.clear();
}
