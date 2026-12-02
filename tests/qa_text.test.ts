// tests/qa_text.test.ts
// Bağımsız QA turunun (dal qa/text) bulgularına (F1–F9, F18, F19, F22, F24)
// karşılık gelen regresyon testleri. Her bulgu için önce/sonra davranışı
// sabitlenir; eval ve redteam setleri yeşil kalmalı (eval verisi değiştirilmedi).
import { describe, expect, it, vi } from 'vitest';
import { analyzeText, parseTlAmount } from '@/lib/analyzers/text';
import { analyzeUrl } from '@/lib/analyzers/url';
import { analyze } from '@/lib/pipeline';
import { addHistory } from '@/lib/clientConfig';
import { buildSummary } from '@/lib/advice';
import type { runGemini } from '@/lib/ai/gemini';
import type { AnalysisReport, RiskBand, Signal } from '@/lib/types';

const ZW = String.fromCharCode(0x200b); // U+200B ZERO WIDTH SPACE
const RTLO = String.fromCharCode(0x202e); // U+202E RIGHT-TO-LEFT OVERRIDE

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

function ids(signals: Signal[]): string[] {
  return signals.map((s) => s.id);
}

function assertValidSpans(original: string, signals: Signal[]): void {
  for (const signal of signals) {
    for (const span of signal.spans ?? []) {
      expect(original.slice(span.start, span.end)).toBe(span.text);
    }
  }
}

// --- F1: ödeme dili yanlış alarmı (binlik ayraç + teslim/bilgi bildirimleri) ---
describe('F1: lang.payment_request yalnızca istek fiiliyle', () => {
  it('binlik ayracı içeren bütçe bildirimi tetiklemiyor (Ziraat maaş ödemesi)', () => {
    const text = 'Ziraat Bankasi: Hesabiniza 1.250,00 TL maas odemesi yapilmistir.';
    const signals = analyzeText(text);
    expect(ids(signals)).not.toContain('lang.payment_request');
    expect(ids(signals)).not.toContain('sensitive.credentials');
    assertValidSpans(text, signals);
  });

  it('harcama/otomatik ödeme bildirimleri tetiklemiyor', () => {
    const texts = [
      '642,50 TL tutarında harcama yapılmıştır.',
      '418,00 TL otomatik ödeme işlemi gerçekleştirilmiştir.',
      'faturanız 385,00 TL olarak kesilmiştir.',
    ];
    for (const text of texts) {
      expect(analyzeText(text).map((s) => s.id)).not.toContain('lang.payment_request');
    }
  });

  it('TL tutarını binlik ayraç duyarlı çözümlüyor', () => {
    expect(parseTlAmount('1.250,00')).toBe(1250);
    expect(parseTlAmount('1.250')).toBe(1250);
    expect(parseTlAmount('9,90')).toBeCloseTo(9.9, 5);
    expect(parseTlAmount('1.50')).toBeCloseTo(1.5, 5);
    expect(parseTlAmount('250')).toBe(250);
  });

  it('gerçek istek fiiliyle ödeme talebi hâlâ tetikliyor (regresyon)', () => {
    const texts = [
      'PTT Kargo: 18,90 TL gumruk ucretini odemezseniz iade edilecektir: bit.ly/x',
      'Kargo ücretini hemen ödeyin: bit.ly/ode',
      'İade edilmemesi için 29 TL işlem ücretini yatırıp adresinizi güncelleyin: bit.ly/y',
      'Ödenmemiş 195 TL HGS cezanız için hemen ödeyin: bit.ly/z',
    ];
    for (const text of texts) {
      expect(analyzeText(text).map((s) => s.id), text).toContain('lang.payment_request');
    }
  });
});

