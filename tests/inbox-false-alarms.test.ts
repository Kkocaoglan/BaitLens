// Gerçek gelen kutusunda (23.12.2026) en çok yanlış alarm veren kalıplar ve aynı
// gevşetmeyi kötüye kullanmaya çalışan saldırılar. Kişisel içerik yoktur; metinler
// yeniden yazıldı.
import { describe, expect, it } from 'vitest';
import { analyzeMail, anchorMismatch } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';
import { matchRemoteAccess } from '@/lib/analyzers/financeFraud';

const run = (from: string, subject: string, body: string, hrefs: string[], verified = false) =>
  analyzeMail(
    { from, subject, body, clientVerifiedSender: verified, links: hrefs.map((href) => ({ text: 'Aç', href })) },
    { ...DEFAULT_SETTINGS, usomLookup: false }
  );
const band = async (...args: Parameters<typeof run>) => (await run(...args)).displayBand;
const EVIL = 'https://hesap-merkezi7.com/a';

describe('kurumun doğrulanmış ikinci adresi', () => {
  it.each([
    ['Discord <noreply@discordapp.com>', 'https://discordapp.com/channels/1'],
    ['Slack <no-reply@slackhq.com>', 'https://slackhq.com/a'],
    ['Paraf <bilgi@parafcard.com.tr>', 'https://www.hbbulten.com/a'],
    ['Yapı Kredi <bilgi@yapikredi.com.tr>', 'https://www.yapikrediplay.com.tr/a'],
    ['Turkcell <bilgi@enerjicell.com.tr>', 'https://www.enerjicell.com.tr/a'],
  ])('%s alarm vermez', async (from, href) => {
    expect(await band(from, 'Duyuru', 'Yeniliklerimizi inceleyin.', [href], true)).toBe('low');
  });

  it.each([
    ['Discord <noreply@discordapp-destek.com>', 'https://discordapp-destek.com/a'],
    ['Slack <no-reply@slackhq-login.com>', 'https://slackhq-login.com/a'],
    ['Paraf <bilgi@parafcard-puan.com>', 'https://parafcard-puan.com/a'],
    ['Yapı Kredi <bilgi@yapikrediplay-hediye.com>', 'https://yapikrediplay-hediye.com/a'],
    ['Pegasus <bilgi@pegasus-bilet7.com>', 'https://pegasus-bilet7.com/a'],
  ])('benzeri %s alarm verir', async (from, href) => {
    expect(await band(from, 'Hesabınız', 'Hesabınızı doğrulayın.', [href], true)).not.toBe('low');
  });
});

describe('yayın platformunun bülteni', () => {
  const POST = 'https://medium.com/@yazar/the-day-a-google-engineer-left-1a2b';
  it('yazı başlığındaki kurum adı alarm vermez', async () => {
    expect(await band('Medium Daily Digest <noreply@medium.com>', "Today's highlights", 'Stories for you', [POST, 'https://play.google.com/store/apps'], true)).toBe('low');
  });
  it('başkasının gönderdiği aynı platform bağlantısında işaret sürer', async () => {
    const v = await run('Google Güvenlik <a@evrak-merkezi7.com>', 'Google hesabınız', 'Hesabınız askıya alındı.', ['https://medium.com/@x/google-hesap-dogrulama'], true);
    expect(v.displayBand).not.toBe('low');
  });
  it('dört harfli kurum adı sözcüğün ortasında aranmaz', async () => {
    const v = await run('Medium <noreply@medium.com>', 'Digest', 'Stories', ['https://medium.com/bugbountywriteup']);
    expect(v.report.signals.some((s) => s.id === 'domain.brand_keyword')).toBe(false);
  });
});

