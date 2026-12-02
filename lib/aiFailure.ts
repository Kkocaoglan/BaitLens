// lib/aiFailure.ts
// Kriz 3 — AI başarısızlık sınıflandırması ve kullanıcıya gösterilen Türkçe
// neden metinleri. Sunucu (pipeline) ve istemci (AiFallbackBanner) ortak
// kullanır; @google/genai SDK'sına bağımlı DEĞİLDİR (istemci paketine
// karışmaması için ayrı modül). Bkz. docs/HACKATHON.md.
import type { AiFailureKind, AnalysisReport } from '@/lib/types';

// Şartnamedeki birebir Türkçe neden metinleri.
export const AI_FAILURE_MESSAGES: Record<AiFailureKind, string> = {
  quota: 'Yapay zekâ servisinin ücretsiz kotası doldu',
  timeout: 'Yapay zekâ servisi zamanında yanıt vermedi',
  unavailable: 'Yapay zekâ servisine ulaşılamadı',
  no_key: 'Yapay zekâ servisi yapılandırılmamış',
  invalid_response: 'Yapay zekâ servisi geçersiz yanıt döndürdü',
  simulated: 'Demo: yapay zekâ servisinin çöktüğü taklit edildi',
};

// Simülasyon türüne özel neden metni (quota taklidi ayrı yazılır).
export const SIMULATED_QUOTA_MESSAGE =
  'Demo: yapay zekâ servisinin ücretsiz kotasının dolduğu taklit edildi';

export function failureMessageFor(
  kind: AiFailureKind,
  simulateKind?: 'outage' | 'quota'
): string {
  if (kind === 'simulated' && simulateKind === 'quota') {
    return SIMULATED_QUOTA_MESSAGE;
  }
  return AI_FAILURE_MESSAGES[kind];
}

// --- İngilizce sürümler (i18n: lang==='en' raporları için) ---
export const AI_FAILURE_MESSAGES_EN: Record<AiFailureKind, string> = {
  quota: 'The AI service free quota is exhausted',
  timeout: 'The AI service did not respond in time',
  unavailable: 'The AI service could not be reached',
  no_key: 'The AI service is not configured',
  invalid_response: 'The AI service returned an invalid response',
  simulated: 'Demo: an AI service outage was simulated',
};

export const SIMULATED_QUOTA_MESSAGE_EN =
  "Demo: the AI service's free quota exhaustion was simulated";

// failureMessageFor'un İngilizce karşılığı; ham Türkçe mesaj eşleşmezse
// tür bazlı çeviri kullanılır.
export function failureMessageEnFor(
  kind: AiFailureKind,
  trMessage?: string
): string {
  if (kind === 'simulated' && trMessage === SIMULATED_QUOTA_MESSAGE) {
    return SIMULATED_QUOTA_MESSAGE_EN;
  }
  return AI_FAILURE_MESSAGES_EN[kind];
}

// İstemci bandı metinlerinin İngilizce sürümleri (AiFallbackView).
export const AI_FALLBACK_TITLE_EN =
  'AI analysis failed; rule-based fallback analysis was used';

export const AI_FALLBACK_INFO_EN =
  'The report was produced in full with domain, USOM blacklist, redirect chain, landing page and Turkish language pattern checks. Language interpretation specific to AI is not present in this report.';

export const AI_OFF_NOTE_EN =
  'AI-off mode: only rule-based analysis was used (your choice)';

export const AI_FALLBACK_RETRY_LABEL_EN = 'Retry with AI';

