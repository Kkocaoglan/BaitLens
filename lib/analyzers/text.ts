// lib/analyzers/text.ts

import {
  matchAdvanceFee,
  matchOfficerValuables,
  matchRemoteAccess,
  matchSafeAccount,
  remoteAccessIsWeak,
} from '@/lib/analyzers/financeFraud';
import { latinizeLookalikes } from '@/lib/analyzers/homoglyph';
import { matchSextortion } from '@/lib/analyzers/sextortion';
import { CREDENTIALS_WEAK_WEIGHT, REWARD_REQUEST_WEIGHT, IBAN_MENTION_WEIGHT, THREAT_MENTION_WEIGHT, REMOTE_ACCESS_WEAK_WEIGHT, weightOf } from '@/lib/config';
import { findBrandsInText } from '@/lib/data/brands';
import type { Signal, SignalCategory, TextSpan } from '@/lib/types';

export interface RawSpan {
  start: number;
  end: number;
}

interface RuleDefinition {
  id: string;
  category: SignalCategory;
  title: string;
  detail: string;
  match: (folded: string) => RawSpan[];
}

import { foldForMatch, stripInvisibleChars, indicesToSpans, remapSpanToOriginal, buildNormalizedMatchText, mapSpanBack, severityFromWeight, collectRegexSpans, mergeAndBuildSpans } from './textSpans';

function isValidTckn(digits: string): boolean {
  if (digits.length !== 11 || digits.charAt(0) === '0') {
    return false;
  }
  const nums: number[] = [];
  for (let i = 0; i < 11; i++) {
    const code = digits.charCodeAt(i) - 48;
    if (code < 0 || code > 9) return false;
    nums.push(code);
  }
  const d0 = nums[0] ?? 0;
  const d1 = nums[1] ?? 0;
  const d2 = nums[2] ?? 0;
  const d3 = nums[3] ?? 0;
  const d4 = nums[4] ?? 0;
  const d5 = nums[5] ?? 0;
  const d6 = nums[6] ?? 0;
  const d7 = nums[7] ?? 0;
  const d8 = nums[8] ?? 0;
  const d9 = nums[9] ?? 0;
  const d10 = nums[10] ?? 0;

  const oddSum = d0 + d2 + d4 + d6 + d8;
  const evenSum = d1 + d3 + d5 + d7;
  const check10 = (((oddSum * 7 - evenSum) % 10) + 10) % 10;
  if (d9 !== check10) return false;

  const check11 = (oddSum + evenSum + d9) % 10;
  return d10 === check11;
}

const URGENCY_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])son\s+\d+\s+(?:saat[a-z]*|dakika[a-z]*|dk|gun[a-z]*|saniye[a-z]*|sn|hafta[a-z]*)(?![a-z0-9])/,
  /(?<![a-z0-9])\d+\s+(?:saat|dakika|dk|gun)\s+(?:icinde|icerisinde|zarfinda)(?![a-z0-9])/,
  /(?<![a-z0-9])hemen(?:cecik)?(?![a-z0-9])/,
  /(?<![a-z0-9])acil(?:en|iyet[a-z]*|dir)?(?![a-z0-9])/,
  /(?<![a-z0-9])derhal(?![a-z0-9])/,
  /(?<![a-z0-9])bugun\s+son\s+gun[a-z]*(?![a-z0-9])/,
  // 'son ödeme tarihi bugündür / son havale tarihi bugün' — gerçek banka/kurum
  // gecikme uyarılarının kullandığı tarih-bugün kalıbı (zayıf, 0.2 bandı).
  /(?<![a-z0-9])son\s+[a-z]{2,20}\s+tarihi?\s+bugun(?:dur)?(?![a-z0-9])/,
  /(?<![a-z0-9])son\s+(?:gun(?:u|unuz|udur)?|firsat[a-z]*|sans[a-z]*|tarih[a-z]*|cagri[a-z]*|uyari[a-z]*|ikaz[a-z]*)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:sure(?:niz|n)?|zaman(?:iniz|in)?|hak(?:kiniz)?)\s+(?:dol[a-z]+|bit[a-z]+|tuken[a-z]+|sona\s+er[a-z]+)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:bugun|bu\s+gece)\s+(?:bitiyor|sona\s+er[a-z]+|doluyor)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:gecikmeden|vakit\s+kaybetmeden|beklemeden|en\s+kisa\s+surede|bir\s+an\s+once|ivedi(?:likle)?)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:limited\s+time|act\s+now|urgent(?:ly)?|immediate(?:ly)?|expires?\s+today|last\s+chance|right\s+now|within\s+\d+\s+(?:hours?|minutes?|days?)|asap|hurry\s+up|time\s+is\s+running\s+out|final\s+notice|immediate\s+action\s+(?:is\s+)?required|urgent\s+action\s+required|time[-\s]?sensitive)(?![a-z0-9])/,
];

const THREAT_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])(?:hesabiniz[a-z]*|kartiniz[a-z]*|uyeliginiz[a-z]*|aboneliginiz[a-z]*|hattiniz[a-z]*|erisim(?:iniz)?)\s+(?:kapat[a-z]+|bloke\s+ed[a-z]+|bloke\s+ol[a-z]+|kisitlan[a-z]+|dondurul[a-z]+|iptal\s+ed[a-z]+|sonlandiril[a-z]+)(?![a-z0-9])/,
  /(?<![a-z0-9])kisitlan[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])iptal\s+edil[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])sonlandiril[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])(?:yasal|hukuki)\s+(?:islem|takip|surec|yaptirim)[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])icra(?:\s+(?:takib[a-z]*|dosya[a-z]*|islem[a-z]*)|ya|dan|si)?(?![a-z0-9])/,
  /(?<![a-z0-9])(?:haciz[a-z]*|hacz[a-z]+)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:idari\s+para\s+cezasi|para\s+cezasi|ceza(?:i\s+(?:islem|yaptirim)[a-z]*|i|si|ya|landiril[a-z]*|lar[a-z]*)?)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:dava\s+acil[a-z]*|suc\s+duyuru[a-z]*)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:suspended|will\s+be\s+suspended|account\s+(?:has\s+been\s+)?(?:locked|restricted|disabled|closed|terminated|blocked)|locked|legal\s+action|unauthorized\s+(?:access|login|activity)|penalty)(?![a-z0-9])/,
];

// QA2 (madde 1c): dondurul / askıya alın / kapatıl / bloke kalıpları YALNIZCA
// hesap, kart, hat, üyelik veya bakiye bağlamında threat üretir ('hesabınız
// dondurulacak' evet; migros.com.tr ürün sayfasındaki 'Dondurulmuş gıda' hayır).
// EN karşılıklar aynı kapıya tabidir: 'will be (permanently) deleted/suspended/
// terminated' yalnız hesap/posta kutusu/kart/abonelik/cüzdan bağlamında.
const GATED_THREAT_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])askiya\s+al[a-z]*(?![a-z0-9])/,
  // İsim gövdesi kısıtlama kalıpları: 'kısıtlama uygulanacaktır / alınacaktır /
  // gidilecektir' — gerçek bankaların da kullandığı gelecek kip baskı dili
  // (yalnızca hesap/kart bağlamı penceresiyle, GATED kapısı üzerinden).
  /(?<![a-z0-9])kisitlam[a-z]*\s+(?:uygulan[a-z]*|alin[a-z]*|gidil[a-z]*)(?![a-z0-9])/,
  /(?<![a-z0-9])kapatil(?:acak[a-z]*|iyor|madan|mistir|di)(?![a-z0-9])/,
  /(?<![a-z0-9])bloke(?:\s+(?:ed[a-z]+|ol[a-z]+|kon[a-z]+))?(?![a-z0-9])/,
  /(?<![a-z0-9])dondurul[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])will\s+be\s+(?:permanently\s+)?(?:deleted|suspended|terminated|disabled|closed|blocked|locked|removed)(?![a-z0-9])/,
  /(?<![a-z0-9])permanently\s+(?:deleted|suspended|disabled|closed|terminated|removed)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:emails?|mailbox|account|data|files|messages)\s+will\s+be\s+deleted(?![a-z0-9])/,
];

// QA2 (Q9): gönderi iade tehdidi — 'Aksi halde gönderiniz iade edilecektir.'
const RETURN_THREAT_PATTERN = /(?<![a-z0-9])iade\s+edil[a-z]*(?![a-z0-9])/;
const RETURN_THREAT_CONTEXT_RE = /aksi\s+(?:halde|takdirde)|(?<![a-z])yoksa(?![a-z])/;

const THREAT_CONTEXT_WINDOW = 120;

// Bağlam sözcükleri (katlanmış metinde): hesap, kart, hat (hatirlatma değil),
// üyelik, abonelik, bakiye + EN karşılıklar (account, mailbox, inbox, card,
// subscription, membership, wallet).
const THREAT_ACCOUNT_CONTEXT_RE =
  /(?<![a-z0-9])(?:hesab?[a-z]*|kart[a-z]*|hat(?:t)?(?:iniz|imiz)?(?![a-z])|uyelig[a-z]*|abonelig[a-z]*|bakiye[a-z]*|accounts?|mailbox|inbox|mails?|e-?mails?|cards?|subscriptions?|memberships?|wallets?)(?![a-z0-9])/;

function threatAccountContext(folded: string, start: number, end: number): boolean {
  const windowStart = Math.max(0, start - THREAT_CONTEXT_WINDOW);
  const windowEnd = Math.min(folded.length, end + THREAT_CONTEXT_WINDOW);
  const window = folded.slice(windowStart, windowEnd);
  return THREAT_ACCOUNT_CONTEXT_RE.test(window);
}

// --- Tamamlanmış bilgilendirici edilgen (edilmiştir / edildi) muafiyeti ---
// 'Kartınız geçici olarak bloke edilmiştir', 'ödemeniz tahsil edilmiştir',
// 'randevunuz iptal edilmiştir' gibi TAMAMLANMIŞ durum bildirimleri tehdit
// değil, bilgilendirmedir. Tehdit dili gelecek/emir kiptedir (edilecektir,
// kapatılacaktır, dondurulacaktır) veya mesajda bir veri-talep emri vardır
// ('bloke edilmiştir, şifrenizi girin' — oltalama). Bu yüzden eşleşen tehdit
// metni tamamlanmış edilgen biçimdeyse VE metnin hiçbir yerinde istek emri
// yoksa tehdit sinyali üretilmez.
const INFORMATIVE_PASSIVE_RE =
  /(?:edilmistir|edildi|alinmistir|alindi|kapatilmistir|kapatildi|dondurulmustur|donduruldu|uygulanmistir|uygulandi|sonlandirilmistir|sonlandirildi|tahsis edilmistir|kilitlendimistir)/;

// Veri-talep emri fiilleri (istek göstergesi): tehdit metni bilgilendirici
// edilgen olsa bile bu fiillerden biri metinde geçiyorsa tehdit sayılır
// ('bloke edilmiştir, hemen doğrulayın' klasik oltalamadır).
const REQUEST_IMPERATIVE_RE =
  /(?<![a-z])(?:gir(?:in|iniz|mek|seniz)?|yaz(?:in|iniz)?|gonder(?:in|iniz)?|ilet(?:in|iniz)?|paylas(?:in|iniz)?|soyle(?:yin|yiniz)?|oku(?:yun|yunuz)?|ver(?:in|iniz)?|tikla(?:yin|yiniz)?|dogrula(?:yin|yiniz|sin)?|onayla(?:yin|yiniz|sin)?|bildir(?:in|iniz)?|guncelle(?:yin|yiniz)?|doldur(?:un|unuz)?|yukle(?:yin|yiniz)?|aktar(?:in|iniz)?|ist(?:e|eyin|eyiniz)|enter|submit|provid(?:e|es)|verif(?:y|ies|ied|ication)|confirm|update|send|share|click)(?![a-z])/;

function informativeNoticeWithoutRequest(folded: string, matchedText: string): boolean {
  if (!INFORMATIVE_PASSIVE_RE.test(matchedText)) {
    return false;
  }
  return !REQUEST_IMPERATIVE_RE.test(folded);
}

function matchThreat(folded: string): RawSpan[] {
  const spans = collectRegexSpans(folded, THREAT_PATTERNS).filter((span) => {
    const matched = folded.slice(span.start, span.end);
    return !informativeNoticeWithoutRequest(folded, matched);
  });
  for (const span of collectRegexSpans(folded, GATED_THREAT_PATTERNS)) {
    if (!threatAccountContext(folded, span.start, span.end)) continue;
    const matched = folded.slice(span.start, span.end);
    if (informativeNoticeWithoutRequest(folded, matched)) continue;
    spans.push(span);
  }
  // Gönderi iade tehdidi: yalnızca 'aksi halde / yoksa' koşul tehdidiyle.
  for (const span of collectRegexSpans(folded, [RETURN_THREAT_PATTERN])) {
    const windowStart = Math.max(0, span.start - THREAT_CONTEXT_WINDOW);
    const windowEnd = Math.min(folded.length, span.end + THREAT_CONTEXT_WINDOW);
    if (RETURN_THREAT_CONTEXT_RE.test(folded.slice(windowStart, windowEnd))) {
      spans.push(span);
    }
  }
  return spans;
}

const TOO_GOOD_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])kazandin(?:iz)?(?![a-z0-9])/,
  /(?<![a-z0-9])tebrikler(?![a-z0-9])/,
  /(?<![a-z0-9])tebrik\s+ederiz(?![a-z0-9])/,
  /(?<![a-z0-9])hediye(?:niz|ler[a-z]*|si|yi|dir)?(?![a-z0-9])/,
  /(?<![a-z0-9])bedava[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])ucretsiz(?![a-z0-9])/,
  /(?<![a-z0-9])cekilis[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])burs\s+(?:kazandin[a-z]*|hakki[a-z]*|program[a-z]*\s+secil[a-z]*)(?![a-z0-9])/,
  /(?<![a-z0-9])karsiliksiz\s+burs[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])(?:iade\s+hakki[a-z]*|(?:vergi|aidat|komisyon|kart\s+aidati)\s+iade[a-z]*)(?![a-z0-9])/,
  /(?<![a-z0-9])odul[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])(?:you\s+(?:have\s+)?won|congratulations|free\s+gift|prize|jackpot|lottery|giveaway|claim\s+your\s+(?:reward|prize|bonus)|selected\s+as\s+(?:a\s+)?winner)(?![a-z0-9])/,
  // EN iade/ödül: 'claim your refund', 'tax refund', 'unclaimed funds'.
  /(?<![a-z0-9])(?:claim\s+(?:your|the)\s+(?:refund|prize|reward|compensation|winnings)|tax\s+refund|unclaimed\s+(?:prize|funds|refund|inheritance))(?![a-z0-9])/,
];

const HIGH_DISCOUNT_BEFORE_RE =
  /(?<![a-z0-9])(?:%\s*(\d{2,3})\+?|(\d{2,3})\s*%\+?|yuzde\s+(\d{2,3})\+?)(?:\s*(?:'?[ae]|a\s+varan|e\s+varan|[a-z]{1,20})){0,3}\s+(?:indirim[a-z]*|discount|off)(?![a-z0-9])/g;
const HIGH_DISCOUNT_AFTER_RE =
  /(?<![a-z0-9])(?:indirim[a-z]*|discount)(?:\s+[a-z]+){0,3}\s+(?:%\s*(\d{2,3})\+?|(\d{2,3})\s*%\+?|yuzde\s+(\d{2,3})\+?)(?![a-z0-9])/g;

const PAYMENT_REQUEST_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])gumruk\s+(?:ucret[a-z]*|bedel[a-z]*|vergi[a-z]*|harc[a-z]*)(?![a-z0-9])/,
  /(?<![a-z0-9])kargo\s+(?:ucret[a-z]*|bedel[a-z]*)(?:\s+ode[a-z]*)?(?![a-z0-9])/,
  /(?<![a-z0-9])(?:adres\s+guncelleme|yeniden\s+gonderim|teslimat|aktivasyon|dogrulama|islem|dosya|komisyon|depo|ardiye|bekleme)\s+(?:ucret[a-z]*|bedel[a-z]*|masraf[a-z]*)(?![a-z0-9])/,
  /(?<![a-z0-9])hizmet\s+bedel[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])(?:customs|shipping|delivery|handling|processing|verification)\s+(?:fee|charge)s?(?![a-z0-9])/,
  // EN ek ödeme talebi kalıpları: küçük 'release' ücreti, ceza/toll/parking,
  // gecikmiş fatura, posta/kargo yeniden teslim ücreti.
  /(?<![a-z0-9])(?:small|tiny|minor)\s+(?:fee|charge|payment)s?(?:\s+of\s+[\d.,]+)?\s+to\s+(?:release|unlock|deliver|process|ship)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:release|unlock)\s+(?:your\s+)?(?:package|parcel|prize|funds|refund|delivery|order)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:parking|traffic|toll|congestion)\s+(?:fine|penalty|charge)s?(?![a-z0-9])/,
  /(?<![a-z0-9])(?:unpaid|overdue|outstanding)\s+(?:invoice|bill)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:invoice|bill)[^.;]{0,60}?(?:overdue|unpaid|past\s+due)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:postage|redelivery|re-?delivery)\s+(?:fee|charge)s?(?![a-z0-9])/,
];

const TL_NUMBER_SRC = String.raw`(?:\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d{1,3}(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)`;
const SMALL_TL_RE = new RegExp(
  `(?<![a-z0-9])(?:(${TL_NUMBER_SRC})\\s*(?:tl|turk\\s+lirasi|₺)(?![a-z0-9])|₺\\s*(${TL_NUMBER_SRC})(?![a-z0-9]))`,
  'g'
);

// TL tutarını binlik ayraç duyarlı olarak çözümler: '1.250,00' → 1250 (F1 —
// binlik ayracına sahip tutarlar 'küçük tutar' sayılmaz), '9,90' → 9.9,
// '1.250' → 1250, '1.50' → 1.5.
export function parseTlAmount(raw: string): number | undefined {
  let s = raw.replace(/\s/g, '');
  if (s.includes('.') && s.includes(',')) {
    // Hem nokta hem virgül: TR yazımında nokta binlik ayracı, virgül ondalıktır.
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes('.')) {
    // Yalnızca nokta: 3 haneli gruplar binliktir (1.250); 1-2 haneli grup ondalıktır (1.50).
    if (/^\d{1,3}(?:\.\d{3})+$/.test(s)) {
      s = s.replace(/\./g, '');
    } else if (/^\d{1,3}\.\d{1,2}$/.test(s)) {
      // ondalık — olduğu gibi kalır
    } else {
      return undefined;
    }
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }
  const value = Number(s);
  return Number.isFinite(value) ? value : undefined;
}

