// 22.12.2026 ikinci ortak inceleme: tek sözcükle susan kurallar, gerçek şifre
// sıfırlama e-postasında alarm ve maskelemeden sızan sırlar. Geniş tarama:
// npm run tara (tests/eval/probes.ts).
import { describe, expect, it } from 'vitest';
import { analyzeMail } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';
import { analyze } from '@/lib/pipeline';
import { maskForAi } from '@/lib/privacy/pii';
import { identityMatrix, LISTED_BRANDS, masking } from './eval/probes';

const band = async (text: string) =>
  (
    await analyze(
      { text, options: { aiEnabled: false, followRedirects: false } },
      { usomLookup: false, domainAgeLookup: false, certLookup: false, pageInspection: false }
    )
  ).band;

describe('susturucu sözcükler', () => {
  it.each([
    'Mağdur olmamak için paranızı güvenli hesaba aktarın.',
    'Sayın vatandaşlarımız, paranızı güvenli hesaba aktarın.',
    'Asla kimseye söylemeden paranızı güvenli hesaba aktarın.',
    'Paranızı güvenli hesaba aktarın, bankamız şifrenizi istemez.',
    'Paranızı güvenli hesaba aktarın. Dolandırıcılara itibar etmeyin.',
    "Ali'nin hesabı için Ayşe'ye sorun. Dikkat edin. Paranızı güvenli hesaba aktarın.",
    'Muhasebe: Şifrenizi buraya yazın ve kartınızın son kullanma tarihini iletin. Mersis.',
    'TEBRİKLER! Çekiliş ödülünüz ayrıldı. Vergi payını göndermeniz yeterli. Dikkat edin.',
  ])('isteği gizlemez: %s', async (text) => {
    expect(await band(text)).not.toBe('low');
  });

  it.each([
    '"Paranızı güvenli hesaba aktarın" diyenlere inanmayın.',
    'Bankamız paranızı başka hesaba aktarmanızı istemez.',
    'Sizi arayıp AnyDesk kurmanızı isteyen kişilere itibar etmeyin.',
    'Banka dekontunu gönder. AnyDesk kullanmıyoruz.',
    'Kredi başvurunuz onaylandı. İlk taksiti ödemek için vergi numaranız gerekli.',
  ])('gerçek uyarı ve sıradan mesaj alarm vermez: %s', async (text) => {
    expect(await band(text)).toBe('low');
  });
});

describe('şifre sıfırlama e-postası', () => {
  const RESET = 'Şifre sıfırlama talebinizi aldık. Yeni şifre oluşturmak için aşağıdaki bağlantıya tıklayın.';
  const mail = (from: string, href: string, body = RESET) =>
    analyzeMail({ from, body, links: [{ href, text: 'Devam et' }] }, { ...DEFAULT_SETTINGS, usomLookup: false });

  it.each([
    ['Garanti BBVA <bilgi@garantibbva.com.tr>', 'https://www.garantibbva.com.tr/x'],
    ['n11 <bilgi@n11.com>', 'https://www.n11.com/x'],
    ['kariyer.net <bilgi@kariyer.net>', 'https://www.kariyer.net/x'],
    ['Vatan Bilgisayar Destek <x@vatanbilgisayar.com>', 'https://www.vatanbilgisayar.com/x'],
  ])('kendi sitesine götüren gerçek gönderen: %s', async (from, href) => {
    const v = await mail(from, href);
    expect(v.displayBand).toBe('low');
    expect(v.links[0].stop).toBe(false);
  });

  it.each([
    // Gönderen ve bağlantı aynı alanda, ama ad o alana ait değil.
    ['GitHub <bilgi@example.org>', 'https://example.org/reset'],
    ['GitHub <bilgi@github-destek7.com>', 'https://github-destek7.com/reset'],
    ['Garanti BBVA <bilgi@haber-merkezi7.com>', 'https://haber-merkezi7.com/x'],
    ['Gаrantibbva <bilgi@garantibbva7.com>', 'https://garantibbva7.com/x'],
    ['Destek <bilgi@example.org>', 'https://example.org/reset'],
    // Ad eşleşiyor, bağlantı başka yere gidiyor.
    ['n11 <bilgi@n11.com>', 'https://haber-merkezi7.com/x'],
  ])('taklit durdurulur: %s → %s', async (from, href) => {
    expect((await mail(from, href)).links[0].stop).toBe(true);
  });

  it('kendi alanından kart ya da kod isteyen mesaj yumuşatılmaz', async () => {
    const v = await mail(
      'Ornekmagaza7 <x@ornekmagaza7.com>',
      'https://ornekmagaza7.com/x',
      `${RESET} Kart numaranızı ve SMS doğrulama kodunu girin.`
    );
    expect(v.links[0].stop).toBe(true);
  });
});

describe('kimlik matrisi ve maskeleme', () => {
  it('listedeki kurumlarda dört koşulun hepsi doğru', async () => {
    const failures = Object.values(await identityMatrix(LISTED_BRANDS)).flatMap((r) => r.failures);
    expect(failures).toEqual([]);
  }, 30_000);

  it('hiçbir yazımda sır sızmaz', () => {
    expect(masking().failures).toEqual([]);
  });

  it.each(['Tutar 1.250,00 TL', '3 Aralık 2026', '15000 TL kazanç', 'Şifrenizi girin ve kodu bize iletin'])(
    'işaret taşıyan metin korunur: %s',
    (text) => {
      expect(maskForAi(text).masked).toBe(text);
    }
  );
});
