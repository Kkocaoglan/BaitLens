// lib/config.ts
// Single source of tunables and feature flags — docs/ARCHITECTURE.md §4, §6.
// New crisis requirement = new flag here, never a change to the main flow.

export const ENGINE_VERSION = '1.0.0';

export const WEIGHTS: Record<string, number> = {
  'domain.homoglyph': 0.85,
  'domain.punycode': 0.6,
  // Aynı etikette Latin + başka alfabe (Kiril/Yunan/Ermeni) karışımı — homoglif
  // taklidin tipik işareti; meşru sitelerde neredeyse hiç görülmez (P-K4).
  'domain.mixed_script': 0.7,
  'domain.typosquat': 0.75,
  'domain.brand_in_subdomain': 0.7,
  'domain.brand_keyword': 0.45, // brand name inside an unofficial domain label, e.g. ptt-kargo-takip.com
  'domain.brand_alt_tld': 0.2, // official label on a different TLD (amazon.de); 0.5 when TLD is suspicious (passed explicitly)
  'domain.user_content_host': 0.35, // abused free hosting / user-content platform (forms.gle, web.app, etc.)
  // Framework dağıtım hostları (vercel.app, pages.dev, github.io...): on binlerce
  // meşru proje sitesi barındırır; sayfa-kur platformlarından (wixsite, blogspot)
  // ayrı, daha zayıf sinyal. Tek başına Şüpheli bandı üretemez (0.2 < 0.3 eşiği).
  'domain.user_content_host_framework': 0.2,
  // Kriz 2: güvenilir platform (Google Drive, Microsoft Forms, Canva vb.) —
  // ağırlık 0: platform tek başına riski artırmaz ama güvenini de içeriğe
  // devretmez. Bilgi sinyali; içerik riski ayrı bileşen olarak hesaplanır.
  'domain.trusted_platform': 0,
  'domain.ip_host': 0.6,
  'domain.suspicious_tld': 0.35,
  'domain.shortener': 0.25, // F18: tek başına Şüpheli bant üretmemeli (0.3 → 0.25)
  'domain.young': 0.5,
  'domain.no_https': 0.25,
  'domain.many_subdomains': 0.2,
  'domain.at_symbol': 0.5,
  'domain.long_url': 0.1,
  'domain.defanged': 0.15, // gizlenmiş yazımlı bağlantı ([.], hxxp, [:]) — araştırmacılar da defang yazar, bu yüzden zayıf sinyal
  'domain.phish_keywords': 0.15, // login, verify, secure, guncelle, dogrula in host/path (weak: real sites use /login too)
  'threat_intel.usom': 0.95, // listed by T.C. Siber Güvenlik Başkanlığı (USOM)
  'intent.credential_harvest': 0.8, // brand impersonation AND data request (PhishIntention)
  'qr.dangerous_scheme': 0.7,
  'qr.non_url_payload': 0.3,
  'redirect.cross_domain': 0.35,
  'redirect.too_many': 0.2,
  'official_source.mismatch': 0.7,
  // Kurum adı gerektirmeyen dolandırıcılık kalıpları (scamPatterns.ts).
  'lang.guaranteed_return': 0.5,
  'lang.job_fee': 0.5,
  'lang.money_mule': 0.6,
  'lang.gift_card_favor': 0.5,
  'lang.stranded_friend': 0.45,
  'lang.viewing_deposit': 0.35,
  'lang.return_transfer': 0.45,
  'lang.archive_invoice': 0.35,
  'lang.bank_change': 0.35, // yeni IBAN'a ödeme isteği; meşru olabilir ama telefonla doğrulanmalı
  'lang.account_lure': 0.35, // sorun bahanesi + giriş/bilgi isteği + bağlantı; tek başına "şüpheli"
  'sender.invalid_domain': 0.4,
  'sender.throwaway_host': 0.35,
  'sender.generated_domain': 0.4,
  'domain.raw_cloud_host': 0.3,
  'official_source.callback': 0.5, // sahte fatura + kurumla uyuşmayan gönderen + aranacak numara
  'official_source.phone': 0.4, // banka adına itiraz/yaptırım + bankanın olmayan numara
  'sensitive.credentials': 0.6,
  'sensitive.card': 0.6,
  'sensitive.tckn': 0.55,
  'sensitive.iban': 0.45,
  'sensitive.otp': 0.6,
  'sensitive.crypto_seed': 0.75, // seed phrase / kurtarma ifadesi talebi — hiçbir gerçek kurum bunu istemez
  'lang.urgency': 0.2, // alone it must not flag benign 'acil toplanti' messages as suspicious
  'lang.callback': 0.28, // telefonla arama yönlendirmesi (vishing); gerçek banka '444 ...' bilgilendirmesi de tetiklenebilir → tek başına 30'un altında
  // Borç/icra/ceza bağlamında arama yönlendirmesi: HGS/kargo/vergi "birikmiş
  // borç — arayın" vishing ailesinin tipik biçimi; tehdit içermeyen kibar
  // varyantları da kapsar. Gerçek '444' bilgilendirmeleri de bu dilde yazar;
  // bu yüzden sinyal Yüksek bandına taşmaz (0.32).
  'lang.callback_debt': 0.32,
  'lang.threat': 0.35,
  'lang.too_good': 0.28, // 'hediye', 'ücretsiz' tek başına Şüpheli üretmemeli
  // F9: mesajlaşma/kazanç dolandırıcılığı ailesi — hepsi istek bağlamı ister,
  // meşru duyurularda tetiklenmemeli (bkz. tests/qa_text.test.ts).
  'lang.job_scam': 0.45, // evden çalışma / günlük X TL kazanç / kayıt ücreti / ön ödeme
  'lang.investment_scam': 0.5, // garantili getiri / %X kazanç / yatırım fırsatı / kripto sinyal grubu
  // Bağlantısız finans dolandırıcılığı (lib/analyzers/financeFraud.ts). İlk ikisini
  // hiçbir kurum hiçbir gerekçeyle istemez; tek başına Yüksek banda çıkar.
  'lang.safe_account': 0.75, // parayı 'güvenli hesaba' taşıma isteği
  'lang.officer_valuables': 0.75, // savcı/polis adına altın, nakit ya da birikim isteme
  'lang.sextortion': 0.75, // görüntü/hesap ele geçirme iddiası + para isteği ya da yayma tehdidi
  'lang.remote_access': 0.6, // para/banka gerekçesiyle AnyDesk vb. kurdurma, ekran paylaştırma
  'lang.advance_fee': 0.55, // iade, kazanç ya da kredi için önce harç/vergi/masraf isteme
  'lang.gift_card': 0.5, // hediye kartı / kazı kodu talebi (CEO dolandırıcılığı)
  'lang.urgent_money': 0.45, // acil para / IBAN'a gönder / havale yap + aciliyet
  // Kimlik/aile/otorite (veya kurum) taklidi + açık para/kod/IBAN talebi
  // birleşimi: linksiz dolandırıcılıkta birden fazla güçlü işaret bir arada
  // (aile/yetkili taklidi + acil transfer, ya da kod isteme + kurum adı).
  // Meşru para bildirimleri (geçmiş kip, talep yok) tetiklemez.
  'intent.money_transfer': 0.7,
  'lang.authority_pretext': 0.35, // üst konum taklidi + ulaşılamama bahanesi; yalnızca para/kart/kod istek bağlamıyla (pressure grubu)
  'lang.payment_request': 0.35, // small fee to release a package / prize
  'lang.otp_delivery': 0, // code/password DELIVERY context (no weight): informational notice, not a red flag
  'lang.awareness_context': 0, // uyarı/farkındalık metni işareti (puan etkisiz; dil/hassas veri sinyalleri zaten ×0.3 zayıflatılır)
  'lang.awareness_example': 0, // sahte adrese atıf işareti (puan etkisiz; eylem kartı/özet tonunu yumuşatır)
  'metadata.edited': 0.2,
  // F3: sıfır genişlikli karakter arındırması — filtre atlatma girişimi işareti
  // (scoring.ts'de açık grup eşlemesi yok; varsayılan 'infrastructure' grubu).
  'text.invisible_chars': 0.3,
  // Latin sözcüğün içinde Kiril/Yunan harfi ('şifrе'): yalnız filtre atlatmak için
  // yapılır, yine de tek başına Şüpheli bandı üretmez.
  'text.lookalike_letters': 0.25,
  'text.rtlo': 0.5, // RTLO (U+202E): metin okunuşunu tersine çevirme saldırısı
  // Login/card fields alone are weak evidence (every real login page has them); their real
  // strength comes through intent.credential_harvest when brand impersonation is also present.
  'page.password_field': 0.15,
  'page.card_fields': 0.3,
  'page.tckn_field': 0.25,
  'page.external_form_action': 0.45,
  'page.brand_title_mismatch': 0.55,
  'page.meta_refresh': 0.2,
  'page.obfuscated_js': 0.25,
  // F9(a): wa.me / t.me / telegram.me vb. mesajlaşma bağlantısı (infrastructure grubu;
  // iş/yatırım/kazanç dil sinyalleriyle birleşince birlikte değerlendirilir).
  'domain.messenger_link': 0.3,
  // AI teyit kuralı bilgi sinyali: kural motoru kanıtı zayıf/yokken AI katkısı
  // sınırlandığında rapora eklenen weight-0 işaret (bkz. lib/pipeline.ts).
  'ai.uncorroborated': 0,
  // QA2 (1d): yasal ticari ileti (İYS) ret satırı — bilgi sinyali, puana etki
  // etmez; dolandırıcılar da bu satırı kopyalayabilir (bkz. lib/analyzers/text.ts).
  'lang.commercial_footer': 0,
  // Gönderici taklidi (spoofing) sinyalleri — lib/analyzers/sender.ts (yalnızca
  // yapıştırılan metinde e-posta başlık satırları varsa üretilir).
  'sender.display_name_mismatch': 0.6, // görünen ad marka iddia ediyor, alan adı resmi değil
  'sender.reply_to_mismatch': 0.45, // Reply-To/Return-Path farklı (özellikle ücretsiz posta) alan adına gidiyor
  'sender.free_mail_brand': 0.5, // marka adına yazılmış görünen mesaj ücretsiz posta adresinden geliyor
};

