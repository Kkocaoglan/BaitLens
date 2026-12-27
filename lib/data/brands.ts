// lib/data/brands.ts
import { latinizeLookalikes } from '@/lib/analyzers/homoglyph';
import { EXTRA_BRANDS } from '@/lib/data/brandsExtra';
import type { Brand } from '@/lib/types';

export const BRANDS: Brand[] = [
  ...EXTRA_BRANDS,
  {
    id: 'garanti',
    name: 'Garanti BBVA',
    aliases: ['garanti bbva', 'garanti-bbva', 'garantibbva', 'bonus card', 'garanti mobil', 'garanti'],
    officialDomains: ['garantibbva.com.tr'],
    officialChannels: ['Garanti BBVA Mobil uygulaması', '444 0 333', 'garantibbva.com.tr'],
    sector: 'bank',
  },
  {
    id: 'ziraat',
    name: 'Ziraat Bankası',
    aliases: ['ziraat bankasi', 'ziraat-bankasi', 'ziraat bank', 'ziraatbank', 'ziraat mobil', 'bankkart', 'ziraat'],
    officialDomains: ['ziraatbank.com.tr'],
    officialChannels: ['Ziraat Mobil uygulaması', 'ziraatbank.com.tr'],
    sector: 'bank',
  },
  {
    id: 'isbank',
    name: 'Türkiye İş Bankası',
    aliases: ['turkiye is bankasi', 'is bankasi', 'is-bankasi', 'isbankasi', 'isbank', 'iscep', 'maximum kart'],
    officialDomains: ['isbank.com.tr'],
    officialChannels: ['İşCep uygulaması', 'isbank.com.tr'],
    sector: 'bank',
  },
  {
    id: 'akbank',
    name: 'Akbank',
    aliases: ['akbank mobil', 'akbank', 'axess', 'juzdan'],
    officialDomains: ['akbank.com'],
    officialChannels: ['Akbank Mobil uygulaması', 'akbank.com'],
    sector: 'bank',
  },
  {
    id: 'yapikredi',
    name: 'Yapı Kredi',
    aliases: ['yapi ve kredi', 'yapi kredi', 'yapi-kredi', 'yapikredi', 'worldcard'],
    officialDomains: ['yapikredi.com.tr'],
    officialChannels: ['Yapı Kredi Mobil uygulaması', 'yapikredi.com.tr'],
    sector: 'bank',
  },
  {
    id: 'vakifbank',
    name: 'VakıfBank',
    aliases: ['vakif bankasi', 'vakif bank', 'vakif-bank', 'vakifbank'],
    officialDomains: ['vakifbank.com.tr'],
    officialChannels: ['VakıfBank Mobil uygulaması', 'vakifbank.com.tr'],
    sector: 'bank',
  },
  {
    id: 'halkbank',
    name: 'Halkbank',
    aliases: ['halk bankasi', 'halk bank', 'halkbank', 'paraf'],
    officialDomains: ['halkbank.com.tr'],
    officialChannels: ['Halkbank Mobil uygulaması', 'halkbank.com.tr'],
    sector: 'bank',
  },
  {
    id: 'qnb',
    name: 'QNB',
    aliases: ['qnb finansbank', 'qnb turkiye', 'finansbank', 'cardfinans', 'qnb'],
    officialDomains: ['qnb.com.tr'],
    officialChannels: ['QNB Mobil uygulaması', 'qnb.com.tr'],
    sector: 'bank',
  },
  {
    id: 'enpara',
    name: 'Enpara',
    aliases: ['enpara.com', 'enpara'],
    officialDomains: ['enpara.com'],
    officialChannels: ['Enpara Cep Şubesi uygulaması', 'enpara.com'],
    sector: 'bank',
  },
  {
    id: 'denizbank',
    name: 'DenizBank',
    aliases: ['denizbank mobil', 'denizbank'],
    officialDomains: ['denizbank.com'],
    officialChannels: ['DenizBank Mobil uygulaması', 'denizbank.com'],
    sector: 'bank',
  },
  {
    id: 'teb',
    name: 'TEB',
    aliases: ['turkiye ekonomi bankasi', 'teb'],
    officialDomains: ['teb.com.tr'],
    officialChannels: ['teb.com.tr'],
    sector: 'bank',
  },
  {
    id: 'kuveytturk',
    name: 'Kuveyt Türk',
    aliases: ['kuveyt turk', 'kuveyt-turk', 'kuveytturk'],
    officialDomains: ['kuveytturk.com.tr'],
    officialChannels: ['Kuveyt Türk Mobil uygulaması', 'kuveytturk.com.tr'],
    sector: 'bank',
  },
  {
    id: 'papara',
    name: 'Papara',
    aliases: ['papara'],
    officialDomains: ['papara.com'],
    officialChannels: ['Papara uygulaması', 'papara.com'],
    sector: 'other',
  },
  {
    id: 'ptt',
    name: 'PTT',
    aliases: ['ptt kargo', 'ptt-kargo', 'ptt akk', 'ptt posta', 'ptt'],
    officialDomains: ['ptt.gov.tr'],
    officialChannels: ['ptt.gov.tr', 'PTT Kargo gönderi takip'],
    sector: 'cargo',
  },
  {
    id: 'yurtici',
    name: 'Yurtiçi Kargo',
    aliases: ['yurtici kargo', 'yurtici-kargo', 'yurticikargo', 'yurtici'],
    officialDomains: ['yurticikargo.com'],
    officialChannels: ['Yurtiçi Kargo mobil uygulaması', 'yurticikargo.com'],
    sector: 'cargo',
  },
  {
    id: 'aras',
    name: 'Aras Kargo',
    aliases: ['aras kargo', 'aras-kargo', 'araskargo'],
    officialDomains: ['araskargo.com.tr'],
    officialChannels: ['Aras Kargo mobil uygulaması', 'araskargo.com.tr'],
    sector: 'cargo',
  },
  {
    id: 'mng',
    name: 'MNG Kargo',
    aliases: ['mng kargo', 'mng-kargo', 'mngkargo', 'mng'],
    officialDomains: ['mngkargo.com.tr'],
    officialChannels: ['MNG Kargo mobil uygulaması', 'mngkargo.com.tr'],
    sector: 'cargo',
  },
  {
    id: 'trendyol',
    name: 'Trendyol',
    aliases: ['trendyol express', 'trendyolmilla', 'trendyol'],
    officialDomains: ['trendyol.com'],
    officialChannels: ['Trendyol mobil uygulaması', 'trendyol.com'],
    sector: 'ecommerce',
  },
  {
    id: 'hepsiburada',
    name: 'Hepsiburada',
    aliases: ['hepsi burada', 'hepsiburada', 'hepsipay'],
    officialDomains: ['hepsiburada.com'],
    officialChannels: ['Hepsiburada mobil uygulaması', 'hepsiburada.com'],
    sector: 'ecommerce',
  },
  {
    id: 'amazon',
    name: 'Amazon Türkiye',
    aliases: ['amazon turkiye', 'amazon tr', 'amazon prime', 'amazon'],
    officialDomains: ['amazon.com.tr', 'amazon.com'],
    officialChannels: ['Amazon Alışveriş uygulaması', 'amazon.com.tr'],
    sector: 'ecommerce',
  },
  {
    id: 'sahibinden',
    name: 'Sahibinden',
    aliases: ['sahibinden'],
    officialDomains: ['sahibinden.com'],
    officialChannels: ['Sahibinden mobil uygulaması', 'sahibinden.com'],
    sector: 'ecommerce',
  },
  {
    id: 'edevlet',
    name: 'e-Devlet Kapısı',
    aliases: ['e-devlet kapisi', 'e-devlet', 'e devlet', 'edevlet', 'turkiye.gov.tr'],
    officialDomains: ['turkiye.gov.tr'],
    officialChannels: ['e-Devlet Mobil uygulaması', 'turkiye.gov.tr'],
    sector: 'government',
  },
  {
    id: 'gib',
    name: 'Gelir İdaresi Başkanlığı',
    aliases: ['gelir idaresi baskanligi', 'gelir idaresi', 'interaktif vergi dairesi', 'vergi dairesi', 'gib'],
    officialDomains: ['gib.gov.tr'],
    officialChannels: ['gib.gov.tr', 'Dijital Vergi Dairesi (gib.gov.tr)'],
    sector: 'government',
  },
  {
    id: 'mhrs',
    name: 'MHRS',
    aliases: ['mhrs', 'merkezi hekim randevu'],
    officialDomains: ['mhrs.gov.tr'],
    officialChannels: ['mhrs.gov.tr'],
    sector: 'government',
  },
  {
    id: 'sgk',
    name: 'SGK',
    aliases: ['sgk', 'sosyal guvenlik'],
    officialDomains: ['sgk.gov.tr'],
    officialChannels: ['sgk.gov.tr'],
    sector: 'government',
  },
  {
    id: 'enabiz',
    name: 'e-Nabız',
    aliases: ['e-nabiz', 'enabiz'],
    officialDomains: ['enabiz.gov.tr'],
    officialChannels: ['enabiz.gov.tr'],
    sector: 'government',
  },
  {
    id: 'hgs',
    name: 'HGS / OGS',
    aliases: ['hgs', 'ogs', 'karayollari'],
    officialDomains: ['kgm.gov.tr'],
    officialChannels: ['kgm.gov.tr'],
    sector: 'government',
  },
  {
    id: 'turkcell',
    name: 'Turkcell',
    aliases: ['turkcell', 'superonline', 'paycell'],
    officialDomains: ['turkcell.com.tr'],
    officialChannels: ['Turkcell uygulaması', 'turkcell.com.tr'],
    sector: 'telecom',
  },
  {
    id: 'vodafone',
    name: 'Vodafone Türkiye',
    aliases: ['vodafone turkiye', 'vodafone yaninda', 'vodafone tr', 'vodafone'],
    officialDomains: ['vodafone.com.tr'],
    officialChannels: ['Vodafone Yanımda uygulaması', 'vodafone.com.tr'],
    sector: 'telecom',
  },
  {
    id: 'turktelekom',
    name: 'Türk Telekom',
    aliases: ['turk telekom', 'turk-telekom', 'turktelekom', 'ttnet'],
    officialDomains: ['turktelekom.com.tr'],
    officialChannels: ['Türk Telekom uygulaması', 'turktelekom.com.tr'],
    sector: 'telecom',
  },
  {
    id: 'etu',
    name: 'TOBB ETÜ',
    aliases: ['tobb ekonomi', 'tobb etu', 'tobb-etu', 'tobbetu', 'etu.edu.tr'],
    officialDomains: ['etu.edu.tr'],
    officialChannels: ['etu.edu.tr', 'TOBB ETÜ Öğrenci Bilgi Sistemi'],
    sector: 'university',
  },
  {
    id: 'kyk',
    name: 'KYK / Gençlik ve Spor Bakanlığı',
    aliases: ['genclik ve spor bakanligi', 'yok burs', 'kyk burs', 'kyk', 'gsb'],
    officialDomains: ['gsb.gov.tr'],
    officialChannels: ['gsb.gov.tr', 'e-Devlet (turkiye.gov.tr)'],
    sector: 'government',
  },
  {
    id: 'netflix',
    name: 'Netflix',
    aliases: ['netflix'],
    officialDomains: ['netflix.com'],
    officialChannels: ['Netflix resmi uygulaması', 'netflix.com'],
    sector: 'other',
  },
  {
    id: 'microsoft',
    name: 'Microsoft',
    aliases: [
      'microsoft',
      'microsoft 365',
      'office 365',
      'office365',
      'outlook',
      'hotmail',
      'microsoft teams',
      'onedrive',
    ],
    officialDomains: [
      'microsoft.com',
      'office.com',
      'office365.com',
      'outlook.com',
      'live.com',
      'microsoftonline.com',
    ],
    officialChannels: ['microsoft.com', 'outlook.com', 'Microsoft hesabım (account.microsoft.com)'],
    sector: 'other',
  },
  {
    id: 'dhl',
    name: 'DHL',
    aliases: ['dhl express', 'dhl'],
    officialDomains: ['dhl.com', 'dhl.de'],
    officialChannels: ['DHL resmi uygulaması', 'dhl.com'],
    sector: 'cargo',
  },
  {
    id: 'fedex',
    name: 'FedEx',
    aliases: ['fedex express', 'fedex'],
    officialDomains: ['fedex.com'],
    officialChannels: ['FedEx Mobile uygulaması', 'fedex.com'],
    sector: 'cargo',
  },
  {
    id: 'ups',
    name: 'UPS',
    aliases: ['ups'],
    officialDomains: ['ups.com'],
    officialChannels: ['UPS Mobile uygulaması', 'ups.com'],
    sector: 'cargo',
  },
  {
    id: 'usps',
    name: 'USPS',
    aliases: ['usps', 'united states postal service'],
    officialDomains: ['usps.com'],
    officialChannels: ['USPS Mobile uygulaması', 'usps.com'],
    sector: 'cargo',
  },
  {
    id: 'royalmail',
    name: 'Royal Mail',
    aliases: ['royal mail', 'royalmail'],
    officialDomains: ['royalmail.com'],
    officialChannels: ['Royal Mail uygulaması', 'royalmail.com'],
    sector: 'cargo',
  },
  {
    id: 'spotify',
    name: 'Spotify',
    aliases: ['spotify premium', 'spotify'],
    officialDomains: ['spotify.com'],
    officialChannels: ['Spotify resmi uygulaması', 'spotify.com'],
    sector: 'other',
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    aliases: ['whatsapp web', 'whatsapp'],
    officialDomains: ['whatsapp.com'],
    officialChannels: ['WhatsApp resmi uygulaması', 'whatsapp.com'],
    sector: 'other',
  },
  {
    id: 'coinbase',
    name: 'Coinbase',
    aliases: ['coinbase'],
    officialDomains: ['coinbase.com'],
    officialChannels: ['Coinbase resmi uygulaması', 'coinbase.com'],
    sector: 'other',
  },
  {
    id: 'docusign',
    name: 'DocuSign',
    aliases: ['docusign'],
    officialDomains: ['docusign.com', 'docusign.net'],
    officialChannels: ['DocuSign resmi uygulaması', 'docusign.com'],
    sector: 'other',
  },
  {
    id: 'instagram',
    name: 'Instagram',
    aliases: ['instagram destek', 'instagram', 'facebook', 'meta platforms'],
    officialDomains: ['instagram.com', 'facebook.com', 'meta.com'],
    officialChannels: ['Instagram resmi uygulaması', 'instagram.com'],
    sector: 'other',
  },
  {
    id: 'apple',
    name: 'Apple',
    aliases: ['apple id', 'app store', 'icloud', 'apple'],
    officialDomains: ['apple.com', 'icloud.com'],
    officialChannels: ['apple.com', 'Apple Destek uygulaması'],
    sector: 'other',
  },
  {
    id: 'google',
    name: 'Google',
    aliases: ['google play', 'google', 'gmail'],
    officialDomains: ['google.com', 'google.com.tr'],
    officialChannels: ['google.com', 'Google Hesabım (myaccount.google.com)'],
    sector: 'other',
  },
  {
    id: 'paypal',
    name: 'PayPal',
    aliases: ['paypal'],
    officialDomains: ['paypal.com'],
    officialChannels: ['PayPal resmi uygulaması', 'paypal.com'],
    sector: 'other',
  },
  {
    id: 'paribu',
    name: 'Paribu',
    aliases: ['paribu'],
    officialDomains: ['paribu.com'],
    officialChannels: ['Paribu uygulaması', 'paribu.com'],
    sector: 'other',
  },
  {
    id: 'btcturk',
    name: 'BtcTurk',
    aliases: ['btc turk', 'btcturk'],
    officialDomains: ['btcturk.com'],
    officialChannels: ['BtcTurk uygulaması', 'btcturk.com'],
    sector: 'other',
  },
  {
    id: 'binance',
    name: 'Binance',
    aliases: ['binance tr', 'binance'],
    officialDomains: ['binance.com', 'binance.tr'],
    officialChannels: ['binance.com'],
    sector: 'other',
  },
  // --- Havayolu / seyahat (bilet iadesi, uçuş iptali taklit ailesi) ---
  {
    id: 'pegasus',
    name: 'Pegasus',
    aliases: ['pegasus', 'pegasus havayollari', 'flypgs'],
    officialDomains: ['flypgs.com'],
    officialChannels: ['flypgs.com', 'Pegasus mobil uygulaması'],
    sector: 'other',
  },
  // --- Üniversiteler (obs/giris/burs taklit ailesi) ---
  {
    id: 'hacettepe',
    name: 'Hacettepe Üniversitesi',
    aliases: ['hacettepe', 'hacettepe universitesi'],
    officialDomains: ['hacettepe.edu.tr'],
    officialChannels: ['hacettepe.edu.tr'],
    sector: 'university',
  },
  {
    id: 'metu',
    name: 'ODTÜ / METU',
    aliases: ['odtu kunyesi'],
    officialDomains: ['metu.edu.tr', 'odtu.edu.tr'],
    officialChannels: ['metu.edu.tr', 'odtu.edu.tr'],
    sector: 'university',
  },
  {
    id: 'itu',
    name: 'İstanbul Teknik Üniversitesi',
    aliases: ['itu', 'istanbul teknik universitesi'],
    officialDomains: ['itu.edu.tr'],
    officialChannels: ['itu.edu.tr'],
    sector: 'university',
  },
  {
    id: 'bogazici',
    name: 'Boğaziçi Üniversitesi',
    aliases: ['bogazici', 'boun', 'bogazici universitesi'],
    officialDomains: ['boun.edu.tr', 'bogazici.edu.tr'],
    officialChannels: ['boun.edu.tr'],
    sector: 'university',
  },
  {
    id: 'bilkent',
    name: 'Bilkent Üniversitesi',
    aliases: ['bilkent', 'bilkent universitesi'],
    officialDomains: ['bilkent.edu.tr'],
    officialChannels: ['bilkent.edu.tr'],
    sector: 'university',
  },
  {
    id: 'marmara',
    name: 'Marmara Üniversitesi',
    aliases: ['marmara universitesi', 'marun'],
    officialDomains: ['marmara.edu.tr'],
    officialChannels: ['marmara.edu.tr'],
    sector: 'university',
  },
  // --- Kamu kurumları (borç/ceza/haciz taklit ailesi) ---
  {
    id: 'toki',
    name: 'TOKİ',
    aliases: ['toki', 'toplu konut idaresi'],
    officialDomains: ['toki.gov.tr'],
    officialChannels: ['toki.gov.tr', 'e-Devlet'],
    sector: 'government',
  },
  {
    id: 'ispark',
    name: 'İSPARK',
    aliases: ['ispark'],
    officialDomains: ['ispark.gov.tr', 'ispark.istanbul'],
    officialChannels: ['ispark.gov.tr', 'ispark.istanbul', 'e-Devlet'],
    sector: 'government',
  },
  {
    id: 'uyap',
    name: 'UYAP',
    aliases: ['uyap', 'uyap vatandas portal'],
    officialDomains: ['uyap.gov.tr'],
    officialChannels: ['uyap.gov.tr', 'e-Devlet'],
    sector: 'government',
  },
  {
    id: 'meb',
    name: 'MEB / e-Okul',
    aliases: ['meb', 'e-okul', 'milli egitim bakanligi'],
    officialDomains: ['meb.gov.tr', 'eokul.meb.gov.tr'],
    officialChannels: ['meb.gov.tr', 'e-Devlet'],
    sector: 'government',
  },
];

