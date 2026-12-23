// Gerçek kutudaki yanlış uyarıların ortak nedenleri. Her gevşetmenin yanında aynı
// boşluktan geçmeye çalışan saldırı vardır. Metinler yeniden yazıldı.
import { describe, expect, it } from 'vitest';
import { analyzeMail, anchorMismatch } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';

type Link = string | [text: string, href: string];
const run = (from: string, subject: string, body: string, links: Link[] = [], verified = false) =>
  analyzeMail(
    { from, subject, body, clientVerifiedSender: verified, links: links.map((l) => (Array.isArray(l) ? { text: l[0], href: l[1] } : { text: 'Aç', href: l })) },
    { ...DEFAULT_SETTINGS, usomLookup: false }
  );
const band = async (...args: Parameters<typeof run>) => (await run(...args)).displayBand;
const EVIL = 'https://hesap-merkezi7.com/a';

describe('kurum kendi adresinden yazıyor, arada bir dış bağlantı var', () => {
  const FROM = 'Yemeksepeti <bilgi@yemeksepeti.com>';
  const OWN = ['https://www.yemeksepeti.com/a', 'https://www.yemeksepeti.com/b'];
  it('uyarı vermez', async () => {
    expect(await band(FROM, 'Yemeksepeti anketi', 'Deneyiminizi değerlendirin.', [...OWN, 'https://ornek-anket7.com/a'])).toBe('low');
  });
  it.each([
    ['bilgi isterse', 'Kartınızı doğrulayın.', [...OWN, EVIL]],
    ['tehdit ederse', 'Hesabınız kapatılacak.', [...OWN, EVIL]],
    ['bağlantıların çoğu yabancıysa', 'Yemeksepeti hediyeniz hazır.', [OWN[0], EVIL, 'https://hediye-merkezi8.com/a']],
    ['dış bağlantı kurumu taklit ediyorsa', 'Deneyiminizi değerlendirin.', [...OWN, 'https://yemeksepeti-giris7.com/a']],
  ])('adres taklit edilip %s uyarır', async (_ad, body, links) => {
    expect(await band(FROM, 'Yemeksepeti hesabınız', body, links)).not.toBe('low');
  });
});

describe('uygulama açma bağlantısı', () => {
  const FROM = 'Twitch <no-reply@twitch.tv>';
  const OWN = 'https://www.twitch.tv/a';
  it('kurumun kendi adıyla açtığı uygulama bağlantısı taklit sayılmaz', async () => {
    expect(await band(FROM, 'Yayın başladı', 'Takip ettiğiniz kanal yayında.', [OWN, 'https://twitch.app.link/a'])).toBe('low');
  });
  it.each([
    ['ada ek yapılmışsa', FROM, 'Takip ettiğiniz kanal yayında.', [OWN, 'https://twitch-giris.app.link/a']],
    ['bilgi istiyorsa', FROM, 'Hesabınızı doğrulayın.', [OWN, 'https://twitch.app.link/a']],
    ['gönderen kurum değilse', 'Twitch <a@yayin-merkezi7.com>', 'Takip ettiğiniz kanal yayında.', ['https://twitch.app.link/a']],
  ])('%s uyarır', async (_ad, from, body, links) => {
    expect(await band(from, 'Yayın başladı', body, links)).not.toBe('low');
  });
});

describe('kamu kurumu ve gov.tr', () => {
  it('MHRS başka bir gov.tr adresine götürebilir', async () => {
    const v = await run('MHRS <bilgi@saglik.gov.tr>', 'MHRS randevunuz', 'MHRS randevunuz oluşturuldu.', ['https://www.saglik.gov.tr/a']);
    expect(v.report.signals.some((s) => s.id === 'official_source.mismatch' && s.weight > 0)).toBe(false);
  });
  it.each(['https://mhrs-gov.tr-randevu7.com/a', 'https://saglik.gov.tr.randevu7.com/a', 'https://randevu-govtr7.com/a'])('benzeri %s uyarır', async (href) => {
    expect(await band('MHRS <a@randevu-bildirim7.com>', 'MHRS randevunuz', 'MHRS randevunuz için kimliğinizi doğrulayın.', [href])).not.toBe('low');
  });
});

