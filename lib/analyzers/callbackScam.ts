// İngilizce "sahte fatura" tuzağı: "You paid $489.99. If you did not authorize this,
// call +1 (888) …". Bağlantı yoktur ya da gerçektir; tuzak telefon numarasıdır.
// Gerçek mağazalar da "Questions? Call us" yazar; bu yüzden numara tek başına değil,
// itiraz çağrısı ve kurumla uyuşmayan gönderen birlikte aranır.
import { getDomain } from 'tldts';
import { latinizeLookalikes } from '@/lib/analyzers/homoglyph';
import { CALLBACK_WEAK_WEIGHT, weightOf } from '@/lib/config';
import { FREE_MAIL_PROVIDER_DOMAINS } from '@/lib/data/emailServices';
import type { Signal } from '@/lib/types';

// Bu tuzakta adı en çok kullanılan kurumlar ve kendi gönderen alanları.
const ABUSED: readonly { name: RegExp; domains: readonly string[] }[] = [
  { name: /\bpaypal\b/, domains: ['paypal.com'] },
  { name: /\bnorton\b/, domains: ['norton.com', 'nortonlifelock.com', 'gendigital.com'] },
  { name: /\bmcafee\b/, domains: ['mcafee.com'] },
  { name: /\bgeek\s?squad\b|\bbest\s?buy\b/, domains: ['bestbuy.com', 'geeksquad.com'] },
  { name: /\bamazon\b/, domains: ['amazon.com', 'amazon.com.tr', 'amazon.co.uk', 'amazon.de'] },
  { name: /\bmicrosoft\b|\bwindows\s+defender\b/, domains: ['microsoft.com', 'office.com', 'office365.com'] },
  { name: /\bebay\b/, domains: ['ebay.com'] },
  { name: /\bcoinbase\b/, domains: ['coinbase.com'] },
  { name: /\bmoonpay\b/, domains: ['moonpay.com'] },
  { name: /\bgemini\s+(?:team|exchange|service|trust|support)\b/, domains: ['gemini.com'] },
  { name: /\bcrypto\.com\b/, domains: ['crypto.com'] },
];
// Sahte antivirüs aboneliği: gönderen adı rastgele bir şahıs, kurum adı yalnız gövdede.
const ANTIVIRUS_RE = /\bnorton\b|\bmcafee\b|\bgeek\s?squad\b/;
const RENEWAL_RE =
  /\b(?:renew(?:al|ed|s)?|subscription|membership|protection|plan)\b[\s\S]{0,400}\b(?:confirm\w*|receipt|invoice|charged?|paid|payment|processed|active)\b|\b(?:confirm\w*|receipt|invoice|charged?|paid|payment|processed)\b[\s\S]{0,400}\b(?:renew(?:al|ed|s)?|subscription|membership)\b/;
// 23.12.2026'da paypal.com'da görüldü.
const PAYPAL_NUMBERS: ReadonlySet<string> = new Set(['8882211161']);