export const AI_WEIGHT_CAP = 0.35;
// AI teyit kuralı: kural motoru kanıtı zayıf/yokken (AI'sız sinyallerle hesaplanan
// kural riski Şüpheli eşiğinin altındayken) AI grubunun üst sınırı. Sıradan,
// zararsız bilgilendirme mailleri yalnızca AI şüphesiyle Şüpheli banda taşınamaz
// (kural 0 + AI → en fazla 20, Düşük); kural motoru kendi başına Şüpheliye
// ulaşıyorsa AI_WEIGHT_CAP aynen geçerlidir (bkz. lib/scoring.ts).
export const AI_UNCORROBORATED_CAP = 0.2;

// Zayıf kimlik bilgisi ifadesi: sensitive.credentials yalnızca genel
// 'giriş/oturum/login bilgisi' veya 'kullanıcı adı' kalıbından tetiklendiğinde,
// metnin tamamında açık gizli bilgi sözcüğü (şifre/parola/pin/cvv/kod/otp vb.)
// ve URL/alan adı yoksa bu ağırlık kullanılır (bkz. lib/analyzers/text.ts).
export const CREDENTIALS_WEAK_WEIGHT = 0.25;
// 'IBAN' ya da 'ceza' sözcüğü geçiyor ama alıcıdan bir şey istenmiyor / ona
// yöneltilmiyor: tek başına Şüpheli bandı üretmez.
export const REWARD_REQUEST_WEIGHT = 0.35; // ödül vaadi + para/bilgi isteği
export const IBAN_MENTION_WEIGHT = 0.2;
export const THREAT_MENTION_WEIGHT = 0.2;

