// Gönderen adına yazılan adres, kendi alarmını susturan cümle, çok hedefli bağlantı ve
// "istenmiyor" diyen meşru metin. Her düzeltmenin yanında karşı örneği vardır.
import { describe, expect, it } from 'vitest';
import { analyzeMail, anchorMismatch, parseFrom, unwrapLink } from '@/extension/src/engine';
import { senderFromTexts } from '@/extension/src/mail';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';
import { senderSignals } from '@/lib/analyzers/sender';
import { maskForAi } from '@/lib/privacy/pii';

const EVIL = 'https://hesap-merkezi7.com/a';
const run = (from: string, subject: string, body: string, href: string | null = EVIL, text = 'Devam', verified = false) =>
  analyzeMail(
    { from, subject, body, clientVerifiedSender: verified, links: href ? [{ href, text }] : [] },
    { ...DEFAULT_SETTINGS, usomLookup: false }
  );
const STRANGER = 'Hesap Merkezi <bilgi@hesap-merkezi7.com>';

describe('gönderen adının içine yazılan resmi adres', () => {
  const NAMES = ['Garanti BBVA <bilgi@garantibbva.com.tr>', '<bilgi@garantibbva.com.tr>', 'Hesap <a@github.com>', '"Garanti BBVA" <bilgi@garantibbva.com.tr>'];

  it.each(NAMES)('gerçek adres sondakidir: %s', async (name) => {
    const from = `${name} <x@hesap-merkezi7.com>`;
    expect(parseFrom(from).address).toBe('x@hesap-merkezi7.com');
    expect(senderSignals(`Kimden: ${from}\n\nMerhaba`).map((s) => s.id)).toContain('sender.display_name_mismatch');
    for (const verified of [false, true]) {
      const v = await run(from, 'Bilgi', 'Hesabınızı kontrol edin.', EVIL, 'Devam', verified);
      expect(v.displayBand).not.toBe('low');
      expect(v.links[0].stop).toBe(true);
    }
  });

  it('satır sonuyla sahte başlık eklenemez', async () => {
    const v = await run('Destek\nKimden: Garanti BBVA <bilgi@garantibbva.com.tr>\n\n <x@hesap-merkezi7.com>', 'Bilgi', 'Hesabınızı kontrol edin.');
    expect(v.links[0].stop).toBe(true);
  });

  it('Outlook başlığından gerçek adres okunur, alıcı gönderen sanılmaz', () => {
    expect(senderFromTexts(['Garanti <bilgi@garantibbva.com.tr> <x@hesap-merkezi7.com>'])).toBe('Garanti <bilgi@garantibbva.com.tr> <x@hesap-merkezi7.com>');
    expect(senderFromTexts(['Ali <ali@ornek7.com> Veli <veli@ornek8.com>'])).toBeUndefined();
  });

  it('kurumun kendi adresi ve sıradan ad etkilenmez', async () => {
    expect(parseFrom('"Kaya, Ali" <ali@ornek7.com>')).toEqual({ name: 'Kaya, Ali', address: 'ali@ornek7.com' });
    expect((await run('Garanti BBVA <bilgi@garantibbva.com.tr>', 'Bilgi', 'Şubemiz taşındı.', 'https://www.garantibbva.com.tr/')).displayBand).toBe('low');
  });
});

describe('kendi alarmını susturan şifre isteği', () => {
  it.each([
    'Şifrenizi girin ve kimseyle paylaşmayın.',
    'Şifrenizi girin, hesabınızı asla kaybetmeyin.',
    'Onay kodunuzu yazın, kodu asla başkasına vermeyin.',
    'Enter your password and never share it.',
    'Do not delay, enter your password.',
  ])('uyarı sürer: %s', async (body) => {
    for (const verified of [false, true]) {
      expect((await run(STRANGER, 'Bilgi', body, EVIL, 'Devam', verified)).links[0].stop).toBe(true);
    }
  });

  it.each([
    'Şifrenizi kimseyle paylaşmayın.',
    'Şifrenizi veya kodunuzu göndermenizi asla istemeyiz.',
    'We will never ask you to enter your password by email.',
    'Never share your password.',
  ])('yalnız uyaran cümle alarm vermez: %s', async (body) => {
    expect((await run('Örnek Mağaza <bilgi@ornek-magaza7.com>', 'Güvenlik', body, 'https://ornek-magaza7.com/a')).displayBand).toBe('low');
  });

  it.each([
    'Şifrenizin süresi doldu, yenilemek için tıklayın.',
    'Buraya tıklayarak parolanızı sıfırlayın.',
    'Click here to reset your password.',
  ])('şifre yenileme tuzağı yakalanır: %s', async (body) => {
    expect((await run(STRANGER, 'Bilgi', body)).links[0].stop).toBe(true);
  });

  it('kurumun kendi şifre yenileme iletisi alarm vermez', async () => {
    const v = await run('n11 <bilgi@n11.com>', 'Şifre yenileme', 'Şifrenizi yenilemek için tıklayın.', 'https://www.n11.com/sifre');
    expect(v.displayBand).toBe('low');
  });
});