// Biçim karakterleri ve harflerin arasına serpilen görünmez "varyasyon seçiciler".
const HIDDEN_RE = /[\p{Cf}\u034F\uFE00-\uFE0F\u{E0100}-\u{E01EF}]/gu;
// Ayraçsız on hane sipariş numarası da olabilir: ülke kodu, parantez ya da ayraç aranır.
const US_PHONE_RE =
  /(?<![\d#-])(?:\+\s?1[\s.–—-]*\(?|\(?1\)?[\s.–—-]+\(?|\()?([2-9]\d{2})(?:\)[\s.–—-]*|[\s.–—-]+)([2-9]\d{2})[\s.–—-]*(\d{4})(?!\d)/g;
const CALL_RE =
  /\b(?:call|dial|phone|reach\s+(?:us|out|our)|contact|connect\s+us|hotline|help\s?(?:line|desk|center)|toll[\s-]?free|support|customer\s+(?:service|care)|assistance)\b/;
const DISPUTE_RE =
  /\b(?:did|do)(?:\s+not|n['’]?t)\s+(?:\w+\s+){0,2}(?:authori[sz]e|make|place|request|recogni[sz]e|initiate|approve|order|perform)|\bdo\s+not\s+believe\s+you|\b(?:not|never)\s+(?:authori[sz]ed|made|placed|initiated|requested)\s+by\s+you|\bwas(?:\s+not|n['’]?t)\s+(?:you|authori[sz]ed)|\bunauthori[sz]ed\b|\b(?:to|wish\s+to|like\s+to)\s+(?:cancel|dispute|discontinue|stop)\b|\brefund\b|\bdiscrepanc(?:y|ies)\b|\b(?:suspended|compromised|scheduled\s+for\s+cancell?ation)\b/;
// Tamamlanmış iade itiraz değildir; "iadeniz tamamlandı, almak için arayın" ise tuzaktır.
const REFUND_DONE_RE = /\brefund\b[^.!?\n]{0,30}\b(?:is|was|has\s+been)\s+completed?\b/g;
const CLAIM_RE = /\b(?:claim|collect|release|receive|withdraw|verify|confirm|error|mistake|not)\b/;
const AMOUNT_RE = /(?:\$|\busd|€|£)\s?\d[\d,.]{0,24}|\b\d[\d,.]{0,24}\s?(?:usd|dollars)\b/;
const RECEIPT_RE = /\b(?:invoice|order|transaction|subscription|renew(?:al|ed)?|payment|purchase|charged|billing|receipt)\b/;
const CALL_BEFORE = 140;
const CALL_AFTER = 60;
const DISPUTE_WINDOW = 260;

interface Sender {
  name: string;
  domain: string;
}

function senderOf(text: string): Sender | undefined {
  const line = /^\s*(?:kimden|from)\s*:\s*(.+)$/im.exec(text.slice(0, 2000))?.[1];
  const address = line && /[^\s<>@]+@([^\s<>@]+)/.exec(line);
  if (!line || !address) return undefined;
  const host = address[1].toLowerCase();
  return { name: line.slice(0, address.index), domain: getDomain(host) ?? host };
}

function weigh(text: string): { weight: number; phone: string } | undefined {
  const sender = senderOf(text);
  const subject = /^\s*(?:konu|subject)\s*:\s*(.+)$/im.exec(text.slice(0, 2000))?.[1] ?? '';
  const free = sender !== undefined && FREE_MAIL_PROVIDER_DOMAINS.has(sender.domain);
  const named = ABUSED.filter((b) => b.name.test(text));
  const ownMail = sender !== undefined && ABUSED.some((b) => b.domains.includes(sender.domain));
  // Kurum gönderen adında ya da konuda: mesaj onun adına yazılmış.
  const posing = named.some((b) => b.name.test(`${sender?.name ?? ''}\n${subject}`));
  const receipt = AMOUNT_RE.test(text) && RECEIPT_RE.test(text);

  for (const m of text.matchAll(US_PHONE_RE)) {
    const end = m.index + m[0].length;
    if (!CALL_RE.test(text.slice(Math.max(0, m.index - CALL_BEFORE), end + CALL_AFTER))) continue;
    const around = text.slice(Math.max(0, m.index - DISPUTE_WINDOW), end + DISPUTE_WINDOW);
    const dispute = DISPUTE_RE.test(CLAIM_RE.test(around) ? around : around.replace(REFUND_DONE_RE, ' '));
    const phone = m[0].trim();
    const strong = weightOf('official_source.callback');
    if (ownMail) {
      // Gerçek PayPal bildiriminin notuna yazılmış numara. Makbuzdaki satıcı telefonu
      // olağandır; yalnız itiraz çağrısıyla birlikte işarettir.
      const paypal = sender.domain === 'paypal.com' && !PAYPAL_NUMBERS.has(m[1] + m[2] + m[3]);
      if (paypal && dispute) return { weight: strong, phone };
      continue;
    }
    // Hiçbir kurum faturasını Gmail'den göndermez.
    if (free && (dispute || receipt) && (dispute || named.length > 0)) return { weight: strong, phone };
    if (sender && posing && (dispute || receipt)) return { weight: strong, phone };
    if (sender && ANTIVIRUS_RE.test(text) && RENEWAL_RE.test(text)) return { weight: strong, phone };
    if (dispute && (receipt || named.length > 0)) return { weight: CALLBACK_WEAK_WEIGHT, phone };
  }
  return undefined;
}

export function callbackScamSignal(raw: string): Signal | undefined {
  const text = latinizeLookalikes(raw.replace(HIDDEN_RE, '')).text.toLowerCase();
  const found = weigh(text);
  if (!found) return undefined;
  return {
    id: 'official_source.callback',
    category: 'official_source',
    severity: 'medium',
    weight: found.weight,
    title: 'Sahte fatura kalıbı: itiraz için numara aratıyor',
    detail:
      'Mesaj yapmadığınız bir ödeme ya da işlemden söz edip sizi verdiği numarayı aramaya yönlendiriyor. Telefondaki kişi iade bahanesiyle bilgisayarınıza bağlanmak ya da kart bilginizi almak ister. Numarayı aramayın; hesabınıza kurumun kendi sitesinden girip bakın.',
    evidence: found.phone,
    source: 'rule',
  };
}