// Uzaktan erişim uygulaması isteniyor ama para/banka konusu yok (ör. şirket içi BT
// desteği): tek başına Şüpheli bandı üretmez.
export const REMOTE_ACCESS_WEAK_WEIGHT = 0.25;
// Sahte fatura kalıbı var ama gönderen bilinmiyor ya da kurum adı kullanmıyor.
export const CALLBACK_WEAK_WEIGHT = 0.35;
export const OFFICIAL_DOMAIN_FACTOR = 0.5; // all inputs resolve to official domains → score × factor

// Kriz 2 (güvenilir platform istismarı): alan adı güveni ile içerik riski iki
// ayrı bileşen olarak hesaplanır ve raporda ayrı gösterilir. true iken nihai
// skor = max(eski kural skoru, içerik riski) — temiz alan adı içerik riskini
// düşüremez. Arayüzdeki 'Alan adı / içerik ayrımı' anahtarı yalnızca sunumu
// değiştirir (eski tek-skor görünümü); sunucu hesabı bu sabitle açılır.
export const TRUST_SPLIT = true;

// Kriz 1: kendi demo alanımız — bu hostlar kullanıcı-içeriği barındırma sinyali
// ALMAZ (yanlış 'şüpheli' başlangıç olmasın) ama resmi de SAYILMAZ.
// localhost SSRF koruması tarafından zaten engellenir; demo canlıda (vercel) çalışır.
export const OWN_HOSTS: readonly string[] = [
  'baitlens.vercel.app',
  'oltadedektifi.vercel.app',
  'localhost',
];

