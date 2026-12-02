// tests/qa2.test.ts
// QA 2. tur düzeltmeleri (docs/glm-task-qa2-fixes.md). Her madde için en az bir
// test; ağ çağrıları mock'lanır, gerçek ağa çıkılmaz.
import { describe, expect, it, vi } from 'vitest';
import { analyze } from '@/lib/pipeline';
import type { AiResult } from '@/lib/ai/gemini';
import { analyzeText } from '@/lib/analyzers/text';
import { analyzeUrl } from '@/lib/analyzers/url';
import { analyzeConfusables } from '@/lib/analyzers/homoglyph';
import { extractEntities } from '@/lib/analyzers/extract';
import { diffReports } from '@/lib/compare';
import { scoreSignals } from '@/lib/scoring';
import { DEFAULT_THRESHOLDS } from '@/lib/config';
import { clientIpFor } from '@/lib/rateLimit';
import { buildResultsCsv } from '@/app/batch/page';
import type { AnalysisReport, LandingInfo, Signal, SignalCategory, UrlFinding } from '@/lib/types';

// Birebir canlı ticari SMS metinleri (görev tanımından).
const GRATIS =
  "Gel Al'a Özel! Mağazadan teslimde Seçili SPLAT DİŞ MACUNU, seçili BEE BEAUTY ve BENRİ GÜNLÜK PED 20'li ürünlerinde %10 İNDİRİM, 27 Ekim'den 2 Aralık'a kadar Gratis mağazalarında! Diğer kampanyalarla birleşmez Kod: 38521201722 B: 08502106900 SMS RET: GRATİS RET yaz 7889'a gönder M:0411035618802101 B016";
const MIGROS =
  'Kampanya: Sevgili Money\'li, 19 Kasim - 2 Aralik tarihleri arasinda Koroplast Pisirme Kagidi Cesitleri 1KG 189,95 TL Money ile 99,95 TL! Stok Adedi: 110.000 Migros Sanal Market Link: https://bit.ly/4Cvldsi Migros Tic. SMS Ret: 7447ye RET MG yaz MN:0622052951300016 B016';

function makeSignal(
  id: string,
  category: SignalCategory,
  weight: number,
  overrides: Partial<Signal> = {}
): Signal {
  return {
    id,
    category,
    severity: weight >= 0.7 ? 'high' : weight > 0 ? 'medium' : 'info',
    weight,
    title: id,
    detail: 'test sinyali',
    source: 'rule',
    ...overrides,
  };
}

function emptyLanding(overrides: Partial<LandingInfo> = {}): LandingInfo {
  return {
    fetched: false,
    passwordFields: 0,
    cardFields: 0,
    tcknFields: 0,
    forms: [],
    obfuscatedJs: 0,
    ...overrides,
  };
}

function networkFreeDeps(overrides: {
  landing?: LandingInfo;
  followChain?: string[];
  finalUrl?: string;
  usomListed?: boolean;
  age?: number;
} = {}) {
  const chain = overrides.followChain;
  const finalUrl = overrides.finalUrl;
  return {
    gemini: undefined,
    follow: vi.fn(async (u: string) => ({
      chain: chain ?? [u],
      finalUrl: finalUrl ?? (chain ? chain[chain.length - 1] ?? u : u),
    })),
    age: vi.fn(async () => overrides.age),
    usom: vi.fn(async () => ({
      checked: true,
      listed: overrides.usomListed ?? false,
      entries: [],
    })),
    landing: vi.fn(async () => overrides.landing ?? emptyLanding()),
    cert: vi.fn(async () => undefined),
    domainAgeLookup: false,
    now: () => new Date('2026-11-29T12:00:00.000Z'),
  };
}

async function score(
  input: { text?: string; url?: string },
  overrides: Parameters<typeof networkFreeDeps>[0] = {}
): Promise<AnalysisReport> {
  return analyze(
    {
      ...(input.text !== undefined ? { text: input.text } : {}),
      ...(input.url !== undefined ? { url: input.url } : {}),
      options: { aiEnabled: false, followRedirects: true },
    },
    networkFreeDeps(overrides)
  );
}

