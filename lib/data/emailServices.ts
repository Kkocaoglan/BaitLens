// lib/data/emailServices.ts
// E-posta pazarlama / toplu gönderim servislerinin tıklama takip ve arşiv alan
// adları (kayıtlı alan adı düzeyinde). Meşru bültenlerin bağlantıları gönderenin
// kendi alanı yerine bu servislerden geçer; bu tek başına oltalama işareti
// değildir. Not: saldırganlar da bu servisleri kullanabilir — liste yalnızca
// "gönderen ile bağlantılar tutarlı mı" sorusunda gürültüyü azaltmak içindir,
// bağlantıyı güvenli saymaz.
export const EMAIL_SERVICE_DOMAINS: ReadonlySet<string> = new Set([
  // Mailchimp
  'list-manage.com',
  'campaign-archive.com',
  'mailchimp.com',
  'mcusercontent.com',
  'mcsv.net',
  'rsgsv.net',
  // MailerLite
  'mlsend.com',
  'mailerlite.com',
  // SendGrid / Twilio
  'sendgrid.net',
  'sendgrid.com',
  // Brevo (Sendinblue)
  'sendibt3.com',
  'sendibt2.com',
  'sendibm1.com',
  'sendinblue.com',
  'brevo.com',
  // HubSpot
  'hubspotlinks.com',
  'hubspotemail.net',
  'hs-sites.com',
  // Salesforce Marketing Cloud / Pardot / Marketo
  'exacttarget.com',
  'exct.net',
  'pardot.com',
  'mktomail.com',
  // Diğer yaygın servisler
  'mailjet.com',
  'klaviyo.com',
  'klclick.com',
  'klaviyomail.com',
  'awstrack.me',
  'amazonses.com',
  'rs6.net',
  'constantcontact.com',
  'mandrillapp.com',
  'mailgun.org',
  'sparkpostmail.com',
  'createsend.com',
  'cmail19.com',
  'cmail20.com',
  'customeriomail.com',
  'intercom-mail.com',
  'substack.com',
  'pstmrk.it', // Postmark
  // Türkiye: Related Digital (euro.message) ve Setrow
  'euromsg.com',
  'relateddigital.com',
  'setrow.com',
]);

/** Ücretsiz/kişisel posta sağlayıcıları: gönderen alanı olarak kurum kimliği taşımaz. */
export const FREE_MAIL_PROVIDER_DOMAINS: ReadonlySet<string> = new Set([
  'gmail.com',
  'googlemail.com',
  'hotmail.com',
  'hotmail.com.tr',
  'outlook.com',
  'outlook.com.tr',
  'live.com',
  'msn.com',
  'yahoo.com',
  'yahoo.com.tr',
  'ymail.com',
  'yandex.com',
  'yandex.com.tr',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
]);