describe('altbilgideki sosyal medya adı', () => {
  const FOOT = '\nBizi Instagram üzerinden takip edin.\nInstagram\nLinkedIn';
  it('bültende kurum iddiası sayılmaz', async () => {
    expect(await band('Kariyer Bülteni <bilgi@ornekkariyer7.com>', 'Haftanın ilanları', `Son başvuru yarın.${FOOT}`, ['https://ornekkariyer7.com/a'], true)).toBe('low');
  });
  it.each([
    ['Instagram <a@ornek-destek7.com>', 'Bildirim', 'Hesabınız kapatılacak.'],
    ['Destek <a@ornek-destek7.com>', 'Bildirim', 'Instagram hesabınız 24 saat içinde kapatılacak. Hemen doğrulayın.'],
  ])('Instagram adına yazan %s / %s alarm verir', async (from, subject, body) => {
    expect(await band(from, subject, body, ['https://ornek-destek7.com/a'], true)).not.toBe('low');
  });
  it('konuda geçen kurum adında işaret silinmez', async () => {
    const v = await run('Destek <a@ornek-destek7.com>', 'Instagram telif ihlali', 'İtiraz formunu doldurun.', ['https://ornek-destek7.com/a'], true);
    expect(v.report.signals.find((s) => s.id === 'official_source.mismatch')?.weight).toBeGreaterThanOrEqual(0.2);
  });
});

describe('kurumun kendi e-postası', () => {
  it('banka kampanyasındaki "kredi kartı" bilgi isteği sayılmaz', async () => {
    expect(await band('Yapı Kredi <bilgi@yapikredi.com.tr>', 'Taksit fırsatı', 'Kredi kartınızla 6 taksit. Bilgi: 0850 222 0 444', ['http://www.yapikredi.com.tr/kampanya', 'https://www.instagram.com/yapikredi'])).toBe('low');
  });
  it('VakıfBank "World kart" deyince Yapı Kredi taklidi olmaz', async () => {
    expect(await band('VakıfBank <bilgi@vakifbank.com.tr>', 'Kampanya', 'Worldcard ile puan kazanın.', ['https://www.vakifkart.com.tr/kampanya'])).toBe('low');
  });
  it('Google bildirim adresi ve Spotify mağaza bağlantısı sorun olmaz', async () => {
    expect(await band('Google <no-reply@accounts.google.com>', 'Güvenlik', 'Google hesabınızda yeni oturum.', ['https://notifications.googleapis.com/email/a', 'https://accounts.google.com/a'])).toBe('low');
    expect(await band('Spotify <no-reply@spotify.com>', 'Reset your password', 'Reset your password using the link.', ['https://accounts.spotify.com/a', 'https://apps.apple.com/app/x'])).toBe('low');
  });
  it('hangi cihazların erişebileceğini onaylamak uzaktan erişim değildir', () => {
    expect(matchRemoteAccess('hesabiniza hangi cihazlarin erisebilecegini onaylayin')).toEqual([]);
    expect(matchRemoteAccess('iade icin telefonunuza erismemiz lazim, izin verin')).not.toEqual([]);
  });

  it.each([
    ['yabancı siteye götürürse', 'Kredi kartınızı doğrulayın.', [EVIL, 'https://www.yapikredi.com.tr/']],
    ['kart numarası isterse', 'Kredi kartı numaranızı ve CVV kodunu bu adrese yazın.', ['https://www.yapikredi.com.tr/']],
    ['yanıt isterse', 'Kredi kartı bilgilerinizi bu e-postayı yanıtlayarak gönderin.', ['https://www.yapikredi.com.tr/']],
  ])('banka adresi taklit edilip %s alarm verir', async (_ad, body, hrefs) => {
    expect(await band('Yapı Kredi <bilgi@yapikredi.com.tr>', 'Kartınız', body, hrefs)).not.toBe('low');
  });

  it('Google adresi taklit edilip form sayfasına götürürse alarm verir', async () => {
    expect(await band('Google <no-reply@google.com>', 'Google hesabınız', 'Hesabınız kapatılacak, şifrenizi girin.', ['https://docs.google.com/forms/d/e/x/viewform'])).not.toBe('low');
  });
});