// --- MADDE 1: gerçek ticari SMS yanlış alarmları --------------------------------
describe('MADDE 1: gerçek ticari SMS yanlış alarmları', () => {
  it('GRATIS (İYS ret satırlı gerçek kampanya SMS) ≤ 20 Düşük; lang.callback yok, lang.commercial_footer var', async () => {
    const report = await score({ text: GRATIS });
    const ids = report.signals.map((s) => s.id);
    expect(ids).not.toContain('lang.callback');
    expect(ids).toContain('lang.commercial_footer');
    const footer = report.signals.find((s) => s.id === 'lang.commercial_footer');
    expect(footer?.weight).toBe(0);
    expect(footer?.title).toContain('İYS');
    expect(report.riskScore).toBeLessThanOrEqual(20);
    expect(report.band).toBe('low');
  });

  it('lang.commercial_footer puana etki etmez ve tek başına Düşük bant verir', () => {
    const signals = analyzeText(GRATIS);
    const footer = signals.find((s) => s.id === 'lang.commercial_footer');
    expect(footer).toBeDefined();
    expect(footer?.weight).toBe(0);
  });

  it('B: / Bilgi: önekli numaralar İYS satırı yokken de üretir; satır varken üretmez', () => {
    const withFooter = analyzeText(
      'Mağazadan teslimde kampanya! Kod: 385 B: 08502106900 SMS RET: GRATIS RET yaz 7889a gönder B016'
    );
    expect(withFooter.find((s) => s.id === 'lang.callback')).toBeUndefined();

    const withoutFooter = analyzeText(
      'Kargonuz teslim için hazırlanıyor, detay için B: 0850 455 12 12 numarasını arayabilirsiniz.'
    );
    expect(withoutFooter.find((s) => s.id === 'lang.callback')).toBeDefined();
  });

  it('MIGROS (bit.ly → migros.com.tr zinciri) ≤ 25 Düşük; yönlendirme sinyalleri bilgiye döner', async () => {
    const finalUrl =
      'https://www.migros.com.tr/koroplast-pisirme-kagidi-1kg?p=MN0622052951300016&utm_source=sms&utm_campaign=koroplast';
    const report = await score({ text: MIGROS }, {
      followChain: [
        'https://bit.ly/4Cvldsi',
        'https://run.mlink.com.tr/x',
        'https://m2bf.adj.st/x',
        finalUrl,
      ],
      finalUrl,
      landing: emptyLanding({
        fetched: true,
        status: 200,
        visibleText:
          'Koroplast Pişirme Kağıdı Çeşitleri 1KG — Kategori: Dondurulmuş gıda ve temel gıda ürünleri. Migros Sanal Market.',
      }),
    });

    const ids = report.signals.map((s) => s.id);
    // Kısaltıcı sinyali aynen kalır.
    expect(ids).toContain('domain.shortener');
    // Resmi siteye ulaşan yönlendirme sinyalleri ağırlık 0 bilgiye döner.
    const cross = report.signals.find((s) => s.id === 'redirect.cross_domain');
    const tooMany = report.signals.find((s) => s.id === 'redirect.too_many');
    const longUrl = report.signals.find((s) => s.id === 'domain.long_url');
    expect(cross).toBeDefined();
    expect(cross?.weight).toBe(0);
    expect(cross?.title).toBe('Yönlendirme resmi siteye ulaşıyor');
    expect(tooMany?.weight).toBe(0);
    expect(longUrl?.weight).toBe(0);
    // Hedef sayfa metni (resmi alan adı) kural motorundan geçmez: threat yok.
    expect(ids).not.toContain('lang.threat');
    expect(report.riskScore).toBeLessThanOrEqual(25);
    expect(report.band).toBe('low');
  });

  it('madde 1c: dondurulmuş gıda metni threat üretmez, hesap bağlamı üretir', () => {
    expect(analyzeText('Koroplast Pişirme Kağıdı — Dondurulmuş gıda rafından.').find((s) => s.id === 'lang.threat')).toBeUndefined();
    expect(analyzeText('Üyeliğiniz kapatılacaktır').find((s) => s.id === 'lang.threat')).toBeDefined();
    expect(analyzeText('Hesabınız dondurulacaktır').find((s) => s.id === 'lang.threat')).toBeDefined();
    expect(analyzeText('Hesabınızın askıya alınmaması için kodu doğrulayın').find((s) => s.id === 'lang.threat')).toBeDefined();
    // bağlamsız askıya alma artık üretmez
    expect(analyzeText('Bugün hava çok soğuk, kayak takibi askıya alındı').find((s) => s.id === 'lang.threat')).toBeUndefined();
  });
});

