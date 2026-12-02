import type { AiResult } from '@/lib/ai/shared';

/** lib/pipeline.ts'in deps.gemini olarak beklediği imza (runGemini ile aynı). */
export interface AiInput {
  text: string;
  imageBase64?: string;
  imageMime?: string;
  ruleContext: string;
  lang?: 'tr' | 'en';
}

export type AiOutput = { result?: AiResult; model: string; error?: string };

export type AiProviderFn = (input: AiInput, timeoutMs: number) => Promise<AiOutput>;
