// components/InputPanel.tsx
'use client';

import { submitAnalysis } from '@/lib/submitAnalysis';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  classifyQrPayload,
  decodeQrFromImageData,
  maskWifiPassword,
  QrPayloadInfo,
} from '@/lib/analyzers/qr';
import { LIMITS } from '@/lib/config';
import { handleTablistArrowKeys } from '@/lib/rovingTabs';
import { Settings, isAiFailDemo, isAiForcedOff } from '@/lib/clientConfig';
import { SAMPLES } from '@/lib/data/samples';
import { AnalysisReport, AnalyzeRequest, ExifSummary } from '@/lib/types';
import { useSettings } from '@/components/AppShell';
import { useLang, useT } from '@/lib/i18n';

type TabId = 'text' | 'url' | 'image';

const TAB_IDS: readonly string[] = ['tab-text', 'tab-url', 'tab-image'];

interface ImageAttachment {
  file: File;
  name: string;
  size: number;
  mime: string;
  base64: string;
  previewUrl: string;
  exif: ExifSummary;
  qrInfos: QrPayloadInfo[];
}

// Kriz 1: dışarıdan değer verme (demo bağlantısı, ?yenidenTara= akışı).
// nonce: her yeni prefill için benzersiz sayı — aynı değerin tekrar uygulanmaması için.
// Kriz 3: reset — tüm girdi sekmeleri (metin/URL/görsel) sıfırlanır (QA Q6);
// simulateAiFailure — yalnızca otomatik başlayan analizde çökme taklidi.
export interface InputPanelPrefill {
  url?: string;
  text?: string;
  nonce: number;
  autoStart?: boolean;
  reset?: boolean;
  simulateAiFailure?: 'outage' | 'quota';
}

// Kriz 3: yedek bandındaki 'Yapay zekâ ile tekrar dene' — son isteği AI açık
// ve simülasyonsuz tekrar gönderir.
export interface InputPanelRetryRequest {
  nonce: number;
  request: AnalyzeRequest;
}

export interface InputPanelProps {
  onResult: (report: AnalysisReport) => void;
  onError: (msg: string) => void;
  settings: Settings;
  prefill?: InputPanelPrefill;
  onRequestChange?: (req: AnalyzeRequest) => void;
  // Kriz 1: analiz durumu dışarıya bildirilir (zaman çizelgesindeki
  // 'Yeniden tara' düğmesinin bekleyen analizi takip edebilmesi için;
  // İptal yolu onError/onResult tetiklemez).
  onAnalyzingChange?: (analyzing: boolean) => void;
  // Kriz 3: yedek bandından gelen 'Yapay zekâ ile tekrar dene' isteği.
  retryRequest?: InputPanelRetryRequest;
}

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

// i18n: QR tür etiketleri ve analiz adımları sözlükten gelir (QR_KIND_KEYS +
// ANALYSIS_STEPS_KEYS aşağıda useT ile çözülür).
const QR_KIND_KEYS: Record<QrPayloadInfo['kind'], 'url' | 'sms' | 'tel' | 'mailto' | 'wifi' | 'geo' | 'text' | 'dangerous'> = {
  url: 'url',
  sms: 'sms',
  tel: 'tel',
  mailto: 'mailto',
  wifi: 'wifi',
  geo: 'geo',
  text: 'text',
  dangerous: 'dangerous',
};

const ANALYSIS_STEPS_AI_KEYS = ['s1', 's2', 's3', 's4'] as const;
const ANALYSIS_STEPS_RULES_KEYS = ['s1', 's2', 's3'] as const;

function formatExifDate(value: unknown): string | undefined {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  return undefined;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => {
      reject(new Error('Görsel dosyası okunamadı.'));
    };
    reader.readAsDataURL(file);
  });
}

// Tesseract yerel OCR — tarayıcıda çalışır (lazy import). AI kapalı modda ve
// Kriz 3 yedeğinde görseldeki yazıyı okur.
async function runLocalOcr(file: File): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const w = await createWorker(['tur', 'eng'], 1, {
    workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr',
  });
  try {
    const { data } = await w.recognize(file);
    return (data.text ?? '').trim();
  } finally {
    await w.terminate();
  }
}