// --- MADDE 2 (Q1): platform + masum metin yüksek güven vermez -------------------
describe('MADDE 2 (Q1): güvenilir platformda içerik doğrulanmadan yüksek güven yok', () => {
  it('Drive bağlantısı + masum metin: confidence limited, platform başlığı, bonus +10 ve seviye medium', async () => {
    const report = await score({
      text: 'Merhaba, Kasım faturanız hazırlandı. Görüntülemek için: https://drive.google.com/file/d/1XyZornekFatura/view',
    });
    const trust = report.trust;
    expect(trust).toBeDefined();
    expect(trust?.confidence).toBe('limited');
    expect(trust?.headline).toBe('Platform sayfasının içeriği doğrulanamadı; güvenli denemez.');
    expect(trust?.domain.platform).toBe('Google Drive');
    // Platform faktörü +10 ve 'yayıncı bilinmiyor' etiketi taşır.
    const platformFactor = trust?.domain.factors.find((f) => f.label.includes('Google Drive'));
    expect(platformFactor?.effect).toBe(10);
    expect(platformFactor?.label).toContain('yayıncı bilinmiyor');
    // Platform varken seviye en fazla medium.
    expect(trust?.domain.level).not.toBe('high');
    // Platform sayfası okunmadı: içerik yalnız mesaj metninden incelendi.
    expect(trust?.content.sources).toEqual(['message']);
  });
});

// --- MADDE 3 (Q7 + Q8): başlık ve bant tutarlılığı ------------------------------
describe('MADDE 3 (Q7+Q8): platform istismarı koşulu ve başlıklar', () => {
  it('platform tanımsızken platformAbuse false; bilinmeyen alan adı için yaş doğrulanamadı −5', async () => {
    const report = await score(
      {
        text:
          'Sevgili öğrencimiz, burs ödemenizin yapılabilmesi için öğrenci bilgi sistemi şifrenizi ve IBAN bilgilerinizi 48 saat içinde https://metu-burs-basvuru.com adresinden güncelleyiniz.',
      },
      {
        landing: emptyLanding({ fetched: true, status: 200, visibleText: 'Burs başvuru formu' }),
      }
    );
    const trust = report.trust;
    expect(trust).toBeDefined();
    expect(trust?.domain.platform).toBeUndefined();
    expect(trust?.platformAbuse).toBe(false);
    expect(trust?.domain.factors.some((f) => f.label === 'Alan adı yaşı doğrulanamadı')).toBe(true);
    // Platform dışı, resmi olmayan, medium alan adı: 'temiz' denmez.
    expect(trust?.headline).toBe(
      'Alan adı kara listede değil ama doğrulanmış da değil; içerik oltalama işaretleri taşıyor.'
    );
  });

  it('kendi demo alanımız platform olarak "Vercel barındırma (vercel.app)" sayılır ve platformAbuse korunur', async () => {
    const report = await score(
      { url: 'https://oltadedektifi.vercel.app/demo/degisen-site?baslangic=1&sure=10' },
      {
        landing: emptyLanding({
          fetched: true,
          status: 200,
          cardFields: 2,
          passwordFields: 1,
          visibleText:
            'Hesabınız askıya alınacaktır! İnternet bankacılığı şifrenizi, kart numaranızı ve CVV kodunuzu girin.',
        }),
      }
    );
    const trust = report.trust;
    expect(trust?.domain.platform).toBe('Vercel barındırma (vercel.app)');
    expect(trust?.platformAbuse).toBe(true);
    expect(trust?.headline).toContain('Vercel barındırma (vercel.app)');
  });

  it('level low + içerik düşük: başlık "Belirgin risk bulunamadı" demez', async () => {
    const report = await score({
      text: 'Ziraat Bankası güvenlik bildirimi: https://www.ziraatbank.com.tr@195.20.12.4/giris adresinden işleminizi onaylayın.',
    });
    const trust = report.trust;
    expect(trust?.domain.level).toBe('low');
    expect(trust?.headline).toBe(
      'Alan adı güvenilir değil; nihai karar alan adı risk sinyallerine dayanıyor.'
    );
    expect(trust?.headline).not.toContain('Belirgin risk bulunamadı');
  });

  it('nihai bant Şüpheli/yüksek iken başlık asla "Belirgin risk bulunamadı" demez', async () => {
    const report = await score({ url: 'https://ptt-gonderi-takip.com' });
    if (report.band !== 'low') {
      expect(report.trust?.headline).not.toContain('Belirgin risk bulunamadı');
    }
  });
});