export const SHORTENERS: string[] = [
  'mth.tc',
  'bit.ly',
  'tinyurl.com',
  't.co',
  'cutt.ly',
  'is.gd',
  'ow.ly',
  'rebrand.ly',
  'shorturl.at',
  't.ly',
  'rb.gy',
  's.id',
  'tiny.cc',
  'goo.su',
  'linktr.ee',
  'bit.do',
  'v.gd',
  'buff.ly',
  'bl.ink',
  'short.io',
  'shrtco.de',
  'cli.re',
  'trib.al',
  'goo.gl',
  'lnkd.in',
];

export const USER_CONTENT_HOSTS: string[] = [
  'forms.gle',
  'docs.google.com',
  'sites.google.com',
  'firebaseapp.com',
  'web.app',
  'vercel.app',
  'netlify.app',
  'github.io',
  'pages.dev',
  'workers.dev',
  'r2.dev',
  'blogspot.com',
  'wixsite.com',
  'weebly.com',
  'glitch.me',
  'replit.app',
  'ngrok-free.app',
  'ngrok.io',
  '000webhostapp.com',
  'carrd.co',
  'linktr.ee',
  'notion.site',
  'typedream.app',
  'framer.website',
  'webflow.io',
];

// Framework dağıtım hostları (USER_CONTENT_HOSTS alt kümesi): on binlerce
// meşru açık kaynak proje/ders sitesi barındıran PaaS/derleme platformları.
// Sayfa-kur platformlarından (wixsite, blogspot, weebly) farklı olarak
// ağırlıkları 'domain.user_content_host_framework' ile daha zayıftır;
// tek başına Şüpheli bandı üretemez (lib/config.ts).
export const FRAMEWORK_USER_CONTENT_HOSTS: string[] = [
  'vercel.app',
  'netlify.app',
  'pages.dev',
  'workers.dev',
  'github.io',
  'r2.dev',
  'web.app',
  'firebaseapp.com',
  'replit.app',
  'glitch.me',
  'webflow.io',
  'framer.website',
];

