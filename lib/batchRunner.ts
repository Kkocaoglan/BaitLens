// lib/batchRunner.ts
// P-K9: sıralı toplu çalıştırıcı — arayüzü dondurmayacak şekilde her istek
// await edilir, istekler arasına gecikme konur; HTTP 429/5xx/ağ hatasında
// üstel geri çekilmeyle (1s, 2s, 4s) en fazla 3 yeniden deneme yapılır,
// Retry-After başlığı varsa ona uyulur; 400 gibi kalıcı hatalar yeniden
// denenmez; ardışık 5 hata sonrası iş duraklatılır (devam kapısı ile).
// Saf ve sahte zamanlayıcıyla test edilebilir (sleep enjekte edilir).

export const BATCH_RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000];
export const BATCH_MAX_RETRIES = 3;
export const BATCH_PAUSE_AFTER_CONSECUTIVE_ERRORS = 5;

// P-K9: ücretsiz Gemini kotasını korumak için toplu analizde ilk N öğeye AI uygulanır.
export const AI_BATCH_FREE_LIMIT = 10;

// F13 (QA): /api/analyze artık IP başına dakikada 40 istek hız sınırına sahip.
// 50 öğelik toplu iş bu sınırı aşmamalıdır: 1600 ms aralık → ~37,5 istek/dk.
export const BATCH_DELAY_MS = 1600;
// 'Tümünde yapay zekâ kullan' modunda her istek AI kovasından (8/dk) token
// harcar; 7600 ms aralık → ~7,9 istek/dk, AI sınırını tek 429 bile olmadan korur.
export const BATCH_DELAY_AI_EVERYWHERE_MS = 7600;

// analyzeFn'in HTTP/ağ başarısızlıklarını taşıdığı hata türü.
// status tanımsızsa ağ hatası sayılır (yeniden denenebilir).
export class BatchHttpError extends Error {
  status?: number;
  retryAfterMs?: number;

