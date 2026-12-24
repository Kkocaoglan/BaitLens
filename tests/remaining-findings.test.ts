// 24.12.2026 incelemesinden kalanlar. Her yumuşatmanın yanında onu kötüye kullanan örnek vardır.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { analyzeMail } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';
import { guardedLookup, pinnedFetchOptions } from '@/lib/analyzers/redirect';
import { looksGenerated } from '@/lib/analyzers/senderInfra';
import { redactUrl } from '@/lib/privacy/minimize';

const run = (from: string, subject: string, body: string, href: string | null, verified = false) =>
  analyzeMail(
    { from, subject, body, clientVerifiedSender: verified, links: href ? [{ href, text: 'Aç' }] : [] },
    { ...DEFAULT_SETTINGS, usomLookup: false }
  );

describe('kurum adına işe alım platformu', () => {
  const FROM = 'Fibabanka <fibabanka@mail.gethirex.com>';
  const LINK = 'https://app.gethirex.com/f/1';
  it('"yüksek" değil "şüpheli" der, tıklamayı yine durdurur', async () => {
    const v = await run(FROM, 'Başvurunuz', 'Fibabanka yetenek programı başvurunuzun ilk aşamasını geçtiniz.', LINK);
    expect(v.displayBand).toBe('suspicious');
    expect(v.links[0].stop).toBe(true);
    expect(v.report.signals.map((s) => s.title)).toContain('Kurum adına bir işe alım platformundan gönderilmiş');
  });
  it.each([
    ['şifre isterse', 'Başvurunuz için internet şubesi şifrenizi girin.', LINK],
    ['kart isterse', 'Başvurunuz için kart numaranızı girin.', LINK],
    ['başka siteye götürürse', 'Başvurunuzun ilk aşamasını geçtiniz.', 'https://fibabanka-aday7.com/a'],
    ['konu başvuru değilse', 'Hesabınızı kontrol edin.', LINK],
  ])('%s yumuşatılmaz', async (_ad, body, href) => {
    expect((await run(FROM, 'Fibabanka', body, href)).displayBand).toBe('high');
  });
});

describe('mağazanın kargo bildirimi', () => {
  const SHOP = 'Defne Butik <siparis@defne-butik7.com>';
  const OWN = 'https://defne-butik7.com/siparis/12';
  it.each(['Siparişiniz Yurtiçi Kargo ile gönderildi.', 'Siparişiniz Aras Kargo firmasına teslim edildi.'])('uyarı vermez: %s', async (body) => {
    expect((await run(SHOP, 'Siparişiniz', body, OWN)).displayBand).toBe('low');
  });
  it.each([
    ['ücret isterse', SHOP, 'Siparişiniz Yurtiçi Kargo ile gönderildi. Teslimat için 29 TL ödeme yapın.', OWN],
    ['bilgi doğrulatırsa', SHOP, 'Siparişiniz Yurtiçi Kargo ile gönderildi. Adresinizi doğrulayın.', OWN],
    ['gönderen kargo gibi davranırsa', 'Kargo Takip <a@teslimat-takip7.com>', 'Siparişiniz Yurtiçi Kargo ile gönderildi.', 'https://teslimat-takip7.com/a'],
    ['yabancı siteye götürürse', SHOP, 'Siparişiniz Yurtiçi Kargo ile gönderildi.', 'https://takip-sorgu7.com/a'],
  ])('%s uyarır', async (_ad, from, body, href) => {
    expect((await run(from, 'Siparişiniz', body, href)).displayBand).not.toBe('low');
  });
});

describe('CVV ve IBAN: anma ile istek', () => {
  const calm = (body: string) => run('Aya Ders <bilgi@aya-ders7.com>', 'Not', body, 'https://aya-ders7.com/a');
  it.each([
    'Ders konusu: CVV. Bu hafta ödeme verilerinin korunmasını konuşacağız.',
    'Dekonttaki IBAN bilgisi arşiv amaçlıdır. Sezon programını arkadaşlarınızla paylaşabilirsiniz.',
  ])('anma uyarı vermez: %s', async (body) => expect((await calm(body)).displayBand).toBe('low'));
  it.each([
    "Kart no, son kullanma ve CVV'nizi yazın.",
    'CVV kodunuzu iletin.',
    'İşlem için CVV lazım.',
    'IBAN aşağıda.\nTR330006100519786457841326\nTutarı bugün gönderin.',
    'Tutarı bugün gönderin.\n\nIBAN: TR330006100519786457841326',
  ])('istek uyarır: %s', async (body) => expect((await calm(body)).displayBand).not.toBe('low'));
});

