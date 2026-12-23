// Dilden bağımsız gönderen işaretleri ve kodun iletide verildiği e-postalar.
import { describe, expect, it } from 'vitest';
import { analyzeMail } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';
import { senderHostOf } from '@/lib/analyzers/senderInfra';

const run = (from: string, body: string, hrefs: string[] = [], subject = 'Bilgi', verified = false) =>
  analyzeMail(
    { from, subject, body, clientVerifiedSender: verified, links: hrefs.map((href) => ({ text: 'Aç', href })) },
    { ...DEFAULT_SETTINGS, usomLookup: false }
  );
const ids = async (...args: Parameters<typeof run>) => (await run(...args)).report.signals.filter((s) => s.weight > 0).map((s) => s.id);
const band = async (...args: Parameters<typeof run>) => (await run(...args)).displayBand;

describe('atılabilir gönderen altyapısı', () => {
  it.each([
    ['onmicrosoft → başka site', 'VIP <riley@plikhockey04.onmicrosoft.com>', 'https://ornek-odul7.com/a'],
    ['firebaseapp → başka site', 'Zahlung <noreply@jam10-2b7e7.firebaseapp.com>', 'https://ornek-odul7.com/a'],
    ['var olmayan uzantı', 'Correios <no-reply@correios344>', 'https://ornek-odul7.com/a'],
    ['ham bulut adresi', 'Entrega <a@ornek-entrega7.com>', 'https://function-8-1062496865.us-central1.run.app/'],
  ])('%s: alarm verir ama tek başına yüksek risk demez', async (_ad, from, href) => {
    expect(await band(from, 'Bitte bestätigen.', [href])).toBe('suspicious');
  });

  it('görünen ada yazılan gerçek adres gönderen sanılmaz', () => {
    expect(senderHostOf('Kimden: destek@garantibbva.com.tr <a@x.onmicrosoft.com>\n\nMerhaba')).toBe('x.onmicrosoft.com');
  });

  it.each([
    ['Firebase şifre sıfırlaması kendi projesine gider', 'Uygulama <noreply@ornek-app7.firebaseapp.com>', ['https://ornek-app7.firebaseapp.com/__/auth/action?mode=resetPassword']],
    ['küçük işletme Microsoft formuna yönlendirir', 'Okul <bilgi@ornekokul7.onmicrosoft.com>', ['https://forms.office.com/r/abc']],
    ['bağlantısız iş yazışması', 'Ayşe <ayse@ornekfirma7.onmicrosoft.com>', []],
    ['iç ağ adresi', 'Yazıcı <tarayici@ofis.local>', []],
    ['bulut bağlantısı tek hedef değil', 'Mağaza <a@ornekmagaza7.com>', ['https://ornekmagaza7.com/a', 'https://d111111abcdef8.cloudfront.net/katalog.pdf']],
  ])('%s: işaret yok', async (_ad, from, hrefs) => {
    const found = await ids(from, 'Merhaba, bilginize.', hrefs);
    expect(found.filter((id) => ['sender.invalid_domain', 'sender.throwaway_host', 'domain.raw_cloud_host'].includes(id))).toEqual([]);
  });

  it('göndereni okunamayan e-posta suçlanmaz', async () => {
    const v = await analyzeMail({ body: 'Merhaba', links: [], senderUnreadable: true }, { ...DEFAULT_SETTINGS, usomLookup: false });
    expect(v.report.signals.some((s) => s.id === 'sender.invalid_domain')).toBe(false);
  });
});

describe('kod iletide veriliyor', () => {
  const FROM = 'Oyun <no-reply@ornekoyun7.com>';
  const OWN = ['https://ornekoyun7.com/yardim'];
  it.each(['Your verification code is 482913.', 'Doğrulama kodunuz:\n482 913', 'Your security code\n\n482913\n\nDo not share it.'])('%j alarm vermez', async (body) => {
    expect(await band(FROM, body, OWN)).toBe('low');
  });
  it.each([
    ['kodu geri ister', 'Your verification code is 482913. Reply with the code you received.', OWN],
    ['başka siteye götürür', 'Your verification code is 482913. Enter it here.', ['https://hesap-merkezi7.com/a']],
    ['kod yok, kod istenir', 'Enter your verification code to keep your account.', OWN],
  ])('%s: alarm sürer', async (_ad, body, hrefs) => {
    expect(await band(FROM, body, hrefs)).not.toBe('low');
  });
});
