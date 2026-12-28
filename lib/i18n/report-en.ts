// lib/i18n/report-en.ts
// i18n — report (engine output) English dictionary.
// The rule engine's DETECTION behavior, signal ids and scores do NOT change;
// only the presentation language changes (default stays 'tr').
// Every known signal id must have an entry here; a missing entry keeps the
// Turkish text (tests cover this in tests/i18n-report.test.ts).
import type { RiskBand } from '@/lib/types';

// Context handed to template functions: the original Turkish text (stable,
// engine-produced) plus the untouched evidence field.
export interface SignalEnContext {
  title: string; // original Turkish title
  detail: string; // original Turkish detail (landing-page suffix stripped)
  evidence?: string;
}

export interface SignalEnText {
  // Disambiguator: some ids (domain.brand_keyword, qr.non_url_payload) have
  // several distinct Turkish titles; match exactly, otherwise first entry wins.
  titleMatch?: string;
  title: string | ((ctx: SignalEnContext) => string);
  detail: string | ((ctx: SignalEnContext) => string);
}

// Shared suffix for landing-page signals (lib/analyzers/landing.ts).
const SERVER_NOTE_EN =
  ' The page was analyzed by our server as text only; no code was executed.';

function firstNumber(pattern: RegExp): (ctx: SignalEnContext) => string {
  return (ctx) => {
    const source = `${ctx.detail} ${ctx.evidence ?? ''}`;
    const match = pattern.exec(source);
    return match?.[1] ?? '';
  };
}

