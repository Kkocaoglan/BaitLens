import { MAX_BODY_BYTES } from './config';
import { runAnalysis } from './analysis';
import type { AnalyzeRequest } from './types';

/**
 * Tüm analiz isteklerinin tek çıkış noktası.
 * - AI ve ağ kontrolleri kapalı: analiz tarayıcıda çalışır, istek gönderilmez.
 * - AI kapalı: görsel gövdeye hiçbir yoldan (yedek, yeniden tarama) giremez.
 */
export async function submitAnalysis(input: AnalyzeRequest, signal?: AbortSignal): Promise<Response> {
  signal?.throwIfAborted();
  const { options, text, url, qrPayloads, exif } = input;
  if (!options.aiEnabled && !options.followRedirects) {
    const result = await runAnalysis(null, { text, url, qrPayloads, options, exif });
    signal?.throwIfAborted();
    return Response.json(result);
  }
  const payload = options.aiEnabled ? input : { options, text, url, qrPayloads, exif };
  const body = JSON.stringify(payload);
  if (new TextEncoder().encode(body).byteLength > MAX_BODY_BYTES) {
    return Response.json({ error: 'payload_too_large', message: options.lang === 'en'
      ? 'Request exceeds 4.4 MB. Reduce the image or turn AI off for local OCR.'
      : 'İstek 4,4 MB sınırını aşıyor. Görseli küçültün veya yerel OCR için yapay zekâyı kapatın.' }, { status: 413 });
  }
  return fetch('/api/analyze', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal,
  });
}