// Ham hata (mesaj metni, hata nesnesi veya SDK hatası) → AiFailureKind.
// Öncelik: anahtar yok > zaman aşımı > kota > geçersiz yanıt > ulaşılamadı.
export function classifyAiFailure(raw: unknown): AiFailureKind {
  if (raw === null || raw === undefined) {
    return 'unavailable';
  }

  // SDK hataları sayısal status/code taşıyabilir (ApiError).
  if (typeof raw === 'object') {
    const fields = raw as { status?: unknown; code?: unknown };
    const status =
      typeof fields.status === 'number' && Number.isFinite(fields.status)
        ? fields.status
        : typeof fields.code === 'number' && Number.isFinite(fields.code)
          ? fields.code
          : undefined;
    if (status === 429) return 'quota';
    if (status === 401 || status === 403) return 'no_key';
    if (status !== undefined && status >= 500) return 'unavailable';
    if (typeof fields.status === 'string') {
      return classifyAiFailure(fields.status);
    }
  }

  const text = raw instanceof Error ? raw.message : String(raw);
  const lowered = text.toLowerCase();

  if (lowered.includes('no_api_key') || lowered.includes('no api key') || lowered.includes('api key')) {
    return 'no_key';
  }
  if (
    lowered === 'timeout' ||
    lowered.includes('timeout') ||
    lowered.includes('timed out') ||
    lowered.includes('abort')
  ) {
    return 'timeout';
  }
  if (
    lowered.includes('429') ||
    lowered.includes('resource_exhausted') ||
    lowered.includes('resource exhausted') ||
    lowered.includes('quota') ||
    lowered.includes('rate limit') ||
    lowered.includes('rate_limit')
  ) {
    return 'quota';
  }
  if (
    lowered.includes('invalid_ai_json') ||
    lowered.includes('invalid_response') ||
    lowered.includes('invalid json') ||
    lowered.includes('unexpected token') ||
    lowered.includes('json')
  ) {
    return 'invalid_response';
  }
  if (lowered.includes('401') || lowered.includes('403') || lowered.includes('permission')) {
    return 'no_key';
  }
  // 5xx, ağ hatası, fetch hatası ve diğer tüm durumlarda: servise ulaşılamadı.
  return 'unavailable';
}

// Yedek bandı ile 'AI kapalı modu' satırının ortak görünüm modeli.
// Sunucu raporundaki ai alanından saf türetim — render testi olmayan node
// test ortamında bu fonksiyon üzerinden test edilir (bkz. tests/crisis3.test.ts).
export type AiFallbackView =
  | { kind: 'none' }
  | {
      kind: 'fallback';
      title: string;
      reason: string;
      info: string;
      retryLabel: string;
    }
  | { kind: 'ai-off'; note: string };

// Birebir bant başlığı (şartname: değiştirilemez).
export const AI_FALLBACK_TITLE =
  'AI analizi yapılamadı, kural tabanlı yedek analiz kullanıldı';

export const AI_FALLBACK_INFO =
  'Rapor; alan adı, USOM kara listesi, yönlendirme zinciri, hedef sayfa ve Türkçe dil kalıbı kontrolleriyle eksiksiz üretildi. Yapay zekâya özgü dil yorumu bu raporda yok.';

export const AI_OFF_NOTE =
  'AI kapalı modu: yalnız kural tabanlı analiz kullanıldı (sizin seçiminiz)';

export const AI_FALLBACK_RETRY_LABEL = 'Yapay zekâ ile tekrar dene';

// i18n: yedek bandı ÇERÇEVE metinlerinin İngilizce karşılıkları.
// failureMessage (raporun motor üretimi nedeni) dil bağımsızdır; yalnızca
// çerçeve metinleri dile göre seçilir (varsayılan TR — mevcut davranış).
// (İngilizce çerçeve metinleri yukarıda dışa açık sabitler olarak tanımlı.)

export function aiFallbackView(
  report: Pick<AnalysisReport, 'ai'>,
  lang: 'tr' | 'en' = 'tr'
): AiFallbackView {
  const ai = report.ai;
  if (ai?.fallback === true) {
    return {
      kind: 'fallback',
      title: lang === 'en' ? AI_FALLBACK_TITLE_EN : AI_FALLBACK_TITLE,
      reason: ai.failureMessage || failureMessageFor(ai.failureKind ?? 'unavailable'),
      info: lang === 'en' ? AI_FALLBACK_INFO_EN : AI_FALLBACK_INFO,
      retryLabel: lang === 'en' ? AI_FALLBACK_RETRY_LABEL_EN : AI_FALLBACK_RETRY_LABEL,
    };
  }
  if (ai?.used === false && ai?.requested === false) {
    return { kind: 'ai-off', note: lang === 'en' ? AI_OFF_NOTE_EN : AI_OFF_NOTE };
  }
  return { kind: 'none' };
}
