// tests/quizState.test.ts — F3: eğitim oyunu durum makinesi birim testleri.
// Oyun öğe sayısından bağımsızdır; gerçek QUIZ_ITEMS (4 öğe) ve sentetik
// kısa listelerle birlikte doğrulanır.
import { describe, expect, it } from 'vitest';
import {
  createQuizState,
  quizLevelSentence,
  quizProgress,
  quizReducer,
  shuffleQuizItems,
} from '@/lib/quizState';
import { QUIZ_ITEMS, type QuizItem } from '@/lib/data/quiz';

function item(id: string, answer: 'sahte' | 'gercek'): QuizItem {
  return {
    id,
    channel: 'sms',
    sender: '+90 555 000 00 00',
    text: `örnek mesaj ${id}`,
    answer,
    clues: ['ipucu'],
    explanation: 'açıklama',
  };
}

describe('quizState — shuffleQuizItems', () => {
  it('öğe kümesini korur ve deterministik rng ile sırayı değiştirir', () => {
    const items = QUIZ_ITEMS;
    const shuffled = shuffleQuizItems(items, () => 0.4);
    expect(shuffled.map((q) => q.id).sort()).toEqual(items.map((q) => q.id).sort());
    expect(shuffled.map((q) => q.id)).not.toEqual(items.map((q) => q.id));

    // Aynı rng ile aynı sıra; orijinal dizi değişmez.
    expect(shuffleQuizItems(items, () => 0.4).map((q) => q.id)).toEqual(shuffled.map((q) => q.id));
    expect(items.map((q) => q.id)).toEqual(QUIZ_ITEMS.map((q) => q.id));
  });

  it('her adımda kendi konumunu seçen rng (0.9999 → j=i) sırayı korur; tek öğe bozulmaz', () => {
    expect(shuffleQuizItems(QUIZ_ITEMS, () => 0.9999).map((q) => q.id)).toEqual(
      QUIZ_ITEMS.map((q) => q.id)
    );
    expect(shuffleQuizItems([QUIZ_ITEMS[0]]).map((q) => q.id)).toEqual([QUIZ_ITEMS[0].id]);
  });
});

describe('quizState — reducer akışı', () => {
  it('başlangıç durumu ilk öğede ve playing fazındadır', () => {
    const state = createQuizState(QUIZ_ITEMS);
    expect(state).toMatchObject({ index: 0, correct: 0, phase: 'playing', lastAnswer: null });
    expect(quizProgress(state)).toEqual({ current: 1, total: QUIZ_ITEMS.length });
  });

  it('doğru cevap sayacı artar, yanlış cevap artmaz; ikinci cevap yok sayılır', () => {
    let state = createQuizState([{ ...QUIZ_ITEMS[0] }]); // q1: sahte
    state = quizReducer(state, { type: 'answer', answer: 'sahte' });
    expect(state).toMatchObject({ phase: 'feedback', correct: 1, lastAnswer: { correct: true } });

    // feedback fazında yeni cevap işlenmez
    state = quizReducer(state, { type: 'answer', answer: 'gercek' });
    expect(state.correct).toBe(1);
    expect(state.lastAnswer?.correct).toBe(true);
  });

  it('yanlış cevapta doğruluk bilgisi taşınır', () => {
    let state = createQuizState([{ ...QUIZ_ITEMS[0] }]); // q1: sahte
    state = quizReducer(state, { type: 'answer', answer: 'gercek' });
    expect(state.correct).toBe(0);
    expect(state.lastAnswer).toEqual({ answer: 'gercek', correct: false });
  });

  it('next ilerler; son öğeden sonra done fazına geçer', () => {
    const items = [item('a', 'sahte'), item('b', 'gercek'), item('c', 'sahte')];
    let state = createQuizState(items);

    state = quizReducer(state, { type: 'answer', answer: 'sahte' });
    state = quizReducer(state, { type: 'next' });
    expect(quizProgress(state)).toEqual({ current: 2, total: 3 });

    state = quizReducer(state, { type: 'answer', answer: 'gercek' });
    state = quizReducer(state, { type: 'next' });
    expect(quizProgress(state)).toEqual({ current: 3, total: 3 });

    state = quizReducer(state, { type: 'answer', answer: 'sahte' });
    state = quizReducer(state, { type: 'next' });
    expect(state.phase).toBe('done');

    // done fazında next/answer işlemez
    const doneState = state;
    expect(quizReducer(doneState, { type: 'next' })).toBe(doneState);
    expect(quizReducer(doneState, { type: 'answer', answer: 'sahte' })).toBe(doneState);
  });

  it('restart yeni karıştırılmış listeyle sıfırlar', () => {
    let state = createQuizState(QUIZ_ITEMS);
    state = quizReducer(state, { type: 'answer', answer: 'sahte' });
    state = quizReducer(state, { type: 'next' });

    const reshuffled = shuffleQuizItems(QUIZ_ITEMS, () => 0.2);
    state = quizReducer(state, { type: 'restart', items: reshuffled });
    expect(state).toMatchObject({
      items: reshuffled,
      index: 0,
      correct: 0,
      phase: 'playing',
      lastAnswer: null,
    });
  });

  it('boş bankada restart/answer güvenli davranır', () => {
    const state = createQuizState([]);
    expect(quizReducer(state, { type: 'answer', answer: 'sahte' })).toBe(state);
    expect(quizReducer(state, { type: 'restart', items: [] })).toBe(state);
    expect(quizProgress(state)).toEqual({ current: 1, total: 0 });
  });

  it('gerçek banka ile baştan sona oynanabilir (öğe sayısından bağımsız)', () => {
    let state = createQuizState(QUIZ_ITEMS);
    let correctTotal = 0;
    for (let i = 0; i < QUIZ_ITEMS.length; i += 1) {
      const current = state.items[state.index];
      if (i === 0) {
        // İlk soruda bilerek ters cevap ver: sayaç artmamalı.
        state = quizReducer(state, { type: 'answer', answer: current.answer === 'sahte' ? 'gercek' : 'sahte' });
      } else {
        state = quizReducer(state, { type: 'answer', answer: current.answer });
        correctTotal += 1;
      }
      state = quizReducer(state, { type: 'next' });
    }
    expect(state.phase).toBe('done');
    expect(state.correct).toBe(correctTotal);
    expect(state.correct).toBe(QUIZ_ITEMS.length - 1);
  });
});

describe('quizState — seviye cümlesi', () => {
  it('orana göre üç seviye döner', () => {
    expect(quizLevelSentence(4, 5)).toContain('Kusursuz');
    expect(quizLevelSentence(3, 5)).toContain('İyi yol aldın');
    expect(quizLevelSentence(1, 5)).toContain('pratik gerektiriyor');
    expect(quizLevelSentence(0, 0)).toBe('');
  });
});
