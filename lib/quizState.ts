// lib/quizState.ts — F3: 'Sahte mi, gerçek mi?' eğitim oyununun saf durum
// makinesi. Oyun öğe sayısından bağımsızdır (soru bankası büyüse bile çalışır).
import type { QuizItem } from '@/lib/data/quiz';

export type QuizAnswer = 'sahte' | 'gercek';

export interface QuizState {
  /** Bu turdaki öğeler (karıştırılmış sırayla). */
  items: QuizItem[];
  /** Görüntülenen öğenin dizini. */
  index: number;
  /** Doğru cevap sayısı. */
  correct: number;
  /** 'playing' → soru açık; 'feedback' → cevaplandı, geri bildirim açık; 'done' → özet. */
  phase: 'playing' | 'feedback' | 'done';
  /** Son cevabın doğruluğu (geri bildirim ekranında kullanılır). */
  lastAnswer: { answer: QuizAnswer; correct: boolean } | null;
}

export type QuizAction =
  | { type: 'answer'; answer: QuizAnswer }
  | { type: 'next' }
  | { type: 'restart'; items: QuizItem[] };

/** Fisher-Yates karıştırma; rng enjekte edilebilir (test için deterministik). */
export function shuffleQuizItems(
  items: readonly QuizItem[],
  rng: () => number = Math.random
): QuizItem[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

export function createQuizState(items: readonly QuizItem[]): QuizState {
  return {
    items: [...items],
    index: 0,
    correct: 0,
    phase: 'playing',
    lastAnswer: null,
  };
}

export function quizProgress(state: QuizState): { current: number; total: number } {
  return { current: state.index + 1, total: state.items.length };
}

export function quizReducer(state: QuizState, action: QuizAction): QuizState {
  switch (action.type) {
    case 'answer': {
      if (state.phase !== 'playing' || state.items.length === 0) return state;
      const current = state.items[state.index];
      if (!current) return state;
      const correct = action.answer === current.answer;
      return {
        ...state,
        phase: 'feedback',
        correct: correct ? state.correct + 1 : state.correct,
        lastAnswer: { answer: action.answer, correct },
      };
    }
    case 'next': {
      if (state.phase !== 'feedback') return state;
      const nextIndex = state.index + 1;
      if (nextIndex >= state.items.length) {
        return { ...state, phase: 'done' };
      }
      return {
        ...state,
        index: nextIndex,
        phase: 'playing',
        lastAnswer: null,
      };
    }
    case 'restart': {
      if (action.items.length === 0) return state;
      return createQuizState(action.items);
    }
    default:
      return state;
  }
}

/** Bitiş ekranındaki seviye cümlesi (0..1 oranla). */
export function quizLevelSentence(correct: number, total: number): string {
  if (total <= 0) return '';
  const ratio = correct / total;
  if (ratio >= 0.8) {
    return 'Kusursuz bir dedektifsin: sahte mesajların tuzaklarını yakalıyorsun.';
  }
  if (ratio >= 0.5) {
    return 'İyi yol aldın; şüpheli mesajların çoğunu fark ediyorsun. İpuçlarına dikkat: aciliyet, ödül vaadi ve hassas bilgi istekleri.';
  }
  return 'Sahte mesajları ayırt etmek pratik gerektiriyor. İpucu: hiçbir resmî kurum SMS ile şifre, kod veya ödeme istemez.';
}