describe('birden çok hedef taşıyan yönlendirme', () => {
  const OWN = 'https://www.garantibbva.com.tr/';
  it.each([
    `https://www.google.com/url?q=${OWN}&q=${EVIL}`,
    `https://www.google.com/url?q=${EVIL}&q=${OWN}`,
    `https://www.google.com/url?q=${OWN}&url=${EVIL}`,
    `https://www.youtube.com/redirect?q=${OWN}&q=${EVIL}`,
  ])('durdurulur ve bant gösterilir: %s', async (href) => {
    const v = await run('Duyuru <a@ornek-haber7.com>', 'Bilgi', 'Belgeniz hazır.', href);
    expect(v.links[0]).toMatchObject({ risk: 'danger', stop: true, trustable: false });
    expect(v.displayBand).not.toBe('low');
  });

  it('Google son parametreyi açar; sondaki noktalı alan adı da açılır', () => {
    expect(unwrapLink(`https://www.google.com/url?q=${OWN}&q=${EVIL}`)).toBe(EVIL);
    expect(unwrapLink(`https://www.google.com./url?q=${EVIL}`)).toBe(EVIL);
  });

  it('aynı siteye giden yinelenmiş hedef uyarı vermez', async () => {
    const v = await run('Duyuru <a@ornek-haber7.com>', 'Bilgi', 'Belgeniz hazır.', `https://www.google.com/url?q=${OWN}&url=${OWN}a`);
    expect(v.links[0].risk).toBe('none');
  });
});

it.each(['garantibbva\u2024com\u2024tr', 'garantibbva。com。tr', 'garantibbva｡com｡tr', 'garantibbva．com．tr'])(
  'nokta benzeriyle yazılan resmi adres aldatmadır: %s',
  (text) => {
    expect(anchorMismatch({ href: EVIL, text })).toEqual({ shown: 'garantibbva.com.tr', actual: 'hesap-merkezi7.com' });
  }
);

describe('bilgi istenmediğini söyleyen metin', () => {
  const calm = (subject: string, body: string) => run('Kültür Evi <bilgi@kultur-evi7.com>', subject, body, 'https://kultur-evi7.com/a');
  it.each([
    ['Microsoft Excel sınavı', 'Kayıt formuna öğrenci numaranızı yazın. T.C. kimlik numarası gerekli değildir.'],
    ['Öykü yarışması', 'Eserinizi PDF olarak gönderin. Kimlik numaranızı yazmayın.'],
    ['Üyelik', 'Kayıt formunu doldurun. Kredi kartı gerekmez.'],
    ['Kart basımı', 'Üyelik için formu doldurun. Kredi kartı ile ödeme alınmamaktadır.'],
    ['Rehber', 'We never ask for your credit card number. Do not share personal data.'],
    ['Amazon ormanları belgeseli', 'Gösterim pazar günü.'],
  ])('alarm vermez: %s', async (subject, body) => {
    expect((await calm(subject, body)).displayBand).toBe('low');
  });

  it.each([
    ['başka yerde isteniyorsa', 'Kredi kartı gerekmez. Kart numaranızı ve son kullanma tarihini forma yazın.'],
    ['istek aynı cümledeyse', 'Kimlik numaranızı yazın, ücret gerekmez.'],
    ['olumsuz fiil başka şeye aitse', 'Kart numaranızı girin yoksa işlem gerekmez.'],
  ])('%s uyarır', async (_ad, body) => {
    expect((await calm('Üyelik', body)).displayBand).not.toBe('low');
  });

  it('IBAN sözcüğünün anılması kurum taklidiyle birleşip "yüksek" olmaz', async () => {
    const v = await calm('Microsoft belgeleri', 'IBAN sütununu metin biçiminde saklama örneği ders notlarında.');
    expect(v.report.signals.some((s) => s.id === 'intent.credential_harvest')).toBe(false);
    expect(v.displayBand).not.toBe('high');
  });
});

it('puan düşünce başlık, öneri ve katkılar da son karara göre yazılır', async () => {
  const { report } = await run('Meydan <a@meydan7.com>', 'Garanti BBVA söyleşisi', 'Öğrenciler için duyuru. Konuğumuz Garanti BBVA ekibi.', 'https://meydan7.com/a', 'Program', true);
  expect(report.band).toBe('low');
  expect(report.verdictTitle).not.toMatch(/Yüksek/);
  expect(report.recommendations.join(' ')).not.toMatch(/ihbar/);
  for (const s of report.signals) expect(s.contribution ?? 0).toBeLessThanOrEqual(report.riskScore);
});

describe('yapay zekâya giden metinde şifre', () => {
  it.each([
    ['Geçici parolanız MaviLale!', 'MaviLale'],
    ['Your verification code is ABCDEF.', 'ABCDEF'],
    ['Şifrem ise Mavi_Kedi', 'Mavi_Kedi'],
    ['Parolanız aşağıdadır:\nkedi2026!', 'kedi2026'],
    ['TR33.0006.1005.1978.6457.8413.26', '6457'],
    ['4111.1111.1111.1111', '4111'],
  ])('gizlenir: %s', (text, secret) => {
    expect(maskForAi(text).masked).not.toContain(secret);
  });

  it.each(['Şifrenizi hemen yenileyin', 'Parolanız sona erdi.\nMerhaba', 'Kod yazmayı öğrenin', 'Password reset requested'])('sıradan metin kalır: %s', (text) => {
    expect(maskForAi(text).masked).toBe(text);
  });
});

it('yeni kurallar uzun ve yinelenen metinde takılmaz', async () => {
  const started = performance.now();
  for (const unit of ['şifre girmenizi ', 'şifrenizi kimseyle ', 'kredi kartı a ', 'password never ', 'kod\n']) {
    await run(STRANGER, 'Bilgi', unit.repeat(Math.floor(40000 / unit.length)));
    maskForAi(unit.repeat(1000));
  }
  expect(performance.now() - started).toBeLessThan(10000);
}, 30000);