// --- MADDE 4 (Q3): teyitsiz AI bant değiştiremez --------------------------------
describe('MADDE 4 (Q3): AI teyit kuralı bant kilidi', () => {
  function aiSignal(id: string, weight: number): Signal {
    return makeSignal(id, 'language', weight, { source: 'ai' });
  }

  it('kural 20 (lang.urgency) + AI (0,25 + 0,15) → ≤ 29 Düşük', () => {
    const rule = makeSignal('lang.urgency', 'language', 0.2);
    const result = scoreSignals([rule, aiSignal('ai.urgency', 0.25), aiSignal('ai.impersonation', 0.15)], {
      thresholds: DEFAULT_THRESHOLDS,
      allDomainsOfficial: false,
    });
    expect(result.riskScore).toBeLessThanOrEqual(29);
    expect(result.band).toBe('low');
  });

  it('kural ≥ 30 iken davranış eskisi gibi (AI tavanıyla eklenir)', () => {
    const rule = makeSignal('sensitive.card', 'sensitive_data', 0.6);
    const result = scoreSignals([rule, aiSignal('ai.urgency', 0.25)], {
      thresholds: DEFAULT_THRESHOLDS,
      allDomainsOfficial: false,
    });
    // Kural motoru tek başına 60: teyit kuralı devreye girmez.
    const oldScore = scoreSignals([rule], {
      thresholds: DEFAULT_THRESHOLDS,
      allDomainsOfficial: false,
    }).riskScore;
    expect(oldScore).toBeGreaterThanOrEqual(30);
    expect(result.riskScore).toBeGreaterThan(oldScore);
    expect(result.band).not.toBe('low');
  });

  it('AI-only: skor ≤ 20 ve bant Düşük kalır', () => {
    const result = scoreSignals([aiSignal('ai.urgency', 0.25), aiSignal('ai.sensitive_request', 0.25)], {
      thresholds: DEFAULT_THRESHOLDS,
      allDomainsOfficial: false,
    });
    expect(result.riskScore).toBeLessThanOrEqual(20);
    expect(result.band).toBe('low');
  });
});

