// lib/data/knownGood.ts
// Kesinlik (precision) önlemleri: motorun marka-taklidi sinyali üretmemesi
// gereken doğrulanmış alan adları. İhracat imzaları sözleşme gibidir:
// KNOWN_GOOD_DOMAINS, BRAND_RELATED_DOMAINS, isKnownGood(d),
// isBrandRelatedDomain(d).
//
// - KNOWN_GOOD_DOMAINS: markayla ilgisi olmayan ama motorun yanlışlıkla taklit
//   sinyali ürettiği doğrulanmış, resmi kayıtlanabilir alan adları (ör.
//   applebees.com — Apple ile ilgisiz bir restoran zinciri). Kullanıcı içeriği
//   barındıran çok kiracılı platformlar (github.io, vercel.app, blogspot.com)
//   ve URL kısaltıcılar bilinçli olarak dışarıda bırakılmıştır.
// - BRAND_RELATED_DOMAINS: bir markanın resmi olmayan ama meşru, markaya ait
//   uzantı/altyapı alan adları (ör. amazon.de, paypal.me, garanti.com.tr), marka
//   kimliğine göre gruplandırılmış. Bu alan adları hiçbir marka-taklidi sinyali
//   üretmez; matchedBrand 'exact_official' gibi değerlendirilir ve
//   isOfficialDomain true döner.

/**
 * Curated allowlist of verified, official registrable domains (lowercase, no www)
 * to reduce false positives on known legitimate global and Turkish sites.
 * Multi-tenant user-content hosts (e.g. github.io, vercel.app, blogspot.com) and
 * URL shorteners are intentionally excluded.
 */
