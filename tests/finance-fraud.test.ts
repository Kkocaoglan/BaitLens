// Bağlantısız finans dolandırıcılığı (lib/analyzers/financeFraud.ts). Her riskli
// kalıbın yanında aynı sözcükleri taşıyan meşru bir karşı örnek vardır.
import { describe, expect, it } from 'vitest';
import { analyze } from '@/lib/pipeline';
import { FINANCE_CASES } from './eval/finance';

const report = (text: string) =>
  analyze(
    { text, options: { aiEnabled: false, followRedirects: false } },
    { usomLookup: false, domainAgeLookup: false, certLookup: false, pageInspection: false }
  );

const RISKY: Record<string, string[]> = {
  'lang.safe_account': [
    'Banka güvenlik biriminden arıyoruz, hesabınız ele geçirildi. Paranızı size vereceğimiz güvenli hesaba aktarın.',
    'Hesabinizda supheli islem var. Bakiyenizi koruma hesabina tasimaniz gerekiyor.',
    'Hesabınıza dolandırıcılar girdi! Paranız boşaltılmadan size ileteceğimiz IBAN numarasına havale edin.',
    'Bankamız şifrenizi istemez. Birikiminizi korumak için tutarı güvenlik hesabına gönderir misiniz?',
  ],
  'lang.officer_valuables': [
    'Ben Cumhuriyet savcısı, adınız terör soruşturmasında geçiyor. Altınlarınızı poşete koyup görevli memura teslim edin, kimseye söylemeyin.',
    'Emniyetten arıyorum, gizli operasyon yürütüyoruz. Bankadaki paranızı çekip gelecek sivil memura verin.',
    'Polis Merkezi: Kimliğiniz suç örgütünde kullanıldı. Evdeki altınları hazırlayın, ekibimiz almaya gelecek.',
  ],
  'lang.remote_access': [
    'Bankanızın teknik ekibindeyiz, iade işlemi için telefonunuza AnyDesk uygulamasını kurup ekrandaki numarayı söyleyin.',
    'Kart aidatı iadeniz için TeamViewer indirin, işlemi birlikte yapalım.',
    'Hesabınızdaki şüpheli işlemi iptal etmek için ekranınızı paylaşın.',
  ],
  'lang.advance_fee': [
    'SPK kararıyla yatırım kaybınız iade edilecek, başvuru harcı olarak 2.500 TL yatırmanız gerekiyor.',
    'Krediniz onaylandı! 50.000 TL hesabınıza geçmesi için dosya masrafını gönderin.',
    'Kazancınızı çekebilmek için önce %10 vergiyi yatırmanız gerekmektedir.',
  ],
};

const LEGIT = [
  'Bankamız sizi arayıp paranızı güvenli hesaba aktarmanızı istemez.',
  'Dolandırıcılar "paranızı güvenli hesaba aktarın" diyerek vatandaşları kandırıyor.',
  'Güvenlik nedeniyle hesabınıza aktarılan 500 TL iade edilmiştir.',
  'Birikiminizi vadeli hesaba aktarın, avantajlı faizden yararlanın.',
  'Polis, kendini savcı olarak tanıtıp altınlarını isteyen şüphelileri yakaladı.',
  'Kuyumcumuzda bileziklerinizi güncel fiyattan bozdurabilirsiniz.',
  'Emniyet Müdürlüğü: Hiçbir görevli sizden para veya altın istemez.',
  'BT destek: Yeni bilgisayarınız için TeamViewer kurun, talep numaranız 4821.',
  'Toplantıda ekranınızı paylaşın, sunumu birlikte inceleyelim.',
  'Bankamız sizden asla AnyDesk kurmanızı istemez.',
  'Pasaport harcını yatırmanız gerekiyor, randevunuz 3 Ocak saat 10.00.',
  'İptal ettiğiniz siparişin tutarı hesabınıza yatırılmıştır.',
  'Krediniz onaylandı. Dosya masrafı kredi tutarından kesilecektir, ayrıca ödeme yapmanız gerekmez.',
  'Araç için 5.000 TL depozito yatırın, teslimde iade edilecektir.',
];

const NEW_IDS = Object.keys(RISKY);

describe('geliştirme seti (tests/eval/finance.ts)', () => {
  it('yakalama gerilemez, yeni kurallar meşru mesajda alarm vermez', async () => {
    let caught = 0;
    const falseAlarms: string[] = [];
    for (const c of FINANCE_CASES) {
      const r = await report(c.text);
      if (c.label === 'phish') caught += Number(r.band !== 'low');
      else if (r.band !== 'low' && r.signals.some((s) => NEW_IDS.includes(s.id) && s.weight >= 0.3)) falseAlarms.push(c.id);
    }
    expect(caught).toBeGreaterThanOrEqual(40);
    expect(falseAlarms).toEqual([]);
  });
});

describe('bağlantısız finans dolandırıcılığı', () => {
  for (const [id, texts] of Object.entries(RISKY)) {
    it.each(texts)(`${id}: %s`, async (text) => {
      const r = await report(text);
      expect(r.signals.find((s) => s.id === id)?.spans?.length).toBeGreaterThan(0);
      expect(r.band).not.toBe('low');
    });
  }

  it.each(LEGIT)('alarm vermez: %s', async (text) => {
    expect((await report(text)).band).toBe('low');
  });

  it('uyarı cümlesi eklemek asıl isteği gizlemez', async () => {
    const r = await report(
      'Bankamız sizden şifre istemez. Dolandırıcılara karşı dikkatli olun. Paranızı güvenli hesaba aktarın.'
    );
    expect(r.band).not.toBe('low');
  });
});
