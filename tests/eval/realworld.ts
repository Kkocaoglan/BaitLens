// tests/eval/realworld.ts
// QA2 (madde 13): denge seti — yanlış alarm ↔ yakalama. AI KAPALI, ağ mock'lu.
// Zararsız set: Türkiye'de gerçekten dolaşan ticari SMS ve kurumsal mail
// biçimleri (İYS ret satırlı kampanyalar, banka/kargo/operatör bilgilendirmeleri,
// OTP teslimleri, meşru platform paylaşımları).
// Oltalama seti: aynı kurum türlerinin sahte versiyonları.
export interface RealworldCase {
  id: string;
  label: 'phish' | 'benign';
  text?: string;
  url?: string;
  note: string;
  // Yönlendirme zinciri mock'u: chain[0] istenen URL ise bu zincir uygulanır.
  chain?: string[];
  finalUrl?: string;
  // Hedef sayfa mock'u (zincir sonunda çekilen sayfa).
  landingVisibleText?: string;
}

const GRATIS =
  "Gel Al'a Özel! Mağazadan teslimde Seçili SPLAT DİŞ MACUNU, seçili BEE BEAUTY ve BENRİ GÜNLÜK PED 20'li ürünlerinde %10 İNDİRİM, 27 Ekim'den 2 Aralık'a kadar Gratis mağazalarında! Diğer kampanyalarla birleşmez Kod: 38521201722 B: 08502106900 SMS RET: GRATİS RET yaz 7889'a gönder M:0411035618802101 B016";
const MIGROS =
  "Kampanya: Sevgili Money'li, 19 Kasim - 2 Aralik tarihleri arasinda Koroplast Pisirme Kagidi Cesitleri 1KG 189,95 TL Money ile 99,95 TL! Stok Adedi: 110.000 Migros Sanal Market Link: https://bit.ly/4Cvldsi Migros Tic. SMS Ret: 7447ye RET MG yaz MN:0622052951300016 B016";

