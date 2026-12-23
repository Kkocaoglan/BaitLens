// Bağlantı hedefi ve gönderen güveni üzerinden atlatma denemeleri. Her açığın
// yanında alarm vermemesi gereken meşru bir örnek vardır.
import { describe, expect, it } from 'vitest';
import { analyzeMail, unwrapLink } from '@/extension/src/engine';
import type { MailInput } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';

const run = (mail: MailInput) => analyzeMail(mail, { ...DEFAULT_SETTINGS, usomLookup: false });
const BAD = 'https://garantibbva-giris.xyz/dogrula';
const e = encodeURIComponent;
const link = (href: string, text = 'Devam') => [{ href, text }];

describe('resmi olmayan adreste kurum adı', () => {
  it.each([BAD, 'https://ptt-kargo-takip.com/x'])('tıklama durdurulur: %s', async (href) => {
    expect((await run({ body: 'Belgeniz hazır.', links: link(href) })).links[0].risk).toBe('danger');
  });

  it.each(['https://www.garantibbva.com.tr/kampanyalar', 'https://gonderitakip.ptt.gov.tr/'])(
    'resmi adres serbesttir: %s',
    async (href) => {
      expect((await run({ body: 'Belgeniz hazır.', links: link(href) })).links[0].risk).toBe('none');
    }
  );
});

describe('şüpheli e-postada tıklama', () => {
  const body = 'Hesabınız bloke edilecek ve icra işlemi başlatılacaktır, hemen başvurun.';
  const first = async (href: string, text = body, trustedDomains: string[] = []) =>
    (await analyzeMail({ body: text, links: link(href) }, { ...DEFAULT_SETTINGS, usomLookup: false, trustedDomains })).links[0];

  it('resmi olmayan bağlantı durdurulur, resmi olan ve güvenilen durdurulmaz', async () => {
    expect(await first('https://haber-merkezi7.com/x')).toMatchObject({ risk: 'caution', stop: true });
    expect((await first('https://www.turkiye.gov.tr/')).stop).toBe(false);
    expect((await first('https://haber-merkezi7.com/x', body, ['haber-merkezi7.com'])).stop).toBe(false);
  });

  it('şüpheli olmayan e-postada "dikkat" yalnız işaretlenir', async () => {
    for (const [from, shown] of [
      ['Trendyol <bulten@trendyol.com>', 'www.trendyol.com'],
      ['Örnek Mağaza <bulten@ornekmagaza7.com>', 'www.ornekmagaza7.com'],
    ]) {
      const v = await run({ from, body: `Haberler: ${shown}`, links: link('https://x.list-manage.com/c?u=1', shown) });
      expect(v.links[0]).toMatchObject({ risk: 'caution', stop: false });
    }
  });
});

describe('yönlendirme arkasına saklanan adres', () => {
  it.each([
    `https://www.google.com.tr/url?q=${e(BAD)}`,
    `https://www.google.com/url?q=${e(`https://eur01.safelinks.protection.outlook.com/?url=${e(BAD)}`)}`,
    `https://eur01.safelinks.protection.outlook.com/?url=${e(`https://www.google.com/url?q=${e(BAD)}`)}`,
    `https://l.facebook.com/l.php?u=${e(BAD)}&h=x`,
    `https://www.youtube.com/redirect?event=x&q=${e(BAD)}`,
    'https://www.google.com/amp/s/garantibbva-giris.xyz/dogrula',
  ])('gerçek hedef incelenir: %s', async (href) => {
    expect(unwrapLink(href)).toBe(BAD);
    expect((await run({ body: 'Belgeniz hazır.', links: link(href) })).links[0].risk).toBe('danger');
  });

  it.each([
    // Başkasının alan adı: "hedef" diye resmi adres gösterip kendini gizleyemez.
    `https://google.evil7.com/url?q=${e('https://www.turkiye.gov.tr/')}`,
    `https://google.xyz/url?q=${e('https://www.turkiye.gov.tr/')}`,
    'https://www.google.com/search?q=https://ornek.com',
  ])('yönlendirici olmayan adres açılmaz: %s', (href) => {
    expect(new URL(unwrapLink(href)).hostname).toBe(new URL(href).hostname);
  });

  it('kendine dönen sarmalayıcı sonsuz döngüye girmez', () => {
    let href = BAD;
    for (let i = 0; i < 20; i++) href = `https://www.google.com/url?q=${e(href)}`;
    expect(unwrapLink(href)).toContain('google.com');
  });
});

