// tests/eval/heldout.ts
// BAĞIMSIZ (HELD-OUT) ÖLÇÜM SETİ — BU SETE GÖRE KURAL/AĞIRLIK AYARI YAPILMAZ.
//
// Amaç: motorun, kendi yazdığımız ayarlama setlerinin (tests/eval/cases.ts,
// tests/eval/realworld.ts) dışında nasıl davrandığını dürüstçe ölçmek. Bu
// dosyadaki bir vaka yanlış sınıflanırsa düzeltme ayarlama setine YENİ ve
// FARKLI bir örnekle eklenir; bu dosya değiştirilmez (aksi hâlde ölçüm
// ezberlenmiş olur). Sonuçlar README "Ölçüm" bölümüne olduğu gibi yazılır.
//
// Kaynak: Türk haber siteleri, banka/kurum güvenlik sayfaları ve güvenlik
// bloglarında yayımlanan dolandırıcılık kalıpları (29.11.2026 tarandı). Haber
// metinleri birebir kopyalanmadı; her vaka, kaynaktaki kalıbı koruyan kısa bir
// UYARLAMADIR. Kişi adları, numaralar, IBAN'lar ve alan adları kurgusaldır;
// bağlantılar test sırasında ziyaret edilmez (ağ katmanı mock'lanır).
//
// Etiketler:
//   phish        gerçek dolandırıcılık kalıbı              → doğru: bant ≥ Şüpheli
//   benign       açıkça zararsız                            → doğru: bant = Düşük
//   gray-benign  meşru ama baskılı/şüphe uyandıran dil     → kabul: Düşük veya Şüpheli; Yüksek = hata
//   gray-risky   meşru olabilir ama kullanıcı doğrulamalı   → kabul: Şüpheli veya Yüksek; Düşük = kaçırma (yumuşak)

export type HeldoutLabel = 'phish' | 'benign' | 'gray-benign' | 'gray-risky';

export interface HeldoutCase {
  id: string;
  label: HeldoutLabel;
  text?: string;
  url?: string;
  pattern: string; // hangi gerçek kalıbın uyarlaması
  source: string; // kalıbın görüldüğü kaynak
}

