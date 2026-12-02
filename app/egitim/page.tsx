// app/egitim/page.tsx — F3: 'Sahte mi, gerçek mi?' eğitim oyunu.
// Her turda tek mesaj, telefon görünümlü baloncukta; kullanıcı Sahte/Gerçek
// der, geri bildirimde ipuçları ve 'Dedektif ne diyor?' ile motorun kararı
// (aiEnabled:false) yan yana gösterilir. Durum makinesi lib/quizState.ts'dedir.
'use client';

import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import Link from 'next/link';
import { APP_NAME } from '@/lib/brand';
import { QUIZ_ITEMS, QuizItem } from '@/lib/data/quiz';
import {
  createQuizState,
  quizLevelSentence,
  quizProgress,
  quizReducer,
  QuizAnswer,
  shuffleQuizItems,
} from '@/lib/quizState';
import { bandLabel } from '@/lib/shareReport';
import { AnalysisReport, RiskBand } from '@/lib/types';
import { formatMessage, useLang, useT } from '@/lib/i18n';
import { Container } from '@/components/Container';

// i18n: kanal etiketleri sözlükten; soru metinleri Türkçe kalır.
const CHANNEL_KEYS: Record<QuizItem['channel'], 'sms' | 'eposta' | 'whatsapp'> = {
  sms: 'sms',
  eposta: 'eposta',
  whatsapp: 'whatsapp',
};

const BAND_VIEW: Record<RiskBand, { badgeClass: string }> = {
  low: { badgeClass: 'bg-risk-low-surface text-risk-low border-risk-low/40' },
  suspicious: { badgeClass: 'bg-risk-suspicious-surface text-risk-suspicious border-risk-suspicious/40' },
  high: { badgeClass: 'bg-risk-high-surface text-risk-high border-risk-high/40' },
};

type EngineState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ok'; score: number; band: RiskBand; signals: string[] }
  | { kind: 'error'; message: string };

