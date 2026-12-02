// Chrome yerleşik AI (Gemini Nano, Prompt API). Model kullanıcının cihazında
// çalışır: metin hiçbir sunucuya gitmez, anahtar gerekmez.
// Gereksinimler (Chrome dokümanı): masaüstü Chrome, yeterli RAM/GPU ve disk;
// model ilk kullanımda bir kez indirilir. İndirme bir kullanıcı tıklaması
// gerektirdiği için Ayarlar sayfasındaki "Modeli hazırla" düğmesiyle başlatılır;
// arka planda model hazır değilse AI atlanır ve kural motoru tek başına çalışır.
import { RESPONSE_SCHEMA, buildPrompt, sanitizeAiResult } from '@/lib/ai/shared';
import type { AiInput, AiOutput } from './types';

export const CHROME_AI_MODEL = 'chrome-built-in (Gemini Nano)';

interface LanguageModelSession {
  prompt(input: string, opts?: { responseConstraint?: unknown; signal?: AbortSignal }): Promise<string>;
  destroy(): void;
}

interface LanguageModelStatic {
  availability(opts?: unknown): Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>;
  create(opts?: unknown): Promise<LanguageModelSession>;
}

export function languageModelApi(): LanguageModelStatic | undefined {
  const lm = (globalThis as { LanguageModel?: LanguageModelStatic }).LanguageModel;
  return lm && typeof lm.create === 'function' ? lm : undefined;
}

/** Gemini şeması (büyük harfli OpenAPI alt kümesi) → JSON Schema (responseConstraint). */
export function toJsonSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toJsonSchema);
  if (!schema || typeof schema !== 'object') return schema;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema as Record<string, unknown>)) {
    if (key === 'type' && typeof value === 'string') {
      out.type = value.toLowerCase();
    } else if (key === 'properties' && value && typeof value === 'object') {
      out.properties = Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, toJsonSchema(v)])
      );
    } else if (key === 'items') {
      out.items = toJsonSchema(value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

// Önce istenen çıktı diliyle, desteklenmiyorsa İngilizce çıktıyla oturum açılır.
// Girdi dili belirtilmez: Türkçe metin de modele verilir, alıntılar zaten
// birebir doğrulanır (halüsinasyon filtresi lib/ai/shared.ts → aiSignals).
const sessionOptions = (outLang: 'tr' | 'en') => ({
  expectedInputs: [{ type: 'text' }],
  expectedOutputs: [{ type: 'text', languages: [outLang] }],
});

export async function chromeAiStatus(): Promise<string> {
  const lm = languageModelApi();
  if (!lm) return 'unsupported';
  try {
    const tr = await lm.availability(sessionOptions('tr'));
    if (tr !== 'unavailable') return tr;
    return await lm.availability(sessionOptions('en'));
  } catch {
    return 'unavailable';
  }
}

export async function runChromeAi(input: AiInput, timeoutMs: number): Promise<AiOutput> {
  const model = CHROME_AI_MODEL;
  const lm = languageModelApi();
  if (!lm) return { model, error: 'unavailable' };

  let outLang: 'tr' | 'en' = input.lang === 'en' ? 'en' : 'tr';
  try {
    let status = await lm.availability(sessionOptions(outLang));
    if (status === 'unavailable' && outLang === 'tr') {
      outLang = 'en';
      status = await lm.availability(sessionOptions(outLang));
    }
    if (status !== 'available') {
      // 'downloadable' / 'downloading': indirme Ayarlar'dan kullanıcı tıklamasıyla başlar.
      return { model, error: 'unavailable' };
    }
  } catch {
    return { model, error: 'unavailable' };
  }

  const signal = AbortSignal.timeout(Math.max(1, timeoutMs));
  let session: LanguageModelSession | undefined;
  try {
    session = await lm.create({ ...sessionOptions(outLang), signal });
    const prompt = buildPrompt({
      text: input.text,
      hasImage: false,
      ruleContext: input.ruleContext,
      lang: outLang,
    });
    const raw = await session.prompt(prompt, {
      responseConstraint: toJsonSchema(RESPONSE_SCHEMA),
      signal,
    });
    try {
      return { model, result: sanitizeAiResult(JSON.parse(raw)) };
    } catch {
      return { model, error: 'invalid_ai_json' };
    }
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') return { model, error: 'timeout' };
    return { model, error: 'unavailable' };
  } finally {
    session?.destroy();
  }
}

/** Ayarlar sayfasından (kullanıcı tıklamasıyla) modeli indirir/hazırlar. */
export async function prepareChromeAi(onProgress?: (ratio: number) => void): Promise<string> {
  const lm = languageModelApi();
  if (!lm) return 'unsupported';
  for (const outLang of ['tr', 'en'] as const) {
    try {
      const session = await lm.create({
        ...sessionOptions(outLang),
        monitor(m: EventTarget) {
          m.addEventListener('downloadprogress', (e) => {
            const loaded = (e as Event & { loaded?: number }).loaded;
            if (typeof loaded === 'number') onProgress?.(loaded);
          });
        },
      });
      session.destroy();
      return 'available';
    } catch {
      // Bu çıktı dili desteklenmiyor olabilir → sıradakini dene.
    }
  }
  return 'unavailable';
}