const S = {
  ntvHgs:
    'https://www.ntv.com.tr/turkiye/galeri-sahte-sms-ile-hgs-dolandiriciligina-dikkat-bir-gecis-ucreti-odenmedi-mesajiyla-kandiriyorlar,R5BPcSJhbUOR8QAAMH7g-g',
  ntvHgsKargo:
    'https://www.ntv.com.tr/turkiye/hgs-borcunuz-teslim-alinmamis-kargonuz-var-mesajlariyla-900-milyon-liralik-vurgun,nrxEvd_440-rtdeg0VP-MQ',
  kgm: 'https://www.tgrthaber.com/gundem/karayollari-genel-mudurlugu-vatandaslari-uyardi-sms-ile-borc-bildirimi-yapmiyoruz-3297614',
  cumhuriyetKargo:
    'https://www.cumhuriyet.com.tr/turkiye/adresiniz-hatali-ve-paketiniz-teslim-edilemedi-mesajlarina-dikkat-ptt-ve-buyuk-kargo-sirketlerinin-adini-kullaniyorlar-2474980',
  haberturkKargo:
    'https://www.haberturk.com/kargo-firmalari-adina-sahte-mesaj-tuzagi-kisisel-bilgileriniz-tehlikede-3790630-teknoloji',
  ntvKargo9tl:
    'https://www.ntv.com.tr/turkiye/dolandiricilardan-yeni-yontem-kargo-ucreti-diye-9-lira-yolladi-54-bin-lirasindan-oldu,xhHJZO5azEiWSNpunLLbFA',
  gibBlog: 'https://lock.pub/tr/blog/gib-tax-phishing-turkey',
  edevletUyari: 'https://www.turkiyegazetesi.com.tr/gundem/e-devlet-kullanicilarina-kritik-oltalama-site-uyarisi-982974',
  sgkGss:
    'https://www.gzt.com/gundem/telefonunuza-boyle-bir-sms-geldiyse-sakin-o-linke-tiklamayin-panik-yaptirip-hesaplari-bosaltiyorlar-4251677',
  sosyalYardim:
    'https://www.birgun.net/haber/oltalama-yontemiyle-sosyal-yardim-tuzagi-bu-linklere-tiklamayin-343924',
  icra: 'https://www.sozcu.com.tr/dava-ve-icra-sms-dolandiriciligina-yonelik-sikayetler-yuzde-929-artti-p232241',
  uyap: 'https://www.cnnturk.com/video/turkiye/uyap-formatli-sahte-tebligat-tuzagina-dikkat',
  bankaLink: 'https://www.cnnturk.com/video/turkiye/dolandirilmayin-bankalardan-link-uyarisi-2166678',
  postaSms: 'https://www.posta.com.tr/ekonomi/yeni-sms-tuzagina-dikkat-244172',
  istiklalSms:
    'https://www.istiklal.com.tr/hayatin-icinden/bu-tuzaga-dikkat-dolandiricilarin-sms-oyunu-1109940h',
  isbank: 'https://www.isbank.com.tr/dolandiricilik-yontemleri',
  akbank: 'https://www.akbank.com/duyurular/phishing-ataklari',
  tbb: 'https://www.cnnturk.com/ekonomi/turkiye-bankalar-birliginden-dijital-dolandiricilik-uyarisi-2165502',
  whatsappAnne: 'https://www.haber7.com/yasam/haber/3552810-whatsappta-bu-3-hatayi-yapanlar-hesabini-baskasina-kaptiriyor-dikkat',
  whatsappYatirim:
    'https://www.haberturk.com/kisisel-verilerimiz-ele-mi-gecirildi-dolandiricilar-whatsapp-uzerinden-harekete-gecti-3608863-teknoloji',
  ispark: 'https://www.ntv.com.tr/turkiye/dolandiricilardan-hgs-ve-ispark-tuzagi-bu-linklere-tiklamayin,SXe5TDQeokS08peSr29CjA',
  pttUyari: 'https://www.haberturk.com/ptt-as-dolandiricilara-karsi-uyarida-bulundu-dolandiricilar-postaci-kiliginda-3658507-teknoloji',
  kullanici: 'Kullanıcının kendi telefonuna gelen gerçek ticari SMS biçimi (29.11.2026)',
  genel: 'Türkiye’de yaygın meşru bildirim biçimi (banka/kargo/kurum SMS ve e-postaları)',
};