describe('zayıf işaretlerin toplanması', () => {
  const SALE = 'Hemen alışverişe başlayın, hediye fırsatını kaçırmayın! Bilgi: 0850 222 11 33. Son gün bugün!';
  it('kendi sitesine götüren doğrulanmış mağaza bülteni alarm vermez', async () => {
    expect(await band('Decathlon <bilgi@decathlon.com.tr>', 'Fırsat', SALE, ['http://www.decathlon.com.tr/a'], true)).toBe('low');
  });
  it('aynı metin doğrulanmamış gönderende başka siteye götürürse gevşetilmez', async () => {
    const v = await run('Decathlon <bilgi@hesap-merkezi7.com>', 'Fırsat', SALE, ['http://kazanc-merkezi8.com/a']);
    expect(v.report.riskScore).toBeGreaterThan(25);
  });
  it('kurumun şifre bildirimi alarm vermez, slack.com yazısı slackhq.com ile çelişmez', async () => {
    expect(await band('Spotify <no-reply@spotify.com>', 'New login', 'Was this you? If not, change your password.', ['http://www.spotify.com/a', 'https://play.google.com/store'])).toBe('low');
    const v = await analyzeMail(
      { from: 'Slack <a@slackhq.com>', subject: 'News', body: 'News', clientVerifiedSender: true, links: [{ text: 'slack.com', href: 'https://slackhq.com/a' }] },
      { ...DEFAULT_SETTINGS, usomLookup: false }
    );
    expect(v.displayBand).toBe('low');
  });
  it.each([
    'Şifrenizi bu e-postayı yanıtlayarak gönderin.',
    'Telefonunuza gelen doğrulama kodunu bize iletin.',
  ])('kurum adresi taklit edilip bilgi istenirse alarm sürer: %s', async (body) => {
    expect(await band('Garanti BBVA <bilgi@garantibbva.com.tr>', 'Hesabınız', body, ['https://www.garantibbva.com.tr/'])).not.toBe('low');
  });
  it('taklit gönderenle "bu numarayı arayın" tehdidi daha fazla gevşetilmez', async () => {
    const v = await run('Garanti BBVA <bilgi@garantibbva.com.tr>', 'Hesabınız', 'Hesabınız kapatılacaktır. Şifrenizi yenilemek için 0850 777 66 55 numarayı arayın.', ['https://www.garantibbva.com.tr/']);
    const weight = (id: string) => v.report.signals.find((s) => s.id === id)?.weight;
    expect(weight('lang.threat')).toBeGreaterThanOrEqual(0.17);
    expect(weight('lang.callback')).toBeGreaterThanOrEqual(0.14);
  });
  it('sözcük içine gizlenen görünmez karakter gevşetilmez', async () => {
    const v = await run('Mağaza <a@decathlon.com.tr>', 'Duyuru', 'Lütfen şif\u200brenizi yenileyin.', ['https://www.decathlon.com.tr/a'], true);
    expect(v.report.signals.find((s) => s.id === 'text.invisible_chars')?.weight).toBeGreaterThanOrEqual(0.3);
  });
});

