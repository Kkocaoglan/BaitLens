// app/api/analyze/route.ts
import { NextResponse } from 'next/server';
import { aiAvailable } from '@/lib/ai/gemini';
import { DEFAULT_FLAGS, ENGINE_VERSION, MAX_BODY_BYTES } from '@/lib/config';
import { checkAiRateLimit, checkRateLimit, type RateLimitDecision } from '@/lib/rateLimit';
import { analyze } from '@/lib/pipeline';
import type { AnalyzeOptions, AnalyzeRequest, ExifSummary } from '@/lib/types';

export const maxDuration = 60;

const MAX_URL_CHARS = 2048; // RFC 3986/7230 pratik üst sınırı
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const MAX_EXIF_FIELD_CHARS = 200;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateExif(raw: unknown): { value?: ExifSummary; error?: string } {
  if (raw === undefined) return {};
  if (!isPlainObject(raw)) {
    return { error: 'exif alanı bir nesne olmalıdır.' };
  }
  if (typeof raw.present !== 'boolean') {
    return { error: 'exif.present alanı boolean türünde olmalıdır.' };
  }

  const optionalStrings = ['software', 'createDate', 'modifyDate', 'make', 'model'] as const;
  for (const key of optionalStrings) {
    if (raw[key] !== undefined && typeof raw[key] !== 'string') {
      return { error: `exif.${key} alanı metin türünde olmalıdır.` };
    }
  }

  // String alanlar makul bir uzunlukta tutulur; aşanlar kesilir (reddetmek yerine).
  const truncate = (value: unknown): string | undefined =>
    typeof value === 'string' ? value.slice(0, MAX_EXIF_FIELD_CHARS) : undefined;

  return {
    value: {
      present: raw.present,
      software: truncate(raw.software),
      createDate: truncate(raw.createDate),
      modifyDate: truncate(raw.modifyDate),
      make: truncate(raw.make),
      model: truncate(raw.model),
    },
  };
}

function payloadTooLarge(): NextResponse {
  return NextResponse.json(
    { error: 'payload_too_large', message: 'İstek gövdesi 4,4 MB sınırını aşıyor.' },
    { status: 413 }
  );
}

function rateLimited(decision: RateLimitDecision): NextResponse {
  const extra =
    decision.scope === 'ai' ? ' Yapay zekâ istekleri için dakikada 8 istek sınırı vardır.' : '';
  return NextResponse.json(
    {
      error: 'rate_limited',
      message: `Hız sınırına ulaştınız. Lütfen ${decision.retryAfterSeconds} saniye sonra tekrar deneyin.${extra}`,
    },
    { status: 429, headers: { 'Retry-After': String(decision.retryAfterSeconds) } }
  );
}

// Gövdeyi sayarak okur; sınır aşılınca kalanını belleğe almadan bırakır.
async function readBody(req: Request): Promise<string | null> {
  if (!req.body) return '';
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return body + decoder.decode();
    bytes += value.byteLength;
    if (bytes > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
}

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    {
      ok: true,
      aiAvailable: aiAvailable(),
      engineVersion: ENGINE_VERSION,
    },
    { status: 200 }
  );
}