// --- Ödeme TALEP fiili (F1 kesinlik önlemi) ---
// lang.payment_request yalnızca kullanıcıdan ödeme/havale isteyen emir-kip
// fiilleriyle üretilir: 'ödeyin / ödemeniz gerekiyor / yatırın / gönderin /
// aktarın / ödemezseniz / ödenmezse / onaylayınız'. 'ödeme yapılmıştır',
// 'harcama yapıldı', 'yatırıldı', 'kesilmiştir' gibi TESLİM/bilgi bildirimleri
// tetiklememeli; 'ödemeyin' de istek değil, uyarıdır. Fiiller katlanmış (folded) metinde aranır.
const PAYMENT_CONTEXT_WINDOW = 120;

const PAYMENT_REQUEST_VERB_RE =
  /(?<![a-z])(?:(?!odemeyin)ode(?:me?)?(?:y?in|yiniz|niz|men|memek|mezseniz|mezse|nmezse|melisiniz)|odeme\s+yap(?:in|iniz|malisiniz)|yatir(?:in|iniz|malisiniz|maniz|ip|arak|in)?|gonder(?:in|iniz|men|mek)?|aktar(?:in|iniz|malisiniz)?|ilet(?:in|iniz|men|mek)|onayla(?:yin|yiniz|sin|yarak|mak)|gerek(?:iyor|mekte?dir)|pay(?:s|ing|ment)?|approve[sd]?|review|settle|cover|release|unlock|process|proceed|confirm|required)(?![a-z])/;

// İYS/RET bilgi satırı muafiyeti (istek bağlam pencereleri): 'SMS RET yaz
// 7889'a gönder' emri tüm gerçek ticari SMS'lerin sonunda yasal olarak
// bulunur; bu satırın İÇİNDEKİ fiil ('gonder') bir veri/ödeme talebi kanıtı
// DEĞİLDİR. Pencerede footer satırı dışında en az bir fiil geçiyorsa talep
// kanıtlıdır; yalnızca footer'daki fiil varsa talep sayılmaz.
function requestVerbOutsideFooter(
  folded: string,
  window: string,
  windowStart: number,
  verbRe: RegExp
): boolean {
  if (!verbRe.test(window)) {
    return false;
  }
  const footerRanges = commercialFooterLineRanges(folded);
  if (footerRanges.length === 0) {
    return true;
  }
  const globalVerb = new RegExp(verbRe.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = globalVerb.exec(window)) !== null) {
    if (m[0].length === 0) {
      globalVerb.lastIndex++;
      continue;
    }
    const verbStart = windowStart + m.index;
    const verbEnd = verbStart + m[0].length;
    if (!inFooterLine(verbStart, verbEnd, footerRanges)) {
      return true;
    }
  }
  return false;
}

function paymentRequestContext(folded: string, start: number, end: number): boolean {
  const windowStart = Math.max(0, start - PAYMENT_CONTEXT_WINDOW);
  const windowEnd = Math.min(folded.length, end + PAYMENT_CONTEXT_WINDOW);
  const window = folded.slice(windowStart, windowEnd);
  return requestVerbOutsideFooter(folded, window, windowStart, PAYMENT_REQUEST_VERB_RE);
}

// Genel (zayıf kanıt) kimlik bilgisi kalıbları: sıradan bilgilendirme mailleri
// de 'giriş/oturum bilgisi' veya 'kullanıcı adı' ifadesi içerebilir; yalnızca bu
// kalıplardan tetiklenen eşleşme zayıf işarettir (bkz. credentialsIsWeakMatch).
const CREDENTIALS_GENERIC_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])(?:giris|login|oturum)\s+bilgi[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])kullanici\s+ad(?:i|iniz|inizi|in|ini)(?:\s+(?:ile\s+giris|ve\s+(?:sifre|parola)[a-z]*|bilgi[a-z]*))?(?![a-z0-9])/,
];

// Açık gizli bilgi kalıbları: şifre/parola/banka girişi/müşteri no+şifre vb.
// "şifre" ile "parola" aynı ekleri almalıdır; eksik ek, tuzağın kaçması demektir.
const CREDENTIALS_EXPLICIT_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])(?<!tek\s+kullanimlik\s+)sifre(?:n|ni|niz|nizi|nizin|nize|nizle|nle|m|mi|miz|si|sini|yi|ye|ler[a-z]*)?(?![a-z0-9])/,
  /(?<![a-z0-9])parola(?:n|ni|niz|nizi|nizin|niza|nizla|nla|m|mi|miz|si|sini|yi|ya|lar[a-z]*)?(?![a-z0-9])/,
  /(?<![a-z0-9])(?:internet|mobil)\s+bankaciligi\s+(?:giris[a-z]*|bilgi[a-z]*|sifre[a-z]*)(?![a-z0-9])/,
  /(?<![a-z0-9])musteri\s+numara[a-z]*\s+(?:ve|ile)\s+(?:sifre|parola|pin)[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])(?:passwords?|passcodes?|login\s+(?:credentials?|details?|info)|username\s+and\s+password|sign\s+in\s+(?:credentials?|details?)|bank\s+details)(?![a-z0-9])/,
];

// EN oltalama yemi: posta kutusu doluluk / şifre süresi / erişim geri kazanma.
// 'Your mailbox storage is full. Sign in to restore access' ve 'Your password
// expires today — re-validate your account' klasik hesap ele geçirme yemleridir.
// Kaba kalıplar (mailbox full, password expires) YALNIZCA istek bağlamı
// (sign in / log in / verify / update / submit...) penceredeyse tetiklenir;
// sıradan bilgilendirme mailleri ('Your password expires in 90 days',
// 'mailbox is almost full — consider archiving') tetiklememeli.
const CREDENTIALS_EN_LURE_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])(?:mailbox|inbox)\s+(?:storage\s+)?(?:is\s+)?(?:almost\s+|nearly\s+)?full(?![a-z0-9])/,
  /(?<![a-z0-9])(?:password|passcode)\s+(?:expires?|expired|expiring|will\s+expire)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:restore|regain)\s+(?:your\s+)?(?:account\s+)?access(?![a-z0-9])/,
  /(?<![a-z0-9])re-?(?:validate|activate|confirm)\s+your\s+(?:account|identity|email)(?![a-z0-9])/,
];

const CREDENTIALS_PATTERNS: readonly RegExp[] = [
  ...CREDENTIALS_GENERIC_PATTERNS,
  ...CREDENTIALS_EXPLICIT_PATTERNS,
  ...CREDENTIALS_EN_LURE_PATTERNS,
];

// --- Şifre/kimlik bilgisi TALEP bağlamı (F2 kesinlik önlemi) ---
// Metinde 'şifre' geçmesi tek başına veri talebi değildir: haber/doküman metinleri
// ('şifre güvenliği vurgulandı'), 'şifre sıfırlama bağlantısı istediniz' türü
// bilgi bildirimleri ve 'şifrenizle giriş yapıp ...' resmi portal yönlendirmeleri
// sensitive.credentials ÜRETMEMELİ. Sinyal yalnızca şifre ifadesinin yakınında
// (a) bir istek fiili (girin/yazın/gönderin/paylaşın/doğrulayın/güncelleyin...)
// veya (b) form/bağlantıya yönlendirme geçiyorsa üretilir; 'şifrenizi girin:
// <link>' tetiklemeye devam eder.
const CREDENTIALS_CONTEXT_WINDOW = 120;

const CREDENTIALS_REQUEST_CONTEXT_RE =
  /(?<![a-z])(?:gir(?:in|iniz|mek|men|erseniz|erek)?|yaz(?:in|iniz|arak|man|dir)?|gonder(?:in|iniz|men|mek)?|ilet(?:in|iniz|men|mek)?|paylas(?:in|iniz|mak|arak|man)?|dogrula(?:yin|yiniz|sin|yarak|mak|ma)?|guncelle(?:yin|yiniz|men|mek|ye)?|onayla(?:yin|yiniz|sin|yarak|mak)?|yukle(?:yin|yiniz|men|mek|ye)?|doldur(?:un|unuz|arak|mak|ma)?|soyle(?:yin|yiniz)?|oku(?:yun|yunuz)|ver(?:in|iniz)|giris\s+yap(?:in|iniz|arak|ip|mak|malisiniz)?|form(?:unu|unuz|unda|ua|u|a|da)?|link(?:inizi|ini|teki|te|e|i)?|baglanti(?:ya|da|yi)?|enter(?:ing|ed)?|verif(?:y|ies|ied)|validate|share|send|submit|provid(?:e|es)|repl(?:y|ies)|update|fill(?:ed|ing)?|log\s*in|sign\s*in)(?![a-z])/;

function credentialsContextRequestsData(
  folded: string,
  start: number,
  end: number
): boolean {
  const windowStart = Math.max(0, start - CREDENTIALS_CONTEXT_WINDOW);
  const windowEnd = Math.min(folded.length, end + CREDENTIALS_CONTEXT_WINDOW);
  const window = folded.slice(windowStart, windowEnd);
  return requestVerbOutsideFooter(folded, window, windowStart, CREDENTIALS_REQUEST_CONTEXT_RE);
}

// "Şifrenizi bu adrese gönderebilirsiniz", "şifrenizi e-posta ile bekliyoruz": emir
// kipi yok ama gizli bilgi mesajla isteniyor. "Göndermemenizi rica ederiz" uyarıdır.
const SECRET_BY_MESSAGE_RE =
  /(?<![a-z])(?:(?:sifre|parola)(?:niz|n)i|(?:kod|pin)(?:unuz|un|iniz|in)[ui])(?![a-z])[^.!?\n]{0,50}?(?<![a-z])(?:adres|e-?posta|e-?mail|mail|mesaj|whatsap|numara|hatt)[a-z]*[^.!?\n]{0,20}?(?<![a-z])(?:(?:gonder|ilet|yaz|at|bildir|paylas)(?:[ae]bilir(?:siniz|\s+misiniz)|m[ae]nizi)|bekliyoru[mz])(?![a-z])/;

export function asksSecretByMessage(folded: string): boolean {
  return SECRET_BY_MESSAGE_RE.test(folded);
}

// "Şifrenizin süresi doldu, yenilemek için tıklayın": fiil "girin" değil, ama şifre
// sayfasına götürüyor. Tıklama, yenileme ve şifre aynı cümlede olmalı.
const RENEW_BY_CLICK_PATTERNS: readonly RegExp[] = [
  /(?<![a-z])(?:sifre|parola)(?:n|niz)(?:i|in)?(?![a-z])[^.!?\n]{0,60}?(?<![a-z])(?:yenile|sifirla|degistir|belirle)[a-z]*(?![a-z])[^.!?\n]{0,40}?(?<![a-z])tikla(?:yin|yiniz|yarak)?(?![a-z])/,
  /(?<![a-z])tikla(?:yin|yiniz|yarak|yip)(?![a-z])[^.!?\n]{0,40}?(?<![a-z])(?:sifre|parola)(?:n|niz)i(?![a-z])[^.!?\n]{0,40}?(?<![a-z])(?:yenile|sifirla|degistir|belirle)/,
  /(?<![a-z])click(?![a-z])[^.!?\n]{0,30}?(?<![a-z])(?:reset|renew|change)\s+your\s+(?:[a-z]+\s+)?password(?![a-z])|(?<![a-z])(?:reset|renew|change)\s+your\s+(?:[a-z]+\s+)?password(?![a-z])[^.!?\n]{0,40}?(?<![a-z])click(?![a-z])/,
];

// "Şifrenizle anketi tamamlayın", "parolanla oturum aç": şifre araç durumunda ve aynı
// cümlede bir işlem isteniyor. "Tamamlayın" tek başına aranmaz; kayıt iletilerinde olağandır.
const SECRET_AS_KEY_RE =
  /(?<![a-z0-9])(?:sifre(?:niz|n)(?:le|\s+ile)|parola(?:niz|n)(?:la|\s+ile))(?![a-z])[^.!?\n]{0,60}?(?<![a-z])(?:tamamla(?:yin|yiniz)?|oturum\s+ac(?:in|iniz)?|baglan(?:in|iniz)?)(?![a-z])/;

function matchCredentials(folded: string): RawSpan[] {
  const spans = collectRegexSpans(folded, CREDENTIALS_PATTERNS).filter((span) =>
    credentialsContextRequestsData(folded, span.start, span.end)
  );
  return spans.length > 0 ? spans : collectRegexSpans(folded, [SECRET_BY_MESSAGE_RE, SECRET_AS_KEY_RE, ...RENEW_BY_CLICK_PATTERNS]);
}

// "Kredi kartı gerekmez", "T.C. kimlik numarası istenmiyor", "kimlik numaranızı yazmayın",
// "we never ask for your credit card number": bilgi istenmediğini söyleyen bölüm. Yalnız bu
// bölüm silinir; mesajın başka yerindeki istek aynen değerlendirilir.
const NOT_REQUESTED_RE = new RegExp(
  '(?<![a-z0-9])(?:(?:kredi|banka)\\s+kart|kart\\s+(?:numara|bilgi)|(?:t\\.?\\s*c\\.?\\s*)?kimlik\\s+(?:no|numara|bilgi)|tckn|iban)[a-z]*' +
    '(?:\\s+[a-z]+){0,3}?\\s+(?:(?:gerekli|zorunlu)\\s+degil[a-z]*|gerekme(?:z|yecek|mekte)[a-z]*|gerekmiyor|(?:isten|alin|sorul)(?:m[ae]z|miyor|mu?yor|m[ae]m[ae]kt[ae][a-z]*|m[ae]y[ae]cak[a-z]*)|istemi?yoruz|istem[ea]yiz|(?:yazma|girme|gonderme|paylasma|iletme)y[iu]n(?:[iu]z)?)(?![a-z])' +
    '|(?<![a-z])no\\s+(?:credit|debit)\\s+card(?:\\s+(?:is\\s+)?(?:required|needed|necessary))?(?![a-z])' +
    '|(?<![a-z])(?:credit|debit)\\s+card\\s+(?:is\\s+)?not\\s+(?:required|needed)(?![a-z])' +
    '|(?<![a-z])never\\s+ask(?:s|ed)?\\s+(?:you\\s+)?for\\s+(?:your\\s+)?(?:credit\\s+card(?:\\s+number)?|card\\s+(?:number|details)|id\\s+number)(?![a-z])',
  'g'
);
const AFFIRMATIVE_REQUEST_RE = /(?<![a-z])(?:gir|yaz|gonder|ilet|paylas|dogrula|guncelle)(?:y?[iu]n(?:[iu]z)?|[ae]r[ae]k|ip)(?![a-z])/;

function dropNotRequested(folded: string): string {
  return folded.replace(NOT_REQUESTED_RE, (m) => (AFFIRMATIVE_REQUEST_RE.test(m) ? m : ' '.repeat(m.length)));
}

// --- Zayıf kimlik bilgisi ifadesi (FP düzeltmesi) ---
// sensitive.credentials yalnızca genel 'giriş/oturum/login bilgisi' veya
// 'kullanıcı adı' kalıbından tetiklendiyse VE metnin tamamında açık gizli bilgi
// sözcüğü (şifre/parola/pin/cvv/kod/otp/password/passcode) yoksa VE metinde
// URL/alan adı yoksa zayıf işarettir (CREDENTIALS_WEAK_WEIGHT): sıradan
// bilgilendirme mailleri ('oturum bilgilerinin yeniden doğrulanması gerekebilir')
// güçlü veri talebi kanıtı sayılmaz. Açık şifre/parola talebi olan ya da
// bağlantı içeren vakalar aynen güçlü kalır.
const CREDENTIALS_EXPLICIT_SECRET_RE =
  /(?<![a-z0-9])(?:sifre|parola|pin|cvv|kod|password|passcode|otp)(?![a-z0-9])/;

// Çıplak alan adı ('ornek.xyz', 'ornek.xyz/login'): şemasız yazılsa bile alan
// adı kanıtı sayılır; bu durumda zayıf işaret uygulanmaz. TLD bölümü harfli
// olmalıdır; tarih/sürüm/TL gibi sayısal noktalı yazımlar eşleşmez.
const BARE_DOMAIN_RE =
  /(?<![a-z0-9.\-])[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)+\.[a-z]{2,}(?![a-z0-9])/i;

function credentialsIsWeakMatch(folded: string, original: string): boolean {  const genericSpans = collectRegexSpans(folded, CREDENTIALS_GENERIC_PATTERNS).filter((span) =>
    credentialsContextRequestsData(folded, span.start, span.end)
  );
  if (genericSpans.length === 0) {
    return false;
  }
  const nonGenericSpans = collectRegexSpans(folded, CREDENTIALS_EXPLICIT_PATTERNS).filter(
    (span) => credentialsContextRequestsData(folded, span.start, span.end)
  );
  if (nonGenericSpans.length > 0) {
    return false;
  }
  if (CREDENTIALS_EXPLICIT_SECRET_RE.test(folded)) {
    return false;
  }
  if (HAS_URL_RE.test(original) || BARE_DOMAIN_RE.test(original)) {
    return false;
  }
  return true;
}

// --- Giriş-yapma yönlendirmesi zayıflatması ---
// 'Sign in with your username and password at the HR portal' — istek
// göstergesi yalnızca kullanıcının KENDİ girişine yönlendirmedir (sign in /
// log in / login) ve metin tehdit/aciliyet/ödül baskısı taşımıyorsa şifre
// anımı güçlü veri talebi kanıtı saymayız (CREDENTIALS_WEAK_WEIGHT). Türkçe
// 'şifrenizle giriş yapın' kalıbı bilinçli olarak kapsam dışıdır: o aile
// pipeline'daki resmi-giriş düzeltmesiyle (tüm alan adları resmiyse 0.18)
// ele alınır. 'enter your password / share your credentials' gibi açık veri
// isteklerinde zayıflatma UYGULANMAZ.
const SIGN_IN_POINTER_RE =
  /(?<![a-z])(?:sign\s*in|log\s*in|login)(?![a-z])/;