describe('kurum adı vermeyen hesap tuzağı', () => {
  const LINK = 'https://mail-yonetim7.net/a';
  const FROM = 'Destek <a@mail-yonetim7.net>';
  it.each([
    'Posta kutunuz %98 dolu, iletiler geri çevrilecek. Kotayı artırmak için devam edin.',
    'Sözleşme belgesini görüntülemek için e-posta hesabınızla giriş yapın.',
    'You have a new voice message. Listen by signing in with your work email.',
    'Paketiniz dağıtıma çıkarılamadı, adresiniz eksik. Adresinizi tamamlayın.',
  ])('uyarır: %s', async (body) => {
    const v = await run(FROM, 'Bildirim', body, LINK);
    expect(v.report.signals.map((s) => s.id)).toContain('lang.account_lure');
    expect(v.links[0].stop).toBe(true);
  });
  it.each([
    ['yalnız bahane', 'Posta kutunuz dolu, eski iletileri silebilirsiniz.', LINK],
    ['yalnız giriş', 'Yeni belge eklendi, panele giriş yapabilirsiniz.', LINK],
    ['bağlantısız', 'Posta kutunuz dolu, hesabınıza giriş yapıp temizleyin.', null],
  ])('%s yetmez', async (_ad, body, href) => {
    expect((await run(FROM, 'Bildirim', body, href)).report.signals.map((s) => s.id)).not.toContain('lang.account_lure');
  });
});

describe('rastgele üretilmiş gönderen alanı', () => {
  it.each(['v8p9vuznztnykepjjrer10v9phm1.com', 'a.b.c.d.e.ornek7.shop', '𝗼𝗿𝗻𝗲𝗸.com', 'myxnjfostgkrlpq.com'])('tanınır: %s', (host) => expect(looksGenerated(host)).toBe(true));
  it.each(['garantibbva.com.tr', 'e-flypgs.com', 'mail.gethirex.com', 'a1b2c3d4e5f6g7.amazonses.com', '365scores.com', 'x.com', 'btk.gov.tr', 'xn--trkiye-3ya.com', 'schwarzkopf.com', 'n11.com'])(
    'gerçek alan etkilenmez: %s',
    (host) => expect(looksGenerated(host)).toBe(false)
  );
});

describe('geçmişte kalan adres', () => {
  it.each(['davet/ab12cd34-abcd-4def-8aba-ef78ab90cd12', 'davet-ab12cd34ef'])('kişisel anahtar silinir: %s', (path) => {
    expect(redactUrl(`https://okul7.com/${path}`)).toBe('https://okul7.com/');
  });
  it('ürün adı kalır', () => expect(redactUrl('https://magaza7.com/iphone-15-pro-256gb')).toBe('https://magaza7.com/iphone-15-pro-256gb'));
});

describe('sunucunun açtığı bağlantı', () => {
  it('iç ağa çözülen ad, denetimden sonra değişse de açılmaz', async () => {
    let hits = 0;
    const server = http.createServer((_req, res) => { hits += 1; res.end('iç'); });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const url = `http://localhost:${(server.address() as AddressInfo).port}/`;
    try {
      await expect(fetch(url, pinnedFetchOptions())).rejects.toThrow();
      expect(hits).toBe(0);
      expect(await (await fetch(url)).text()).toBe('iç');
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
  it('sorgu hatası da bağlantıyı engeller', async () => {
    const err = await new Promise((resolve) => guardedLookup('localhost', { all: true }, (e) => resolve(e)));
    expect(err).toBeInstanceOf(Error);
  });
});