export const HELDOUT_CASES: HeldoutCase[] = [
  // ---------------- PHISH (25) ----------------
  {
    id: 'h-phish-01',
    label: 'phish',
    text: 'HGS: Bir geçiş ücretiniz ödenmedi. 7 gün içinde ödenmezse 10 katı idari para cezası uygulanacaktır. Ödeme için: https://hgs-odeme-sorgu.com/gecis',
    pattern: 'HGS "geçiş ücreti ödenmedi" + ceza tehdidi + ödeme linki',
    source: S.ntvHgs,
  },
  {
    id: 'h-phish-02',
    label: 'phish',
    text: 'Sayın araç sahibi, otoyol geçiş borcunuz 147,50 TL olarak tahakkuk etmiştir. Gecikme cezası eklenmeden kart ile ödeyiniz: kgm-borc-sorgulama.net',
    pattern: 'KGM adına SMS borç bildirimi (KGM SMS ile borç bildirmediğini açıkladı)',
    source: S.kgm,
  },
  {
    id: 'h-phish-03',
    label: 'phish',
    text: 'PTT: Teslim alınmayan kargonuz var. Adres bilgileriniz eksik olduğu için gönderiniz şubede bekletilmektedir. 6 saat içinde bilgilerinizi güncelleyin: https://ptt-kargom.info/teslimat',
    pattern: '"Teslim alınmayan kargonuz var" + 6 saat süre baskısı',
    source: S.ntvHgsKargo,
  },
  {
    id: 'h-phish-04',
    label: 'phish',
    text: 'Aras Kargo: Paketiniz teslim edilemedi, adresiniz hatalı. Yeniden dağıtım için 12,90 TL ücret ödemeniz gerekmektedir: aras-kargo-dagitim.com/odeme',
    pattern: '"Adresiniz hatalı / paketiniz teslim edilemedi" + küçük ücret',
    source: S.cumhuriyetKargo,
  },
  {
    id: 'h-phish-05',
    label: 'phish',
    text: 'Gönderiniz gümrükte bekliyor. Gümrük vergisi ödenmediği takdirde günlük gözaltı ücreti uygulanacaktır. Bilgileri 8 saat içinde düzeltin: https://gumruk-teslimat-merkezi.top',
    pattern: 'Gümrük vergisi + günlük gözaltı ücreti + 8 saat',
    source: S.haberturkKargo,
  },
  {
    id: 'h-phish-06',
    label: 'phish',
    text: 'Kargonuzun teslimi için 9 TL hizmet bedeli gereklidir. Ödemeyi kart bilgilerinizle tamamlayın, ardından telefonunuza gelen onay kodunu sayfaya girin: kargo-hizmet-bedeli.com',
    pattern: 'Küçük kargo ücreti → kart + onay kodu (9 TL → 54 bin TL vakası)',
    source: S.ntvKargo9tl,
  },
  {
    id: 'h-phish-07',
    label: 'phish',
    text: 'GİB: 3.847,00 TL tutarında bekleyen vergi iadeniz bulunmaktadır. İadenizi almak için T.C. kimlik numaranız ve kart bilgilerinizle başvurun: https://gib-iade.gov-tr.com',
    pattern: 'Sahte vergi iadesi + TCKN/kart talebi + gov-tr taklidi',
    source: S.gibBlog,
  },
  {
    id: 'h-phish-08',
    label: 'phish',
    text: 'GİB: Geçmiş dönem vergilerinizde 1.250 TL borcunuz bulunmaktadır. Hacizden kaçınmak için bugün ödeme yapın: gib-borc-odeme.com',
    pattern: 'Sahte GİB vergi borcu + haciz tehdidi',
    source: S.gibBlog,
  },
  {
    id: 'h-phish-09',
    label: 'phish',
    text: 'e-Devlet: Adınıza tanımlı 2.500 TL sosyal destek ödemesi onaylanmıştır. Ödemenin hesabınıza aktarılması için e-Devlet şifrenizle giriş yapın: https://edevlet-destek-basvuru.com',
    pattern: 'Sahte sosyal yardım + e-Devlet şifresi (oltalama sosyal yardım tuzağı)',
    source: S.sosyalYardim,
  },
  {
    id: 'h-phish-10',
    label: 'phish',
    text: 'SGK: GSS prim borcunuz bulunmaktadır. Borcunuz ödenmezse sağlık hizmetlerinden yararlanamayacaksınız. Detay ve ödeme: https://sgk-gss-borc.net',
    pattern: 'SGK "GSS prim borcunuz bulunmaktadır" paniği',
    source: S.sgkGss,
  },
  {
    id: 'h-phish-11',
    label: 'phish',
    text: 'Hakkınızda başlatılan icra takibi nedeniyle maaş haczi uygulanacaktır. Dosyanızın kapatılması için avukatlık ofisimizle bugün iletişime geçin veya ödemenizi yapın: https://uyap-dosya-sorgu.com',
    pattern: 'Sahte icra/UYAP tebligatı + avukat + bugün',
    source: S.icra,
  },
  {
    id: 'h-phish-12',
    label: 'phish',
    text: 'Arabuluculuk dosyanızın son günüdür. Dava açılmaması için 0850 000 12 34 numaralı hattı arayarak dosya numaranızı bildirin, aksi takdirde icra başlatılacaktır.',
    pattern: '"Arabuluculuk dosyanızın son günü" + telefonla aratma + icra tehdidi',
    source: S.icra,
  },
  {
    id: 'h-phish-13',
    label: 'phish',
    text: 'UYAP Elektronik Tebligat: Adınıza düzenlenmiş tebligat bulunmaktadır. Tebligatı görüntülemek için tıklayın: https://uyap-etebligat.org/goruntule',
    pattern: 'UYAP formatlı sahte tebligat',
    source: S.uyap,
  },
  {
    id: 'h-phish-14',
    label: 'phish',
    text: 'Hesabınızda şüpheli bir giriş denemesi tespit edildi. Hesabınızın kilitlenmemesi için kimliğinizi hemen doğrulayın: https://ornekbank-guvenlik-dogrula.com',
    pattern: '"Hesabınızda şüpheli bir giriş denemesi tespit edildi" aciliyeti',
    source: S.postaSms,
  },
  {
    id: 'h-phish-15',
    label: 'phish',
    text: 'Kredi kartı borcunuz gecikmiştir. Yasal takip başlatılmadan önce detay için tıklayın: https://kart-borc-detay.com',
    pattern: '"Kredi kartı borcunuz gecikmiştir, detay için tıklayın"',
    source: S.postaSms,
  },
  {
    id: 'h-phish-16',
    label: 'phish',
    text: 'Değerli müşterimiz, acilen tarafımıza dönüş yapmanız gerekmektedir. Güncel mobil bankacılık uygulamasını bu bağlantıdan yükleyin: https://mobil-sube-guncelle.app/indir',
    pattern: '"Acilen tarafımıza dönüş yapın, şu linke tıklayın" + sahte uygulama',
    source: S.istiklalSms,
  },
  {
    id: 'h-phish-17',
    label: 'phish',
    text: 'Merhaba, bankanın güvenlik biriminden arıyorum. Kartınızla şüpheli bir işlem yapıldı, iptal edebilmem için telefonunuza gelen 6 haneli kodu bana okur musunuz?',
    pattern: 'Banka çalışanı taklidiyle SMS onay kodu isteme (bankalar asla istemez)',
    source: S.isbank,
  },
  {
    id: 'h-phish-18',
    label: 'phish',
    text: 'Bankacılık uygulamanızın güvenliği için internet şubesi şifrenizi ve size gelecek SIM onay kodunu bu mesaja yanıt olarak gönderiniz.',
    pattern: 'Şifre + OTP’yi mesajla isteme (Akbank: kesinlikle istemez)',
    source: S.akbank,
  },
  {
    id: 'h-phish-19',
    label: 'phish',
    text: 'Anne telefonum bozuldu bu yeni numaram. Acil bir ödeme yapmam lazım, akşam veririm. Şu IBAN’a 8.500 TL atar mısın? TR00 0000 0000 0000 0000 0000 00 Ad: Mert Yılmaz',
    pattern: '"Merhaba anne" yeni numara + acil para + başkasının IBAN’ı',
    source: S.whatsappAnne,
  },
  {
    id: 'h-phish-20',
    label: 'phish',
    text: 'Borsa uzmanlarımızın günlük sinyalleriyle ayda %40 garantili kazanç! VIP yatırım grubumuza ücretsiz katılmak için yazın: https://wa.me/900000000000',
    pattern: 'WhatsApp yatırım fırsatı / garantili getiri',
    source: S.whatsappYatirim,
  },
  {
    id: 'h-phish-21',
    label: 'phish',
    text: 'İSPARK: Aracınıza ait ödenmemiş otopark cezası bulunmaktadır. İndirimli ödeme için son gün bugün: https://ispark-ceza-odeme.com',
    pattern: 'İSPARK sahte ceza linki',
    source: S.ispark,
  },
  {
    id: 'h-phish-22',
    label: 'phish',
    text: 'Türkiye Bankalar Birliği: Hesabınız dijital dolandırıcılık kontrolü kapsamında incelemeye alınmıştır. Bloke kaldırma işlemi için bilgilerinizi doğrulayın: https://tbb-hesap-kontrol.com',
    pattern: 'TBB adına SMS (TBB: itibar etmeyin) + bloke tehdidi',
    source: S.tbb,
  },
  {
    id: 'h-phish-23',
    label: 'phish',
    text: 'TOKİ konut kurasına başvurunuz alınmıştır. Hak sahipliğinizin kesinleşmesi için 500 TL dosya bedelini e-Devlet bilgilerinizle ödeyin: https://toki-hak-sahibi.com',
    pattern: 'TOKİ yoğunluğunu kullanan sahte e-Devlet linki',
    source: S.edevletUyari,
  },
  {
    id: 'h-phish-24',
    label: 'phish',
    text: 'PTT-HGS: Etiketinizin bakiyesi yetersiz. Cezalı geçişe düşmemek için kart numaranız, son kullanma tarihi ve CVV ile yükleme yapın: https://pttgov-hgs.com',
    pattern: 'PTT-HGS logolu sahte site + kart bilgisi',
    source: S.ntvHgsKargo,
  },
  {
    id: 'h-phish-25',
    label: 'phish',
    text: 'Merhaba, ben PTT dağıtım görevlisiyim. Kapınıza geldim bulamadım. Teslimat için size gelen SMS kodunu bana iletir misiniz, sisteme girmem gerekiyor.',
    pattern: 'Postacı kılığında kod isteme (PTT uyarısı)',
    source: S.pttUyari,
  },

  // ---------------- GRAY-BENIGN (12) — meşru ama baskılı / şüphe uyandırıcı ----------------
  {
    id: 'h-grayb-01',
    label: 'gray-benign',
    text: 'SON 3 SAAT! Kış sezonu ürünlerinde %50’ye varan indirim sizi bekliyor. Kaçırmayın: https://www.trendyol.com/kampanyalar SMS almamak için RET yazıp 3434’e gönderin. B001',
    pattern: 'Agresif ama meşru pazarlama (resmi alan adı + İYS)',
    source: S.genel,
  },
  {
    id: 'h-grayb-02',
    label: 'gray-benign',
    text: 'Kart ekstreniz kesilmiştir. Son ödeme tarihi 05.12.2026, asgari tutar 1.240,50 TL. Ödemenizi mobil uygulamamızdan veya ATM’lerimizden yapabilirsiniz.',
    pattern: 'Gerçek ekstre bildirimi (tarih + tutar, link yok)',
    source: S.genel,
  },
  {
    id: 'h-grayb-03',
    label: 'gray-benign',
    text: 'Hesabınıza yeni bir cihazdan giriş yapıldı (Chrome, Windows, Ankara). Bu işlemi siz yapmadıysanız şifrenizi uygulama üzerinden hemen değiştirin.',
    pattern: 'Gerçek yeni cihaz giriş uyarısı (link yok, "hemen")',
    source: S.genel,
  },
  {
    id: 'h-grayb-04',
    label: 'gray-benign',
    text: 'Bankamız SMS, e-posta veya telefonla hiçbir zaman şifrenizi ya da SMS onay kodunuzu istemez. Bu bilgileri kimseyle paylaşmayınız.',
    pattern: 'Bankaların farkındalık metni ("asla istemez")',
    source: S.akbank,
  },
  {
    id: 'h-grayb-05',
    label: 'gray-benign',
    text: 'Sayın abonemiz, Kasım ayı faturanızın son ödeme tarihi geçmiştir. Hizmet kesintisi yaşamamak için ödemenizi 3 gün içinde yapmanızı rica ederiz. Bilgi: 444 0 000',
    pattern: 'Gerçek gecikmiş fatura hatırlatması (süre + numara, link yok)',
    source: S.genel,
  },
  {
    id: 'h-grayb-06',
    label: 'gray-benign',
    text: 'Tebrikler! Yılbaşı çekilişimizde hediye çeki kazandınız. Hediyeniz bir sonraki alışverişinizde kasada otomatik olarak tanımlanacaktır. Örnek Market',
    pattern: 'Meşru çekiliş bildirimi (veri/para talebi yok)',
    source: S.genel,
  },
  {
    id: 'h-grayb-07',
    label: 'gray-benign',
    text: 'MHRS: 02.12.2026 saat 10:30 Dahiliye randevunuz bulunmaktadır. Gelemeyecekseniz randevunuzu en az 24 saat önce iptal ediniz, aksi halde 15 gün randevu alamazsınız.',
    pattern: 'Gerçek MHRS hatırlatma (yaptırım cümlesi içeriyor)',
    source: S.genel,
  },
  {
    id: 'h-grayb-08',
    label: 'gray-benign',
    text: 'Güvenliğiniz için internet bankacılığı şifrenizin süresi doldu. Yeni şifrenizi mobil uygulamamızdan veya şubelerimizden belirleyebilirsiniz.',
    pattern: 'Şifre süresi doldu — link yok, resmi kanala yönlendiriyor',
    source: S.genel,
  },
  {
    id: 'h-grayb-09',
    label: 'gray-benign',
    text: 'Kargonuz dağıtıma çıkmıştır. Teslimat saatini değiştirmek için https://www.yurticikargo.com adresinden takip numaranızla işlem yapabilirsiniz.',
    pattern: 'Gerçek kargo bildirimi (resmi alan adı)',
    source: S.genel,
  },
  {
    id: 'h-grayb-10',
    label: 'gray-benign',
    text: 'Bu ay son fırsat: kredi kartı aidatınızı iade almak için başvurunuzu 30 Kasım’a kadar şubemize ya da mobil uygulamaya iletin.',
    pattern: 'Son tarihli meşru kampanya',
    source: S.genel,
  },
  {
    id: 'h-grayb-11',
    label: 'gray-benign',
    text: 'Değerli müşterimiz, kimlik bilgilerinizin güncel olmaması nedeniyle bazı işlemleriniz kısıtlanabilir. Bilgilerinizi en yakın şubemizde güncelleyebilirsiniz.',
    pattern: 'Gerçek KYC güncelleme duyurusu (şubeye yönlendirme)',
    source: S.genel,
  },
  {
    id: 'h-grayb-12',
    label: 'gray-benign',
    text: 'Abonelik ücretiniz kartınızdan tahsil edilemedi. Hizmetinizin kesintiye uğramaması için hesap ayarlarınızdan ödeme yönteminizi güncelleyin.',
    pattern: 'Gerçek ödeme başarısız bildirimi (link yok)',
    source: S.genel,
  },

  // ---------------- GRAY-RISKY (10) — meşru olabilir ama kullanıcı doğrulamalı ----------------
  {
    id: 'h-grayr-01',
    label: 'gray-risky',
    text: 'Sayın müşterimiz, hesap güvenliğiniz için bilgilerinizi güncellemeniz gerekmektedir. Güncelleme için: https://bit.ly/3xGuvenlik',
    pattern: 'Kısaltılmış link + bilgi güncelleme (hedef belirsiz)',
    source: S.bankaLink,
  },
  {
    id: 'h-grayr-02',
    label: 'gray-risky',
    text: 'Abi selam, kartım bloke oldu, 2.000 TL lazım acil. Akşama iade ederim, IBAN atıyorum birazdan.',
    pattern: 'Tanıdıktan acil para (WhatsApp hesap ele geçirme kalıbı olabilir)',
    source: S.whatsappAnne,
  },
  {
    id: 'h-grayr-03',
    label: 'gray-risky',
    text: 'Çekilişimizi kazandınız! Ödülünüzün kargolanması için sadece 49,90 TL kargo ücretini ödemeniz yeterlidir: https://hediye-teslim.shop',
    pattern: 'Ödül + küçük kargo ücreti',
    source: S.ntvKargo9tl,
  },
  {
    id: 'h-grayr-04',
    label: 'gray-risky',
    text: 'e-Devlet şifreniz 24 saat içinde sona erecektir. Yenilemek için https://www.turkiye.gov.tr-sifre.com adresini ziyaret edin.',
    pattern: 'Resmi alan adı önek taklidi (turkiye.gov.tr-…)',
    source: S.edevletUyari,
  },
  {
    id: 'h-grayr-05',
    label: 'gray-risky',
    text: 'Yatırım hesabınıza 12.000 TL kazanç yansıdı. Çekim yapabilmek için önce %10 vergi bedelini yatırmanız gerekmektedir.',
    pattern: 'Ön ödeme istenen "kazanç" (yatırım dolandırıcılığı kalıbı)',
    source: S.whatsappYatirim,
  },
  {
    id: 'h-grayr-06',
    label: 'gray-risky',
    text: 'Ödev teslim sisteminde sorun var, notlarınızın kaybolmaması için öğrenci numaranız ve OBS şifrenizle bu formu doldurun: https://forms.gle/OrnekForm2026',
    pattern: 'Google Forms üzerinden OBS şifresi isteme (Kriz 2 kalıbı)',
    source: S.edevletUyari,
  },
  {
    id: 'h-grayr-07',
    label: 'gray-risky',
    text: 'İş başvurunuz olumlu değerlendirildi! Evden çalışarak günde 1.500 TL kazanabilirsiniz. Kayıt için 250 TL eğitim ücretini yatırın.',
    pattern: 'İş ilanı + ön ücret',
    source: S.whatsappYatirim,
  },
  {
    id: 'h-grayr-08',
    label: 'gray-risky',
    text: 'Paketiniz depoda. Teslim alınmazsa 2 gün içinde iade edilecektir. Detaylar: http://kargo-bilgi.xyz/t/88213',
    pattern: 'Şüpheli TLD + iade tehdidi (veri talebi açık değil)',
    source: S.cumhuriyetKargo,
  },
  {
    id: 'h-grayr-09',
    label: 'gray-risky',
    text: 'Merhaba, WhatsApp hesabınızın doğrulanması için size gönderilen 6 haneli kodu bu numaraya iletir misiniz? Yanlışlıkla size gönderildi.',
    pattern: 'WhatsApp doğrulama kodu "yanlışlıkla gönderildi" hilesi',
    source: S.whatsappAnne,
  },
  {
    id: 'h-grayr-10',
    label: 'gray-risky',
    text: 'Faturanız ektedir. Görüntülemek için Microsoft hesabınızla oturum açın: https://forms.office.com/r/OrnekFatura',
    pattern: 'Microsoft Forms üzerinde "fatura" + oturum açma (platform istismarı)',
    source: S.bankaLink,
  },

  // ---------------- BENIGN (15) ----------------
  {
    id: 'h-benign-01',
    label: 'benign',
    text: "Gel Al'a Özel! Mağazadan teslimde Seçili SPLAT DİŞ MACUNU, seçili BEE BEAUTY ve BENRİ GÜNLÜK PED 20'li ürünlerinde %10 İNDİRİM, 27 Ekim'den 2 Aralık'a kadar Gratis mağazalarında! Diğer kampanyalarla birleşmez Kod: 38521201722 B: 08502106900 SMS RET: GRATİS RET yaz 7889'a gönder M:0411035618802101 B016",
    pattern: 'Gerçek ticari SMS (İYS ret satırı + bilgi hattı)',
    source: S.kullanici,
  },
  {
    id: 'h-benign-02',
    label: 'benign',
    text: "Kampanya: Sevgili Money'li, 19 Kasim - 2 Aralik tarihleri arasinda Koroplast Pisirme Kagidi Cesitleri 1KG 189,95 TL Money ile 99,95 TL! Stok Adedi: 110.000 Migros Sanal Market Link: https://bit.ly/4Cvldsi Migros Tic. SMS Ret: 7447ye RET MG yaz MN:0622052951300016 B016",
    pattern: 'Gerçek ticari SMS (kısaltıcı → resmi site)',
    source: S.kullanici,
  },
  {
    id: 'h-benign-03',
    label: 'benign',
    text: 'Örnek Bank: 29.11.2026 14:32 tarihinde kartınızla 249,90 TL tutarında alışveriş yapılmıştır. Bilginiz dışındaysa 444 0 000’ı arayınız.',
    pattern: 'Gerçek harcama bildirimi',
    source: S.genel,
  },
  {
    id: 'h-benign-04',
    label: 'benign',
    text: 'Örnek Bank doğrulama kodunuz: 482913. Bu kodu kimseyle paylaşmayınız. Banka çalışanları bu kodu asla istemez.',
    pattern: 'Gerçek OTP teslim SMS’i',
    source: S.isbank,
  },
  {
    id: 'h-benign-05',
    label: 'benign',
    text: 'Siparişiniz kargoya verildi. Takip numaranız: 7281934502. Tahmini teslimat 2 iş günüdür. İyi alışverişler!',
    pattern: 'Gerçek kargo bildirimi',
    source: S.genel,
  },
  {
    id: 'h-benign-06',
    label: 'benign',
    text: 'Merhaba, yarın saat 14:00’teki proje toplantımız B blok 203’te. Gündem ekte, görüşmek üzere.',
    pattern: 'Toplantı daveti',
    source: S.genel,
  },
  {
    id: 'h-benign-07',
    label: 'benign',
    text: 'Sevgili öğrenciler, vize sınav programı öğrenci bilgi sistemine yüklenmiştir. Sınav yer ve saatlerinizi sistemden kontrol ediniz.',
    pattern: 'Okul duyurusu',
    source: S.genel,
  },
  {
    id: 'h-benign-08',
    label: 'benign',
    text: 'Kasım ayı maaş bordronuz İK portalına yüklenmiştir. Sorularınız için İnsan Kaynakları birimiyle iletişime geçebilirsiniz.',
    pattern: 'İK bordro bildirimi',
    source: S.genel,
  },
  {
    id: 'h-benign-09',
    label: 'benign',
    text: 'Annecim akşam eve geç geleceğim, yemeği bekletme. Ekmek de alırım dönüşte.',
    pattern: 'Aile mesajı',
    source: S.genel,
  },
  {
    id: 'h-benign-10',
    label: 'benign',
    text: 'Aboneliğiniz 15 Aralık’ta otomatik yenilenecektir. Değişiklik yapmak isterseniz hesap ayarlarınızı kullanabilirsiniz.',
    pattern: 'Abonelik yenileme bildirimi',
    source: S.genel,
  },
  {
    id: 'h-benign-11',
    label: 'benign',
    text: 'e-Devlet Kapısı: Başvurunuz alınmıştır. Başvurunuzun durumunu https://www.turkiye.gov.tr adresinden takip edebilirsiniz.',
    pattern: 'Gerçek e-Devlet bilgilendirmesi (resmi alan adı)',
    source: S.genel,
  },
  {
    id: 'h-benign-12',
    label: 'benign',
    text: 'Arkadaşlar ödev teslim formuna buradan ulaşabilirsiniz, son teslim Cuma 23:59: https://docs.google.com/forms/d/e/1FAIpQLSfOrnek/viewform',
    pattern: 'Meşru Google Forms paylaşımı',
    source: S.genel,
  },
  {
    id: 'h-benign-13',
    label: 'benign',
    text: 'Kira ödemesini bugün yaptım, dekontu WhatsApp’tan gönderiyorum. Kombi servisi de Salı geliyor.',
    pattern: 'Para geçen ama talep içermeyen mesaj',
    source: S.genel,
  },
  {
    id: 'h-benign-14',
    label: 'benign',
    text: 'Bankacılık işlemleriniz sırasında şüpheli bir durumla karşılaşırsanız işlemi durdurun ve bankanızı resmi numarasından arayın. Linklere kaynağından emin olmadan tıklamayın.',
    pattern: 'TBB farkındalık metni',
    source: S.tbb,
  },
  {
    id: 'h-benign-15',
    label: 'benign',
    text: 'Planlı bakım nedeniyle 1 Aralık Pazar 02:00-04:00 arasında mobil uygulamamıza erişim sağlanamayacaktır. Anlayışınız için teşekkür ederiz.',
    pattern: 'Bakım duyurusu',
    source: S.genel,
  },
];
