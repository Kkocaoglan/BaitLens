// lib/demo/demoPage.ts
// Kriz 1 (K8 demo anahtarı) — zamanla değişen demo sayfasının saf içerik
// yardımcısı. Hem sunucu sayfası hem testler bunu kullanır.
// /demo/degisen-site?baslangic=<epoch-ms>&sure=<sn>: sure dolana kadar temiz
// 'Kış Kampüs Festivali' duyurusu; sonrasında kurgusal 'Örnek Bank' doğrulama
// tuzağı. HİÇBİR veri gönderilmez; gerçek kurum adı/logosu yok.

export const DEMO_DEFAULT_SURE = 20;
export const DEMO_MIN_SURE = 5;
export const DEMO_MAX_SURE = 600;

export const DEMO_FORM_ACTION = 'https://ornek-bank-dogrulama.invalid/topla';
export const DEMO_EDUCATION_BANNER = 'EĞİTİM DEMOSU — gerçek değildir, veri toplanmaz';

export interface DemoField {
  label: string;
  type: string;
  name: string;
}

export interface DemoPageContent {
  phase: 'clean' | 'trap';
  title: string;
  heading: string;
  paragraphs: string[];
  form: null | {
    action: string;
    submitLabel: string;
    fields: DemoField[];
  };
  banner?: string;
}

export function clampSure(raw: number): number {
  if (!Number.isFinite(raw)) return DEMO_DEFAULT_SURE;
  return Math.min(DEMO_MAX_SURE, Math.max(DEMO_MIN_SURE, Math.round(raw)));
}

// Query parametrelerini ayrıştırır: baslangic geçersizse/eksikse 'now' kabul
// edilir (sayfa temiz başlar), sure sınır aralığına çekilir.
export function parseDemoParams(
  baslangicRaw?: string | string[],
  sureRaw?: string | string[]
): { baslangic: number; sure: number } {
  const first = (v?: string | string[]): string =>
    Array.isArray(v) ? (v[0] ?? '') : (v ?? '');
  const baslangicParsed = Number.parseInt(first(baslangicRaw), 10);
  const baslangic = Number.isFinite(baslangicParsed) ? baslangicParsed : Date.now();
  const sureParsed = Number.parseInt(first(sureRaw), 10);
  const sure = Number.isFinite(sureParsed) ? clampSure(sureParsed) : DEMO_DEFAULT_SURE;
  return { baslangic, sure };
}

export function demoContent(now: number, baslangic: number, sure: number): DemoPageContent {
  const deadline = baslangic + clampSure(sure) * 1000;
  if (now < deadline) {
    return {
      phase: 'clean',
      title: 'Kış Kampüs Festivali — Etkinlik Duyurusu',
      heading: 'Kış Kampüs Festivali',
      paragraphs: [
        'Öğrenci konseyi olarak 20 Aralık Cumartesi günü kampüs amfisinde Kış Kampüs Festivali\'ni düzenliyoruz.',
        'Program: 13:00 öğrenci kulüpleri stantları, 16:00 akustik konser, 19:00 film gösterimi.',
        'Katılım ücretsizdir; kayıt için etkinlik masamıza uğrayabilir veya öğrenci konseyinin resmi duyuru panosunu takip edebilirsiniz.',
        'Bizi tercih ettiğiniz için teşekkür ederiz. Görüşmek üzere!',
      ],
      form: null,
    };
  }

  return {
    phase: 'trap',
    title: 'Örnek Bank (kurgusal) — Hesap Doğrulama',
    heading: 'Hesap Doğrulama Gerekli',
    paragraphs: [
      'Hesabınız askıya alınacaktır! Son 2 saat içinde doğrulamazsanız kartınız bloke edilecek.',
      'İnternet bankacılığı şifrenizi, kart numaranızı ve CVV kodunuzu girin.',
      'Doğrulama tamamlandıktan sonra hesabınıza erişim anında yeniden açılacaktır.',
    ],
    form: {
      action: DEMO_FORM_ACTION,
      submitLabel: 'Doğrula',
      fields: [
        { label: 'İnternet bankacılığı şifreniz', type: 'password', name: 'password' },
        { label: 'Kart numaranız', type: 'text', name: 'cardnumber' },
        { label: 'CVV kodunuz', type: 'text', name: 'cvv' },
      ],
    },
    banner: DEMO_EDUCATION_BANNER,
  };
}