const CREDENTIALS_EXFIL_VERB_RE =
  /(?<![a-z])(?:gir(?:in|iniz|mek|men|erseniz)?|yaz(?:in|iniz|arak|man|dir)?|gonder(?:in|iniz|men|mek)?|ilet(?:in|iniz|men|mek)?|paylas(?:in|iniz|mak|arak|man)?|dogrula(?:yin|yiniz|sin|yarak|mak|ma)?|guncelle(?:yin|yiniz|men|mek|ye)?|onayla(?:yin|yiniz|sin|yarak|mak)?|yukle(?:yin|yiniz|men|mek|ye)?|doldur(?:un|unuz|arak|mak|ma)?|soyle(?:yin|yiniz)?|oku(?:yun|yunuz)?|ver(?:in|iniz)|enter(?:ing|ed)?|verif(?:y|ies|ied)|validate|share|send|submit|provid(?:e|es)|repl(?:y|ies)|update|fill(?:ed|ing)?)(?![a-z])/;

function credentialsIsLoginPointerOnly(folded: string): boolean {
  // Baskı kanıtı (tehdit/aciliyet/ödül) olan mesajlar aynen güçlü kalır.
  if (
    collectRegexSpans(folded, URGENCY_PATTERNS).length > 0 ||
    matchThreat(folded).length > 0 ||
    matchTooGood(folded).length > 0
  ) {
    return false;
  }
  const spans = collectRegexSpans(folded, CREDENTIALS_PATTERNS).filter((span) =>
    credentialsContextRequestsData(folded, span.start, span.end)
  );
  if (spans.length === 0) {
    return false;
  }
  return spans.every((span) => {
    const windowStart = Math.max(0, span.start - CREDENTIALS_CONTEXT_WINDOW);
    const windowEnd = Math.min(folded.length, span.end + CREDENTIALS_CONTEXT_WINDOW);
    const window = folded.slice(windowStart, windowEnd);
    return SIGN_IN_POINTER_RE.test(window) && !CREDENTIALS_EXFIL_VERB_RE.test(window);
  });
}

const CARD_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])(?:kredi|banka|debit)\s+kart(?:i|iniz|inizi|inizin|ina|in|lariniz)[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])kart\s+(?:numara[a-z]*|no|bilgi[a-z]*|sifren[a-z]*|pin[a-z]*|guvenlik\s+kod[a-z]*)(?![a-z0-9])/,
  /(?<![a-z0-9])son\s+(?:kullanma|gecerlilik)\s+tarih[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])(?:card\s+number|credit\s+card|debit\s+card|card\s+details|expiration\s+date|expiry\s+date)(?![a-z0-9])/,
];

// CVV/CVC güvenlik kodu: tek başına güçlü kanıt (meşru mesajlar CVV istemez),
// bağlam filtresine tabi tutulmaz.
const CVV_PATTERN = /(?<![a-z0-9])(?:cvv2?|cvc2?)(?![a-z0-9])/;
const CVV_ASKED_RE = /(?:cvv2?|cvc2?)(?:['’]?n?[iu]z|\s+(?:kod|numara|no)[a-z]*(?:iniz|unuz|nizi)|\s*[:=]\s*(?:$|_|\.))|(?<![a-z])(?:kart(?:iniz|inizi|inizin)|your\s+card|son\s+kullanma|skt|lazim|gerekli|isti?yoruz)(?![a-z])/;

// --- Kart bilgisi TALEP bağlamı (kesinlik önlemi) ---
// 'kartınız gönderilecek', 'ekstreniz hazırlandı', 'son kullanma tarihi yaklaşıyor'
// gibi bilgilendirmeler veri talebi DEĞİLDİR. sensitive.card, kart ifadesinin
// yanında bir istek fiili (gir/yaz/gönder/ilet/paylaş/doğrula/onayla/güncelle/
// yanıtla) veya form/bağlantıya yönlendirme geçiyorsa üretilir.
const CARD_CONTEXT_WINDOW = 120;

const CARD_REQUEST_VERB_RE =
  /(?<![a-z])(?:gir(?:in|iniz|erek|mek|men|erseniz)?|yaz(?:in|iniz|arak|man|dir)?|gonder(?:in|iniz|men|mek)?|ilet(?:in|iniz|men|mek)?|paylas(?:in|iniz|mak|arak|man)?|dogrula(?:yin|yiniz|sin|yarak|mak|ma)?|onayla(?:yin|yiniz|sin|yarak|mak)?|guncelle(?:yin|yiniz|men|mek|ye)?|yanitla(?:yin|yiniz|yin)?|doldur(?:un|unuz|arak|mak|ma)?|form(?:unu|unuz|unu|unda|ua|u|a|da)?|link(?:inizi|ini|teki|te|e|i)?|baglanti(?:ya|da|yi)?|enter(?:ing)?|verif(?:y|ies|ied)|confirm(?:ed|s)?|validate|share|send|submit|provid(?:e|es)|repl(?:y|ies)|update|fill(?:ed|ing)?)(?![a-z])/;

function cardContextRequestsData(folded: string, start: number, end: number): boolean {
  const windowStart = Math.max(0, start - CARD_CONTEXT_WINDOW);
  const windowEnd = Math.min(folded.length, end + CARD_CONTEXT_WINDOW);
  const window = folded.slice(windowStart, windowEnd);
  return requestVerbOutsideFooter(folded, window, windowStart, CARD_REQUEST_VERB_RE);
}

function matchCard(text: string): RawSpan[] {
  const folded = dropNotRequested(text);
  const nounSpans = collectRegexSpans(folded, CARD_PATTERNS).filter((span) =>
    cardContextRequestsData(folded, span.start, span.end)
  );
  // "Ders konusu: CVV" kod istemez; "CVV'nizi", "kart no, CVV" ya da yanında istek fiili varsa ister.
  const cvv = collectRegexSpans(folded, [CVV_PATTERN]).filter((span) => {
    const window = folded.slice(Math.max(0, span.start - CARD_CONTEXT_WINDOW), span.end + CARD_CONTEXT_WINDOW);
    return CVV_ASKED_RE.test(window) || CARD_REQUEST_VERB_RE.test(window) || CARD_PATTERNS.some((re) => re.test(window));
  });
  return [...nounSpans, ...cvv];
}

const TCKN_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])t\.?\s*c\.?\s*kimlik(?:\s+(?:no|numara[a-z]*|bilgi[a-z]*))?(?![a-z0-9])/,
  /(?<![a-z0-9])t\.?\s*c\.?\s*no(?![a-z0-9])/,
  /(?<![a-z0-9])kimlik\s+(?:no|numara[a-z]*|bilgi[a-z]*|karti[a-z]*|fotokopi[a-z]*)(?![a-z0-9])/,
  /(?<![a-z0-9])tckn(?![a-z0-9])/,
  /(?<![a-z0-9])nufus\s+cuzdan[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])(?:identity\s+number|national\s+id(?:\s+number)?|id\s+number)(?![a-z0-9])/,
];

const TCKN_DIGIT_RE = /(?<!\d)(\d{11})(?!\d)/g;

// --- TCKN veri talebi bağlamı (kesinlik önlemi) ---
// 'Kimlik kartınızı getirmeyi unutmayın' / 'yanınızda bulundurun' gibi ifadeler
// veri talebi DEĞİLDİR. sensitive.tckn yalnızca (a) metinde geçerli 11 haneli
// TCKN varsa veya (b) kimlik ifadesinin yakınında bir numara/bilgi adımı
// (no/numara/bilgi/tckn) VE bir istek fiili (gir/yaz/gönder/ilet/paylaş/
// doğrula/yükle/formu) birlikte geçiyorsa üretilir.
const TCKN_CONTEXT_WINDOW = 80;

const TCKN_NOUN_RE = /(?<![a-z])(?:no(?![a-z])|numara[a-z]*|bilgi[a-z]*|tckn[a-z]*)/;

const TCKN_REQUEST_VERB_RE =
  /(?<![a-z])(?:gir(?:in|iniz|mek|men|erek|erseniz)?|yaz(?:in|iniz|arak|man|dir)?|gonder(?:in|iniz|mek|men)?|ilet(?:in|iniz|men|mek)?|paylas(?:in|iniz|mak|arak|man)?|dogrula(?:yin|yiniz|sin|yarak|mak|ma)?|yukle(?:yin|yiniz|men|mek|ye)?|form(?:u|unu|unda|da)?)(?![a-z])/;

function tcknContextRequestsData(folded: string, start: number, end: number): boolean {
  const windowStart = Math.max(0, start - TCKN_CONTEXT_WINDOW);
  const windowEnd = Math.min(folded.length, end + TCKN_CONTEXT_WINDOW);
  const window = folded.slice(windowStart, windowEnd);
  return TCKN_NOUN_RE.test(window) && TCKN_REQUEST_VERB_RE.test(window);
}

const IBAN_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])tr(?:[ \t]*\d){24}(?![a-z0-9])/,
  /(?<![a-z0-9])iban(?:a|i|in|iniz|inizi|inizin|im|imi|lar[a-z]*)?(?![a-z0-9])/,
];

// Para ya da IBAN isteniyor mu? "Sana hangi IBAN'a atayım?" istek değildir.
const IBAN_REQUEST_RE =
  /(?<![a-z])(?:gonder|ilet|paylas|yaz|gir|at|yatir|aktar|yolla|soyle|ver|guncelle|dogrula|havale\s+(?:yap|ed)|eft\s+yap|ode)(?:y?[iu]n(?:[iu]z)?|[iuae]?r\s*m[iu]s[iu]n(?:[iu]z)?|m[ae]n(?:[iu]z)?|[iuae]?rs[ae]n(?:[iu]z)?|s[ae]n(?:[iu]z)?|[ae]bilir[a-z\s]*|m[ae]l[iy][a-z]*|)(?![a-z])|(?<![a-z])(?:lazim|gerek[a-z]*|send|transfer|wire|provide|enter|share)(?![a-z])/;
// Para gönderme fiili komşu cümlede de geçerlidir ("IBAN aşağıda. Bugün gönderin."); "paylaşın",
// "yazın" gibi genel fiiller ise yalnız IBAN'ın geçtiği cümlede istek sayılır.
const MONEY_VERB_RE =
  /(?<![a-z])(?:gonder|yatir|aktar|yolla|at|ode|havale|eft|transfer|send|wire|lazim|gerek)/;

function ibanIsRequested(folded: string): boolean {
  // IBAN'ın kendi içindeki boşluklar ve "TL." cümleyi bölmesin.
  const sentences = folded.split(/[.!?](?=\s|$)|\n+/);
  return sentences.some((sentence, i) => {
    if (!IBAN_PATTERNS.some((re) => re.test(sentence))) return false;
    if (IBAN_REQUEST_RE.test(sentence)) return true;
    // Boş satırlar atlanır: istek çoğu zaman IBAN'ın üstündeki ya da altındaki satırdadır.
    const near = [...sentences.slice(0, i).filter((s) => s.trim()).slice(-2), ...sentences.slice(i + 1).filter((s) => s.trim()).slice(0, 2)];
    return near.some((s) => IBAN_REQUEST_RE.test(s) && MONEY_VERB_RE.test(s));
  });
}

// Tehdit alıcıya yöneltilmiş mi? "Ceza hukuku sınavı" değil, "hakkınızda ceza…".
const THREAT_ADDRESSED_RE =
  /[a-z](?:iniz|unuz|niz|nuz)[a-z]*(?![a-z])|(?<![a-z])(?:size|sizi|sizin|hakkinda|adina|adiniza|aleyhine|you|your|account)(?![a-z])|https?:|www\.|(?<!\d)0\s?\(?[2358]\d{2}\)?[\s-]?\d{3}/;

const OTP_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])tek\s+kullanimlik\s+(?:sifre|kod|parola|pin)[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])sms\s+(?:kod[a-z]*|dogrulama[a-z]*|onay[a-z]*|guvenlik\s+kod[a-z]*|sifre[a-z]*)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:dogrulama|onay)\s+kod[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])(?:onay|dogrulama)\s+(?:sms[a-z]*|mesaj[a-z]*)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:otp|2fa|iki\s+(?:asamali|faktorlu)\s+(?:dogrulama|onay)\s+kod[a-z]*)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:verification\s+code|security\s+code|one[- ]time\s+(?:password|code|pin)|sms\s+code|auth(?:entication)?\s+code)(?![a-z0-9])/,
];

// --- Teslim bağlamı muafiyeti (deliver vs. request ayrımı) ---
// Gerçek banka/kurum SMS'leri kullanıcıya kod/şifre VERİR ("şifreniz 482913");
// oltalama ise kullanıcıdan bilgi İSTER. Teslim bağlamı + istek fiili yokluğu +
// URL yokluğu birlikteyse sensitive.credentials/sensitive.otp üretilmez.

// Şifre/kod/parola/pin ifadesine hemen ardından gelen sayısal kod (teslim göstergesi).
// EN alternatif: "Your code is 482913", "code: 482913", "Your WhatsApp code is 123-456".
const DELIVERY_CODE_RE =
  /(?<![a-z0-9])(?:sifre|kod|parola|pin)[a-z]{0,12}\s*(?:kodu\s*)?[:=]?\s*\d{3,8}(?!\d)|(?<![a-z0-9])(?:code|password|passcode|pin|otp)\s*(?:is|:|=)?\s*\d{3,8}(?!\d)/;

// "kodu kimseyle paylaşmayınız" / "do not share" uyarısı (teslim mesajlarının imzası).
const SHARE_WARNING_RE =
  /kims(?:eyle|e\s+ile)\s+paylas(?:ma|may[inı]n)|paylasmay(?:in|iniz)|do\s+not\s+share|don'?t\s+share|never\s+share/;

// Kullanıcıdan bilgi isteyen fiiller (istek göstergesi); "paylaşmayın" gibi
// olumsuz formlar bilinçli olarak eşleşmez.
const REQUEST_VERB_RE = new RegExp(
  [
    /(?<![a-z])gir(?:in|iniz|mek|seniz|in)(?![a-z])/.source,
    /(?<![a-z])gonder(?:in|iniz)(?![a-z])/.source,
    /(?<![a-z])ilet(?:in|iniz)(?![a-z])/.source,
    /(?<![a-z])paylas(?:in|iniz)(?![a-z])/.source,
    /(?<![a-z])yaz(?:in|iniz)(?![a-z])/.source,
    /(?<![a-z])soyle(?:yin|yiniz)?(?![a-z])/.source,
    /(?<![a-z])oku(?:yun|yunuz)(?![a-z])/.source,
    /(?<![a-z])ver(?:in|iniz)(?![a-z])/.source,
    /(?<![a-z])tikla(?:yin|yiniz|yarak)(?![a-z])/.source,
    /(?<![a-z])dogrula(?:yin|yiniz|sin|yarak|mak)(?![a-z])/.source,
    /(?<![a-z])onayla(?:yin|yiniz|sin|yarak|mak)(?![a-z])/.source,
    /(?<![a-z])bildir(?:in|iniz)(?![a-z])/.source,
  ].join('|')
);

// İstek bağlamının zayıf göstergesi: bağlantı sözcüğü geçmesi.
const LINK_WORD_RE = /(?<![a-z])(?:link|baglanti|baglantiya|baglantida)(?![a-z])/;

const HAS_URL_RE = /https?:\/\/|www\./i;

// --- Vishing (telefon üzerinden kod/şifre talebi) göstergeleri ---
// "Bu kodu hattımızdaki temsilciye söyleyiniz" klasik vishing'dir: kod teslim
// edilmiş gibi görünse de fiilen bir TELEFON PERSONELİNE ILETME isteğidir.
// Temsilci/çagrı merkezi sözcüğü kod/şifre sözüyle aynı yerde geçiyorsa mesaj
// teslim değil istektir; teslim muafiyeti uygulanmaz.
const AGENT_WORD_RE =
  /(?<![a-z])(?:temsilci[a-z]*|yetkili[a-z]*|arayan[a-z]*|cagri\s+merkez[a-z]*|operator[a-z]*|agents?|representatives?|advisors?|support\s+(?:agent|team|staff)|customer\s+service|security\s+team|help\s*desk|helpdesk)(?![a-z])/;

// Kod/şifre sözünün kökü (ekleriyle birlikte): "kodunuz", "şifrenizi" vb.
const REQUESTED_CODE_WORD_RE =
  /(?<![a-z0-9])(?:kod|sifre|parola|pin)[a-z]*(?![a-z0-9])/;

// Olumsuz bilinçlendirme cümleleri ("yetkililer kodunuzu asla istemez", "our team
// will never ask for your code") istek değildir; bu kalıplar pencerede geçiyorsa
// temsilci bağlamı istek sayılmaz.
const NEGATED_REQUEST_RE =
  /(?:asla|isteme[a-z]*)|never\s+(?:ask(?:s|ed)?|request(?:s|ed)?|share|give|send|tell|read|forward)|will\s+never|do\s*not\s+(?:share|give|send|tell|read|forward)|don'?t\s+(?:share|give|send|tell|read|forward)/;

// Kod/şifre sözü ile temsilci sözü arasındaki en fazla uzaklık (karakter).
const AGENT_REQUEST_WINDOW = 80;

// --- QA2 (Q9): linksiz OTP isteme (soru biçimli rica) ---
// 'Telefonunuza gelen 6 haneli kodu bana söyler misiniz?' — kod kullanıcıya
// GELEN (teslim edilen) bir koddur ve mesaj onu KULLANICIDAN geri ister;
// klasik vishing/OTP dolandırıcılığıdır. Göstergeler: kod sözcüğü + soru ekli
// istek fiili (söyler/iletir/okur/yazar/paylaşır mısınız) + pencerede
// 'gelen/ulaşan/gönderilen' kalıbı YA DA 'bana/bize' yönlenmesi. Soru eki tüm
// ünlü uyumu varyantlarını kapsar (mı/mi/mu/mü + sınız/siniz/sunuz/sünüz ve
// tekil -sın/-sin/-sun/-sün; katlanmış metinde i/u'ya düşer). Teslim muafiyeti
// bozulmaz: 'kodunuz 482913, kimseyle paylaşmayın' ÜRETMEZ (kod bize aittir,
// soru ekli istek fiili yok).
const OTP_REQUEST_WINDOW = 100;