// --- F2: sensitive.credentials istek fiili penceresi ---
describe('F2: credentials yalnızca talep bağlamında', () => {
  it("haber/doküman metni 'şifre' geçmesine rağmen tetiklemiyor", () => {
    const texts = [
      'Siber güvenlik uzmanları, güçlü şifre kullanımının önemini vurguladı.',
      'Şifre sıfırlama bağlantısı istediğiniz için bu kayıt oluşturulmuştur.',
      'Kurum içi doküman: şifre politikası her 90 günde bir yenilenmelidir.',
    ];
    for (const text of texts) {
      expect(analyzeText(text).map((s) => s.id), text).not.toContain('sensitive.credentials');
    }
  });

  it("'şifrenizi girin: <link>' tetiklemeye devam ediyor", () => {
    const text = 'Şifrenizi girin: https://garanti-onay.xyz/giris';
    expect(analyzeText(text).map((s) => s.id)).toContain('sensitive.credentials');
  });

  it("resmi üniversite paneline 'şifrenizle giriş yapıp' yönlendirmesi yanlış alarm üretmiyor", async () => {
    const text =
      'Yeni dönem notlarınızı görmek için şifrenizle giriş yapıp panelinizi kontrol edebilirsiniz: https://obs.metu.edu.tr';
    const report = await score({ text });
    const credentials = report.signals.find((s) => s.id === 'sensitive.credentials');
    expect(credentials).toBeDefined();
    expect(credentials?.weight).toBeLessThanOrEqual(0.6 * 0.3 + 1e-9);
    expect(report.band).toBe('low');
  });

  it("resmi olmayan alana 'şifrenizle giriş yapıp' yönlendirmesi hâlâ yüksek sinyal üretiyor", async () => {
    const text =
      'Hesabınız kilitlendi, şifrenizle giriş yapıp doğrulamayı tamamlayın: https://akbank-giris-onay.xyz';
    const report = await score({ text });
    expect(report.signals.map((s) => s.id)).toContain('sensitive.credentials');
    expect(report.band).not.toBe('low');
  });
});

// --- F3: sıfır genişlikli karakter atlatması ---
describe('F3: görünmez karakter arındırması ve sinyalleri', () => {
  it('ZW gömülü oltalama metni artık analiz ediliyor ve invisible_chars sinyali veriyor', () => {
    const text = `Garanti BBVA: hesab${ZW}ınız ask${ZW}ıya alınacak. İnternet bankacılığı ş${ZW}ifrenizi ve SMS k${ZW}odunu girin: https://garanti-onay.top`;
    const signals = analyzeText(text);
    const invisible = signals.find((s) => s.id === 'text.invisible_chars');
    expect(invisible).toBeDefined();
    expect(invisible?.weight).toBe(0.3);
    expect(ids(signals)).toContain('sensitive.credentials');
    expect(ids(signals)).toContain('lang.threat');
    assertValidSpans(text, signals);
  });

  it('RTLO (U+202E) ayrıca text.rtlo sinyali üretir', () => {
    const text = `Dekont bilgisi: toplam tutar ${RTLO}002,51 TL olarak gorunuyor.`;
    const signals = analyzeText(text);
    const rtlo = signals.find((s) => s.id === 'text.rtlo');
    expect(rtlo).toBeDefined();
    expect(rtlo?.weight).toBe(0.5);
    expect(ids(signals)).toContain('text.invisible_chars');
    assertValidSpans(text, signals);
  });

  it('görünmez karakteri olmayan metin invisible/rtlo sinyali üretmiyor', () => {
    const text = 'Yarin saat 14:00 toplantimiz var, gorusmek uzere.';
    const idsList = ids(analyzeText(text));
    expect(idsList).not.toContain('text.invisible_chars');
    expect(idsList).not.toContain('text.rtlo');
  });
});

