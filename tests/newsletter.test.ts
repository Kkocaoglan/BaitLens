// Gerçek kutudan ilk yanlış alarmlar (22.12.2026) ve gevşetmenin serbest
// bırakmaması gereken saldırılar. Kişisel içerik yoktur; metinler kısaltıldı.
import { describe, expect, it } from 'vitest';
import { analyzeMail } from '@/extension/src/engine';
import type { MailInput } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';

const run = (from: string, body: string, text: string, href: string, verified = true) =>
  analyzeMail(
    { from, body, links: [{ text, href }], clientVerifiedSender: verified } satisfies MailInput,
    { ...DEFAULT_SETTINGS, usomLookup: false }
  );
const PAD = '\u200c ';
const EVIL = 'https://evrak-merkezi7.com/a';

describe('kurumun kendi sitesine giden bağlantı', () => {
  it('doğrulanmış THY e-postası kendi sitesine gidince durdurulmaz', async () => {
    const v = await run('Miles&Smiles <a@milesandsmiles.turkishairlines.com>', 'Mil kampanyası', 'milesandsmiles.com', 'https://www.turkishairlines.com/x');
    expect(v.displayBand).toBe('low');
    expect(v.links[0].stop).toBe(false);
  });

  it.each([
    ['gönderen doğrulanmamış', 'a@turkishairlines.com', 'milesandsmiles.com', 'https://www.turkishairlines.com/x', false],
    ['başka siteye gidiyor', 'a@turkishairlines.com', 'milesandsmiles.com', EVIL, true],
    ['metin bir bankayı gösteriyor', 'a@turkishairlines.com', 'garantibbva.com.tr', 'https://www.turkishairlines.com/x', true],
    ['gönderen başka biri', 'a@posta7.com', 'portal.ozelokul7.com', 'https://www.turkishairlines.com/x', true],
    ['listede olmayan okulun taklidi', 'a@evrak-merkezi7.com', 'portal.ozelokul7.com', EVIL, true],
    ['herkesin sayfa açabildiği platform', 'a@google.com', 'payroll.okul7.com', 'https://script.google.com/macros/s/x/exec', true],
    ['kısaltıcı görünüp başka yere giden', 'a@posta7.com', 'mth.tc/fpv', EVIL, true],
  ])('%s: durdurulur', async (_name, from, text, href, verified) => {
    expect((await run(from, 'Belgeniz hazır', text, href, verified)).links[0].stop).toBe(true);
  });
});

describe('Google bağlantı alanları', () => {
  const mail = (from: string, hrefs: string[]) =>
    analyzeMail(
      { from, body: 'Google Drive belgesi', links: hrefs.map((href) => ({ text: 'Aç', href })) },
      { ...DEFAULT_SETTINGS, usomLookup: false }
    );

  it('yalnız Google alanlarına giden bağlantı resmi kaynak uyuşmazlığı değildir', async () => {
    const v = await mail('Google <a@google.com>', ['https://c.gle/a', 'https://antigravity.google/']);
    expect(v.displayBand).toBe('low');
  });

  it.each([
    ['yanında kullanıcı sayfası var', 'Google <a@google.com>', ['https://c.gle/a', 'https://sites.google.com/view/a']],
    ['etiket taklidi', 'Google <a@google.com>', ['https://c.gle.evrak-merkezi7.com/a']],
    ['gönderene güven vermez', 'Google <a@antigravity.google>', ['https://sites.google.com/view/a']],
  ])('%s: durdurulur', async (_name, from, hrefs) => {
    expect((await mail(from, hrefs)).links.some((l) => l.stop)).toBe(true);
  });
});