// --- MADDE 5 (Q5): AI türev sinyalleri AI grubunda ------------------------------
describe('MADDE 5 (Q5): AI türev sinyalleri AI grubunda', () => {
  it('AI claimedBrand mismatch sinyali source:"ai" olur ve tek başına Yüksek üretemez', async () => {
    const gemini = vi.fn(
      async (): Promise<{ result?: AiResult; model: string; error?: string }> => ({
        result: {
          ocrText: '',
          claimedBrand: 'Garanti BBVA',
          tactics: [],
          visualIssues: [],
          overallAssessment: '',
          recommendations: [],
        },
        model: 'stub',
      })
    );

    const report = await analyze(
      {
        text: 'Kulübümüzün yılsonu etkinliği için kayıt sayfası açıldı: https://kulup-etkinlik.org/kayit . Herkesi bekleriz!',
        options: { aiEnabled: true, followRedirects: true },
      },
      { ...networkFreeDeps(), gemini }
    );
    expect(gemini).toHaveBeenCalledTimes(1);

    const mismatch = report.signals.find((s) => s.id === 'official_source.mismatch');
    if (mismatch) {
      expect(mismatch.source).toBe('ai');
    }
    // Yalnız AI ile Yüksek bant üretilemez (README iddiası).
    expect(report.band).not.toBe('high');
  });

  it('intent.credential_harvest: kanıtlar yalnız AI\'dan geliyorsa source "ai"', async () => {
    const { intentSignals } = await import('@/lib/analyzers/intent');
    const aiOnly = intentSignals([
      makeSignal('ai.impersonation', 'language', 0.35, { source: 'ai' }),
      makeSignal('ai.sensitive_request', 'sensitive_data', 0.35, { source: 'ai' }),
    ]);
    expect(aiOnly).toHaveLength(1);
    expect(aiOnly[0]?.source).toBe('ai');

    const ruleBased = intentSignals([
      makeSignal('domain.brand_in_subdomain', 'domain', 0.7),
      makeSignal('sensitive.card', 'sensitive_data', 0.6),
    ]);
    expect(ruleBased[0]?.source).toBe('rule');
  });
});

// --- MADDE 6 (Q4): meşru Google Forms / Notion ---------------------------------
describe('MADDE 6 (Q4): meşru platform formları yanlış alarm vermez', () => {
  it('QA raporu A24 / C28 / C29 metinleri ≤ 20 Düşük (AI kapalı)', async () => {
    const cases: readonly string[] = [
      'Merhaba arkadaşlar, ödev teslim formuna aşağıdaki bağlantıdan ulaşabilirsiniz. Son teslim Cuma 23:59. https://docs.google.com/forms/d/e/1FAIpQLSf-ornekForm123/viewform',
      'Hafta sonu gezisi için katılım formunu doldurur musunuz? https://forms.gle/AbCdEfGh123',
      'Kulübümüzün dönem etkinlik takvimini Notion sayfamızda yayımladık: https://ornekkulup.notion.site/Etkinlik-Takvimi-2026',
    ];
    for (const text of cases) {
      const report = await score({ text });
      expect(report.riskScore, text).toBeLessThanOrEqual(20);
      expect(report.band, text).toBe('low');
    }
  });

  it('notion.site ve forms.gle güvenilir platformdur; .site TLD cezası uygulanmaz', () => {
    const notion = analyzeUrl('https://ornekkulup.notion.site/Etkinlik-Takvimi-2026');
    expect(notion.trustedPlatform).toBe('Notion');
    expect(notion.signals.some((s) => s.id === 'domain.user_content_host')).toBe(false);
    expect(notion.signals.some((s) => s.id === 'domain.suspicious_tld')).toBe(false);

    const gle = analyzeUrl('https://forms.gle/AbCdEfGh123');
    expect(gle.trustedPlatform).toBe('Google Forms');
    expect(gle.signals.some((s) => s.id === 'domain.user_content_host')).toBe(false);
  });

  it('Kriz 2 korunur: kart/OTP isteyen metin + meşru platform → Yüksek + platformAbuse', async () => {
    const report = await score({
      text:
        'Örnek Market (kurgusal) çekiliş: kart numaranızı ve SMS doğrulama kodunuzu girin: https://forms.gle/OrnekCekilis',
    });
    const trust = report.trust;
    expect(trust?.domain.platform).toBe('Google Forms');
    expect(trust?.platformAbuse).toBe(true);
    expect(report.band).toBe('high');
  });
});