describe('destekleyici işaretler', () => {
  const long = `https://ornek-magaza7.com/login/verify/${'x'.repeat(140)}`;
  it('tek başına uyarı üretmez', async () => {
    expect(await band('Mağaza <a@ornek-magaza7.com>', 'Son gün!', 'Hemen gelin, hediye ve ücretsiz kargo fırsatı bugün bitiyor!', [long])).toBe('low');
  });
  it.each(['Ödül kazandınız! Hemen almak için cüzdanınızı doğrulayın.', 'Hediyeniz hazır, almak için bugün giriş yapın ve bilgilerinizi doğrulayın.'])('ödül + işlem isteği uyarır: %s', async (body) => {
    expect(await band('Ödül <a@ornek-odul7.com>', 'Ödülünüz', body, ['https://ornek-dagitim7.com/login'])).not.toBe('low');
  });
  it('gerçek bir işaretle birlikte sayılmaya devam eder', async () => {
    const weak = await run('Mağaza <a@ornek-magaza7.com>', 'Garanti BBVA', 'Garanti BBVA hesabınızı doğrulayın.', ['https://ornek-magaza7.com/a']);
    const both = await run('Mağaza <a@ornek-magaza7.com>', 'Garanti BBVA', 'Garanti BBVA hesabınızı hemen doğrulayın, son gün!', [long]);
    expect(both.report.riskScore).toBeGreaterThan(weak.report.riskScore);
  });
});

describe('şifreden ya da koddan söz etmek, istemek değildir', () => {
  it.each([
    'Hesabınızda iki adımlı doğrulama kodu açıldı.',
    'We added support for one-time passwords this month.',
    'Şifrenizi kimseyle paylaşmayın.',
  ])('%s', async (body) => {
    expect(await band('Ornek <a@ornekuygulama7.com>', 'Güncelleme', body, ['https://ornekuygulama7.com/a'], true)).toBe('low');
  });
  it.each([
    ['ister', 'Doğrulama kodunuzu bu sayfaya girin.', ['https://ornekuygulama7.com/a'], true],
    ['tanınmayan gönderen sıfırlatır', 'Şifrenizi yenilemek için bağlantıya tıklayın.', ['https://ornekuygulama7.com/a'], false],
    ['yanıt ister', 'Şifrenizi yanıtlayarak iletin.', [], true],
    ['kodu okutur', 'Please read me the 6-digit code we just sent to your phone.', [], true],
    ['kodu soruyla ister', 'Telefonunuza gelen 6 haneli kodu temsilcimizle paylaşır mısınız?', ['https://ornekuygulama7.com/a'], true],
    ['başka siteye götürür', 'Güvenliğiniz için şifrenizi girin.', [EVIL], false],
  ] as const)('%s: uyarır', async (_ad, body, links, verified) => {
    expect(await band('Ornek <a@ornekuygulama7.com>', 'Hesap', body, [...links], verified)).not.toBe('low');
  });
  it('"yanıtlanamaz" yanıt isteği değildir', async () => {
    expect(await band('Spotify <no-reply@spotify.com>', 'Şifreniz', 'Şifreniz değişti. Bu e-posta yanıtlanamaz.', ['https://www.spotify.com/a'])).toBe('low');
  });
});

describe('görünmez karakter', () => {
  const from = 'Bülten <a@ornekbulten7.com>';
  const own = ['https://ornekbulten7.com/a'];
  it('sıradan sözcükteki karakter tek başına uyarı değildir', async () => {
    expect(await band(from, 'Haberler', 'Yeni sü\u200c\u200brüm notları yayımlandı.', own)).toBe('low');
  });
  it('tuzak sözcüğünü bölüyorsa kanıttır', async () => {
    const v = await run(from, 'Haberler', 'Lütfen şif\u200brenizi yenileyin.', own, true);
    expect(v.report.signals.find((s) => s.id === 'text.invisible_chars')?.weight).toBeGreaterThanOrEqual(0.3);
  });
});

describe('doğrulanmış kapalı kurum', () => {
  const GOLD = 'Emniyet soruşturması haberi: altınlarınızı görevliye teslim edin diyenlere inanmayın, adınıza dosya yoktur.';
  it('bankanın kendi bülteni dolandırıcılık haberinden uyarı almaz', async () => {
    expect(await band('Garanti BBVA <bilgi@garantibbva.com.tr>', 'Bülten', GOLD, ['https://www.garantibbva.com.tr/a'], true)).toBe('low');
  });
  it('platformlar bu kapsamda değildir: PayPal notundaki tuzak uyarır', async () => {
    const body = 'You paid $499.00. If you did not authorize this, call +1 (888) 555-0143.';
    expect(await band('PayPal <service@paypal.com>', 'Invoice', body, ['https://www.paypal.com/a'], true)).not.toBe('low');
  });
  it('gönderen doğrulanmadıysa bilgi isteği sayılır', async () => {
    expect(await band('Garanti BBVA <bilgi@garantibbva.com.tr>', 'Kartınız', 'Kart numaranızı ve CVV kodunu yanıtlayarak gönderin.', ['https://www.garantibbva.com.tr/a'])).not.toBe('low');
  });
});