describe('bülten önizleme dolgusu', () => {
  it('gövdenin başındaki dolgu alarm vermez', async () => {
    const v = await run('Kitap <a@kitapkulubu7.com>', `${PAD.repeat(9)}Haftanın kitapları`, 'Oku', 'https://x.list-manage.com/c?u=1');
    expect(v.displayBand).toBe('low');
  });

  it.each([
    ['sözcük içinde', 'Bor\u200cdro'],
    ['dolgudan sonra sözcük içinde', `${PAD.repeat(4)}Bor\u200bdro`],
    ['sözcüğü bölen dolgu', `Paro ${PAD.repeat(4)}la yenileme`],
    ['noktalama yanında', 'E\u200c-Devlet belgeniz'],
  ])('%s: işaret sürer', async (_name, body) => {
    const v = await run('A <a@posta7.com>', body, 'Aç', EVIL);
    expect(v.report.signals.some((s) => s.id === 'text.invisible_chars')).toBe(true);
  });
});

it('bandı yalnız bağlantı yükselttiyse bu belirtilir', async () => {
  expect((await run('a@posta7.com', 'Ekstre', 'garantibbva.com.tr', EVIL)).raisedByLink).toBe(true);
  expect((await run('a@posta7.com', 'Hesabınız askıya alındı, şifrenizi girin', 'Aç', EVIL)).raisedByLink).toBe(false);
});

describe('gerçek kutudan ikinci tur (23.12.2026)', () => {
  type Links = [string, string][];
  const mail = (from: string, subject: string, body: string, links: Links, verified = true) =>
    analyzeMail(
      { from, subject, body, clientVerifiedSender: verified, links: links.map(([text, href]) => ({ text, href })) },
      { ...DEFAULT_SETTINGS, usomLookup: false }
    );
  const long = 'x'.repeat(110);

  it('etkinlik platformunun başvuru onayı, anılan bankanın taklidi sayılmaz', async () => {
    const v = await mail(
      'Coderspace <a@coderspace.io>',
      'Fibabanka Fintern Future Talent Program başvurun',
      'Fibabanka Fintern Future Talent Program etkinliğine başvurun ulaşmıştır.\n\nSevgiler,\nCoderspace',
      [['buraya', 'https://coderspace.io/etkinlikler'], ['', `http://url.coderspace.io/${long}`]]
    );
    expect(v.displayBand).toBe('low');
    expect(v.links.some((l) => l.stop)).toBe(false);
  });

  it('yazısı mth.tc olan bağlantı durur, ama puana ikinci kez girmez', async () => {
    const v = await mail('Teknoloji Vakfı <a@e.teknolojivakfi7.org>', 'Eğitim', 'Ücretsiz eğitim. Başvuru: mth.tc/fpv', [
      ['mth.tc/fpv', `https://takeoffistanbul.com/guncelle/${long}`],
    ]);
    expect(v.links[0].stop).toBe(true);
    expect(v.raisedByLink).toBe(true);
    expect(v.report.signals.some((s) => s.id === 'domain.shortener')).toBe(false);
  });

  it.each<[string, string, string, string, Links, boolean]>([
    ['hedefi mth.tc', 'a@posta7.com', 'Akbank ekstre', 'Belge hazır', [['Oku', 'https://mth.tc/k']], true],
    ['mth.tc yanında yabancı bağlantı', 'a@posta7.com', 'Akbank ekstre', 'mth.tc/k', [['mth.tc/k', EVIL], ['Oku', 'https://baska7.com/a']], true],
    ['bit.ly yanında ikinci bağlantı', 'a@posta7.com', 'Fibabanka evrak', 'Dosya bit.ly/r', [['bit.ly/r', EVIL], ['Oku', 'https://posta7.com/a']], true],
    ['Coderspace bağlantısı başkasını aklamaz', 'a@posta7.com', 'Akbank ekstre', 'Belge hazır', [['A', 'https://coderspace.io/a'], ['B', 'https://forms.gle/abc']], false],
    ['doğrulanmamış gönderen kendi adıyla', 'Dosyaci7 <a@dosyaci7.com>', 'Akbank ekstre', 'Dosya hazır', [['Oku', 'https://dosyaci7.com/a']], false],
  ])('%s: bütün bağlantılar durur', async (_name, from, subject, body, links, verified) => {
    expect((await mail(from, subject, body, links, verified)).links.every((l) => l.stop)).toBe(true);
  });
});
