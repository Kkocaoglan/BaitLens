// Şantaj (lib/analyzers/sextortion.ts) ve "yanlışlıkla sana kod gönderdim"
// kalıbı. Her riskli grubun yanında aynı sözcükleri taşıyan meşru örnekler vardır.
import { describe, expect, it } from 'vitest';
import { analyze } from '@/lib/pipeline';

const report = (text: string) =>
  analyze(
    { text, options: { aiEnabled: false, followRedirects: false } },
    { usomLookup: false, domainAgeLookup: false, certLookup: false, pageInspection: false }
  );
const has = async (text: string, id: string) => (await report(text)).signals.some((s) => s.id === id && s.weight >= 0.4);

describe('lang.sextortion', () => {
  it.each([
    'Bilgisayarını hackledim ve kameranı kaydettim. 48 saat içinde 0,1 bitcoin göndermezsen videoyu herkese yollarım.',
    'Telefonuna casus yazılım yükledim, mahrem görüntülerin elimde. 10.000 TL gönder yoksa rehberindeki herkese gönderirim.',
    'Fotoğraflarını ailene gönderirim, 5.000 TL ödemezsen olacaklardan sen sorumlusun.',
    'I am a hacker who cracked your devices. My malware turned on your webcam. Pay me 500 euro in bitcoin.',
    'I recorded a video of you visiting a porn site. If you do not pay $900 in bitcoin I will send it to all your contacts.',
    'Ι hαcked yοur cοmputer αnd my mаlware recοrded yοu. Send bіtcoin.',
    'Í hácked yōur cōmputer ànd í wíll sénd thé vídeo tō yōur fríends.',
  ])('yakalar: %s', async (text) => {
    expect(await has(text, 'lang.sextortion')).toBe(true);
    expect((await report(text)).band).not.toBe('low');
  });

  it.each([
    'Dolandırıcılar "bilgisayarını hackledim, bitcoin gönder" diye e-posta atıyor. İtibar etmeyin.',
    'Hesabınıza yeni bir cihazdan giriş yapıldı. Bu siz değilseniz şifrenizi değiştirin.',
    'Mezuniyet videonu çektim, akşam ailene gönderirim.',
    'Bilgisayarına antivirüs kurdum, ücreti 500 TL.',
    'Özel fotoğraf çekimi 2.500 TL, kayıt için bizi arayın.',
    'I recorded a video of your graduation and will share it with your family.',
    'I removed a virus from your laptop, the invoice is $50.',
    'My virus scan finished, I will send the screenshots to our colleagues.',
    'We detected malware on your computer and blocked it. No action is needed.',
    'Your webinar recording is ready. Share the video with your colleagues.',
    'Bitcoin bugün yükseldi, para yatırmadan önce araştırma yapın.',
  ])('susar: %s', async (text) => {
    expect(await has(text, 'lang.sextortion')).toBe(false);
  });
});

describe('yanlışlıkla gönderilen kod', () => {
  it.each([
    'Merhaba, yanlışlıkla senin numaranı yazdım, sana bir kod geldi. Kodu bana iletebilir misin?',
    'Selam, WhatsApp kodum yanlışlıkla sana gitti, kodu bana atsana',
    'Telefonuna gelen kodu bana yollayabilir misin acil',
    'Hi, I sent you a code by mistake, can you send it to me?',
  ])('yakalar: %s', async (text) => {
    expect(await has(text, 'sensitive.otp')).toBe(true);
    expect((await report(text)).band).not.toBe('low');
  });

  it.each([
    'Proje kodunu GitHub üzerinden gönderebilir misin?',
    'İndirim kodunu bana gönderebilir misin?',
    'Yanlışlıkla sana mesaj attım, kusura bakma.',
    'Doğrulama kodunuz 482913. Bu kodu kimseyle paylaşmayın.',
    'Size gelen kodu kimseye göndermeyin, bankamız kodunuzu asla istemez.',
    'I sent you the wrong file by mistake, please delete it.',
  ])('susar: %s', async (text) => {
    expect(await has(text, 'sensitive.otp')).toBe(false);
  });
});