export const KNOWN_GOOD_DOMAINS: ReadonlySet<string> = new Set<string>([
  // Global Tech, Search, AI, Developer & Productivity
  // Listedeki kurumlara yazımı benzeyen, onlarla ilgisiz gerçek siteler
  'telegraph.co.uk', // Telegram
  'canvas.com', // Canva
  'telegraf.rs', // Telegram

  'google.com',
  'google.com.tr',
  'googleblog.com',
  'gmail.com',
  'youtube.com',
  'youtu.be',
  'blogger.com',
  'android.com',
  'chrome.com',
  'microsoft.com',
  'live.com',
  'office.com',
  'office365.com',
  'microsoftonline.com',
  'outlook.com',
  'hotmail.com',
  'msn.com',
  'azure.com',
  'bing.com',
  'apple.com',
  'icloud.com',
  'openai.com',
  'chatgpt.com',
  'anthropic.com',
  'claude.ai',
  'perplexity.ai',
  'github.com',
  'gitlab.com',
  'bitbucket.org',
  'stackoverflow.com',
  'npmjs.com',
  'pypi.org',
  'docker.com',
  'python.org',
  'nodejs.org',
  'typescriptlang.org',
  'nextjs.org',
  'react.dev',
  'vercel.com',
  'cloudflare.com',
  'mozilla.org',
  'adobe.com',
  'figma.com',
  'canva.com',
  'notion.so',
  'slack.com',
  'zoom.us',
  'dropbox.com',
  'atlassian.com',
  'trello.com',
  'jetbrains.com',
  'wordpress.com',
  'wordpress.org',
  'medium.com',
  'yahoo.com',
  'duckduckgo.com',
  'yandex.com',
  'yandex.com.tr',
  'proton.me',
  'protonmail.com',

  // Global Social, Messaging, Streaming & Gaming
  'facebook.com',
  'meta.com',
  'instagram.com',
  'whatsapp.com',
  'x.com',
  'twitter.com',
  'linkedin.com',
  'reddit.com',
  'tiktok.com',
  'telegram.org',
  'signal.org',
  'discord.com',
  'twitch.tv',
  'pinterest.com',
  'netflix.com',
  'spotify.com',
  'soundcloud.com',
  'vimeo.com',
  'steamcommunity.com',
  'steampowered.com',
  'epicgames.com',
  'playstation.com',
  'xbox.com',
  'nintendo.com',
  'riotgames.com',
  'ea.com',
  'roblox.com',

  // Global E-Commerce, Hardware, Payments, Travel, Reference & Media
  'amazon.com',
  'amazon.de',
  'amazon.co.uk',
  'amazon.com.tr',
  'ebay.com',
  'aliexpress.com',
  'shopify.com',
  'ikea.com',
  'uber.com',
  'booking.com',
  'airbnb.com',
  'applebees.com',
  'paypal.com',
  'paypal.me',
  'stripe.com',
  'visa.com',
  'mastercard.com',
  'wise.com',
  'revolut.com',
  'samsung.com',
  'sony.com',
  'nvidia.com',
  'intel.com',
  'amd.com',
  'vodafone.com',
  'wikipedia.org',
  'wikimedia.org',
  'archive.org',
  'bbc.com',
  'bbc.co.uk',
  'cnn.com',
  'nytimes.com',
  'reuters.com',
  'theguardian.com',
  'bloomberg.com',
  'forbes.com',
  'coursera.org',
  'udemy.com',
  'duolingo.com',

  // Turkish Government & Public Institutions
  // Türkçe IDN biçimleri (P-K4): yalnızca Türkçe Latin karakterli meşru kayıtlar.
  'türkiye.gov.tr',
  'turkiye.gov.tr',
  'gib.gov.tr',
  'sgk.gov.tr',
  'mhrs.gov.tr',
  'enabiz.gov.tr',
  'ptt.gov.tr',
  'pttavm.com',
  'kgm.gov.tr',
  'gsb.gov.tr',
  'yok.gov.tr',
  'osym.gov.tr',
  'meb.gov.tr',
  'eba.gov.tr',
  'tcmb.gov.tr',
  'spk.gov.tr',
  'bddk.org.tr',
  'usom.gov.tr',
  'btk.gov.tr',
  'kvkk.gov.tr',
  'resmigazete.gov.tr',
  'tccb.gov.tr',
  'tbmm.gov.tr',
  'adalet.gov.tr',
  'uyap.gov.tr',
  'icisleri.gov.tr',
  'egm.gov.tr',
  'nvi.gov.tr',
  'saglik.gov.tr',
  'hmb.gov.tr',
  'ticaret.gov.tr',
  'iskur.gov.tr',
  'tubitak.gov.tr',
  'afad.gov.tr',
  'cimer.gov.tr',
  'tcdd.gov.tr',

  // Turkish Banks, Digital Wallets & Financial Infrastructure
  'garantibbva.com.tr',
  'garanti.com.tr',
  'ziraatbank.com.tr',
  'isbank.com.tr',
  'isbank.com',
  'akbank.com',
  'akbanksanat.com',
  'tosla.com',
  'yapikredi.com.tr',
  'vakifbank.com.tr',
  'halkbank.com.tr',
  'qnb.com.tr',
  'qnbpay.com.tr',
  'enpara.com',
  'denizbank.com',
  'teb.com.tr',
  'kuveytturk.com.tr',
  'sekerbank.com.tr',
  'ingbank.com.tr',
  'ing.com.tr',
  'odeabank.com.tr',
  'fibabanka.com.tr',
  'albaraka.com.tr',
  'ziraatkatilim.com.tr',
  'vakifkatilim.com.tr',
  'turkiyefinans.com.tr',
  'emlakkatilim.com.tr',
  'hsbc.com.tr',
  'papara.com',
  'ininal.com',
  'param.com.tr',
  'iyzico.com',
  'paytr.com',
  'bkm.com.tr',
  'findeks.com',

  // Cargo & Logistics
  'yurticikargo.com',
  'araskargo.com.tr',
  'mngkargo.com.tr',
  'suratkargo.com.tr',
  'hepsijet.com',
  'dhl.com',
  'ups.com',
  'fedex.com',
  'usps.com',
  'royalmail.com',

  // Turkish E-Commerce, Retail & Services
  'trendyol.com',
  'trendyolgo.com',
  'hepsiburada.com',
  'n11.com',
  'ciceksepeti.com',
  'çiçeksepeti.com', // Türkçe IDN biçimi (P-K4)
  'getir.com',
  'yemeksepeti.com',
  'sahibinden.com',
  'letgo.com',
  'dolap.com',
  'migros.com.tr',
  'a101.com.tr',
  'bim.com.tr',
  'sokmarket.com.tr',
  'carrefoursa.com',
  'mediamarkt.com.tr',
  'teknosa.com',
  'vatanbilgisayar.com',
  'ikea.com.tr',
  'koctas.com.tr',
  'biletix.com',
  'passo.com.tr',

  // Turkish Telecom, Travel & Crypto Exchanges
  'turkcell.com.tr',
  'superonline.net',
  'vodafone.com.tr',
  'turktelekom.com.tr',
  'tivibu.com.tr',
  'turk.net',
  'turkishairlines.com',
  'thy.com',
  'flypgs.com',
  'ajet.com',
  'obilet.com',
  'enuygun.com',
  'btcturk.com',
  'paribu.com',
  'binance.com',
  'binance.tr',
  'coinbase.com',
  'metamask.io',
  'metamask.com',
  'trustwallet.com',
  'ledger.com',
  'norton.com',
  'mcafee.com',

  // Turkish Media
  'hurriyet.com.tr',
  'milliyet.com.tr',
  'sozcu.com.tr',
  'ntv.com.tr',
  'trthaber.com',
  'aa.com.tr',
  'haberturk.com',
  'cnnturk.com',
  'sabah.com.tr',
  'eksisozluk.com',

  // Turkish Universities
  'etu.edu.tr',
  'metu.edu.tr',
  'bilkent.edu.tr',
  'boun.edu.tr',
  'itu.edu.tr',
  'hacettepe.edu.tr',
  'ankara.edu.tr',
  'istanbul.edu.tr',
  'sabanciuniv.edu',
  'ku.edu.tr',
  'yildiz.edu.tr',
  'gazi.edu.tr',
  'ege.edu.tr',
  'marmara.edu.tr',

  // Turkish Energy, Utilities & Municipalities
  'enerjisa.com.tr',
  'ckenerji.com.tr',
  'igdas.istanbul',
  'iski.istanbul',
  'aski.gov.tr',
  'ibb.istanbul',
  'ankara.bel.tr',
]);