// Kriz 2 (güvenilir platform istismarı): sahte kampanyaların temiz görünen ama
// ÜÇÜNCÜ KİŞİ İÇERİĞİ barındıran platformları. Bu host(+yol)larında:
// - isOfficialDomain false döner (×0.5 resmi alan adı indirimi uygulanmaz),
// - sayfa normal biçimde incelenir (parmak izi değil),
// - ağırlığı 0 olan domain.trusted_platform bilgi sinyali eklenir.
// Not: '*.sharepoint.com' gibi önekli host desenleri alt alan adlarını kapsar;
// pathPrefix verilirse yalnızca o yol önekiyle başlayan adresler eşleşir.
// USER_CONTENT_HOSTS aynen kalır; ağırlıkları değişmez (K7 gereği eski sonuçlar korunur).
export interface TrustedPlatformHost {
  host: string; // 'drive.google.com' veya '*.sharepoint.com'
  pathPrefix?: string; // ör. '/design' — yalnızca bu yol önekiyle eşleşir
  name: string; // platform görünen adı
}

export const TRUSTED_PLATFORM_HOSTS: readonly TrustedPlatformHost[] = [
  { host: 'drive.google.com', name: 'Google Drive' },
  { host: 'docs.google.com', name: 'Google Dokümanlar' },
  { host: 'sites.google.com', name: 'Google Siteler' },
  // QA2 (Q4): meşru Google Forms kısaltıcı bağlantısı ve gerçek herkese açık
  // Notion sayfaları güvenilir platformdur; user_content_host ve .site TLD
  // cezası üretilmez (içerik incelemesi platform kuralıyla zorunlu kalır).
  { host: 'forms.gle', name: 'Google Forms' },
  { host: '*.notion.site', name: 'Notion' },
  { host: 'forms.office.com', name: 'Microsoft Forms' },
  { host: 'forms.microsoft.com', name: 'Microsoft Forms' },
  { host: 'forms.cloud.microsoft', name: 'Microsoft Forms' },
  { host: 'sway.office.com', name: 'Microsoft Sway' },
  { host: 'sway.cloud.microsoft', name: 'Microsoft Sway' },
  { host: '*.sharepoint.com', name: 'SharePoint' },
  { host: 'onedrive.live.com', name: 'OneDrive' },
  { host: '1drv.ms', name: 'OneDrive' },
  { host: 'dropbox.com', name: 'Dropbox' },
  { host: 'www.dropbox.com', name: 'Dropbox' },
  { host: 'canva.com', pathPrefix: '/design', name: 'Canva' },
  { host: 'notion.so', name: 'Notion' },
  { host: 'github.com', name: 'GitHub' },
  { host: 'gist.github.com', name: 'GitHub Gist' },
  { host: 'jotform.com', name: 'Jotform' },
  { host: 'form.jotform.com', name: 'Jotform' },
  { host: 'typeform.com', name: 'Typeform' },
  { host: '*.typeform.com', name: 'Typeform' },
  { host: 'surveymonkey.com', name: 'SurveyMonkey' },
  { host: 'airtable.com', name: 'Airtable' },
  { host: 'wetransfer.com', name: 'WeTransfer' },
  { host: 'we.tl', name: 'WeTransfer' },
  { host: 'padlet.com', name: 'Padlet' },
  { host: 'telegra.ph', name: 'Telegraph' },
  { host: 'medium.com', name: 'Medium' },
];