async function extractExifSummary(file: File): Promise<ExifSummary> {
  try {
    const exifr = (await import('exifr')).default;
    const raw = (await exifr.parse(file, {
      pick: ['Software', 'CreateDate', 'ModifyDate', 'Make', 'Model', 'DateTimeOriginal'],
    })) as Record<string, unknown> | null | undefined;

    if (!raw || typeof raw !== 'object') {
      return { present: false };
    }

    const software = typeof raw.Software === 'string' && raw.Software.trim() ? raw.Software.trim() : undefined;
    const createDate = formatExifDate(raw.CreateDate) ?? formatExifDate(raw.DateTimeOriginal);
    const modifyDate = formatExifDate(raw.ModifyDate);
    const make = typeof raw.Make === 'string' && raw.Make.trim() ? raw.Make.trim() : undefined;
    const model = typeof raw.Model === 'string' && raw.Model.trim() ? raw.Model.trim() : undefined;

    const present = Boolean(software || createDate || modifyDate || make || model);
    if (!present) {
      return { present: false };
    }

    return {
      present: true,
      ...(software ? { software } : {}),
      ...(createDate ? { createDate } : {}),
      ...(modifyDate ? { modifyDate } : {}),
      ...(make ? { make } : {}),
      ...(model ? { model } : {}),
    };
  } catch {
    return { present: false };
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const QR_MAX_EDGE_PX = 1600;

// QR, yalnızca tarayıcıda pikselden çözülür; çözülen bağlantı hiçbir yerde
// açılmaz, kopyalanmaz veya otomatik gezdirilmez (ARCHITECTURE.md §10).
async function decodeImageQrPayloads(src: string): Promise<QrPayloadInfo[]> {
  try {
    const img = new Image();
    img.src = src;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Görsel yüklenemedi.'));
    });

    const naturalEdge = Math.max(img.naturalWidth, img.naturalHeight);
    if (!naturalEdge) return [];
    const scale = Math.min(1, QR_MAX_EDGE_PX / naturalEdge);
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return [];
    ctx.drawImage(img, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);

    const jsQR = (await import('jsqr')).default;
    const decoded = decodeQrFromImageData(imageData.data, width, height, (data, w, h) =>
      jsQR(data, w, h)
    );
    // Wi-Fi şifresi tarayıcıda çözülür çözülmez maskelenir: gerçek şifre hiçbir
    // state'te tutulmaz ve sunucuya gönderilen qrPayloads'e asla yazılmaz.
    return decoded.map((payload) => {
      const info = classifyQrPayload(payload);
      return info.kind === 'wifi' ? { ...info, raw: maskWifiPassword(info.raw) } : info;
    });
  } catch {
    return [];
  }
}

