// Açık veri setlerinde (Oltanom test bölümü, phishing_pot) bulunan hatalar. Her
// riskli örneğin yanında aynı sözcükleri taşıyan meşru bir karşı örnek vardır.
import { describe, expect, it } from 'vitest';
import { analyzeMail } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';
import { findBrandsInText } from '@/lib/data/brands';
import { analyze } from '@/lib/pipeline';

const report = (text: string) =>
  analyze(
    { text, options: { aiEnabled: false, followRedirects: false } },
    { usomLookup: false, domainAgeLookup: false, certLookup: false, pageInspection: false }
  );
const ids = async (text: string) => (await report(text)).signals.filter((s) => s.weight > 0).map((s) => s.id);

describe('numara değişti + para isteği', () => {
  it.each([
    'Abi numaram değişti bunu kaydet. Kartım bloke oldu, 750 TL gönderebilir misin yarın geri atarım',
    'Anne telefonum suya düştü, bu yeni numaram. Bana 3.000 TL yollar mısın?',
    'Selam, hattım değişti. Kira için 4.500 TL lazım, akşama veririm.',
    'Abi nuaram degisti, 1.500 TL gonderbilir misin',
  ])('yakalar: %s', async (text) => {
    expect(await ids(text)).toContain('lang.urgent_money');
    expect((await report(text)).band).not.toBe('low');
  });

  it.each([
    'Numaram değişti, bunu kaydeder misin? Akşam görüşürüz.',
    'Telefonum bozuldu, tamiri 3.000 TL tuttu.',
    'Numaram değişti. Dün 500 TL gönderdim, ulaştı mı?',
    'Kahve parası 80 TL, sonra hallederiz.',
  ])('susar: %s', async (text) => {
    expect((await report(text)).band).toBe('low');
  });
});

describe('para sözü olmadan "gönder"', () => {
  it.each([
    'Hemen değil ama bugün içinde dosyayı gönderebilir misin? Yarın sunumda lazım.',
    'Ödevi bugün içinde gönderir misin?',
    'İkinci paragrafı bugün içinde düzeltip gönderir misin?',
  ])('susar: %s', async (text) => {
    expect(await ids(text)).not.toContain('lang.urgent_money');
    expect((await report(text)).band).toBe('low');
  });

  it('para sözü varsa yakalamaya devam eder', async () => {
    expect(await ids('Ödemeyi bugün içinde şu hesaba gönderir misin, aramızda kalsın.')).toContain('lang.urgent_money');
  });
});

describe('parayı katlama vaadi', () => {
  it.each([
    'Borsa uzmanının hisse önerisi ile 1 haftada sermayenizi 10 katına çıkarın. Hemen kayıt olun.',
    'Paranızı ikiye katlayın, grubumuza katılın.',
  ])('yakalar: %s', async (text) => {
    expect(await ids(text)).toContain('lang.investment_scam');
  });

  it.each([
    'Şirket yatırımını 3 katına çıkardı, sonuçlar için bültene kayıt olun.',
    'Birikiminizi vadeli hesapta değerlendirin, şubemize başvurun.',
    'Puanlarınızı 3 katına çıkarın, kampanyaya katılın.',
  ])('susar: %s', async (text) => {
    expect(await ids(text)).not.toContain('lang.investment_scam');
  });
});

describe('eklenen markalar', () => {
  const mail = (from: string, href: string) =>
    analyzeMail(
      { from, subject: 'Account notice', body: 'Please review your account.', links: [{ href, text: 'Review' }] },
      { ...DEFAULT_SETTINGS, usomLookup: false }
    );

  it.each([
    ['MetaMask', 'metamask.io'],
    ['Trust Wallet', 'trustwallet.com'],
    ['Ledger', 'ledger.com'],
    ['Norton', 'norton.com'],
    ['McAfee', 'mcafee.com'],
  ])('%s: sahte gönderen alarm, resmi gönderen sessiz', async (name, domain) => {
    expect((await mail(`${name} <info@ornek-posta7.com>`, 'https://ornek-posta7.com/a')).displayBand).not.toBe('low');
    expect((await mail(`${name} <info@${domain}>`, `https://www.${domain}/a`)).displayBand).toBe('low');
  });

  it('defter anlamındaki "ledger" ve soyadı "Norton" marka sayılmaz', () => {
    const found = findBrandsInText('The general ledger was reviewed by Edward Norton.').map((b) => b.id);
    expect(found).not.toContain('ledger');
    expect(found).not.toContain('norton');
  });
});
