// lib/ai/gemini.ts
// Server-only module: accesses process.env.GEMINI_API_KEY and @google/genai.
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { GenerateContentConfig } from '@google/genai';

import {
  RESPONSE_SCHEMA,
  buildPrompt,
  normalizeImageInput,
  sanitizeAiResult,
} from '@/lib/ai/shared';
import type { AiResult } from '@/lib/ai/shared';

// Geriye uyumluluk: tipler ve aiSignals eskiden bu modülden içe aktarılıyordu.
export { aiSignals } from '@/lib/ai/shared';
export type { AiResult, AiSeverity, AiTacticType } from '@/lib/ai/shared';

// Varsayılan model en hızlısıdır (ücretsiz katmanda doğrulanmış); zincir hız sırasındadır.
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

const MODEL_CHAIN: readonly string[] = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
];

function buildModelChain(): string[] {
  const envModel = process.env.GEMINI_MODEL?.trim();
  const chain = envModel ? [envModel, ...MODEL_CHAIN] : [...MODEL_CHAIN];
  return [...new Set(chain)];
}

const MAX_ERROR_CHARS = 300;

// İlk deneme, toplam zaman aşımı bütçesinin en fazla bu oranını kullanır;
// kalan süre zincirdeki sonraki modeller için saklanır.
const FIRST_ATTEMPT_BUDGET_RATIO = 0.6;

function truncateError(message: string): string {
  const trimmed = message.trim();
  return trimmed.length > MAX_ERROR_CHARS ? trimmed.slice(0, MAX_ERROR_CHARS) : trimmed;
}

type GeminiErrorKind =
  | 'model_unavailable'
  | 'invalid_argument'
  | 'service_unavailable'
  | 'timeout'
  | 'other';

// SDK ApiError'ı hem status/code hem message taşır; önce sayısal status/code
// alanına bakılır, metin heuristiği yalnızca son çaredir.
function classifyGeminiError(err: unknown): GeminiErrorKind {
  const fields =
    err && typeof err === 'object'
      ? (err as { status?: unknown; code?: unknown })
      : undefined;

  const rawStatus = fields?.status;
  const rawCode = fields?.code;
  const status =
    typeof rawStatus === 'number' && Number.isFinite(rawStatus)
      ? rawStatus
      : typeof rawCode === 'number' && Number.isFinite(rawCode)
        ? rawCode
        : typeof rawCode === 'string' && /^\d{3}$/.test(rawCode)
          ? Number(rawCode)
          : undefined;

  if (status !== undefined) {
    if (status === 404) return 'model_unavailable';
    if (status === 400) return 'invalid_argument';
    // Geçici servis hataları: 503/UNAVAILABLE, 429/RESOURCE_EXHAUSTED, 500/INTERNAL.
    // Bu durumlarda zincirdeki sonraki modele geçmek doğru davranıştır.
    if (status === 503 || status === 429 || status === 500) return 'service_unavailable';
    return 'other';
  }

  const message = err instanceof Error ? err.message : String(err ?? '');
  if (message === 'timeout') {
    return 'timeout';
  }
  // Sayısal status yoksa metin heuristiği son çaredir (stub'lar ve eski SDK'lar için).
  const lowered = message.toLowerCase();
  if (
    lowered.includes('404') ||
    lowered.includes('not_found') ||
    lowered.includes('not found') ||
    lowered.includes('not available')
  ) {
    return 'model_unavailable';
  }
  if (
    lowered.includes('invalid_argument') ||
    lowered.includes('invalid argument')
  ) {
    return 'invalid_argument';
  }
  if (
    lowered.includes('503') ||
    lowered.includes('429') ||
    lowered.includes('500') ||
    lowered.includes('unavailable') ||
    lowered.includes('overloaded') ||
    lowered.includes('resource_exhausted') ||
    lowered.includes('resource exhausted') ||
    lowered.includes('internal error') ||
    lowered.includes('internal_error')
  ) {
    return 'service_unavailable';
  }
  return 'other';
}


export function aiAvailable(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}