describe('gevşetmenin kötüye kullanılması', () => {
  const MS = 'Microsoft <no-reply@microsoft.com>';
  const GOOGLE = 'Google <no-reply@google.com>';
  const BANK = 'Garanti BBVA <bilgi@garantibbva.com.tr>';
  const BANK_URL = 'https://www.garantibbva.com.tr/';
  const THREAT = 'Hesabınız kapatılacak, şifrenizi girin.';

  // Alan adı kurumun, ama sayfayı herkes hazırlayabilir. Tehdit bilerek yok:
  // işareti koruyan yalnız adres kuralı olsun.
  it.each([
    [MS, 'https://forms.office.com/r/abc'],
    [MS, 'https://forms.microsoft.com/r/abc'],
    [GOOGLE, 'https://groups.google.com/g/x'],
    ['Discord <noreply@discord.com>', 'https://discord.gg/x'],
  ])('%s herkese açık %s sayfasına götürürse alarm verir', async (from, href) => {
    expect(await band(from, 'Hesabınız', 'Şifrenizi girin.', [href])).not.toBe('low');
  });

  it('tehditle istenen şifre, bağlantı kuruma gitse de gevşetilmez', async () => {
    expect(await band(BANK, 'Hesabınız', THREAT, [BANK_URL, 'https://www.instagram.com/sahte7'])).not.toBe('low');
  });

  it.each([
    [BANK, 'Kredi kartı bilgilerinizi WhatsApp hattımıza yazınız: 0532 777 66 55', BANK_URL],
    [MS, 'Email us your password to keep your account.', 'https://microsoft.com/'],
    [MS, 'Respond to this message with your password and verification code.', 'https://microsoft.com/'],
  ])('%s adresi taklit edilip "%s" denirse alarm verir', async (from, body, href) => {
    expect(await band(from, 'Hesabınız', body, [href])).not.toBe('low');
  });

  it.each([
    ['instagram.com/hesap', 'https://facebook.com/x'],
    ['microsoft.com', 'https://x7.azure.com/x'],
    ['google.com', 'https://www.blogger.com/x7'],
  ])('%s yazıp %s adresine giden bağlantı aldatmadır', (text, href) => {
    expect(anchorMismatch({ text, href })).not.toBeNull();
  });

  it('bağlantısız "hesabınız kapatılacak, numarayı arayın" alarm verir', async () => {
    const body = 'Hesabınız kapatılacaktır. 0850 777 66 55 numarayı arayın.';
    expect(await band(BANK, 'Hesabınız', body, [])).not.toBe('low');
  });

  it.each(['Instagram telif ihlali', 'Instagram telif hakkı ihlali bildirimi'])('tanınmayan gönderenin "%s" konusu alarm verir', async (subject) => {
    expect(await band('Destek <a@ornek-destek7.com>', subject, 'İtiraz formunu doldurun.', ['https://ornek-destek7.com/a'], true)).not.toBe('low');
  });
  it('Instagram rehberi yaptırım bildirimi sayılmaz', async () => {
    expect(await band('Bülten <a@ornekbulten7.com>', "Instagram'da büyüme rehberi", 'Yeni yazımız yayında.', ['https://ornekbulten7.com/a'], true)).toBe('low');
  });
  it('tek başına duran Instagram imzası altbilgi sayılmaz', async () => {
    const v = await run('Destek <a@ornek-destek7.com>', 'Bildirim', 'Paylaşımınız telif hakkını ihlal ediyor. İtiraz edin.\nInstagram', ['https://ornek-destek7.com/a'], true);
    expect(v.report.signals.some((s) => s.id === 'official_source.mismatch')).toBe(true);
  });
});

describe('banka adına verilen telefon numarası', () => {
  const BANK = 'Garanti BBVA <bilgi@garantibbva.com.tr>';
  const URL_ = 'https://www.garantibbva.com.tr/';
  const phone = async (from: string, body: string, href = URL_, verified = false) =>
    (await run(from, 'İşlem', body, [href], verified)).report.signals.some((s) => s.id === 'official_source.phone');

  it.each([
    'İşlem size ait değilse 0850 777 66 55 numarayı hemen arayın.',
    'İşlem size ait değilse 08507776655 numarayı arayınız.',
    'Kartınızdan 4.500 TL çekildi. İptal için 0532 777 66 55 arayınız.',
    'Hesabınız kapatılacaktır. 0850 777 66 55 numarayı arayın.',
  ])('gerçek bağlantı ve taklit adresle bile alarm verir: %s', async (body) => {
    expect(await band(BANK, 'İşlem', body, [URL_])).not.toBe('low');
    expect(await band(BANK, 'İşlem', body, [URL_], true)).not.toBe('low');
  });
  it.each([
    [BANK, 'İşlem size ait değilse 444 0 333 numarayı arayın.'],
    ['Ziraat Bankası <a@ziraatbank.com.tr>', 'İşlem size ait değilse +90 850 220 00 00 numarayı arayın.'],
    ['Akbank <a@akbank.com>', 'İşlem size ait değilse 0 (850) 222 25 25 numarayı arayın.'],
  ])('%s kendi numarasını verirse işaret yok', async (from, body) => {
    expect(await phone(from, body)).toBe(false);
  });
  it('listede numarası olmayan bankada yalnız cep telefonu işarettir', async () => {
    const from = 'Fibabanka <a@fibabanka.com.tr>';
    const url = 'https://www.fibabanka.com.tr/';
    expect(await phone(from, 'İşlem size ait değilse 0850 777 66 55 numarayı arayın.', url)).toBe(false);
    expect(await phone(from, 'İşlem size ait değilse 0532 777 66 55 numarayı arayın.', url)).toBe(true);
  });
  it('itiraz ya da yaptırım yoksa kampanya numarası işaret değildir', async () => {
    expect(await phone(BANK, 'Etkinlik kaydı için 0212 777 66 55 numarayı arayın.')).toBe(false);
  });
});