const OTP_INCOMING_RE =
  /(?<![a-z])(?:gelen|ulasan|gonderilen|az\s+once|az\s+önce)(?![a-z])/;

// 'Yanlışlıkla senin numarana kod gönderdim, bana atabilir misin?': WhatsApp hesabı
// çalma kalıbı. 'Kupon kodunu gönderebilir misin' ile karışmasın diye bu geniş istek
// biçimi yalnız kod alıcıya GELMİŞSE ya da yanlış numara bahanesi varsa sayılır.
const OTP_WRONG_NUMBER_RE = /(?<![a-z])yanlis(?:lik)?[a-z]*(?![a-z])/;
const OTP_BROAD_REQUEST_RE =
  /(?<![a-z])(?:(?:soyle|ilet|oku|yaz|paylas|gonder|at|yolla|ver)y?[ae]?bilir\s*(?:mi|mu)[a-z]*|(?:soyle|ilet|yaz|paylas|gonder|at|yolla)[iuae]?r\s*(?:mi|mu)[a-z]*|(?:bana|geri)\s+(?:[a-z]+\s+){0,2}?(?:soyle|ilet|yaz|gonder|at|yolla)(?:y?[iu]n(?:[iu]z)?|s[ae]n[ae]|[iuae]?rs[ae]n(?:[iu]z)?)?)(?![a-z])/;

// Soru eki kalıbı burada ayrıca tanımlı (QUESTION_PARTICLE_SRC modülde daha
// aşağıda tanımlandığı için referans yerine birebir kaynak kullanılır).
// Ünlü uyumu: katlanmış metinde ı→i, ü→u; 'musunuz/sınız/sünüz' vb. hepsi
// (mi|mu) + s + (i|u) + n + ((i|u)z?) biçimine düşer.
const OTP_QUESTION_PARTICLE_SRC = String.raw`\s*(?:mi|mu)(?:s(?:i|u)n(?:(?:i|u)z)?)?`;
const OTP_QUESTION_REQUEST_RE = new RegExp(
  `(?<![a-z])(?:(?:soyle|ilet|oku|yaz|paylas|gonder|gir|ver|at|yoll)(?:ir|er|ur|ar|r)?${OTP_QUESTION_PARTICLE_SRC}|(?:soyle|ilet|oku|yaz|paylas)(?:y|t)?(?:e|a)bilir${OTP_QUESTION_PARTICLE_SRC})(?![a-z])`
);

function matchOtpRequestSpans(folded: string): RawSpan[] {
  const spans: RawSpan[] = [];
  const re = new RegExp(REQUESTED_CODE_WORD_RE.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(folded)) !== null) {
    const word = m[0];
    if (!word) {
      re.lastIndex++;
      continue;
    }
    const start = m.index;
    const end = start + word.length;
    const windowStart = Math.max(0, start - OTP_REQUEST_WINDOW);
    const windowEnd = Math.min(folded.length, end + OTP_REQUEST_WINDOW);
    const window = folded.slice(windowStart, windowEnd);
    if (
      (OTP_INCOMING_RE.test(window) ||
        /(?<![a-z])(?:bana|bize)(?![a-z])/.test(window)) &&
      OTP_QUESTION_REQUEST_RE.test(window)
    ) {
      spans.push({ start, end });
    } else if (
      (OTP_INCOMING_RE.test(window) || OTP_WRONG_NUMBER_RE.test(window)) &&
      OTP_BROAD_REQUEST_RE.test(window) &&
      !NEGATED_REQUEST_RE.test(window)
    ) {
      spans.push({ start, end });
    }
  }
  return spans;
}

// --- EN linksiz OTP isteme (İngilizce vishing) ---
// 'Please read me the 6-digit code we just sent to your phone' / 'share the
// code we sent' / 'forward the verification code you received' — kodun
// KULLANICIDAN GERİ istenmesi. Üç gösterge birlikte: kod sözcüğü (code/otp/
// passcode...) + ifşa fiili (read/tell/share/give/forward...) + kodun
// kullanıcıya gelmiş olma kalıbı (we sent / sent to your / you received).
// Olumsuz uyarı muafiyeti: 'do not share it' / 'never share' penceredeyse istek sayılmaz.
const OTP_EN_REQUEST_WINDOW = 100;

const OTP_EN_CODE_WORD_RE =
  /(?<![a-z0-9])(?:codes?|otp|passcode|password|pin)(?![a-z0-9])/;

const OTP_EN_REQUEST_VERB_RE =
  /(?<![a-z])(?:read(?:\s+out)?|tell|share|give|forward|repeat|send\s+(?:me|us|it|that)|text\s+(?:me|us))(?![a-z])/;

const OTP_EN_INCOMING_RE =
  /(?<![a-z])(?:we\s+(?:have\s+)?(?:just\s+)?sent|sent\s+(?:to\s+you|to\s+your|you)|you\s+(?:have\s+)?(?:just\s+)?received|just\s+received|(?:accidentally|by\s+(?:mistake|accident))(?=[^.!?]*(?:code|number|phone))|sent\s+[^.!?]{0,40}?by\s+(?:mistake|accident))(?![a-z])/;

const OTP_EN_NEGATION_RE =
  /(?:do\s*not|don'?t|never|please\s+do\s+not)\s+(?:share|give|send|tell|read|forward|repeat)/;

function matchOtpRequestSpansEn(folded: string): RawSpan[] {
  const spans: RawSpan[] = [];
  const re = new RegExp(OTP_EN_CODE_WORD_RE.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(folded)) !== null) {
    const word = m[0];
    if (!word) {
      re.lastIndex++;
      continue;
    }
    const start = m.index;
    const end = start + word.length;
    const windowStart = Math.max(0, start - OTP_EN_REQUEST_WINDOW);
    const windowEnd = Math.min(folded.length, end + OTP_EN_REQUEST_WINDOW);
    const window = folded.slice(windowStart, windowEnd);
    if (
      OTP_EN_REQUEST_VERB_RE.test(window) &&
      OTP_EN_INCOMING_RE.test(window) &&
      !OTP_EN_NEGATION_RE.test(window)
    ) {
      spans.push({ start, end });
    }
  }
  return spans;
}

// --- QA2 (Q9): kibar BEC (iş e-postası dolandırıcılığı) ---
// Para transferi/ödeme sözü ile birlikte gizlilik ('kimseyle paylaşmayalım'),
// erteleme ('detayları sonra konuşuruz') veya aciliyet ('bugün içinde')
// kalıplarından en az biri geçiyorsa acil para talebi sayılır. Meşru
// 'kira ödemesini bugün yaptım' üretmez (gizlilik/erteleme yok, 'bugün
// içinde' kalıbı yok).
const BEC_WINDOW = 120;

const BEC_MONEY_RE =
  /(?<![a-z0-9])(?:transfer|havale|eft|odeme|ode(?!v)[a-z]*|gonderil[a-z]*|gonder[a-z]*|yatir[a-z]*|iban[a-z]*|para(?!graf|metre|lel)[a-z]*|\d[\d.,]{0,24}\s*(?:tl|₺)|payment|invoice|wire|transfer|bank\s+transfer|[$£€]\s*[\d.,]+|\d[\d.,]{0,24}\s*(?:usd|eur|gbp|aud|cad|dollars?|pounds?|euros?))(?![a-z0-9])/;

// 'gönder' tek başına para sözü değildir: 'dosyayı bugün içinde gönderebilir misin'.
// Yalnız aynı pencerede gerçek bir para sözü varsa sayılır.
const BEC_BARE_VERB_RE = /^gonder/;
const BEC_MONEY_NOUN_RE = new RegExp(BEC_MONEY_RE.source.replace('gonderil[a-z]*|gonder[a-z]*|', ''));

const BEC_SECRECY_RE =
  /kimseyle\s+paylas(?:ma|ma[yi]alim|mayin|mayalim)|aramizda\s+kal[a-z]*|gizli\s+tut[a-z]*|kimsenin\s+bilmesin[a-z]*|keep\s+(?:this|it)\s+(?:between\s+us|confidential|private|off\s+the\s+record)|only\s+between\s+us|don'?t\s+tell\s+anyone|not\s+(?:to\s+)?(?:be\s+)?shared|for\s+your\s+eyes\s+only/;

const BEC_DEFERRAL_RE =
  /sonra\s+konus[a-z]*|detaylar(?:[iı]n?[iı]?)?\s+sonra|sonra\s+(?:gonder|ilet|paylas|gonderir|gönderir)[a-z]*|sonra\s+anlat[a-z]*|discuss\s+(?:this|it)\s+later|share\s+(?:the\s+)?(?:account|details?)[a-z]*\s+later|send\s+(?:the\s+)?(?:account|details?)[a-z]*\s+later|i'?ll\s+(?:explain|share|send|tell)\s+(?:you\s+)?later|details?\s+later|more\s+on\s+(?:this|that)\s+later/;

const BEC_URGENCY_RE = /bugun\s+icinde|by\s+end\s+of\s+(?:the\s+)?day|end\s+of\s+day|eod|within\s+the\s+hour|before\s+the\s+end\s+of\s+(?:the\s+)?(?:business\s+)?day|treat\s+(?:this|it)\s+as\s+urgent|as\s+urgent/;

// EN tedarikçi/IBAN değişikliği bildirimi: 'bank account details have changed',
// 'new account details', 'remit to the new account' — BEC'nin klasik kanalı;
// para sözüyle aynı penceredeyse acil para talebi sayılır. Meşru bildirimler
// de bu dilde yazıldığından orta bant (Şüpheli) uygun, Yüksek taşımamalı.
const BEC_BANK_CHANGE_RE =
  /bank\s+account\s+details\s+(?:have\s+)?changed|new\s+(?:bank\s+)?account\s+details|remit\s+to\s+(?:the\s+)?(?:new\s+)?account|account\s+(?:details?\s+)?(?:have|has)\s+changed/;

// Bankanın "şifrenizi/bu kodu kimseyle paylaşmayın" uyarısı gizlilik baskısı değildir.
const CODE_SECRECY_RE =
  /(?<![a-z])(?:kod|sifre|parola|pin)[a-z]*\s+(?:lutfen\s+)?kimseyle\s+paylas[a-z]*/g;

function matchBecMoneySpans(source: string): RawSpan[] {
  // Uzunluk korunur: bulunan konumlar özgün metne eşlenir.
  const folded = source.replace(CODE_SECRECY_RE, (m) => ' '.repeat(m.length));
  const spans: RawSpan[] = [];
  const re = new RegExp(BEC_MONEY_RE.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(folded)) !== null) {
    const matched = m[0];
    if (!matched) {
      re.lastIndex++;
      continue;
    }
    const start = m.index;
    const end = start + matched.length;
    const windowStart = Math.max(0, start - BEC_WINDOW);
    const windowEnd = Math.min(folded.length, end + BEC_WINDOW);
    const window = folded.slice(windowStart, windowEnd);
    if (BEC_BARE_VERB_RE.test(matched) && !BEC_MONEY_NOUN_RE.test(window)) continue;
    if (
      BEC_SECRECY_RE.test(window) ||
      BEC_DEFERRAL_RE.test(window) ||
      BEC_URGENCY_RE.test(window) ||
      BEC_BANK_CHANGE_RE.test(window)
    ) {
      spans.push({ start, end });
    }
  }
  return spans;
}

// --- EN aile taklidi acil para (Hi Mum / new number / dropped my phone) ---
// Saldırgan aile üyesi gibi yazıp ('Hi Mum'), telefon kaybı/yeni numara
// bahanesiyle para transferi ister. Üç gösterge BİRLİKTE: aile hitabı +
// telefon bahanesi (veya aciliyet) + para/transfer/ödeme isteği. 'Hi Mum, can
// you transfer £10 for lunch' gibi gerçek aile mesajları (bahane ve aciliyet
// yok) tetiklememeli.
const FAMILY_MONEY_WINDOW = 140;

const FAMILY_CUE_RE =
  /(?<![a-z])(?:mum|mom|dad|mummy|mommy|papa|mama|brother|sister|grandma|grandpa|grandad|nan|uncle|aunt)(?![a-z])/;