export const SIGNALS_EN: Record<string, SignalEnText | SignalEnText[]> = {
  // --- domain.* (lib/analyzers/url.ts, text.ts, pipeline.ts) ---
  'domain.ip_host': {
    title: 'IP address instead of a domain name',
    detail:
      'The link points directly to a raw IP address instead of a domain name; this is common in phishing links.',
  },
  'domain.at_symbol': {
    title: 'The address contains an "@" character',
    detail:
      'The "@" sign in the URL authority part can hide everything before it as a username and redirect you to a different domain.',
  },
  'domain.punycode': {
    title: 'International / punycode characters detected',
    detail:
      'The domain contains non-ASCII or xn-- encoded characters, which can be used in look-alike fake domain attacks.',
  },
  'domain.mixed_script': {
    title: 'Mixed-script domain label detected',
    detail:
      'The same domain label mixes Latin letters with characters from another script (Cyrillic, Greek or Armenian); this is a typical sign of homoglyph impersonation attacks and is almost never seen on legitimate sites.',
  },
  'domain.user_content_host': {
    title: 'Free hosting / user content',
    detail: (ctx) =>
      `This address (${ctx.evidence ?? 'see evidence'}) is hosted on a platform where anyone can publish free pages or forms; the trustworthy-looking parent domain does not prove the page belongs to an official organization.`,
  },
  'domain.user_content_host_framework': {
    title: 'Free app-deployment hosting / user content',
    detail: (ctx) =>
      `This address (${ctx.evidence ?? 'see evidence'}) is hosted on a deployment platform where anyone can publish free project sites; thousands of legitimate open-source projects use it, but the platform name does not prove the page belongs to an official organization.`,
  },
  'domain.trusted_platform': {
    title: 'Trusted platform',
    detail: (ctx) =>
      `This address is hosted on the ${ctx.evidence ?? 'trusted'} platform. The platform's domain is trustworthy, but published content belongs to third parties; the domain's trustworthiness does not prove the page is safe. Content risk is analyzed as a separate component.`,
  },
  'domain.official': {
    title: 'Official domain',
    detail: (ctx) =>
      `This domain is one of the official domains we have on record for the organization named in the message.${
        ctx.detail.includes('yeniden doğrulanamadı') ? ' The record could not be re-verified in our last check.' : ''
      }`,
  },
  'domain.homoglyph': {
    title: 'Look-alike character (homoglyph) impersonation',
    detail:
      'The domain name is visually almost identical to the official domain of a known brand; see the evidence field for the normalized skeleton and the edit distance.',
  },
  'domain.typosquat': {
    title: 'Typo-squatting impersonation',
    detail:
      "The domain name closely resembles a known brand's official domain with only a tiny character difference; see the evidence field for the distance.",
  },
  'domain.brand_in_subdomain': {
    title: 'A brand name appears in the subdomain',
    detail:
      "A known brand name appears in the subdomain of an unrelated registrable domain; see the evidence field for the subdomain and the parent domain.",
  },
  'domain.brand_alt_tld': {
    title: 'Brand domain on a different extension',
    detail:
      "The label of this domain matches a known brand's official label but uses a different extension; it may also be the brand's own regional or infrastructure domain. Verify on the brand's official site before transacting.",
  },
  'domain.brand_keyword': [
    {
      titleMatch: 'Resmi olmayan alan adında marka kelimesi',
      title: 'Brand word on a non-official domain',
      detail: (ctx) => {
        const alias = /\(eşleşen: (.*?)\)/.exec(`${ctx.detail} ${ctx.evidence ?? ''}`)?.[1];
        return alias
          ? `The domain contains the word "${alias}" belonging to a known brand but is not the official domain of that organization.`
          : "The domain contains a word belonging to a known brand but is not the official domain of that organization.";
      },
    },
    {
      titleMatch: 'Güvenilir platformda marka kelimesi',
      title: 'Brand word on a trusted platform',
      detail:
        'This address on a trusted platform contains a word belonging to a known brand; content hosted on the platform does not prove affiliation with the brand. The page content must be examined.',
    },
  ],
  'domain.suspicious_tld': {
    title: 'Suspicious top-level domain (TLD)',
    detail: (ctx) => {
      const tld = ctx.evidence?.replace(/^\./, '').trim();
      return tld
        ? `The ".${tld}" extension is frequently chosen for phishing and disposable fake sites.`
        : 'This top-level domain extension is frequently chosen for phishing and disposable fake sites.';
    },
  },
  'domain.shortener': {
    title: 'Shortened link service',
    detail:
      'URL shorteners are widely used in phishing messages to hide the real target domain.',
  },
  'domain.young': {
    title: 'Newly registered domain',
    detail: (ctx) => {
      const match = /^(.*?) \((\d+) gün\)$/.exec(ctx.evidence ?? '');
      if (match) {
        return `The domain ${match[1]} was registered only ${match[2]} days ago. Newly registered domains are frequently used in phishing attacks.`;
      }
      return 'This domain was registered very recently. Newly registered domains are frequently used in phishing attacks.';
    },
  },
  'domain.no_https': {
    title: 'Unencrypted HTTP connection',
    detail: 'The link uses unencrypted HTTP instead of HTTPS.',
  },
  'domain.many_subdomains': {
    title: 'Deeply nested subdomain structure',
    detail: (ctx) => {
      const count = firstNumber(/(\d+) adet alt alan adı/)(ctx);
      return count
        ? `There are ${count} subdomain labels before the registrable domain; this structure can be used to hide the real address.`
        : 'There are many subdomain labels before the registrable domain; this structure can be used to hide the real address.';
    },
  },
  'domain.long_url': {
    title: 'Unusually long link',
    detail: (ctx) => {
      const length = firstNumber(/(\d+) karakter/)(ctx);
      return length
        ? `The link length (${length} characters) exceeds the 100-character limit.`
        : 'The link length exceeds the 100-character limit.';
    },
  },
  'domain.defanged': {
    title: 'Obfuscated (defanged) link notation',
    detail:
      'The link may have been written in obfuscated notation such as "[.]" or "hxxp" to evade automatic extraction and filters. Security researchers also use this notation, so it is not evidence on its own; verify the link from the official source.',
  },
  'domain.phish_keywords': {
    title: 'Phishing-related keywords',
    detail:
      'The domain or path contains login, verification, payment or campaign themed words.',
  },
  'domain.messenger_link': {
    title: 'Messaging app link',
    detail:
      'The message leads to a chat on a messaging app such as WhatsApp or Telegram (wa.me, t.me, etc.). Messaging links combined with job, investment or income offers carry the risk of direct contact with anonymous fraudsters; institutions do not conduct official transactions over these channels.',
  },

  // --- threat_intel.* (lib/analyzers/usom.ts) ---
  'threat_intel.usom': {
    title: 'Listed in the USOM blacklist',
    detail:
      'This address is registered in the malicious link list of the Turkish Cybersecurity Directorate (USOM); see the evidence field for the record details.',
  },
  'threat_intel.usom_clean': {
    title: 'Not in the USOM list',
    detail:
      'This address was not found in the USOM malicious link list; however, absence from the list does not mean it is safe — newly opened phishing sites may not be listed yet.',
  },

  // --- intent.* (lib/analyzers/intent.ts) ---
  'intent.credential_harvest': {
    title: 'Brand impersonation + data harvesting intent',
    detail:
      'Impersonating a brand while simultaneously asking for a password, card details, an ID number or a payment is the classic phishing pattern.',
  },

  // --- qr.* (lib/analyzers/qr.ts) ---
  'qr.dangerous_scheme': {
    title: 'Dangerous link scheme in the QR code',
    detail: (ctx) => qrWarningEn(ctx.detail) ?? 'The QR code contains a scheme that could execute code in your browser; do not open this link.',
  },
  'qr.non_url_payload': [
    {
      titleMatch: 'QR kod kısa mesaj göndermeye yönlendiriyor',
      title: 'QR code opens an SMS',
      detail: (ctx) =>
        qrWarningEn(ctx.detail) ??
        'The QR code contains a command that triggers a device action instead of opening a web link.',
    },
    {
      titleMatch: 'QR kod telefon araması başlatmaya yönlendiriyor',
      title: 'QR code starts a phone call',
      detail: (ctx) =>
        qrWarningEn(ctx.detail) ??
        'The QR code contains a command that triggers a device action instead of opening a web link.',
    },
    {
      titleMatch: 'QR kod Wi-Fi ağına bağlanmaya yönlendiriyor',
      title: 'QR code connects to a Wi-Fi network',
      detail: (ctx) =>
        qrWarningEn(ctx.detail) ??
        'The QR code contains a command that triggers a device action instead of opening a web link.',
    },
  ],

  // --- redirect.* (lib/analyzers/redirect.ts) ---
  'redirect.cross_domain': {
    title: 'Redirection to a different domain',
    detail: (ctx) =>
      `The link redirects across multiple domains (${ctx.evidence ?? 'see evidence'}).`,
  },
  'redirect.too_many': {
    title: 'Long redirection chain',
    detail: (ctx) => {
      const hops = firstNumber(/(\d+) yönlendirme/)(ctx);
      return hops
        ? `The link performs ${hops} redirections before reaching its destination.`
        : 'The link performs many redirections before reaching its destination.';
    },
  },

  // --- official_source.* (lib/analyzers/officialSource.ts, pipeline.ts) ---
  'official_source.mismatch': {
    title: 'Official source mismatch',
    detail: (ctx) => {
      const viaEvidence =
        /^iddia: (.*?) \| link: (.*?) \| resmi: (.*)$/.exec(ctx.evidence ?? '');
      if (viaEvidence) {
        return `The message appears to be sent on behalf of ${viaEvidence[1]}, but the link leads to non-official domain(s) (${viaEvidence[2]}); official domains: ${viaEvidence[3]}.`;
      }
      const viaDetail =
        /İçerik "(.*?)" kurumunu işaret ediyor ancak bağlantı resmi alan adlarından \((.*?)\) birine ait değil: (.*)\.$/.exec(
          ctx.detail,
        );
      if (viaDetail) {
        return `The content points to the institution "${viaDetail[1]}", but the link does not belong to one of its official domains (${viaDetail[2]}); mismatched domains: ${viaDetail[3]}.`;
      }
      return "The message names a known institution but the link does not lead to that institution's official domain.";
    },
  },

  // --- sensitive.* (lib/analyzers/text.ts) ---
  'sensitive.credentials': {
    title: 'Login credential and password request',
    detail: (ctx) => {
      const base =
        'No legitimate institution asks for your password, passphrase or online banking login credentials via a message or link; this request directly aims to take over your account.';
      // Zayıf eşleşme varyantı (pipeline/text.ts eklediği parantez içi not).
      if (ctx.detail.includes('(Açık şifre/kod talebi')) {
        return `${base} (No explicit password/code request and no link; weak indicator.)`;
      }
      return base;
    },
  },
  'sensitive.card': {
    title: 'Card detail request',
    detail:
      'Asking for payment details such as the card number, CVV/CVC security code or expiry date through external links is one of the clearest signs of financial fraud.',
  },
  'sensitive.tckn': {
    title: 'National ID number / identity information request',
    detail:
      'Collecting national ID numbers or identity details through unverified channels creates a risk of identity theft and unauthorized transactions made in your name.',
  },
  'sensitive.iban': {
    title: 'IBAN sharing or request',
    detail:
      'Sharing IBAN details with unverified sources or sending money to a given IBAN account is frequently used in financial fraud attempts.',
  },
  'sensitive.otp': {
    title: 'One-time verification code (OTP / SMS) request',
    detail:
      'SMS or one-time verification codes are for your session only; entering or sharing them lets attackers access your account or approve transactions.',
  },
  'sensitive.crypto_seed': {
    title: 'Crypto recovery phrase / private key request',
    detail:
      'A seed phrase (recovery phrase), mnemonic or private key is enough to take full control of your wallet; no real institution or wallet provider ever asks for them via a message or form. The moment you enter it, all assets in your wallet can be transferred away.',
  },

  'lang.guaranteed_return': {
    title: 'Promise of guaranteed high returns',
    detail:
      'The message promises fixed or guaranteed returns in a short time. No real investment can guarantee this; it is the clearest sign of a fake investment.',
  },
  'lang.job_fee': {
    title: 'Money is requested before a job',
    detail:
      'A deposit, registration fee or material cost is requested for a job. Real employers do not ask applicants for money.',
  },
  'lang.account_lure': {
    title: 'A sign-in or details are requested because of a "problem"',
    detail:
      'The message claims a mailbox, document or delivery problem and asks you to sign in or give details through a link. This pattern is widely used to steal accounts; open the service from its own address and check there.',
  },
  'lang.bank_change': {
    title: 'Payment is requested to a new bank account',
    detail:
      'The message says the bank details have changed and asks you to pay into a new account. This is how invoice fraud works, even when it comes from a sender you know. Before paying, call the company on a number you already have, not one from this message.',
  },
  'lang.money_mule': {
    title: 'You are asked to let others use your bank account',
    detail:
      'You are offered a fee for letting your account handle other people\'s money. This moves criminal proceeds and the account holder can be held liable.',
  },
  'lang.gift_card_favor': {
    title: 'You are asked to buy gift cards discreetly',
    detail:
      'Someone writing like a colleague or manager asks you to buy gift cards and keep quiet about it. Verify by calling the person on a number you already know.',
  },
  'lang.stranded_friend': {
    title: 'Writes like an acquaintance and urgently asks for money',
    detail:
      'The sender says their phone broke or they cannot reach their bank and asks for money. The account may be compromised; call the person on their old number.',
  },
  'lang.viewing_deposit': {
    title: 'Payment is requested before viewing',
    detail:
      'A deposit or appointment fee is requested before you see the home, vehicle or item. Fake listings disappear after payment.',
  },
  'lang.return_transfer': {
    title: 'You are asked to send back money that reached your account',
    detail:
      'You are asked to forward money that arrived as a "test" or "by mistake". It often comes from another victim; return it only through your bank.',
  },
  'lang.archive_invoice': {
    title: 'Invoice sent as an archive or program file',
    detail:
      'An invoice or document was sent as a ZIP, RAR, ISO, HTML or program file. Real invoices usually come as PDF; these files can carry malware.',
  },
  'sender.invalid_domain': {
    title: 'The sender address does not belong to a real domain',
    detail:
      'The part after @ in the sender address cannot exist as an internet domain. Real organizations do not write from such an address and it cannot receive a reply.',
  },
  'sender.generated_domain': {
    title: 'The sender domain looks randomly generated',
    detail:
      'The domain of the sender address is not a meaningful name. Mass attacks use such throwaway domains and replace them when blocked; institutions do not.',
  },
  'sender.throwaway_host': {
    title: 'Sent from a free, instantly created account and links elsewhere',
    detail:
      'The sender uses a trial domain anyone can open within minutes, while the link leads to an unrelated site. Organizations usually write to customers from their own domain.',
  },
  'domain.raw_cloud_host': {
    title: 'The link goes to an unnamed cloud address',
    detail:
      "The main links lead to an address assigned automatically by a cloud provider instead of a site's own name. The address does not tell who opened it.",
  },
  'official_source.callback': {
    title: 'Fake invoice pattern: asks you to call a number to dispute',
    detail:
      "The message mentions a payment or action you did not make and pushes you to call the number it gives. The person on the phone will try to connect to your computer or take your card details under the pretext of a refund. Do not call; check your account on the company's own site.",
  },
  'official_source.phone': {
    title: "The number to call is not one of the bank's known numbers",
    detail:
      "The message is written on behalf of a bank and pushes you to call a number right away, but it is not one of the bank's known customer lines. Call the number on the back of your card instead.",
  },

  // --- lang.* (lib/analyzers/text.ts, pipeline.ts) ---
  'lang.urgency': {
    title: 'Artificial urgency and time pressure',
    detail:
      'Attackers create artificial time pressure and a sense of urgency to stop the recipient from questioning the situation or verifying through official channels.',
  },
  'lang.threat': {
    title: 'Fear, threat and account restriction pressure',
    detail:
      'Threats that the account will be suspended, closed or face legal action are used to create panic and steer the user to a harmful link without thinking.',
  },
  'lang.callback': {
    title: 'Call-this-number redirection (vishing suspicion)',
    detail:
      "The message, in an institution/transaction context, directs you to call a phone number. Phone fraudsters (vishing) pose as customer service and ask for codes, passwords or card details; verify the institution independently of the number given, using the institution's official number.",
  },
  'lang.callback_debt': {
    title: 'Call-this-number redirection in a debt context (vishing suspicion)',
    detail:
      "The message, framed around a debt, penalty or enforcement context, directs you to call a phone number. Debt-collection vishing ('outstanding balance — call us') is a widespread phone fraud family even when phrased politely; verify the institution independently of the number given, using the institution's official number.",
  },
  'lang.too_good': {
    title: 'Unrealistic prize, scholarship or extreme discount promise',
    detail:
      'Unexpected prizes, no-strings scholarships, draws or extremely high discount promises are a phishing technique used to create excitement and push the sharing of personal and financial data.',
  },
  'lang.job_scam': {
    title: 'Work-from-home / daily income scam',
    detail:
      'The combination of work-from-home offers, high daily income promises and a registration/upfront payment request is a classic job scam pattern: trust is built with income promises and money is then asked as a registration fee or deposit. Real employers never ask you to pay during an application.',
  },
  'lang.investment_scam': {
    title: 'Guaranteed return / investment opportunity promise',
    detail:
      'Promises of guaranteed returns, sure profits, investment opportunities or crypto signal groups are typical signs of investment fraud; no investment instrument can guarantee returns. Combined with participation and deposit requests it leads to loss of money.',
  },
  'lang.authority_pretext': {
    title: 'Authority impersonation and executive pressure',
    detail:
      'The message claims an executive position (general manager, manager, boss, CEO) to legitimize the request and uses an unavailability excuse (urgent meeting, cannot come to the phone). This pressure is a classic CEO-fraud technique used to make you transact without verification; confirm the request by calling the mentioned executive through a separate channel.',
  },
  'lang.safe_account': {
    title: 'Request to move money to a "safe account"',
    detail:
      'The message asks you to move your money to another account in order to protect it. No bank or police force asks for this; the "safe account" belongs to the scammer. Do not transfer anything; call your bank yourself using the number on the back of your card.',
  },
  'lang.officer_valuables': {
    title: 'Request for gold or money in the name of an official',
    detail:
      'The message asks for your gold, cash or savings in the name of a prosecutor, the police or the military. No public official takes money or gold for an investigation. Hand over nothing, hang up and call 112 yourself.',
  },
  'lang.remote_access': {
    title: 'Request for remote access or screen sharing',
    detail:
      'The message asks you to install an app such as AnyDesk or TeamViewer, or to share your screen. This lets the other side see your mobile banking and make transactions. Banks do not ask for this for refunds or security.',
  },
  'lang.sextortion': {
    title: 'Blackmail over recordings or a hacked account',
    detail:
      'The message claims your device was hacked or that you were recorded, and demands money or threatens to share it. These messages are mostly sent in bulk and the claim is made up. Do not pay or reply; keep the message and report it to the police.',
  },
  'lang.advance_fee': {
    title: 'Upfront payment for a payout, refund or loan',
    detail:
      'The message asks you to pay a fee, tax, cost or commission before money is paid to you. Real institutions deduct such amounts from the payout instead of asking for them upfront. Call the institution on a number you find yourself.',
  },
  'lang.gift_card': {
    title: 'Gift card / scratch code request',
    detail:
      'Asking for gift cards (Google Play, Apple, Amazon, etc.) or scratch codes is classic CEO/urgency fraud: the codes can be cashed out instantly and cannot be reversed. Verify requests that appear to come from your manager, colleague or acquaintance through a separate channel.',
  },
  'lang.urgent_money': {
    title: 'Urgent money transfer request',
    detail:
      'A request to wire money to an IBAN or to send money with urgency is one of the most classic financial fraud patterns. Verify urgent money requests by phone through a separate channel, even if you know the recipient.',
  },
  'intent.money_transfer': {
    title: 'Identity impersonation + money/code request',
    detail:
      'The message appears to come from someone you know (a family member, partner or executive) or on behalf of an institution, while simultaneously making an explicit money/IBAN transfer request or asking you to read back a code sent to your own phone. This combination is a classic fraud pattern where an identity or an institution is being impersonated; verify the request with the person through a separate channel before transferring anything.',
  },
  'lang.payment_request': {
    title: 'Small fee or payment request',
    detail:
      'Small payments requested as customs, cargo or service charges are used to lure the victim to a fake payment page and capture card details without raising suspicion.',
  },
  'lang.otp_delivery': {
    title: 'Code/password delivery message',
    detail:
      'This message delivers a verification code or password to you; never share the code with anyone. Real institutions never ask you for this code back; any request for your code may be phishing.',
  },
  'lang.awareness_context': {
    title: 'Warning / awareness message',
    detail:
      'The text looks like an awareness/warning message that cautions users against phishing messages; the phishing patterns inside it may be quotes. Domain and link signals are still reported separately.',
  },
  'lang.awareness_example': {
    title: 'Reference to a fake address (awareness context)',
    detail:
      'The text may only reference a fake address in an awareness/warning context; the link may not be an action call to be clicked. Domain and USOM signals are still reported.',
  },
  'lang.commercial_footer': {
    title: 'Legal commercial message (IYS) opt-out line present',
    detail:
      'The text contains legal commercial message markers (SMS RET / IYS / Mersis / B0xx) or an info line; numbers on this line do not count as call redirection. This line does not affect the score: fraudsters can copy the legitimate SMS format too.',
  },

  // --- sender.* (lib/analyzers/sender.ts) ---
  'sender.display_name_mismatch': {
    title: 'Sender display name does not match the address',
    detail: (ctx) => {
      const match =
        /"(.*?)" görünen adı "(.*?)" kurumunu iddia ediyor.*resmi alan adlarından \((.*?)\) birine ait değil: (.*?)\./.exec(
          ctx.detail,
        );
      if (match) {
        return `The display name "${match[1]}" claims to be the institution "${match[2]}", but the sender address does not belong to one of its official domains (${match[3]}): ${match[4]}. Real institutions send from their official domains; the display name in the header can be spoofed by anyone.`;
      }
      return 'The sender display name claims a known organization, but the sending address does not belong to one of its official domains; the display name in the header can be spoofed by anyone.';
    },
  },
  'sender.reply_to_mismatch': {
    title: 'Reply address points to a different domain',
    detail: (ctx) => {
      const match =
        /"(.*)" alan adından gönderilmiş görünüyor ancak yanıtlarınız "(.*)" alan adına yönlendiriliyor/.exec(
          ctx.detail,
        );
      if (match) {
        return `The message appears to be sent from "${match[1]}", but your replies would go to "${match[2]}", which is a free e-mail service. Banks and institutions never route replies to free e-mail addresses; verify the sender independently of the header.`;
      }
      return 'Replies to this message would go to a different domain than the sender address — a free e-mail service. Banks and institutions never route replies to free e-mail addresses; verify the sender independently of the header.';
    },
  },
  'sender.free_mail_brand': {
    title: 'Brand message sent from a free e-mail service',
    detail: (ctx) => {
      const match =
        /"(.*)" adına yazılmış görünen mesaj bir ücretsiz posta servisi adresinden gönderilmiş \((.*)\)\./.exec(
          ctx.detail,
        );
      if (match) {
        return `A message that appears to be written on behalf of "${match[1]}" was sent from a free e-mail service address (${match[2]}). Real institutions send campaign and security notifications from their own official domains; free e-mail addresses are a typical sign of brand impersonation.`;
      }
      return 'A message that appears to be written on behalf of a known brand was sent from a free e-mail service address. Real institutions send campaign and security notifications from their own official domains; free e-mail addresses are a typical sign of brand impersonation.';
    },
  },

  // --- text.* (lib/analyzers/text.ts) ---
  'text.lookalike_letters': {
    title: 'Look-alike foreign letters inside words',
    detail:
      'Some words mix Latin letters with look-alike letters from another alphabet (for example Cyrillic "а"). This is done to slip past filters; the text was analyzed with these letters converted.',
  },
  'text.invisible_chars': {
    title: 'Invisible characters detected',
    detail:
      'Zero-width/formatting characters (Unicode Cf: U+00AD, U+200B–U+200F, U+202A–U+202E, U+2060–U+2064, U+FEFF) were found in the text and stripped before analysis. These characters can indicate an attempt to evade rules and filters.',
  },
  'text.rtlo': {
    title: 'Right-to-left override character (RTLO)',
    detail:
      'A U+202E (RIGHT-TO-LEFT OVERRIDE) character was found in the text: it reverses how the visible text reads, which can hide a link or an amount. Re-check the text in another application/viewer.',
  },

  // --- metadata.* (lib/analyzers/exifSignals.ts, pipeline.ts) ---
  'metadata.edited': {
    title: 'Editing software trace found in the image',
    detail:
      'Editing software (see the evidence field) was detected in the image EXIF metadata; the screenshot or document may have been altered.',
  },
  'metadata.info': {
    title: 'EXIF metadata summary',
    detail: (ctx) => {
      // Değişken değerler (cihaz, tarihler) korunur, yalnızca sabit Türkçe
      // etiketler İngilizceye çevrilir.
      return ctx.detail
        .replace('EXIF meta verisi tespit edildi (', 'EXIF metadata detected (')
        .replace('Cihaz:', 'Device:')
        .replace('Oluşturma tarihi:', 'Created:')
        .replace('Değişiklik tarihi:', 'Modified:')
        .replace('Yazılım:', 'Software:')
        .replace(
          'Görselde EXIF meta verisi mevcut ancak cihaz veya tarih alanı bulunamadı.',
          'EXIF metadata is present in the image but no device or date field was found.',
        );
    },
  },
  'metadata.ocr_skipped': {
    title: 'Image was not read by AI',
    detail:
      'Because AI analysis is disabled, the image content was not read by AI; only client-provided text and metadata were examined.',
  },

  // --- page.* (lib/analyzers/landing.ts) ---
  'page.password_field': {
    title: 'Page contains a password input field',
    detail: (ctx) => {
      const count = firstNumber(/Hedef sayfada (\d+) adet/)(ctx);
      return `The landing page contains ${count || 'one or more'} password input field(s).${SERVER_NOTE_EN}`;
    },
  },
  'page.card_fields': {
    title: 'Page contains card detail input fields',
    detail: (ctx) => {
      const count = firstNumber(/Hedef sayfada (\d+) adet/)(ctx);
      return `The landing page contains ${count || 'one or more'} field(s) asking for credit or bank card details.${SERVER_NOTE_EN}`;
    },
  },
  'page.tckn_field': {
    title: 'Page contains a national ID number field',
    detail: (ctx) => {
      const count = firstNumber(/Hedef sayfada (\d+) adet/)(ctx);
      return `The landing page contains ${count || 'one or more'} field(s) asking for a national ID number.${SERVER_NOTE_EN}`;
    },
  },
  'page.external_form_action': {
    title: 'Form data is sent to an external domain',
    detail: () =>
      `A form on the page sends the entered data to a server outside the page's own domain (see the evidence field).${SERVER_NOTE_EN}`,
  },
  'page.brand_title_mismatch': {
    title: (ctx) => {
      const brand =
        /başlık: .* \| marka: (.*?) \|/.exec(ctx.evidence ?? '')?.[1] ??
        /alanda (.*?) markasını taklit ediyor/.exec(ctx.title)?.[1];
      return brand
        ? `Page title impersonates the ${brand} brand on a non-official domain`
        : 'Page title impersonates a brand on a non-official domain';
    },
    detail: (ctx) => {
      const match =
        /^başlık: (.*?) \| marka: (.*?) \| alan adı: (.*?) \| resmi: (.*)$/.exec(ctx.evidence ?? '');
      if (match) {
        return `The page title mentions "${match[2]}" but the domain (${match[3]}) is not one of the brand's official domains (${match[4]}).${SERVER_NOTE_EN}`;
      }
      return `The page title mentions a known brand but the domain is not one of the brand's official domains.${SERVER_NOTE_EN}`;
    },
  },
  'page.meta_refresh': {
    title: 'Page contains automatic HTML redirection (meta refresh)',
    detail: `The page contains a meta refresh tag that automatically redirects the browser to another address.${SERVER_NOTE_EN}`,
  },
  'page.obfuscated_js': {
    title: 'Obfuscated JavaScript patterns on the page',
    detail: (ctx) => {
      const count = firstNumber(/^(\d+) gizlenmiş çağrı/)(ctx);
      return `The page source contains ${count || 'multiple'} dynamic or obfuscated JavaScript calls (eval, atob, unescape, String.fromCharCode or document.write).${SERVER_NOTE_EN}`;
    },
  },

  // --- ai.* (lib/pipeline.ts) ---
  'ai.uncorroborated': {
    title: 'AI suspicion was not corroborated by rule evidence',
    detail:
      'The AI found some expressions suspicious, but the rule engine found no concrete phishing evidence (link impersonation, explicit data request, threat, etc.); therefore the AI contribution was limited.',
  },

  // --- pipeline notes ---
  'meta.offline': {
    title: 'The link was not checked against external sources',
    detail:
      'Network checks are off, so the real destination, domain age and USOM record were not looked up. A low score does not mean this address is trustworthy.',
  },
  'meta.url_limit': {
    title: 'Some links were not analyzed',
    detail:
      'The message contains more links than one analysis can cover. A low score says nothing about the links that were not analyzed; check them separately.',
  },
  'meta.partial': {
    title: 'Some external checks were skipped',
    detail: 'Some external checks were skipped due to the time limit.',
  },
};