export function InputPanel({
  onResult,
  onError,
  settings,
  prefill,
  onRequestChange,
  onAnalyzingChange,
  retryRequest,
}: InputPanelProps) {
  // Kriz 3: görünür AI anahtarı, Ayarlar çekmecesindeki anahtarla AYNI ayarı
  // (settings.aiEnabled) paylaşır; her ikisi de AppShell bağlamını kullanır.
  const { toggleAi, aiMissing } = useSettings();
  const t = useT();
  const { lang } = useLang();
  const [activeTab, setActiveTab] = useState<TabId>('text');
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [image, setImage] = useState<ImageAttachment | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [ocrStatus, setOcrStatus] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);
  // Kriz 1: son analiz isteği (görsel dahil) — 'Yeniden tara' aynı isteği aynen POST eder.
  const [canRescan, setCanRescan] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageLoadIdRef = useRef(0);
  const previewUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastPayloadRef = useRef<AnalyzeRequest | null>(null);
  // Kriz 6 (QA Q6): ikinci istek koruması — setState asenkron olduğundan
  // hızlı çift tıklamada isAnalyzing bayrağı yetmez; senkron ref kilidi.
  const analyzingRef = useRef(false);
  // Kriz 3: tek kullanımlık çökme taklidi hangi prefill'de tüketildi?
  const simulateAppliedNonceRef = useRef<number | null>(null);
  const lastRetryNonceRef = useRef<number | null>(null);
  // Kriz 1: dışarıdan gelen prefill (demo bağlantısı, ?yenidenTara= akışı)
  const [lastPrefill, setLastPrefill] = useState<InputPanelPrefill | null>(null);
  const [autoStartNonce, setAutoStartNonce] = useState<number | null>(null);
  // Kriz 3 (QA Q6): prefill reset — ref temizliği (preview URL, file input)
  // render'da yapılamayacağı için nonce kaydedilir, effect içinde temizlenir.
  const [resetNonce, setResetNonce] = useState<number | null>(null);

  const aiForcedOff = isAiForcedOff();
  const aiFailDemo = isAiFailDemo();

  const steps = (
    settings.aiEnabled ? ANALYSIS_STEPS_AI_KEYS : ANALYSIS_STEPS_RULES_KEYS
  ).map((key) =>
    settings.aiEnabled ? t(`input.steps.ai.${key}`) : t(`input.steps.rules.${key}`)
  );

  // Kriz 1: prefill render fazında uygulanır (React'in props→state uyum
  // kalıbı); her prefill yeni bir nonce ile gelir ve yalnızca bir kez uygulanır.
  if (prefill && prefill !== lastPrefill) {
    setLastPrefill(prefill);
    // Kriz 3 (QA Q6): demo düğmeleri tüm girdi sekmelerini sıfırlayıp yalnız
    // kendi girdisini koyar. Ref temizliği resetNonce etkisiyle yapılır.
    if (prefill.reset) {
      setText('');
      setUrl('');
      setImage(null);
      setImageError(null);
      setResetNonce(prefill.nonce);
    }
    if (prefill.text !== undefined) {
      setText(prefill.text);
    }
    if (prefill.url !== undefined) {
      setUrl(prefill.url);
      setActiveTab('url');
    } else if (prefill.reset && prefill.text !== undefined) {
      setActiveTab('text');
    }
    if (prefill.autoStart) {
      setAutoStartNonce(prefill.nonce);
    }
  }

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
      abortRef.current?.abort();
    };
  }, []);

  // Kriz 3 (QA Q6): prefill reset'in ref tarafı — belirlenen nonce'ta bir kez
  // çalışır; uçan görsel yüklemesini durdurur ve dosya girdisini temizler.
  useEffect(() => {
    if (resetNonce === null) {
      return;
    }
    imageLoadIdRef.current += 1;
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [resetNonce]);

  useEffect(() => {
    if (!isAnalyzing || ocrStatus) {
      return;
    }
    const timer = window.setInterval(() => {
      setStepIndex((prev) => (prev + 1) % steps.length);
    }, 1300);
    return () => window.clearInterval(timer);
  }, [isAnalyzing, ocrStatus, steps.length]);

  const handleImageFile = useCallback(async (file: File) => {
    setImageError(null);

    if (!ALLOWED_IMAGE_MIMES.has(file.type)) {
      setImageError(t('input.errors.onlyImages'));
      return;
    }

    if (file.size > LIMITS.maxImageBytes) {
      setImageError(t('input.errors.imageTooBig'));
      return;
    }

    const reqId = ++imageLoadIdRef.current;

    try {
      const [base64, exif] = await Promise.all([
        readFileAsBase64(file),
        extractExifSummary(file),
      ]);

      if (reqId !== imageLoadIdRef.current) {
        return;
      }

      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
      const nextPreviewUrl = URL.createObjectURL(file);
      previewUrlRef.current = nextPreviewUrl;

      const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
      const fallbackName = `ekran-goruntusu.${extension}`;

      const qrInfos = await decodeImageQrPayloads(nextPreviewUrl);
      if (reqId !== imageLoadIdRef.current) {
        return;
      }

      setImage({
        file,
        name: file.name || fallbackName,
        size: file.size,
        mime: file.type,
        base64,
        previewUrl: nextPreviewUrl,
        exif,
        qrInfos,
      });
    } catch {
      if (reqId === imageLoadIdRef.current) {
        setImageError(t('input.errors.imageReadFailed'));
      }
    }
  }, [t]);

  useEffect(() => {
    if (activeTab !== 'image') {
      return;
    }

    const onWindowPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            event.preventDefault();
            void handleImageFile(blob);
            break;
          }
        }
      }
    };

    window.addEventListener('paste', onWindowPaste);
    return () => {
      window.removeEventListener('paste', onWindowPaste);
    };
  }, [activeTab, handleImageFile]);

  const clearImage = () => {
    imageLoadIdRef.current += 1;
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setImage(null);
    setImageError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const applySample = (sample: (typeof SAMPLES)[number]) => {
    setImageError(null);
    if (sample.kind === 'text') {
      setText(sample.text ?? '');
      setUrl('');
      clearImage();
      setActiveTab('text');
    } else {
      setUrl(sample.url ?? '');
      setText('');
      clearImage();
      setActiveTab('url');
    }
  };

  const trimmedText = text.trim();
  const trimmedUrl = url.trim();
  const hasText = trimmedText.length > 0;
  const hasUrl = trimmedUrl.length > 0;
  const hasImage = image !== null;
  const hasAnyInput = hasText || hasUrl || hasImage;

  // Mevcut girdilerden analiz isteği üretir (AI kapalıysa yerel OCR dahil).
  const buildAnalyzePayload = async (): Promise<AnalyzeRequest> => {
    let combinedText = trimmedText;

    if (image && !settings.aiEnabled) {
      setOcrStatus(t('input.ocrStatusLocal'));
      let ocrText = '';
      try {
        ocrText = await runLocalOcr(image.file);
      } catch {
        if (!trimmedText && !trimmedUrl && !image.qrInfos.length) {
          throw new Error(t('input.errors.ocrFailed'));
        }
      } finally {
        setOcrStatus(null);
      }

      if (!ocrText && !combinedText && !trimmedUrl && !image.qrInfos.length) {
        throw new Error(t('input.errors.ocrFailed'));
      }
      if (ocrText) {
        combinedText = combinedText ? `${combinedText}\n\n${ocrText}` : ocrText;
        if (combinedText.length > LIMITS.maxTextChars) {
          combinedText = combinedText.slice(0, LIMITS.maxTextChars);
        }
      }
    }

    return {
      ...(combinedText ? { text: combinedText } : {}),
      ...(trimmedUrl ? { url: trimmedUrl } : {}),
      ...(image
        ? {
            ...(settings.aiEnabled ? { imageBase64: image.base64, imageMime: image.mime } : {}),
            exif: image.exif,
            ...(image.qrInfos.length > 0
              ? { qrPayloads: image.qrInfos.map((info) => info.raw) }
              : {}),
          }
        : {}),
      options: {
        aiEnabled: settings.aiEnabled,
        followRedirects: settings.followRedirects,
        // i18n: rapor dili — seçili arayüz dili isteğe eklenir (varsayılan 'tr').
        lang,
        // Kriz 3 demo (?ai=fail): tüm analizler çökme taklidiyle gider.
        ...(aiFailDemo ? { simulateAiFailure: 'outage' as const } : {}),
      },
    };
  };

  // presetPayload verilirse (Yeniden tara / tekrar dene) o istek aynen POST edilir;
  // girdiler ve görsel yeniden işlenmez.
  const handleAnalyze = async (presetPayload?: AnalyzeRequest) => {
    // QA Q6: ikinci istek koruması — analiz sürerken tekrar istek gitmez.
    if (analyzingRef.current || isAnalyzing) {
      return;
    }
    if (!presetPayload && !hasAnyInput) {
      return;
    }

    // Senkron kilit: setState asenkron olduğundan hızlı çift tıklamada
    // yalnızca ref güvenilirdir.
    analyzingRef.current = true;
    setIsAnalyzing(true);
    onAnalyzingChange?.(true);
    setStepIndex(0);
    setOcrStatus(null);
    setCancelNotice(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let payload: AnalyzeRequest;
      if (presetPayload) {
        payload = {
          ...presetPayload,
          options: {
            ...presetPayload.options,
            aiEnabled: presetPayload.options.aiEnabled && settings.aiEnabled && !aiForcedOff,
            followRedirects: presetPayload.options.followRedirects && settings.followRedirects,
          },
        };
        if (presetPayload.imageBase64 && !payload.options.aiEnabled) {
          // Eski yükleme tekrar gönderilmez; görsel cihazda yeniden okunur.
          payload = await buildAnalyzePayload();
        }
      } else {
        payload = await buildAnalyzePayload();
        // Kriz 3: demo düğmesinin tek kullanımlık çökme taklidi yalnızca
        // o prefill'in İLK analizinde uygulanır; sonraki elle analizler
        // normal gider (nonce ile bir kez tüketilir).
        const simulateOnce =
          lastPrefill &&
          lastPrefill.simulateAiFailure &&
          simulateAppliedNonceRef.current !== lastPrefill.nonce
            ? lastPrefill.simulateAiFailure
            : undefined;
        if (simulateOnce && lastPrefill) {
          simulateAppliedNonceRef.current = lastPrefill.nonce;
          payload = {
            ...payload,
            options: { ...payload.options, simulateAiFailure: simulateOnce },
          };
        }
        lastPayloadRef.current = payload;
        setCanRescan(true);
        onRequestChange?.(payload);
      }

      const response = await submitAnalysis(payload, controller.signal);

      const data = (await response.json().catch(() => null)) as
        | AnalysisReport
        | { error?: string; message?: string }
        | null;

      if (!response.ok) {
        const message =
          data && typeof data === 'object' && 'message' in data && typeof data.message === 'string'
            ? data.message
            : t('input.errors.analyzeFailed');
        throw new Error(message);
      }

      if (!data || !('riskScore' in data)) {
        throw new Error(t('input.errors.unexpectedResponse'));
      }

      let finalReport: AnalysisReport = data;

      // Kriz 3: görsel gönderildi ve AI yedeğe düştü → görseldeki yazı yerel
      // Tesseract OCR ile okunup aiEnabled:false ile tekrar analiz edilir.
      // Yedek bandı korunur (fallback/failureKind/failureMessage taşınır).
      if (image && payload.imageBase64 === image.base64 && finalReport.ai?.fallback === true) {
        setOcrStatus(t('input.ocrStatusFallback'));
        let retryReport: AnalysisReport | null = null;
        try {
          const ocrText = await runLocalOcr(image.file);
          if (ocrText) {
            const retryText = [payload.text, ocrText]
              .filter(Boolean)
              .join('\n\n')
              .slice(0, LIMITS.maxTextChars);
            const retryPayload: AnalyzeRequest = {
              ...(retryText ? { text: retryText } : {}),
              ...(payload.url ? { url: payload.url } : {}),
              ...(payload.exif ? { exif: payload.exif } : {}),
              ...(payload.qrPayloads ? { qrPayloads: payload.qrPayloads } : {}),
              options: {
                aiEnabled: false,
                followRedirects: payload.options.followRedirects,
                lang,
              },
            };
            const retryRes = await submitAnalysis(retryPayload, controller.signal);
            const retryData = (await retryRes.json().catch(() => null)) as AnalysisReport | null;
            if (retryRes.ok && retryData && 'riskScore' in retryData) {
              retryReport = {
                ...retryData,
                ai: {
                  ...retryData.ai,
                  fallback: finalReport.ai.fallback,
                  ...(finalReport.ai.failureKind
                    ? { failureKind: finalReport.ai.failureKind }
                    : {}),
                  ...(finalReport.ai.failureMessage
                    ? { failureMessage: finalReport.ai.failureMessage }
                    : {}),
                },
              };
            }
          }
        } catch {
          // Yerel OCR veya tekrar analizi başarısızsa ilk (yedekli) rapor gösterilir.
        } finally {
          setOcrStatus(null);
        }
        if (retryReport) {
          finalReport = retryReport;
        }
      }

      onResult(finalReport);
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setCancelNotice(t('input.errors.cancelled'));
      } else {
        onError(err instanceof Error ? err.message : t('input.errors.unexpectedError'));
      }
    } finally {
      abortRef.current = null;
      setOcrStatus(null);
      analyzingRef.current = false;
      setIsAnalyzing(false);
      onAnalyzingChange?.(false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  // Kriz 1: prefill autoStart — prefill state'i uygulandıktan sonra analizi
  // otomatik başlatır (?yenidenTara= akışı). autoStartNonce her prefill için
  // bir kez değişir; bu etkiyi bir kez tetikler.
  useEffect(() => {
    if (autoStartNonce === null) {
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- analiz ağ isteği + sonraki state güncellemesi; yalnızca yeni prefill ile bir kez tetiklenir
    void handleAnalyze();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handleAnalyze her render'da yeniden oluşur; sadece yeni prefill tetiklemeli
  }, [autoStartNonce]);

  // Kriz 3: yedek bandındaki 'Yapay zekâ ile tekrar dene' — son isteği AI açık
  // ve simülasyonsuz tekrar gönderir (nonce başına bir kez).
  useEffect(() => {
    if (!retryRequest || retryRequest.nonce === lastRetryNonceRef.current) {
      return;
    }
    lastRetryNonceRef.current = retryRequest.nonce;
    void handleAnalyze(retryRequest.request);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handleAnalyze her render'da yeniden oluşur; sadece yeni retry isteği tetiklemeli
  }, [retryRequest]);

  const activeStepLabel = ocrStatus ?? steps[stepIndex % steps.length];

  return (
    <section
      aria-label={t('input.sectionAria')}
      className="card p-4 sm:p-6"
    >
      {/* Sekme başlıkları */}
      <div
        role="tablist"
        aria-label={t('input.tablistAria')}
        className="grid grid-cols-3 gap-1.5 rounded-xl bg-surface p-1"
        onKeyDown={(e) =>
          handleTablistArrowKeys(e, TAB_IDS, `tab-${activeTab}`, (id) => {
            const tab = id.replace('tab-', '');
            if (tab === 'text' || tab === 'url' || tab === 'image') {
              setActiveTab(tab);
            }
          })
        }
      >
        <button
          type="button"
          role="tab"
          id="tab-text"
          aria-selected={activeTab === 'text'}
          aria-controls="panel-text"
          tabIndex={activeTab === 'text' ? 0 : -1}
          onClick={() => setActiveTab('text')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-colors sm:text-sm ${
            activeTab === 'text'
              ? 'bg-card text-ink shadow-xs'
              : 'text-muted hover:text-ink'
          }`}
        >
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h10" strokeLinecap="round" />
          </svg>
          <span>{t('input.tabs.text')}</span>
          {hasText && (
            <span className="h-2 w-2 rounded-full bg-accent" aria-label={t('input.filledDot')} title={t('input.filledText')} />
          )}
        </button>

        <button
          type="button"
          role="tab"
          id="tab-url"
          aria-selected={activeTab === 'url'}
          aria-controls="panel-url"
          tabIndex={activeTab === 'url' ? 0 : -1}
          onClick={() => setActiveTab('url')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-colors sm:text-sm ${
            activeTab === 'url'
              ? 'bg-card text-ink shadow-xs'
              : 'text-muted hover:text-ink'
          }`}
        >
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" strokeLinecap="round" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" strokeLinecap="round" />
          </svg>
          <span className="truncate">{t('input.tabs.url')}</span>
          {hasUrl && (
            <span className="h-2 w-2 shrink-0 rounded-full bg-accent" aria-label={t('input.filledDot')} title={t('input.filledUrl')} />
          )}
        </button>

        <button
          type="button"
          role="tab"
          id="tab-image"
          aria-selected={activeTab === 'image'}
          aria-controls="panel-image"
          tabIndex={activeTab === 'image' ? 0 : -1}
          onClick={() => setActiveTab('image')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-colors sm:text-sm ${
            activeTab === 'image'
              ? 'bg-card text-ink shadow-xs'
              : 'text-muted hover:text-ink'
          }`}
        >
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <circle cx="8.5" cy="10.5" r="1.5" />
            <path d="m21 15-4.5-4.5L9 18" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="truncate">{t('input.tabs.image')}</span>
          {hasImage && (
            <span className="h-2 w-2 shrink-0 rounded-full bg-accent" aria-label={t('input.filledDot')} title={t('input.filledImage')} />
          )}
        </button>
      </div>

      {/* Sekme panelleri */}
      <div className="mt-4">
        <div
          role="tabpanel"
          id="panel-text"
          aria-labelledby="tab-text"
          hidden={activeTab !== 'text'}
        >
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="phish-text-input" className="text-sm font-medium text-ink">
              {t('input.textLabel')}
            </label>
            <span
              className={`text-xs tabular-nums ${
                text.length >= LIMITS.maxTextChars ? 'font-semibold text-risk-high' : 'text-muted'
              }`}
            >
              {text.length} / {LIMITS.maxTextChars}
            </span>
          </div>
          <textarea
            id="phish-text-input"
            rows={5}
            maxLength={LIMITS.maxTextChars}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('input.textPlaceholder')}
            className="mt-2 w-full rounded-xl border border-line bg-surface/40 px-3.5 py-3 text-sm leading-relaxed text-ink placeholder:text-muted/70 focus:border-accent focus:bg-card focus:ring-2 focus:ring-accent/20"
          />
        </div>

        <div
          role="tabpanel"
          id="panel-url"
          aria-labelledby="tab-url"
          hidden={activeTab !== 'url'}
        >
          <label htmlFor="phish-url-input" className="block text-sm font-medium text-ink">
            {t('input.urlLabel')}
          </label>
          <input
            id="phish-url-input"
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={t('input.urlPlaceholder')}
            className="mt-2 min-h-[44px] w-full rounded-xl border border-line bg-surface/40 px-3.5 py-2.5 font-mono text-sm text-ink placeholder:font-sans placeholder:text-muted/70 focus:border-accent focus:bg-card focus:ring-2 focus:ring-accent/20"
          />
          <p className="mt-2 text-xs text-muted">
            {t('input.urlHintBefore')}
            <code className="rounded bg-surface px-1 py-0.5 font-mono">https://</code>
            {t('input.urlHintAfter')}
          </p>
        </div>

        <div
          role="tabpanel"
          id="panel-image"
          aria-labelledby="tab-image"
          hidden={activeTab !== 'image'}
        >
          <input
            ref={fileInputRef}
            id="phish-image-input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) {
                void handleImageFile(selected);
              }
            }}
            className="sr-only"
          />

          {!image ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) {
                  void handleImageFile(dropped);
                }
              }}
              className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
                isDragging
                  ? 'border-accent bg-accent/5'
                  : 'border-line bg-surface/40 hover:border-muted'
              }`}
            >
              <svg className="h-9 w-9 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" strokeLinecap="round" />
                <polyline points="17 8 12 3 7 8" strokeLinecap="round" strokeLinejoin="round" />
                <line x1="12" y1="3" x2="12" y2="15" strokeLinecap="round" />
              </svg>
              <p className="mt-2 text-sm font-medium text-ink">
                {t('input.dropTitle')}
              </p>
              <p className="mt-1 text-xs text-muted">
                {t('input.dropFormats')}
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="btn-secondary mt-4"
              >
                {t('input.chooseFile')}
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3 sm:flex-row sm:items-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- yerel data URL önizlemesi */}
              <img
                src={image.previewUrl}
                alt={t('input.previewAlt')}
                className="h-28 w-full rounded-lg border border-line bg-card object-contain sm:w-36"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="truncate text-sm font-semibold text-ink">{image.name}</p>
                <p className="text-xs text-muted">
                  {formatBytes(image.size)} · {image.mime.replace('image/', '').toUpperCase()}
                </p>
                <p className="text-xs text-muted">
                  {t('input.exifLine')}
                  {image.exif.present ? t('input.exifPresent') : t('input.exifAbsent')}
                </p>
                {!settings.aiEnabled && (
                  <p className="text-xs font-medium text-risk-suspicious">
                    {t('input.localOcrNote')}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 gap-2">
                <button type="button" onClick={() => fileInputRef.current?.click()} className="btn-secondary px-3 text-xs">
                  {t('input.replace')}
                </button>
                <button
                  type="button"
                  onClick={clearImage}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-risk-high/40 bg-risk-high-surface px-3 text-xs font-semibold text-risk-high transition hover:bg-risk-high-surface/70"
                >
                  {t('input.remove')}
                </button>
              </div>
            </div>
          )}

          {image && image.qrInfos.length > 0 && (
            <div className="mt-3 space-y-2" aria-label={t('input.qrListAria')}>
              {image.qrInfos.map((info, idx) => (
                <div
                  key={`${idx}-${info.display}`}
                  className="space-y-1.5 rounded-xl border border-line bg-card p-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-[11px] font-semibold text-accent">
                      <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <rect x="3" y="3" width="7" height="7" rx="1" />
                        <rect x="14" y="3" width="7" height="7" rx="1" />
                        <rect x="3" y="14" width="7" height="7" rx="1" />
                        <path d="M14 14h3v3h-3zM21 14v.01M14 21v.01M21 21v.01" strokeLinecap="round" />
                      </svg>
                      <span>{t('input.qrDecoded')}</span>
                    </span>
                    <span className="text-[11px] font-medium text-muted">
                      {t(`input.qrKinds.${QR_KIND_KEYS[info.kind]}`)}
                    </span>
                  </div>
                  {/* Güvenli gösterim: düz metin, tıklanamaz ve kopyalanamaz */}
                  <p className="select-none break-all font-mono text-xs leading-relaxed text-ink">
                    {info.display || t('input.qrEmpty')}
                  </p>
                  {info.warnings.map((warning, warningIdx) => (
                    <p
                      key={warningIdx}
                      className="text-xs font-semibold leading-relaxed text-risk-suspicious"
                    >
                      {warning}
                    </p>
                  ))}
                </div>
              ))}
            </div>
          )}

          {imageError && (
            <p role="alert" className="mt-2 text-xs font-medium text-risk-high">
              {imageError}
            </p>
          )}
        </div>
      </div>

      {/* Çoklu giriş rozetleri */}
      {hasAnyInput && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <span className="text-xs font-medium text-muted">{t('input.badges.inputs')}</span>
          {hasText && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent">
              <span>{t('input.badges.textCount', { count: trimmedText.length })}</span>
              <button
                type="button"
                onClick={() => setText('')}
                aria-label={t('input.badges.clearText')}
                className="relative rounded-full p-0.5 hover:bg-accent/20 before:absolute before:left-1/2 before:top-1/2 before:h-11 before:w-11 before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" />
                </svg>
              </button>
            </span>
          )}
          {hasUrl && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent">
              <span>{t('input.badges.url')}</span>
              <button
                type="button"
                onClick={() => setUrl('')}
                aria-label={t('input.badges.clearUrl')}
                className="relative rounded-full p-0.5 hover:bg-accent/20 before:absolute before:left-1/2 before:top-1/2 before:h-11 before:w-11 before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" />
                </svg>
              </button>
            </span>
          )}
          {hasImage && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent">
              <span>{t('input.badges.image')}</span>
              <button
                type="button"
                onClick={clearImage}
                aria-label={t('input.badges.clearImage')}
                className="relative rounded-full p-0.5 hover:bg-accent/20 before:absolute before:left-1/2 before:top-1/2 before:h-11 before:w-11 before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" />
                </svg>
              </button>
            </span>
          )}
        </div>
      )}

      {/* Örnek çipleri */}
      <div className="mt-4 border-t border-line pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">
            {t('input.samplesLabel')}
          </span>
          {SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              disabled={isAnalyzing}
              onClick={() => applySample(sample)}
              title={t(`samples.${sample.id}.description` as const)}
              className="inline-flex min-h-[44px] items-center rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-medium text-ink transition hover:bg-card disabled:opacity-50"
            >
              {t(`samples.${sample.id}.label` as const)}
            </button>
          ))}
        </div>
      </div>

      {/* Analiz butonu */}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div aria-live="polite" className="sr-only">
          {isAnalyzing ? activeStepLabel : ''}
        </div>
        <p className="text-xs text-muted">
          {settings.aiEnabled
            ? settings.followRedirects
              ? t('input.fullNote')
              : t('input.modelNote')
            : settings.followRedirects
              ? t('input.networkNote')
              : t('input.localNote')}
        </p>
        <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
          {/* Kriz 3: görünür AI anahtarı — 'Analiz Et' düğmesinin hemen yanında,
              Ayarlar çekmecesindeki anahtarla senkron (settings.aiEnabled). */}
          <div className="flex flex-col items-start gap-1">
            <button
              type="button"
              role="switch"
              aria-checked={settings.aiEnabled}
              disabled={aiForcedOff || aiMissing}
              onClick={toggleAi}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-full border px-3.5 py-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                settings.aiEnabled
                  ? 'border-accent/40 bg-accent/10'
                  : 'border-line bg-surface'
              }`}
            >
              <span
                className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                  settings.aiEnabled ? 'bg-accent' : 'bg-line'
                }`}
                aria-hidden="true"
              >
                <span
                  className={`h-5 w-5 rounded-full bg-card shadow-xs transition-transform ${
                    settings.aiEnabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
              <span className="text-xs font-semibold text-ink">{t('input.aiToggle')}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  settings.aiEnabled ? 'text-accent' : 'text-muted'
                }`}
              >
                {settings.aiEnabled ? t('input.aiOn') : t('input.aiOff')}
              </span>
            </button>
            {aiMissing && (
              <p role="status" className="max-w-xs text-xs text-muted">
                {t('input.aiMissing')}
              </p>
            )}
            {aiForcedOff && (
              <p className="text-xs font-medium text-risk-suspicious">
                {t('input.aiForcedOffBefore')}
                <code className="font-mono">?ai=off</code>
                {t('input.aiForcedOffAfter')}
              </p>
            )}
          </div>
          {canRescan && !isAnalyzing && (
            <button
              type="button"
              onClick={() => void handleAnalyze(lastPayloadRef.current ?? undefined)}
              title={t('input.rescanTitle')}
              className="btn-secondary min-h-[48px] sm:w-auto"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M21 12a9 9 0 1 1-2.64-6.36" strokeLinecap="round" />
                <polyline points="21 3 21 9 15 9" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>{t('input.rescan')}</span>
            </button>
          )}
          {isAnalyzing && (
            <button
              type="button"
              onClick={handleCancel}
              className="btn-secondary min-h-[48px] sm:w-auto"
            >
              {t('input.cancel')}
            </button>
          )}
          <button
            id="analyze-submit-btn"
            type="button"
            disabled={!hasAnyInput || isAnalyzing}
            onClick={() => void handleAnalyze()}
            className="btn-primary min-h-[48px] w-full shrink-0 sm:w-auto"
          >
            {isAnalyzing ? (
              <>
                <svg
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
                  <path d="M22 12a10 10 0 0 1-10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                </svg>
                <span>{activeStepLabel}</span>
              </>
            ) : (
              <>
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="m9 12 2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>{t('input.analyze')}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {settings.aiEnabled && (
        <p className="mt-2 text-right text-xs text-muted">
          {t('input.aiTimingNote')}
        </p>
      )}

      {cancelNotice && (
        <p role="status" className="mt-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink">
          {cancelNotice}
        </p>
      )}
    </section>
  );
}