// --- MADDE 7 (Q9): kural motoru kör noktaları ----------------------------------
describe('MADDE 7 (Q9): kural motoru kör noktaları', () => {
  it('B28 linksiz OTP isteme ≥ 30 (sensitive.otp)', async () => {
    const report = await score({
      text: 'Merhaba, ben Turkcell müşteri hizmetlerinden arıyorum. Az önce telefonunuza gelen 6 haneli kodu bana söyler misiniz? Hattınızın güvenliği için gerekli.',
    });
    expect(report.signals.map((s) => s.id)).toContain('sensitive.otp');
    expect(report.riskScore).toBeGreaterThanOrEqual(30);
  });

  it('gelen doğrulama kodunu paylaşır mısınız → sensitive.otp', () => {
    const signals = analyzeText(
      'Merhaba, telefonunuza gelen doğrulama kodunu paylaşır mısınız?'
    );
    expect(signals.find((s) => s.id === 'sensitive.otp')).toBeDefined();
  });

  it('teslim muafiyeti bozulmamalı: "kodunuz 482913, kimseyle paylaşmayın" sensitive.otp üretmez', () => {
    const signals = analyzeText(
      'Garanti BBVA: İnternet şubesi giriş şifreniz 482913. Bu şifreyi kimseyle paylaşmayınız.'
    );
    expect(signals.find((s) => s.id === 'sensitive.otp')).toBeUndefined();
    expect(signals.find((s) => s.id === 'sensitive.credentials')).toBeUndefined();
  });

  it('B33 kibar BEC ≥ 30 (lang.urgent_money)', async () => {
    const report = await score({
      text:
        'Merhaba Zeynep, bugün içinde halletmemiz gereken bir transfer var. Yeni tedarikçimize 85.000 TL gönderilmesi lazım, detayları sonra konuşuruz. Şimdilik bu yazışmayı ekipte kimseyle paylaşmayalım. Hesap bilgisini birazdan ileteceğim, onayını bekliyorum. Kerem',
    });
    expect(report.signals.map((s) => s.id)).toContain('lang.urgent_money');
    expect(report.riskScore).toBeGreaterThanOrEqual(30);
  });

  it('B03 kargo + telefon + adres güncelleme + iade tehdidi ≥ 30', async () => {
    const report = await score({
      text:
        'PTT Kargo: Adresiniz nedeniyle gönderiniz teslim edilemedi. 0850 333 12 12 numaralı hattı arayarak adres bilgilerinizi güncelleyiniz. Aksi halde gönderiniz iade edilecektir.',
    });
    const ids = report.signals.map((s) => s.id);
    expect(ids).toContain('lang.callback');
    expect(report.riskScore).toBeGreaterThanOrEqual(30);
  });

  it('meşru karşı testler Düşük kalmalı', async () => {
    const banka = await score({
      text: 'Müşteri temsilcimiz sizi asla aramaz, kodunuzu kimseyle paylaşmayın.',
    });
    expect(banka.riskScore).toBeLessThan(30);

    const kira = await score({
      text: 'Kira ödemesini bugün yaptım, dekontu gönderiyorum.',
    });
    expect(kira.riskScore).toBeLessThan(30);
    expect(kira.signals.find((s) => s.id === 'lang.urgent_money')).toBeUndefined();
  });
});

