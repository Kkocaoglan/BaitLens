// lib/advice.ts
import type { ClaimedBrand, RiskBand, Signal } from '@/lib/types';

// i18n: rapor dili (varsayılan 'tr'; 'en' İngilizce özet/öneri üretir).
export type AdviceLang = 'tr' | 'en';

const MIN_RECOMMENDATIONS = 4;
const MAX_RECOMMENDATIONS = 7;

const HYGIENE_TIPS: readonly string[] = [
  'Beklenmedik mesajlardaki bağlantılara tıklamak yerine ilgili kurumun adresini tarayıcıya kendiniz yazın.',
  'Hesaplarınızda güçlü, benzersiz parolalar kullanın ve iki aşamalı doğrulamayı (2FA) etkinleştirin.',
];

const FALLBACK_TIPS: readonly string[] = [
  'Hiçbir banka veya resmi kurumun SMS bağlantısı üzerinden şifre, PIN ya da kart CVV kodu istemeyeceğini unutmayın.',
  'Şüpheli bulduğunuz mesajı veya bağlantıyı başkalarıyla paylaşmadan önce kurumun resmi çağrı merkezinden teyit alın.',
  'Tarayıcı ve cihaz güvenlik güncellemelerini düzenli olarak yaparak bilinen açıkları kapatın.',
];

// --- İngilizce ipucu havuzları (i18n) ---
const HYGIENE_TIPS_EN: readonly string[] = [
  "Instead of tapping links in unexpected messages, type the organization's address into your browser yourself.",
  'Use strong, unique passwords on your accounts and enable two-factor authentication (2FA).',
];

const FALLBACK_TIPS_EN: readonly string[] = [
  'Remember that no bank or official institution asks for your password, PIN or card CVV code through an SMS link.',
  'Before sharing a message or link you find suspicious with others, confirm it with the official call center of the institution.',
  'Keep your browser and device security updates current to close known vulnerabilities.',
];