// --- F7: 'Dikkat edin!' ile skor düşürme ---
describe('F7: farkındalık zayıflatması istek varsa uygulanmıyor', () => {
  it("'Dikkat edin!' + gerçek istek içeren saldırı metni zayıflatılmıyor", () => {
    const text =
      'Dikkat edin! Hesabınız askıya alınacak; internet bankacılığı şifrenizi girin: https://garanti-onay.top';
    const signals = analyzeText(text);
    expect(ids(signals)).not.toContain('lang.awareness_context');
    const threat = signals.find((s) => s.id === 'lang.threat');
    expect(threat?.weight).toBe(0.35);
    const credentials = signals.find((s) => s.id === 'sensitive.credentials');
    expect(credentials?.weight).toBe(0.6);
  });

  it('istek içermeyen farkındalık metni zayıflatmaya devam ediyor (regresyon)', () => {
    const text =
      "Uyarı: 'Hesabınız askıya alınacak, şifrenizi girin' diyen mesajlara itibar etmeyin. Bankalar SMS ile şifre istemez.";
    const signals = analyzeText(text);
    const threat = signals.find((s) => s.id === 'lang.threat');
    expect(threat).toBeDefined();
    expect(threat?.weight).toBeLessThan(0.35);
    expect(ids(signals)).toContain('lang.awareness_context');
  });
});

// --- F11: farkındalık haberi ipuçları ---
describe('F11: uyardı/uyarısında bulundu/tıklamayın/açmayın/itibar etmeyin ipuçları', () => {
  it('farkındalık haberi lang.awareness_context üretiyor', () => {
    const text =
      'Siber güvenlik uzmanları uyardı: son günlerde ptt-kargo-takip.com gibi adresler kullanılıyor. Bu bağlantılara tıklamayın, açmayın.';
    const signals = analyzeText(text);
    expect(ids(signals)).toContain('lang.awareness_context');
  });

  it("'uyarısında bulundu' ve 'itibar etmeyin' ipuçları da bağlam üretiyor", () => {
    const text =
      'USOM uzmanları uyarısında bulundu: bu tür mesajlara itibar etmeyin, gelen kutunuzdaki sahte bağlantılara tıklamayın.';
    expect(ids(analyzeText(text))).toContain('lang.awareness_context');
  });
});

// --- F8: 8000 karakter kesmesi ---
describe('F8: kural motoru tam metinde, Gemini baştan 5000 + sondan 3000', () => {
  it('8000+ karakterli metnin sonundaki oltalama yakalanıyor (eskiden kesiliyordu)', async () => {
    const padding = 'Bugün hava güzel. '.repeat(1100); // ~19.800 karakter
    const text = `${padding} Hesabınız askıya alınacak, şifrenizi girin: https://garanti-onay.top`;
    expect(text.length).toBeGreaterThan(19000);
    const report = await score({ text });
    expect(report.band).not.toBe('low');
    expect(report.analyzedText.length).toBeGreaterThan(19000);
  });

  it('Geminiye giden metin baştan 5000 + sondan 3000 karakterle kısaltılıyor', async () => {
    const gemini = vi.fn<typeof runGemini>(async () => ({
      result: {
        ocrText: '',
        claimedBrand: '',
        tactics: [],
        visualIssues: [],
        overallAssessment: '',
        recommendations: [],
      },
      model: 'stub',
    }));
    const padding = 'A'.repeat(19000);
    const text = `${padding} Hesabınız askıya alınacak, şifrenizi girin: https://garanti-onay.top`;
    const report = await analyze(
      { text, options: { aiEnabled: true, followRedirects: false } },
      { ...networkFreeDeps(), gemini },
    );
    expect(gemini).toHaveBeenCalledTimes(1);
    const sentInput = gemini.mock.calls[0][0];
    expect(sentInput.text).toContain('[kısaltıldı]');
    expect(sentInput.text.length).toBeLessThan(8500);
    // Rapor tam metni taşımaya devam eder.
    expect(report.analyzedText.length).toBeGreaterThan(19000);
  });
});