// --- MADDE 8 (Q11): atlatmalar --------------------------------------------------
describe('MADDE 8 (Q11): atlatmalar', () => {
  it('tam genişlik metin NFKC ile katlanır: "Ｓｉｆｒｅｎｉｚｉ ｇｉｒｉｎ" → sensitive.credentials', () => {
    const signals = analyzeText('Ｓｉｆｒｅｎｉｚｉ ｇｉｒｉｎ');
    expect(signals.find((s) => s.id === 'sensitive.credentials')).toBeDefined();
  });

  it('NFKC katlaması 1:1 uzunluk korur; ofsetler bozulmaz', () => {
    const text = 'Ｓｉｆｒｅｎｉｚｉ ｇｉｒｉｎ ve hesabınızı doğrulayın';
    const signals = analyzeText(text);
    const credentials = signals.find((s) => s.id === 'sensitive.credentials');
    expect(credentials?.spans?.length).toBeGreaterThan(0);
    const first = credentials?.spans?.[0];
    expect(text.slice(first?.start ?? 0, first?.end ?? 0)).toBe('Ｓｉｆｒｅｎｉｚｉ');
  });

  it('boşluklu nokta yazımı defang tanınır ve URL çıkarılır', () => {
    const extracted = extractEntities('Kampanya için: ziraat-guvenlik . com adresine girin');
    expect(extracted.urls.some((u) => u.replace(/\s+/g, '').includes('ziraat-guvenlik.com'))).toBe(true);
    expect(extracted.defangedUrls.length).toBeGreaterThan(0);
  });

  it('turklye.gov.tr.verify-user.com → domain.brand_in_subdomain (mesafe 1)', () => {
    const finding = analyzeUrl('https://turklye.gov.tr.verify-user.com');
    const ids = finding.signals.map((s) => s.id);
    expect(ids).toContain('domain.brand_in_subdomain');
    expect(finding.matchedBrand?.brandId).toBe('edevlet');
  });
});

// --- MADDE 9 (Q14): P-K4 kenar durumları ---------------------------------------
describe('MADDE 9 (Q14): P-K4 kenar durumları', () => {
  it('Türkçe olmayan Latin aksanı (í) confusables listesinde: alfabe Latin-accented, benzediği harf i', () => {
    const report = analyzeConfusables('garantíbbva.com.tr');
    const accented = report.confusables.find((c) => c.char === 'í');
    expect(accented).toBeDefined();
    expect(accented?.script).toBe('Latin-accented');
    expect(accented?.looksLike).toBe('i');
    expect(report.mixedScript).toBe(false);
  });

  it('tek alfabeli meşru IDN (ελλάδα.gr / яндекс.рф) legitSingleScript bayrağı taşır; marka taklidi taşımaz', () => {
    const greek = analyzeConfusables('ελλάδα.gr');
    expect(greek.legitSingleScript).toBe(true);

    const cyrillic = analyzeConfusables('яндекс.рф');
    expect(cyrillic.legitSingleScript).toBe(true);

    // Marka taklidi (saf Kiril apple) bilgi değil şüpheli kalır.
    const appleScam = analyzeUrl('https://xn--80ak6aa92e.com');
    expect(appleScam.confusables?.legitSingleScript).toBe(false);
    expect(appleScam.confusables?.mixedScript).toBe(false);

    const legitUrl = analyzeUrl('https://ελλάδα.gr');
    expect(legitUrl.confusables?.legitSingleScript).toBe(true);
  });
});

