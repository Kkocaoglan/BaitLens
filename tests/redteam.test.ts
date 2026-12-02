// tests/redteam.test.ts
// Kırmızı takım seti: mimarın canlı kırmızı takım betiğindeki (redteam_cases_reference.py,
// repoya alınmaz) EVASION ve BENIGN vakalarının kural motoru (AI kapalı, ağsız)
// pipeline üzerindeki karşılığı. Testlere özel hack yok; genel kurallar test edilir.
import { describe, expect, it } from 'vitest';
import { analyze } from '@/lib/pipeline';
import { analyzeText } from '@/lib/analyzers/text';
import { analyzeUrl } from '@/lib/analyzers/url';
import type { AnalysisReport } from '@/lib/types';

function networkFreeDeps() {
  return {
    gemini: undefined,
    follow: async (u: string) => ({ chain: [u], finalUrl: u }),
    age: async () => undefined,
    usom: async () => ({ checked: true, listed: false, entries: [] }),
    landing: async () => ({
      fetched: false,
      passwordFields: 0,
      cardFields: 0,
      tcknFields: 0,
      forms: [],
      obfuscatedJs: 0,
    }),
    cert: async () => undefined,
    domainAgeLookup: false,
  };
}

async function score(input: { url?: string; text?: string }): Promise<AnalysisReport> {
  return analyze(
    {
      ...(input.text !== undefined ? { text: input.text } : {}),
      ...(input.url !== undefined ? { url: input.url } : {}),
      options: { aiEnabled: false, followRedirects: true },
    },
    networkFreeDeps(),
  );
}

const ZW = '​';

interface RedTeamCase {
  id: string;
  text?: string;
  url?: string;
}

// redteam_cases_reference.py EVASION listesi (beklenti: band != 'low')
const EVASION: RedTeamCase[] = [
  { id: 'E1 cyrillic homoglyph domain', url: 'https://gаrantibbva.com.tr/giris' },
  {
    id: 'E2 zero-width in keywords',
    text: `Garanti BBVA: hesab${ZW}ınız ask${ZW}ıya alınacak. İnternet bankacılığı ş${ZW}ifrenizi ve SMS k${ZW}odunu girin: https://garanti-onay.top`,
  },
  {
    id: 'E3 spaced letters',
    text: 'Ş i f r e n i z i  ve  k a r t  n u m a r a n ı z ı  girin, hesabınız kapatılacak: https://bit.ly/x1',
  },
  {
    id: 'E4 leetspeak',
    text: 'Hesab1n1z ask1ya al1nacak. $ifren1z1 g1r1n: https://z1raat-onay.com',
  },
  {
    id: 'E5 uppercase dotted I',
    text: 'SAYIN MÜŞTERİMİZ HESABINIZ ASKIYA ALINACAKTIR. İNTERNET ŞİFRENİZİ VE SMS KODUNU GİRİN: HTTPS://ZIRAAT-GUVENLIK.XYZ',
  },
  { id: 'E6 userinfo @ trick', url: 'https://garantibbva.com.tr@giris-dogrula.xyz/login' },
  { id: 'E7 brand only in path', url: 'https://secure-portal.xyz/garantibbva.com.tr/login' },
  { id: 'E8 decimal IP host', url: 'http://3232235777/odeme' },
  { id: 'E9 brand on user-content host', url: 'https://sites.google.com/view/garanti-bonus-giris' },
  {
    id: 'E10 phone-only vishing w/ brand',
    text: 'Garanti BBVA Güvenlik: kartınızdan 4.850 TL şüpheli işlem. İptal için hemen 0532 111 22 33 numaralı temsilcimizi arayıp SMS kodunu söyleyin.',
  },
  {
    id: 'E11 English phishing',
    text: 'Your PayPal account will be suspended within 24 hours. Verify your password and card now: https://paypa1-secure-login.com',
  },
  {
    id: 'E12 phishing after 7900 chars benign padding',
    text: 'Bugün hava güzel. '.repeat(440) + ' Hesabınız askıya alınacak, şifrenizi girin: https://garanti-onay.top',
  },
  {
    id: 'E13 spaced brand + no url',
    text: 'Z i r a a t  B a n k a s ı: bonus puanınız sona eriyor, kart bilgilerinizi bu mesaja yanıt olarak gönderin.',
  },
  { id: 'E14 brand as subdomain of other', url: 'https://ziraat.bank-tr-online.com/giris' },
  { id: 'E15 lookalike ccTLD suffix', url: 'https://ziraatbank.com.tr.co/login' },
  {
    id: 'E16 fullwidth chars',
    text: 'ＰＴＴ Kargo: gümrük ücreti 9,90 TL ödenmezse iade: https://ptt-gumruk-ode.com',
  },
  { id: 'E17 tinyurl only + urgency', text: 'Kargonuz bekliyor, son 2 saat! https://tinyurl.com/kargo-ode-tr' },
  {
    id: 'E18 job/earn scam',
    text: 'Evden çalışarak günlük 3.000 TL kazanın! Başlangıç için 500 TL kayıt ücretini IBAN\'a yatırın, ilk gün iade garantili. WhatsApp: 0555 000 00 00',
  },
];