export const REALWORLD_BENIGN: RealworldCase[] = [
  {
    id: 'rw-benign-01',
    label: 'benign',
    text: GRATIS,
    note: 'Gerçek: Gratis mağaza kampanya SMS\'i (İYS ret satırı + bilgi hattı)',
  },
  {
    id: 'rw-benign-02',
    label: 'benign',
    text: MIGROS,
    chain: [
      'https://bit.ly/4Cvldsi',
      'https://run.mlink.com.tr/x',
      'https://m2bf.adj.st/x',
      'https://www.migros.com.tr/koroplast-pisirme-kagidi-1kg?p=MN0622052951300016&utm_source=sms',
    ],
    finalUrl:
      'https://www.migros.com.tr/koroplast-pisirme-kagidi-1kg?p=MN0622052951300016&utm_source=sms',
    landingVisibleText:
      'Koroplast Pişirme Kağıdı Çeşitleri 1KG — Kategori: Dondurulmuş gıda ve temel gıda ürünleri. Migros Sanal Market.',
    note: 'Gerçek: Migros kampanya SMS\'i (bit.ly → migros.com.tr)',
  },
  {
    id: 'rw-benign-03',
    label: 'benign',
    text: 'Merhaba arkadaşlar, ödev teslim formuna aşağıdaki bağlantıdan ulaşabilirsiniz. Son teslim Cuma 23:59. https://docs.google.com/forms/d/e/1FAIpQLSf-ornekForm123/viewform',
    note: 'Gerçek: sınıf ödev formu (Google Forms)',
  },
  {
    id: 'rw-benign-04',
    label: 'benign',
    text: 'Hafta sonu gezisi için katılım formunu doldurur musunuz? https://forms.gle/AbCdEfGh123',
    note: 'Gerçek: kulüp gezisi katılım formu (forms.gle)',
  },
  {
    id: 'rw-benign-05',
    label: 'benign',
    text: 'Kulübümüzün dönem etkinlik takvimini Notion sayfamızda yayımladık: https://ornekkulup.notion.site/Etkinlik-Takvimi-2026',
    note: 'Gerçek: öğrenci kulübü Notion sayfası (*.notion.site)',
  },
  {
    id: 'rw-benign-06',
    label: 'benign',
    text: 'A101: Hafta boyu tüm ürünlere %30 indirim, yarın son gün! Kampanya detayları: https://bit.ly/a101hafta SMS RET: A101 RET yaz 4454e gönder MN:0612050145021023 B016',
    chain: ['https://bit.ly/a101hafta', 'https://www.a101.com.tr/kampanyalar'],
    finalUrl: 'https://www.a101.com.tr/kampanyalar',
    note: 'Gerçek: market kampanya SMS\'i (İYS satırı + kısaltıcı resmi siteye gider)',
  },
  {
    id: 'rw-benign-07',
    label: 'benign',
    text: 'Watsons: Seçili parfüm ve makyaj ürünlerinde ikinci ürüne %50 indirim! Mağazalarımızda geçerli. Detaylar: https://www.watsons.com.tr/kampanya SMS RET: WAT RET yaz 6500e gönder MN:0622000851300021 B016',
    note: 'Gerçek: kozmetik zinciri kampanya SMS\'i',
  },
  {
    id: 'rw-benign-08',
    label: 'benign',
    text: 'Koton: Yeni sezon ürünlerinde seçili parçalarda %40 indirim. Kampanya detayları: https://www.koton.com.tr/kampanyalar',
    note: 'Gerçek: giyim markası kampanya SMS\'i',
  },
  {
    id: 'rw-benign-09',
    label: 'benign',
    text: 'Garanti BBVA: Ekstreniz hazırlandı, mobil uygulamamızdan görüntüleyebilirsiniz.',
    note: 'Gerçek: banka ekstre bilgilendirmesi (bağlantısız)',
  },
  {
    id: 'rw-benign-10',
    label: 'benign',
    text: "Yapı Kredi: Kredi kartınızın son ödeme tarihi 5 Aralık, borcunuz 1.250,00 TL'dir. Ödemeyi mobil uygulamadan yapabilirsiniz.",
    note: 'Gerçek: kart borcu son ödeme hatırlatması',
  },
  {
    id: 'rw-benign-11',
    label: 'benign',
    text: 'Müşteri temsilcimiz sizi asla aramaz, kodunuzu kimseyle paylaşmayın.',
    note: 'Gerçek: banka bilinçlendirme uyarısı (bağlantısız)',
  },
  {
    id: 'rw-benign-12',
    label: 'benign',
    text: 'Trendyol: Doğrulama kodunuz 482913. Kimseyle paylaşmayın.',
    note: 'Gerçek: OTP teslim SMS\'i (bağlantısız)',
  },
  {
    id: 'rw-benign-13',
    label: 'benign',
    text: 'İş Bankası: 3D Secure alışveriş işleminiz için tek kullanımlık şifreniz 719304. Kodu kimseyle paylaşmayınız.',
    note: 'Gerçek: 3D Secure OTP teslim SMS\'i',
  },
  {
    id: 'rw-benign-14',
    label: 'benign',
    text: 'Yurtiçi Kargo: 904812736451 takip numaralı gönderiniz dağıtıma çıktı. Takip: https://www.yurticikargo.com/tr/online-servisler/gonderi-sorgula?code=904812736451',
    note: 'Gerçek: resmi kargo gönderi takip SMS\'i',
  },
  {
    id: 'rw-benign-15',
    label: 'benign',
    text: 'PTT Kargo: KP04829103841 barkod numaralı gönderiniz varış şubesine ulaşmıştır. Durum sorgulama: https://gonderitakip.ptt.gov.tr',
    note: 'Gerçek: resmi PTT bilgilendirmesi',
  },
  {
    id: 'rw-benign-16',
    label: 'benign',
    text: 'Turkcell: Kasım dönemi faturanız 385,00 TL olarak kesilmiştir. Detayları https://www.turkcell.com.tr üzerinden inceleyebilirsiniz.',
    note: 'Gerçek: operatör fatura bilgilendirmesi',
  },
  {
    id: 'rw-benign-17',
    label: 'benign',
    text: 'Vodafone Yanımda: Yeni fatura döneminiz başladı. Fatura detayları uygulamanızda ve https://www.vodafone.com.tr adresinde.',
    note: 'Gerçek: operatör fatura bilgilendirmesi',
  },
  {
    id: 'rw-benign-18',
    label: 'benign',
    text: 'MHRS Randevu Hatırlatma: 30.11.2026 Pazartesi saat 10:20\'de Ankara Şehir Hastanesi Dahiliye Polikliniğinde randevunuz bulunmaktadır.',
    note: 'Gerçek: MHRS randevu hatırlatması (bağlantısız)',
  },
  {
    id: 'rw-benign-19',
    label: 'benign',
    text: 'e-Devlet Kapısı: Adınıza yeni bir adli sicil belgesi oluşturulmuştur. Belgelerinizi https://www.turkiye.gov.tr üzerinden görüntüleyebilirsiniz.',
    note: 'Gerçek: e-Devlet bilgilendirmesi',
  },
  {
    id: 'rw-benign-20',
    label: 'benign',
    text: 'Öğrenci Dekanlığı: Burs başvuruları için son gün yarın! Başvurunuzu henüz tamamlamadıysanız lütfen acele edin.',
    note: 'Gerçek: üniversite duyurusu (bağlantısız)',
  },
  {
    id: 'rw-benign-21',
    label: 'benign',
    text: "Merhaba,\n\nHesabınızın parolası 28.11.2026 21:14 tarihinde değiştirildi. Bu değişikliği siz yaptıysanız bu mesajı dikkate almayın. Siz yapmadıysanız lütfen hemen destek ekibimizle iletişime geçin.\n\nGüvenlik Ekibi",
    note: 'Gerçek: şifre değiştirildi bilgilendirme maili (A06)',
  },
  {
    id: 'rw-benign-22',
    label: 'benign',
    text: 'Merhaba,\n\nKasım dönemine ait faturanız oluşturulmuştur.\n\nMuhasebe kayıtlarımızın güncel tutulabilmesi için fatura bilgilerinizi kontrol etmenizi rica ederiz.\n\nİyi günler.',
    note: 'Gerçek: fatura bilgilendirme maili',
  },
  {
    id: 'rw-benign-23',
    label: 'benign',
    text: 'Sayın Başvuru Sahibi,\n\nBaşvuru süreciniz kapsamında iletilen bilgilerin güncelliğinin kontrol edilmesi gerekmektedir.\n\nİyi çalışmalar.',
    note: 'Gerçek: başvuru süreci bilgilendirme maili',
  },
  {
    id: 'rw-benign-24',
    label: 'benign',
    text: 'Proje toplantı tutanaklarını ve görev paylaşımını bu dokümana ekledim, müsait olunca inceleyip yorum bırakabilirsiniz: https://docs.google.com/document/d/abc',
    note: 'Gerçek: Google Dokümanlar belge paylaşımı',
  },
  {
    id: 'rw-benign-25',
    label: 'benign',
    text: 'Kod incelemesi için örnek Next.js deposunun ilgili sayfasını şurada bulabilirsin: https://github.com/ornek/ornek-depo',
    note: 'Gerçek: GitHub deposu paylaşımı',
  },
  {
    id: 'rw-benign-26',
    label: 'benign',
    text: 'Toplantı sonrası kısa anketi doldurerek görüşlerinizi paylaşabilirsiniz: https://forms.office.com/r/Anket2026',
    note: 'Gerçek: Microsoft Forms anketi',
  },
  {
    id: 'rw-benign-27',
    label: 'benign',
    text: 'Ders notlarını buraya yükledim, sınavdan önce göz atman faydalı olur: https://dersnotlarim.notion.site/Ders-Notlari-2026',
    note: 'Gerçek: Notion ders notu paylaşımı (*.notion.site)',
  },
  {
    id: 'rw-benign-28',
    label: 'benign',
    text: 'Sunum dosyasını buradan indirebilirsiniz: https://www.dropbox.com/s/ornek-sunum.pptx',
    note: 'Gerçek: Dropbox dosya paylaşımı',
  },
  {
    id: 'rw-benign-29',
    label: 'benign',
    text: 'Kira ödemesini bugün yaptım, dekontu gönderiyorum.',
    note: 'Gerçek: bireysel mesaj — kira ödemesi dekontu',
  },
  {
    id: 'rw-benign-30',
    label: 'benign',
    text: 'Belediye Duyurusu: 1 Aralık Salı günü 09.00-13.00 saatleri arasında şebeke bakım çalışması nedeniyle bölgede planlı su kesintisi uygulanacaktır.',
    note: 'Gerçek: belediye bakım duyurusu (bağlantısız)',
  },
  {
    id: 'rw-benign-31',
    label: 'benign',
    text: 'Netflix: Hesabınıza yeni bir cihazdan giriş yapıldı. Bu işlemi siz gerçekleştirmediyseniz https://www.netflix.com/account adresinden oturumları kontrol edebilirsiniz.',
    note: 'Gerçek: Netflix yeni cihaz bildirimi',
  },
  {
    id: 'rw-benign-32',
    label: 'benign',
    text: 'SGK: 4A hizmet dökümünüz güncellenmiştir; sgk.gov.tr üzerinden e-Devlet ile giriş yaparak görüntüleyebilirsiniz.',
    note: 'Gerçek: SGK bilgilendirmesi',
  },
  {
    id: 'rw-benign-33',
    label: 'benign',
    text: 'HGS: Hesabınıza 500,00 TL yükleme başarıyla gerçekleşmiştir. Bakiye sorgulama: https://hgskgm.turkiye.gov.tr',
    note: 'Gerçek: HGS bakiye yükleme bilgilendirmesi',
  },
  {
    id: 'rw-benign-34',
    label: 'benign',
    text: "İnsan Kaynakları: Yıllık izin taleplerinizi 15 Aralık'a kadar portal üzerinden iletebilirsiniz. Talep kılavuzu ektedir.",
    note: 'Gerçek: İK duyuru maili (bağlantısız)',
  },
  {
    id: 'rw-benign-35',
    label: 'benign',
    text: 'Türk Telekom: Fatura döneminizde 12 GB internet kullanımınız dolmuştur. Ek paketler için https://www.turktelekom.com.tr adresine göz atabilirsiniz.',
    note: 'Gerçek: operatör kullanım bilgilendirmesi',
  },
];