describe('gönderene fazla güven', () => {
  const claim = 'Garanti BBVA hesabınız askıya alındı. Kapanmaması için hemen bilgilerinizi doğrulayın.';
  const own = link('https://haber-merkezi7.com/x', 'Doğrula');

  it.each(['Garanti BBVA', 'Garanti BBVA Müşteri Hizmetleri', 'GARANTİ BBVA A.Ş.'])(
    '"abonelikten çık" bağlantısı kurum kimliği yerine geçmez: %s',
    async (name) => {
      const v = await run({ from: `${name} <bilgi@haber-merkezi7.com>`, clientVerifiedSender: true, body: claim, links: own });
      expect(v.report.band).toBe('high');
      expect(v.links[0].risk).toBe('danger');
    }
  );

  it('bağlantısız e-postada gönderen tutarlı sayılmaz', async () => {
    const body = 'Hesabınız bloke edilecek ve icra işlemi başlatılacaktır. Mağdur olmamak için hemen bizi arayın: 0850 111 22 33';
    const v = await run({ from: 'Destek <a@haber-merkezi7.com>', body, links: [] });
    expect(v.report.band).not.toBe('low');
    expect(v.report.signals.map((s) => s.id)).not.toContain('email.consistent_sender');
  });

  it('ortak platforma giden bağlantı göndereni tutarlı yapmaz', async () => {
    const v = await run({ from: 'Destek <a@haber-merkezi7.com>', body: 'Formu doldurun.', links: link('https://forms.gle/abc') });
    expect(v.report.signals.map((s) => s.id)).not.toContain('email.consistent_sender');
  });

  const padding = 'Merhaba, sizlere daha iyi hizmet verebilmek için çalışmalarımız sürüyor. '.repeat(8);

  it('öne konan uzun metin kurum iddiasını gizlemez', async () => {
    const v = await run({
      from: 'Bilgi <a@haber-merkezi7.com>',
      body: `${padding}Garanti BBVA kartınız için yeni bir belge var, belgeyi açın.`,
      links: own,
    });
    expect(v.report.band).not.toBe('low');
  });

  it('alışveriş bültenindeki kart kampanyası iddia sayılmaz', async () => {
    const v = await run({
      from: 'Örnek Mağaza <bulten@ornekmagaza7.com>',
      body: `${padding}Garanti BBVA kartınıza özel 9 taksit fırsatı sizi bekliyor.`,
      links: link('https://www.ornekmagaza7.com/kampanya'),
    });
    expect(v.report.band).toBe('low');
    expect(v.links[0].risk).toBe('none');
  });

  it('takip servisi arkasındaki banka adresi, gönderen banka değilse aldatmadır', async () => {
    const links = link('https://u1.ct.sendgrid.net/ls/click?upn=x', 'www.garantibbva.com.tr');
    const body = 'Belgeniz hazır.';
    const fake = await run({ from: 'Bilgi <a@haber-merkezi7.com>', body, links });
    expect(fake.links[0].risk).toBe('danger');
    const real = await run({ from: 'Garanti BBVA <bilgi@garantibbva.com.tr>', body, links });
    expect(real.links[0].risk).toBe('caution');
  });
});

describe('yapılamayan kontroller', () => {
  it('yalnız görselli ve göndereni okunamayan e-posta hata vermez, not düşer', async () => {
    const v = await run({ body: '', links: [], imageOnly: true });
    expect(v.notes.some((n) => n.includes('görsel'))).toBe(true);
  });

  it('USOM yanıt vermezse not düşer; ayar kapalıysa düşmez', async () => {
    const usom = async () => ({ checked: false, listed: false, entries: [] });
    const mail = { body: 'Belgeniz hazır.', links: link('https://haber-merkezi7.com/x') };
    expect((await analyzeMail(mail, DEFAULT_SETTINGS, { usom })).notes.join()).toContain('USOM');
    expect((await run(mail)).notes).toEqual([]);
  });
});