/**
 * Checks whether a registrable domain belongs to the curated known-good allowlist.
 */
export function isKnownGood(registrableDomain: string): boolean {
  const normalized = registrableDomain.trim().toLowerCase().replace(/\.+$/, '');
  if (!normalized) return false;
  if (KNOWN_GOOD_DOMAINS.has(normalized)) return true;
  if (normalized.startsWith('www.')) {
    return KNOWN_GOOD_DOMAINS.has(normalized.slice(4));
  }
  return false;
}

/**
 * Maps known brand identifiers to additional legitimate domains operated by or
 * officially affiliated with that brand beyond its primary official domain(s).
 */
export const BRAND_RELATED_DOMAINS: Record<string, string[]> = {
  // Resmi siteye yönlenen ikiz adresler (22.12.2026'da denendi)
  arabam: ['arabam.com.tr'],
  biletinial: ['biletinial.com.tr'],
  biletix: ['biletix.com.tr'],
  carrefoursa: ['carrefoursa.com.tr'],
  ciceksepeti: ['ciceksepeti.com.tr'],
  digiturk: ['digiturk.com'],
  emlakjet: ['emlakjet.com.tr'],
  enuygun: ['enuygun.com.tr'],
  getir: ['getir.com.tr'],
  gratis: ['gratis.com.tr'],
  koctas: ['koctas.com'],
  koton: ['koton.com.tr'],
  lcw: ['lcw.com.tr', 'lcwaikiki.com.tr'],
  n11: ['n11.com.tr'],
  obilet: ['obilet.com.tr'],
  sunexpress: ['sunexpress.com.tr'],
  teknosa: ['teknosa.com.tr'],
  udemy: ['udemy.com.tr'],

  garanti: ['garanti.com.tr', 'bonus.com.tr'],
  ziraat: ['ziraatkatilim.com.tr', 'bankkart.com.tr'],
  isbank: ['isbank.com', 'maximum.com.tr'],
  akbank: ['akbanksanat.com', 'tosla.com', 'axess.com.tr'],
  // Aşağıdaki ek adresler 23.12.2026'da TLS sertifikasındaki şirket adıyla
  // doğrulandı; hbbulten.com alanını Halkbank'ın kendi ad sunucusu yönetiyor.
  yapikredi: ['worldcard.com.tr', 'yapikredi.com', 'yapikrediplay.com.tr', 'yapikredikobi.com.tr'],
  vakifbank: ['vakifkatilim.com.tr', 'vakifkart.com.tr'],
  halkbank: ['paraf.com.tr', 'parafcard.com.tr', 'hbbulten.com'],
  qnb: ['qnbpay.com.tr', 'enpara.com', 'qnbcard.com.tr', 'cardfinans.com.tr'],
  ing: ['ingbank.com.tr'],
  enpara: ['qnb.com.tr'],
  ptt: ['pttavm.com'],
  yurtici: [],
  aras: [],
  mng: [],
  trendyol: ['trendyolgo.com', 'dolap.com', 'trendyolexpress.com'],
  hepsiburada: ['hepsijet.com'],
  amazon: ['amazon.de', 'amazon.co.uk', 'amazon.com'],
  edevlet: [],
  gib: [],
  turkcell: ['superonline.net', 'enerjicell.com.tr'],
  vodafone: ['vodafone.com'],
  turktelekom: ['tivibu.com.tr', 'ttnet.com.tr'],
  etu: [],
  kyk: ['gsb.gov.tr', 'turkiye.gov.tr'],
  netflix: [],
  microsoft: [
    // .microsoft uzantısında yalnız Microsoft ad alabilir:
    // learn.microsoft.com/microsoft-365/enterprise/cloud-microsoft-domain (27.12.2026)
    'cloud.microsoft',
    'microsoftonline.com',
    'office365.com',
    'msn.com',
    'azure.com',
    'bing.com',
    'xbox.com',
    'skype.com',
    'hotmail.com',
  ],
  dhl: ['dhl.de'],
  fedex: [],
  ups: [],
  usps: [],
  royalmail: [],
  spotify: [],
  // discordapp.com: WIPO D2021-4365 kararında Discord'un alanı; slackhq.com slack.com'a yönleniyor.
  discord: ['discordapp.com', 'discord.gg'],
  slack: ['slackhq.com'],
  whatsapp: [],
  coinbase: [],
  norton: ['nortonlifelock.com'],
  instagram: ['facebook.com', 'meta.com'],
  apple: ['icloud.com'],
  google: ['googleblog.com', 'youtube.com', 'blogger.com', 'gmail.com', 'google.com.tr'],
  paypal: ['paypal.me'],
};

const BRAND_RELATED_SET: ReadonlySet<string> = new Set(
  Object.values(BRAND_RELATED_DOMAINS).flatMap((domains) =>
    domains.map((d) => d.trim().toLowerCase())
  )
);

/**
 * Google'ın bağlantı alanları: ".google" üst düzey alanı (başkasına ad verilmez) ve
 * kendi e-postalarındaki kısa bağlantı alanı c.gle. Yalnız "bu bağlantı Google
 * dışına mı gidiyor?" sorusunda, iletideki TÜM hedefler bu alanlardaysa kullanılır;
 * gönderene ya da içeriğe güven vermez.
 */
export function isGoogleLinkDomain(registrableDomain: string): boolean {
  const normalized = registrableDomain.trim().toLowerCase();
  return normalized === 'c.gle' || /^[a-z0-9-]+\.google$/.test(normalized);
}

/**
 * Checks whether a registrable domain is a legitimate, brand-affiliated
 * extension/infrastructure domain (no impersonation signal should be produced).
 */
export function isBrandRelatedDomain(registrableDomain: string): boolean {
  const normalized = registrableDomain.trim().toLowerCase().replace(/\.+$/, '');
  if (!normalized) return false;
  return BRAND_RELATED_SET.has(normalized);
}