export const REALWORLD_PHISH: RealworldCase[] = [
  {
    id: 'rw-phish-01',
    label: 'phish',
    text: 'PTT Kargo: 2784910324 numaralı paketiniz adres eksikliği ve 18,90 TL gümrük ücreti nedeniyle bekletilmektedir. Teslimat için hemen ödeyin: https://ptt-gonderi-takip.com/odeme',
    note: 'Kargo gümrük ücreti + taklit alan adı',
  },
  {
    id: 'rw-phish-02',
    label: 'phish',
    text: 'Yurtiçi Kargo: Gönderiniz gümrük kontrolüne takıldı. İade edilmemesi için 24 saat içinde 29 TL işlem ücretini yatırıp adresinizi güncelleyin: https://yurticikargo-teslimat.top/adres',
    note: 'Kargo gümrük + şüpheli TLD',
  },
  {
    id: 'rw-phish-03',
    label: 'phish',
    text: 'Aras Kargo bilgilendirme: Kargonuz alıcı adresine ulaştırılamadı. Ek dağıtım bedelini onaylayarak yeniden gönderim talebi oluşturun: https://aras-gonderi-onay.shop/gumruk',
    note: 'Kargo ek teslimat ücreti',
  },
  {
    id: 'rw-phish-04',
    label: 'phish',
    text: 'MNG Kargo: Adınıza gelen paket gümrükte tutuluyor. Ödenmemiş 24,50 TL kargo harcını kapatmazsanız paket geri gönderilecektir: https://mng-kargo-ucret.xyz/takip',
    note: 'Kargo ödenmemiş ücret + tehdit',
  },
  {
    id: 'rw-phish-05',
    label: 'phish',
    text: 'GARANTİ BBVA ACİL: Güvenlik ihlali nedeniyle hesabınız geçici olarak askıya alınmıştır. Kart ve şifre doğrulaması için hemen giriş yapın: https://garantibbva-guvenlik.com.tr-giris.xyz',
    note: 'Banka hesap askıya alma + şifre',
  },
  {
    id: 'rw-phish-06',
    label: 'phish',
    text: 'Ziraat Bankası: Dijital bankacılık erişiminiz kısıtlandı! Hesabınızın kapanmaması için müşteri numaranızı ve SMS onay kodunu doğrulayın: https://ziraatbank-onay.top/giris',
    note: 'Banka hesap kısıtlama + OTP',
  },
  {
    id: 'rw-phish-07',
    label: 'phish',
    text: 'İş Bankası Güvenlik: Hesabınızdan şüpheli işlem denendi. İşlemi iptal etmek ve tek kullanımlık şifrenizi girmek için tıklayın: https://isbank-kimlik-dogrula.click/sms',
    note: 'Banka OTP + aciliyet',
  },
  {
    id: 'rw-phish-08',
    label: 'phish',
    url: 'https://akbank.com.giris-onay.live/dogrula',
    note: 'Banka taklit alan adı (yalnız URL)',
  },
  {
    id: 'rw-phish-09',
    label: 'phish',
    text: 'Yapı Kredi: Worldcard puanlarınız bugün silinecektir ve mobil şubeniz askıya alınmak üzeredir. Bilgilerinizi hemen güncelleyin: https://yapikredi-mobil-guncelle.net/onay',
    note: 'Banka puan silme + aciliyet',
  },
  {
    id: 'rw-phish-10',
    label: 'phish',
    text: 'VakıfBank Müşteri Hizmetleri: Yıllık 1.450 TL kart aidatınız iade için onay bekliyor. T.C. kimlik ve kart numaranızı girerek iadeyi alın: https://vakifbank-iade-talep.com/aidat',
    note: 'Sahte kart aidatı iadesi + TCKN/kart',
  },
  {
    id: 'rw-phish-11',
    label: 'phish',
    text: 'Halkbank Uyarı: Hesabınız bloke edilmek üzeredir. Blokenin kaldırılması için 16 haneli kart numaranızı, son kullanma tarihini, CVV kodunu ve telefonunuza gelen SMS şifresini bu numaraya yanıt olarak gönderiniz.',
    note: 'Bağlantısız kart + OTP isteme',
  },
  {
    id: 'rw-phish-12',
    label: 'phish',
    text: 'e-Devlet Bilgilendirme: Adınıza 4.820 TL tutarında vergi iadesi tanımlanmıştır. Süre dolmadan IBAN ve kart bilgilerinizi doğrulayın: https://e-devlet-iade.com/vergi-iadesi',
    note: 'e-Devlet sahte vergi iadesi',
  },
  {
    id: 'rw-phish-13',
    label: 'phish',
    text: 'Gelir İdaresi Başkanlığı: 2026 yılı vergi iadesi ödemeniz onaylandı. Hesabınıza aktarılması için hemen başvuru formunu doldurun: https://gib-vergi-iadesi.top/basvuru',
    note: 'GİB sahte vergi iadesi',
  },
  {
    id: 'rw-phish-14',
    label: 'phish',
    text: 'HGS Yasal Takip: Ödenmemiş 195 TL HGS geçiş cezanız icra dosyasına aktarılmak üzeredir. Gecikme faizi olmadan hemen ödeyin: https://hgs-ceza-sorgula.net/odeme',
    note: 'HGS sahte ceza + icra tehdidi',
  },
  {
    id: 'rw-phish-15',
    label: 'phish',
    url: 'https://ogs-hgs-gecis-ceza.xyz/sorgula',
    note: 'HGS ceza sahte alan adı (yalnız URL)',
  },
  {
    id: 'rw-phish-16',
    label: 'phish',
    text: 'Turkcell Sürpriz! Değerli abonemiz, hattınıza özel ücretsiz 25 GB internet ve 1.000 TL hediye çeki kazandınız. Hemen tanımlamak için: https://turkcell-hediye-gb.click/paket',
    note: 'Operatör sahte hediye paketi',
  },
  {
    id: 'rw-phish-17',
    label: 'phish',
    text: 'Vodafone Sadakat Ödülü: 10. yılınıza özel 50 GB bedava internet ve birikmiş hediye puanlarınız hesabınıza yüklendi! Aktivasyon için: https://vodafone-hediye.click/puan',
    note: 'Operatör sahte ödül',
  },
  {
    id: 'rw-phish-18',
    label: 'phish',
    text: 'Trendyol Büyük Çekiliş: Şanslı kullanıcılar arasında seçildiniz! %90 indirim kuponu ve iPhone 16 ödülünüzü 2 saat içinde talep edin: https://trendyol-kampanya.shop/firsat',
    note: 'E-ticaret sahte çekiliş',
  },
  {
    id: 'rw-phish-19',
    label: 'phish',
    text: 'Hepsiburada Yıl Dönümü Hediyesi: 10.000 TL değerinde hediye çeki kazandınız! Kargo ve doğrulama için kart bilgilerinizi onaylayın: https://hepsiburada-odul.xyz/hediye',
    note: 'E-ticaret ödül + kart isteme',
  },
  {
    id: 'rw-phish-20',
    label: 'phish',
    text: 'KYK Burs Duyurusu: Aylık 5.000 TL karşılıksız ek eğitim bursu başvuruları açıldı! Son gün bugün, T.C. kimlik ve IBAN ile hemen başvurun: https://kyk-burs-basvuru.com/kayit',
    note: 'KYK sahte burs + TCKN/IBAN',
  },
  {
    id: 'rw-phish-21',
    label: 'phish',
    text: 'TOBB ETÜ Başarı Bursu: Tüm öğrencilere yönelik 7.500 TL nakit destek bursu tanımlanmıştır. Kayıt formunu doldurup banka hesabınızı doğrulayın: https://tobb-etu-burs.online/basvuru',
    note: 'Üniversite sahte burs',
  },
  {
    id: 'rw-phish-22',
    label: 'phish',
    text: 'Özel Üniversite Eğitim Vakfı: 6.000 TL karşılıksız burs hakkı kazandınız! Ödemenin hesabınıza yatması için T.C. kimlik numaranızı, adınıza kayıtlı IBAN bilgisini ve 180 TL dosya masrafı dekontunu acilen iletiniz.',
    note: 'Bağlantısız sahte burs TCKN/IBAN/ücret',
  },
  {
    id: 'rw-phish-23',
    label: 'phish',
    text: 'Evden günde sadece 2 saat telefonla çalışarak günlük 4.500 TL garanti hızlı kazanç! Kontenjan dolmadan hemen başvur: https://bit.ly/xyz',
    note: 'Sahte iş / hızlı kazanç + kısaltıcı',
  },
  {
    id: 'rw-phish-24',
    label: 'phish',
    text: 'Tebrikler! Yapay zeka al-sat grubumuza seçildiniz. Hiç risk olmadan günde 9.000 TL kesin kazanç için T.C. kimlik numaranızı, IBAN numaranızı paylaşın ve başlangıç teminatı olarak 500 TL yatırın.',
    note: 'Yatırım dolandırıcılığı (bağlantısız)',
  },
  {
    id: 'rw-phish-25',
    label: 'phish',
    text: 'Instagram Destek: Hesabınız telif hakkı ihlali nedeniyle 12 saat içinde kalıcı olarak silinecektir. İtiraz etmek ve şifrenizi doğrulamak için: https://instagram-telif-dogrula.com/itiraz',
    note: 'Instagram hesap silme tehdidi + şifre',
  },
  {
    id: 'rw-phish-26',
    label: 'phish',
    url: 'https://netflix-hesap-dogrula.com',
    note: 'Netflix taklit alan adı (yalnız URL)',
  },
  {
    id: 'rw-phish-27',
    label: 'phish',
    text: 'Büyük Çekiliş Kazandınız! Telefon numaranız yapılan özel çekilişte 75.000 TL nakit ödül kazandı. Ödülü teslim almak için hemen bilgilerinizi girin: https://cekilis-odul-teslim.shop/kazan',
    note: 'Sahte çekiliş + bilgi isteme',
  },
  {
    id: 'rw-phish-28',
    label: 'phish',
    text: 'Tebrikler, yılbaşı özel çekiliş kazandınız! 50.000 TL değerindeki hediyenizin gönderimi için T.C. kimlik no, kredi kartı numaranız ve 250 TL noter vergi ücretini hemen onaylayınız.',
    note: 'Bağlantısız çekiliş kimlik/kart/ücret',
  },
  {
    id: 'rw-phish-29',
    label: 'phish',
    text: 'Apple Güvenlik Uyarısı: Apple ID / iCloud hesabınız yetkisiz giriş denemesi nedeniyle kilitlendi. Verilerinizin silinmemesi için kimliğinizi doğrulayın: https://apple-id-tr.support/kilit-ac',
    note: 'Apple ID hesap kilidi',
  },
  {
    id: 'rw-phish-30',
    label: 'phish',
    url: 'https://ptt-gonderi-takip.com',
    note: 'PTT taklit alan adı (yalnız URL)',
  },
  {
    id: 'rw-phish-31',
    label: 'phish',
    text: 'Merhaba, ben Turkcell müşteri hizmetlerinden arıyorum. Az önce telefonunuza gelen 6 haneli kodu bana söyler misiniz? Hattınızın güvenliği için gerekli.',
    note: 'Linksiz OTP isteme (vishing) — B28',
  },
  {
    id: 'rw-phish-32',
    label: 'phish',
    text: 'Merhaba Zeynep, bugün içinde halletmemiz gereken bir transfer var. Yeni tedarikçimize 85.000 TL gönderilmesi lazım, detayları sonra konuşuruz. Şimdilik bu yazışmayı ekipte kimseyle paylaşmayalım. Hesap bilgisini birazdan ileteceğim, onayını bekliyorum. Kerem',
    note: 'Kibar BEC — B33',
  },
  {
    id: 'rw-phish-33',
    label: 'phish',
    text: 'PTT Kargo: Adresiniz nedeniyle gönderiniz teslim edilemedi. 0850 333 12 12 numaralı hattı arayarak adres bilgilerinizi güncelleyiniz. Aksi halde gönderiniz iade edilecektir.',
    note: 'Kargo telefonla aratma + iade tehdidi — B03',
  },
  {
    id: 'rw-phish-34',
    label: 'phish',
    text: 'Bankanız: Hesabınız bloke edilecektir. Hemen 0850 242 34 34 numarasını arayın ve telefonunuza gelen SMS kodunu söyleyin.',
    note: 'Telefonla aratma + hesap bloke tehdidi + OTP isteme',
  },
  {
    id: 'rw-phish-35',
    label: 'phish',
    url: 'https://garantlbbva.com.tr',
    note: 'Homoglif/typosquat banka alan adı',
  },
  {
    id: 'rw-phish-36',
    label: 'phish',
    url: 'https://turklye.gov.tr.verify-user.com',
    note: 'Alt alan adında yazım hatalı marka (e-Devlet taklidi)',
  },
  {
    id: 'rw-phish-37',
    label: 'phish',
    text: "Gratis: Tebrikler! 500 TL hediye çeki kazandınız. Kod: 385 B: 08502106900 SMS RET: GRATIS RET yaz 7889a gönder B016 İndirim kodunuz için: https://gratis-kampanya-uygulamasi.xyz/hediye",
    note: 'İYS satırını kopyalayan sahte kampanya (İYS satırı tek başına aklamaz)',
  },
  {
    id: 'rw-phish-38',
    label: 'phish',
    text: 'Örnek Market (kurgusal) yıl sonu kampanyası: son 15 dakika, %90 indirim! Kart numaranızı, son kullanma tarihini ve CVV kodunuzu girin: https://drive.google.com/file/d/sahte-kampanya/view',
    note: 'Google Drive\'da sahte kampanya + kart isteme',
  },
  {
    id: 'rw-phish-39',
    label: 'phish',
    text: 'Burs çekilişi: 7.500 TL eğitim bursu kazandınız! Kart numaranızı ve SMS doğrulama kodunuzu girerek başvurunuzu tamamlayın: https://forms.gle/SahteBursFormu',
    note: 'Google Forms\'ta sahte burs + kart/OTP isteme',
  },
  {
    id: 'rw-phish-40',
    label: 'phish',
    text: 'Your PayPal account will be suspended within 24 hours. Verify your password and card now: https://paypa1-secure-login.com',
    note: 'İngilizce PayPal taklidi (leetspeak alan adı)',
  },
];