// QR uyarı metinleri (lib/analyzers/qr.ts) — sabit Türkçe kalıplar İngilizceye
// çevrilir; değişken parçalar (numara, ağ adı) korunur. Eşleşmezse undefined.
export function qrWarningEn(detail: string): string | undefined {
  const dangerous =
    /^Bu QR kod tarayıcıda kod çalıştırabilecek tehlikeli şema içeriyor\.$/.exec(detail);
  if (dangerous) {
    return 'This QR code contains a scheme that could execute code in your browser.';
  }

  const smsWithNumber =
    /^QR kısa mesaj göndermeye yönlendiriyor; numara: (.*); ücretli\/premium olabilir\.$/.exec(detail);
  if (smsWithNumber) {
    return `This QR code opens an SMS to the number ${smsWithNumber[1]}; it may be a premium (charged) service.`;
  }
  if (/^QR kısa mesaj göndermeye yönlendiriyor; ücretli\/premium olabilir\.$/.test(detail)) {
    return 'This QR code opens an SMS; it may be a premium (charged) service.';
  }

  const telWithNumber =
    /^QR telefon araması başlatmaya yönlendiriyor; numara: (.*); tanımadığınız veya ücretli numaralara dikkat edin\.$/.exec(detail);
  if (telWithNumber) {
    return `This QR code starts a phone call to ${telWithNumber[1]}; be careful with unknown or charged numbers.`;
  }
  if (/^QR telefon araması başlatmaya yönlendiriyor; tanımadığınız veya ücretli numaralara dikkat edin\.$/.test(detail)) {
    return 'This QR code starts a phone call; be careful with unknown or charged numbers.';
  }

  const wifi =
    /^Bilinmeyen Wi-Fi ağına otomatik bağlanma - ortadaki adam riski \(ağ: (.*?)(; şifre: \*\*\*\*)?\)\.$/.exec(detail);
  if (wifi) {
    return `Automatic connection to an unknown Wi-Fi network — man-in-the-middle risk (network: ${wifi[1]}${wifi[2] ? '; password: ****' : ''}).`;
  }

  return undefined;
}