export function isOwnHost(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase().replace(/\.+$/, '');
  if (!clean) return false;
  return OWN_HOSTS.some(
    (own) => clean === own || clean.endsWith(`.${own}`)
  );
}

export interface Thresholds {
  suspicious: number; // >= this → suspicious
  high: number; // >= this → high
}

export const DEFAULT_THRESHOLDS: Thresholds = { suspicious: 30, high: 70 };

export const LIMITS = {
  totalBudgetMs: 50000, // tek analiz için global son tarih (tüm ağ aşamalarının toplam üst sınırı)
  minStageBudgetMs: 1500, // kalan süre bundan azsa sonraki ağ aşaması atlanır
  dnsLookupTimeoutMs: 1500, // SSRF denetimindeki tekil DNS çözümlemesi için zaman aşımı
  redirectMaxHops: 5,
  redirectTimeoutMs: 3000,
  rdapTimeoutMs: 2500,
  usomTimeoutMs: 3000,
  aiTimeoutMs: 22000,
  // Kriz 3: AI aşaması başlamadan kalan global bütçe bundan azsa AI hiç
  // çağrılmaz ve 'timeout' yedeği verilir (en kötü durumda Vercel 60 sn
  // sınırı aşılamaz; QA Q13).
  aiMinRemainingMs: 3000,
  maxTextChars: 50000, // F8: kural motoru metnin tamamında çalışır (üst sınır 50.000 karakter)
  aiTextHeadChars: 5000, // F8: yalnızca Gemini'ye giden metin baştan bu kadar
  aiTextTailChars: 3000, // F8: ... ve sondan bu kadar karakter içerir
  maxImageBytes: 4 * 1024 * 1024,
  pageFetchTimeoutMs: 4000,
  pageMaxBytes: 300000,
  crtTimeoutMs: 3000,
  batchMaxItems: 50, // P-K9: toplu analiz öğe sınırı (JSON/satır/CSV modlarında ortak)
};

export interface FeatureFlags {
  aiEnabled: boolean;
  followRedirects: boolean;
  domainAgeLookup: boolean;
  usomLookup: boolean;
  pageInspection: boolean;
  certLookup: boolean;
}

export const DEFAULT_FLAGS: FeatureFlags = {
  aiEnabled: false,
  followRedirects: false,
  domainAgeLookup: true,
  usomLookup: true,
  pageInspection: true,
  certLookup: true,
};

export function weightOf(id: string): number {
  return WEIGHTS[id] ?? 0.2;
}

// Include JSON and Base64 overhead below the deployment's default 4.5 MB limit.
export const MAX_BODY_BYTES = 4_400_000;