// --- F9: mesajlaşma bağlantısı + kazanç dolandırıcılığı dil ailesi ---
describe('F9: messenger_link ve yeni dil sinyalleri', () => {
  it('wa.me / t.me bağlantıları domain.messenger_link üretiyor', () => {
    expect(ids(analyzeText('Kampanya detayları için wa.me/905550000000 adresine yazın.'))).toContain(
      'domain.messenger_link',
    );
    expect(ids(analyzeText('Bize t.me/destekkanali üzerinden ulaşın.'))).toContain(
      'domain.messenger_link',
    );
  });

  it('evden çalışma + günlük kazanç + kayıt ücreti lang.job_scam üretiyor', () => {
    const text =
      "Evden çalışarak günlük 5.000 TL kazanın! Kayıt için WhatsApp'tan bize yazın: 0555 000 00 00";
    expect(ids(analyzeText(text))).toContain('lang.job_scam');
  });

  it('garantili getiri / kripto sinyal grubu lang.investment_scam üretiyor', () => {
    const text =
      'Yatırım fırsatı: Garantili getiri için kripto sinyal grubumuza katılın, kesin kazanç sinyalleri ücretsiz!';
    expect(ids(analyzeText(text))).toContain('lang.investment_scam');
  });

  it('hediye kartı kodu talebi lang.gift_card üretiyor (CEO dolandırıcılığı)', () => {
    const text = 'Acil patron mesajı: Hediye kartı kodlarını bana hemen gönderin.';
    expect(ids(analyzeText(text))).toContain('lang.gift_card');
  });

  it("acil para + 'IBAN'a havale yapın' lang.urgent_money üretiyor", () => {
    const text = 'Acil! Ekonomik durumum çok kötü, lütfen IBAN\'a 500 TL havale yapın.';
    expect(ids(analyzeText(text))).toContain('lang.urgent_money');
  });

  it('meşru duyurularda yeni sinyaller tetiklenmiyor', () => {
    const texts = [
      'WhatsApp topluluk duyurularımız mağaza reyonlarında da ilan edilir.',
      'Yatırım fonlarımız TÜFAD denetimindedir; garantili getiri vaadi verilemez.',
      'Hediye kartı kampanyası mağazalarımızda başladı, indirim kataloglarını inceleyin.',
      'Eski sistemden havale ücretleri kaldırılmıştır.',
    ];
    for (const text of texts) {
      const list = ids(analyzeText(text));
      expect(list, text).not.toContain('lang.job_scam');
      expect(list, text).not.toContain('lang.investment_scam');
      expect(list, text).not.toContain('lang.gift_card');
      expect(list, text).not.toContain('lang.urgent_money');
      expect(list, text).not.toContain('domain.messenger_link');
    }
  });

  it('İş/kazanç oltalaması (E18 benzeri) şüpheli bantta kalıyor', async () => {
    const report = await score({
      text:
        "Acil iş teklifi! Evden çalışarak günlük 3.000 TL kazanın! Başlangıç için 500 TL kayıt ücretini IBAN'a yatırın, ilk gün iade garantili. WhatsApp: 0555 000 00 00",
    });
    expect(report.band).not.toBe('low');
    expect(ids(report.signals)).toContain('lang.job_scam');
    expect(ids(report.signals)).toContain('lang.urgent_money');
  });
});