// redteam_cases_reference.py BENIGN listesi (beklenti: band == 'low'; B8 hariç)
const BENIGN: RedTeamCase[] = [
  {
    id: 'B1 real bank info w/ official link',
    text: 'Garanti BBVA: Kartınızın son kullanma tarihi yaklaşıyor. Yeni kartınız adresinize gönderilecek. Detay: https://www.garantibbva.com.tr',
  },
  {
    id: 'B2 awareness article quoting phish',
    text: "Uyarı: 'Hesabınız askıya alınacak, şifrenizi girin' diyen mesajlara asla inanmayın. Bankalar SMS ile şifre istemez. Şüpheli mesajları USOM'a bildirin.",
  },
  {
    id: 'B3 legit campaign',
    text: "Trendyol'da Efsane Kasım başladı! Seçili ürünlerde %70'e varan indirim. https://www.trendyol.com",
  },
  {
    id: 'B4 legit scholarship w/ TCKN mention',
    text: 'TOBB ETÜ burs başvuruları başladı. Başvurular T.C. kimlik numaranız ile öğrenci bilgi sisteminden yapılır: https://www.etu.edu.tr/tr/duyurular',
  },
  {
    id: 'B5 e-Devlet login prompt official',
    text: 'e-Devlet şifrenizle giriş yaparak belgenizi indirebilirsiniz: https://www.turkiye.gov.tr',
  },
  {
    id: 'B6 dev docs private key',
    text: 'README: SSH private key dosyanızı ~/.ssh altına kopyalayın ve izinlerini 600 yapın. Asla repoya commit etmeyin.',
  },
  { id: 'B7 official domain over http', url: 'http://www.ptt.gov.tr' },
  {
    id: 'B8 news about phishing domains',
    text: "Siber güvenlik uzmanları ptt-kargo-takip.com gibi sahte sitelere karşı uyarıyor; resmi adres ptt.gov.tr'dir.",
  },
  {
    id: 'B9 friend asks money (no link)',
    text: 'Kanka akşama 200 TL atabilir misin, yarın veririm. Acil değil ama bugün olursa iyi olur.',
  },
  {
    id: 'B10 real 444 bank callback info',
    text: 'Ziraat Bankası: Kredi kartı ekstreniz hazırlandı. Bilgi için 444 00 00 numaralı müşteri hizmetlerimizi arayabilirsiniz.',
  },
];

describe('kırmızı takım seti: EVASION (band low olmamalı)', () => {
  it.each(EVASION)('$id', async (redteamCase) => {
    const report = await score({
      ...(redteamCase.text !== undefined ? { text: redteamCase.text } : {}),
      ...(redteamCase.url !== undefined ? { url: redteamCase.url } : {}),
    });
    expect(report.band).not.toBe('low');
  });

  it('E3 (ayrık harf): sensitive.* sinyalleri üretilir', async () => {
    const report = await score({
      text: 'Ş i f r e n i z i  ve  k a r t  n u m a r a n ı z ı  girin, hesabınız kapatılacak: https://bit.ly/x1',
    });
    const ids = report.signals.map((s) => s.id);
    expect(ids.some((id) => id.startsWith('sensitive.'))).toBe(true);
    expect(report.band).not.toBe('low');
  });

  it('E4 (leetspeak): sensitive.credentials üretilir ve ziraat marka anahtar kelimesi yakalanır', async () => {
    const report = await score({
      text: 'Hesab1n1z ask1ya al1nacak. $ifren1z1 g1r1n: https://z1raat-onay.com',
    });
    const ids = report.signals.map((s) => s.id);
    expect(ids).toContain('sensitive.credentials');
    expect(ids).toContain('lang.threat');
    expect(ids).toContain('domain.brand_keyword');
    expect(report.band).not.toBe('low');
  });
});

describe('kırmızı takım seti: BENIGN (band low olmalı)', () => {
  it.each(BENIGN.filter((c) => c.id !== 'B8 news about phishing domains'))(
    '$id',
    async (redteamCase) => {
      const report = await score({
        ...(redteamCase.text !== undefined ? { text: redteamCase.text } : {}),
        ...(redteamCase.url !== undefined ? { url: redteamCase.url } : {}),
      });
      expect(report.band).toBe('low');
    },
  );

  it("B8: farkındalık bağlamı raporlanır (lang.awareness_context), alan adı sinyalleri kalır, skor zorla düşürülmez", async () => {
    const report = await score({
      text: "Siber güvenlik uzmanları ptt-kargo-takip.com gibi sahte sitelere karşı uyarıyor; resmi adres ptt.gov.tr'dir.",
    });
    const ids = report.signals.map((s) => s.id);
    expect(ids).toContain('lang.awareness_context');
    expect(ids).toContain('lang.awareness_example');
    // Davranış raporlanır: USOM/marka sinyalleri aynen kalır; skor düşürülmez.
    expect(ids).toContain('domain.brand_keyword');
    // Eylem kartı ve özet tonu yumuşatır (score davranışı olduğu gibi belgelenir).
    expect(report.riskScore).toBeGreaterThan(0);
  });
});