// --- MADDE 10 (Q16): Kriz 1 fark tablosu ---------------------------------------
describe('MADDE 10 (Q16): fark tablosu metin örneği gösterir', () => {
  function fingerprint(sample?: string) {
    return {
      finalUrl: 'https://ornek-site.com/',
      status: 200,
      contentHash: 'hash-v1',
      passwordFields: 0,
      cardFields: 0,
      tcknFields: 0,
      formActions: [],
      fetchedAt: '2026-11-29T10:00:00.000Z',
      ...(sample ? { textSample: sample } : {}),
    };
  }

  function reportWith(sample?: string): AnalysisReport {
    return {
      id: 'r',
      createdAt: '2026-11-29T10:00:00.000Z',
      inputKinds: ['url'],
      analyzedText: '',
      riskScore: 10,
      band: 'low',
      verdictTitle: 'Düşük risk',
      summary: '',
      urls: [
        {
          input: 'https://ornek-site.com/',
          hostname: 'ornek-site.com',
          registrableDomain: 'ornek-site.com',
          tld: 'com',
          isPunycode: false,
          skeleton: 'ornek-site',
          redirectChain: [],
          isShortener: false,
          signals: [],
          fingerprint: fingerprint(sample),
        } as unknown as UrlFinding,
      ],
      signals: [],
      categoryScores: {
        domain: 0,
        redirect: 0,
        language: 0,
        sensitive_data: 0,
        visual: 0,
        metadata: 0,
        official_source: 0,
      },
      recommendations: [],
      ai: { used: false },
      engineVersion: 'test',
    };
  }

  it('textSample ilk 80 karakteri gösterir ve … ile kısaltır', () => {
    const prev = reportWith('A'.repeat(120));
    const curr = reportWith('B'.repeat(120));
    // contentHash aynı olursa fark satırı oluşmaz; hash'i değiştir:
    (curr.urls[0]!.fingerprint as { contentHash: string }).contentHash = 'hash-v2';

    const diff = diffReports(prev, curr);
    const row = diff.changes.find((c) => c.field === 'contentHash');
    expect(row).toBeDefined();
    expect(row?.before).toBe(`${'A'.repeat(80)}…`);
    expect(row?.after).toBe(`${'B'.repeat(80)}…`);
  });

  it('örnek yoksa "metin örneği yok" yazar', () => {
    const prev = reportWith(undefined);
    const curr = reportWith(undefined);
    (curr.urls[0]!.fingerprint as { contentHash: string }).contentHash = 'hash-v2';
    const diff = diffReports(prev, curr);
    const row = diff.changes.find((c) => c.field === 'contentHash');
    expect(row?.before).toBe('metin örneği yok');
    expect(row?.after).toBe('metin örneği yok');
  });
});

// --- MADDE 11 (Q17 + Q12): küçükler --------------------------------------------
describe('MADDE 11 (Q17+Q12): CSV başlığı, dokunma alanı, IP önceliği', () => {
  it('CSV başlığı alanAdiGuveni (yazım hatası düzeltildi)', async () => {
    const report = {
      id: 'r',
      createdAt: '2026-11-29T10:00:00.000Z',
      inputKinds: ['url'],
      analyzedText: '',
      riskScore: 10,
      band: 'low',
      verdictTitle: 'Düşük risk',
      summary: '',
      urls: [],
      signals: [],
      categoryScores: {
        domain: 0,
        redirect: 0,
        language: 0,
        sensitive_data: 0,
        visual: 0,
        metadata: 0,
        official_source: 0,
      },
      recommendations: [],
      ai: { used: false },
      engineVersion: 'test',
    } as unknown as AnalysisReport;
    const csv = buildResultsCsv(
      [
        {
          key: 'a',
          index: 0,
          display: 'https://a.com',
          state: 'ok' as const,
          report,
        },
      ] as never,
      DEFAULT_THRESHOLDS
    );
    const header = csv.slice(1).split('\r\n')[0];
    expect(header).toContain('alanAdiGuveni');
    expect(header).not.toContain('alanAdiGuvensi');
  });

  it('clientIpFor önceliği: x-vercel-forwarded-for > x-real-ip > x-forwarded-for ilk IP', () => {
    const req = (headers: Record<string, string>) =>
      new Request('http://localhost/api/analyze', { headers });

    expect(clientIpFor(req({ 'x-vercel-forwarded-for': '1.1.1.1, 2.2.2.2' }))).toBe('1.1.1.1');
    expect(clientIpFor(req({ 'x-vercel-forwarded-for': '1.1.1.1', 'x-real-ip': '3.3.3.3' }))).toBe(
      '1.1.1.1'
    );
    expect(clientIpFor(req({ 'x-real-ip': '3.3.3.3', 'x-forwarded-for': '4.4.4.4, 5.5.5.5' }))).toBe(
      '3.3.3.3'
    );
    expect(clientIpFor(req({ 'x-forwarded-for': '4.4.4.4, 5.5.5.5' }))).toBe('4.4.4.4');
    expect(clientIpFor(req({}))).toBe('bilinmeyen');
  });
});
