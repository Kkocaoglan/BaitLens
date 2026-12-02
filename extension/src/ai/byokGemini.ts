// Kullanıcının KENDİ Gemini API anahtarıyla doğrudan Google'a istek (BYOK).
// Anahtar yalnız bu tarayıcıda (chrome.storage.local) durur; proje sahibinin
// sunucusu yoktur ve araya girmez. Gönderilen metin pipeline tarafından
// önceden kişisel veri maskelemesinden geçirilir (TCKN, IBAN, kart, telefon, e-posta).
import { RESPONSE_SCHEMA, buildPrompt, sanitizeAiResult } from '@/lib/ai/shared';
import type { AiInput, AiOutput } from './types';

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export async function runByokGemini(
  input: AiInput,
  timeoutMs: number,
  opts: { apiKey: string; model: string; fetchFn?: typeof fetch }
): Promise<AiOutput> {
  const model = opts.model;
  if (!opts.apiKey) return { model, error: 'no_api_key' };
  const fetchFn = opts.fetchFn ?? fetch;

  const prompt = buildPrompt({
    text: input.text,
    hasImage: false,
    ruleContext: input.ruleContext,
    lang: input.lang,
  });

  try {
    const res = await fetchFn(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': opts.apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
          temperature: 0.2,
        },
      }),
      signal: AbortSignal.timeout(Math.max(1, timeoutMs)),
    });

    if (!res.ok) {
      // Gövde loglanmaz/döndürülmez: hata mesajı anahtar parçası içerebilir.
      if (res.status === 429) return { model, error: 'HTTP 429 quota' };
      if (res.status === 401 || res.status === 403) return { model, error: 'HTTP 403 api key rejected' };
      if (res.status === 400) return { model, error: 'HTTP 400 api key or request invalid' };
      return { model, error: `HTTP ${res.status} unavailable` };
    }

    const payload = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    try {
      return { model, result: sanitizeAiResult(JSON.parse(text)) };
    } catch {
      return { model, error: 'invalid_ai_json' };
    }
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') return { model, error: 'timeout' };
    return { model, error: 'unavailable' };
  }
}
