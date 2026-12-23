// app/batch/page.tsx
'use client';

import { submitAnalysis } from '@/lib/submitAnalysis';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LIMITS } from '@/lib/config';
import { csvEscape } from '@/lib/csv';
import { handleTablistArrowKeys } from '@/lib/rovingTabs';
import { MAX_HISTORY_ITEMS, Settings, addHistory, bandFor, exportJson } from '@/lib/clientConfig';
import { SAMPLES } from '@/lib/data/samples';
import { trustForReport } from '@/lib/trust';
import { AnalysisReport, AnalyzeRequest, RiskBand, Signal } from '@/lib/types';
import {
  AI_BATCH_FREE_LIMIT,
  BATCH_DELAY_AI_EVERYWHERE_MS,
  BATCH_DELAY_MS,
  BATCH_MAX_RETRIES,
  BatchHttpError,
  aiEnabledForIndex,
  isAiRateError,
  runBatch,
} from '@/lib/batchRunner';
import {
  MAX_CSV_BYTES,
  ParseLinkCsvResult,
  buildSampleLinkCsv,
  parseLinkCsv,
} from '@/lib/csvImport';
import { formatMessage, TVars, useLang, useT } from '@/lib/i18n';
import { en } from '@/lib/i18n/en';
import { Container } from '@/components/Container';
import { useSettings } from '@/components/AppShell';
import { ReportCard } from '@/components/ReportCard';

// i18n: modül düzeyinde (hook'suz) metin üretimi için çeviri tipi.
type MsgFn = (path: Parameters<ReturnType<typeof useT>>[0], vars?: TVars) => string;

const MAX_BATCH_ITEMS = LIMITS.batchMaxItems; // P-K9: 50 (JSON/satır/CSV ortak sınır)

type InputMode = 'json' | 'lines' | 'csv';

const BATCH_TAB_IDS: readonly string[] = ['batch-tab-json', 'batch-tab-lines', 'batch-tab-csv'];

interface BatchInputItem {
  id?: string;
  text?: string;
  url?: string;
  csvRow?: number;
  display: string;
}

// P-K9: canlı durumlu sonuç satırı (bekliyor → analiz ediliyor → tamam/hata)
export interface RunRow {
  key: string;
  index: number;
  inputId?: string;
  inputUrl?: string;
  csvRow?: number;
  display: string;
  state: 'pending' | 'running' | 'retrying' | 'ok' | 'error';
  retryAttempt?: number;
  maxRetries?: number;
  error?: string;
  report?: AnalysisReport;
}

// i18n: bant ve canlı durum rozetleri sözlükten.
const BAND_BADGES: Record<RiskBand, { key: 'low' | 'suspicious' | 'high'; pillClass: string }> = {
  low: {
    key: 'low',
    pillClass: 'border-risk-low/40 bg-risk-low-surface text-risk-low',
  },
  suspicious: {
    key: 'suspicious',
    pillClass: 'border-risk-suspicious/40 bg-risk-suspicious-surface text-risk-suspicious',
  },
  high: {
    key: 'high',
    pillClass: 'border-risk-high/40 bg-risk-high-surface text-risk-high',
  },
};

const LIVE_BADGES: Record<
  'pending' | 'running' | 'retrying',
  {
    label: (row: RunRow, t: MsgFn) => string;
    pillClass: string;
  }
> = {
  pending: {
    label: (row, t) => t('batch.live.pending'),
    pillClass: 'border-line bg-surface text-muted',
  },
  running: {
    label: (row, t) => t('batch.live.running'),
    pillClass: 'border-accent/40 bg-accent/10 text-accent',
  },
  retrying: {
    label: (row, t) =>
      t('batch.live.retrying', {
        attempt: row.retryAttempt ?? 1,
        max: row.maxRetries ?? BATCH_MAX_RETRIES,
      }),
    pillClass: 'border-risk-suspicious/40 bg-risk-suspicious-surface text-risk-suspicious',
  },
};

const BENIGN_SAMPLE_MESSAGES: Array<{ id: string; text: string; url?: string }> = [
  {
    id: 'guvenli-toplanti',
    text: 'Yarın saat 14:00 toplantımız var, B blok 3. katta görüşmek üzere.',
  },
  {
    id: 'guvenli-edevlet',
    text: 'Resmi başvuru ve belge doğrulamalarınız için yalnızca e-Devlet kapısını kullanın: https://www.turkiye.gov.tr',
  },
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// i18n: doğrulama hataları dile göre — msg sözlük çeviricisi (useT) dışarıdan gelir.
function parseBatchJson(rawText: string, msg: MsgFn): BatchInputItem[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(msg('batch.errors.invalidJson'));
  }

  let rawItems: unknown[];
  if (Array.isArray(parsed)) {
    rawItems = parsed;
  } else if (isPlainObject(parsed) && Array.isArray(parsed.messages)) {
    rawItems = parsed.messages;
  } else {
    throw new Error(msg('batch.errors.jsonFormat'));
  }

  if (rawItems.length === 0) {
    throw new Error(msg('batch.errors.emptyJson'));
  }

  if (rawItems.length > MAX_BATCH_ITEMS) {
    throw new Error(
      msg('batch.errors.tooManyItems', { max: MAX_BATCH_ITEMS, count: rawItems.length })
    );
  }

  const normalized: BatchInputItem[] = [];

  for (let i = 0; i < rawItems.length; i += 1) {
    const raw = rawItems[i];
    const rowNo = i + 1;

    if (typeof raw === 'string') {
      const trimmed = raw.trim().slice(0, LIMITS.maxTextChars);
      if (!trimmed) {
        throw new Error(msg('batch.errors.emptyItem', { row: rowNo }));
      }
      normalized.push({
        text: trimmed,
        display: trimmed,
      });
      continue;
    }

    if (!isPlainObject(raw)) {
      throw new Error(msg('batch.errors.invalidItem', { row: rowNo }));
    }

    let id: string | undefined;
    if (raw.id !== undefined) {
      if (typeof raw.id === 'string') {
        const trimmedId = raw.id.trim();
        if (trimmedId) id = trimmedId;
      } else if (typeof raw.id === 'number' && Number.isFinite(raw.id)) {
        id = String(raw.id);
      } else {
        throw new Error(msg('batch.errors.idNotString', { row: rowNo }));
      }
    }

    if (raw.text !== undefined && typeof raw.text !== 'string') {
      throw new Error(msg('batch.errors.textNotString', { row: rowNo }));
    }
    if (raw.url !== undefined && typeof raw.url !== 'string') {
      throw new Error(msg('batch.errors.urlNotString', { row: rowNo }));
    }

    const text =
      typeof raw.text === 'string' ? raw.text.trim().slice(0, LIMITS.maxTextChars) : '';
    const url = typeof raw.url === 'string' ? raw.url.trim() : '';

    if (!text && !url) {
      throw new Error(msg('batch.errors.missingValue', { row: rowNo }));
    }

    normalized.push({
      ...(id ? { id } : {}),
      ...(text ? { text } : {}),
      ...(url ? { url } : {}),
      display: text || url,
    });
  }

  return normalized;
}

