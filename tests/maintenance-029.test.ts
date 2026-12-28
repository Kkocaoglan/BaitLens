// 0.2.9 bakım düzeltmeleri. Her gevşetmenin yanında aynı boşluğu kullanan saldırı vardır.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeMail } from '@/extension/src/engine';
import type { MailInput } from '@/extension/src/engine';
import { DEFAULT_SETTINGS, normalizeSettings } from '@/extension/src/settings';
import { PENDING_NOTE, isQuiet, strengthOf } from '@/extension/src/ui/render';
import type { ViewModel } from '@/extension/src/ui/render';
import { analyzeUrl } from '@/lib/analyzers/url';
import { maskForAi } from '@/lib/privacy/pii';

const run = (mail: Partial<MailInput>, usom?: Parameters<typeof analyzeMail>[2]) =>
  analyzeMail({ body: '', links: [], ...mail }, { ...DEFAULT_SETTINGS, usomLookup: Boolean(usom) }, usom);
const ids = (host: string) => analyzeUrl(`https://${host}/`).signals.filter((s) => s.weight > 0).map((s) => s.id);
const signalIds = (v: Awaited<ReturnType<typeof run>>) => v.report.signals.filter((s) => s.weight > 0).map((s) => s.id);
const BRANDY = ['domain.brand_in_subdomain', 'domain.brand_keyword', 'domain.typosquat', 'domain.homoglyph'];

describe('sıradan sözcük marka adı değildir', () => {
  // Yaygın alt alan adları. Buradaki hiçbir sözcük tek başına kurum taklidi sayılmamalı.
  const LABELS = `www mail email webmail smtp app apps api dev test staging demo admin panel portal account accounts hesap hesabim
    my login signin auth sso id identity secure security shop store magaza market cart checkout pay payment payments odeme billing
    invoice fatura efatura help support destek yardim docs doc wiki blog news haber newsletter bulten media images static assets cdn
    files download upload cloud clouds drive share storage backup data db status monitor analytics stats track tracking click links go
    info bilgi kurumsal corporate careers career kariyer jobs job hr ik events event etkinlik ticket tickets bilet booking book
    reservation rezervasyon travel seyahat hotel otel forms form survey anket learn academy akademi kurs okul ogrenci library kutuphane
    community forum group team teams meet meeting calendar takvim video live stream tv radio music game games oyun mobile web site home
    online crm erp intranet vpn remote desktop server host hosting partner partners bayi supplier tedarik kargo cargo shipping delivery
    teslimat siparis order orders takip product urun katalog catalog search map harita legal privacy kvkk trust brand press investor
    finance finans credit kredi loan insurance sigorta health saglik clinic lab research studio design marketing ads promo campaign
    kampanya deals offers club loyalty rewards hediye trend style moda sport spor food yemek green energy city istanbul ankara izmir
    turkiye global europe office ofis work workspace project board task notes sign signature imza contract apply application basvuru
    register kayit join invite davet welcome connect console dashboard manage settings profile user member uye client customer musteri
    guest public service services hizmet system platform engine core hub gateway report reports rapor chart log audit feedback review
    poll quiz exam sinav sandbox preview release update archive new next classic git code build registry package`.split(/\s+/);

  it('hiçbiri tek başına taklit işareti üretmez', () => {
    const flagged = LABELS.filter((l) => ids(`${l}.ornekyazilim.com`).some((id) => BRANDY.includes(id)));
    expect(flagged).toEqual([]);
  });

  it('#35, 2. örnek: müze bileti makbuzu uyarı almaz', async () => {
    const v = await run({
      from: 'Biglietteria Procuratoria di San Marco <tickets@basilicasanmarco.it>',
      subject: 'Basilica San Marco - your receipt (123456)',
      body: 'Thank you for your order. Please find your receipt attached. You can download your tickets using the link below.',
      links: [{ text: 'Download tickets', href: `https://cloud.skiperformance.com/en/print/${'x'.repeat(95)}` }],
    });
    expect(v.displayBand).toBe('low');
    expect(v.links[0].stop).toBe(false);
  });

  it.each(['mobilet.com', 'axasigorta.com.tr', 'bilet.com', 'finance.com', 'apply.com'])('%s bir başka markanın yazım hatası değildir', (host) => {
    expect(ids(host).filter((id) => BRANDY.includes(id))).toEqual([]);
  });

  it.each([
    'icloud.giris7.com', 'apple.giris7.com', 'binance.giris7.com', 'obilet.giris7.com', 'turkiye.gov.tr.giris7.com', 'turklye.giris7.com',
    // Sıradan sözcük, giriş ya da doğrulama sayfası gibi adlandırılmış bir sitedeyse işaret sürer.
    'office.login-dogrula7.com', 'turkiye.basvuru-onay7.com', 'booking.odeme-dogrulama7.com', 'office.ornek7.top',
  ])('%s hâlâ yakalanır', (host) => {
    expect(ids(host).some((id) => BRANDY.includes(id))).toBe(true);
  });
});