// --- Canlı bulgu: soru biçimli hediye kartı / para ricaları ---
// Emir kipi istek fiilleri soru biçimli ricaları yakalamıyordu: canlı mesaj
// '... 5 adet 500 TL'lik hediye kartı alıp kodlarını bana gönderir misin?'
// yalnızca lang.too_good + lang.urgency veriyordu (34), lang.gift_card yoktu.
describe('canlı bulgu: soru biçimli rica ve otorite taklidi', () => {
  it('canlı CEO mesajı lang.gift_card üretir, otorite sinyali eklenir ve skor >= 70', async () => {
    const text =
      "Merhaba, ben genel müdür. Acil bir toplantıdayım, 5 adet 500 TL'lik hediye kartı alıp kodlarını bana gönderir misin?";
    const report = await score({ text });
    expect(ids(report.signals)).toContain('lang.gift_card');
    expect(ids(report.signals)).toContain('lang.authority_pretext');
    expect(report.riskScore).toBeGreaterThanOrEqual(70);
  });

  it("'atar mısın' soru biçimi Steam kartı talebini yakalar (otorite + aciliyet)", async () => {
    const text =
      "Müdürünüz: acil, şirket adına 3 Steam kartı alıp kodları WhatsApp'tan atar mısın?";
    const report = await score({ text });
    expect(ids(report.signals)).toContain('lang.gift_card');
    expect(ids(report.signals)).toContain('lang.authority_pretext');
    expect(report.riskScore).toBeGreaterThanOrEqual(30);
  });

  it("soru biçimli para ricası ('gönderir misin') lang.urgent_money üretiyor", () => {
    const text = 'Kardeşim acil durumdayım, 500 TL gönderir misin?';
    expect(ids(analyzeText(text))).toContain('lang.urgent_money');
  });

  it('meşru hediye verme mesajı lang.gift_card üretmiyor, skor < 30', async () => {
    const text = 'Doğum günün için sana hediye kartı aldım, kodu kartın arkasında :)';
    const report = await score({ text });
    expect(ids(report.signals)).not.toContain('lang.gift_card');
    expect(report.riskScore).toBeLessThan(30);
  });

  it('Google Play hediye kartı kampanya bilgilendirmesi skor < 30 ve gift_card yok', async () => {
    const report = await score({
      text: 'Google Play hediye kartı kampanyası: market.migros.com.tr',
    });
    expect(ids(report.signals)).not.toContain('lang.gift_card');
    expect(report.riskScore).toBeLessThan(30);
  });
});

// --- F18: shortener ağırlığı ---
describe('F18: domain.shortener ağırlığı 0.25', () => {
  it('kısaltıcı bağlantı tek başına Şüpheli bant üretmiyor', () => {
    const finding = analyzeUrl('https://bit.ly/abc');
    const shortener = finding.signals.find((s) => s.id === 'domain.shortener');
    expect(shortener).toBeDefined();
    expect(shortener?.weight).toBe(0.25);
  });
});

// --- F19: özet ağırlığı 0 olan sinyalleri saymıyor ---
describe('F19: özet yalnızca puan taşıyan sinyalleri öne çıkarıyor', () => {
  const makeSignal = (id: string, weight: number, title: string): Signal => ({
    id,
    category: 'language',
    severity: weight > 0 ? 'low' : 'info',
    weight,
    title,
    detail: 'test sinyali',
    source: 'rule',
  });

  it('ağırlığı 0 sinyaller "öne çıkan bulgu" olarak geçmiyor', () => {
    const summary = buildSummary({
      band: 'low',
      riskScore: 12,
      topSignals: [
        makeSignal('threat_intel.usom_clean', 0, 'USOM kara listesinde değil'),
        makeSignal('lang.awareness_context', 0, 'Uyarı/farkındalık metni'),
      ],
    });
    expect(summary).toContain('saptanmamıştır');
    expect(summary).not.toContain('USOM kara listesinde değil');
    expect(summary).not.toContain('Uyarı/farkındalık metni');
  });

  it('puan taşıyan sinyal hâlâ öne çıkarılıyor', () => {
    const summary = buildSummary({
      band: 'suspicious',
      riskScore: 45,
      topSignals: [
        makeSignal('sensitive.credentials', 0.6, 'Giriş Bilgisi ve Şifre Talebi'),
        makeSignal('lang.awareness_context', 0, 'Uyarı/farkındalık metni'),
      ],
    });
    expect(summary).toContain('Giriş Bilgisi ve Şifre Talebi');
  });
});

// --- F22: yalnızca qrPayloads içeren istek ---
describe('F22: yalnızca QR içeren istek empty_input döndürmüyor', () => {
  it('qrPayloads tek başına analiz edilir ve QR kaynaklı bulgu üretilir', async () => {
    const qrOnly = await analyze(
      {
        qrPayloads: ['https://garanti-bonus-giris.example/kampanya'],
        options: { aiEnabled: false, followRedirects: true },
      },
      networkFreeDeps(),
    );
    expect(qrOnly.urls.length).toBeGreaterThan(0);
    expect(qrOnly.urls[0]?.origin).toBe('qr');
    expect(qrOnly.analyzedText).toContain('QR içeriği');
  });

  it('boş/bozulmuş QR içerikleriyle istek yine empty_input döndürür', async () => {
    await expect(
      analyze(
        { qrPayloads: ['   ', ''], options: { aiEnabled: false, followRedirects: true } },
        networkFreeDeps(),
      ),
    ).rejects.toThrow('empty_input');
  });
});

