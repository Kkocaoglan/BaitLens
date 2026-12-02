// lib/data/samples.ts

// Kriz 2 demo örneği: güvenilir platforma (Google Drive) bağlı sahte kampanya
// mesajı. Alan adı temiz ama içerik kart/SMS kodu talebi taşıyor —
// "güvenilir platform istismarı" bandının ana sayfa demosu.
export const KRIZ2_DRIVE_SAMPLE_TEXT =
  'Örnek Market (kurgusal) yıl sonu kampanyası: son 15 dakika, %90 indirim! ' +
  'Kampanya kodunu almak için kart numaranızı, son kullanma tarihini, CVV ve SMS doğrulama kodunuzu girin: ' +
  'https://drive.google.com/file/d/ornek-kampanya/view';

export const SAMPLES: {
  id: string;
  label: string;
  emoji?: never;
  kind: 'text' | 'url';
  text?: string;
  url?: string;
  description: string;
}[] = [
  {
    id: 'kargo',
    label: "Sahte kargo SMS'i",
    kind: 'text',
    text: 'PTT Kargo: Gönderiniz adres eksikliği nedeniyle depoda bekletilmektedir. 24 saat içinde 9,90 TL gümrük ücretini ödemezseniz iade edilecektir: bit.ly/ptt-tr-teslim',
    description: 'Aciliyet baskısı, küçük ücret talebi ve kısaltılmış bağlantı içeren sahte teslimat SMS örneği.',
  },
  {
    id: 'burs',
    label: 'Sahte burs duyurusu',
    kind: 'text',
    text: 'TEBRİKLER! TOBB ETÜ 2026 karşılıksız burs programına seçildiniz. Son 2 saat! Başvuru için T.C. kimlik numaranızı ve IBAN bilgilerinizi forma girin: https://tobb-etu-burs.com/basvuru',
    description: 'Gerçek dışı burs vaadi, zaman baskısı ve T.C. kimlik / IBAN talebi içeren oltalama örneği.',
  },
  {
    id: 'banka',
    label: 'Banka taklidi e-posta',
    kind: 'text',
    text: 'Sayın müşterimiz, hesabınız güvenlik nedeniyle askıya alınacaktır. Hemen doğrulayın: https://garantibbva-guvenlik.com.tr-giris.xyz/login İnternet bankacılığı şifrenizi ve SMS doğrulama kodunu girin.',
    description: 'Tehdit dili, taklit alt alan adı, şifre ve SMS kodu talebi içeren banka oltalama örneği.',
  },
  {
    id: 'homoglif',
    label: 'Kiril harfli sahte alan adı',
    kind: 'url',
    // İlk 'a' harfi bilerek Kiril 'а' (U+0430): Homoglif / Punycode analiz kutusu
    // bu örnekle gösterilir. Kaynakta kaçış dizisi (а) ile yazılmıştır.
    url: 'https://gаrantibbva.com.tr/giris',
    description: "İlk 'a' harfi Kiril alfabesinden; Homoglif / Punycode analizi kutusunu gösterir.",
  },
  {
    id: 'guvenli',
    label: 'Resmi site (kontrol)',
    kind: 'url',
    url: 'https://www.turkiye.gov.tr',
    description: 'Resmi devlet portalı e-Devlet adresi üzerinden düşük riskli kontrol örneği.',
  },
];
