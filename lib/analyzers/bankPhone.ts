// Banka adına yazılmış "bu işlem size ait değilse … arayın" mesajında verilen numara
// bankanın kendi numarası mı? Gerçek bankalar da aynı cümleyi kurar; ayırt eden numaradır.
import { foldForMatch } from '@/lib/analyzers/textSpans';
import { weightOf } from '@/lib/config';
import { BRANDS } from '@/lib/data/brands';
import type { Signal } from '@/lib/types';

// Numaralar 23.12.2026'da bankaların kendi sitelerinde görüldü. Başında 0 / 90 olmadan.
const OFFICIAL_NUMBERS: Record<string, readonly string[]> = {
  akbank: ['4442525', '8502222525'],
  denizbank: ['8502220800'],
  enpara: ['8502223663'],
  garanti: ['4440333', '4440335', '2123181818'],
  halkbank: ['8502220400', '8502220401'],
  ing: ['8502220600', '2123351000'],
  isbank: ['8507240724'],
  kuveytturk: ['4440123'],
  qnb: ['8502220900', '8502221900', '8502222900'],
  teb: ['8502000666', '8502220666', '2166353535'],
  vakifbank: ['8502220724'],
  yapikredi: ['4440444', '8502220444', '4440448', '8502220448', '2123397000'],
  ziraat: ['4440000', '8502200000', '8502580000'],
};
const ALL_OFFICIAL: ReadonlySet<string> = new Set(Object.values(OFFICIAL_NUMBERS).flat());

const PHONE_RE = /(?<![\d.,])(?:(?:\+|00)?90[ .-]?|0[ .-]?)?(?:444(?:[ .-]?\d){4}|\(?[2358]\d{2}\)?(?:[ .-]?\d){7})(?![\d.,]*\d)/g;
const CALL_RE = /(?<![a-z])ara(?:yin|yiniz|yarak|yip|man|mali)[a-z]*(?!\s+gerek\s+(?:yok|kalma|bulunma))/g;
const CALL_WINDOW = 60;
// Çağrıya bu kadar yakın her numara aranacak numaradır; yoksa yalnız en yakını.
const CALL_NEAR = 15;
// Aranacak numara değil, sizin ya da işlemin numarası: "müşteri numaranız 5…",
// "kayıtlı telefonunuz 05…", "05… numaralı telefonunuza gönderildi".
const OWN_NUMBER_BEFORE_RE =
  /(?:(?:musteri|kayit|itiraz|basvuru|referans|takip|islem|siparis|police|hesap|abone|sozlesme|dosya)\s+(?:no|numara(?:niz|si|n)?)|kayitli\s+(?:cep\s+)?(?:telefon|numara)[a-z]*|telefon(?:unuz|unuza))\s*[:.]?\s*$/;
const OWN_NUMBER_AFTER_RE = /^['’]?[a-z]{0,3}\s*(?:numarali|nolu)?\s*(?:kayitli\s+)?(?:cep\s+)?telefonunuz/;
// İtiraz ya da yaptırım: okuyanı hemen aramaya iten iki kalıp.
const PRESSURE_RE =
  /(?<![a-z])(?:(?:size|tarafiniza)\s+ait\s+deg|siz\s+(?:yapma|gerceklestirme)|tarafinizca\s+(?:yapilma|gerceklestirilme)|bilginiz\s+(?:disinda|yok)|haberiniz\s+yok|tanimiyorsan|onayla(?:mi|ma)|itiraz|iptal\s+(?:icin|et)|kapatil|bloke|askiya|kisitlan|dondurul|supheli\s+(?:islem|harcama|giris))/;

/** Metindeki numaralardan yalnız aranması istenenler. */
function numbersToCall(folded: string): RegExpExecArray[] {
  const phones = [...folded.matchAll(PHONE_RE)].filter(
    (m) => !OWN_NUMBER_BEFORE_RE.test(folded.slice(Math.max(0, m.index - 40), m.index)) && !OWN_NUMBER_AFTER_RE.test(folded.slice(m.index + m[0].length))
  );
  const wanted = new Set<RegExpExecArray>();
  for (const call of folded.matchAll(CALL_RE)) {
    const near = phones
      .map((m) => ({ m, gap: m.index < call.index ? call.index - (m.index + m[0].length) : m.index - (call.index + call[0].length) }))
      .filter(({ gap }) => gap <= CALL_WINDOW)
      .sort((a, b) => a.gap - b.gap);
    near.forEach(({ m, gap }, i) => {
      if (i === 0 || gap <= CALL_NEAR) wanted.add(m);
    });
  }
  return phones.filter((m) => wanted.has(m));
}

export function bankPhoneSignal(text: string, brandId: string | undefined): Signal | undefined {
  const brand = BRANDS.find((b) => b.id === brandId && b.sector === 'bank');
  if (!brand) return undefined;
  const folded = foldForMatch(text.replace(/\p{Cf}/gu, ''));
  if (!PRESSURE_RE.test(folded)) return undefined;
  for (const m of numbersToCall(folded)) {
    const digits = m[0].replace(/\D/g, '').replace(/^(?:00)?90(?=\d{7})/, '').replace(/^0/, '');
    // Mesajda iki banka anılabilir: hangisinin olursa olsun gerçek banka numarası tuzak değildir.
    if (ALL_OFFICIAL.has(digits)) continue;
    // Numarası listede olmayan bankada yalnız cep telefonu işarettir.
    if (!OFFICIAL_NUMBERS[brand.id] && !/^5\d{9}$/.test(digits)) continue;
    return {
      id: 'official_source.phone',
      category: 'official_source',
      severity: 'medium',
      weight: weightOf('official_source.phone'),
      title: 'Aranması istenen numara bankanın bilinen numarası değil',
      detail: `Mesaj ${brand.name} adına yazılmış ve sizi hemen bir numarayı aramaya yönlendiriyor, ama bu numara bankanın bilinen müşteri hattı değil. Kartınızın arkasındaki numarayı arayın.`,
      evidence: m[0].trim(),
      source: 'rule',
    };
  }
  return undefined;
}