export async function POST(req: Request): Promise<NextResponse> {
  // F13 (QA): genel kota (40/dk) gövde okunmadan önce denetlenir.
  const generalDecision = checkRateLimit(req);
  if (!generalDecision.allowed) return rateLimited(generalDecision);

  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return payloadTooLarge();
    }
  }

  let rawBody: string | null;
  try {
    rawBody = await readBody(req);
  } catch {
    return NextResponse.json(
      {
        error: 'bad_json',
        message: 'İstek gövdesi okunamadı.',
      },
      { status: 400 }
    );
  }

  if (rawBody === null) return payloadTooLarge();

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      {
        error: 'bad_json',
        message: 'Gönderilen veri geçerli bir JSON formatında değil.',
      },
      { status: 400 }
    );
  }

  if (!isPlainObject(parsed)) {
    return NextResponse.json(
      {
        error: 'bad_json',
        message: 'JSON gövdesi bir nesne olmalıdır.',
      },
      { status: 400 }
    );
  }

  const stringFields = ['text', 'url', 'imageBase64', 'imageMime'] as const;
  for (const field of stringFields) {
    if (parsed[field] !== undefined && typeof parsed[field] !== 'string') {
      return NextResponse.json(
        {
          error: 'invalid_type',
          message: `${field} alanı metin türünde olmalıdır.`,
        },
        { status: 400 }
      );
    }
  }

  const urlValue = parsed.url as string | undefined;
  if (urlValue !== undefined && urlValue.length > MAX_URL_CHARS) {
    return NextResponse.json(
      {
        error: 'url_too_long',
        message: `url alanı en fazla ${MAX_URL_CHARS} karakter olabilir.`,
      },
      { status: 400 }
    );
  }

  const imageMimeValue = parsed.imageMime as string | undefined;
  if (
    imageMimeValue !== undefined &&
    imageMimeValue.trim().length > 0 &&
    !ALLOWED_IMAGE_MIMES.has(imageMimeValue.trim().toLowerCase())
  ) {
    return NextResponse.json(
      {
        error: 'invalid_image_mime',
        message: 'imageMime alanı yalnızca image/png, image/jpeg, image/webp veya image/gif olabilir.',
      },
      { status: 400 }
    );
  }

  const exifCheck = validateExif(parsed.exif);
  if (exifCheck.error) {
    return NextResponse.json(
      {
        error: 'invalid_type',
        message: exifCheck.error,
      },
      { status: 400 }
    );
  }

  let qrPayloads: string[] | undefined;
  if (parsed.qrPayloads !== undefined) {
    const rawQr = parsed.qrPayloads;
    const isValidQr =
      Array.isArray(rawQr) &&
      rawQr.length <= 3 &&
      rawQr.every((item) => typeof item === 'string' && item.length <= 2000);
    if (!isValidQr) {
      return NextResponse.json(
        {
          error: 'invalid_type',
          message:
            'qrPayloads alanı en fazla 3 öğeli bir metin dizisi olmalıdır; her öğe en fazla 2000 karakter olabilir.',
        },
        { status: 400 }
      );
    }
    const cleanedQr = (rawQr as string[]).filter((item) => item.trim().length > 0);
    if (cleanedQr.length > 0) {
      qrPayloads = cleanedQr;
    }
  }

  let rawOptions: Record<string, unknown> | undefined;
  if (parsed.options !== undefined) {
    if (!isPlainObject(parsed.options)) {
      return NextResponse.json(
        {
          error: 'invalid_type',
          message: 'options alanı bir nesne olmalıdır.',
        },
        { status: 400 }
      );
    }
    if (
      parsed.options.aiEnabled !== undefined &&
      typeof parsed.options.aiEnabled !== 'boolean'
    ) {
      return NextResponse.json(
        {
          error: 'invalid_type',
          message: 'options.aiEnabled alanı boolean olmalıdır.',
        },
        { status: 400 }
      );
    }
    if (
      parsed.options.followRedirects !== undefined &&
      typeof parsed.options.followRedirects !== 'boolean'
    ) {
      return NextResponse.json(
        {
          error: 'invalid_type',
          message: 'options.followRedirects alanı boolean olmalıdır.',
        },
        { status: 400 }
      );
    }
    // Kriz 3: çökme simülasyonu yalnızca demo değerleriyle kabul edilir;
    // başka her değer 400 döner (options.simulateAiFailure).
    if (parsed.options.simulateAiFailure !== undefined) {
      const sim = parsed.options.simulateAiFailure;
      if (sim !== 'outage' && sim !== 'quota') {
        return NextResponse.json(
          {
            error: 'invalid_type',
            message:
              "options.simulateAiFailure alanı yalnızca 'outage' veya 'quota' olabilir.",
          },
          { status: 400 }
        );
      }
    }
    // QA Q15: trustSplit varsa boolean olmalıdır (arayüz görünüm tercihi).
    if (
      parsed.options.trustSplit !== undefined &&
      typeof parsed.options.trustSplit !== 'boolean'
    ) {
      return NextResponse.json(
        {
          error: 'invalid_type',
          message: 'options.trustSplit alanı boolean olmalıdır.',
        },
        { status: 400 }
      );
    }
    // i18n: rapor dili yalnızca 'tr' veya 'en' olabilir; başka her değer 400 döner.
    if (
      parsed.options.lang !== undefined &&
      parsed.options.lang !== 'tr' &&
      parsed.options.lang !== 'en'
    ) {
      return NextResponse.json(
        {
          error: 'invalid_type',
          message: "options.lang alanı yalnızca 'tr' veya 'en' olabilir.",
        },
        { status: 400 }
      );
    }
    rawOptions = parsed.options;
  }

  const urlObj = new URL(req.url);
  const aiOffQuery = urlObj.searchParams.get('ai')?.toLowerCase() === 'off';

  // F13 (QA): AI açık bayrağı yalnızca istemci AÇIKÇA gönderiyorsa true olur.
  // UI her istekte options.aiEnabled'i açıkça gönderir; options hiç yoksa veya
  // aiEnabled belirtilmemişse sunucu varsayılanı KAPALI'dir (beklenmedik AI
  // harcamasını önler).
  const options: AnalyzeOptions = {
    aiEnabled: aiOffQuery
      ? false
      : (rawOptions?.aiEnabled as boolean | undefined) ?? false,
    followRedirects:
      (rawOptions?.followRedirects as boolean | undefined) ?? DEFAULT_FLAGS.followRedirects,
    // Kriz 3 demo: doğrulanan simülasyon değeri aynen iletilir (Gemini çağrılmadan çökme taklidi).
    ...(rawOptions?.simulateAiFailure !== undefined
      ? { simulateAiFailure: rawOptions.simulateAiFailure as 'outage' | 'quota' }
      : {}),
    // QA Q15: arayüz tercihi passthrough (sunucu hesabını etkilemez).
    ...(rawOptions?.trustSplit !== undefined
      ? { trustSplit: rawOptions.trustSplit as boolean }
      : {}),
    // i18n: doğrulanan rapor dili passthrough (varsayılan 'tr' pipeline'da).
    ...(rawOptions?.lang !== undefined
      ? { lang: rawOptions.lang as 'tr' | 'en' }
      : {}),
  };

  // AI açık istekler ayrıca AI kovasından (8/dk) harcar.
  if (options.aiEnabled) {
    const aiDecision = checkAiRateLimit(req);
    if (!aiDecision.allowed) return rateLimited(aiDecision);
  }

  const analyzeRequest: AnalyzeRequest = {
    text: parsed.text as string | undefined,
    url: parsed.url as string | undefined,
    ...(qrPayloads ? { qrPayloads } : {}),
    imageBase64: parsed.imageBase64 as string | undefined,
    imageMime: parsed.imageMime as string | undefined,
    exif: exifCheck.value,
    options,
  };

  try {
    // Ağ kontrolleri kapalıysa alan adı üçüncü taraf servislere de sorulmaz.
    const report = options.followRedirects
      ? await analyze(analyzeRequest)
      : await analyze(analyzeRequest, { domainAgeLookup: false, certLookup: false, usomLookup: false });
    // Sağlayıcının ham hata metni istemciye gitmez; sınıflandırılmış failureKind yeterlidir.
    if (report.ai?.error) {
      console.warn('[api/analyze] AI:', report.ai.failureKind);
      delete report.ai.error;
    }
    return NextResponse.json(report, { status: 200 });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'empty_input') {
        return NextResponse.json(
          {
            error: 'empty_input',
            message: 'Lütfen analiz etmek için metin, bağlantı (URL) veya görsel girin.',
          },
          { status: 400 }
        );
      }
      if (err.message === 'image_too_large') {
        return NextResponse.json(
          {
            error: 'image_too_large',
            message: 'Görsel boyutu 4 MB sınırını aşıyor. Lütfen daha küçük bir görsel yükleyin.',
          },
          { status: 400 }
        );
      }
    }

    console.error('[api/analyze] Internal error:', err);
    return NextResponse.json({ error: 'internal' }, { status: 500 });
  }
}
