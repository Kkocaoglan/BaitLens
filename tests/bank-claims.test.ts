// Banka adına yazılmış e-postada iki eski açık (23.12.2026): herkesin sayfa
// açabildiği platforma giden bağlantı ve "listeden çık" göstergesine fazla güven.
import { describe, expect, it } from 'vitest';
import { analyzeMail } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';

const FORM = 'https://forms.gle/abc';
const run = (from: string, subject: string, body: string, hrefs: string[], verified = false) =>
  analyzeMail(
    { from, subject, body, clientVerifiedSender: verified, links: hrefs.map((href) => ({ text: 'Aç', href })) },
    { ...DEFAULT_SETTINGS, usomLookup: false }
  );
const stops = async (...args: Parameters<typeof run>) => (await run(...args)).links.some((l) => l.stop);

describe('banka adına yazıp form platformuna göndermek', () => {
  it.each([
    FORM,
    'https://docs.google.com/forms/d/e/x/viewform',
    'https://sites.google.com/view/x',
    'https://github.com/a',
    'https://form.jotform.com/1',
  ])('durdurulur: %s', async (href) => {
    expect(await stops('a@posta7.com', 'Akbank ekstre', 'Belge hazır.', [href])).toBe(true);
  });

  it.each([
    ['yanında bilinen site var', 'Akbank ekstre', 'Belge hazır.', ['https://github.com/a', FORM]],
    ['banka gövdede konuşuyor', 'Belge', 'Garanti BBVA kartınız için formu doldurun.', [FORM]],
    ['hesap bilgisi', 'Akbank kart hareketleri', 'Belge hazır.', [FORM]],
    // İstisna sözcükleri gövdeye eklemek kuralı susturmamalı.
    ['gövdede "seminer"', 'Akbank ekstre', 'Belge hazır. Seminer kaydı, işe alım.', [FORM]],
    ['gövdede sahte konu satırı', 'Akbank ekstre', 'Konu: seminer\nBelge hazır.', [FORM]],
  ])('durdurulur: %s', async (_name, subject, body, hrefs) => {
    expect(await stops('a@posta7.com', subject, body, hrefs)).toBe(true);
  });

  it.each([
    ['veli anketi', 'a@okul7.k12.tr', 'MEB veli anketi', 'MEB kapsamında anketi doldurunuz.', [FORM]],
    ['gezi formu', 'a@gmail.com', 'Gezi katılım formu', 'Formu doldurur musunuz?', [FORM]],
    ['kariyer günü', 'a@universite7.edu.tr', 'Kariyer günü kaydı', 'Akbank ve Garanti BBVA temsilcileriyle buluşuyoruz.', [FORM]],
    ['banka semineri', 'a@universite7.edu.tr', 'Akbank ile finansal güvenlik semineri', 'Kayıt formu.', [FORM]],
    ['işe alım', 'a@universite7.edu.tr', 'Akbank İşe Alım Evrakları', 'Kayıt formu.', [FORM]],
    ['bankanın sitesi de var', 'Akbank <a@akbank.com>', 'Akbank müşteri anketi', 'Görüşünüz için.', ['https://www.akbank.com/', FORM]],
  ])('sessiz kalır: %s', async (_name, from, subject, body, hrefs) => {
    expect(await stops(from, subject, body, hrefs)).toBe(false);
  });
});

describe('"listeden çık" göstergesi banka iddiasını aklamaz', () => {
  const own = ['https://evrak-merkezi7.com/a'];

  it.each([
    'Garanti BBVA: hesabınız',
    'Akbank ekstre',
    'Garanti BBVA güvenlik uyarısı',
    'Sayın Akbank müşterisi',
    'Ziraat Bankası şifre bildirimi',
  ])('durdurulur: %s', async (subject) => {
    expect(await stops('Evrak Merkezi 7 <a@evrak-merkezi7.com>', subject, 'Belgeniz hazır.', own, true)).toBe(true);
  });

  it.each([
    'Garanti BBVA kartınıza 9 taksit',
    'Halkbank Genç Yetenek Programı için son 2 gün!',
    'Akbank kredi faizini indirdi',
    'Garanti BBVA hesabınız bağlandı',
    'Akbank ile finansal güvenlik semineri',
  ])('sessiz kalır: %s', async (subject) => {
    expect(await stops('Platform7 <a@platform7.com>', subject, 'Ayrıntılar içeride.', ['https://platform7.com/a'], true)).toBe(false);
  });
});