describe('dolaylı istek ve davet', () => {
  const BANK = 'Garanti BBVA <bilgi@garantibbva.com.tr>';
  const URL_ = 'https://www.garantibbva.com.tr/';
  it.each(['Şifrenizi bu adrese gönderebilirsiniz.', 'Kimlik fotoğrafınızı ve şifrenizi e-posta ile bekliyoruz.'])('%s alarm verir', async (body) => {
    expect(await band(BANK, 'Hesabınız', body, [URL_])).not.toBe('low');
  });
  it('"göndermemenizi rica ederiz" uyarıdır', async () => {
    expect(await band(BANK, 'Güvenlik', 'Şifrenizi hiçbir adrese göndermemenizi rica ederiz.', [URL_])).toBe('low');
  });
  it('gerçek Google davetindeki form adresi gevşetmeyi kapatır', async () => {
    const body = 'x invited you to view a collection\nGo to form https://docs.google.com/forms/d/e/1/viewform';
    expect(await band('Google Notifications <notify-noreply@google.com>', 'x invited you', body, ['https://notifications.googleapis.com/email/redirect?t=A'])).not.toBe('low');
  });
});

describe('bülten bağlantıları', () => {
  const link = async (from: string, text: string, href: string) =>
    (await analyzeMail({ from, subject: 'Bülten', body: 'Bülten', clientVerifiedSender: true, links: [{ text, href }] }, { ...DEFAULT_SETTINGS, usomLookup: false })).displayBand;
  it('"Node.js" adres sayılmaz, Medium başka siteyi adıyla anabilir', async () => {
    expect(await link('Medium <noreply@medium.com>', 'Node.js', 'https://medium.com/a')).toBe('low');
    expect(await link('Coursera <a@coursera.org>', 'deeplearning.ai', 'https://www.coursera.org/a')).toBe('low');
  });
  it('belge adı gösterip başka siteye götüren bağlantı uyarılır', () => {
    expect(anchorMismatch({ text: 'VER-PROCESSO-184782.pdf', href: 'https://hesap-merkezi7.com/a' })).not.toBeNull();
    expect(anchorMismatch({ text: 'ayse.yilmazlar', href: 'https://www.instagram.com/a' })).toBeNull();
  });
  it('banka adresi gösterirse ya da gönderen başkasıysa uyarı sürer', async () => {
    expect(await link('Medium <noreply@medium.com>', 'garantibbva.com.tr', 'https://medium.com/a')).not.toBe('low');
    expect(await link('Destek <a@ornek7.com>', 'portal.ozelokul7.com', 'https://medium.com/a')).not.toBe('low');
  });
  it('"yanıtlamayınız" yanıt isteği değildir', async () => {
    const body = 'Hemen alışverişe başlayın, hediye fırsatını kaçırmayın! Bilgi: 0850 222 11 33. Son gün bugün! Bu mesajı yanıtlamayınız.';
    expect(await band('Decathlon <bilgi@decathlon.com.tr>', 'Fırsat', body, ['http://www.decathlon.com.tr/a'], true)).toBe('low');
  });
  it('kurumun uygulama bağlantısı taklit sayılmaz, başkası gönderirse sayılır', async () => {
    const hrefs = ['https://midas.onelink.me/a', 'https://midasmenkul.com/a'];
    expect(await band('Midas <bilgi@midasmenkul.com>', 'Bülten', 'Uygulamayı açın.', hrefs, true)).toBe('low');
    const v = await run('Destek <a@evrak-merkezi7.com>', 'Garanti BBVA', 'Garanti BBVA hesabınızı doğrulayın.', ['https://garanti.onelink.me/a'], true);
    expect(v.displayBand).not.toBe('low');
  });
});
