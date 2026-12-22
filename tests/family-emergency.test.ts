// "Baba kaza yaptım, para gönder" kalıbı: yakınlık + kötü haber + aktarma isteği +
// baskı birlikte aranır. Meşru örneklerde bunlardan en az biri eksiktir.
import { describe, expect, it } from 'vitest';
import { analyze } from '@/lib/pipeline';

const report = (text: string) =>
  analyze(
    { text, options: { aiEnabled: false, followRedirects: false } },
    { usomLookup: false, domainAgeLookup: false, certLookup: false, pageInspection: false }
  );

describe('yakın kılığında acil para isteği', () => {
  it.each([
    'Baba ben Emre, başım dertte kaza yaptım, karşı taraf 7.500 TL istiyor yoksa karakola gidecekmiş. Lütfen kimseye söylemeden bu hesaba gönder.',
    'Anne birine çarptım, şikayetçi olmasın diye 20.000 TL lazım, hemen bu IBANa yatırır mısın',
    'Oğlunuz kaza yaptı, ameliyat için derhal 50.000 TL göndermeniz gerekiyor.',
    'Dedecim gözaltındayım, babama söyleme. Kefalet parasını şu hesaba atabilir misin?',
    'ANNE KARAKOLDAYIM ACİL 5.000 TL GÖNDER, TELEFONUM KAPALI',
  ])('yakalar: %s', async (text) => {
    const result = await report(text);
    expect(result.signals.some((s) => s.id === 'lang.urgent_money' && s.weight >= 0.4)).toBe(true);
    expect(result.band).not.toBe('low');
  });

  it.each([
    'Baba kaza yaptım ama iyiyim, çekici 2.000 TL tuttu. Akşam konuşuruz.',
    'Anne hastanedeyim, dedemin yanındayım. Gelirken su getirir misin?',
    'Baba hastanedeyim, muayene 500 TL. Gönderir misin?',
    'Abi ameliyat iyi geçti, kimseye söyleme sürpriz olsun, fotoğrafları gönderirim.',
    'Kardeşim kazaya karışmış, tutanağı sigortaya hemen gönder.',
    'Polis uyardı: "Oğlunuz kaza yaptı, hemen para gönderin" diyenlere inanmayın.',
    'Annem ameliyat oldu, hastaneye 3.000 TL yatırdım, makbuzu sana yolladım.',
  ])('susar: %s', async (text) => {
    expect((await report(text)).band).toBe('low');
  });
});