function parseLinesInput(rawLines: string, msg: MsgFn): BatchInputItem[] {
  const lines = rawLines
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    throw new Error(msg('batch.errors.emptyLines'));
  }

  if (lines.length > MAX_BATCH_ITEMS) {
    throw new Error(
      msg('batch.errors.tooManyLines', { max: MAX_BATCH_ITEMS, count: lines.length })
    );
  }

  return lines.map((line) => {
    const trimmed = line.slice(0, LIMITS.maxTextChars);
    return {
      text: trimmed,
      display: trimmed,
    };
  });
}

function topRiskSignals(report: AnalysisReport, limit = 2): Signal[] {
  return [...report.signals]
    .filter((s) => s.weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit);
}

function shortTextPreview(text: string, max = 72, noContentLabel = 'İçerik yok'): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (!collapsed) return noContentLabel;
  if (collapsed.length <= max) return collapsed;
  return `${collapsed.slice(0, max)}…`;
}

// Kriz 2: küçük güven/ risk rozetlerinin renkleri (history sayfasıyla aynı kural).
function domainTrustPillClass(score: number): string {
  if (score >= 70) return 'border-risk-low/40 bg-risk-low-surface text-risk-low';
  if (score >= 40) return 'border-risk-suspicious/40 bg-risk-suspicious-surface text-risk-suspicious';
  return 'border-risk-high/40 bg-risk-high-surface text-risk-high';
}

function contentRiskPillClass(score: number): string {
  if (score >= 70) return 'border-risk-high/40 bg-risk-high-surface text-risk-high';
  if (score >= 30) return 'border-risk-suspicious/40 bg-risk-suspicious-surface text-risk-suspicious';
  return 'border-risk-low/40 bg-risk-low-surface text-risk-low';
}