describe('bağlantı yazısı', () => {
  it('doğrulanmış gönderenin kendi adresi ölçüm alanından geçebilir', async () => {
    expect(await band('Okul <a@ornekokul7.org>', 'Duyuru', 'Duyuru', [['ornekokul7.org', 'https://izleme-servisi7.com/a']], true)).toBe('low');
  });
  it('doğrulanmamışsa ya da başkasının adresini gösteriyorsa uyarır', async () => {
    expect(await band('Okul <a@ornekokul7.org>', 'Duyuru', 'Duyuru', [['ornekokul7.org', EVIL]])).not.toBe('low');
    expect(await band('Okul <a@ornekokul7.org>', 'Duyuru', 'Duyuru', [['garantibbva.com.tr', EVIL]], true)).not.toBe('low');
    expect(anchorMismatch({ text: 'ornekokul7.org', href: EVIL })).not.toBeNull();
  });
});

describe('kredi kartından söz etmek', () => {
  const from = 'Mağaza <a@ornekmagaza7.com>';
  const own = ['https://ornekmagaza7.com/a'];
  it('taksit duyurusu uyarı almaz', async () => {
    expect(await band(from, 'Kampanya', 'Kredi kartınıza 6 taksit, siparişinizi formdan tamamlayın.', own, true)).toBe('low');
  });
  it.each(['Kredi kartınızı doğrulayın, formu doldurun.', 'Kredi kartınızın numarasını ve son kullanma tarihini girin.'])('%s uyarır', async (body) => {
    expect(await band(from, 'Hesabınız', body, own, true)).not.toBe('low');
  });
});

describe('gevşetme bilinen kurum dışına ve sakin tuzaklara uzanmaz', () => {
  const BANK = 'Garanti BBVA <bilgi@garantibbva.com.tr>';
  const MIXED = ['https://www.garantibbva.com.tr/a', 'https://www.garantibbva.com.tr/b', EVIL];
  it.each(['Yeni güvenlik uygulamamızı indirin.', 'Borcunuzu inceleyin.', 'Size özel hediyeniz hazır, incelemek için tıklayın.'])(
    'doğrulanmamış banka adresi, arada yabancı bağlantı: %s',
    async (body) => {
      expect(await band(BANK, 'Garanti BBVA', body, MIXED)).not.toBe('low');
    }
  );
  const STRANGER = 'Ornek <a@ornekuygulama7.com>';
  const own = ['https://ornekuygulama7.com/a'];
  it.each([
    'Şifrenizin süresi doldu, yenilemek için bağlantıya tıklayın.',
    'Kredi kartınızın süresi doldu, formu doldurun.',
  ])('alan adı doğrulanmış ama tanınmayan gönderen: %s', async (body) => {
    expect(await band(STRANGER, 'Hesabınız', body, own, true)).not.toBe('low');
  });
  it('doğrulanmış banka kart bilgisini yanıtla istemez', async () => {
    expect(await band(BANK, 'Kartınız', 'Kart numaranızı ve CVV kodunuzu yanıtlayarak gönderin.', [MIXED[0]], true)).not.toBe('low');
  });
  it('küçük sitenin şifre sıfırlaması yalnız kendi sitesine götürüyorsa olağandır', async () => {
    const reset = (href: string) => band('Ornekuygulama7 <a@ornekuygulama7.com>', 'Şifre sıfırlama', 'Şifrenizi sıfırlamak için bağlantıya tıklayın.', [href]);
    expect(await reset(own[0])).toBe('low');
    expect(await reset('https://x.list-manage.com/track/click?u=1')).not.toBe('low');
  });
  it('istek yalnız konuda yazsa da sayılır', async () => {
    expect(await band(BANK, 'Kart numaranızı ve CVV kodunuzu yanıtlayarak gönderin', 'Bilgilerinize sunarız.', [MIXED[0]], true)).not.toBe('low');
    expect(await band(STRANGER, 'Kredi kartınızın süresi doldu', 'Formu doldurun.', own, true)).not.toBe('low');
  });
  it.each([
    [BANK, 'Yeni güvenlik uygulamamızı indirin.', MIXED.slice(0, 2)],
    [BANK, 'Borcunuzu inceleyin.', MIXED.slice(0, 2)],
    [BANK, 'Kredi kartınızın süresi doldu, yeni kartınız adresinize gönderildi.', MIXED.slice(0, 1)],
    [STRANGER, 'Şifresiz giriş özelliği bu ay açıldı.', own],
    [STRANGER, 'Doğrulama kodunuz: 482913. Yardım için bağlantıya tıklayın.', own],
  ])('olağan ileti uyarı almaz: %s %s', async (from, body, links) => {
    expect(await band(from, 'Bilgi', body, [...links], true)).toBe('low');
  });
});