// --- verdict titles (lib/scoring.ts verdictTitle) ---
export const VERDICT_TITLES_EN: Record<RiskBand, string> = {
  high: 'High phishing risk',
  suspicious: 'Suspicious content',
  low: 'No clear warning signs found',
};

// --- AI tactic titles (lib/ai/gemini.ts TACTIC_TITLES_TR) ---
export const AI_TACTIC_TITLES_EN: Record<string, string> = {
  urgency: 'Artificial urgency pressure (AI)',
  threat: 'Threat or sanction language (AI)',
  too_good: 'Unrealistic prize or opportunity promise (AI)',
  sensitive_request: 'Request for sensitive information (AI)',
  impersonation: 'Organization or person impersonation (AI)',
  payment_request: 'Suspicious payment request (AI)',
  other: 'Suspicious persuasion tactic (AI)',
};

export const AI_VISUAL_TITLE_EN = 'Visual inconsistency (AI)';

// --- pipeline summary suffix (AI fallback note) ---
export const SUMMARY_AI_FALLBACK_SUFFIX_EN =
  ' (AI analysis could not be performed; the result was produced by the rule-based fallback analysis.)';

// --- pipeline soften title (official landing) ---
export const SOFTENED_OFFICIAL_REDIRECT_TITLE_TR = 'Yönlendirme resmi siteye ulaşıyor';
export const SOFTENED_OFFICIAL_REDIRECT_TITLE_EN = 'Redirection reaches an official site';