function downloadText(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

// P-K9: sonuç CSV'si — satır no, url, skor, bant, en güçlü 2 sinyal,
// hata mesajı, AI kullanıldı mı. csvEscape ile formül enjeksiyonu korunur.
// F14 (QA): Türkçe Excel uyumluluğu için ayraç ';' ve dosya başında UTF-8 BOM.
// Kriz 2: alan adı güveni / içerik riski sütunları eklendi.
export const RESULTS_CSV_DELIMITER = ';';

// Saf fonksiyon: test edilebilir CSV üretimi (indirim/indirme DOM'a bağımlıdır).
export function buildResultsCsv(
  rows: RunRow[],
  thresholds: Settings['thresholds']
): string {
  const header = [
    'satirNo',
    'id',
    'url',
    'skor',
    'bant',
    'enGuclu2Sinyal',
    'hata',
    'aiKullanildi',
    'alanAdiGuveni',
    'icerikRiski',
  ];
  const lines = [header.join(RESULTS_CSV_DELIMITER)];

  for (const row of rows) {
    const no = row.csvRow ?? row.index + 1;
    const idValue = row.inputId ?? '';
    const urlValue = row.report?.urls[0]?.input ?? row.inputUrl ?? '';

    if (row.state === 'ok' && row.report) {
      const scoreValue = Math.round(row.report.riskScore);
      const bandValue = bandFor(row.report.riskScore, thresholds);
      const topIds = topRiskSignals(row.report, 2)
        .map((s) => s.title)
        .join(' | ');
      // Kriz 3: AI sütunu evet / hayır / yedek (AI istendi ama yapılamadı → kural yedeği).
      const aiUsed = row.report.ai?.used
        ? 'evet'
        : row.report.ai?.fallback
          ? 'yedek'
          : 'hayır';
      const trust = trustForReport(row.report, thresholds);
      lines.push(
        [
          csvEscape(no, RESULTS_CSV_DELIMITER),
          csvEscape(idValue, RESULTS_CSV_DELIMITER),
          csvEscape(urlValue, RESULTS_CSV_DELIMITER),
          csvEscape(scoreValue, RESULTS_CSV_DELIMITER),
          csvEscape(bandValue, RESULTS_CSV_DELIMITER),
          csvEscape(topIds, RESULTS_CSV_DELIMITER),
          csvEscape('', RESULTS_CSV_DELIMITER),
          csvEscape(aiUsed, RESULTS_CSV_DELIMITER),
          csvEscape(trust.domain.score, RESULTS_CSV_DELIMITER),
          csvEscape(trust.content.score, RESULTS_CSV_DELIMITER),
        ].join(RESULTS_CSV_DELIMITER)
      );
    } else {
      lines.push(
        [
          csvEscape(no, RESULTS_CSV_DELIMITER),
          csvEscape(idValue, RESULTS_CSV_DELIMITER),
          csvEscape(urlValue, RESULTS_CSV_DELIMITER),
          csvEscape('', RESULTS_CSV_DELIMITER),
          // İş durdurulduysa sırası gelmeyen satır hata değildir.
          csvEscape(row.state === 'error' ? 'hata' : 'incelenmedi', RESULTS_CSV_DELIMITER),
          csvEscape('', RESULTS_CSV_DELIMITER),
          csvEscape(row.state === 'error' ? (row.error ?? 'Bilinmeyen hata') : '', RESULTS_CSV_DELIMITER),
          csvEscape('—', RESULTS_CSV_DELIMITER),
          csvEscape('', RESULTS_CSV_DELIMITER),
          csvEscape('', RESULTS_CSV_DELIMITER),
        ].join(RESULTS_CSV_DELIMITER)
      );
    }
  }

  return `﻿${lines.join('\r\n')}`;
}

function downloadResultsCsv(
  rows: RunRow[],
  thresholds: Settings['thresholds'],
  filename: string
): void {
  downloadText(buildResultsCsv(rows, thresholds), filename);
}

function buildExampleBatchPayload() {
  const demoSamples = SAMPLES.filter((s) => s.id !== 'guvenli')
    .slice(0, 3)
    .map((sample) => ({
      id: sample.id,
      ...(sample.text ? { text: sample.text } : {}),
      ...(sample.url ? { url: sample.url } : {}),
    }));

  return {
    messages: [...demoSamples, ...BENIGN_SAMPLE_MESSAGES],
  };
}

// F10 (Kriz 1 uyumu): geçmiş en fazla MAX_HISTORY_ITEMS rapor saklar.
// Bu sayıda fazla başarılı rapor üreten toplu işlerde eski kayıtlar listeden
// düşer — kullanıcıya küçük bir bilgi notu gösterilir.
// i18n: TR metni birebir korunur (testler doğrular); 'en' için sözlük şablonu.
export function historyTrimmedNotice(
  okCount: number,
  maxItems: number,
  lang: 'tr' | 'en' = 'tr'
): string | null {
  if (okCount <= maxItems) return null;
  if (lang === 'en') {
    return en.batch.historyTrimmed.replace(/\{max\}/g, String(maxItems));
  }
  return `Geçmiş en fazla ${maxItems} rapor saklar; bu çalıştırmadan en yeni ${maxItems} rapor geçmişe eklendi, daha eski kayıtlar listeden çıkarıldı.`;
}

export default function BatchPage() {
  const { settings, openSettings } = useSettings();
  const t = useT();
  const { lang } = useLang();

  const [mode, setMode] = useState<InputMode>('json');
  const [fileName, setFileName] = useState<string | null>(null);
  const [jsonItems, setJsonItems] = useState<BatchInputItem[] | null>(null);
  const [linesText, setLinesText] = useState('');
  const [csvResult, setCsvResult] = useState<ParseLinkCsvResult | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [validationError, setValidationError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [runRows, setRunRows] = useState<RunRow[]>([]);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [runStats, setRunStats] = useState<{ startedAt: number; done: number; elapsedMs: number } | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [useAiEverywhere, setUseAiEverywhere] = useState(false);
  // F10: geçmiş 50 sınırı aşıldığında gösterilen küçük bilgi notu.
  const [historyNote, setHistoryNote] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const cancelRequestedRef = useRef(false);
  const aiDisabledByRateRef = useRef(false);
  const pauseGateResolveRef = useRef<(() => void) | null>(null);
  const okCountRef = useRef(0);

  useEffect(() => {
    return () => {
      cancelRequestedRef.current = true;
      abortControllerRef.current?.abort();
    };
  }, []);

  const lineCount = useMemo(() => {
    if (!linesText.trim()) return 0;
    return linesText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean).length;
  }, [linesText]);

  const successfulReports = useMemo(
    () => runRows.filter((r) => r.state === 'ok' && r.report).map((r) => r.report as AnalysisReport),
    [runRows]
  );

  const bandSummary = useMemo(() => {
    let high = 0;
    let suspicious = 0;
    let low = 0;
    for (const report of successfulReports) {
      const band = bandFor(report.riskScore, settings.thresholds);
      if (band === 'high') high += 1;
      else if (band === 'suspicious') suspicious += 1;
      else low += 1;
    }
    return { high, suspicious, low };
  }, [successfulReports, settings.thresholds]);

  const statusCounts = useMemo(() => {
    let ok = 0;
    let error = 0;
    let retrying = 0;
    let running = 0;
    let pending = 0;
    for (const row of runRows) {
      if (row.state === 'ok') ok += 1;
      else if (row.state === 'error') error += 1;
      else if (row.state === 'retrying') retrying += 1;
      else if (row.state === 'running') running += 1;
      else pending += 1;
    }
    return { ok, error, retrying, running, pending };
  }, [runRows]);

  const etaText = useMemo(() => {
    if (!progress || !runStats || progress.done === 0 || progress.done >= progress.total) {
      return null;
    }
    const avgMsPerItem = runStats.elapsedMs / progress.done;
    const remainMs = avgMsPerItem * (progress.total - progress.done);
    const seconds = Math.max(1, Math.round(remainMs / 1000));
    // i18n: tahmini süre birimleri dile göre (TR 'dk/sn', EN 'min/s').
    return seconds >= 60
      ? lang === 'en'
        ? `~${Math.floor(seconds / 60)} min ${seconds % 60} s`
        : `~${Math.floor(seconds / 60)} dk ${seconds % 60} sn`
      : lang === 'en'
        ? `~${seconds} s`
        : `~${seconds} sn`;
  }, [progress, runStats, lang]);

  const handleJsonFile = async (file: File) => {
    setValidationError(null);
    if (!file.name.toLowerCase().endsWith('.json') && file.type && file.type !== 'application/json') {
      setValidationError(t('batch.errors.onlyJson'));
      return;
    }

    try {
      const content = await file.text();
      const items = parseBatchJson(content, t);
      setJsonItems(items);
      setFileName(file.name);
    } catch (err) {
      setJsonItems(null);
      setFileName(null);
      setValidationError(err instanceof Error ? err.message : t('batch.errors.jsonReadFailed'));
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const clearJsonSelection = () => {
    setJsonItems(null);
    setFileName(null);
    setValidationError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleCsvFile = async (file: File) => {
    setValidationError(null);
    if (!file.name.toLowerCase().endsWith('.csv') && file.type && file.type !== 'text/csv') {
      setValidationError(t('batch.errors.onlyCsv'));
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      setValidationError(t('batch.errors.csvTooBig'));
      return;
    }

    try {
      const content = await file.text();
      const parsed = parseLinkCsv(content);
      setCsvResult(parsed);
      setFileName(file.name);
      setValidationError(null);
    } catch (err) {
      setCsvResult(null);
      setFileName(null);
      setValidationError(err instanceof Error ? err.message : t('batch.errors.csvReadFailed'));
    } finally {
      if (csvInputRef.current) {
        csvInputRef.current.value = '';
      }
    }
  };

  const clearCsvSelection = () => {
    setCsvResult(null);
    setFileName(null);
    setValidationError(null);
    if (csvInputRef.current) {
      csvInputRef.current.value = '';
    }
  };

  const handleDownloadExampleJson = () => {
    exportJson(buildExampleBatchPayload(), 'baitlens-ornek-toplu.json');
  };

  const handleDownloadExampleCsv = () => {
    downloadText(`﻿${buildSampleLinkCsv()}`, 'baitlens-ornek-baglanti.csv');
  };

  const handleStopBatch = () => {
    cancelRequestedRef.current = true;
    abortControllerRef.current?.abort();
  };

  const handleResumeBatch = () => {
    pauseGateResolveRef.current?.();
    pauseGateResolveRef.current = null;
    setPaused(false);
  };

  const updateRunRow = (index: number, patch: Partial<RunRow>) => {
    setRunRows((prev) =>
      prev.map((row) => (row.index === index ? { ...row, ...patch } : row))
    );
  };

  const handleStartBatch = async () => {
    if (isRunning) return;
    setValidationError(null);

    let itemsToRun: BatchInputItem[];
    try {
      if (mode === 'json') {
        if (!jsonItems || jsonItems.length === 0) {
          throw new Error(t('batch.errors.needJson'));
        }
        itemsToRun = jsonItems;
      } else if (mode === 'csv') {
        if (!csvResult || csvResult.items.length === 0) {
          throw new Error(t('batch.errors.needCsv'));
        }
        itemsToRun = csvResult.items.map((item) => ({
          ...(item.id ? { id: item.id } : {}),
          ...(item.url ? { url: item.url.slice(0, LIMITS.maxTextChars) } : {}),
          ...(item.text ? { text: item.text.slice(0, LIMITS.maxTextChars) } : {}),
          csvRow: item.row,
          display: item.url ?? item.text ?? '',
        }));
      } else {
        itemsToRun = parseLinesInput(linesText, t);
      }
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : t('batch.errors.invalidInput'));
      return;
    }

    cancelRequestedRef.current = false;
    aiDisabledByRateRef.current = false;
    okCountRef.current = 0;
    setAiNotice(null);
    setHistoryNote(null);
    setPaused(false);
    setExpandedKey(null);
    setRunRows(
      itemsToRun.map((item, i) => ({
        key: `batch-row-${i}`,
        index: i,
        ...(item.id ? { inputId: item.id } : {}),
        ...(item.url ? { inputUrl: item.url } : {}),
        ...(item.csvRow ? { csvRow: item.csvRow } : {}),
        display: item.display,
        state: 'pending' as const,
      }))
    );
    setIsRunning(true);
    setProgress({ done: 0, total: itemsToRun.length });
    setRunStats({ startedAt: Date.now(), done: 0, elapsedMs: 0 });

    const aiEnabledSetting = settings.aiEnabled;
    const followRedirectsSetting = settings.followRedirects;
    const useAiEverywhereSetting = useAiEverywhere;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    // P-K9: arayüz donmasın — sıralı istekler arasına bekleme konur.
    // F13: sunucu hız sınırı (40 istek/dk) altında kalmak için 1600 ms;
    // 'Tümünde yapay zekâ' modunda AI sınırı (8/dk) için 7600 ms.
    const delayMs =
      aiEnabledSetting && useAiEverywhereSetting
        ? BATCH_DELAY_AI_EVERYWHERE_MS
        : BATCH_DELAY_MS;

    const analyzeOne = async (
      item: BatchInputItem,
      index: number,
      signal: AbortSignal
    ): Promise<AnalysisReport> => {
      const aiEnabled = aiEnabledForIndex(index, {
        aiEnabled: aiEnabledSetting,
        useAiEverywhere: useAiEverywhereSetting,
        aiDisabledByRate: aiDisabledByRateRef.current,
      });

      if (
        index === AI_BATCH_FREE_LIMIT &&
        aiEnabledSetting &&
        !useAiEverywhereSetting &&
        !aiDisabledByRateRef.current
      ) {
        setAiNotice(t('batch.aiNoticeFreeLimit'));
      }

      const payload: AnalyzeRequest = {
        ...(item.text ? { text: item.text } : {}),
        ...(item.url ? { url: item.url } : {}),
        options: {
          aiEnabled,
          followRedirects: followRedirectsSetting,
          // i18n: rapor dili — arayüz dili isteğe eklenir.
          lang,
        },
      };

      let res: Response;
      try {
        res = await submitAnalysis(payload, signal);
      } catch (err) {
        if (signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          throw err; // Durdur: çalıştırıcı akışı keser
        }
        throw new BatchHttpError(
          err instanceof Error ? err.message : t('batch.errors.networkError')
        ); // yeniden denenebilir
      }

      const data = (await res.json().catch(() => null)) as
        | AnalysisReport
        | { message?: string; error?: string }
        | null;

      if (!res.ok || !data || !('riskScore' in data)) {
        const msg =
          data && typeof data === 'object' && 'message' in data && typeof data.message === 'string'
            ? data.message
            : t('batch.errors.serverError', { status: res.status });
        const retryAfter = Number(res.headers.get('retry-after'));
        throw new BatchHttpError(
          msg,
          res.status,
          Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : undefined
        );
      }

      const report = data as AnalysisReport;
      // Kriz 3: kota hatalarında AI otomatik kapatılır; kalan bağlantılar kural
      // tabanlı yedek analizle sürer. Hem ham hata kodu hem de yeni
      // failureKind='quota' alanı üzerinden tespit edilir.
      const quotaFailure =
        (report.ai?.error && isAiRateError(report.ai.error)) ||
        (report.ai?.fallback === true && report.ai?.failureKind === 'quota');
      if (quotaFailure && !aiDisabledByRateRef.current) {
        aiDisabledByRateRef.current = true;
        setAiNotice(t('batch.aiNoticeQuota'));
      }
      return report;
    };

    try {
      await runBatch(itemsToRun, analyzeOne, {
        signal: controller.signal,
        delayMs,
        pauseGate: () =>
          new Promise<void>((resolve) => {
            pauseGateResolveRef.current = resolve;
          }),
        onEvent: (event) => {
          switch (event.type) {
            case 'item-start':
              updateRunRow(event.index, { state: 'running' });
              break;
            case 'item-retry':
              updateRunRow(event.index, {
                state: 'retrying',
                retryAttempt: event.attempt,
                maxRetries: event.maxRetries,
              });
              break;
            case 'item-ok':
              // F10 (Kriz 1 uyumu): her başarılı rapor zaman damgasıyla
              // localStorage geçmişine yazılır (clientConfig.addHistory).
              okCountRef.current += 1;
              addHistory(event.value);
              updateRunRow(event.index, { state: 'ok', report: event.value });
              break;
            case 'item-error':
              updateRunRow(event.index, { state: 'error', error: event.error });
              break;
            case 'paused':
              setPaused(true);
              break;
            case 'progress':
              setProgress({ done: event.done, total: event.total });
              setRunStats((prev) =>
                prev
                  ? { startedAt: prev.startedAt, done: event.done, elapsedMs: Date.now() - prev.startedAt }
                  : prev
              );
              break;
          }
        },
      });
    } finally {
      abortControllerRef.current = null;
      pauseGateResolveRef.current = null;
      setIsRunning(false);
      setPaused(false);
      // Yarıda kesilen satır "inceleniyor" görünmesin.
      setRunRows((prev) =>
        prev.map((row) => (row.state === 'running' || row.state === 'retrying' ? { ...row, state: 'pending' } : row))
      );
      // F10: 50 rapor sınırını aşan toplu işlerde kullanıcıya bilgi notu.
      setHistoryNote(historyTrimmedNotice(okCountRef.current, MAX_HISTORY_ITEMS, lang));
    }
  };

  const progressPct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.done / progress.total) * 100))
      : 0;

  const canStart =
    !isRunning &&
    (mode === 'json'
      ? Boolean(jsonItems && jsonItems.length > 0)
      : mode === 'csv'
        ? Boolean(csvResult && csvResult.items.length > 0)
        : lineCount > 0);

  const progressLabel = isRunning
    ? paused
      ? t('batch.progress.paused')
      : t('batch.progress.label')
    : progress && progress.done < progress.total
      ? t('batch.progress.stopped')
      : t('batch.progress.done');

  const renderStatusPill = (row: RunRow) => {
    if (row.state === 'ok') {
      const badge = BAND_BADGES[bandFor(row.report!.riskScore, settings.thresholds)];
      return (
        <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${badge.pillClass}`}>
          {t(`bands.${badge.key}` as const)}
        </span>
      );
    }
    if (row.state === 'error') {
      return (
        <span className="inline-flex items-center rounded-full border border-risk-high/40 bg-risk-high-surface px-2.5 py-0.5 text-xs font-bold text-risk-high">
          {t('batch.errorBadge')}
        </span>
      );
    }
    const badge = LIVE_BADGES[row.state];
    return (
      <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.pillClass}`}>
        {badge.label(row, t)}
      </span>
    );
  };

  return (
    <Container size="5xl" className="space-y-6">
      {/* Üst başlık */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1>{t('batch.title')}</h1>
          <p className="mt-1 text-sm text-ink">
            {t('batch.description', { max: MAX_BATCH_ITEMS })}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            onClick={handleDownloadExampleCsv}
            className="btn-secondary text-xs"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" strokeLinecap="round" />
              <polyline points="7 10 12 15 17 10" strokeLinecap="round" strokeLinejoin="round" />
              <line x1="12" y1="15" x2="12" y2="3" strokeLinecap="round" />
            </svg>
            <span>{t('batch.exampleCsv')}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadExampleJson}
            className="btn-secondary text-xs"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" strokeLinecap="round" />
              <polyline points="7 10 12 15 17 10" strokeLinecap="round" strokeLinejoin="round" />
              <line x1="12" y1="15" x2="12" y2="3" strokeLinecap="round" />
            </svg>
            <span>{t('batch.exampleJson')}</span>
          </button>
        </div>
      </div>

      {/* Aktif ayar özeti */}
      <div className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs text-muted">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-ink">{t('batch.activeSettings')}</span>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold ${
              settings.aiEnabled
                ? 'border-accent/30 bg-accent/10 text-accent'
                : 'border-risk-suspicious/40 bg-risk-suspicious-surface text-risk-suspicious'
            }`}
          >
            {settings.aiEnabled ? t('batch.aiOn') : t('batch.aiOff')}
          </span>
          <span className="inline-flex items-center rounded-full border border-line bg-surface px-2.5 py-0.5 font-medium text-muted">
            {settings.followRedirects ? t('batch.redirectsOn') : t('batch.redirectsOff')}
          </span>
          {settings.aiEnabled && (
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-line bg-surface px-2.5 py-1 font-medium text-muted">
              <input
                type="checkbox"
                checked={useAiEverywhere}
                disabled={isRunning}
                onChange={(e) => setUseAiEverywhere(e.target.checked)}
                className="h-3.5 w-3.5 accent-accent"
              />
              {t('batch.useAiEverywhere')}
            </label>
          )}
        </div>

        <button
          type="button"
          onClick={openSettings}
          disabled={isRunning}
          className="min-h-[44px] rounded-lg px-2.5 text-xs font-semibold text-accent transition hover:bg-accent/10 disabled:opacity-50"
        >
          {t('batch.changeSettings')}
        </button>
      </div>

      {/* Yapay zekâ kota bildirimi */}
      {aiNotice && (
        <p
          role="status"
          className="rounded-xl border border-accent/40 bg-accent/10 px-3.5 py-2.5 text-xs font-medium text-accent"
        >
          {aiNotice}
        </p>
      )}

      {/* F10: geçmiş sınırı bilgisi */}
      {historyNote && (
        <p
          role="status"
          className="rounded-xl border border-line bg-surface px-3.5 py-2.5 text-xs font-medium text-muted"
        >
          {historyNote}
        </p>
      )}

      {/* Girdi paneli */}
      <section
        aria-label={t('batch.inputAria')}
        className="card p-4 sm:p-6"
      >
        {/* Sekmeler */}
        <div
          role="tablist"
          aria-label={t('batch.tablistAria')}
          className="grid grid-cols-3 gap-1.5 rounded-xl bg-surface p-1"
          onKeyDown={(e) =>
            handleTablistArrowKeys(e, BATCH_TAB_IDS, `batch-tab-${mode}`, (id) => {
              setMode(id === 'batch-tab-json' ? 'json' : id === 'batch-tab-lines' ? 'lines' : 'csv');
              setValidationError(null);
            })
          }
        >
          <button
            type="button"
            role="tab"
            id="batch-tab-json"
            aria-selected={mode === 'json'}
            aria-controls="batch-panel-json"
            disabled={isRunning}
            tabIndex={mode === 'json' ? 0 : -1}
            onClick={() => {
              setMode('json');
              setValidationError(null);
            }}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              mode === 'json'
                ? 'bg-card text-ink shadow-xs'
                : 'text-muted hover:text-ink'
            }`}
          >
            <span>{t('batch.tabs.json')}</span>
            {jsonItems && (
              <span className="rounded-full bg-accent/10 px-2 py-0.5 font-mono text-[11px] font-bold text-accent">
                {jsonItems.length}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            id="batch-tab-lines"
            aria-selected={mode === 'lines'}
            aria-controls="batch-panel-lines"
            disabled={isRunning}
            tabIndex={mode === 'lines' ? 0 : -1}
            onClick={() => {
              setMode('lines');
              setValidationError(null);
            }}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              mode === 'lines'
                ? 'bg-card text-ink shadow-xs'
                : 'text-muted hover:text-ink'
            }`}
          >
            <span>{t('batch.tabs.lines')}</span>
            {lineCount > 0 && (
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                  lineCount > MAX_BATCH_ITEMS
                    ? 'bg-risk-high-surface text-risk-high'
                    : 'bg-accent/10 text-accent'
                }`}
              >
                {lineCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            id="batch-tab-csv"
            aria-selected={mode === 'csv'}
            aria-controls="batch-panel-csv"
            disabled={isRunning}
            tabIndex={mode === 'csv' ? 0 : -1}
            onClick={() => {
              setMode('csv');
              setValidationError(null);
            }}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              mode === 'csv'
                ? 'bg-card text-ink shadow-xs'
                : 'text-muted hover:text-ink'
            }`}
          >
            <span>{t('batch.tabs.csv')}</span>
            {csvResult && (
              <span className="rounded-full bg-accent/10 px-2 py-0.5 font-mono text-[11px] font-bold text-accent">
                {csvResult.items.length}
              </span>
            )}
          </button>
        </div>

        {/* JSON yükleme paneli */}
        <div
          role="tabpanel"
          id="batch-panel-json"
          aria-labelledby="batch-tab-json"
          hidden={mode !== 'json'}
          className="mt-4"
        >
          <input
            ref={fileInputRef}
            id="batch-json-input"
            type="file"
            accept="application/json,.json"
            disabled={isRunning}
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) {
                void handleJsonFile(selected);
              }
            }}
            className="sr-only"
          />

          {!jsonItems ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!isRunning) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (isRunning) return;
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) {
                  void handleJsonFile(dropped);
                }
              }}
              className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
                isDragging
                  ? 'border-accent bg-accent/5'
                  : 'border-line bg-surface/40 hover:border-muted'
              }`}
            >
              <svg className="h-9 w-9 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" strokeLinecap="round" strokeLinejoin="round" />
                <polyline points="14 2 14 8 20 8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <p className="mt-2 text-sm font-semibold text-ink">
                {t('batch.jsonDrop.title')}
              </p>
              <p className="mt-1 text-xs text-muted">
                {formatMessage(t('batch.jsonDrop.formats'), {
                  array: (
                    <code key="a" className="rounded bg-surface px-1">[&quot;...&quot;]</code>
                  ),
                  objects: (
                    <code key="b" className="rounded bg-surface px-1">{`[{ id?, text?, url? }]`}</code>
                  ),
                  messages: (
                    <code key="c" className="rounded bg-surface px-1">{`{ messages: [...] }`}</code>
                  ),
                  max: MAX_BATCH_ITEMS,
                })}
              </p>
              <button
                type="button"
                disabled={isRunning}
                onClick={() => fileInputRef.current?.click()}
                className="btn-secondary mt-4 disabled:opacity-50"
              >
                {t('batch.jsonDrop.choose')}
              </button>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-ink">{fileName}</p>
                  <p className="text-xs text-muted">
                    {t('batch.jsonValidated', { count: jsonItems.length })}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => fileInputRef.current?.click()}
                    className="btn-secondary px-3 text-xs disabled:opacity-50"
                  >
                    {t('input.replace')}
                  </button>
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={clearJsonSelection}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-risk-high/40 bg-risk-high-surface px-3 text-xs font-semibold text-risk-high transition hover:bg-risk-high-surface/70 disabled:opacity-50"
                  >
                    {t('input.remove')}
                  </button>
                </div>
              </div>

              <ul className="max-h-40 space-y-1.5 overflow-y-auto border-t border-line pt-2.5 text-xs text-muted">
                {jsonItems.map((item, idx) => (
                  <li key={`${item.id ?? idx}`} className="flex items-baseline gap-2 truncate">
                    <span className="shrink-0 font-mono font-semibold text-muted">
                      #{idx + 1}
                    </span>
                    {item.id && (
                      <span className="shrink-0 rounded border border-line bg-card px-1.5 py-0.5 font-mono text-[11px] text-muted">
                        {item.id}
                      </span>
                    )}
                    <span className="truncate">{item.display}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Satır satır metin paneli */}
        <div
          role="tabpanel"
          id="batch-panel-lines"
          aria-labelledby="batch-tab-lines"
          hidden={mode !== 'lines'}
          className="mt-4"
        >
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="batch-lines-textarea" className="text-sm font-medium text-ink">
              {t('batch.lines.label')}
            </label>
            <span
              className={`font-mono text-xs font-semibold tabular-nums ${
                lineCount > MAX_BATCH_ITEMS ? 'text-risk-high' : 'text-muted'
              }`}
            >
              {t('batch.lines.count', { count: lineCount, max: MAX_BATCH_ITEMS })}
            </span>
          </div>
          <textarea
            id="batch-lines-textarea"
            rows={7}
            disabled={isRunning}
            value={linesText}
            onChange={(e) => {
              setLinesText(e.target.value);
              setValidationError(null);
            }}
            placeholder={t('batch.lines.placeholder')}
            className="mt-2 w-full rounded-xl border border-line bg-surface/40 px-3.5 py-3 text-sm leading-relaxed text-ink placeholder:text-muted/70 focus:border-accent focus:bg-card focus:ring-2 focus:ring-accent/20 disabled:opacity-60"
          />
        </div>

        {/* CSV yükleme paneli (P-K9) */}
        <div
          role="tabpanel"
          id="batch-panel-csv"
          aria-labelledby="batch-tab-csv"
          hidden={mode !== 'csv'}
          className="mt-4"
        >
          <input
            ref={csvInputRef}
            id="batch-csv-input"
            type="file"
            accept=".csv,text/csv"
            disabled={isRunning}
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) {
                void handleCsvFile(selected);
              }
            }}
            className="sr-only"
          />

          {!csvResult ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!isRunning) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (isRunning) return;
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) {
                  void handleCsvFile(dropped);
                }
              }}
              className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
                isDragging
                  ? 'border-accent bg-accent/5'
                  : 'border-line bg-surface/40 hover:border-muted'
              }`}
            >
              <svg className="h-9 w-9 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" strokeLinecap="round" strokeLinejoin="round" />
                <polyline points="14 2 14 8 20 8" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M8 13h8M8 17h5" strokeLinecap="round" />
              </svg>
              <p className="mt-2 text-sm font-semibold text-ink">
                {t('batch.csvDrop.title')}
              </p>
              <p className="mt-1 text-xs text-muted">
                {formatMessage(t('batch.csvDrop.columns'), {
                  url: <code key="u" className="rounded bg-surface px-1">url</code>,
                  text: <code key="t" className="rounded bg-surface px-1">text</code>,
                  id: <code key="i" className="rounded bg-surface px-1">id</code>,
                  max: MAX_BATCH_ITEMS,
                })}
              </p>
              <button
                type="button"
                disabled={isRunning}
                onClick={() => csvInputRef.current?.click()}
                className="btn-secondary mt-4 disabled:opacity-50"
              >
                {t('batch.csvDrop.choose')}
              </button>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-ink">{fileName}</p>
                  <p className="text-xs text-muted">
                    {t('batch.csvValidated', { count: csvResult.items.length })}
                    {' '}
                    {csvResult.hadHeader ? t('batch.headerFound') : t('batch.headerMissing')}
                    {' '}
                    {t('batch.delimiter')}
                    <code className="rounded bg-card px-1">
                      {csvResult.delimiter === '\t' ? t('batch.delimiterTab') : csvResult.delimiter}
                    </code>
                  </p>
                  {csvResult.duplicatesSkipped > 0 && (
                    <p className="mt-1 text-xs font-medium text-muted">
                      {t('batch.duplicatesSkipped', { count: csvResult.duplicatesSkipped })}
                    </p>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => csvInputRef.current?.click()}
                    className="btn-secondary px-3 text-xs disabled:opacity-50"
                  >
                    {t('input.replace')}
                  </button>
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={clearCsvSelection}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-risk-high/40 bg-risk-high-surface px-3 text-xs font-semibold text-risk-high transition hover:bg-risk-high-surface/70 disabled:opacity-50"
                  >
                    {t('input.remove')}
                  </button>
                </div>
              </div>

              {/* Önizleme: ilk 10 satır */}
              <div className="overflow-hidden rounded-lg border border-line">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-line bg-card font-semibold text-muted">
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">{t('batch.previewRow')}</th>
                      <th className="px-3 py-2">{t('batch.previewContent')}</th>
                      <th className="px-3 py-2">id</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {csvResult.items.slice(0, 10).map((item, idx) => (
                      <tr key={`${item.row}-${idx}`} className="bg-card">
                        <td className="px-3 py-2 font-mono text-muted">{idx + 1}</td>
                        <td className="px-3 py-2 font-mono text-muted">{item.row}</td>
                        <td className="max-w-[16rem] px-3 py-2">
                          <span className="block truncate" title={item.url ?? item.text}>
                            {item.url ? (
                              <span className="text-accent">{item.url}</span>
                            ) : (
                              <span className="text-ink">{shortTextPreview(item.text ?? '', 64)}</span>
                            )}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-muted">{item.id ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {csvResult.items.length > 10 && (
                <p className="text-xs text-muted">
                  {t('batch.previewMore', { count: csvResult.items.length })}
                </p>
              )}

              {/* Satır hataları */}
              {csvResult.errors.length > 0 && (
                <div className="rounded-lg border border-risk-suspicious/40 bg-risk-suspicious-surface p-3 text-xs">
                  <p className="font-semibold text-risk-suspicious">
                    {t('batch.errorsTitle', { count: csvResult.errors.length })}
                  </p>
                  <ul className="mt-1.5 list-inside list-disc space-y-1 text-muted">
                    {csvResult.errors.slice(0, 10).map((err) => (
                      <li key={err.row}>{err.message}</li>
                    ))}
                  </ul>
                  {csvResult.errors.length > 10 && (
                    <p className="mt-1 text-muted">
                      {t('batch.errorsMore', { count: csvResult.errors.length - 10 })}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Doğrulama hatası */}
        {validationError && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-risk-high/40 bg-risk-high-surface px-3.5 py-2.5 text-xs font-medium text-risk-high"
          >
            {validationError}
          </p>
        )}

        {/* Eylem butonları */}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted">
            {t('batch.footerNote')}
            {isRunning ? t('batch.footerRunningNote') : ''}
          </p>

          <div className="flex flex-wrap gap-2">
            {isRunning && (
              <button
                type="button"
                onClick={handleStopBatch}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-risk-high/40 bg-risk-high-surface px-4 text-sm font-semibold text-risk-high transition hover:bg-risk-high-surface/70"
              >
                {t('batch.stop')}
              </button>
            )}
            {isRunning && paused && (
              <button
                type="button"
                onClick={handleResumeBatch}
                className="btn-secondary min-h-[44px] px-4 text-sm"
              >
                {t('batch.resume')}
              </button>
            )}

            <button
              type="button"
              disabled={!canStart}
              onClick={() => void handleStartBatch()}
              className="btn-primary min-h-[48px] w-full sm:w-auto"
            >
              {isRunning ? (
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
                  <span>{t('batch.running')}</span>
                </>
              ) : (
                <span>{t('batch.start')}</span>
              )}
            </button>
          </div>
        </div>

        {/* İlerleme çubuğu */}
        {progress && (
          <div className="mt-5 border-t border-line pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-ink">
              <span>{progressLabel}</span>
              <span className="font-mono tabular-nums">
                {t('batch.progress.counts', {
                  done: progress.done,
                  total: progress.total,
                  percent: progressPct,
                })}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={t('batch.progress.aria')}
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={progress.done}
              className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-line"
            >
              <div
                style={{ width: `${progressPct}%` }}
                className="h-full rounded-full bg-accent transition-[width] duration-300 motion-reduce:transition-none"
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-risk-low" aria-hidden="true" />
                {t('batch.progress.ok', { count: statusCounts.ok })}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-risk-high" aria-hidden="true" />
                {t('batch.progress.error', { count: statusCounts.error })}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-risk-suspicious" aria-hidden="true" />
                {t('batch.progress.retrying', { count: statusCounts.retrying })}
              </span>
              {etaText && <span>{t('batch.progress.eta', { eta: etaText })}</span>}
            </div>
          </div>
        )}
      </section>

      {/* Sonuçlar */}
      {runRows.length > 0 && (
        <section aria-label={t('batch.resultsAria')} className="space-y-4">
          {/* Özet ve indirme butonları */}
          <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-ink">
                {t('batch.summary', { count: successfulReports.length })}
              </span>
              <span className="rounded-full border border-risk-high/40 bg-risk-high-surface px-2.5 py-0.5 font-semibold text-risk-high">
                {t('batch.bandHigh', { count: bandSummary.high })}
              </span>
              <span className="rounded-full border border-risk-suspicious/40 bg-risk-suspicious-surface px-2.5 py-0.5 font-semibold text-risk-suspicious">
                {t('batch.bandSuspicious', { count: bandSummary.suspicious })}
              </span>
              <span className="rounded-full border border-risk-low/40 bg-risk-low-surface px-2.5 py-0.5 font-semibold text-risk-low">
                {t('batch.bandLow', { count: bandSummary.low })}
              </span>
              {statusCounts.error > 0 && (
                <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 font-semibold text-muted">
                  {t('batch.errorRows', { count: statusCounts.error })}
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={successfulReports.length === 0}
                onClick={() =>
                  exportJson(successfulReports, 'baitlens-toplu-sonuclar.json')
                }
                className="btn-secondary px-3.5 text-xs disabled:opacity-50"
              >
                {t('batch.downloadJson')}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadResultsCsv(runRows, settings.thresholds, 'baitlens-toplu-sonuclar.csv')
                }
                className="btn-secondary px-3.5 text-xs"
              >
                {t('batch.downloadCsv')}
              </button>
            </div>
          </div>

          {/* Masaüstü tablosu (sm ve üzeri) */}
          <div className="card hidden overflow-hidden sm:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-line bg-surface text-xs font-semibold uppercase tracking-wide text-muted">
                    <th className="px-4 py-3">#</th>
                    <th className="px-4 py-3">{t('batch.table.shortText')}</th>
                    <th className="px-4 py-3 text-right">{t('batch.table.risk')}</th>
                    <th className="px-4 py-3">{t('batch.table.status')}</th>
                    {/* Kriz 2: alan adı güveni / içerik riski sütunları */}
                    <th className="px-4 py-3">{t('batch.table.domainTrust')}</th>
                    <th className="px-4 py-3">{t('batch.table.contentRisk')}</th>
                    <th className="px-4 py-3">{t('batch.table.topTwo')}</th>
                    <th className="px-3 py-3 text-right">
                      <span className="sr-only">{t('batch.table.detail')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {runRows.map((row) => {
                    const isOpen = expandedKey === row.key && row.state === 'ok';

                    if (row.state === 'error') {
                      return (
                        <tr key={row.key} className="bg-risk-high-surface/50">
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-muted">
                            {row.index + 1}
                          </td>
                          <td className="max-w-xs px-4 py-3 text-xs text-ink">
                            <p className="truncate font-medium">
                              {shortTextPreview(row.display, 72, t('batch.noContent'))}
                            </p>
                            <p className="mt-0.5 text-risk-high">{row.error}</p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs text-muted">
                            —
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">{renderStatusPill(row)}</td>
                          <td className="px-4 py-3 text-xs text-muted">—</td>
                          <td className="px-4 py-3 text-xs text-muted">—</td>
                          <td className="px-4 py-3 text-xs text-muted">—</td>
                          <td className="px-3 py-3" />
                        </tr>
                      );
                    }

                    const topTwo =
                      row.state === 'ok' && row.report ? topRiskSignals(row.report, 2) : [];
                    // Kriz 2: alan adı güveni / içerik riski (satır başına bir kez).
                    const trust =
                      row.state === 'ok' && row.report
                        ? trustForReport(row.report, settings.thresholds)
                        : undefined;

                    return (
                      <React.Fragment key={row.key}>
                        <tr
                          onClick={row.state === 'ok' ? () => setExpandedKey(isOpen ? null : row.key) : undefined}
                          className={`transition ${row.state === 'ok' ? 'cursor-pointer hover:bg-surface' : ''} ${
                            isOpen ? 'bg-surface' : 'bg-card'
                          }`}
                        >
                          <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs font-semibold text-muted">
                            {row.index + 1}
                          </td>
                          <td className="max-w-xs px-4 py-3.5 text-ink">
                            <div className="flex items-center gap-1.5">
                              {row.inputId && (
                                <span className="shrink-0 rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] font-semibold text-muted">
                                  {row.inputId}
                                </span>
                              )}
                              <span className="truncate font-medium">
                                {shortTextPreview(row.display, 72, t('batch.noContent'))}
                              </span>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-sm font-semibold tabular-nums text-ink">
                            {row.state === 'ok' && row.report
                              ? `${Math.round(row.report.riskScore)} / 100`
                              : '—'}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {renderStatusPill(row)}
                              {/* Kriz 3: AI yedeğe düşen satır rozeti */}
                              {row.report?.ai?.fallback === true && (
                                <span className="inline-flex items-center rounded-full border border-risk-suspicious/40 bg-risk-suspicious-surface px-2 py-0.5 text-[11px] font-semibold text-risk-suspicious">
                                  {t('batch.aiFallbackBadge')}
                                </span>
                              )}
                            </div>
                          </td>
                          {/* Kriz 2: alan adı güveni / içerik riski */}
                          <td className="whitespace-nowrap px-4 py-3.5">
                            {trust ? (
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${domainTrustPillClass(trust.domain.score)}`}
                                title={t('history.domainTrustTitle')}
                              >
                                {trust.domain.score}/100
                              </span>
                            ) : (
                              <span className="text-xs text-muted">—</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5">
                            {trust ? (
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${contentRiskPillClass(trust.content.score)}`}
                                title={t('history.contentRiskTitle')}
                              >
                                {trust.content.score}/100
                              </span>
                            ) : (
                              <span className="text-xs text-muted">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            {row.state === 'ok' && topTwo.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {topTwo.map((sig) => (
                                  <span
                                    key={sig.id}
                                    className="inline-flex max-w-[180px] truncate rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-muted"
                                    title={sig.title}
                                  >
                                    {sig.title}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs text-muted">
                                {row.state === 'ok' ? t('batch.noSignals') : '—'}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 text-right">
                            {row.state === 'ok' && (
                              <button
                                type="button"
                                aria-expanded={isOpen}
                                aria-label={t('batch.openRowAria', {
                                  row: row.index + 1,
                                  state: isOpen ? t('batch.rowClose') : t('batch.rowOpen'),
                                })}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setExpandedKey(isOpen ? null : row.key);
                                }}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-ink"
                              >
                                <svg
                                  className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  aria-hidden="true"
                                >
                                  <polyline points="6 9 12 15 18 9" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                              </button>
                            )}
                          </td>
                        </tr>

                        {isOpen && row.report && (
                          <tr>
                            <td colSpan={8} className="border-t border-line bg-surface p-4">
                              <ReportCard
                                report={row.report}
                                thresholds={settings.thresholds}
                                trustSplit={settings.trustSplit}
                              />
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobil kart görünümü (sm altı) */}
          <div className="space-y-3 sm:hidden">
            {runRows.map((row) => {
              const isOpen = expandedKey === row.key && row.state === 'ok';

              if (row.state === 'error') {
                return (
                  <div
                    key={row.key}
                    className="rounded-2xl border border-risk-high/40 bg-risk-high-surface p-4 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-muted">
                        #{row.index + 1}
                      </span>
                      <span className="rounded-full border border-risk-high/40 bg-card px-2.5 py-0.5 font-semibold text-risk-high">
                        Hata
                      </span>
                    </div>
                    <p className="text-sm font-medium text-ink">
                      {shortTextPreview(row.display)}
                    </p>
                    <p className="text-xs text-risk-high">{row.error}</p>
                  </div>
                );
              }

              const topTwo =
                row.state === 'ok' && row.report ? topRiskSignals(row.report, 2) : [];
              // Kriz 2: alan adı güveni / içerik riski (mobil kart rozetleri).
              const trust =
                row.state === 'ok' && row.report
                  ? trustForReport(row.report, settings.thresholds)
                  : undefined;

              return (
                <div
                  key={row.key}
                  className={`card overflow-hidden ${row.state === 'ok' ? 'card-link' : ''}`}
                >
                  <button
                    type="button"
                    aria-expanded={row.state === 'ok' ? isOpen : undefined}
                    disabled={row.state !== 'ok'}
                    onClick={row.state === 'ok' ? () => setExpandedKey(isOpen ? null : row.key) : undefined}
                    className="w-full space-y-2.5 p-4 text-left transition disabled:cursor-default"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-muted">
                          #{row.index + 1}
                        </span>
                        {row.inputId && (
                          <span className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] font-semibold text-muted">
                            {row.inputId}
                          </span>
                        )}
                        {renderStatusPill(row)}
                        {/* Kriz 3: AI yedeğe düşen satır rozeti */}
                        {row.report?.ai?.fallback === true && (
                          <span className="inline-flex items-center rounded-full border border-risk-suspicious/40 bg-risk-suspicious-surface px-2 py-0.5 text-[11px] font-semibold text-risk-suspicious">
                            {t('batch.aiFallbackBadge')}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-sm font-semibold tabular-nums text-ink">
                        {row.state === 'ok' && row.report
                          ? `${Math.round(row.report.riskScore)} / 100`
                          : '—'}
                      </span>
                    </div>

                    <p className="text-sm font-medium text-ink">
                      {shortTextPreview(row.display, 90, t('batch.noContent'))}
                    </p>

                    {/* Kriz 2: alan adı güveni / içerik riski rozetleri */}
                    {trust && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${domainTrustPillClass(trust.domain.score)}`}
                        >
                          {t('history.domainTrustPill', { score: trust.domain.score })}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${contentRiskPillClass(trust.content.score)}`}
                        >
                          {t('history.contentRiskPill', { score: trust.content.score })}
                        </span>
                      </div>
                    )}

                    {row.state === 'ok' && (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1">
                          {topTwo.length > 0 ? (
                            topTwo.map((sig) => (
                              <span
                                key={sig.id}
                                className="inline-flex max-w-[200px] truncate rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-muted"
                              >
                                {sig.title}
                              </span>
                            ))
                          ) : (
                            <span className="text-xs text-muted">{t('batch.noSignals')}</span>
                          )}
                        </div>
                        <span className="text-xs font-semibold text-muted">
                          {isOpen ? t('batch.mobileHide') : t('batch.mobileShow')}
                        </span>
                      </div>
                    )}
                  </button>

                  {isOpen && row.report && (
                    <div className="border-t border-line bg-surface p-3">
                      <ReportCard
                        report={row.report}
                        thresholds={settings.thresholds}
                        trustSplit={settings.trustSplit}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </Container>
  );
}
