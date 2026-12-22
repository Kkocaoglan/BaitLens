// 22.12.2026 incelemesinde bulunan hatalar: dış modele giden gizli bilgi,
// kaçan USOM kaydı, incelenmeyen QR ve iletilmiş yazışmada yanlış alarm.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyzeMail } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';
import { senderSignals } from '@/lib/analyzers/sender';
import { analyze } from '@/lib/pipeline';
import { maskForAi } from '@/lib/privacy/pii';

const OFFLINE = { usomLookup: false, domainAgeLookup: false, certLookup: false, pageInspection: false };

describe('dış modele giden metin', () => {
  it.each([
    ['https://example.com/reset?token=S3CRETabc&email=ali@example.com', 'https://example.com/…'],
    ['https://example.com/r/S3CRETabc', 'https://example.com/…'],
    ['https://example.com/#S3CRETabc', 'https://example.com/…'],
    ['https://example.com/a(S3CRETabc)[S3CRETabc]', 'https://example.com/…'],
    ['https://ali:S3CRETabc@example.com/x', 'https://[…]@example.com/…'],
    ['hxxps://example[.]com/S3CRETabc', 'hxxps://example[.]com/…'],
    ['www.example.com/?k=S3CRETabc', 'www.example.com/…'],
    ['example.com/S3CRETabc', 'example.com/…'],
    ['example.com?k=S3CRETabc', 'example.com/…'],
  ])('bağlantının yalnız alan adı kalır: %s', (url, kept) => {
    const { masked } = maskForAi(`Sıfırlamak için ${url} adresine gidin.`);
    expect(masked).toBe(`Sıfırlamak için ${kept} adresine gidin.`);
  });

  it.each([
    'Kodunuz 482913.',
    '482 913 doğrulama kodunuzdur',
    'Google kodunuz: G-482913',
    'Şifreniz: Kx7pQ2',
    'Geçici parola: gizlikelime',
    'Your code is 4829',
    'Tek kullanımlık şifre 2026',
  ])('kod ve şifre kalmaz: %s', (text) => {
    const { masked, count } = maskForAi(text);
    expect(masked).toContain('[KOD]');
    expect(masked).not.toMatch(/482|913|Kx7|gizlikelime|4829|2026/);
    expect(count).toBeGreaterThan(0);
  });

  it.each([
    '1.250,00 TL ödeme',
    '15000 TL kazanç',
    '3 Aralık 2026 tarihinde',
    'Resmi site: https://www.turkiye.gov.tr',
    'Saat 14:30, kapı 12',
    'Şifrenizi girin ve kodu bize iletin',
  ])('oltalama işareti olan metin bozulmaz: %s', (text) => {
    expect(maskForAi(text).masked).toBe(text);
  });

  it('eklentide gizli bağlantı hedefi modele gitmez', async () => {
    let sent = '';
    await analyzeMail(
      {
        from: 'Destek <a@example.com>',
        body: 'Şifre sıfırlama kodunuz 482913',
        links: [{ href: 'https://example.com/reset?token=S3CRETabc&email=ali@example.com', text: 'Sıfırla' }],
      },
      { ...DEFAULT_SETTINGS, usomLookup: false, aiProvider: 'gemini' },
      {
        ai: async (input) => {
          sent = JSON.stringify(input);
          return { model: 'x', error: 'unavailable' };
        },
      }
    );
    expect(sent).toContain('https://example.com/…');
    expect(sent).not.toMatch(/S3CRET|482913|ali@/);
  });
});

describe('USOM bağlantı kaydı', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['liste1.com/login', 'liste1.com/login?ref=123', true],
    ['liste2.com/login', 'liste2.com/login/adim2', true],
    ['liste3.com/p?id=7', 'liste3.com/p?id=7&utm_source=sms', true],
    ['liste4.com/login', 'liste4.com/login-yardim', false],
    ['liste5.com/p?id=7', 'liste5.com/p?id=70', false],
    ['liste6.com/p?id=7', 'liste6.com/p', false],
  ])('kayıt %s, adres %s → %s', async (row, target, listed) => {
    const { lookupUsom } = await import('@/lib/analyzers/usom');
    const models = [{ id: 1, url: row, type: 'url', desc: 'PH', source: 'US', date: '', criticality_level: 1 }];
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ models })));
    const host = target.split('/')[0];
    const res = await lookupUsom({ hostname: host, registrableDomain: host, urlNoScheme: target }, 1000);
    expect(res.listed).toBe(listed);
  });
});

describe('web analizinde bağlantı sınırı', () => {
  const links = (n: number) => Array.from({ length: n }, (_, i) => `https://www.ornek${i}.com/`).join(' ');
  const run = (text: string, qrPayloads?: string[]) =>
    analyze({ text, qrPayloads, options: { aiEnabled: false, followRedirects: false } }, OFFLINE);

  it('metindeki bağlantılar QR hedefini inceleme dışı bırakamaz', async () => {
    const report = await run(`Haberler ${links(5)}`, ['https://garantibbva-giris.xyz/x']);
    expect(report.urls.map((u) => u.hostname)).toContain('garantibbva-giris.xyz');
    expect(report.signals.some((s) => s.id === 'domain.brand_keyword')).toBe(true);
  });

  it('incelenmeyen bağlantı varsa rapor bunu söyler', async () => {
    const note = (await run(`Haberler ${links(8)}`)).signals.find((s) => s.id === 'meta.url_limit');
    expect(note).toMatchObject({ weight: 0, evidence: '5/8' });
    expect((await run(`Haberler ${links(5)}`)).signals.some((s) => s.id === 'meta.url_limit')).toBe(false);
  });
});

describe('iletilmiş yazışma', () => {
  const quoted = 'Yazışmaya bakar mısın?\n\nFrom: Ali <ali@tedarik7.com>\nReply-To: ali.kisi@gmail.com\nKonu: Teklif\n\nTeklif ektedir.';

  it('alıntıdaki Reply-To bu iletinin başlığı sayılmaz', async () => {
    const v = await analyzeMail({ from: 'Ayşe <ayse@firma7.com>', body: quoted, links: [] }, { ...DEFAULT_SETTINGS, usomLookup: false });
    expect(v.report.band).toBe('low');
  });

  it('yapıştırılan iletinin kendi başlığındaki Reply-To hâlâ yakalanır', () => {
    const text = 'Şu e-posta geldi:\n\nFrom: Ali <ali@tedarik7.com>\nKonu: Teklif\nReply-To: ali.kisi@gmail.com\n\nMerhaba';
    expect(senderSignals(text).map((s) => s.id)).toContain('sender.reply_to_mismatch');
  });
});