// --- F24: geçmişe maskeli TCKN/kart yazımı ---
describe('F24: addHistory analyzedText\'i maskeler', () => {
  it('TCKN/IBAN içeren rapor geçmişe maskeli yazılıyor', () => {
    const report = {
      id: 'r1',
      createdAt: '2026-11-29T10:00:00.000Z',
      inputKinds: ['text'],
      analyzedText:
        'Sayin musterimiz kimlik numaraniz 10000000146, iade icin IBAN TR33 0006 1005 1978 6457 8413 26 hesabina gonderilecektir.',
      riskScore: 42,
      band: 'suspicious' as RiskBand,
      verdictTitle: 'Şüpheli içerik',
      summary: 'test',
      urls: [],
      signals: [],
      categoryScores: {} as AnalysisReport['categoryScores'],
      recommendations: [],
      ai: { used: false },
      engineVersion: '1.0.0',
    } as AnalysisReport;

    const history = addHistory(report);
    expect(history[0]?.analyzedText).toContain('[TCKN]');
    expect(history[0]?.analyzedText).toContain('[IBAN]');
    expect(history[0]?.analyzedText).not.toContain('10000000146');
    // Canlı rapor nesnesi maskesiz kalır.
    expect(report.analyzedText).toContain('10000000146');
  });

  it('PII içermeyen rapor aynen saklanıyor', () => {
    const report = {
      id: 'r2',
      createdAt: '2026-11-29T10:00:00.000Z',
      inputKinds: ['text'],
      analyzedText: 'Selam, akşam 7 gibi buluşalım mı?',
      riskScore: 5,
      band: 'low' as RiskBand,
      verdictTitle: 'Düşük risk',
      summary: 'test',
      urls: [],
      signals: [],
      categoryScores: {} as AnalysisReport['categoryScores'],
      recommendations: [],
      ai: { used: false },
      engineVersion: '1.0.0',
    } as AnalysisReport;
    const history = addHistory(report);
    expect(history[0]?.analyzedText).toBe('Selam, akşam 7 gibi buluşalım mı?');
  });
});

// --- Ek (mimar): Türkçe soru eki ünlü uyumu varyantları ---
// Linksiz OTP isteme kuralı soru ekini yalnız 'misiniz/mısınız' biçiminde
// tanıyordu; 'okur musunuz', 'iletir misin' gibi ünlü uyumu varyantları
// kaçiyordu. Soru eki tüm uyum varyantlarını (mı/mi/mu/mü + sınız/siniz/
// sunuz/sünüz ve tekil -sın/-sin/-sun/-sün) kapsamalı.
describe('Ek: soru eki ünlü uyumu tüm varyantları sensitive.otp üretir', () => {
  it.each([
    'Telefonunuza gelen 6 haneli kodu bana okur musunuz?',
    'kodu bana iletir misin',
    'Doğrulama kodunu bana söyler misiniz?',
    'SMS kodunu buraya yazar mısınız?',
    'telefonunuza gelen kodu bana okur musun',
    'güvenlik kodunu bana gönderir müsünüz',
  ])('%s → sensitive.otp', (text) => {
    const signals = analyzeText(text);
    expect(signals.find((s) => s.id === 'sensitive.otp')).toBeDefined();
  });

  it('teslim muafiyeti bozulmaz: soru eki olmadan kod teslimi sensitive.otp üretmez', () => {
    const signals = analyzeText('Doğrulama kodunuz: 482913. Kodu kimseyle paylaşmayınız.');
    expect(signals.find((s) => s.id === 'sensitive.otp')).toBeUndefined();
    expect(signals.find((s) => s.id === 'lang.otp_delivery')).toBeDefined();
  });
});
