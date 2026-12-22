// İçerik betiği / açılır pencere ↔ arka plan mesaj sözleşmesi.
import type { LinkVerdict, MailInput } from './engine';
import type { ViewModel } from './ui/render';

export type Request =
  /** localOnly: USOM ve yapay zekâ beklenmeden, yalnız cihazdaki kurallarla. */
  | { type: 'analyze-mail'; mail: MailInput; localOnly?: boolean }
  | { type: 'analyze-text'; text: string }
  | { type: 'trust-domain'; domain: string }
  | { type: 'open-options' };

export interface AnalyzeResponse {
  ok: true;
  view: ViewModel;
  links: LinkVerdict[];
  clickGuard: boolean;
  guardCaution: boolean;
  compactLow: boolean;
  /** Yerel sonuçtan sonra USOM ya da yapay zekâ ile güncellenecek. */
  pending: boolean;
}

export interface ErrorResponse {
  ok: false;
  error: string;
}

/** Arka plan ↔ offscreen belge (Chrome yerleşik AI hizmet çalışanında yoksa). */
export interface OffscreenAiRequest {
  target: 'offscreen';
  type: 'chrome-ai';
  input: import('./ai/types').AiInput;
  timeoutMs: number;
}