describe('"ara" ile başlayan her sözcük arama çağrısı değildir', () => {
  const cargo = (body: string) => run({ from: 'Lojistik <bilgi@ornektasima.com>', subject: 'Teslimat', body, links: [{ text: 'Program', href: 'http://ornektakvim.com/' }] });
  it.each([
    'Kargo teslim tarihi 12 Aralık. Telefon: 0850 000 00 00',
    'Teslimat 09.00-12.00 arasında yapılır. Telefon: 0850 000 00 00',
    'Teslimat araç plakası 06 ABC 123. Telefon: 0850 000 00 00',
    'Kargo araştırma merkezi. Telefon: 0850 000 00 00',
    'Ara tatilde teslimat yapılmaz. Telefon: 0850 000 00 00',
    'Kargonuz adresinize ulaştı. Telefon: 0850 000 00 00',
  ])('%s', async (body) => {
    const v = await cargo(body);
    expect(signalIds(v)).not.toContain('lang.callback');
    expect(v.links[0].stop).toBe(false);
  });
  it.each([
    'Kargonuz teslim edilemedi, 0850 000 00 00 numarasını arayın.',
    'Kargonuz teslim edilemedi. Bizi arayınız: 0850 000 00 00',
    'Kargo iadesi için 0850 000 00 00 hattını arayabilirsiniz.',
    'Kargonuz bekliyor, hemen ara 0850 000 00 00',
    'Kargo iadesi için 0850 000 00 00 numarasından bize ulaşın.',
  ])('gerçek çağrı sürer: %s', async (body) => {
    expect(signalIds(await cargo(body))).toContain('lang.callback');
  });
});

describe('banka iletisinde aranması istenen numara', () => {
  const bank = (body: string) =>
    run({ from: 'Garanti BBVA <bilgi@garantibbva.com.tr>', subject: 'Bilgilendirme', clientVerifiedSender: true, body, links: [{ text: 'Banka', href: 'https://www.garantibbva.com.tr/' }] });
  it.each([
    "İtiraz kayıt numaranız 2123456789. Bilgi için 444 0 333'ü arayın.",
    "İşlem size ait değilse 444 0 333'ü arayın. Müşteri numaranız 5123456789.",
    'Kayıtlı telefonunuz 0532 000 00 00. Kartınız bloke olmadı. Bizi aramanıza gerek yoktur.',
    "İşlem size ait değilse 444 0 333'ü arayın. Bilgilendirme 0532 000 00 00 numaralı telefonunuza gönderildi.",
  ])('müşteri numarası ya da kendi telefonunuz tuzak değildir: %s', async (body) => {
    const v = await bank(body);
    expect(signalIds(v)).not.toContain('official_source.phone');
    expect(v.displayBand).toBe('low');
  });
  it.each([
    "İşlem size ait değilse 0850 555 12 34'ü arayın.",
    "İşlem size ait değilse 0850 555 12 34'ü arayın. Kart arkasındaki 444 0 333 yoğundur.",
    '444 0 333 hattımız yoğun. İşlem size ait değilse hemen bizi arayın: 0850 555 12 34',
    "Müşteri numaranız 5123456789. İşlem size ait değilse 0850 555 12 34'ü arayın.",
    "İşlem size ait değilse müşteri hattı numaramız 0850 555 12 34'ü arayın.",
  ])('yabancı numara yakalanır: %s', async (body) => {
    expect(signalIds(await bank(body))).toContain('official_source.phone');
  });
});

describe('bir adresin kusuru ilgisiz bağlantıyı durdurmaz', () => {
  const from = 'Örnek Bülten <bulten@ornekbulten7.com>';
  it('içerik sakinken bilinen siteye giden bağlantı açık kalır', async () => {
    const v = await run({ from, subject: 'Haftanın yazıları', body: 'Bu haftanın yazıları.', links: [
      { text: 'Yazı', href: 'https://apple.ornekblog7.com/yazi' }, { text: 'Video', href: 'https://www.youtube.com/watch?v=abc' },
    ] });
    expect(v.links.map((l) => l.stop)).toEqual([true, false]);
  });
  it('metin bilgi istiyorsa ya da site bilinmiyorsa durdurma sürer', async () => {
    const asks = await run({ from, subject: 'Hesabınız', body: 'Hesabınız askıya alındı. 24 saat içinde şifrenizi girin.', links: [
      { text: 'Giriş', href: 'https://apple.ornekblog7.com/giris' }, { text: 'Form', href: 'https://www.youtube.com/redirect-form' },
    ] });
    expect(asks.links.every((l) => l.stop)).toBe(true);
    const unknown = await run({ from, subject: 'Yazılar', body: 'Bu haftanın yazıları.', links: [
      { text: 'Yazı', href: 'https://apple.ornekblog7.com/yazi' }, { text: 'Devamı', href: 'https://baska-ornek7.com/oku' }, { text: 'Site', href: 'https://ornekblog7.com/' },
    ] });
    expect(unknown.links.every((l) => l.stop)).toBe(true);
  });
});

