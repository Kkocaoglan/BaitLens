// Kurum listesi büyüdükçe kurumu ANMAK ile onun ADINA KONUŞMAK ayrılmalı; tek
// sözcük de alarm vermemeli.
import { describe, expect, it } from 'vitest';
import { analyzeMail } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';
import { BRANDS, findBrandsInText } from '@/lib/data/brands';
import { DOMAIN_VERIFICATION } from '@/lib/data/brandVerification';
import { analyze } from '@/lib/pipeline';

const report = (text: string) =>
  analyze(
    { text, options: { aiEnabled: false, followRedirects: false } },
    { usomLookup: false, domainAgeLookup: false, certLookup: false, pageInspection: false }
  );

describe('kurumu anmak', () => {
  it.each([
    "Bizi Instagram'da takip edin! Yeni sezon ürünler: https://www.firmamiz7.com",
    'Netflix izlerken kahve keyfi! Kampanya: https://www.kahvecim7.com',
    'Garanti BBVA kartlarına 9 taksit: https://www.firmamiz7.com',
    'Yurtiçi Kargo ile gönderdik. Fatura: https://www.firmamiz7.com/fatura',
    "Kodlar GitHub'da, sunum LinkedIn sayfamızda. Ayrıntı: https://www.firmamiz7.com",
    'Ders notları güncellendi: https://dersnotlari7.github.io/',
    "Migros: 100 TL üzerine 30 TL indirim! Tüm kampanyalar: https://bit.ly/mig7 SMS RET: RET yaz 7889'a gönder",
  ])('taklit sayılmaz: %s', async (text) => {
    expect((await report(text)).band).toBe('low');
  });

  it.each([
    'PTT Kargo: paketiniz bekliyor. https://takip-merkezi7.com',
    'Sayın Garanti BBVA müşterisi, bilgilerinizi yenileyin https://haber-merkezi7.com',
    'Merhaba,\nn11 hesabınız için işlem gerekiyor: https://haber-merkezi7.com',
    'Teslimat günü seçin: https://haber-merkezi7.com\nYemeksepeti',
    'Adresinizi güncelleyin: https://hesap-merkezi7.net/trendyol/adres',
  ])('kurum adına konuşan hâlâ yakalanır: %s', async (text) => {
    expect((await report(text)).band).not.toBe('low');
  });
});

describe('günlük sözcük olan kurum adları', () => {
  it.each(['Gelirken su getir', 'Param yok bugün', 'Haberi duyunca şok oldum', 'Kolay gelsin', "Kızılay'da buluşalım", 'Bilgi yok', 'Çok gratis bir şey'])(
    'metinde aranmaz: %s',
    (text) => {
      expect(findBrandsInText(text)).toEqual([]);
    }
  );

  it.each([
    ['Getir <bilgi@haber-merkezi7.com>', true],
    ['Param <bilgi@haber-merkezi7.com>', true],
    ['Getir <bilgi@getir.com>', false],
  ])('gönderen adıysa tanınır: %s', async (from, stop) => {
    const href = stop ? 'https://haber-merkezi7.com/x' : 'https://www.getir.com/x';
    const v = await analyzeMail(
      { from, body: 'Siparişiniz hazırlanıyor.', links: [{ href, text: 'Gör' }] },
      { ...DEFAULT_SETTINGS, usomLookup: false }
    );
    expect(v.links[0].stop).toBe(stop);
  });
});

describe('tek sözcük alarm vermez', () => {
  it.each([
    'Doğum günü için hediye bakıyorum.',
    'Ücretsiz kargo fırsatı',
    'Yarın ceza hukuku sınavı var.',
    'Kirayı göndereceğim, sana hangi IBAN?',
    'Yarışmada ödül aldı, tebrikler!',
  ])('%s', async (text) => {
    expect((await report(text)).band).toBe('low');
  });

  it.each([
    'Çekilişi kazandınız! Ödülünüz için kart bilgilerinizi gönderin.',
    'Hakkınızda icra takibi başlatıldı, hemen arayın: 0850 111 22 33',
    "Parayı bu IBAN'a gönder, acil.",
  ])('istekle birlikte verir: %s', async (text) => {
    expect((await report(text)).band).not.toBe('low');
  });
});

describe('kurum kaydı', () => {
  it('her resmi adresin doğrulama kaydı var, kimlikler tekil', () => {
    const missing = BRANDS.flatMap((b) => b.officialDomains).filter((d) => !DOMAIN_VERIFICATION[d]);
    expect(missing).toEqual([]);
    expect(new Set(BRANDS.map((b) => b.id)).size).toBe(BRANDS.length);
  });

  it('bir adres iki kuruma ait değil; satılığa çıkan adres listede değil', () => {
    const all = BRANDS.flatMap((b) => b.officialDomains);
    expect(all.filter((d, i) => all.indexOf(d) !== i)).toEqual([]);
    expect(all).not.toContain('pegasus.com');
  });
});
