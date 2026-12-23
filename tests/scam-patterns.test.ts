// Kurum adı gerektirmeyen dolandırıcılık kalıpları. Örnekler bağımsız setten kopya
// değildir; her kalıbın yanında aynı sözcükleri kullanan olağan bir ileti vardır.
import { describe, expect, it } from 'vitest';
import { analyzeMail } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';

const run = (body: string, href?: string, from = 'Bilgi <a@ornekfirma7.com>') =>
  analyzeMail({ from, subject: 'Bilgi', body, links: href ? [{ text: 'Devam', href }] : [] }, { ...DEFAULT_SETTINGS, usomLookup: false });
const has = async (id: string, ...args: Parameters<typeof run>) => (await run(...args)).report.signals.some((s) => s.id === id && s.weight > 0);
const band = async (...args: Parameters<typeof run>) => (await run(...args)).displayBand;

describe.each([
  ['lang.guaranteed_return', 'Aylık %40 garantili getiri sağlayan yatırım planımıza katılın.', 'Vadeli hesabınızın aylık faiz oranı %3 olarak güncellendi.'],
  ['lang.guaranteed_return', 'Yatırımınızda oluşacak zararı şirketimiz karşılıyor.', 'Kargoda oluşan zararı sigorta karşılıyor.'],
  ['lang.job_fee', 'Evden çalışma kaydınız için 300 TL teminat yatırmanız yeterli.', 'Personel yemek kartınıza 300 TL yüklendi.'],
  ['lang.money_mule', 'Banka hesabınızı günlük kullanım için kiralıyoruz, sabit ücret ödüyoruz.', 'Banka hesabınızı mobil uygulamadan kullanabilirsiniz.'],
  ['lang.gift_card_favor', 'Müşteri için üç hediye kartı alabilir misin? Şimdilik kimseye söyleme.', 'Hediye kartınızla mağazalarımızdan alışveriş yapabilirsiniz.'],
  ['lang.stranded_friend', 'Telefonum bozuldu, bankaya giremiyorum. 2.000 TL gönderebilir misin?', 'Telefonum bozuldu, yarın servise bırakacağım. Akşam görüşürüz.'],
  ['lang.viewing_deposit', 'Daireyi görmek için randevuyu 1.000 TL kapora ile kesinleştiriyoruz.', 'Daireyi görmek için cumartesi randevu verebiliriz.'],
  ['lang.return_transfer', 'Hesabınıza yanlışlıkla gelen tutarı bu IBAN ile iade edin.', 'İade talebiniz onaylandı, tutar hesabınıza geçti.'],
  ['lang.archive_invoice', 'Faturanız ekteki Fatura_Aralik.zip dosyasındadır.', 'Faturanız ekteki Fatura_Aralik.pdf dosyasındadır.'],
])('%s', (id, trap, ordinary) => {
  it(`yakalar: ${trap}`, async () => {
    expect(await has(id, trap)).toBe(true);
    expect(await band(trap)).not.toBe('low');
  });
  it(`işaret vermez: ${ordinary}`, async () => {
    expect(await has(id, ordinary)).toBe(false);
  });
  it('Türkçe harfsiz ve büyük harfle yazılınca da yakalar', async () => {
    const plain = trap.toLocaleUpperCase('tr-TR').replace(/[İĞÜŞÖÇ]/g, (c) => ({ İ: 'I', Ğ: 'G', Ü: 'U', Ş: 'S', Ö: 'O', Ç: 'C' })[c] ?? c);
    if (id !== 'lang.archive_invoice') expect(await has(id, plain)).toBe(true);
  });
});

// Bildirim ile istek aynı sözcükleri kullanır; ayıran, okuyandan bir şey istenmesidir.
describe('bildirim uyarı almaz, aynı sözcüklerle istek alır', () => {
  const GMAIL = 'Ornek Ofis <ornek.ofis7@gmail.com>';
  it.each<[string, string, string, string?, string?]>([
    ['lang.payment_request', 'Kargo ücretini kesinlikle ödemeyin.', 'Kargo ücretini kapıda ödemeyin, hemen buradan ödeyin.'],
    ['lang.money_mule', 'Hesabınızı günlük kullanım için açabilirsiniz, ek ücret alınmaz.', 'Hesabınızı günlük kullanım için bize açın, ek ücret alınmaz, haftalık komisyon kazanırsınız.'],
    ['lang.money_mule', 'Hesabınızı günlük kullanabilirsiniz, komisyon yok.', 'Banka hesabınızı kiralayın, haftalık yüzde 5 komisyon sizin.'],
    ['lang.job_fee', 'Kontenjan 20 kişidir, eğitim ücreti 800 TL olup ödeme alınmıştır.', 'Kontenjan 20 kişidir, diğer ödemeler alınmıştır; eğitim ücreti 800 TL, bugün yatırın.'],
    ['lang.return_transfer', 'Hesabınıza gelen iade tutarı kontrol edilmiştir.', 'Hesabınıza yanlışlıkla gelen tutarın iadesini rica ederiz.'],
    ['lang.return_transfer', 'Hesabınıza sehven yatan tutar iade edilmiştir.', 'Hesabınıza test için gönderilen parayı geri gönderin.'],
    ['lang.archive_invoice', 'Faturanız ekteki PDF dosyasındadır.', 'Faturanız ekteki fatura.aralik.html dosyasındadır.', 'https://ornekfirma7.com/fatura.html'],
    ['lang.archive_invoice', 'Faturanız ekteki PDF dosyasındadır.', `Faturanız ekteki ${'a'.repeat(120)}.html dosyasındadır.`],
    ['lang.archive_invoice', 'Faturanız ekteki PDF dosyasındadır.', 'Faturanız ekte: https://ornekfirma7.com/fatura.zip'],
    ['official_source.callback', 'Your refund is complete, contact our office at 202-555-0142 for a receipt.', 'Your refund is complete. To receive the money, call 202-555-0142 today.', undefined, GMAIL],
  ])('%s: %s', async (id, notice, request, href, from) => {
    expect(await has(id, notice, href, from)).toBe(false);
    expect(await band(notice, href, from)).toBe('low');
    expect(await has(id, request, href, from)).toBe(true);
  });
  it('yazılım kurulumu için uzaktan destek uyarı almaz; para ya da tehlike varsa alır', async () => {
    expect(await band('Yazılım hesabınızın kurulumu için uzaktan destek uygulamasını açın.')).toBe('low');
    for (const trap of [
      'Yazılım hesabınızdan yapılan ödemenin iadesi için uzaktan destek uygulamasını açın.',
      'Yazılım hesabınız ele geçirildi, uzaktan destek uygulamasını açın.',
      'E-posta hesabınızı korumak için AnyDesk kurun.',
    ]) expect(await band(trap)).not.toBe('low');
  });
});