// Saf eşleştirme: node bağımlılığı yok; url.ts, trust.ts ve istemci kullanır.
export function matchTrustedPlatformHost(
  hostname: string,
  pathname = '/'
): TrustedPlatformHost | undefined {
  const host = hostname
    .trim()
    .toLowerCase()
    .replace(/\.+$/, '')
    .replace(/^www\./, ''); // www.canva.com/design → canva.com/design
  if (!host) return undefined;
  const path = pathname && pathname.length > 0 ? pathname.toLowerCase() : '/';

  for (const entry of TRUSTED_PLATFORM_HOSTS) {
    const pattern = entry.host.toLowerCase();
    let hostMatch: boolean;
    if (pattern.startsWith('*.')) {
      const base = pattern.slice(2);
      hostMatch = host === base || host.endsWith(`.${base}`);
    } else {
      hostMatch = host === pattern;
    }
    if (!hostMatch) continue;
    if (entry.pathPrefix && !path.startsWith(entry.pathPrefix.toLowerCase())) {
      continue;
    }
    return entry;
  }
  return undefined;
}

export const SUSPICIOUS_TLDS: string[] = [
  'xyz',
  'top',
  'click',
  'shop',
  'live',
  'online',
  'site',
  'info',
  'buzz',
  'rest',
  'monster',
  'cyou',
  'icu',
  'sbs',
  'cfd',
  'lol',
  'support',
  'help',
  'tk',
  'ml',
  'ga',
  'cf',
  'gq',
  'work',
  'club',
  'link',
  'loan',
  'win',
  'bid',
  'vip',
  'cam',
  'fun',
  'uno',
  'pw',
];