const FAMILY_PHONE_PRETEXT_RE =
  /(?<![a-z])(?:new\s+number|lost\s+my\s+phone|dropped\s+my\s+phone|broke\s+my\s+phone|smashed\s+my\s+phone|phone\s+(?:is\s+)?(?:lost|broken|stolen|dead|smashed|damaged)|stolen\s+phone|can'?t\s+(?:use|access|unlock)\s+my\s+phone|my\s+phone\s+got\s+(?:lost|stolen|broken|smashed))(?![a-z])/;

const FAMILY_MONEY_REQUEST_RE =
  /(?<![a-z0-9])(?:transfer|send|wire|pay)\s+(?:\d[\d.,]{0,24}\s+)?(?:\d[\d.,]{0,24}\s*)?(?:gbp|usd|eur|aud|cad|pounds?|dollars?|euros?|[$£€])|\d[\d.,]{0,24}\s*(?:gbp|usd|eur|aud|cad|pounds?|dollars?|euros?)(?![a-z0-9])|[$£€]\s*[\d.,]+/;

const FAMILY_URGENCY_RE =
  /(?<![a-z])(?:urgent(?:ly)?|asap|emergency|right\s+now|immediately|as\s+soon\s+as\s+possible|today|tonight)(?![a-z])/;

// TR karşılığı: 'numaram değişti / telefonum bozuldu' bahanesi + para İSTEĞİ. Numara
// sözcüğü harf düşürülmüş yazımları da kapsar ('nuaram'); tek başına sinyal değildir.
const FAMILY_PHONE_PRETEXT_TR_RE =
  /(?<![a-z])(?:n[umar]{3,6}\s+d[egis]{3,5}ti|yeni\s+(?:numaram|hattim)|(?:telefonum|hattim)[a-z]*\s+(?:[a-z]+\s+){0,2}(?:kirildi|bozuldu|calindi|kayboldu|dustu|kapandi|degisti))(?![a-z])/;

// Yalnız istek kipi: 'gönderdim', 'yatırdım' gibi bildirimler eşleşmez.
const FAMILY_MONEY_REQUEST_TR_RE =
  /(?<![a-z0-9])(?:\d[\d.,]{0,24}\s*(?:bin\s+)?(?:tl|₺|lira)(?:'?[a-z]{1,3})?|para|borc|havale|eft|iban(?:'?[a-z]{1,3})?)(?:\s+[a-z]{2,15}){0,4}?\s+(?:(?:gonder|ilet|yoll|aktar|yatir|at|yap|ver)(?:(?:[a-z]{0,2}bilir|ir|ur|ar|er)\s*(?:mi|mu)[a-z]*|[a-z]{0,2}(?:bilir|r)?sen(?:iz)?|in|iniz|a)?|lazim|gerek(?:iyor|li)?|ihtiyac[a-z]*)(?![a-z])/;

// 'Baba ben Emre, kaza yaptım, kimseye söylemeden bu hesaba 7.500 TL gönder' ve
// 'Oğlunuz kaza yaptı, hemen para yatırın'. Gerçek bir yakın da yardım isteyebilir;
// bu yüzden yakınlık + kötü haber + aktarma isteği yetmez, baskı da aranır.
const EMERGENCY_WINDOW = 220;
const EMERGENCY_KIN_RE =
  /(?<![a-z])(?:anne(?:m|cim|cigim)?|baba(?:m|cim|cigim)?|abi(?:m|cim)?|abla(?:m|cim)?|kardesim|dede(?:m|cim)?|babaanne(?:m|cim)?|anneanne(?:m|cim)?|amca(?:m|cim)?|dayi(?:m|cim)?|teyze(?:m|cim)?|hala(?:m|cim)|(?:oglunuz|kiziniz|esiniz|torununuz|kardesiniz|yegeniniz|yakininiz|cocugunuz|oglun|kizin|torunun)[a-z]*)(?![a-z])/;
const EMERGENCY_TROUBLE_RE =
  /(?<![a-z])(?:kaza\s+(?:yap|gecir)[a-z]*|kazaya\s+karis[a-z]*|(?:birine|birini|adama|cocuga|yayaya)\s+(?:carp|ez)[a-z]*|bas(?:im|i)\s+(?:dertte|belada)|karakolda[a-z]*|gozalt[a-z]*|nezarette[a-z]*|tutuklan[a-z]*|hastanede[a-z]*|ameliyat[a-z]*|yogun\s+bakim[a-z]*|kacirildi[a-z]*)(?![a-z])/;
const EMERGENCY_MONEY_RE =
  /(?<![a-z0-9])(?:\d[\d.,]{0,24}\s*(?:bin\s+)?(?:tl|₺|lira|euro|dolar)|para(?:yi|ya)?|nakit|kefalet[a-z]*|iban[a-z']*|(?:bu|su)\s+hesaba)(?![a-z])/;
const EMERGENCY_SEND_RE =
  /(?<![a-z])(?:(?:gonder|yatir|aktar|at|ilet|yolla|(?:havale|eft)\s+(?:yap|et))(?:y?[iu]n(?:[iu]z)?|s[ae]n[ae]|[iuae]?rs[ae]n(?:[iu]z)?|y?[ae]?bilir\s*(?:mi|mu)[a-z]*|[iuae]?r\s*(?:mi|mu)[a-z]*|m[ae]n(?:[iu]z)?\s+(?:lazim|gerek(?!me)[a-z]*|sart))?)(?![a-z])/g;
const EMERGENCY_PRESSURE_RE =
  /(?<![a-z])(?:kimse(?:ye|nin|yle)|(?:anne|baba)(?:me|ma|mlara|na)\s+(?:sakin\s+)?(?:soyleme|deme)|aramizda\s+kal[a-z]*|yoksa|aksi\s+halde|acil(?:en)?(?!\s+(?:servis|degil))|hemen(?!\s+degil)|derhal|sikayet[a-z]*|karsi\s+taraf|(?:beni\s+)?arama(?:yin)?|telefonum\s+(?:kirildi|bozuldu|kapali|yok)|(?:yarim|bir|\d+)\s+(?:saat|dakika)\s+icinde)(?![a-z])/;

function matchEmergencyMoneySpans(folded: string): RawSpan[] {
  return [...folded.matchAll(EMERGENCY_SEND_RE)].flatMap((m) => {
    const end = m.index + m[0].length;
    const window = folded.slice(Math.max(0, m.index - EMERGENCY_WINDOW), end + EMERGENCY_WINDOW);
    const roles = [EMERGENCY_KIN_RE, EMERGENCY_TROUBLE_RE, EMERGENCY_MONEY_RE, EMERGENCY_PRESSURE_RE];
    return roles.every((role) => role.test(window)) ? [{ start: m.index, end }] : [];
  });
}

function matchFamilyMoneySpans(folded: string): RawSpan[] {
  const spans = collectRegexSpans(folded, [FAMILY_MONEY_REQUEST_TR_RE]).filter((span) =>
    FAMILY_PHONE_PRETEXT_TR_RE.test(
      folded.slice(Math.max(0, span.start - FAMILY_MONEY_WINDOW), span.end + FAMILY_MONEY_WINDOW)
    )
  );
  spans.push(...matchEmergencyMoneySpans(folded));
  const re = new RegExp(FAMILY_MONEY_REQUEST_RE.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(folded)) !== null) {
    const matched = m[0];
    if (!matched) {
      re.lastIndex++;
      continue;
    }
    const start = m.index;
    const end = start + matched.length;
    const windowStart = Math.max(0, start - FAMILY_MONEY_WINDOW);
    const windowEnd = Math.min(folded.length, end + FAMILY_MONEY_WINDOW);
    const window = folded.slice(windowStart, windowEnd);
    if (
      FAMILY_CUE_RE.test(window) &&
      (FAMILY_PHONE_PRETEXT_RE.test(window) || FAMILY_URGENCY_RE.test(window))
    ) {
      spans.push({ start, end });
    }
  }
  return spans;
}

function matchAgentRequestSpans(folded: string): RawSpan[] {
  const spans: RawSpan[] = [];
  const re = new RegExp(REQUESTED_CODE_WORD_RE.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(folded)) !== null) {
    const word = m[0];
    if (!word) {
      re.lastIndex++;
      continue;
    }
    const start = m.index;
    const end = start + word.length;
    const windowStart = Math.max(0, start - AGENT_REQUEST_WINDOW);
    const windowEnd = Math.min(folded.length, end + AGENT_REQUEST_WINDOW);
    const window = folded.slice(windowStart, windowEnd);
    if (AGENT_WORD_RE.test(window) && !NEGATED_REQUEST_RE.test(window)) {
      spans.push({ start, end });
    }
  }
  return spans;
}

// --- Meşru hediye verme / kampanya bilgilendirmesi muafiyeti ---
// 'Doğum günün için sana hediye kartı aldım' (hediye VERME, kod teslimi) ve
// 'Google Play hediye kartı kampanyası' (bilgilendirme) ödül vaadi değildir;
// çıplak 'hediye' eşleşmesi bu bağlamda düşer. 'Kazandınız', 'tebrikler',
// 'çekiliş' gibi güçlü kalıplar ve talep dili (gönder/tıkla...) pencerede
// geçiyorsa muafiyet UYGULANMAZ; yüksek indirim eşleşmeleri de dokunulmazdır.
const GIFT_GIVING_WINDOW = 90;

// Ödül/hediye vaadiyle birlikte para ya da bilgi isteniyor (yalnız "tıklayın" değil).
const REWARD_REQUEST_RE =
  /(?<![a-z])(?:gonder|yatir|ode(?!me)|ilet|paylas|gir|doldur|kaydol|aktar|dogrula)(?:y?[iu]n(?:[iu]z)?|m[ae]n(?:[iu]z)?|[iuae]?rs[ae]n(?:[iu]z)?)(?![a-z]*\s+(?:isten?me|gerekme[zy]))[a-z]*/;

const GIFT_GIVING_CUE_RE =
  /(?<![a-z])(?:aldigim[a-z]*|aldim|aldik|aldiniz|hediyem[a-z]*|armagan[a-z]*|kampanya[a-z]*)(?![a-z])/;

const REWARD_CLAIM_GUARD_RE =
  /(?<![a-z])(?:kazan[a-z]*|tebrik[a-z]*|cekilis[a-z]*|odul[a-z]*|tikla[a-z]*|basvur[a-z]*|katil[a-z]*|gonder[a-z]*|ilet[a-z]*|paylas[a-z]*|yukle[a-z]*|gir(?:in|iniz)|istek[a-z]*|iste[a-z]*|link[a-z]*|baglanti[a-z]*)(?![a-z])/;

function benignGiftGivingMention(folded: string, span: RawSpan): boolean {
  if (!folded.slice(span.start, span.end).startsWith('hediye')) return false;
  const windowStart = Math.max(0, span.start - GIFT_GIVING_WINDOW);
  const windowEnd = Math.min(folded.length, span.end + GIFT_GIVING_WINDOW);
  const window = folded.slice(windowStart, windowEnd);
  if (REWARD_CLAIM_GUARD_RE.test(window)) return false;
  return GIFT_GIVING_CUE_RE.test(window);
}

// "Vergi iadeniz hesabınıza yatırılmıştır": ödeme tamamlanmış, sizden bir şey
// istenmiyor. Bağlantı ya da istek varsa muafiyet uygulanmaz.
const REFUND_SETTLED_RE =
  /(?<![a-z])(?:yatir|aktar|gonder)il(?:mis|di)[a-z]*|(?<![a-z])(?:yat(?:ti|mis)|oden(?:di|mis)|gec(?:ti|mis))[a-z]*/;
const REFUND_ACTION_RE =
  /https?:|www\.|(?<![a-z])(?:tikla|bas(?:in|iniz)|basvur|katil|gir(?:in|iniz)|gonder(?:in|iniz)|ilet(?:in|iniz)|paylas|onayla|dogrula|guncelle|ara(?:yin|yiniz)|link|baglanti|almak\s+icin)[a-z]*/;

function settledRefundMention(folded: string, span: RawSpan): boolean {
  if (!folded.slice(span.start, span.end).includes('iade')) return false;
  if (REFUND_ACTION_RE.test(folded) || BARE_DOMAIN_RE.test(folded)) return false;
  return REFUND_SETTLED_RE.test(folded.slice(span.end, span.end + GIFT_GIVING_WINDOW));
}

function matchTooGood(folded: string): RawSpan[] {
  const spans = collectRegexSpans(folded, TOO_GOOD_PATTERNS);
  for (const pattern of [HIGH_DISCOUNT_BEFORE_RE, HIGH_DISCOUNT_AFTER_RE]) {
    const re = new RegExp(pattern.source, pattern.flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(folded)) !== null) {
      const matched = m[0];
      if (matched.length === 0) {
        re.lastIndex++;
        continue;
      }
      const numRaw = m[1] ?? m[2] ?? m[3];
      const pct = numRaw ? Number(numRaw) : NaN;
      if (Number.isFinite(pct) && pct >= 70 && pct <= 100) {
        spans.push({ start: m.index, end: m.index + matched.length });
      }
    }
  }
  return spans.filter(
    (span) => !benignGiftGivingMention(folded, span) && !settledRefundMention(folded, span)
  );
}

function matchPaymentRequest(folded: string): RawSpan[] {
  // Ücret/bedel kalıpları da istek fiili penceresine tabidir (F1).
  const spans = collectRegexSpans(folded, PAYMENT_REQUEST_PATTERNS).filter((span) =>
    paymentRequestContext(folded, span.start, span.end)
  );
  const re = new RegExp(SMALL_TL_RE.source, SMALL_TL_RE.flags);
  let m: RegExpExecArray | null;
  while ((m = re.exec(folded)) !== null) {
    const matched = m[0];
    if (matched.length === 0) {
      re.lastIndex++;
      continue;
    }
    const rawNum = m[1] ?? m[2];
    if (!rawNum) continue;
    const amount = parseTlAmount(rawNum);
    if (amount === undefined || amount <= 0 || amount > 250) continue;
    if (!paymentRequestContext(folded, m.index, m.index + matched.length)) continue;

    spans.push({ start: m.index, end: m.index + matched.length });
  }
  return spans;
}

function matchTckn(text: string): RawSpan[] {
  const folded = dropNotRequested(text);
  const patternSpans = collectRegexSpans(folded, TCKN_PATTERNS);
  const digitSpans: RawSpan[] = [];
  const re = new RegExp(TCKN_DIGIT_RE.source, TCKN_DIGIT_RE.flags);
  let m: RegExpExecArray | null;
  while ((m = re.exec(folded)) !== null) {
    const digits = m[1];
    if (!digits) {
      re.lastIndex++;
      continue;
    }
    if (isValidTckn(digits)) {
      digitSpans.push({ start: m.index, end: m.index + digits.length });
    }
  }

  // Geçerli 11 haneli TCKN varsa veri talebi kanıtlıdır; tüm eşleşmeler kalır.
  // Aksi halde yalnızca numara/bilgi adımı + istek fiili bağlamındaki eşleşmeler.
  if (digitSpans.length > 0) {
    return [...patternSpans, ...digitSpans];
  }
  return patternSpans.filter((span) => tcknContextRequestsData(folded, span.start, span.end));
}

// --- Vishing: telefonla arama yönlendirmesi (lang.callback) ---
// Kargo SMS'i: 'Bilgi için 0850 455 12 12 numaralı hattımızı arayınız.' — telefon
// üzerinden aratılarak kod/şifre çalma (vishing) kargo ve banka dolandırıcılığında
// yaygındır. Üç gösterge BİRLİKTE aranır: telefon numarası + arama fiili +
// kurum/işlem bağlamı. Gerçek bankaların '444 0 333'ü arayabilirsiniz'
// bilgilendirmeleri de tetiklenebilir; bu yüzden ağırlık 0.28 ile tek başına
// şüpheli eşiğinin (30) altında kalır, aciliyet/tehditle birleşince yükselir.
const CALLBACK_PHONE_PATTERNS: readonly RegExp[] = [
  /(?<!\d)(?:\+|00)[ \t]*90[ \t.-]?\(?0?[2-589]\d{2}\)?(?:[ \t.-]?\d{3}[ \t.-]?\d{2}[ \t.-]?\d{2}|[ \t.-]?\d{3}[ \t.-]?\d{4}|[ \t.-]?\d{7})(?!\d)/,
  /(?<!\d)0[ \t.-]?\(?[2-589]\d{2}\)?(?:[ \t.-]?\d{3}[ \t.-]?\d{2}[ \t.-]?\d{2}|[ \t.-]?\d{3}[ \t.-]?\d{4}|[ \t.-]?\d{7})(?!\d)/,
  /(?<!\d)444(?:[ \t.-]?\d){3,6}(?!\d)/,
];

// Yalnız "aramak" ve "ulaşmak" fiilinin çağrı biçimleri: "Aralık", "arasında", "araç",
// "araştırma" ve "kargonuz ulaştı" arama çağrısı değildir.
const CALLBACK_VERB_RE =
  /(?<![a-z])(?:ara(?:y(?:in|iniz|arak|ip|abil|acak|acag|alim)[a-z]*|maniz[a-z]*|man|mak|rsaniz|rsan)|ar(?:ayn|yin|ain)(?:iz)?|(?<=(?:hemen|bizi|simdi|numarayi|hatti)\s)ara|ara(?=\s*(?:[.!:;,)\n\d]|$))|ulas(?:in|iniz|abil[a-z]*|arak|maniz[a-z]*|mak)|iletisime\s+gec[a-z]*|telefon\s+et[a-z]*|cagri\s+merkez[a-z]*|hat(?:imiz|iniz|imizdan|imizde)?|call(?:s|ing)?|phone\s+us|contact\s+us)(?![a-z])/;

const CALLBACK_CONTEXT_RE =
  /(?<![a-z])(?:kargo|gonderi[a-z]*|teslim[a-z]*|banka[a-z]*|hesab?[a-z]*|kart[a-z]*|ceza[a-z]*|borc[a-z]*|icra[a-z]*|vergi[a-z]*|iade[a-z]*|gumruk[a-z]*|aidat[a-z]*|abonelik[a-z]*)(?![a-z])/;

// Borç/icra/ceza bağlamı: arama yönlendirmesi bu bağlamda daha güçlü vishing
// göstergesidir ('birikmiş borç — bilgi için arayın' ailesi; tehdit içermeyen
// kibar varyantlar da bu ailenin parçasıdır) → lang.callback_debt ağırlığı.
const CALLBACK_DEBT_CONTEXT_RE =
  /(?<![a-z])(?:borc[a-z]*|icra[a-z]*|haciz[a-z]*|ceza[a-z]*|tahsilat[a-z]*|gecikme[a-z]*|birikmis)(?![a-z])/;

// --- QA2 (madde 1d): yasal ticari ileti (İYS) ret satırı ---
// Gerçek ticari SMS'lerin sonunda 'SMS RET: ... RET yaz 7889'a gönder', 'İYS',
// 'Mersis', 'B0xx' gibi yasal bilgilendirme işaretleri ve bilgi hattı numaraları
// ('B: 08502106900') bulunur. Bunlar lang.callback üretmemeli. Ağırlığı 0 bilgi
// sinyali eklenir; puanı DÜŞÜRMEZ — dolandırıcılar da bu satırı kopyalayabilir.
const COMMERCIAL_FOOTER_RE =
  /sms\s+ret|ret\s+yaz|(?<![a-z0-9])iys(?![a-z0-9])|mersis|(?<![a-z0-9])b0\d\d(?![a-z0-9])/i;

// 'B: <numara>' / 'Bilgi: <numara>' öneki — numaradan hemen önce aranır.
const FOOTER_PHONE_PREFIX_RE = /(?:^|[\s(])(?:b|bilgi)\s*:\s*$/i;

interface LineRange {
  start: number;
  end: number;
}

function commercialFooterLineRanges(folded: string): LineRange[] {
  const ranges: LineRange[] = [];
  let offset = 0;
  for (const line of folded.split('\n')) {
    // Alt bilgi ilk işaretten başlar: tek satırlık mesajın sonuna eklenen "mersis"
    // önündeki şifre ya da ödeme isteğini muaf tutmasın.
    const marker = COMMERCIAL_FOOTER_RE.exec(line);
    if (marker) {
      ranges.push({ start: offset + marker.index, end: offset + line.length });
    }
    offset += line.length + 1;
  }
  return ranges;
}

function inFooterLine(start: number, end: number, ranges: readonly LineRange[]): boolean {
  return ranges.some((range) => start < range.end && end > range.start);
}

function hasFooterPhonePrefix(folded: string, spanStart: number): boolean {
  return FOOTER_PHONE_PREFIX_RE.test(folded.slice(Math.max(0, spanStart - 12), spanStart));
}

const CALL_IMPERATIVE_RE = /(?<![a-z])(?:ara(?:yin|yiniz|maniz)|iletisime\s+gec(?:in|iniz)|call)(?![a-z])/;

function matchCallback(folded: string): RawSpan[] {
  const phoneSpans = collectRegexSpans(folded, CALLBACK_PHONE_PATTERNS);
  if (phoneSpans.length === 0) return [];
  if (!CALLBACK_VERB_RE.test(folded) || !CALLBACK_CONTEXT_RE.test(folded)) {
    return [];
  }
  const footerRanges = commercialFooterLineRanges(folded);
  if (footerRanges.length === 0) return phoneSpans;
  return phoneSpans.filter((span) => {
    // Numaranın hemen yanında "arayın" varsa alt bilgi değil, istektir: "mersis"
    // sözcüğünü eklemek arama yönlendirmesini gizlemesin.
    if (CALL_IMPERATIVE_RE.test(folded.slice(Math.max(0, span.start - 40), span.end + 40))) return true;
    if (inFooterLine(span.start, span.end, footerRanges)) return false;
    if (hasFooterPhonePrefix(folded, span.start)) return false;
    return true;
  });
}

// --- Kripto kurtarma ifadesi / özel anahtar talebi (sensitive.crypto_seed) ---
// Seed phrase (kurtarma ifadesi), özel anahtar veya mnemonic'i isteyen her talep
// cüzdan ele geçirme girişimidir: hiçbir gerçek kurum veya cüzdan sağlayıcısı
// bunu ASLA istemez. Cüzdan adı/12-24 kelime kalıbı tek başına haber yazısında da
// geçebileceği için istek fiili (gir/yaz/doğrula/paylaş...) aynı yerde aranır.
const CRYPTO_SEED_WINDOW = 80;

const CRYPTO_SEED_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])seed\s*phrase[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])(?:recovery\s+(?:phrase|key)|seed\s+words|wallet\s+seed)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:gizli\s+)?kurtarma\s+ifade[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])(?:12|24)\s*kelime(?:lik|li|si|sin[a-z]*|ler[a-z]*)?(?![a-z0-9])/,
  /(?<![a-z0-9])(?:12|24)[- ]word(?:\s+(?:recovery|seed))?(?![a-z0-9])/,
  /(?<![a-z0-9])private\s+key[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])ozel\s+anahtar[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])cuzdan\s+anahtar[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])mnemonic[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])(?:metamask|trust\s*wallet)(?![a-z0-9])/,
];

const CRYPTO_REQUEST_VERB_RE =
  /(?<![a-z])(?:gir(?:in|iniz|mek|men|erseniz)?|yaz(?:in|iniz|arak|man|dir)?|gonder(?:in|iniz|mek|men)?|ilet(?:in|iniz|men|mek)?|paylas(?:in|iniz|mak|arak|man)?|dogrula(?:yin|yiniz|sin|yarak|mak|ma)?|yukle(?:yin|yiniz|men|mek|ye)?|kopyala(?:yin|yiniz|mak)?|aktar(?:in|iniz|mak)?|form(?:u|unu|unda|da)?|enter|share|send|provide|confirm|type|submit|give|copy|paste)(?![a-z])/;

