// lib/data/metrics.ts — F4: dürüst ölçüm bölümü için sabit veri.
// Değerler `npx vitest run tests/eval.test.ts tests/heldout.test.ts` çıktısından
// AYNEN alınmıştır (2026-11-29, yapay zekâ kapalı / yalnızca kural motoru).
// Mimar ölçümleri yenilediğinde bu dosya güncellenir; sayfada abartı yoktur,
// sayılar olduğu gibi gösterilir.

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
  measuredAt: '29 Kasım 2026',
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
    phishCaught: '22/25',
    phishCaughtRate: '88.0%',
    phishHighRate: '40.0%',
    benignFalseAlarm: '1/15',
    benignFalseAlarmRate: '6.7%',
    grayBenignHigh: '0/12',
    grayRiskyLow: '4/10',
  },
  knownMisses: [
    {
      id: 'h-benign-12',
      kind: 'yanlış alarm',
      description:
        'Meşru bir Google Forms ödev formu paylaşımı Şüpheli çıktı (skor 35): kullanıcı-içerik barındırma sinyali meşru form bağlantılarında da tetikleniyor.',
    },
    {
      id: 'h-phish-12',
      kind: 'kaçırma',
      description:
        'Arabuluculuk/icra tehdidiyle telefonla aratma mesajı Düşük kaldı (skor 14): telefonla arama ve tehdit dili birlikte Yüksek ağırlığa ulaşamadı.',
    },
    {
      id: 'h-phish-13',
      kind: 'kaçırma',
      description:
        'UYAP formatlı sahte tebligat bağlantısı yakalanmadı (skor 0): resmî kurum adı taklidi yalnızca marka listesi üzerinden çalışıyor; UYAP anahtarı kural setinde yok.',
    },
    {
      id: 'h-phish-17',
      kind: 'kaçırma',
      description:
        'Banka çalışanı taklidiyle SMS onay kodu isteme yakalanmadı (skor 0): telefonla arama bağlamındaki kod isteme kalıbı tek başına eşik aşamadı.',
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
      id: 'h-grayr-09',
      kind: 'kaçırma',
      description:
        'WhatsApp doğrulama kodunu "yanlışlıkla size gönderildi" hilesiyle isteme yakalanmadı (skor 0).',
    },
    {
      id: 'h-grayr-10',
      kind: 'kaçırma',
      description:
        'Microsoft Forms üzerinde sahte fatura + oturum açma Düşük kaldı: güvenilir platform istismarı tek başına risk ağırlığı taşımıyor; içerik incelemesi gerekiyor.',
    },
  ],
};