export async function runGemini(
  input: {
    text: string;
    imageBase64?: string;
    imageMime?: string;
    ruleContext: string;
    lang?: 'tr' | 'en';
  },
  timeoutMs: number
): Promise<{ result?: AiResult; model: string; error?: string }> {
  const chain = buildModelChain();
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { model: chain[0] ?? DEFAULT_MODEL, error: 'no_api_key' };
  }

  // Zincirin tamamı için tek bir son tarih: toplam süre LIMITS.aiTimeoutMs'i aşamaz.
  const deadline = Date.now() + Math.max(1, timeoutMs);

  try {
    const ai = new GoogleGenAI({ apiKey });
    const hasImage = Boolean(input.imageBase64?.trim());
    const prompt = buildPrompt({
      text: input.text,
      hasImage,
      ruleContext: input.ruleContext,
      lang: input.lang,
    });

    const parts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [{ text: prompt }];

    if (input.imageBase64?.trim()) {
      const normalizedImg = normalizeImageInput(input.imageBase64, input.imageMime);
      parts.push({
        inlineData: {
          mimeType: normalizedImg.mimeType,
          data: normalizedImg.data,
        },
      });
    }

    const attemptGenerate = async (
      model: string,
      useThinking: boolean,
      attemptTimeoutMs: number
    ): Promise<
      | { ok: true; text?: string }
      | { ok: false; kind: GeminiErrorKind; message: string }
    > => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const config: GenerateContentConfig = {
          responseMimeType: 'application/json',
          // Şema SDK'sız modülde düz dizelerle tanımlı; değerler SDK Type enum'uyla birebir aynı.
          responseSchema: RESPONSE_SCHEMA as unknown as GenerateContentConfig['responseSchema'],
          temperature: 0.2,
          // ThinkingConfig SDK tipinde doğrulandı; MINIMAL en düşük düşünme seviyesidir.
          ...(useThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } } : {}),
        };
        const requestPromise = ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts }],
          config,
        });
        // Zaman aşımından sonra gelen geç reddetme, process'i düşürmesin.
        requestPromise.catch(() => undefined);
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error('timeout'));
          }, Math.max(1, attemptTimeoutMs));
        });
        const res = await Promise.race([requestPromise, timeoutPromise]);
        return { ok: true, text: res.text };
      } catch (err) {
        return {
          ok: false,
          kind: classifyGeminiError(err),
          message: truncateError(
            err instanceof Error && err.message ? err.message : 'gemini_error'
          ),
        };
      } finally {
        if (timer !== undefined) {
          clearTimeout(timer);
        }
      }
    };

    let lastModel = chain[0] ?? DEFAULT_MODEL;
    let lastError = 'gemini_error';

    for (let index = 0; index < chain.length; index++) {
      const model = chain[index] as string;
      lastModel = model;
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        lastError = 'timeout';
        break;
      }

      // İlk model tüm bütçenin en fazla %60'ını kullanabilir; kalan süre
      // zincirdeki sonraki modeller için saklanır.
      const modelDeadline =
        index === 0
          ? Math.min(
              deadline,
              Date.now() + Math.max(1, Math.floor(timeoutMs * FIRST_ATTEMPT_BUDGET_RATIO))
            )
          : deadline;

      let outcome = await attemptGenerate(model, true, modelDeadline - Date.now());

      // API düşünme parametresini reddederse (400 INVALID_ARGUMENT) aynı modeli
      // parametresiz bir kez tekrar dene.
      if (!outcome.ok && outcome.kind === 'invalid_argument') {
        const retryRemaining = modelDeadline - Date.now();
        if (retryRemaining > 0) {
          outcome = await attemptGenerate(model, false, retryRemaining);
        } else {
          continue; // Bu modelin süre payı bitti → sıradaki model
        }
      }

      if (outcome.ok) {
        try {
          const parsed = JSON.parse(outcome.text ?? '') as unknown;
          return { result: sanitizeAiResult(parsed), model };
        } catch {
          // Geçersiz JSON kalıcı bir hata sayılmaz: zincirdeki sonraki model denenir.
          lastError = 'invalid_ai_json';
          continue;
        }
      }

      lastError = outcome.message;
      if (outcome.kind === 'model_unavailable' || outcome.kind === 'service_unavailable') {
        // 404/NOT_FOUND/'not available' ve geçici servis hataları
        // (503/UNAVAILABLE, 429/RESOURCE_EXHAUSTED, 500/INTERNAL) → sıradaki model.
        continue;
      }
      if (outcome.kind === 'timeout') {
        // Zaman aşımı: kalan bütçe varsa sıradaki model denenir.
        if (deadline - Date.now() > 0) {
          continue;
        }
        return { model, error: 'timeout' };
      }
      // Diğer hatalarda zincir boyunca ilerlenmez: zincir hız sırasına göre dizilidir.
      return { model, error: lastError };
    }

    return { model: lastModel, error: lastError };
  } catch (err) {
    const message = err instanceof Error && err.message ? err.message : 'gemini_error';
    return {
      model: DEFAULT_MODEL,
      error: truncateError(message),
    };
  }
}