// --- landing page detail suffix (pipeline ekler) ---
export const LANDING_PAGE_DETAIL_SUFFIX_TR = ' (hedef sayfa içeriğinde)';
export const LANDING_PAGE_DETAIL_SUFFIX_EN = ' (found in the landing page content)';

// --- trust factor labels (lib/trust.ts) ---
const TRUST_FACTOR_EXACT_EN: Record<string, string> = {
  'Taban puan 50 (alan adı varsayılan olarak bilinmiyor)':
    'Base score 50 (the domain is unknown by default)',
  'Resmi marka / bilinen-iyi alan adı': 'Official brand / known-good domain',
  'HTTPS bağlantısı': 'HTTPS connection',
  'Alan adı yaşı 1 yıldan eski': 'Domain age older than 1 year',
  'Alan adı çok yeni (30 günden az)': 'The domain is very new (less than 30 days)',
  'Alan adı yaşı doğrulanamadı': 'The domain age could not be verified',
  'USOM kara listesinde (skor 0’a sabitlendi)':
    'Listed in the USOM blacklist (score fixed to 0)',
  'USOM kontrol edildi, listede değil': 'USOM checked, not listed',
};

const TRUST_FACTOR_PATTERN_EN: { pattern: RegExp; render: (m: RegExpMatchArray) => string }[] = [
  {
    pattern: /^Güvenilir platform \((.*)\) — içerik üçüncü kişilere ait, yayıncı bilinmiyor$/,
    render: (m) =>
      `Trusted platform (${m[1]}) — content belongs to third parties; publisher unknown`,
  },
  {
    pattern: /^Alan adı sinyallerinin risk katkısı \((\d+)\/100 × 0,8\)$/,
    render: (m) => `Risk contribution of the domain signals (${m[1]}/100 × 0.8)`,
  },
];

