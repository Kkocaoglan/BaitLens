// app/page.tsx
'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { addHistory, PAYLASIM_STORAGE_KEY } from '@/lib/clientConfig';
import { WEIGHTS } from '@/lib/config';
import { diffReports, findPreviousScan, primaryScanKey, scansForKey } from '@/lib/compare';
import { BRANDS } from '@/lib/data/brands';
import { KRIZ2_DRIVE_SAMPLE_TEXT, SAMPLES } from '@/lib/data/samples';
import { APP_NAME } from '@/lib/brand';
import { AnalysisReport, AnalyzeRequest, ScanDiff } from '@/lib/types';
import { formatMessage, useLang, useT } from '@/lib/i18n';
import { Container } from '@/components/Container';
import { ScanChangeAlert } from '@/components/ScanChangeAlert';
import { ScanTimeline } from '@/components/ScanTimeline';
import { useSettings } from '@/components/AppShell';
import { InputPanel, InputPanelPrefill, InputPanelRetryRequest } from '@/components/InputPanel';
import { DemoScenarios } from '@/components/DemoScenarios';
import { ReportCard } from '@/components/ReportCard';

export default function HomePage() {
  const { settings, setSettings, notifyHistoryChanged } = useSettings();
  const t = useT();
  const { lang } = useLang();
  const [report, setReport] = useState<AnalysisReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetCount, setResetCount] = useState(0);
  // Kriz 1: demo kutusu + ?yenidenTara= akışı
  const [demoSure, setDemoSure] = useState(20);
  const [prefill, setPrefill] = useState<InputPanelPrefill | null>(null);
  // Kriz 1: önceki taramayla fark kartı + tarama zaman çizelgesi
  const [diff, setDiff] = useState<ScanDiff | null>(null);
  const [timelineScans, setTimelineScans] = useState<AnalysisReport[]>([]);
  const [rescanning, setRescanning] = useState(false);
  // Kriz 3: yedek bandındaki 'Yapay zekâ ile tekrar dene' isteği + son istek.
  const [retryRequest, setRetryRequest] = useState<InputPanelRetryRequest | null>(null);
  const [retryingAi, setRetryingAi] = useState(false);
  const lastRequestRef = useRef<AnalyzeRequest | null>(null);
  // i18n: son isteğin dili — dil değişince 'Raporu bu dilde yeniden oluştur' düğmesi.
  const [lastRequestLang, setLastRequestLang] = useState<'tr' | 'en' | null>(null);

  const reportSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    // F1: 'Paylaş → BaitLens' akışı: /paylas, birleştirilen içeriği
    // sessionStorage'a yazıp /?paylasim=1'e yönlendirdi. Metni oku, sil ve
    // analizi otomatik başlat; işaret parametresini URL'den kaldır.
    if (params.get('paylasim') === '1') {
      let sharedText: string | null = null;
      try {
        const raw = window.sessionStorage.getItem(PAYLASIM_STORAGE_KEY);
        window.sessionStorage.removeItem(PAYLASIM_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { text?: unknown };
          if (typeof parsed.text === 'string' && parsed.text.trim().length > 0) {
            sharedText = parsed.text;
          }
        }
      } catch {
        sharedText = null;
      }
      window.history.replaceState(null, '', window.location.pathname);
      if (sharedText) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- yalnızca paylaşım hedefi akışında bir kez uygulanır
        setPrefill({ text: sharedText, nonce: Date.now(), autoStart: true, reset: true });
        return;
      }
    }

    // Geçmiş sayfasındaki 'Yeniden tara': /?yenidenTara=<scanKey> → URL alanını
    // doldur ve analizi otomatik başlat.
    const key = params.get('yenidenTara');
    if (!key) return;
    const url = /^https?:\/\//i.test(key) ? key : `https://${key}`;
    setPrefill({ url, nonce: Date.now(), autoStart: true });
  }, []);

  const handleResult = (nextReport: AnalysisReport) => {
    setError(null);
    setReport(nextReport);
    setRescanning(false);

    // Kriz 1: fark ve zaman çizelgesi rapor geçmişe EKLENDİKTEN SONRA hesaplanır;
    // böylece zaman çizelgesi bu taramayı da listeler ('(bu tarama)' etiketiyle).
    const stored = addHistory(nextReport);
    const previous = findPreviousScan(stored, nextReport);
    setDiff(previous ? diffReports(previous, nextReport) : null);
    const key = primaryScanKey(nextReport) ?? '';
    setTimelineScans(key ? scansForKey(stored, key) : []);
    notifyHistoryChanged();

    window.requestAnimationFrame(() => {
      reportSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  };

  const handleError = (message: string) => {
    setError(message);
    setRescanning(false);
  };

  // Kriz 1: analiz bittiğinde (sonuç, hata veya İptal) 'Yeniden tara' bekleyişini
  // bırak. Analizin başlaması burada rescanning'i açmaz (o yalnızca
  // handleRescan tıklamasıyla açılır; elle başlatılan analizler göstermez).
  const handleAnalyzingChange = (analyzing: boolean) => {
    if (!analyzing) {
      setRescanning(false);
      setRetryingAi(false);
    }
  };

  const handleRetry = () => {
    setError(null);
    const submitBtn = document.getElementById('analyze-submit-btn') as HTMLButtonElement | null;
    if (submitBtn && !submitBtn.disabled) {
      submitBtn.click();
    }
  };

  const handleNewAnalysis = () => {
    setReport(null);
    setDiff(null);
    setTimelineScans([]);
    setRescanning(false);
    setError(null);
    setRetryRequest(null);
    setResetCount((c) => c + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Kriz 1: zaman çizelgesindeki 'Yeniden tara' — raporun birincil URL'sini
  // giriş paneline yazıp analizi otomatik başlatır (?yenidenTara= ile aynı akış).
  const handleRescan = () => {
    if (!report || report.urls.length === 0 || rescanning) return;
    setRescanning(true);
    setPrefill({
      url: report.urls[0].input,
      nonce: Date.now(),
      autoStart: true,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const buildDemoLink = () => {
    const baseUrl = window.location.origin;
    const demoUrl = `${baseUrl}/demo/degisen-site?baslangic=${Date.now()}&sure=${demoSure}`;
    // QA Q6: demo düğmeleri tüm girdi sekmelerini sıfırlayıp yalnız kendi girdisini koyar.
    setPrefill({ url: demoUrl, nonce: Date.now(), reset: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Kriz 2: güvenilir platform istismarı demoları.
  const analyzeTrustDemoPage = () => {
    const demoUrl = `${window.location.origin}/demo/guvenilir-platform`;
    setPrefill({ url: demoUrl, nonce: Date.now(), autoStart: true, reset: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const fillTrustDemoMessage = () => {
    setPrefill({ text: KRIZ2_DRIVE_SAMPLE_TEXT, nonce: Date.now(), autoStart: true, reset: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Kriz 3: AI çökmesi demoları — banka taklidi örnek metni tüm girdi
  // sekmeleri temizlenerek doldurulur ve analyze çökme taklidiyle (Gemini
  // çağrılmadan) otomatik başlar.
  const runCrisis3Demo = (simulateAiFailure: 'outage' | 'quota') => {
    const bankaSample = SAMPLES.find((s) => s.id === 'banka');
    setPrefill({
      text: bankaSample?.text ?? '',
      nonce: Date.now(),
      autoStart: true,
      reset: true,
      simulateAiFailure,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Kriz 3: son isteği AI açık ve simülasyonsuz tekrar gönderir
  // (yedek bandındaki 'Yapay zekâ ile tekrar dene').
  const handleRequestChange = (req: AnalyzeRequest) => {
    lastRequestRef.current = req;
    setLastRequestLang(req.options.lang ?? 'tr');
  };

  const handleRetryAi = () => {
    const last = lastRequestRef.current;
    if (!last || retryingAi) return;
    const options = { ...last.options, aiEnabled: true };
    delete options.simulateAiFailure;
    // Görünür AI anahtarı ile Ayarlar senkron kalsın.
    setSettings((prev) => ({ ...prev, aiEnabled: true }));
    setRetryingAi(true);
    setRetryRequest({ nonce: Date.now(), request: { ...last, options } });
  };

  // i18n: dil değiştiğinde ekrandaki rapor aynı istekle yeni dilde yeniden
  // üretilir; geçmişteki eski raporlar kendi dillerinde kalır.
  const handleRecreateInLanguage = () => {
    const last = lastRequestRef.current;
    if (!last || rescanning || retryingAi) return;
    const options = { ...last.options, lang };
    setRetryRequest({ nonce: Date.now(), request: { ...last, options } });
    setLastRequestLang(lang);
  };

  return (
    <Container className="space-y-6">
      {/* Hero — tek seferlik kademeli giriş */}
      <section className="space-y-2 pt-2 text-center sm:text-left">
        <p className="enter enter-1 text-sm font-medium uppercase tracking-wide text-muted">
          {t('home.tagline')}
        </p>
        <h1 className="enter enter-2">
          {formatMessage(t('home.heading'), { name: <React.Fragment key="app">{APP_NAME}</React.Fragment> })}
        </h1>
        <p className="enter enter-3 text-base leading-relaxed text-ink">
          {t('home.description')}
        </p>
        <p className="enter enter-4 font-mono text-sm text-ink">
          {t('home.factLine', {
            brands: BRANDS.length,
            rules: Object.keys(WEIGHTS).length,
          })}
        </p>
        {/* F3: eğitim oyunu — hero altında tek satır bağlantı */}
        <p className="enter enter-5">
          <Link
            href="/egitim"
            className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-accent underline underline-offset-2 hover:text-ink"
          >
            {t('home.quizCta')}
            <span aria-hidden="true">→</span>
          </Link>
        </p>
      </section>

      {/* Giriş paneli */}
      <div className="enter enter-5">
        <InputPanel
          key={resetCount}
          onResult={handleResult}
          onError={handleError}
          onAnalyzingChange={handleAnalyzingChange}
          settings={settings}
          prefill={prefill ?? undefined}
          onRequestChange={handleRequestChange}
          retryRequest={retryRequest ?? undefined}
        />
      </div>

      {/* Demo senaryoları: Kriz 1/2/3 tek panelde (giriş panelinin altında, rapordan önce) */}
      <DemoScenarios
        demoSure={demoSure}
        onDemoSureChange={setDemoSure}
        onBuildDemoLink={buildDemoLink}
        onAnalyzeTrustDemoPage={analyzeTrustDemoPage}
        onFillTrustDemoMessage={fillTrustDemoMessage}
        onRunCrisis3Demo={runCrisis3Demo}
      />

      {/* Hata banner'ı */}
      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-risk-high/30 bg-risk-high-surface p-4 text-sm text-ink sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <svg
              className="mt-0.5 h-5 w-5 shrink-0 text-risk-high"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" strokeLinecap="round" />
              <line x1="12" y1="16" x2="12.01" y2="16" strokeLinecap="round" />
            </svg>
            <div>
              <p className="font-bold">{t('home.errorTitle')}</p>
              <p className="mt-0.5 text-muted">{error}</p>
            </div>
          </div>

          <div className="flex shrink-0 gap-2">
            <button type="button" onClick={handleRetry} className="btn-primary text-xs">
              {t('home.retry')}
            </button>
            <button type="button" onClick={() => setError(null)} className="btn-secondary text-xs">
              {t('home.close')}
            </button>
          </div>
        </div>
      )}

      {/* Sonuç alanı */}
      <div ref={reportSectionRef} aria-live="polite" className="scroll-mt-4">
        {report && diff && <ScanChangeAlert diff={diff} />}
        {report && lastRequestLang !== null && lastRequestLang !== lang && (
          <div className="mt-4 flex justify-center sm:justify-start">
            <button
              type="button"
              onClick={handleRecreateInLanguage}
              disabled={rescanning || retryingAi}
              className="btn-secondary inline-flex min-h-[44px] items-center gap-2 px-4 text-xs disabled:opacity-60"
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
              <span>{t('home.recreateReport')}</span>
            </button>
          </div>
        )}
        {report && (
          <div className={diff ? 'mt-4' : undefined}>
            <ReportCard
              report={report}
              thresholds={settings.thresholds}
              onNewAnalysis={handleNewAnalysis}
              trustSplit={settings.trustSplit}
              onRetryAi={handleRetryAi}
              retryingAi={retryingAi}
            />
          </div>
        )}
        {report && report.urls.length > 0 && (
          <div className="mt-4">
            <ScanTimeline
              scans={timelineScans}
              currentId={report.id}
              onRescan={handleRescan}
              rescanning={rescanning}
            />
          </div>
        )}
      </div>
    </Container>
  );
}