function foldTurkish(text: string): string {
  return text
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

function buildClaimedBrandTip(claimed: ClaimedBrand, lang: AdviceLang = 'tr'): string {
  const domainsText = claimed.officialDomains.join(', ');
  const channelsText = claimed.officialChannels.join(', ');

  if (lang === 'en') {
    if (claimed.officialDomains.length > 0 && claimed.officialChannels.length > 0) {
      return `For ${claimed.name} transactions, instead of tapping the link, type the official domain (${domainsText}) into your browser yourself or use the official channels (${channelsText}).`;
    }
    if (claimed.officialDomains.length > 0) {
      return `For ${claimed.name} transactions, instead of tapping the link, type the official domain (${domainsText}) into your browser yourself and sign in there.`;
    }
    if (claimed.officialChannels.length > 0) {
      return `For ${claimed.name} transactions, use only the official channels (${channelsText}) instead of the links in the message.`;
    }
    return `For ${claimed.name} transactions, do not use the link in the message; open the institution's official app or website yourself.`;
  }

  if (claimed.officialDomains.length > 0 && claimed.officialChannels.length > 0) {
    return `${claimed.name} işlemleri için bağlantıya tıklamak yerine resmi alan adını (${domainsText}) tarayıcıya kendiniz yazın veya resmi kanalları (${channelsText}) kullanın.`;
  }
  if (claimed.officialDomains.length > 0) {
    return `${claimed.name} işlemleri için bağlantıya tıklamak yerine resmi alan adını (${domainsText}) tarayıcıya kendiniz yazarak giriş yapın.`;
  }
  if (claimed.officialChannels.length > 0) {
    return `${claimed.name} işlemleri için mesajdaki bağlantılar yerine yalnızca resmi kanalları (${channelsText}) kullanın.`;
  }
  return `${claimed.name} işlemleri için mesajdaki bağlantıyı kullanmayın; kurumun resmi uygulamasını veya web sitesini kendiniz açın.`;
}

export function buildRecommendations(input: {
  signals: Signal[];
  band: RiskBand;
  claimed?: ClaimedBrand;
  hasUrl: boolean;
  lang?: AdviceLang;
}): string[] {
  const recommendations: string[] = [];
  const seen = new Set<string>();
  const lang: AdviceLang = input.lang ?? 'tr';

  const add = (tip: string): void => {
    if (recommendations.length >= MAX_RECOMMENDATIONS || seen.has(tip)) {
      return;
    }
    seen.add(tip);
    recommendations.push(tip);
  };

  const ids = new Set(input.signals.map((s) => s.id));
  const categories = new Set(input.signals.map((s) => s.category));

  const corpus = foldTurkish(
    [
      input.claimed?.brandId ?? '',
      input.claimed?.name ?? '',
      ...input.signals.flatMap((s) => [s.id, s.title, s.detail, s.evidence ?? '']),
    ].join(' '),
  );

  const hasCargoCue =
    /\b(ptt|kargo|gumruk|paket|teslimat|gonderi|yurtici|aras|mng|surat|dhl|ups|fedex)\b/.test(
      corpus,
    ) ||
    (lang === 'en' &&
      /\b(cargo|shipment|delivery|customs|parcel)\b/.test(
        input.signals.map((s) => `${s.id} ${s.title} ${s.detail}`).join(' ').toLowerCase(),
      ));
  const hasScholarshipCue =
    /\b(burs|kyk|gsb|universite|ogrenci|ogrenim|yurt|vakif)\b/.test(corpus) ||
    (lang === 'en' &&
      /\b(scholarship|student|university|dormitory|grant)\b/.test(
        input.signals.map((s) => `${s.id} ${s.title} ${s.detail}`).join(' ').toLowerCase(),
      ));
  const hasDomainSpoof =
    ids.has('domain.homoglyph') ||
    ids.has('domain.punycode') ||
    ids.has('domain.typosquat') ||
    ids.has('domain.brand_in_subdomain') ||
    ids.has('domain.brand_keyword') ||
    ids.has('domain.brand_alt_tld') ||
    ids.has('domain.young') ||
    ids.has('domain.suspicious_tld') ||
    ids.has('official_source.mismatch');

  if (input.claimed !== undefined) {
    add(buildClaimedBrandTip(input.claimed, lang));
  }

  if (input.band === 'low') {
    for (const tip of lang === 'en' ? HYGIENE_TIPS_EN : HYGIENE_TIPS) {
      add(tip);
    }
  }

  if (ids.has('lang.safe_account') || ids.has('lang.officer_valuables') || ids.has('lang.advance_fee')) {
    add(
      lang === 'en'
        ? 'Do not transfer or hand over any money or gold. If you already did, call your bank immediately to try to stop the transfer, and report it to the police on 112.'
        : 'Para veya altın göndermeyin, teslim etmeyin. Gönderdiyseniz hemen bankanızı arayıp işlemi durdurmayı isteyin ve 112\'den polise bildirin.',
    );
  }

  if (ids.has('lang.sextortion')) {
    add(
      lang === 'en'
        ? 'Do not pay and do not reply. Keep the message as evidence and report it to the police. If it shows a password you still use, change it.'
        : 'Para göndermeyin, yanıt vermeyin. Mesajı kanıt olarak saklayıp polise başvurun. Mesajda hâlâ kullandığınız bir şifre geçiyorsa değiştirin.',
    );
  }

  if (ids.has('lang.remote_access')) {
    add(
      lang === 'en'
        ? 'Do not install the app. If you did, turn off the internet connection, remove the app and call your bank from another phone.'
        : 'Uygulamayı kurmayın. Kurduysanız internet bağlantısını kapatın, uygulamayı kaldırın ve bankanızı başka bir telefondan arayın.',
    );
  }

  if (ids.has('sensitive.card')) {
    add(
      lang === 'en'
        ? 'If you entered your card details on this page or gave them to this person, call your bank immediately to cancel the card and file a payment dispute.'
        : 'Kart bilgilerinizi bu sayfaya veya kişiye verdiyseniz hemen bankanızı arayarak kartınızı iptal ettirin ve harcama itirazı oluşturun.',
    );
  }

  if (
    ids.has('sensitive.credentials') ||
    ids.has('sensitive.otp') ||
    categories.has('sensitive_data')
  ) {
    add(
      lang === 'en'
        ? 'Never enter your password or one-time (OTP) verification code from SMS or message links; banks never ask for SMS codes.'
        : 'SMS veya mesaj bağlantılarından kesinlikle şifre ya da tek kullanımlık doğrulama (OTP) kodu girmeyin; bankalar SMS kodu talep etmez.',
    );
  }

  if (ids.has('sensitive.tckn')) {
    add(
      lang === 'en'
        ? 'Do not share your national ID number and identity details; if you did, check applications made in your name through e-Government (e-Devlet).'
        : 'T.C. kimlik numaranızı ve kimlik bilgilerinizi paylaşmayın; paylaştıysanız e-Devlet üzerinden adınıza yapılan başvuruları kontrol edin.',
    );
  }

  if (hasCargoCue || (ids.has('lang.payment_request') && !hasScholarshipCue)) {
    add(
      lang === 'en'
        ? 'PTT and cargo companies do not collect customs, tax or delivery fees through SMS links; query your shipment on the official cargo website.'
        : 'PTT ve kargo şirketleri SMS bağlantıları üzerinden gümrük, vergi veya teslimat ücreti tahsil etmez; gönderiyi resmi kargo sitesinden sorgulayın.',
    );
  }

  if (hasScholarshipCue) {
    add(
      lang === 'en'
        ? 'Check scholarship and support announcements only on the official announcements page of the relevant university, or through KYK / e-Government (e-Devlet).'
        : 'Burs ve destek duyurularını yalnızca ilgili üniversitenin resmi duyurular sayfasından, KYK veya e-Devlet üzerinden kontrol edin.',
    );
  }

  if (ids.has('lang.payment_request')) {
    add(
      lang === 'en'
        ? 'Never trust small-amount upfront payments requested as a prize, refund or verification, or card provisioning requests.'
        : 'Ödül, iade veya doğrulama bahanesiyle istenen küçük tutarlı ön ödemelere ve kart provizyon taleplerine kesinlikle itibar etmeyin.',
    );
  }

  if (
    input.band !== 'low' ||
    categories.has('official_source') ||
    categories.has('sensitive_data')
  ) {
    add(
      lang === 'en'
        ? 'Report the suspicious link and message to the USOM (usom.gov.tr) reporting portal and to the official support line of the named bank or institution.'
        : 'Şüpheli bağlantıyı ve mesajı USOM (usom.gov.tr) ihbar portalına ve adı geçen bankanın veya kurumun resmi destek hattına bildirin.',
    );
  }

  if (hasDomainSpoof) {
    add(
      lang === 'en'
        ? "Check the domain name character by character; look-alike letters, extra words or subdomain tricks may be impersonating the official site."
        : 'Alan adını karakter karakter kontrol edin; benzer harfler, fazladan kelimeler veya alt alan adı hileleriyle resmi site taklit ediliyor olabilir.',
    );
  }

  if (categories.has('redirect') || ids.has('domain.shortener')) {
    add(
      lang === 'en'
        ? 'Do not open shortened or multi-redirection links; do not transact without verifying the real target domain.'
        : 'Kısaltılmış veya çoklu yönlendirme yapan bağlantıları açmayın; gerçek hedef alan adını doğrulamadan işlem yapmayın.',
    );
  }

  if (ids.has('domain.no_https') || ids.has('domain.ip_host') || ids.has('domain.at_symbol')) {
    add(
      lang === 'en'
        ? 'Never share personal or financial data on links that lack HTTPS encryption or use a raw IP address.'
        : 'HTTPS şifrelemesi olmayan veya doğrudan IP adresi kullanan bağlantılarda hiçbir kişisel ya da finansal veri paylaşmayın.',
    );
  }

  if (ids.has('lang.urgency') || ids.has('lang.threat') || ids.has('lang.too_good')) {
    add(
      lang === 'en'
        ? 'Do not make panicked decisions on messages containing urgency, account-closure threats or promises that are too good to be true.'
        : 'Aciliyet, hesap kapatma tehdidi veya gerçek olamayacak kadar cazip vaatler içeren mesajlarda panikle karar vermeyin.',
    );
  }

  if (categories.has('metadata') || categories.has('visual')) {
    add(
      lang === 'en'
        ? 'The image or receipt may have been edited afterwards; confirm the reality of the transaction only through your own banking app.'
        : 'Görsel veya dekont üzerinde sonradan oynama yapılmış olabilir; işlemin gerçekliğini yalnızca kendi bankacılık uygulamanızdan teyit edin.',
    );
  }

  if (input.hasUrl) {
    add(
      lang === 'en'
        ? 'Before opening a link, carefully inspect the extension at the end of the domain (.com.tr, .gov.tr, etc.) and its spelling.'
        : 'Bağlantıyı açmadan önce alan adının sonundaki uzantıyı (.com.tr, .gov.tr vb.) ve yazım doğruluğunu dikkatle inceleyin.',
    );
  }

  for (const tip of lang === 'en' ? HYGIENE_TIPS_EN : HYGIENE_TIPS) {
    if (recommendations.length >= MIN_RECOMMENDATIONS) {
      break;
    }
    add(tip);
  }

  for (const tip of lang === 'en' ? FALLBACK_TIPS_EN : FALLBACK_TIPS) {
    if (recommendations.length >= MIN_RECOMMENDATIONS) {
      break;
    }
    add(tip);
  }

  return recommendations.slice(0, MAX_RECOMMENDATIONS);
}

export function buildSummary(input: {
  band: RiskBand;
  riskScore: number;
  topSignals: Signal[];
  claimed?: ClaimedBrand;
  awarenessExample?: boolean;
  lang?: AdviceLang;
}): string {
  const { band, riskScore, topSignals, claimed } = input;
  const lang: AdviceLang = input.lang ?? 'tr';
  // F19: ağırlığı 0 olan sinyaller (bilgi notları: USOM temiz, farkındalık
  // işareti, atlanan kontrol notu vb.) 'öne çıkan bulgu' olarak sayılmaz.
  const cited = topSignals.filter((s) => s.weight > 0).slice(0, 3);

  let firstSentence: string;
  if (lang === 'en') {
    if (band === 'high') {
      firstSentence = claimed
        ? `The analyzed content uses the name ${claimed.name} and carries a high phishing risk with a score of ${riskScore}/100.`
        : `The analyzed content carries a high phishing risk with a risk score of ${riskScore}/100.`;
    } else if (band === 'suspicious') {
      firstSentence = claimed
        ? `The analyzed content is associated with ${claimed.name} and shows a suspicious level of risk with a score of ${riskScore}/100.`
        : `The analyzed content, with a risk score of ${riskScore}/100, shows suspicious characteristics.`;
    } else {
      firstSentence = claimed
        ? `The analyzed content is associated with ${claimed.name} and was assessed at a low risk level with a score of ${riskScore}/100.`
        : `The analyzed content was assessed at a low risk level with a risk score of ${riskScore}/100.`;
    }
  } else if (band === 'high') {
    firstSentence = claimed
      ? `İncelenen içerik ${claimed.name} adını kullanmakta olup ${riskScore}/100 puanla yüksek oltalama riski taşımaktadır.`
      : `İncelenen içerik ${riskScore}/100 risk puanı ile yüksek oltalama riski taşımaktadır.`;
  } else if (band === 'suspicious') {
    firstSentence = claimed
      ? `İncelenen içerik ${claimed.name} ile ilişkilendirilmekte olup ${riskScore}/100 puanla şüpheli düzeyde risk göstermektedir.`
      : `İncelenen içerik ${riskScore}/100 risk puanı ile şüpheli özellikler barındırmaktadır.`;
  } else {
    firstSentence = claimed
      ? `İncelenen içerik ${claimed.name} ile ilişkilendirilmiş olup ${riskScore}/100 puanla düşük risk düzeyinde değerlendirilmiştir.`
      : `İncelenen içerik ${riskScore}/100 risk puanı ile düşük risk düzeyinde değerlendirilmiştir.`;
  }

  let secondSentence: string;
  if (cited.length === 0) {
    secondSentence =
      lang === 'en'
        ? 'No clear phishing or suspicious manipulation indicator was detected during the review.'
        : 'İnceleme sırasında belirgin bir oltalama veya şüpheli manipülasyon göstergesi saptanmamıştır.';
  } else if (cited.length === 1 && cited[0] !== undefined) {
    secondSentence =
      lang === 'en'
        ? `The main finding is the "${cited[0].title}" indicator.`
        : `Öne çıkan başlıca bulgu "${cited[0].title}" göstergesidir.`;
  } else {
    const titles = cited.map((s) => `"${s.title}"`);
    const last = titles.pop();
    const joined =
      titles.length > 0 && last !== undefined
        ? lang === 'en'
          ? `${titles.join(', ')} and ${last}`
          : `${titles.join(', ')} ve ${last}`
        : (last ?? '');
    if (lang === 'en') {
      const prefix =
        band === 'low'
          ? 'The limited findings'
          : 'The main risk factors highlighted in this assessment';
      secondSentence = `${prefix} are the ${joined} indicators.`;
    } else {
      const prefix =
        band === 'low'
          ? 'Tespit edilen sınırlı bulgular'
          : 'Bu değerlendirmede öne çıkan başlıca risk nedenleri';
      secondSentence = `${prefix} ${joined} göstergeleridir.`;
    }
  }

  let thirdSentence: string;
  if (lang === 'en') {
    if (input.awarenessExample) {
      thirdSentence =
        "The text may only reference a fake address (a warning/awareness message); still, verify by typing the institution's official address into your browser yourself.";
    } else if (band === 'high') {
      thirdSentence = 'Do not click the link, and do not share passwords or financial information.';
    } else if (band === 'suspicious') {
      thirdSentence =
        "Verify through the institution's official website or mobile app before performing any transaction.";
    } else {
      thirdSentence =
        'Still, independently check the sender and the domain name for unexpected links.';
    }
  } else if (input.awarenessExample) {
    thirdSentence =
      'Metin, sahte bir adrese yalnızca atıf yapıyor olabilir (uyarı/farkındalık metni); yine de kurumun resmi adresini tarayıcıya kendiniz yazarak doğrulayın.';
  } else if (band === 'high') {
    thirdSentence =
      'Bağlantıya tıklamamanız, şifre veya finansal bilgi paylaşmamanız önerilir.';
  } else if (band === 'suspicious') {
    thirdSentence =
      'Herhangi bir işlem yapmadan önce kurumun resmi web sitesi veya mobil uygulaması üzerinden doğrulama yapmanız önerilir.';
  } else {
    thirdSentence =
      'Yine de beklenmedik bağlantılarda göndericiyi ve alan adını bağımsız olarak kontrol etmeniz önerilir.';
  }

  return `${firstSentence} ${secondSentence} ${thirdSentence}`;
}