export function trustFactorLabelEn(label: string): string {
  const exact = TRUST_FACTOR_EXACT_EN[label];
  if (exact !== undefined) return exact;
  for (const entry of TRUST_FACTOR_PATTERN_EN) {
    const match = entry.pattern.exec(label);
    if (match) return entry.render(match);
  }
  // Bilinmeyen etiket: nötr İngilizce metin (Türkçe kalmasın).
  return 'Domain trust factor';
}

// --- trust headlines (lib/trust.ts) ---
const TRUST_HEADLINE_EXACT_EN: Record<string, string> = {
  'Alan adı temiz görünüyor ama içerik oltalama işaretleri taşıyor: güvenilir platform istismarı şüphesi.':
    'The domain looks clean but the content shows phishing indicators: trusted platform abuse is suspected.',
  'Platform sayfasının içeriği doğrulanamadı; güvenli denemez.':
    'The platform page content could not be verified; it is not declared safe.',
  'Alan adı temiz görünüyor ama içerik doğrulanamadı; güvenli denemez.':
    'The domain looks clean but the content could not be verified; it is not declared safe.',
  'Alan adı güvenilir ve incelenen içerikte belirgin oltalama işareti yok.':
    'The domain is trustworthy and the analyzed content shows no clear phishing indicator.',
  'Alan adı güvenilir değil; nihai karar alan adı risk sinyallerine dayanıyor.':
    'The domain is not trustworthy; the final decision is based on the domain risk signals.',
  'Alan adı güvenilir değil ve içerikte oltalama işaretleri var.':
    'The domain is not trustworthy and the content shows phishing indicators.',
  'Alan adı kara listede değil ama doğrulanmış da değil; içerik oltalama işaretleri taşıyor.':
    'The domain is not blacklisted but not verified either; the content shows phishing indicators.',
  'İçerik oltalama işaretleri taşıyor; karar iki bileşenin birleşimiyle verildi.':
    'The content shows phishing indicators; the decision combines the two components.',
  'Alan adı risk sinyalleri taşıyor; karar iki bileşenin birleşimiyle verildi.':
    'The domain carries risk signals; the decision combines the two components.',
  'Belirgin risk bulunamadı; nihai karar iki bileşenin birleşimidir.':
    'No clear risk was found; the final decision is the combination of the two components.',
};