describe('Türkçe tuzaklar', () => {
  it.each([
    ['gerçek PayPal bildirimindeki yabancı numara', { from: 'PayPal <service@paypal.com>', subject: 'Fatura', clientVerifiedSender: true, body: '499,99 USD ödeme yaptınız. Bu işlem size ait değilse 0850 555 12 34 numarasını arayın.', links: [{ text: 'Faturayı gör', href: 'https://www.paypal.com/invoice/p/1' }] }],
    ['Gmail adresinden Apple faturası', { from: 'Apple Destek <ornek.fatura7@gmail.com>', subject: 'Faturanız', body: '1.299,99 TL tutarındaki aboneliğiniz yenilendi. İptal etmek için 0850 555 12 34 numarasını arayın.' }],
    ['başka alandan Trendyol faturası', { from: 'Trendyol Sipariş <bilgi@ornek-klup7.com>', subject: 'Siparişiniz onaylandı', body: '12.499,99 TL tutarındaki siparişiniz onaylandı. Siz yapmadıysanız hemen 0212 555 01 43 numaralı hattımızı arayın.' }],
    ['dolu posta kutusu', { from: 'Posta Yöneticisi <admin@mailservis-destek7.com>', subject: 'Posta kutunuz %98 dolu', body: 'Posta kutunuz %98 doldu. Yeni iletileri almaya devam etmek için oturumunuzu yenileyin.', links: [{ text: 'Oturumu yenile', href: 'https://mailservis-destek7.com/yenile' }] }],
    ['IBAN değişikliği', { from: 'Muhasebe <muhasebe@tedarikci-ornek7.com>', subject: 'Banka bilgilerimiz değişti', body: 'Merhaba, banka değişikliği nedeniyle bu ayki faturayı yeni IBAN numaramıza ödemenizi rica ederiz.' }],
    ['belge için giriş', { from: 'Belge Paylaşımı <belge@ofis-evrak7.com>', subject: 'Sizinle bir belge paylaşıldı', body: 'Mehmet Bey sizinle "2026 Zam Listesi" belgesini paylaştı. Görüntülemek için oturum açın.', links: [{ text: 'Belgeyi görüntüle', href: 'https://ofis-evrak7.com/belge/giris' }] }],
  ] as [string, Partial<MailInput>][])('%s uyarı alır', async (_ad, mail) => {
    expect((await run(mail)).displayBand).not.toBe('low');
  });

  it.each([
    ['mağazanın kendi numarası', { from: 'Trendyol <bilgi@trendyol.com>', subject: 'Siparişiniz', clientVerifiedSender: true, body: '249,99 TL tutarındaki siparişiniz onaylandı. Siz yapmadıysanız 0212 331 02 00 numarasını arayın.' }],
    ['tanımadığımız küçük mağaza', { from: 'Örnek Mağaza <siparis@ornekmagaza7.com>', subject: 'Siparişiniz alındı', body: '249,99 TL tutarındaki siparişiniz alındı. Sorularınız için 0212 555 01 43 numarasını arayın.' }],
    ['kota uyarısı, giriş istemeden', { from: 'Bilgi İşlem <bt@ornekuni7.edu.tr>', subject: 'Posta kutunuz dolmak üzere', body: 'Posta kutunuz %90 dolu. Eski iletileri silerek yer açabilirsiniz.', links: [{ text: 'Nasıl silinir', href: 'https://bt.ornekuni7.edu.tr/yardim' }] }],
    ['IBAN duyurusu, ödeme istemeden', { from: 'Örnek Yazılım <muhasebe@ornekyazilim7.com>', subject: 'Banka hesabı değişikliği', body: '1 Ocak itibarıyla banka hesabımız değişmiştir. Yeni bilgileri kayıtlı telefonumuzdan bizi arayarak teyit edin.' }],
    ['belge paylaşımı, giriş istemeden', { from: 'Ayşe <ayse@ornekyazilim7.com>', subject: 'Toplantı notları', body: 'Toplantı belgesini paylaştım, bakabilirsiniz.', links: [{ text: 'Notlar', href: 'https://ornekyazilim7.com/notlar' }] }],
    ['arkadaşın numarası', { from: 'Can <can.ornek7@gmail.com>', subject: 'Akşam', body: 'Yemek 500 TL tuttu. İptal olursa beni 0532 000 00 00 numarasından ara.' }],
  ] as [string, Partial<MailInput>][])('karşıt örnek: %s uyarı almaz', async (_ad, mail) => {
    expect((await run(mail)).displayBand).toBe('low');
  });
});

