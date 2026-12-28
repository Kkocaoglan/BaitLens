// Kurum adı gerektirmeyen dolandırıcılık kalıpları. Her kural en az iki ayrı olgu
// arar (ör. ücret + işe alım): tek sözcük günlük yazışmada da geçer.
//
// Dürüst sınır (23.12.2026): bu kalıplar, bakılmamış 80 iletilik Türkçe sette yakalamayı
// artırmadı (8/40 → 8/40); 14.946 iletilik gerçek kutuda da yeni uyarı üretmedi. Bilinen
// tuzakları açıklar, yeni ifadelere genellemez. Buraya kalıp yığmak çözüm değildir.
//
// Denenip bırakılan: "bilgi ya da ödeme isteyen bağlantı gönderenle ilgisiz siteye gidiyor".
// Aynı ölçümde kazanç 0, gerçek kutuda 18 yanlış uyarı.
import { foldForMatch } from '@/lib/analyzers/textSpans';
import { weightOf } from '@/lib/config';
import type { Signal } from '@/lib/types';

const AMOUNT = String.raw`\d[\d.,]{0,24}\s*(?:tl|lira|₺|usd|usdt|dolar|euro|\$|€)`;

/** Olgular aynı 260 karakterlik pencerede birlikte geçiyor mu? */
function near(text: string, facts: readonly RegExp[]): string | undefined {
  const first = new RegExp(facts[0].source, 'g');
  for (const m of text.matchAll(first)) {
    const window = text.slice(Math.max(0, m.index - 130), m.index + m[0].length + 130);
    if (facts.every((f) => f.test(window))) return m[0];
  }
  return undefined;
}

interface Pattern {
  id: string;
  title: string;
  detail: string;
  facts: readonly RegExp[][];
}