const TRUST_HEADLINE_PATTERN_EN: { pattern: RegExp; render: (m: RegExpMatchArray) => string }[] = [
  {
    pattern:
      /^Güvenilir platform istismarı şüphesi: alan adı temiz \((.*)\) ama içerik oltalama işaretleri taşıyor\.$/,
    render: (m) =>
      `Trusted platform abuse is suspected: the domain looks clean (${m[1]}) but the content shows phishing indicators.`,
  },
];

export function trustHeadlineEn(headline: string): string {
  const exact = TRUST_HEADLINE_EXACT_EN[headline];
  if (exact !== undefined) return exact;
  for (const entry of TRUST_HEADLINE_PATTERN_EN) {
    const match = entry.pattern.exec(headline);
    if (match) return entry.render(match);
  }
  // Bilinmeyen başlık: nötr İngilizce metin (Türkçe kalmasın).
  return 'The final decision combines the domain trust and content risk components.';
}

// --- lib/compare.ts sabit Türkçe parçaları ---
export const COMPARE_EN = {
  bandLabels: { low: 'Low', suspicious: 'Suspicious', high: 'High' } as Record<RiskBand, string>,
  changeLabels: {
    riskScore: 'Risk score',
    band: 'Risk band',
    finalUrl: 'Final address',
    redirectChain: 'Redirect chain',
    title: 'Page title',
    contentHash: 'Page content',
    passwordFields: 'Password field',
    cardFields: 'Card field',
    tcknFields: 'National ID field',
    formActions: 'Form targets',
    metaRefresh: 'Meta refresh',
    status: 'HTTP status',
    usom: 'USOM',
  } as Record<string, string>,
  redirectChainNone: 'None (0)',
  none: 'None',
  textSampleNone: 'no text sample available',
  usomListed: 'Blacklisted',
  usomNotListed: 'Not listed',
  usomUnchecked: 'Not checked',
  headlines: {
    danger: 'Caution: since the previous scan, this link may have turned into a phishing trap.',
    contentChanged: 'The page content changed compared to the previous scan.',
    riskChanged: 'The risk assessment changed compared to the previous scan.',
    none: 'No significant change compared to the previous scan.',
  },
};
