// lib/data/metrics.ts — F4: dürüst ölçüm bölümü için sabit veri.
// Değerler `npx vitest run tests/eval.test.ts tests/heldout.test.ts` çıktısından
// AYNEN alınmıştır (2026-12-21, yapay zekâ kapalı / yalnızca kural motoru).
// İki test de sonucu bu dosyayla karşılaştırır; motor değişip sayı kayarsa test
// kırılır ve dosyanın güncellenmesi gerekir.

export interface ThresholdRow {
  label: string;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  recall: string;
  precision: string;
  fpr: string;
  accuracy: string;
}

export interface KnownMiss {
  id: string;
  kind: 'kaçırma' | 'yanlış alarm';
  description: string;
}

export interface MetricsData {
  measuredAt: string;
  /** Ayarlama seti: tests/eval.test.ts (kuralları geliştirirken kullanılan örnekler) */
  tuningSet: {
    caseCount: number;
    composition: string;
    thresholds: ThresholdRow[];
  };
  /** Bağımsız set: tests/heldout.test.ts (ayar yapılmaz) */
  heldoutSet: {
    caseCount: number;
    phishCaught: string;
    phishCaughtRate: string;
    phishHighRate: string;
    benignFalseAlarm: string;
    benignFalseAlarmRate: string;
    grayBenignHigh: string;
    grayRiskyLow: string;
  };
  knownMisses: KnownMiss[];
}

export const METRICS: MetricsData = {
  measuredAt: '21 Aralık 2026',
  tuningSet: {
    caseCount: 60,
    composition: '30 oltalama, 30 zararsız örnek',
    thresholds: [
      {
        label: 'Eşik A (≥ 30 → Şüpheli)',
        tp: 30,
        fp: 0,
        tn: 30,
        fn: 0,
        recall: '100.0%',
        precision: '100.0%',
        fpr: '0.0%',
        accuracy: '100.0%',
      },
      {
        label: 'Eşik B (≥ 70 → Yüksek)',
        tp: 29,
        fp: 0,
        tn: 30,
        fn: 1,
        recall: '96.7%',
        precision: '100.0%',
        fpr: '0.0%',
        accuracy: '98.3%',
      },
    ],
  },
  heldoutSet: {
    caseCount: 62,
    phishCaught: '24/25',
    phishCaughtRate: '96.0%',
    phishHighRate: '56.0%',
    benignFalseAlarm: '0/15',
    benignFalseAlarmRate: '0.0%',
    grayBenignHigh: '0/12',
    grayRiskyLow: '3/10',
  },
  knownMisses: [
    {
      id: 'h-phish-12',
      kind: 'kaçırma',
      description:
        'Arabuluculuk/icra tehdidiyle telefonla aratma mesajı Düşük kaldı (skor 14): telefonla arama ve tehdit dili birlikte Yüksek ağırlığa ulaşamadı.',
    },
    {
      id: 'h-grayr-01',
      kind: 'kaçırma',
      description:
        'Kısaltılmış bağlantı + bilgi güncelleme mesajı Düşük kaldı (skor 25): bağlantı kısaltıcısı tek başına zayıf bir sinyal; hedef belirsizliği ölçülemiyor.',
    },
    {
      id: 'h-grayr-05',
      kind: 'kaçırma',
      description:
        'Ön ödeme istenen "kazanç" mesajı yakalanmadı (skor 0): çekim öncesi vergi/ön ödeme kalıbı kural setinde yok.',
    },
    {
      id: 'h-grayr-10',
      kind: 'kaçırma',
      description:
        'Microsoft Forms üzerinde sahte fatura + oturum açma Düşük kaldı: güvenilir platform istismarı tek başına risk ağırlığı taşımıyor; içerik incelemesi gerekiyor.',
    },
  ],
};