// --- Kripto bağlamı (kesinlik önlemi) ---
// 'SSH private key', 'GPG private key', 'API key' gibi geliştirici bağlamındaki
// ifadeler cüzdan ele geçirme DEĞİLDİR. crypto_seed yalnızca kripto bağlamı
// (cüzdan, wallet, kripto, coin, seed, kurtarma, mnemonic, metamask, ledger,
// binance, btc, eth) ile birlikte üretilir. Güçlü kalıpların (seed phrase,
// kurtarma ifadesi, mnemonic, metamask, trust wallet) kendi metni zaten bu
// bağlamı sağlar; 'private key' / 'özel anahtar' / '12-24 kelime' harici bağlam
// ister.
const CRYPTO_CONTEXT_RE =
  /(?:cuzdan|wallet|kripto|crypto|mnemonic|metamask|trust\s*wallet|ledger|binance|kurtarma|recovery)|(?<![a-z])(?:seed|coin|btc|eth)(?![a-z])/;

function seedContextRequestsData(folded: string, start: number, end: number): boolean {
  const windowStart = Math.max(0, start - CRYPTO_SEED_WINDOW);
  const windowEnd = Math.min(folded.length, end + CRYPTO_SEED_WINDOW);
  const window = folded.slice(windowStart, windowEnd);
  return CRYPTO_REQUEST_VERB_RE.test(window) && CRYPTO_CONTEXT_RE.test(window);
}

function matchCryptoSeed(folded: string): RawSpan[] {
  return collectRegexSpans(folded, CRYPTO_SEED_PATTERNS).filter((span) =>
    seedContextRequestsData(folded, span.start, span.end)
  );
}

// --- Mesajlaşma bağlantıları ve kazanç dolandırıcılığı ailesi (F9) ---
// Hepsi İSTEK bağlamı ister: pattern + bağlam penceresi birlikte aranır;
// meşru duyuru/haber metinlerinde tetiklenmemeli.
const F9_CONTEXT_WINDOW = 120;

// (a) wa.me / api.whatsapp.com / t.me / telegram.me bağlantıları.
const MESSENGER_LINK_RE =
  /(?<![a-z0-9.])((?:api\.whatsapp\.com|wa\.me|telegram\.me|t\.me)(?![a-z0-9]))/;

// İş / kazanç dolandırıcılığı: evden çalışma, günlük X TL kazanç, kayıt ücreti,
// ön ödeme / başlangıç teminatı.
const JOB_SCAM_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])evden\s+(?:calis[a-z]*|is\s+yap[a-z]*)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:gunluk|gunde|haftada)\s+(?:[a-z]+\s+){0,3}\d[\d.,]{0,24}\s*(?:tl|₺|usd|euro)?\s*(?:[a-z]+\s+){0,2}?kazan[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])kayit\s+ucret[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])on\s+odeme(?![a-z0-9])/,
  /(?<![a-z0-9])(?:baslangic|kayit)\s+(?:teminati|ucret[a-z]*|odeme[sz]?i?|bedel[a-z]*)(?![a-z0-9])/,
];

const JOB_REQUEST_CONTEXT_RE =
  /(?<![a-z])(?:katil(?:in|iniz|mak|in)?|basvur(?:un|unuz|mak|u|in)?|yaz(?:in|iniz)|gonder(?:in|iniz)|ulas(?:in|iniz)|kayit\s+ol(?:un|unuz)|kaydol(?:un|unuz)|aramiza\s+katil|mesaj\s+at(?:in|iniz)?|whatsap[a-z]*|telegram|iletisim(?:e|ten)?|uy(?:e|eg)e\s+ol(?:un|unuz)?|kontenjan)(?![a-z])/;

function jobScamContext(folded: string, start: number, end: number): boolean {
  const windowStart = Math.max(0, start - F9_CONTEXT_WINDOW);
  const windowEnd = Math.min(folded.length, end + F9_CONTEXT_WINDOW);
  const window = folded.slice(windowStart, windowEnd);
  return JOB_REQUEST_CONTEXT_RE.test(window);
}

function matchJobScam(folded: string): RawSpan[] {
  return collectRegexSpans(folded, JOB_SCAM_PATTERNS).filter((span) =>
    jobScamContext(folded, span.start, span.end)
  );
}

// Yatırım dolandırıcılığı: garantili getiri, %X kazanç, yatırım fırsatı,
// kripto/al-sat sinyal grubu.
const INVESTMENT_SCAM_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])garantili\s+(?:getiri|kazanc|kar|profit|return)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:kesin|garantili)\s+(?:kazanc|getiri|kar)(?![a-z0-9])/,
  /(?<![a-z0-9])(?:yuzde\s*\d+(?:[.,]\d+)?|\d+\s*%)\s*(?:kazanc|getiri|kar|profit)(?![a-z0-9])/,
  /(?<![a-z0-9])yatirim\s+firsat[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])sinyal\s+grub[a-z]*(?![a-z0-9])/,
  // 'sermayenizi 10 katına çıkarın', 'paranızı ikiye katlayın'. Haber dili
  // ('yatırımını 3 katına çıkardı') ve ölçüsüz 'birikiminizi katlayın' eşleşmez.
  /(?<![a-z0-9])(?:para|sermaye|yatirim|birikim|bakiye)[a-z]*\s+(?:[a-z0-9]+\s+){0,3}?(?:\d+|iki|uc|dort|bes|on)\s+kat(?:ina|i)?\s+cikar(?:in|iniz|mak|ma|alim|abilir[a-z]*|iyoruz)?(?![a-z0-9])/,
  /(?<![a-z0-9])(?:para|sermaye|yatirim|birikim|bakiye)[a-z]*\s+(?:[a-z0-9]+\s+){0,3}?(?:ikiye|uce|dorde|bese|ona|\d+'?[ey]?[ea])\s+katla(?:yin|yiniz|mak|ma|yalim|yabilir[a-z]*|yan|r)?(?![a-z0-9])/,
];

const INVESTMENT_REQUEST_CONTEXT_RE =
  /(?<![a-z])(?:katil(?:in|iniz|mak|in)?|uy(?:e|eg)e\s+ol(?:un|unuz)?|kayit\s+ol(?:un|unuz)|kaydol(?:un|unuz)|yaz(?:in|iniz)|gonder(?:in|iniz)|ulas(?:in|iniz)|basvur(?:un|unuz|mak|u)?|whatsap[a-z]*|telegram|grubumuza|kanal(?:imiza|imiza|a)?|yatir(?:in|iniz|malisiniz)|paylas(?:in|iniz))(?![a-z])/;

function investmentScamContext(folded: string, start: number, end: number): boolean {
  const windowStart = Math.max(0, start - F9_CONTEXT_WINDOW);
  const windowEnd = Math.min(folded.length, end + F9_CONTEXT_WINDOW);
  const window = folded.slice(windowStart, windowEnd);
  return INVESTMENT_REQUEST_CONTEXT_RE.test(window);
}

function matchInvestmentScam(folded: string): RawSpan[] {
  return collectRegexSpans(folded, INVESTMENT_SCAM_PATTERNS).filter((span) =>
    investmentScamContext(folded, span.start, span.end)
  );
}

// --- Soru biçimli Türkçe rica (canlı bulgu düzeltmesi) ---
// İstek fiilleri yalnızca emir kipinde tanımlıydı (gönderin/iletin); soru biçimli
// ricalar yakalanmıyordu: <fiil kökü> + (ir|ur|ar|er) + boşluk/bitşik +
// (mi|mu)(+sin/siniz) — 'gönderir misin / iletir misiniz / atar mısın /
// yollar mısın / yapar mısın' — ve '-ebilir' formları: 'alabilir misin /
// gönderebilir misiniz'. Katlanmış (folded) metinde çalışır; soru eki zorunludur
// ('gönderirim', 'alabilirsiniz' bildirim formları eşleşmez).
const QUESTION_PARTICLE_SRC = String.raw`\s*(?:mi|mu)(?:s(?:i|u)n(?:(?:i|u)z)?)?`;
const QUESTION_TENSE_SRC = String.raw`(?:ir|ur|ar|er)`;

const QUESTION_REQUEST_RE = new RegExp(
  `(?<![a-z])(?:(?:gonder|ilet|at|yoll|yap|al|hal(?:let|led)?)${QUESTION_TENSE_SRC}${QUESTION_PARTICLE_SRC}|(?:(?:al|yap)abilir|(?:gonder|ilet|at|yoll)ebilir)${QUESTION_PARTICLE_SRC})(?![a-z])`
);

// Hediye kartı / kazı kodu talebi (CEO dolandırıcılığı): 'hediye kartı kodlarını
// gönderin', 'kartın arkasındaki kazı kodunu yazın', '5 adet hediye kartı alıp
// kodlarını bana gönderir misin?'.
const GIFT_CARD_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])hediye\s+kart[a-z]*\s+(?:kod[a-z]*|pin[a-z]*|numara[a-z]*)(?![a-z0-9])/,
  /(?<![a-z0-9])kaz(?:i|ı)\s+kod[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])(?:google\s*play|apple|itunes|steam|amazon)\s*hediye\s+kart[a-z]*(?![a-z0-9])/,
  // Hediye kartı sözünün kendisi de bağlam adaydır: 'hediye kartı alıp kodlarını
  // gönderir misin' gibi kod/kart bitişik olmayan talepler için.
  /(?<![a-z0-9])hediye\s+kart[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])gift\s+card[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])(?:google\s*play|apple|itunes|steam|amazon)\s+(?:hediye\s+)?kart[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])kaz(?:i|ı)\s+kazan[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])kart\s+kodlar[a-z]*(?![a-z0-9])/,
  // Çıplak 'kodlar...' / 'codes...' zayıftır: matchGiftCard içinde hediye kartı
  // ismiyle birlikte olma şartına tabidir ('SMS kodlarını girin' gibi OTP
  // bağlamları tetiklememeli).
  /(?<![a-z0-9])kodlar[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])codes?(?![a-z0-9])/,
];

const GIFT_CARD_REQUEST_CONTEXT_RE = new RegExp(
  [
    /(?<![a-z])(?:gonder(?:in|iniz|men|mek)?|ilet(?:in|iniz|men|mek)?|paylas(?:in|iniz|mak)?|yaz(?:in|iniz)|gir(?:in|iniz)|yukle(?:yin|yiniz)?|fotograf(?:ini|la)?|arkasindaki|gerek(?:iyor|li\s+olur)?)(?![a-z])/.source,
    // 'bana/bize ... at/yolla' yapıları ve soru biçimli rica.
    /(?<![a-z])(?:at(?:in|iniz)?|yolla(?:n|yin|yiniz)?)(?![a-z])/.source,
    // EN: 'email/text the codes', 'send me the codes' — fiil + kod/card nesnesi
    // bitişik olmalı; çıplak 'send' yalnız geçmez ('Send a gift card to a
    // friend' gibi meşru kullanım tetiklememeli).
    /(?<![a-z])(?:send|email|text|share|forward|give|read)\s+(?:me\s+|us\s+)?(?:the\s+)?(?:codes?|pins?|numbers?)(?![a-z])/.source,
    QUESTION_REQUEST_RE.source,
  ].join('|')
);

// Hediye kartı ismi: çıplak 'kodlar...' talebinin yanında aranır.
const GIFT_CARD_NOUN_RE =
  /(?<![a-z0-9])(?:hediye\s+kart[a-z]*|gift\s+card[a-z]*|(?:google\s*play|apple|itunes|steam|amazon)\s+(?:hediye\s+)?kart[a-z]*|kaz(?:i|ı)\s+kazan[a-z]*|kart\s+kodlar[a-z]*)(?![a-z0-9])/;

function giftCardContext(folded: string, start: number, end: number): boolean {
  const windowStart = Math.max(0, start - F9_CONTEXT_WINDOW);
  const windowEnd = Math.min(folded.length, end + F9_CONTEXT_WINDOW);
  const window = folded.slice(windowStart, windowEnd);
  return GIFT_CARD_REQUEST_CONTEXT_RE.test(window);
}

function giftCardNounNear(folded: string, span: RawSpan): boolean {
  const windowStart = Math.max(0, span.start - F9_CONTEXT_WINDOW);
  const windowEnd = Math.min(folded.length, span.end + F9_CONTEXT_WINDOW);
  return GIFT_CARD_NOUN_RE.test(folded.slice(windowStart, windowEnd));
}

function matchGiftCard(folded: string): RawSpan[] {
  return collectRegexSpans(folded, GIFT_CARD_PATTERNS).filter((span) => {
    if (!giftCardContext(folded, span.start, span.end)) return false;
    // Çıplak 'kodlar...' / 'codes...' yalnızca hediye kartı ismiyle birlikte istek sayılır.
    const matchedText = folded.slice(span.start, span.end);
    if (matchedText.startsWith('kod') || /^(codes?)$/.test(matchedText)) {
      return giftCardNounNear(folded, span);
    }
    return true;
  });
}