  constructor(message: string, status?: number, retryAfterMs?: number) {
    super(message);
    this.name = 'BatchHttpError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

// Yeniden denemeye değer mi? Ağ hatası (status yok) ve 408/429/5xx evet;
// 400 gibi diğer 4xx kalıcı kabul edilir (yeniden denenmez).
export function isRetryableFailure(status?: number): boolean {
  if (status === undefined) return true;
  return (
    status === 408 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
}

// Raporun ai.error alanı kota/aşımdan mı bahsediyor? ('rate', '429')
export function isAiRateError(error?: string): boolean {
  if (!error) return false;
  const lowered = error.toLowerCase();
  return lowered.includes('rate') || lowered.includes('429');
}

export interface AiPlanOptions {
  aiEnabled: boolean; // kullanıcı ayarı
  useAiEverywhere: boolean; // 'Tümünde yapay zekâ kullan' anahtarı
  aiDisabledByRate: boolean; // kota hatası sonrası otomatik kapatma
}

// Bir öğe için yapay zekâ kullanılacak mı?
// Kota koruması: ayar açık olsa bile ilk AI_BATCH_FREE_LIMIT öğeden sonra kapanır.
export function aiEnabledForIndex(index: number, opts: AiPlanOptions): boolean {
  if (!opts.aiEnabled || opts.aiDisabledByRate) return false;
  if (opts.useAiEverywhere) return true;
  return index < AI_BATCH_FREE_LIMIT;
}

export type BatchItemState = 'pending' | 'running' | 'retrying' | 'ok' | 'error';

export interface BatchOutcome<T> {
  index: number;
  status: 'ok' | 'error';
  value?: T;
  error?: string;
  attempts: number;
}

export type BatchEvent<T> =
  | { type: 'item-start'; index: number }
  | { type: 'item-retry'; index: number; attempt: number; maxRetries: number; delayMs: number }
  | { type: 'item-ok'; index: number; value: T; attempts: number }
  | { type: 'item-error'; index: number; error: string; attempts: number }
  | { type: 'paused'; index: number; consecutiveErrors: number }
  | { type: 'progress'; done: number; total: number };

export interface RunBatchOptions<T> {
  signal?: AbortSignal;
  delayMs?: number; // istekler arası bekleme (varsayılan 400 ms)
  maxRetries?: number; // başarısızlık başına en fazla yeniden deneme (varsayılan 3)
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>; // test için enjekte edilir
  pauseGate?: () => Promise<void>; // ardışık hata duraklatmasında beklenen kapı
  onEvent?: (event: BatchEvent<T>) => void;
}

export interface RunBatchResult<T> {
  outcomes: BatchOutcome<T>[];
  stopped: boolean; // kullanıcı iptali nedeniyle erken duruldu mu?
}

// Varsayılan gerçek zamanlayıcı: AbortSignal ile iptal edilebilir bekleme.
export function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('İşlem durduruldu', 'AbortError'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('İşlem durduruldu', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function isAbortError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === 'AbortError' ||
      (err.name === 'DOMException' && err.message.includes('durduruldu')))
  );
}

/**
 * Öğeleri sırayla çalıştırır; her öğe için analyzeFn çağrılır.
 * - Yeniden denenebilir başarısızlıkta üstel geri çekilme (1s, 2s, 4s) uygulanır;
 *   BatchHttpError.retryAfterMs varsa (Retry-After) o süre kullanılır.
 * - Kalıcı hata (örn. 400) yeniden denenmez; öğe 'error' olur ve iş DEVAM eder.
 * - Ardışık BATCH_PAUSE_AFTER_CONSECUTIVE_ERRORS hata sonrası pauseGate beklenir.
 * - signal.abort() çağrılırsa kalan öğeler işlenmez ve stopped: true döner.
 */
export async function runBatch<TIn, TOut>(
  items: TIn[],
  analyzeFn: (item: TIn, index: number, signal: AbortSignal) => Promise<TOut>,
  opts: RunBatchOptions<TOut> = {}
): Promise<RunBatchResult<TOut>> {
  const total = items.length;
  const maxRetries = opts.maxRetries ?? BATCH_MAX_RETRIES;
  const delayMs = opts.delayMs ?? 400;
  const sleep = opts.sleep ?? defaultSleep;
  const signal = opts.signal ?? new AbortController().signal;
  const onEvent = opts.onEvent;

  const outcomes: BatchOutcome<TOut>[] = [];
  let consecutiveErrors = 0;
  let stopped = false;

  const waitForPause = async (): Promise<boolean> => {
    if (!opts.pauseGate) return true;
    onEvent?.({ type: 'paused', index: outcomes.length, consecutiveErrors });
    // "Durdur" beklemeyi de bitirir; yoksa iş duraklatılmış halde asılı kalırdı.
    let onAbort = (): void => {};
    const aborted = new Promise<void>((resolve) => {
      onAbort = resolve;
      signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      if (!signal.aborted) await Promise.race([opts.pauseGate(), aborted]);
      return !signal.aborted;
    } catch {
      return false;
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  };

  for (let index = 0; index < total; index += 1) {
    if (signal.aborted) {
      stopped = true;
      break;
    }

    onEvent?.({ type: 'item-start', index });

    let attempts = 0;
    let succeeded = false;
    let value: TOut | undefined;
    let errorMessage = '';

    while (attempts <= maxRetries) {
      if (signal.aborted) {
        stopped = true;
        break;
      }
      attempts += 1;
      try {
        value = await analyzeFn(items[index], index, signal);
        succeeded = true;
        onEvent?.({ type: 'item-ok', index, value, attempts });
        break;
      } catch (err) {
        if (signal.aborted || isAbortError(err)) {
          stopped = true;
          break;
        }
        const httpErr =
          err instanceof BatchHttpError
            ? err
            : new BatchHttpError(err instanceof Error ? err.message : String(err));
        errorMessage = httpErr.message;

        if (attempts > maxRetries || !isRetryableFailure(httpErr.status)) {
          onEvent?.({ type: 'item-error', index, error: errorMessage, attempts });
          break;
        }

        const backoff =
          BATCH_RETRY_DELAYS_MS[
            Math.min(attempts - 1, BATCH_RETRY_DELAYS_MS.length - 1)
          ];
        const delay =
          httpErr.retryAfterMs && httpErr.retryAfterMs > 0
            ? httpErr.retryAfterMs
            : backoff;
        onEvent?.({
          type: 'item-retry',
          index,
          attempt: attempts,
          maxRetries,
          delayMs: delay,
        });
        try {
          await sleep(delay, signal);
        } catch (sleepErr) {
          if (signal.aborted || isAbortError(sleepErr)) {
            stopped = true;
            break;
          }
          throw sleepErr;
        }
      }
    }

    if (stopped) break;

    if (succeeded) {
      consecutiveErrors = 0;
      outcomes.push({ index, status: 'ok', value, attempts });
    } else {
      consecutiveErrors += 1;
      outcomes.push({ index, status: 'error', error: errorMessage, attempts });
      if (consecutiveErrors >= BATCH_PAUSE_AFTER_CONSECUTIVE_ERRORS) {
        const resumed = await waitForPause();
        if (!resumed || signal.aborted) {
          stopped = true;
          break;
        }
        consecutiveErrors = 0;
      }
    }

    onEvent?.({ type: 'progress', done: index + 1, total });

    if (index < total - 1) {
      try {
        await sleep(delayMs, signal);
      } catch (sleepErr) {
        if (signal.aborted || isAbortError(sleepErr)) {
          stopped = true;
          break;
        }
        throw sleepErr;
      }
    }
  }

  return { outcomes, stopped };
}