export default function EgitimPage() {
  const t = useT();
  const { lang } = useLang();
  // İlk render deterministik olmalı (Next.js cacheComponents: Client Component
  // içinde Math.random yasak; SSR/istemci hydration uyumsuzluğu da olmasın).
  // Bu yüzden başlangıç sırası karıştırılmamış; karıştırma mount sonrası aşağıda.
  const [state, dispatch] = useReducer(quizReducer, undefined, () =>
    createQuizState(QUIZ_ITEMS)
  );
  const [engine, setEngine] = useState<EngineState>({ kind: 'idle' });
  const [challenge, setChallenge] = useState<string | null>(null);
  const feedbackRef = useRef<HTMLDivElement | null>(null);

  const total = state.items.length;
  const progress = quizProgress(state);
  const currentItem = state.items[state.index];

  // Karıştırma yalnızca istemcide, mount sonrası (kullanıcı henüz cevap vermeden
  // çalışır; sıra dışınca oyun durumu pristine olduğu için görünür sıçrama olmaz).
  useEffect(() => {
    dispatch({ type: 'restart', items: shuffleQuizItems(QUIZ_ITEMS) });
  }, []);

  // 'Bir arkadaşına meydan oku' bağlantısı: /egitim?skor=<doğru>-<toplam>
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const skor = (params.get('skor') ?? '').trim();
    if (!/^\d{1,3}-\d{1,3}$/.test(skor)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- yalnızca meydan okuma bağlantısı ile bir kez okunur
    setChallenge(skor.replace('-', ' / '));
  }, []);

  // Cevap verildikten sonra geri bildirime kaydır.
  useEffect(() => {
    if (state.phase !== 'feedback') return;
    window.requestAnimationFrame(() => {
      feedbackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, [state.phase, state.index]);

  const handleAnswer = (answer: QuizAnswer) => {
    setEngine({ kind: 'idle' });
    dispatch({ type: 'answer', answer });
  };

  const handleNext = () => {
    setEngine({ kind: 'idle' });
    dispatch({ type: 'next' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRestart = () => {
    setEngine({ kind: 'idle' });
    dispatch({ type: 'restart', items: shuffleQuizItems(QUIZ_ITEMS) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // 'Dedektif ne diyor?': kullanıcının sezgisi ile motorun kararı yan yana.
  const askEngine = async () => {
    if (!currentItem || engine.kind === 'loading') return;
    setEngine({ kind: 'loading' });
    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: currentItem.text,
          options: { aiEnabled: false, followRedirects: false, lang },
        }),
      });
      const data = (await response.json().catch(() => null)) as AnalysisReport | null;
      if (!response.ok || !data || typeof data.riskScore !== 'number') {
        throw new Error('analiz-yant-vermedi');
      }
      const signals = data.signals
        .filter((s) => s.weight > 0)
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 3)
        .map((s) => s.title);
      setEngine({ kind: 'ok', score: Math.round(data.riskScore), band: data.band, signals });
    } catch {
      setEngine({
        kind: 'error',
        message: t('quiz.detective.error'),
      });
    }
  };

  const levelSentence = useMemo(() => {
    // Seviye cümlesi dile göre; TR metni lib/quizState.ts'teki birebir cümledir.
    if (lang === 'en') {
      const ratio = total > 0 ? state.correct / total : 0;
      if (total <= 0) return '';
      if (ratio >= 0.8) return t('quiz.levels.high');
      if (ratio >= 0.5) return t('quiz.levels.mid');
      return t('quiz.levels.low');
    }
    return quizLevelSentence(state.correct, total);
  }, [state.correct, total, lang, t]);

  return (
    <Container className="max-w-2xl space-y-5">
      <section className="space-y-1.5">
        <h1>{t('quiz.title')}</h1>
        <p className="text-sm leading-relaxed text-ink sm:text-base">
          {formatMessage(t('quiz.description'), {
            fake: <strong key="fake">{t('quiz.answers.fake')}</strong>,
            real: <strong key="real">{t('quiz.answers.real')}</strong>,
          })}
        </p>
        {challenge && (
          <p
            role="status"
            className="rounded-xl border border-accent/30 bg-accent/10 px-3.5 py-2.5 text-sm text-ink"
          >
            {formatMessage(t('quiz.challenge'), {
              score: (
                <span key="score" className="font-mono font-semibold">
                  {challenge}
                </span>
              ),
            })}
          </p>
        )}
      </section>

      {state.phase !== 'done' && currentItem ? (
        <>
          {/* İlerleme ve doğru sayısı */}
          <div className="flex items-center justify-between gap-3 text-sm">
            <p aria-live="polite" className="font-mono font-medium tabular-nums text-ink">
              {progress.current} / {total}
            </p>
            <p className="font-mono text-muted">
              {t('quiz.correctLabel')} <span className="font-semibold text-ink">{state.correct}</span>
            </p>
          </div>

          {/* Telefon görünümlü mesaj baloncuğu */}
          <section aria-label={t('quiz.messageAria')} className="card p-4 sm:p-5">
            <p className="font-mono text-xs text-muted">
              {t(`quiz.channels.${CHANNEL_KEYS[currentItem.channel]}` as const)} ·{' '}
              {t('quiz.senderLabel')}{' '}
              <span className="font-semibold text-ink">{currentItem.sender}</span>
            </p>
            <div className="mt-3 rounded-2xl rounded-tl-sm border border-line bg-surface p-4">
              <p className="whitespace-pre-line text-sm leading-relaxed text-ink sm:text-base">
                {currentItem.text}
              </p>
            </div>

            {state.phase === 'playing' ? (
              <div className="mt-4 grid grid-cols-2 gap-3">
                {/* İki seçenek de aynı görsel ağırlıkta: renk doğruyu ima etmesin. */}
                <button
                  type="button"
                  onClick={() => handleAnswer('sahte')}
                  className="btn-secondary min-h-[56px] px-4 py-3 text-base"
                >
                  {t('quiz.answers.fake')}
                </button>
                <button
                  type="button"
                  onClick={() => handleAnswer('gercek')}
                  className="btn-secondary min-h-[56px] px-4 py-3 text-base"
                >
                  {t('quiz.answers.real')}
                </button>
              </div>
            ) : null}
          </section>

          {/* Cevaptan sonra: geri bildirim */}
          {state.phase === 'feedback' && state.lastAnswer && (
            <div ref={feedbackRef} className="scroll-mt-4 space-y-4">
              <section
                aria-live="assertive"
                className={`rounded-2xl border p-4 sm:p-5 ${
                  state.lastAnswer.correct
                    ? 'border-risk-low/30 bg-risk-low-surface'
                    : 'border-risk-high/30 bg-risk-high-surface'
                }`}
              >
                <p className="flex items-center gap-2 font-semibold text-ink">
                  <span aria-hidden="true" className="text-lg">
                    {state.lastAnswer.correct ? '✓' : '✗'}
                  </span>
                  {state.lastAnswer.correct
                    ? t('quiz.feedback.correct')
                    : currentItem.answer === 'sahte'
                      ? t('quiz.feedback.wrongFake')
                      : t('quiz.feedback.wrongReal')}
                </p>

                <h2 className="mt-4 text-sm font-semibold text-ink">{t('quiz.feedback.cluesTitle')}</h2>
                <ul className="mt-1.5 space-y-1.5">
                  {(lang === 'en' && currentItem.cluesEn ? currentItem.cluesEn : currentItem.clues).map(
                    (clue, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-sm leading-relaxed text-ink"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                        />
                        <span>{clue}</span>
                      </li>
                    )
                  )}
                </ul>

                <h2 className="mt-4 text-sm font-semibold text-ink">
                  {t('quiz.feedback.explanationTitle')}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">
                  {lang === 'en' && currentItem.explanationEn
                    ? currentItem.explanationEn
                    : currentItem.explanation}
                </p>
              </section>

              {/* Dedektif ne diyor? — motorun kararı */}
              <section
                aria-label={t('quiz.detective.aria')}
                className="card p-4 sm:p-5"
              >
                <h2 className="text-sm font-semibold text-ink">{t('quiz.detective.title')}</h2>
                {engine.kind === 'idle' && (
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={() => void askEngine()}
                      className="btn-secondary px-4 py-2 text-xs"
                    >
                      {t('quiz.detective.button')}
                    </button>
                    <p className="mt-2 text-xs text-muted">
                      {t('quiz.detective.hint')}
                    </p>
                  </div>
                )}
                {engine.kind === 'loading' && (
                  <p className="mt-2 text-sm text-muted" role="status">
                    {t('quiz.detective.loading')}
                  </p>
                )}
                {engine.kind === 'error' && (
                  <p className="mt-2 text-sm text-risk-suspicious" role="alert">
                    {engine.message}
                  </p>
                )}
                {engine.kind === 'ok' && (
                  <div className="mt-3 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold ${BAND_VIEW[engine.band].badgeClass}`}
                      >
                        <span aria-hidden="true" className="font-bold">
                          {engine.band === 'low' ? '✓' : engine.band === 'suspicious' ? '?' : '!'}
                        </span>
                        {lang === 'en' ? t(`shared.bands.${engine.band}` as const) : bandLabel(engine.band)}
                      </span>
                      <span className="font-mono text-lg font-medium tabular-nums text-ink">
                        {engine.score}
                        <span className="text-sm text-muted"> / 100</span>
                      </span>
                    </div>
                    {engine.signals.length > 0 ? (
                      <ul className="space-y-1">
                        {engine.signals.map((signal, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-2.5 text-sm leading-relaxed text-ink"
                          >
                            <span
                              aria-hidden="true"
                              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                            />
                            <span>{signal}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-muted">
                        {t('quiz.detective.noSignals')}
                      </p>
                    )}
                    <p className="text-xs text-muted">
                      {t('quiz.detective.note')}
                    </p>
                    {/* EN modu notu: soru metinleri gerçek Türkçe dolandırıcılık örnekleridir. */}
                    {lang === 'en' && (
                      <p className="rounded-lg border border-line bg-surface px-3 py-2 text-xs text-muted">
                        {t('quiz.turkishNote')}
                      </p>
                    )}
                  </div>
                )}
              </section>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleNext}
                  className="btn-primary w-full px-4 py-2 sm:w-auto"
                >
                  {progress.current < total ? t('quiz.next') : t('quiz.seeSummary')}
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <DoneScreen
          correct={state.correct}
          total={total}
          levelSentence={levelSentence}
          onRestart={handleRestart}
        />
      )}
    </Container>
  );
}

function DoneScreen({
  correct,
  total,
  levelSentence,
  onRestart,
}: {
  correct: number;
  total: number;
  levelSentence: string;
  onRestart: () => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const [shareState, setShareState] = useState<'idle' | 'copied' | 'error'>('idle');
  const [hasNativeShare, setHasNativeShare] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- tarayıcı API varlığı ile bir kez saptanır
    setHasNativeShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  }, []);

  const challengeUrl = () => `${window.location.origin}/egitim?skor=${correct}-${total}`;
  const challengeText = () => {
    // i18n: TR metni mevcut birebir cümledir; EN için sözlük şablonu kullanılır.
    if (lang === 'en') {
      return t('quiz.done.challengeText', {
        score: `${correct}/${total}`,
        url: challengeUrl(),
      });
    }
    return `${APP_NAME}'in "Sahte mi, gerçek mi?" oyununda ${correct}/${total} doğru yaptım. Sen de kendini dene: ${challengeUrl()}`;
  };

  const handleShare = async () => {
    try {
      await navigator.share({
        title: t('quiz.done.shareTitle'),
        text: challengeText(),
        url: challengeUrl(),
      });
      setShareState('idle');
    } catch {
      // İptal normaldir.
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(challengeText());
      setShareState('copied');
      window.setTimeout(() => setShareState('idle'), 2500);
    } catch {
      setShareState('error');
    }
  };

  const handleWhatsApp = () => {
    window.open(
      `https://wa.me/?text=${encodeURIComponent(challengeText())}`,
      '_blank',
      'noopener'
    );
  };

  return (
    <section aria-live="polite" className="card p-6 text-center sm:p-8">
      <h2 className="text-ink">{t('quiz.done.title')}</h2>
      <p className="mt-3 font-mono text-5xl font-medium tabular-nums text-ink">
        {correct}
        <span className="text-2xl text-muted"> / {total}</span>
      </p>
      <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted">{levelSentence}</p>
      <div className="mt-6 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
        <button type="button" onClick={onRestart} className="btn-primary w-full px-5 py-2 sm:w-auto">
          {t('quiz.done.playAgain')}
        </button>
        {hasNativeShare ? (
          <button
            type="button"
            onClick={() => void handleShare()}
            className="btn-secondary w-full px-5 py-2 sm:w-auto"
          >
            {t('quiz.done.challengeFriend')}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={handleWhatsApp}
              className="btn-secondary w-full px-5 py-2 sm:w-auto"
            >
              {t('quiz.done.whatsappChallenge')}
            </button>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="btn-secondary w-full px-5 py-2 sm:w-auto"
            >
              {shareState === 'copied' ? t('quiz.done.copied') : t('quiz.done.copyChallenge')}
            </button>
          </>
        )}
      </div>
      {shareState === 'error' && (
        <p role="alert" className="mt-2 text-xs font-medium text-risk-suspicious">
          {t('quiz.done.copyError')}
        </p>
      )}
      <p className="mt-4 text-xs text-muted">
        {t('quiz.done.note')}
      </p>
      <div className="mt-4 flex justify-center">
        <Link href="/" className="text-sm font-semibold text-accent underline underline-offset-2">
          {t('quiz.done.back')}
        </Link>
      </div>
    </section>
  );
}
