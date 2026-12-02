// Eklenti paketinde '@/lib/ai/gemini' bu modüle yönlendirilir: sunucudaki
// @google/genai SDK'sı ve process.env pakete girmez. AI, pipeline'a
// deps.gemini olarak eklentinin kendi sağlayıcısıyla (Chrome yerleşik AI ya da
// kullanıcının kendi Gemini anahtarı) verilir.
import type { AiResult } from '@/lib/ai/shared';

export { aiSignals } from '@/lib/ai/shared';
export type { AiResult, AiSeverity, AiTacticType } from '@/lib/ai/shared';

export function aiAvailable(): boolean {
  return false;
}

export async function runGemini(): Promise<{ result?: AiResult; model: string; error?: string }> {
  return { model: 'none', error: 'no_api_key' };
}