describe('USOM kaydı', () => {
  it('resmî alan adında da puanı yarıya inmez', async () => {
    const usom = async () => ({ checked: true, listed: true, entries: [{ url: 'garantibbva.com.tr/x', type: 'url' as const, desc: 'PH', descTitle: 'Oltalama', source: 'IH', date: '2026-12-01', criticality: 5 }] });
    const v = await run({ from: 'A <a@ornek7.com>', subject: 'Duyuru', body: 'Duyuru.', links: [{ text: 'Aç', href: 'https://www.garantibbva.com.tr/x' }] }, { usom });
    expect(v.report.riskScore).toBeGreaterThanOrEqual(90);
    expect(v.links[0].stop).toBe(true);
  });
});

describe('yapay zekâya giden metinde aralıklı kod', () => {
  it.each(['Kodunuz: 98 76 54', 'Doğrulama kodu 98-76-54', 'Şifreniz 4 8 2 9 1 3 ile girin', '12 34 56 78 kodunu kimseyle paylaşmayın'])('%s gizlenir', (text) => {
    const { masked } = maskForAi(text);
    expect(masked).toContain('[KOD]');
    expect(masked.replace(/\D/g, '').length).toBeLessThan(3);
  });
  it.each(['Toplantı 12-05-26 tarihinde', 'Skor 3 2 1 1 bitti', 'Kod indirimi 12 34 TL'])('%s gizlenmez', (text) => {
    expect(maskForAi(text).masked).toBe(text);
  });
});

describe('işaret yoksa sessiz kalınır', () => {
  const view = (over: Partial<ViewModel>): ViewModel => ({ band: 'low', score: 0, summary: '', signals: [], recommendations: [], links: [], ai: { used: false }, usomChecked: false, notes: [], ...over });
  it('onay varsayılan olarak yoktur ve yalnız açık yanıt sayılır', () => {
    expect(DEFAULT_SETTINGS.consent).toBe('unset');
    expect(normalizeSettings({ usomLookup: true }).consent).toBe('unset');
    expect(normalizeSettings({ consent: true }).consent).toBe('unset');
    expect(normalizeSettings({ consent: 'granted' }).consent).toBe('granted');
  });
  it('sessizlik yalnız işaret, riskli bağlantı ve eksik kontrol yokken geçerlidir', () => {
    expect(isQuiet(view({}))).toBe(true);
    expect(isQuiet(view({ notes: [PENDING_NOTE] }))).toBe(true);
    expect(isQuiet(view({ notes: ['E-posta görsellerden oluşuyor; görseldeki yazı incelenmedi.'] }))).toBe(false);
    expect(isQuiet(view({ band: 'suspicious' }))).toBe(false);
    expect(isQuiet(view({ links: [{ risk: 'caution' } as never] }))).toBe(false);
  });
  it('işaret sayısı olduğu gibi söylenir', () => {
    const s = (weight: number) => ({ id: `x${weight}`, weight, severity: 'medium', category: 'language', title: '', detail: '', source: 'rule' }) as never;
    expect(strengthOf([s(0.7), s(0.1)])).toBe('Güçlü bir işaret var.');
    expect(strengthOf([s(0.7), s(0.3)])).toBe('Birden fazla güçlü işaret var.');
    expect(strengthOf([s(0.2), s(0.1)])).toBe('Birkaç zayıf işaret bir arada.');
  });
});

describe('sürüm işi', () => {
  const release = readFileSync('.github/workflows/release.yml', 'utf8');
  it('yayımlanmış dosyanın üzerine yazmaz; derleme işinin yazma izni yoktur', () => {
    expect(release).not.toMatch(/--clobber|gh release upload/);
    expect(release.slice(0, release.indexOf('yayimla:'))).not.toMatch(/contents: write/);
  });
  it.each(readdirSync('.github/workflows'))('%s: eylemler commit kimliğine bağlıdır', (file) => {
    const uses = [...readFileSync(`.github/workflows/${file}`, 'utf8').matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
    expect(uses.length).toBeGreaterThan(0);
    for (const u of uses) expect(u).toMatch(/@[0-9a-f]{40}$/);
  });
});