function foldTurkishAscii(text: string): string {
  return text
    .replace(/\u0130/g, 'i')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0131/g, 'i');
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface AliasEntry {
  alias: string;
  brand: Brand;
  pattern: RegExp;
}

const SORTED_ALIAS_ENTRIES: AliasEntry[] = BRANDS.flatMap((brand) =>
  brand.aliases.map((rawAlias) => {
    const alias = foldTurkishAscii(rawAlias.trim());
    return {
      alias,
      brand,
      pattern: new RegExp(`(?<![a-z0-9])${escapeRegex(alias)}(?![a-z0-9])`, 'g'),
    };
  })
).sort((a, b) => b.alias.length - a.alias.length);

const DOMAIN_TO_BRAND: ReadonlyMap<string, Brand> = new Map<string, Brand>(
  BRANDS.flatMap((brand) =>
    brand.officialDomains.map((domain) => [domain.toLowerCase(), brand] as const)
  )
);

export function findBrandByDomain(registrableDomain: string): Brand | undefined {
  const normalized = registrableDomain.trim().toLowerCase();
  if (!normalized) return undefined;
  return DOMAIN_TO_BRAND.get(normalized);
}

/** Metinde geçen kurumlar ve ilk geçtikleri yer. */
export function findBrandMentions(text: string): { brand: Brand; start: number; end: number }[] {
  if (!text.trim()) return [];

  const foldedText = foldTurkishAscii(latinizeLookalikes(text).text);
  const found: { brand: Brand; start: number; end: number }[] = [];
  const seenBrandIds = new Set<string>();
  const consumedSpans: Array<[number, number]> = [];

  for (const entry of SORTED_ALIAS_ENTRIES) {
    if (seenBrandIds.has(entry.brand.id)) continue;

    entry.pattern.lastIndex = 0;
    let match: RegExpExecArray | null = entry.pattern.exec(foldedText);
    while (match !== null) {
      const start = match.index;
      const end = start + match[0].length;
      const overlaps = consumedSpans.some(([s, e]) => start < e && end > s);

      if (!overlaps) {
        consumedSpans.push([start, end]);
        seenBrandIds.add(entry.brand.id);
        found.push({ brand: entry.brand, start, end });
        break;
      }

      match = entry.pattern.exec(foldedText);
    }
  }

  return found;
}

export function findBrandsInText(text: string): Brand[] {
  return findBrandMentions(text).map((m) => m.brand);
}

/**
 * Gönderen adı bütünüyle bu kurum mu? "Getir", "Param" ve "Şok" gibi günlük
 * sözcük olan adlar metinde aranmaz, yalnız gönderen adının tamamıysa tanınır.
 */
export function findBrandByExactName(name: string): Brand | undefined {
  const folded = foldTurkishAscii(latinizeLookalikes(name).text).trim();
  return folded ? BRANDS.find((b) => b.exactNames?.some((n) => foldTurkishAscii(n) === folded)) : undefined;
}