const PATTERNS: readonly Pattern[] = [
  {
    id: 'lang.guaranteed_return',
    title: 'Garantili yüksek kazanç vaadi',
    detail:
      'Mesaj kısa sürede sabit ya da garantili kazanç vaat ediyor. Hiçbir gerçek yatırım bunu garanti edemez; bu, sahte yatırım tuzaklarının en belirgin işaretidir.',
    facts: [
      [/(?:garanti|sabit|kesin|risksiz|guvence)[a-z]*/, /(?:haftalik|gunluk|aylik)/, /(?:%\s?\d|yuzde\s+\d|\d\s?%)/, /(?:kazanc|getiri|kar\b|yatirim|ortak)/],
      [/(?:zarar|kayb)[a-z]*\s+(?:[a-z]+\s+){0,2}(?:karsil|ustlen|telafi)[a-z]*/, /(?:yatirim|paket|islem|portfoy|bakiye)/],
      [/guaranteed\s+(?:returns?|profits?)/, /(?:daily|weekly|monthly|%)/],
    ],
  },
  {
    id: 'lang.job_fee',
    title: 'İş için önce para isteniyor',
    detail:
      'İş ya da başvuru için teminat, kayıt ücreti ya da malzeme bedeli isteniyor. Gerçek işveren adaydan para istemez.',
    facts: [
      [
        /(?:teminat|basvuru\s+ucret|kayit\s+ucret|malzeme\s+bedel|egitim\s+ucret|dosya\s+masraf)[a-z]*/,
        new RegExp(AMOUNT),
        /(?:evden|evde|calis|personel|is\s+basvuru|is\s+ilan|eleman|paketleme|kontenjan|gunluk\s+ode)/,
        // "Ödeme alınmıştır" bir kayıttır, istek değildir.
        /(?:yatir(?!il(?:di|mis))|ode(?!me(?:niz|ler|leriniz)?\s+(?:alin|yapil)(?:di|mis)|n(?:di|mis))|aliyoruz|gonder(?!il(?:di|mis))|alinir|alinmaktadir)/,
      ],
    ],
  },
  {
    id: 'lang.bank_change',
    title: 'Ödemenin yeni bir hesaba yapılması isteniyor',
    detail:
      'Mesaj banka bilgilerinin değiştiğini söyleyip ödemeyi yeni bir hesaba istiyor. Fatura dolandırıcılığı böyle yapılır; ileti tanıdığınız bir adresten gelse bile hesap ele geçirilmiş olabilir. Ödemeden önce firmayı bu mesajdaki değil, sizde kayıtlı numaradan arayın.',
    facts: [
      [
        // "yeni IBAN'ımıza ödeyin", "yeni hesap numaramıza havale yapın"
        /yeni\s+(?:banka\s+)?(?:iban|hesap|hesab)[a-z'’]*\s+(?:[a-z'’]+\s+){0,3}(?:ode(?!n(?:di|mis))|yatir(?!il(?:di|mis))|gonder(?!il(?:di|mis))|aktar(?!il(?:di|mis))|havale|eft|yap(?:in|iniz|manizi|alim|abilir))[a-z]*/,
        /(?:degis|guncellen|yenilen|gectik|gecti\b)/,
        /(?:banka|iban)/,
        /(?:fatura|odeme|bakiye|tutar|cari|siparis|proforma)/,
      ],
      [
        /(?:new|updated)\s+(?:bank\s+)?(?:account|iban|bank\s+details)/,
        /(?:bank(?:ing)?\s+(?:details|account|information)|iban)[a-z]*\s+(?:[a-z]+\s+){0,3}(?:changed|updated)|(?:changed|updated)\s+(?:our|the)\s+bank/,
        /(?:invoice|payment|remit|transfer|wire)/,
        /(?:please|kindly|must|should)/,
      ],
    ],
  },
  {
    id: 'lang.money_mule',
    title: 'Banka hesabınızı kullandırmanız isteniyor',
    detail:
      'Hesabınızın başkasının parası için kullanılması ve karşılığında ücret öneriliyor. Bu, suç gelirini aktarmaktır; hesap sahibi hukuken sorumlu tutulabilir.',
    facts: [
      [
        /(?:banka\s+)?hesab(?:iniz|in|inizi|ini)[a-z]*\s+(?:[a-z]+\s+){0,4}(?:kullan|kirala|kabul)[a-z]*/,
        /(?:gunluk|sabit|komisyon|yuzde|%|her\s+gun|haftalik)/,
        // "Ek ücret alınmaz" size para vaat etmez.
        /(?:(?:ucret|komisyon)(?!(?:siz|suz)|[a-z]*\s+(?:[a-z]+\s+)?(?:alinma[mz]|yok|kesilme[mz]|odeme[mz]|yansitilma[mz]))|kazan|oduyoruz|odeme(?![mz]))/,
      ],
    ],
  },
  {
    id: 'lang.gift_card_favor',
    title: 'Gizlice hediye kartı alınması isteniyor',
    detail:
      'Tanıdık ya da yönetici gibi yazan biri hediye kartı almanızı ve bunu başkasına söylememenizi istiyor. Kişiyi bildiğiniz numaradan arayıp doğrulayın.',
    facts: [
      [/(?:hediye|dijital|oyun|steam|google\s+play|itunes)\s+(?:[a-z]+\s+)?(?:kart|kod)[a-z]*/, /(?:alabil|satin\s+al|alir\s+misin|alman)/, /(?:surpriz|soyleme|yazmayalim|aramizda|kimse|gizli|toplantidayim|musait)/],
      [/gift\s+cards?/, /(?:buy|purchase|get|pick\s+up)/, /(?:surprise|confidential|don'?t\s+tell|keep\s+this|in\s+a\s+meeting)/],
    ],
  },
  {
    id: 'lang.stranded_friend',
    title: 'Tanıdık gibi yazıp acil para istiyor',
    detail:
      'Telefonunun bozulduğunu ya da bankasına giremediğini söyleyip para isteyen mesaj. Hesap ele geçirilmiş olabilir; kişiyi eski numarasından arayın.',
    facts: [
      [
        /(?:telefon(?:um|u|)[a-z]*\s+(?:[a-z]+\s+){0,2}(?:dus|kiril|bozul|calin|kayb|gitti)[a-z]*|(?:banka|hesab|mobil)[a-z]*\s+(?:[a-z]+\s+){0,2}girem[a-z]*|yeni\s+numaram)/,
        /(?:yolla|gonder|at|havale|eft|aktar)[a-z]{0,20}(?:abilir|ebilir|ir\s+mi|ar\s+mi|sana|saniz|iver)/,
        new RegExp(`${AMOUNT}|para\\b|borc`),
      ],
    ],
  },
  {
    id: 'lang.viewing_deposit',
    title: 'Görmeden ön ödeme isteniyor',
    detail:
      'Ev, araç ya da ürün görülmeden kapora ya da randevu ücreti isteniyor. Sahte ilanlarda para alındıktan sonra ilan kapanır.',
    facts: [
      [/(?:on\s+odeme|kapora|depozito)[a-z]*/, /(?:randevu|gosterim|gormek|gostermek|siraya)/, /(?:kesinles|ayir|iade|onayla|oncelik)/, /(?:daire|\bev\b|evi|kira|arac|ilan|yazlik|villa)/],
    ],
  },
  {
    id: 'lang.return_transfer',
    title: 'Hesabınıza gelen parayı geri göndermeniz isteniyor',
    detail:
      'Hesabınıza "deneme" ya da "yanlışlıkla" gelen parayı başka yere göndermeniz isteniyor. Bu para çoğu zaman başka bir kurbandan gelir; iadeyi yalnız bankanız üzerinden yapın.',
    facts: [
      [/hesab(?:iniza|ina)\s+(?:[a-z]+\s+){0,3}(?:gelen|gonder|yatan|yatir|aktar)[a-z]*/, /(?:deneme|test|yanlislikla|sehven|kontrol)/, /(?:iade(?:si|sini)?\s+(?:[a-z]+\s+){0,2}(?:ed(?!il(?:di|mis|ecek))|et(?!ti)|rica|gerek|lazim|yap(?!il(?:di|mis|acak)))|geri\s+(?:gonder|yolla|aktar)(?!il(?:di|mis|ecek|acak)))/, /(?:tutar|para|ucret|odeme|tl\b)/],
    ],
  },
  {
    id: 'lang.archive_invoice',
    title: 'Fatura sıkıştırılmış ya da çalıştırılabilir dosyada',
    detail:
      'Fatura ya da belge ZIP, RAR, ISO, HTML ya da program dosyası olarak gönderilmiş. Gerçek faturalar genelde PDF olarak gelir; bu dosyalar zararlı yazılım taşıyabilir.',
    // Bağlantıdaki "fatura.html" bir web sayfasıdır; ek olarak anılan .html ise tuzaktır.
    facts: [[/[\w-]{1,80}\.(?:zip|rar|7z|iso|img|exe|scr|js|vbs|lnk)\b|(?<![\w./=&?%-])[\w.-]{1,255}\.html?\b/, /(?:fatura|dekont|ekstre|makbuz|siparis|sozlesme|invoice|receipt|statement|payment)/, /(?:ekte|ekli|ilisik|attach|enclosed)/]],
  },
];

// Kurum adı vermeden "hesabınızda sorun var, şu sayfada giriş yapın" diyen tuzaklar. Tek
// başına bahane ("kutunuz dolu") ya da tek başına istek ("giriş yapın") yetmez; ikisi ve
// bir bağlantı birlikte aranır.
const SIGN_IN = String.raw`(?:giris\s+yap|oturum[a-z]*\s+(?:ac|yenile)|dogrula|onayla(?!n)|log\s?in|sign(?:ing)?\s?in|verify|validate|confirm)`;
const ACCOUNT_LURES: readonly RegExp[][] = [
  [
    /(?:posta\s+kutu|e-?posta\s+(?:hesab|kota)|mail\s?box|webmail|inbox)[a-z]*/,
    /(?:%\s?\d+\s+dolu|\bdol(?:u|du|mus|mak)[a-z]*|kota[a-z]*\s+(?:[a-z]+\s+)?(?:as|dol)|geri\s+cevril|askiya|kapatil|silinecek|\bfull\b|exceeded|(?:almost|nearly)\s+full|deactivat|suspend|undelivered|pending\s+messages)/,
    new RegExp(`${SIGN_IN}|kota[a-z]*\\s+(?:artir|yukselt)|devam\\s+ed|upgrade|increase|release|keep\\s+(?:your|the)`),
  ],
  [
    /(?:belge|dosya|sozlesme|tablo|dokuman|sesli\s+mesaj|faks|document|shared\s+file|voice\s?mail|voice\s+message|\bfax\b)[a-z]*/,
    /(?:(?:e-?posta|kurumsal|is)\s+hesab|(?:work|office|business|company|e-?mail)\s+(?:e-?mail|account|address)|e-?posta\s+(?:adres|sifre))[a-z]*/,
    /(?:giris\s+yap|oturum\s+ac|log\s?in|sign(?:ing)?\s?in)/,
  ],
  // "Sizinle bir belge paylaşıldı, görüntülemek için oturum açın"
  [
    /(?:belge|dosya|sozlesme|tablo|dokuman|document|\bfile\b)[a-z]*/,
    /(?:sizinle|size|seninle)\s+[^.!?]{0,60}paylas(?:ti|ildi|iyor|mis)|shared\s+(?:a|an|the|this)?\s*(?:[a-z]+\s+){0,3}with\s+you|has\s+shared/,
    /(?:goruntule|incele|ac(?:mak|abilmek)|indir|eris)[a-z]*\s+icin\s+(?:[a-z]+\s+){0,3}(?:giris\s+yap|oturum[a-z]*\s+ac)|(?:log|sign)\s?in\s+to\s+(?:view|open|access|download)/,
  ],
  [
    /(?:paket|kargo|gonderi|teslimat|parcel|package|shipment|delivery)[a-z]*/,
    /(?:teslim\s+edileme|dagitima\s+cikarilama|adres[a-z]*\s+(?:[a-z]+\s+)?(?:eksik|hatali|yanlis|bulunama)|(?:incomplete|incorrect|invalid|missing)\s+(?:delivery\s+)?address|(?:could|can)\s?not\s+(?:be\s+)?deliver|failed\s+delivery|delivery\s+(?:attempt\s+)?failed)/,
    /(?:adres[a-z]*\s+(?:[a-z]+\s+)?(?:tamamla|guncelle|dogrula|onayla|duzelt)|(?:update|confirm|verify|complete)\s+(?:your\s+)?(?:delivery\s+|shipping\s+)?(?:address|details|information)|(?:ucret|odeme|fee|payment)[a-z]*)/,
  ],
];

/** Bağlantılı iletide hesap/teslimat bahanesiyle giriş ya da bilgi isteği. */
export function accountLureSignal(text: string, hasLink: boolean): Signal | undefined {
  if (!hasLink) return undefined;
  const folded = foldForMatch(text.replace(/\p{Cf}/gu, '').replace(/https?:\/\/\S+/gi, ' ')).replace(/\s+/g, ' ');
  const evidence = ACCOUNT_LURES.map((facts) => near(folded, facts)).find(Boolean);
  if (!evidence) return undefined;
  return {
    id: 'lang.account_lure',
    category: 'language',
    severity: 'medium',
    weight: weightOf('lang.account_lure'),
    title: 'Sorun bahanesiyle giriş ya da bilgi isteniyor',
    detail:
      'Mesaj posta kutusu, belge ya da teslimat sorunu olduğunu söyleyip bağlantıdan giriş yapmanızı ya da bilgi vermenizi istiyor. Bu kalıp hesap çalmak için çok kullanılır; hizmeti kendi adresinden açıp kontrol edin.',
    evidence,
    source: 'rule',
  };
}

export function scamPatternSignals(text: string): Signal[] {
  const folded = foldForMatch(text.replace(/\p{Cf}/gu, '')).replace(/\s+/g, ' ');
  const out: Signal[] = [];
  for (const p of PATTERNS) {
    const evidence = p.facts.map((facts) => near(folded, facts)).find(Boolean);
    if (!evidence) continue;
    out.push({ id: p.id, category: 'language', severity: 'high', weight: weightOf(p.id), title: p.title, detail: p.detail, evidence, source: 'rule' });
  }
  return out;
}