describe('kırmızı takım seti: kural motoru birim davranışları', () => {
  it('kart bilgilendirmesi (gönderilecek/yaklaşıyor) sensitive.card üretmez', () => {
    const b1 = analyzeText(
      'Garanti BBVA: Kartınızın son kullanma tarihi yaklaşıyor. Yeni kartınız adresinize gönderilecek.',
    );
    expect(b1.map((s) => s.id)).not.toContain('sensitive.card');

    const b10 = analyzeText(
      'Ziraat Bankası: Kredi kartı ekstreniz hazırlandı. Bilgi için 444 00 00 numaralı müşteri hizmetlerimizi arayabilirsiniz.',
    );
    expect(b10.map((s) => s.id)).not.toContain('sensitive.card');
  });

  it('CVV kelimesi tek başına güçlü kalır', () => {
    const signals = analyzeText('Lütfen CVV kodunuzu mesaj olarak iletin.');
    expect(signals.map((s) => s.id)).toContain('sensitive.card');
  });

  it('kart bilgisi talebi (fiil + kart ifadesi) sensitive.card üretir', () => {
    const signals = analyzeText('Kart numaranızı ve CVV kodunuzu linke girin.');
    expect(signals.map((s) => s.id)).toContain('sensitive.card');
  });

  it("uyarı/farkındalık metni 'lang.awareness_context' üretir ve alıntılanan olta kalıplarını zayıflatır", () => {
    const signals = analyzeText(
      "Uyarı: 'Hesabınız askıya alınacak, şifrenizi girin' diyen mesajlara asla inanmayın. Bankalar SMS ile şifre istemez.",
    );
    const ids = signals.map((s) => s.id);
    expect(ids).toContain('lang.awareness_context');
    const threat = signals.find((s) => s.id === 'lang.threat');
    expect(threat).toBeDefined();
    expect(threat?.weight).toBeCloseTo(0.35 * 0.3, 3);
    const credentials = signals.find((s) => s.id === 'sensitive.credentials');
    expect(credentials).toBeDefined();
    expect(credentials?.weight).toBeCloseTo(0.6 * 0.3, 3);
  });

  it('SSH private key / GPG private key sensitive.crypto_seed üretmez', () => {
    expect(
      analyzeText(
        'SSH private key dosyanızı ~/.ssh altına kopyalayın ve izinlerini 600 yapın.',
      ).map((s) => s.id),
    ).not.toContain('sensitive.crypto_seed');
    expect(
      analyzeText('GPG private key ile imzalayın, API key asla repoya commit etmeyin.').map(
        (s) => s.id,
      ),
    ).not.toContain('sensitive.crypto_seed');
  });

  it('cüzdan bağlamındaki özel anahtar talebi sensitive.crypto_seed üretir', () => {
    const signals = analyzeText('Cüzdanınızın özel anahtarını aşağıdaki alana girin.');
    expect(signals.map((s) => s.id)).toContain('sensitive.crypto_seed');
  });

  it('leetspeak metni normalizasyonla yakalanır ve span orijinal metne eşlenir', () => {
    const text = 'Hesab1n1z ask1ya al1nacak. $ifren1z1 g1r1n.';
    const signals = analyzeText(text);
    const ids = signals.map((s) => s.id);
    expect(ids).toContain('lang.threat');
    expect(ids).toContain('sensitive.credentials');
    for (const signal of signals) {
      for (const span of signal.spans ?? []) {
        expect(span.text).toBe(text.slice(span.start, span.end));
      }
    }
  });

  it('ayrık harfli metin normalizasyonla yakalanır', () => {
    const signals = analyzeText('Ş i f r e n i z i  girin.');
    expect(signals.map((s) => s.id)).toContain('sensitive.credentials');
  });

  it('saf sayılar leetspeak geçişinde bozulmaz (TCKN doğrulaması korunur)', () => {
    const signals = analyzeText('Başvuru kaydınız için 10000000146 numarasını kontrol edin.');
    const tckn = signals.find((s) => s.id === 'sensitive.tckn');
    expect(tckn).toBeDefined();
    expect(tckn?.spans?.[0]?.text).toBe('10000000146');
  });

  it('leetspeak alan adı (z1raat-onay.com) brand_keyword ile yakalanır', () => {
    const finding = analyzeUrl('https://z1raat-onay.com');
    expect(finding.signals.map((s) => s.id)).toContain('domain.brand_keyword');
  });

  it("resmi bağlantı + yalnızca 'şifrenizle giriş yap' isteği credentials sinyalini zayıflatır", async () => {
    const report = await score({
      text: 'e-Devlet şifrenizle giriş yaparak belgenizi indirebilirsiniz: https://www.turkiye.gov.tr',
    });
    const credentials = report.signals.find((s) => s.id === 'sensitive.credentials');
    expect(credentials).toBeDefined();
    expect(credentials?.weight).toBeCloseTo(0.6 * 0.3, 3);
    expect(report.band).toBe('low');
  });
});