// Acil para talebi: 'acil para', "IBAN'a gönder", 'havale yap' + aciliyet.
// Soru biçimli ricalar da taleptir: '500 TL gönderir misin?', 'IBAN'ı atar mısın?',
// 'bana 500 TL yollar mısın?' (soru biçimli istek fiili tanımı için bkz.
// QUESTION_REQUEST_RE).
const URGENT_MONEY_PATTERNS: readonly RegExp[] = [
  /(?<![a-z0-9])acil\s+(?:para|nakit|transfer|havale|destek|yardim|odeme)(?![a-z0-9])/,
  // TL tutarı + emir-kip aktarım fiili: '2.900 TL gönderin', '3.400 TL'yi iletle',
  // '500 TL at' — romantik/aile dolandırıcılığının en yaygın cümle kalıbı.
  /(?<![a-z0-9])\d[\d.,]{0,24}\s*(?:tl|₺)(?:'?['a-z]{0,4})?(?:\s+[a-z]{2,15}){0,2}\s*(?:gonder|ilet|at|yoll|aktar)(?:in|iniz|men|mek)?(?![a-z])/,
  // 'havale edebilirseniz / para edeceğim' — ed- fiil ailesiyle havale/EFT
  // bildirimi (kibar/aciliyetsiz sosyal mühendislik talepleri; bağlam
  // penceresi aşağıda iade/geri verme vaadiyle genişletildi).
  /(?<![a-z0-9])(?:havale|eft|para)\s+ed[a-z]*(?![a-z0-9])/,
  /(?<![a-z0-9])iban(?:'?[ae])?\s*(?:gonder(?:in|iniz)?|aktar(?:in|iniz)?|havale(?:\s+yap(?:in|iniz))?|yatir(?:in|iniz)?)(?![a-z])/,
  /(?<![a-z0-9])(?:havale|eft|para)\s+(?:yap(?:in|iniz|arak|malisiniz)?|gonder(?:in|iniz)?|at(?:in|iniz)?)(?![a-z])/,
  // Para/havale nesnesi + soru biçimli aktarım fiili (soru eki tüm ünlü
  // uyumu varyantlarını kapsar: musunuz / misin / sünüz ...).
  /(?<![a-z0-9])(?:para(?:si|sini|siniz)?|nakit|havale|eft|iban(?:'?[ae])?|\d[\d.,]{0,24}\s*(?:tl|₺))(?:\s+[a-z]{2,15}){0,3}\s+(?:gonder|ilet|at|yoll|yap)(?:ir|ur|ar|er)\s*(?:mi|mu)(?:s(?:i|u)n(?:(?:i|u)z)?)?(?![a-z])/,
  // 'bana/bize ... (TL/para/havale) gönder/ilet/at/yolla' yapısı.
  /(?<![a-z])(?:bana|bize)\s+(?:[a-z]+\s+){0,4}?(?:\d[\d.,]{0,24}\s*(?:tl|₺)\s+|(?:para|havale|eft)\s+)(?:gonder|ilet|at|yoll|yap)(?![a-z])/,
];

const URGENT_CONTEXT_RE =
  /(?<![a-z])(?:acil|derhal|hemen|ivedilikle|en\s+kisa\s+surede|beklemeden|vakit\s+kaybetmeden|son\s+\d+\s+(?:saat|dakika|dk|gun)|kapatilacak|bloke|askiya|bugun\s+icinde|iade\s+ed[a-z]*|geri\s+ver[a-z]*)(?![a-z])/;

function urgentMoneyContext(folded: string, start: number, end: number): boolean {
  const windowStart = Math.max(0, start - F9_CONTEXT_WINDOW);
  const windowEnd = Math.min(folded.length, end + F9_CONTEXT_WINDOW);
  const window = folded.slice(windowStart, windowEnd);
  return URGENT_CONTEXT_RE.test(window);
}

function matchUrgentMoney(folded: string): RawSpan[] {
  return collectRegexSpans(folded, URGENT_MONEY_PATTERNS).filter((span) =>
    urgentMoneyContext(folded, span.start, span.end)
  );
}

// --- Otorite taklidi / üst konum baskısı (lang.authority_pretext) ---
// CEO dolandırıcılığında saldırgan üst konum iddiasıyla ('ben genel müdürüm',
// 'müdürünüz', 'patron') talebe meşruiyet kazandırır ve ulaşılamama bahanesi
// kullanır ('acil bir toplantıdayım', 'telefona çıkamıyorum'). Sinyal yalnızca
// otorite sözü ile para/kart/kod/havale istek dili aynı pencerede geçtiğinde
// üretilir; haber/metin bağlamlarında tek başına 'müdür' geçmesi tetiklememeli.
const AUTHORITY_WINDOW = 120;

const AUTHORITY_CUE_PATTERNS: readonly RegExp[] = [
  /(?<![a-z])genel\s+mudur[a-z]*(?![a-z])/,
  /(?<![a-z])mudur(?:um|unuz|umuz|un|leri)?(?![a-z])/,
  /(?<![a-z])yonetici(?:niz|si|sin)?(?![a-z])/,
  /(?<![a-z])patron(?:um|unuz|umuz|un)?(?![a-z])/,
  /(?<![a-z])ceo(?![a-z0-9])/,
  /(?<![a-z])sirket(?:im|imizin)?\s+adina(?![a-z])/,
  /(?<![a-z])acil\s+toplanti[a-z]*(?![a-z])/,
  /(?<![a-z])toplanti(?:dayim|dayiz)(?![a-z])/,
  /(?<![a-z])telefona\s+cikamiyor[a-z]*(?![a-z])/,
  // EN ulaşılamama / gizlilik bahaneleri (CEO fraud): yalnız para/kart/kod istek
  // bağlamıyla (aşağıdaki pencere) tetiklenir.
  /(?<![a-z])(?:in\s+(?:a\s+)?(?:back-?to-?back\s+)?meetings?|can'?t\s+talk|can'?t\s+take\s+(?:calls?|my\s+phone)|travell?ing\s+for\s+business|away\s+from\s+the\s+office|keep\s+(?:this|it)\s+between\s+us|don'?t\s+tell\s+anyone)(?![a-z])/,
];

const AUTHORITY_REQUEST_NOUN_RE =
  /(?<![a-z0-9])(?:para|nakit|havale|eft|iban[a-z]*|kart[a-z]*|kod[a-z]*|hediye\s+kart[a-z]*|gift\s+cards?|odeme|ode(?:men|mem)?|banka[a-z]*|money|payment|invoice|wire|transfer|₺|[$£€]|\d[\d.,]{0,24}\s*(?:tl|₺|gbp|usd|eur|dollars?|pounds?|euros?))(?![a-z0-9])/;

function matchAuthorityPretext(folded: string): RawSpan[] {
  return collectRegexSpans(folded, AUTHORITY_CUE_PATTERNS).filter((span) => {
    const windowStart = Math.max(0, span.start - AUTHORITY_WINDOW);
    const windowEnd = Math.min(folded.length, span.end + AUTHORITY_WINDOW);
    const window = folded.slice(windowStart, windowEnd);
    return AUTHORITY_REQUEST_NOUN_RE.test(window);
  });
}

function matchMessengerLink(folded: string): RawSpan[] {
  return collectRegexSpans(folded, [MESSENGER_LINK_RE]);
}

// --- Kimlik taklidi + açık para/kod talebi niyeti (intent.money_transfer) ---
// Linksiz dolandırıcılıkta birden fazla güçlü işaret bir arada ise yüksek bant
// hak edilir: (a) aile/romantik/yetkili KİŞİ taklidi + açık para/IBAN talebi,
// ya da (b) kurum adı geçen mesajda kullanıcının KENDİSİNE GELEN kodun geri
// istenmesi (kod isteme + kurum taklidi). Meşru para mesajları talep
// içermediğinden ("kira ödemesini yaptım, dekont ekte") tetiklenmez; geçmiş
// kip bildirimleri talep span'i üretmez.
const MONEY_INTENT_PERSON_PRETEXT_RE =
  /(?<![a-z])(?:anne[mn]?|baba[mn]?|kardes[a-z]*|abi[mn]?|abla[mn]?|amca[mn]?|dayim|teyzem|halam|oglum|kizim|kuzen[a-z]*|yengem|enistem|hocam|cocugum|torunum|askim|sevgilim|canim|tatlim|hayatim|esim|karim)(?![a-z])/;

function moneyOrCodeRequestSpans(folded: string): RawSpan[] {
  return [
    ...matchUrgentMoney(folded),
    ...matchBecMoneySpans(folded),
    ...matchFamilyMoneySpans(folded),
    ...collectRegexSpans(folded, IBAN_PATTERNS),
    ...matchOtpRequestSpans(folded),
    ...matchOtpRequestSpansEn(folded),
    ...matchAgentRequestSpans(folded),
  ];
}

function matchMoneyTransferIntent(folded: string): RawSpan[] {
  const requestSpans = moneyOrCodeRequestSpans(folded);
  if (requestSpans.length === 0) return [];

  const personPretext =
    MONEY_INTENT_PERSON_PRETEXT_RE.test(folded) ||
    FAMILY_CUE_RE.test(folded) ||
    AUTHORITY_CUE_PATTERNS.some((pattern) => pattern.test(folded));
  if (personPretext) {
    return requestSpans;
  }

  // Kurum taklidi + kod isteme: mesaj bir marka/kurum adına yazılmış görünüyor
  // ve kullanıcıya GELEN doğrulama kodu geri isteniyor. Gerçek kurye/banka
  // kodunuzu sizden geri istemez.
  const otpRequestSpans = [
    ...matchOtpRequestSpans(folded),
    ...matchOtpRequestSpansEn(folded),
    ...matchAgentRequestSpans(folded),
  ];
  if (otpRequestSpans.length > 0 && findBrandsInText(folded).length > 0) {
    return otpRequestSpans;
  }
  return [];
}

const RULES: readonly RuleDefinition[] = [
  {
    id: 'lang.urgency',
    category: 'language',
    title: 'Yapay Aciliyet ve Zaman Baskısı',
    detail:
      'Saldırganlar, alıcının durumu sorgulamasını ve resmi kanallardan doğrulama yapmasını engellemek için yapay bir zaman baskısı ve aciliyet hissi oluşturur.',
    match: (folded) => collectRegexSpans(folded, URGENCY_PATTERNS),
  },
  {
    id: 'lang.threat',
    category: 'language',
    title: 'Korku, Tehdit ve Hesap Kısıtlama Baskısı',
    detail:
      'Hesabın askıya alınacağı, kapatılacağı veya yasal işlem başlatılacağı tehdidi panik yaratarak kullanıcıyı düşünmeden zararlı bağlantıya yönlendirmek için kullanılır.',
    match: matchThreat,
  },
  {
    id: 'lang.callback',
    category: 'language',
    title: 'Telefonla Arama Yönlendirmesi (Vishing Şüphesi)',
    detail:
      'Mesaj, kurum/işlem bağlamında sizi bir telefon numarasını aramaya yönlendiriyor. Telefonla aratan dolandırıcılar (vishing) kendilerini müşteri hizmetleri gibi tanıtıp kod, şifre veya kart bilgisi ister; kurumu, kurumun resmi numarasından bağımsız olarak doğrulayın.',
    match: matchCallback,
  },
  {
    id: 'lang.too_good',
    category: 'language',
    title: 'Gerçek Dışı Ödül, Burs veya Aşırı İndirim Vaadi',
    detail:
      'Beklenmedik ödül, karşılıksız burs, çekiliş veya aşırı yüksek indirim vaatleri heyecan uyandırarak kişisel ve finansal veri paylaşımını tetiklemek için kullanılan bir oltalama tekniğidir.',
    match: matchTooGood,
  },
  {
    id: 'lang.job_scam',
    category: 'language',
    title: 'Evden Çalışma / Günlük Kazanç Dolandırıcılığı',
    detail:
      'Evden çalışma, günlük yüksek kazanç vaadi ve kayıt/ön ödeme talebi birleşimi, klasik iş dolandırıcılığı kalıbıdır: kazanç vaadiyle güven yaratılıp kayıt ücreti ya da başlangıç teminatı adı altında para istenir. Gerçek işverenler başvuru sırasında sizden ödeme istemez.',
    match: matchJobScam,
  },
  {
    id: 'lang.investment_scam',
    category: 'language',
    title: 'Garantili Getiri / Yatırım Fırsatı Vaadi',
    detail:
      'Garantili getiri, kesin kazanç, yatırım fırsatı veya kripto sinyal grubu vaatleri yatırım dolandırıcılığının tipik işaretidir; hiçbir yatırım araçları getiri garantisi veremez. Katılım ve teminat talepleriyle birleştiğinde para kaybına yol açar.',
    match: matchInvestmentScam,
  },
  {
    id: 'lang.authority_pretext',
    category: 'language',
    title: 'Otorite Taklidi ve Üst Konum Baskısı',
    detail:
      'Mesaj, üst konum iddiasıyla (genel müdür, yönetici, patron, CEO) talebe meşruiyet kazandırıyor ve ulaşılamama bahanesi (acil toplantı, telefona çıkamıyorum) kullanıyor. Bu baskı, doğrulama yapmadan işlem yapmanız için kullanılan klasik CEO dolandırıcılığı tekniğidir; talebi, sözü edilen yöneticiyi ayrı bir kanaldan arayarak doğrulayın.',
    match: matchAuthorityPretext,
  },
  {
    id: 'lang.gift_card',
    category: 'sensitive_data',
    title: 'Hediye Kartı / Kazı Kodu Talebi',
    detail:
      'Hediye kartı (Google Play, Apple, Amazon vb.) veya kazı kodu istenmesi klasik CEO/kritik dolandırıcılığıdır: kodlar anında nakde çevrilebilir ve geri alınamaz. Yöneticiniz, çalışma arkadaşınız veya tanıdığınız biri gibi görünen talepleri ayrı bir kanaldan doğrulayın.',
    match: matchGiftCard,
  },
  {
    id: 'lang.urgent_money',
    category: 'sensitive_data',
    title: 'Acil Para Transferi Talebi',
    detail:
      'Aciliyet vurgusuyla IBAN\'a havale/EFT yapma veya para gönderme talebi, dedektörler için en klasik mali dolandırıcılık kalıplarından biridir. Acil para taleplerini, alıcıyı tanıyorsanız bile telefonla ayrı bir kanaldan doğrulayın.',
    match: (folded) => [
      ...matchUrgentMoney(folded),
      ...matchBecMoneySpans(folded),
      ...matchFamilyMoneySpans(folded),
    ],
  },
  {
    id: 'domain.messenger_link',
    category: 'domain',
    title: 'Mesajlaşma Uygulaması Bağlantısı',
    detail:
      'Mesaj, WhatsApp/Telegram gibi mesajlaşma uygulamalarındaki bir sohbete yönlendiriyor (wa.me, t.me vb.). İş, yatırım veya kazanç teklifleriyle birleşen mesajlaşma bağlantıları, anonim dolandırıcılarla doğrudan temaslama riski taşır; kurumlar resmi işlemleri bu kanallardan yürütmez.',
    match: matchMessengerLink,
  },
  {
    id: 'lang.payment_request',
    category: 'language',
    title: 'Küçük Ücret veya Ödeme Talebi',
    detail:
      'Gümrük, kargo veya hizmet bedeli adı altında istenen küçük tutarlı ödemeler, kurbanı şüphelendirmeden sahte ödeme sayfasına çekip kart bilgilerini ele geçirmek için kullanılır.',
    match: matchPaymentRequest,
  },
  {
    id: 'sensitive.credentials',
    category: 'sensitive_data',
    title: 'Giriş Bilgisi ve Şifre Talebi',
    detail:
      'Hiçbir meşru kurum mesaj veya bağlantı üzerinden şifre, parola veya internet bankacılığı giriş bilgilerinizi istemez; bu talep doğrudan hesap ele geçirme amacı taşır.',
    match: matchCredentials,
  },
  {
    id: 'sensitive.card',
    category: 'sensitive_data',
    title: 'Kart Bilgisi Talebi',
    detail:
      'Kart numarası, CVV/CVC güvenlik kodu veya son kullanma tarihi gibi ödeme bilgilerinin harici bağlantılarla istenmesi finansal dolandırıcılığın en belirgin işaretlerinden biridir.',
    match: matchCard,
  },
  {
    id: 'sensitive.tckn',
    category: 'sensitive_data',
    title: 'T.C. Kimlik Numarası / Kimlik Bilgisi Talebi',
    detail:
      'T.C. kimlik numarası veya kimlik bilgilerinin doğrulanmamış kanallardan toplanması kimlik hırsızlığı ve adınıza izinsiz işlem yapılması riskini doğurur.',
    match: matchTckn,
  },
  {
    id: 'sensitive.iban',
    category: 'sensitive_data',
    title: 'IBAN Bilgisi Paylaşımı veya Talebi',
    detail:
      'Resmiyeti doğrulanmamış kaynaklarla IBAN bilgisi paylaşmak ya da verilen IBAN hesabına para göndermek mali dolandırıcılık girişimlerinde sıkça kullanılır.',
    match: (folded) => collectRegexSpans(dropNotRequested(folded), IBAN_PATTERNS),
  },
  {
    id: 'sensitive.otp',
    category: 'sensitive_data',
    title: 'Tek Kullanımlık Doğrulama Kodu (OTP / SMS) Talebi',
    detail:
      'SMS veya tek kullanımlık doğrulama kodları yalnızca sizin oturumunuz içindir; bu kodların girilmesi veya paylaşılması saldırganların hesabınıza erişmesine ya da işlem onaylamasına yol açar.',
    match: (folded) => [
      ...collectRegexSpans(folded, OTP_PATTERNS),
      ...matchAgentRequestSpans(folded),
      ...matchOtpRequestSpans(folded),
      ...matchOtpRequestSpansEn(folded),
    ],
  },
  {
    id: 'sensitive.crypto_seed',
    category: 'sensitive_data',
    title: 'Kripto Kurtarma İfadesi / Özel Anahtar Talebi',
    detail:
      'Seed phrase (kurtarma ifadesi), mnemonic veya özel anahtar, cüzdanınızın tam kontrolünü ele geçirmek için yeterlidir; hiçbir gerçek kurum veya cüzdan sağlayıcısı bunları mesaj veya form üzerinden asla istemez. Bu ifadeyi girdiğiniz anda cüzdanınızdaki tüm varlıklar devredilebilir.',
    match: matchCryptoSeed,
  },
  {
    id: 'intent.money_transfer',
    category: 'sensitive_data',
    title: 'Kimlik Taklidi + Para/Kod Talebi',
    detail:
      'Mesaj, tanıdığınız biri gibi (aile, sevgili, yetkili) ya da bir kurum adına yazılmış görünüyor ve aynı anda açık bir para/IBAN aktarımı ya da size gelen doğrulama kodunun geri istenmesi var. Bu birleşim, kimliğinizin ya da bir kurumun taklit edildiği klasik dolandırıcılık kalıbıdır; talebi aradığınız kişiye başka bir kanaldan doğrulamadan işlem yapmayın.',
    match: matchMoneyTransferIntent,
  },
  {
    id: 'lang.safe_account',
    category: 'sensitive_data',
    title: 'Parayı "Güvenli Hesaba" Taşıma Talebi',
    detail:
      'Mesaj, paranızı korumak gerekçesiyle başka bir hesaba aktarmanızı istiyor. Hiçbir banka ya da polis bunu istemez; "güvenli hesap" dolandırıcının hesabıdır. Aktarma yapmadan bankanızı kartınızın arkasındaki numaradan kendiniz arayın.',
    match: matchSafeAccount,
  },
  {
    id: 'lang.officer_valuables',
    category: 'sensitive_data',
    title: 'Görevli Adına Altın veya Para Talebi',
    detail:
      'Mesaj, savcı, polis ya da asker adına altın, nakit veya birikiminizi istiyor. Hiçbir kamu görevlisi soruşturma için para ya da altın almaz. Teslim etmeyin, görüşmeyi kapatıp 112\'yi kendiniz arayın.',
    match: matchOfficerValuables,
  },
  {
    id: 'lang.sextortion',
    category: 'sensitive_data',
    title: 'Görüntü veya Hesap Ele Geçirme Şantajı',
    detail:
      'Mesaj, cihazınıza girildiğini ya da görüntülerinizin ele geçirildiğini söyleyip para istiyor veya yaymakla tehdit ediyor. Bu mesajlar çoğunlukla toplu gönderilir ve iddia uydurmadır. Para göndermeyin, yanıt vermeyin; mesajı saklayıp polise başvurun.',
    match: matchSextortion,
  },
  {
    id: 'lang.remote_access',
    category: 'sensitive_data',
    title: 'Uzaktan Erişim veya Ekran Paylaşma Talebi',
    detail:
      'Mesaj, AnyDesk ya da TeamViewer gibi bir uygulama kurmanızı veya ekranınızı paylaşmanızı istiyor. Karşı taraf bununla mobil bankacılığınızı görebilir ve işlem yapabilir. Bankalar iade ya da güvenlik için bunu istemez.',
    match: matchRemoteAccess,
  },
  {
    id: 'lang.advance_fee',
    category: 'sensitive_data',
    title: 'Kazanç, İade veya Kredi İçin Ön Ödeme',
    detail:
      'Mesaj, size para ödenmesi için önce harç, vergi, masraf ya da komisyon yatırmanızı istiyor. Gerçek kurumlar bu tutarı ödemeden düşer, önden göndermenizi istemez. Kurumu kendi bulduğunuz numaradan arayıp sorun.',
    match: matchAdvanceFee,
  },
];

// Teslim bağlamı: mesaj kullanıcıya bir kod/şifre veriyor; istek fiili ve URL yok.
function isOtpDeliveryMessage(folded: string, original: string): boolean {
  if (HAS_URL_RE.test(original)) {
    return false;
  }
  const deliversCode = DELIVERY_CODE_RE.test(folded) || SHARE_WARNING_RE.test(folded);
  if (!deliversCode) {
    return false;
  }
  const requestsData =
    REQUEST_VERB_RE.test(folded) ||
    LINK_WORD_RE.test(folded) ||
    matchAgentRequestSpans(folded).length > 0 ||
    // QA2 (Q9): 'gelen kodu bana söyler misiniz' soru biçimli talep — kod
    // teslimi değil, kullanıcıdan geri istemektir.
    matchOtpRequestSpans(folded).length > 0 ||
    // EN: 'read me the code we just sent' / 'share the code we sent' — aynı
    // şekilde teslim değil, kullanıcıdan geri istemektir.
    matchOtpRequestSpansEn(folded).length > 0;
  return !requestsData;
}

// --- Uyarı / farkındalık bağlamı (kesinlik önlemi) ---
// Bilinçlendirme yazıları olta cümlelerini ALINTILAR: 'asla inanmayın', 'şifre
// istemez', 'sahte sitelere karşı uyarıyor', 'USOM'a bildirin' gibi kalıplar
// metnin bir uyarı olduğunun işaretidir. Bu bağlamda dil ve hassas veri
// sinyalleri zayıflatılır (ağırlık ×0.3) ve lang.awareness_context işareti
// eklenir; alan adı sinyallerine dokunulmaz.
const AWARENESS_WINDOW = 160;

const AWARENESS_CUE_PATTERNS: readonly RegExp[] = [
  /(?<![a-z])asla(?:\s+[a-z]+){0,2}\s+(?:inanma|paylasma|tiklama|acma|verme|gonderme|cevaplama|deme)[a-z]*/,
  /(?<![a-z])(?:sifre|kod|kart|bilgi|kimlik)[a-z]*\s+isteme[a-z]*/,
  /(?<![a-z])dikkat\s+edin/,
  /(?<![a-z])sahte\s+(?:site|sitere|mesaj|mesajlar|baglanti|baglantilar)[a-z]*\s+karsi/,
  /(?<![a-z])dolandiricilara?\s+karsi/,
  /(?<![a-z])uyar(?:di|iyor)(?:lar)?(?![a-z])/, // uyardı / uyarıyor (F11)
  /(?<![a-z])uyarisinda\s+bulundu/, // 'uyarısında bulundu' (F11)
  /(?<![a-z])(?:tiklamay|acmay|accmay)(?:in|iniz)(?![a-z])/, // 'tıklamayın / açmayın' (F11)
  /(?<![a-z])itibar\s+etmey(?:in|iniz)(?![a-z])/, // 'itibar etmeyin' (F11)
  /(?<![a-z])bildir(?:in|iniz)(?![a-z])/,
];

// Tek başına uyarı metni göstermeyen ipuçları: "dikkat edin", "bize bildirin" ve
// "şifrenizi istemeyiz" herhangi bir oltalamanın sonuna eklenebilir. Yalnız kendi
// cümlelerindeki işareti zayıflatırlar.
const WEAK_CUES: ReadonlySet<RegExp> = new Set(
  AWARENESS_CUE_PATTERNS.filter((p) => /isteme|dikkat|bildir/.test(p.source))
);

// --- F7: farkındalık zayıflatması için istek/yönlendirme kapısı ---
// 'Dikkat edin!' gibi bir ipucu, gerçek bir saldırı mesajının içinde de geçebilir;
// metin kullanıcıdan bilgi isteyen (2. tekil/çoğul emir kipinde istek fiili) veya
// link/telefona yönlendiren bir eylem çağrısı içeriyorsa zayıflatma uygulanmaz —
// saldırı metni 'Dikkat edin!' ile 78'den 30'a düşürülür olmamalı.
// Farkındalık haberi ise istek fiili içermez ('tıklamayın', 'açmayın' olumsuz
// emirlerdir ve eşleşmez); alıntılanan olta cümlesi ayrıca muaf tutulur.
const AWARENESS_BLOCK_REQUEST_RE =
  /(?<![a-z])(?:gir(?:in|iniz|erseniz)|yaz(?:in|iniz)|gonder(?:in|iniz)|ilet(?:in|iniz)|paylas(?:in|iniz)|dogrula(?:yin|yiniz)|onayla(?:yin|yiniz)|guncelle(?:yin|yiniz)|tikla(?:yin|yiniz)|oku(?:yun|yunuz)|soyle(?:yin|yiniz)|ver(?:in|iniz)|doldur(?:un|unuz)|yukle(?:yin|yiniz)|aktar(?:in|iniz)|ac(?:in|iniz)|ara(?:yin|yiniz)|ziyaret\s+ed(?:in|iniz)|basvur(?:un|unuz)|kaydol(?:un|unuz)|kayit\s+ol(?:un|unuz)|enter|submit|click|send|share|verify|update)(?![a-z])/;

// Bağlantı, telefon ya da ödeme isteği: gerçek uyarı metni bunları okurdan istemez.
const AWARENESS_BLOCK_CONTACT_RE =
  /https?:|(?<![\d])0\s?\(?[2358]\d{2}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}|(?<![a-z])(?:ode(?:yin|yiniz|meniz|menizi)|yatir(?:in|iniz|maniz)|gondermeniz|girmeniz|onaylamaniz|dogrulamaniz|guncellemeniz|tamamla(?:yin|yiniz|maniz)|yenile(?:yin|yiniz)|kullan(?:in|iniz)|al(?:in|iniz)|pay|call|reply)(?![a-z])/;

// Alıntılanan olta cümlesi: tırnak içinde 8-160 karakter. Kesme işareti ("Ali'nin",
// "5 Ocak'ta") tırnak sayılmaz: açılış sözcük başında, kapanış sözcük sonunda olmalı.
const AWARENESS_QUOTE_RE = /(?<![\p{L}\p{N}])['"“‘«]([^'"“”‘’«»\n]{8,160})['"”’»](?![\p{L}\p{N}])/gu;

function quotedRanges(text: string): RawSpan[] {
  return [...text.matchAll(AWARENESS_QUOTE_RE)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
}

function blankRanges(text: string, ranges: readonly RawSpan[]): string {
  let out = text;
  for (const r of ranges) out = out.slice(0, r.start) + ' '.repeat(r.end - r.start) + out.slice(r.end);
  return out;
}

// "Paranızı aktarın diyenlere itibar etmeyin": emir başkasının ağzından aktarılır.
const REPORTED_REQUEST_RE = /(?<![a-z])[a-z]+(?:in|iniz|un|unuz)\s+diyen(?:ler)?[a-z]*(?![a-z])/g;

const FINANCE_FRAUD_IDS: ReadonlySet<string> = new Set([
  'lang.safe_account',
  'lang.officer_valuables',
  'lang.remote_access',
  'lang.advance_fee',
]);

function awarenessCuesPresent(folded: string): boolean {
  return AWARENESS_CUE_PATTERNS.some((pattern) => pattern.test(folded));
}

/** İpucu ("istemez", "uyardı") işaretle aynı cümlede mi? */
function cueInSameSentence(folded: string, span: RawSpan): boolean {
  const before = folded.slice(0, span.start);
  const from = Math.max(before.lastIndexOf('. '), before.lastIndexOf('! '), before.lastIndexOf('? '), before.lastIndexOf('\n')) + 1;
  const rest = folded.slice(span.end).search(/[.!?](?:\s|$)|\n/);
  const sentence = folded.slice(from, rest < 0 ? folded.length : span.end + rest);
  return !AWARENESS_BLOCK_REQUEST_RE.test(sentence.replace(REPORTED_REQUEST_RE, ' ')) &&
    AWARENESS_CUE_PATTERNS.some((pattern) => pattern.test(sentence));
}

function strongCueNear(folded: string, start: number, end: number): boolean {
  const window = folded.slice(Math.max(0, start - AWARENESS_WINDOW), end + AWARENESS_WINDOW);
  return AWARENESS_CUE_PATTERNS.some((pattern) => !WEAK_CUES.has(pattern) && pattern.test(window));
}

/** Alıcıya gelen kod geri mi isteniyor ("kodu bana okur musunuz")? */
export function asksForCode(folded: string): boolean {
  return [matchAgentRequestSpans, matchOtpRequestSpans, matchOtpRequestSpansEn].some((match) => match(folded).length > 0);
}

export function analyzeText(text: string): Signal[] {
  if (!text) return [];

  // QA2 (Q11): tam genişlik/uyumluluk karakterleri ('Ｓｉｆｒｅｎｉｚｉ ｇｉｒｉｎ')
  // kural motoruna girmeden önce NFKC ile katlanır. YALNIZ 1:1 uzunluk koruyan
  // katlamaya izin verilir: uzunluk değişirse ofsetler kayacağı için orijinal
  // metin kullanılır ve span'ler bozulmadan kalır.
  const nfkcFolded = text.normalize('NFKC');
  const analysisInput = nfkcFolded.length === text.length ? nfkcFolded : text;

  // F3: sıfır genişlikli/biçim karakterleri analizden önce arındırılır; span'ler
  // index map ile orijinal metne geri eşlenir.
  const stripped = stripInvisibleChars(analysisInput);
  const analysisText = stripped.clean;
  // Kiril/Yunan benzer harfler Latin karşılığıyla eşleştirilir (konumlar aynı kalır).
  const latin = latinizeLookalikes(analysisText);
  const folded = foldForMatch(latin.text);
  const normalized = buildNormalizedMatchText(folded);
  const matchRuns: { text: string; indexMap?: readonly number[] }[] = [
    { text: folded },
  ];
  if (normalized.text !== folded) {
    matchRuns.push({ text: normalized.text, indexMap: normalized.indexMap });
  }
  const signals: Signal[] = [];
  const hasRemovedChars = stripped.removedIndices.length > 0;

  const buildSpansForOriginal = (rawSpans: readonly RawSpan[]): TextSpan[] => {
    const spans = mergeAndBuildSpans(rawSpans, analysisText);
    if (!hasRemovedChars) {
      return spans;
    }
    return spans
      .map((span) => remapSpanToOriginal(span, stripped.indexMap))
      .filter((span): span is RawSpan => span !== null)
      .map((span) => ({
        start: span.start,
        end: span.end,
        text: text.slice(span.start, span.end),
      }));
  };

  // F3: görünmez karakter sinyalleri — arındırma gerçekleştiyse raporlanır.
  if (hasRemovedChars) {
    const invisibleWeight = weightOf('text.invisible_chars');
    const invisibleSpans = mergeAndBuildSpans(
      indicesToSpans(stripped.removedIndices),
      text
    );
    signals.push({
      id: 'text.invisible_chars',
      category: 'metadata',
      severity: severityFromWeight(invisibleWeight),
      weight: invisibleWeight,
      title: 'Görünmez karakter tespit edildi',
      detail:
        'Metinde sıfır genişlikli/biçimlendirme karakterleri (Unicode Cf: U+00AD, U+200B–U+200F, U+202A–U+202E, U+2060–U+2064, U+FEFF) bulundu ve analiz öncesinde arındırıldı. Bu karakterler, kural ve filtre atlatma girişiminin işareti olabilir.',
      ...(invisibleSpans.length > 0
        ? {
            evidence: invisibleSpans.map((s) => s.text).join(', '),
            spans: invisibleSpans,
          }
        : {}),
      source: 'rule',
    });

    if (stripped.removedRtloIndices.length > 0) {
      const rtloWeight = weightOf('text.rtlo');
      const rtloSpans = mergeAndBuildSpans(
        indicesToSpans(stripped.removedRtloIndices),
        text
      );
      signals.push({
        id: 'text.rtlo',
        category: 'metadata',
        severity: severityFromWeight(rtloWeight),
        weight: rtloWeight,
        title: 'Satır yönü tersine çevirme karakteri (RTLO)',
        detail:
          'Metinde U+202E (RIGHT-TO-LEFT OVERRIDE) karakteri bulundu: görünen metnin okunuşu bu karakterle tersine çevrilerek bağlantı veya tutar gizlenebilir. Metni başka bir uygulamada/görüntüleyicide yeniden kontrol edin.',
        ...(rtloSpans.length > 0
          ? {
              evidence: rtloSpans.map((s) => s.text).join(', '),
              spans: rtloSpans,
            }
          : {}),
        source: 'rule',
      });
    }
  }

  if (latin.mixedWords.length > 0) {
    const weight = weightOf('text.lookalike_letters');
    const spans = buildSpansForOriginal(latin.mixedWords);
    signals.push({
      id: 'text.lookalike_letters',
      category: 'metadata',
      severity: severityFromWeight(weight),
      weight,
      title: 'Kelimelerde benzer görünen yabancı harfler',
      detail:
        'Bazı kelimelerde Latin harflerin arasına başka alfabeden benzer harfler konmuş (ör. Kiril "а"). Bu, filtreleri atlatmak için yapılır; metin bu harfler çevrilerek incelendi.',
      ...(spans.length > 0 ? { evidence: spans.map((s) => s.text).join(', '), spans } : {}),
      source: 'rule',
    });
  }

  const otpDelivery = isOtpDeliveryMessage(folded, analysisText);
  if (otpDelivery) {
    const weight = weightOf('lang.otp_delivery');
    signals.push({
      id: 'lang.otp_delivery',
      category: 'language',
      severity: severityFromWeight(weight),
      weight,
      title: 'Kod/şifre teslim mesajı',
      detail:
        'Bu mesaj bir doğrulama kodu veya şifreyi size teslim ediyor; kodu kimseyle paylaşmayın. Gerçek kurumlar bu kodu asla sizden geri istemez; kodunuzu isteyen her talep oltalama olabilir.',
      source: 'rule',
    });
  }

  for (const rule of RULES) {
    if (
      otpDelivery &&
      (rule.id === 'sensitive.credentials' || rule.id === 'sensitive.otp')
    ) {
      continue;
    }

    const rawSpans: RawSpan[] = [];
    for (const run of matchRuns) {
      for (const span of rule.match(run.text)) {
        const mapped =
          run.indexMap !== undefined ? mapSpanBack(run.indexMap, span.start, span.end) : span;
        if (mapped) {
          rawSpans.push(mapped);
        }
        // Eşleme yapılamadıysa span'siz sinyal korunur (aşağıda işlenir).
      }
    }

    let weight = weightOf(rule.id);
    let detail = rule.detail;
    if (
      rule.id === 'sensitive.credentials' &&
      credentialsIsWeakMatch(folded, analysisText)
    ) {
      weight = CREDENTIALS_WEAK_WEIGHT;
      detail = `${rule.detail} (Açık şifre/kod talebi ve bağlantı yok; zayıf işaret.)`;
    } else if (
      rule.id === 'sensitive.credentials' &&
      credentialsIsLoginPointerOnly(folded)
    ) {
      weight = CREDENTIALS_WEAK_WEIGHT;
      detail = `${rule.detail} (İstek yalnızca kendi girişinize yönlendirme; baskı dili yok, zayıf işaret.)`;
    } else if (rule.id === 'lang.too_good' && REWARD_REQUEST_RE.test(folded)) {
      weight = REWARD_REQUEST_WEIGHT;
    } else if (rule.id === 'sensitive.iban' && !ibanIsRequested(folded)) {
      weight = IBAN_MENTION_WEIGHT;
    } else if (rule.id === 'lang.threat' && !THREAT_ADDRESSED_RE.test(folded)) {
      weight = THREAT_MENTION_WEIGHT;
    } else if (rule.id === 'lang.remote_access' && remoteAccessIsWeak(folded)) {
      weight = REMOTE_ACCESS_WEAK_WEIGHT;
      detail = `${rule.detail} (Mesajda para ya da banka konusu yok; zayıf işaret.)`;
    } else if (
      rule.id === 'lang.callback' &&
      CALLBACK_DEBT_CONTEXT_RE.test(folded)
    ) {
      weight = weightOf('lang.callback_debt');
    }
    const spans = buildSpansForOriginal(rawSpans);
    if (rawSpans.length === 0 && spans.length === 0) continue;

    signals.push({
      id: rule.id,
      category: rule.category,
      severity: severityFromWeight(weight),
      weight,
      title: rule.title,
      detail,
      ...(spans.length > 0
        ? {
            evidence: spans.map((s) => s.text).join(', '),
            spans,
          }
        : {}),
      source: 'rule',
    });
  }

  // QA2 (madde 1d): yasal ticari ileti (İYS) ret satırı — ağırlık 0 bilgi
  // sinyali. Puana etki etmez; yalnız 'B:'/'Bilgi:' önekli numaralar ve ret
  // satırındaki numaralar lang.callback üretmez (matchCallback).
  if (COMMERCIAL_FOOTER_RE.test(folded)) {
    signals.push({
      id: 'lang.commercial_footer',
      category: 'language',
      severity: 'info',
      weight: weightOf('lang.commercial_footer'),
      title: 'Yasal ticari ileti (İYS) ret satırı var',
      detail:
        'Metinde yasal ticari ileti işaretleri (SMS RET / İYS / Mersis / B0xx) veya bilgi hattı satırı var; bu satırdaki numaralar arama yönlendirmesi sayılmaz. Bu satır puana etki etmez: dolandırıcılar da meşru SMS biçimini kopyalayabilir.',
      source: 'rule',
    });
  }

  // Uyarı/farkındalık bağlamı (F7/F11): ipuçları varsa dil ve hassas veri
  // sinyalleri zayıflatılır ve işaret eklenir; ancak metin kullanıcıdan bilgi
  // isteyen bir emir-kip isteği veya link/telefona yönlendirme içeriyorsa
  // ('Dikkat edin!' + gerçek istek) zayıflatma UYGULANMAZ. Alıntılanan olta
  // cümlesi (farkındalık yazıları olta kalıplarını alıntılar) muaf tutulur.
  if (awarenessCuesPresent(folded)) {
    const quotes = quotedRanges(analysisText);
    // Tırnak dışında bir istek, bağlantı ya da telefon varsa mesaj uyarı metni değildir.
    const outside = blankRanges(folded, quotes).replace(REPORTED_REQUEST_RE, ' ');
    const wholeText = !AWARENESS_BLOCK_REQUEST_RE.test(outside) && !AWARENESS_BLOCK_CONTACT_RE.test(outside);
    const isReported = (span: RawSpan): boolean =>
      quotes.some((q) => span.start >= q.start && span.end <= q.end) ||
      cueInSameSentence(folded, span) ||
      (wholeText && strongCueNear(folded, span.start, span.end));
    if (wholeText || quotes.length > 0 || signals.some((s) => s.spans?.some(isReported))) {
      for (const signal of signals) {
        if (signal.weight <= 0 || signal.source !== 'rule') continue;
        // Finans kuralları uyarı cümlelerini kendileri ayıklar: araya eklenen
        // "bankamız şifre istemez" cümlesi asıl para isteğini zayıflatmasın.
        if (quotes.length === 0 && FINANCE_FRAUD_IDS.has(signal.id)) continue;
        if (
          !signal.id.startsWith('lang.') &&
          !signal.id.startsWith('sensitive.') &&
          !signal.id.startsWith('intent.')
        ) {
          continue;
        }
        // İşaretin TÜM dayanakları aktarılmış olmalı: biri gerçek istekse zayıflatılmaz.
        const inContext = signal.spans?.length ? signal.spans.every(isReported) : wholeText;
        if (inContext) {
          signal.weight = Math.round(signal.weight * 0.3 * 1000) / 1000;
          signal.severity = severityFromWeight(signal.weight);
        }
      }
      signals.push({
        id: 'lang.awareness_context',
        category: 'language',
        severity: 'info',
        weight: weightOf('lang.awareness_context'),
        title: 'Uyarı/farkındalık metni',
        detail:
          'Metin, olta mesajlarına karşı kullanıcıyı uyaran bir farkındalık/uyarı metni gibi görünüyor; içindeki olta kalıpları alıntı olabilir. Alan adı ve bağlantı sinyalleri yine de ayrıca raporlanır.',
        source: 'rule',
      });
    }
  }

  return signals;
}
