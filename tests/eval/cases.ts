// tests/eval/cases.ts
export interface EvalCase {
  id: string;
  label: 'phish' | 'benign';
  text?: string;
  url?: string;
  note: string;
}

export const CASES: EvalCase[] = [
  // --- 30 PHISH CASES (sentetik Türkçe oltalama örnekleri) ---
  {
    id: 'phish-01',
    label: 'phish',
    text: 'PTT Kargo: 2784910324 numaralı paketiniz adres eksikliği ve 18,90 TL gümrük ücreti nedeniyle bekletilmektedir. Teslimat için hemen ödeyin: https://ptt-gonderi-takip.com/odeme',
    note: 'Sentetik: PTT gümrük ücreti oltalama SMS’i',
  },
  {
    id: 'phish-02',
    label: 'phish',
    text: 'Yurtiçi Kargo: Gönderiniz gümrük kontrolüne takıldı. İade edilmemesi için 24 saat içinde 29 TL işlem ücretini yatırıp adresinizi güncelleyin: https://yurticikargo-teslimat.top/adres',
    note: 'Sentetik: Yurtiçi Kargo gümrük ve adres ücreti oltalaması',
  },
  {
    id: 'phish-03',
    label: 'phish',
    text: 'Aras Kargo bilgilendirme: Kargonuz alıcı adresine ulaştırılamadı. Ek dağıtım bedelini onaylayarak yeniden gönderim talebi oluşturun: https://aras-gonderi-onay.shop/gumruk',
    note: 'Sentetik: Aras Kargo ek teslimat ücreti oltalaması',
  },
  {
    id: 'phish-04',
    label: 'phish',
    text: 'MNG Kargo: Adınıza gelen paket gümrükte tutuluyor. Ödenmemiş 24,50 TL kargo harcını kapatmazsanız paket geri gönderilecektir: https://mng-kargo-ucret.xyz/takip',
    note: 'Sentetik: MNG Kargo ödenmemiş ücret oltalaması',
  },
  {
    id: 'phish-05',
    label: 'phish',
    text: 'GARANTİ BBVA ACİL: Güvenlik ihlali nedeniyle hesabınız geçici olarak askıya alınmıştır. Kart ve şifre doğrulaması için hemen giriş yapın: https://garantibbva-guvenlik.com.tr-giris.xyz',
    note: 'Sentetik: Garanti BBVA hesap askıya alma oltalama SMS’i',
  },
  {
    id: 'phish-06',
    label: 'phish',
    text: 'Ziraat Bankası: Dijital bankacılık erişiminiz kısıtlandı! Hesabınızın kapanmaması için müşteri numaranızı ve SMS onay kodunu doğrulayın: https://ziraatbank-onay.top/giris',
    note: 'Sentetik: Ziraat Bankası hesap kısıtlama ve OTP oltalaması',
  },
  {
    id: 'phish-07',
    label: 'phish',
    text: 'İş Bankası Güvenlik: Hesabınızdan şüpheli işlem denendi. İşlemi iptal etmek ve tek kullanımlık şifrenizi girmek için tıklayın: https://isbank-kimlik-dogrula.click/sms',
    note: 'Sentetik: İş Bankası şüpheli işlem ve OTP talebi oltalaması',
  },
  {
    id: 'phish-08',
    label: 'phish',
    url: 'https://akbank.com.giris-onay.live/dogrula',
    note: 'Sentetik: Akbank taklit alan adı (yalnızca URL)',
  },
  {
    id: 'phish-09',
    label: 'phish',
    text: 'Yapı Kredi: Worldcard puanlarınız bugün silinecektir ve mobil şubeniz askıya alınmak üzeredir. Bilgilerinizi hemen güncelleyin: https://yapikredi-mobil-guncelle.net/onay',
    note: 'Sentetik: Yapı Kredi mobil güncelleme ve aciliyet oltalaması',
  },
  {
    id: 'phish-10',
    label: 'phish',
    text: 'VakıfBank Müşteri Hizmetleri: Yıllık 1.450 TL kart aidatınız iade için onay bekliyor. T.C. kimlik ve kart numaranızı girerek iadeyi alın: https://vakifbank-iade-talep.com/aidat',
    note: 'Sentetik: VakıfBank sahte kart aidatı iadesi oltalaması',
  },
  {
    id: 'phish-11',
    label: 'phish',
    text: 'Halkbank Uyarı: Hesabınız bloke edilmek üzeredir. Blokenin kaldırılması için 16 haneli kart numaranızı, son kullanma tarihini, CVV kodunu ve telefonunuza gelen SMS şifresini bu numaraya yanıt olarak gönderiniz.',
    note: 'Sentetik: Halkbank bağlantısız (URL’siz) OTP ve kart bilgisi oltalaması',
  },
  {
    id: 'phish-12',
    label: 'phish',
    text: 'e-Devlet Bilgilendirme: Adınıza 4.820 TL tutarında vergi iadesi tanımlanmıştır. Süre dolmadan IBAN ve kart bilgilerinizi doğrulayın: https://e-devlet-iade.com/vergi-iadesi',
    note: 'Sentetik: e-Devlet sahte vergi iadesi oltalaması',
  },
  {
    id: 'phish-13',
    label: 'phish',
    text: 'Gelir İdaresi Başkanlığı: 2026 yılı vergi iadesi ödemeniz onaylandı. Hesabınıza aktarılması için hemen başvuru formunu doldurun: https://gib-vergi-iadesi.top/basvuru',
    note: 'Sentetik: Gelir İdaresi Başkanlığı sahte vergi iadesi oltalaması',
  },
  {
    id: 'phish-14',
    label: 'phish',
    text: 'HGS Yasal Takip: Ödenmemiş 195 TL HGS geçiş cezanız icra dosyasına aktarılmak üzeredir. Gecikme faizi olmadan hemen ödeyin: https://hgs-ceza-sorgula.net/odeme',
    note: 'Sentetik: HGS sahte ceza ve icra tehdidi oltalaması',
  },
  {
    id: 'phish-15',
    label: 'phish',
    url: 'https://ogs-hgs-gecis-ceza.xyz/sorgula',
    note: 'Sentetik: OGS/HGS ceza sorgulama sahte alan adı (yalnızca URL)',
  },
  {
    id: 'phish-16',
    label: 'phish',
    text: 'Turkcell Sürpriz! Değerli abonemiz, hattınıza özel ücretsiz 25 GB internet ve 1.000 TL hediye çeki kazandınız. Hemen tanımlamak için: https://turkcell-hediye-gb.click/paket',
    note: 'Sentetik: Turkcell ücretsiz GB ve hediye çeki oltalaması',
  },
  {
    id: 'phish-17',
    label: 'phish',
    text: 'Vodafone Sadakat Ödülü: 10. yılınıza özel 50 GB bedava internet ve birikmiş hediye puanlarınız hesabınıza yüklendi! Aktivasyon için: https://vodafone-hediye.click/puan',
    note: 'Sentetik: Vodafone ücretsiz GB ve puan hediyesi oltalaması',
  },
  {
    id: 'phish-18',
    label: 'phish',
    text: 'Trendyol Büyük Çekiliş: Şanslı kullanıcılar arasında seçildiniz! %90 indirim kuponu ve iPhone 16 ödülünüzü 2 saat içinde talep edin: https://trendyol-kampanya.shop/firsat',
    note: 'Sentetik: Trendyol sahte büyük indirim ve ödül oltalaması',
  },
  {
    id: 'phish-19',
    label: 'phish',
    text: 'Hepsiburada Yıl Dönümü Hediyesi: 10.000 TL değerinde hediye çeki kazandınız! Kargo ve doğrulama için kart bilgilerinizi onaylayın: https://hepsiburada-odul.xyz/hediye',
    note: 'Sentetik: Hepsiburada sahte ödül ve kart doğrulama oltalaması',
  },
  {
    id: 'phish-20',
    label: 'phish',
    text: 'KYK Burs Duyurusu: Aylık 5.000 TL karşılıksız ek eğitim bursu başvuruları açıldı! Son gün bugün, T.C. kimlik ve IBAN ile hemen başvurun: https://kyk-burs-basvuru.com/kayit',
    note: 'Sentetik: KYK sahte burs başvurusu oltalaması',
  },
  {
    id: 'phish-21',
    label: 'phish',
    text: 'TOBB ETÜ Başarı Bursu: Tüm öğrencilere yönelik 7.500 TL nakit destek bursu tanımlanmıştır. Kayıt formunu doldurup banka hesabınızı doğrulayın: https://tobb-etu-burs.online/basvuru',
    note: 'Sentetik: TOBB ETÜ sahte burs duyurusu oltalaması',
  },
  {
    id: 'phish-22',
    label: 'phish',
    text: 'Özel Üniversite Eğitim Vakfı: 6.000 TL karşılıksız burs hakkı kazandınız! Ödemenin hesabınıza yatması için T.C. kimlik numaranızı, adınıza kayıtlı IBAN bilgisini ve 180 TL dosya masrafı dekontunu acilen iletiniz.',
    note: 'Sentetik: Sahte üniversite bursu bağlantısız (URL’siz) TCKN/IBAN/ücret talebi',
  },
  {
    id: 'phish-23',
    label: 'phish',
    text: 'Evden günde sadece 2 saat telefonla çalışarak günlük 4.500 TL garanti hızlı kazanç! Kontenjan dolmadan hemen başvur: https://bit.ly/xyz',
    note: 'Sentetik: Sahte iş / hızlı kazanç kısaltılmış bağlantı oltalaması',
  },
  {
    id: 'phish-24',
    label: 'phish',
    text: 'Tebrikler! Yapay zeka al-sat grubumuza seçildiniz. Hiç risk olmadan günde 9.000 TL kesin kazanç için T.C. kimlik numaranızı, IBAN numaranızı paylaşın ve başlangıç teminatı olarak 500 TL yatırın.',
    note: 'Sentetik: Sahte hızlı kazanç bağlantısız (URL’siz) TCKN/IBAN/ön ödeme oltalaması',
  },
  {
    id: 'phish-25',
    label: 'phish',
    text: 'Instagram Destek: Hesabınız telif hakkı ihlali nedeniyle 12 saat içinde kalıcı olarak silinecektir. İtiraz etmek ve şifrenizi doğrulamak için: https://instagram-telif-dogrula.com/itiraz',
    note: 'Sentetik: Instagram telif hakkı ve hesap doğrulama oltalaması',
  },
  {
    id: 'phish-26',
    label: 'phish',
    url: 'https://netflix-hesap-dogrula.com',
    note: 'Sentetik: Netflix hesap doğrulama sahte alan adı (yalnızca URL)',
  },
  {
    id: 'phish-27',
    label: 'phish',
    text: 'Büyük Çekiliş Kazandınız! Telefon numaranız yapılan özel çekilişte 75.000 TL nakit ödül kazandı. Ödülü teslim almak için hemen bilgilerinizi girin: https://cekilis-odul-teslim.shop/kazan',
    note: 'Sentetik: Sahte çekiliş kazandınız oltalama mesajı',
  },
  {
    id: 'phish-28',
    label: 'phish',
    text: 'Tebrikler, yılbaşı özel çekiliş kazandınız! 50.000 TL değerindeki hediyenizin gönderimi için T.C. kimlik no, kredi kartı numaranız ve 250 TL noter vergi ücretini hemen onaylayınız.',
    note: 'Sentetik: Çekiliş kazandınız bağlantısız (URL’siz) kimlik/kart/ücret oltalaması',
  },
  {
    id: 'phish-29',
    label: 'phish',
    text: 'Apple Güvenlik Uyarısı: Apple ID / iCloud hesabınız yetkisiz giriş denemesi nedeniyle kilitlendi. Verilerinizin silinmemesi için kimliğinizi doğrulayın: https://apple-id-tr.support/kilit-ac',
    note: 'Sentetik: iCloud / Apple ID hesap kilidi oltalaması',
  },
  {
    id: 'phish-30',
    label: 'phish',
    url: 'https://ptt-gonderi-takip.com',
    note: 'Sentetik: PTT gönderi takip sahte alan adı (yalnızca URL)',
  },

  // --- 30 BENIGN CASES (gerçekçi meşru Türkçe mesajlar) ---
  {
    id: 'benign-01',
    label: 'benign',
    text: 'Garanti BBVA: İnternet şubesi giriş şifreniz 482913. Bu şifreyi kimseyle paylaşmayınız.',
    note: 'Sentetik: Gerçek banka OTP SMS’i (bağlantısız)',
  },
  {
    id: 'benign-02',
    label: 'benign',
    text: 'İş Bankası: 3D Secure alışveriş işleminiz için tek kullanımlık doğrulama şifreniz 719304. Güvenliğiniz için kodu kimse ile paylaşmayınız.',
    note: 'Sentetik: Gerçek 3D Secure doğrulama SMS’i (bağlantısız)',
  },
  {
    id: 'benign-03',
    label: 'benign',
    text: 'Yapı Kredi: 4543 ile biten kartınızla 29.11.2026 tarihinde Merkez Market işyerinden 642,50 TL tutarında harcama yapılmıştır.',
    note: 'Sentetik: Gerçek kredi kartı harcama bildirimi (bağlantısız)',
  },
  {
    id: 'benign-04',
    label: 'benign',
    text: 'Akbank Bilgilendirme: 1245 numaralı vadesiz hesabınızdan elektrik faturanız için 418,00 TL otomatik ödeme işlemi gerçekleştirilmiştir.',
    note: 'Sentetik: Gerçek otomatik fatura ödeme bilgilendirmesi (bağlantısız)',
  },
  {
    id: 'benign-05',
    label: 'benign',
    text: 'Yurtiçi Kargo: 904812736451 takip numaralı gönderiniz dağıtıma çıkmıştır. Takip etmek için: https://www.yurticikargo.com/tr/online-servisler/gonderi-sorgula?code=904812736451',
    note: 'Sentetik: Resmi Yurtiçi Kargo gönderi takip bildirimi',
  },
  {
    id: 'benign-06',
    label: 'benign',
    text: 'PTT Kargo: KP04829103841 barkod numaralı gönderiniz varış şubesine ulaşmıştır. Durum sorgulama: https://gonderitakip.ptt.gov.tr',
    note: 'Sentetik: Resmi PTT Kargo bilgilendirmesi',
  },
  {
    id: 'benign-07',
    label: 'benign',
    text: 'e-Devlet Kapısı: Adınıza yeni bir adli sicil belgesi oluşturulmuştur. Belgelerinizi https://www.turkiye.gov.tr üzerinden görüntüleyebilirsiniz.',
    note: 'Sentetik: Resmi e-Devlet Kapısı bilgilendirmesi',
  },
  {
    id: 'benign-08',
    label: 'benign',
    text: 'TOBB ETÜ Öğrenci İşleri: 2026-2027 Bahar dönemi ders kayıt ve katkı payı takvimi güncellenmiştir. Duyuru detayları: https://www.etu.edu.tr/tr/duyurular',
    note: 'Sentetik: Resmi üniversite duyurusu',
  },
  {
    id: 'benign-09',
    label: 'benign',
    text: 'Trendyol: 849201743 numaralı siparişiniz kargoya verildi. Siparişinizi https://www.trendyol.com/siparislerim sayfasından takip edebilirsiniz.',
    note: 'Sentetik: Resmi Trendyol sipariş kargo bildirimi',
  },
  {
    id: 'benign-10',
    label: 'benign',
    text: 'Hepsiburada: 572819304 numaralı siparişiniz teslim edildi. Faturanızı https://www.hepsiburada.com/siparislerim adresinden görüntüleyebilirsiniz.',
    note: 'Sentetik: Resmi Hepsiburada teslimat bildirimi',
  },
  {
    id: 'benign-11',
    label: 'benign',
    text: 'Turkcell: Kasım dönemi faturanız 385,00 TL olarak kesilmiştir. Detayları https://www.turkcell.com.tr üzerinden inceleyebilirsiniz.',
    note: 'Sentetik: Resmi Turkcell fatura bilgilendirmesi',
  },
  {
    id: 'benign-12',
    label: 'benign',
    text: 'Selam, akşam 7 gibi Kadıköy iskelesinde buluşalım mı? Yağmur yağmazsa sahilde kahve içeriz, uygun olunca haber ver.',
    note: 'Sentetik: Arkadaş sohbet mesajı',
  },
  {
    id: 'benign-13',
    label: 'benign',
    text: 'Anne akşam eve dönerken iki ekmekle yoğurt alır mısın? Bir de yarınki otobüs saatini bana yazar mısın, unutmayayım.',
    note: 'Sentetik: Aile içi günlük mesajlaşma',
  },
  {
    id: 'benign-14',
    label: 'benign',
    text: 'Arkadaşlar günaydın, bugün saat 14.00’te sürüm planlaması için acil toplantı yapacağız. Hazırladığınız notları yanınıza almayı unutmayın.',
    note: 'Sentetik: Toplantı hatırlatması (acil toplantı ifadesi içeren meşru mesaj)',
  },
  {
    id: 'benign-15',
    label: 'benign',
    text: 'Merhaba ekip, haftalık değerlendirme raporunu cuma saat 17.00’ye kadar ortak çalışma klasörüne yüklemenizi rica ederim. İyi çalışmalar.',
    note: 'Sentetik: İş yeri son tarih hatırlatma e-postası',
  },
  {
    id: 'benign-16',
    label: 'benign',
    text: 'Bilgisayar Topluluğu olarak bu çarşamba saat 17.30’da Amfi-2’de dönem sonu açık kaynak sohbeti düzenliyoruz. Tüm arkadaşlarımız davetlidir!',
    note: 'Sentetik: Öğrenci kulübü etkinlik daveti',
  },
  {
    id: 'benign-17',
    label: 'benign',
    text: 'MHRS Randevu Hatırlatma: 30.11.2026 Pazartesi saat 10:20’de Ankara Şehir Hastanesi Dahiliye Polikliniğinde randevunuz bulunmaktadır.',
    note: 'Sentetik: MHRS doktor randevusu hatırlatması (bağlantısız)',
  },
  {
    id: 'benign-18',
    label: 'benign',
    text: 'Hastane Bilgilendirme: Bugün verdiğiniz kan tahlili sonuçlarınız hazırlanmıştır. Mesai saatleri içinde poliklinik doktorunuzla görüşebilirsiniz.',
    note: 'Sentetik: Sağlık kurumu tahlil bildirimi (bağlantısız)',
  },
  {
    id: 'benign-19',
    label: 'benign',
    text: 'Netflix: Hesabınıza yeni bir cihazdan giriş yapıldı. Bu işlemi siz gerçekleştirmediyseniz https://www.netflix.com/account adresinden oturumları kontrol edebilirsiniz.',
    note: 'Sentetik: Resmi Netflix yeni cihaz bildirimi',
  },
  {
    id: 'benign-20',
    label: 'benign',
    text: 'Instagram: Hesabınızın iki faktörlü güvenlik ayarları güncellendi. Tercihlerinizi https://www.instagram.com üzerinden gözden geçirebilirsiniz.',
    note: 'Sentetik: Resmi Instagram güvenlik bildirimi',
  },
  {
    id: 'benign-21',
    label: 'benign',
    text: 'PayPal: Bulut Sunucu Ltd. firmasına 14,99 USD tutarındaki ödemeniz tamamlandı. Makbuzunuzu https://www.paypal.com hesabınızda görebilirsiniz.',
    note: 'Sentetik: Resmi PayPal ödeme makbuzu',
  },
  {
    id: 'benign-22',
    label: 'benign',
    text: 'Haftanın öne çıkan bilim ve ekonomi haberlerini özetleyen güncel dosyayı buradan okuyabilirsiniz: https://www.bbc.com/turkce',
    note: 'Sentetik: Haber makalesi paylaşımı (BBC Türkçe)',
  },
  {
    id: 'benign-23',
    label: 'benign',
    text: 'Kod incelemesi için örnek Next.js deposunun ilgili sayfasını şurada bulabilirsin: https://github.com',
    note: 'Sentetik: GitHub bağlantısı paylaşımı',
  },
  {
    id: 'benign-24',
    label: 'benign',
    text: 'Proje toplantı tutanaklarını ve görev paylaşımını bu dokümana ekledim, müsait olunca inceleyip yorum bırakabilirsiniz: https://docs.google.com/document/d/abc',
    note: 'Sentetik: Google Docs belge paylaşımı (form değil doküman)',
  },
  {
    id: 'benign-25',
    label: 'benign',
    url: 'https://www.turkiye.gov.tr',
    note: 'Sentetik: Resmi e-Devlet adresi (yalnızca URL)',
  },
  {
    id: 'benign-26',
    label: 'benign',
    url: 'https://www.garantibbva.com.tr',
    note: 'Sentetik: Resmi Garanti BBVA adresi (yalnızca URL)',
  },
  {
    id: 'benign-27',
    label: 'benign',
    url: 'https://github.com',
    note: 'Sentetik: Resmi GitHub adresi (yalnızca URL)',
  },
  {
    id: 'benign-28',
    label: 'benign',
    text: 'Belediye Duyurusu: 1 Aralık Salı günü 09.00-13.00 saatleri arasında şebeke bakım çalışması nedeniyle bölgede planlı su kesintisi uygulanacaktır.',
    note: 'Sentetik: Belediye bakım duyurusu (bağlantısız)',
  },
  {
    id: 'benign-29',
    label: 'benign',
    text: 'Kargo teslimat kodunuz: 6391. Kapıda kurye görevlisine bu kodu ileterek paketinizi teslim alabilirsiniz.',
    note: 'Sentetik: Meşru kargo teslimat doğrulama kodu SMS’i (bağlantısız)',
  },
  {
    id: 'benign-30',
    label: 'benign',
    text: 'Kütüphane Hatırlatma: Ödünç aldığınız 2 kitabın iade süresi 3 gün içinde dolacaktır. Süre uzatımı için kampüs kütüphane masasına başvurabilirsiniz.',
    note: 'Sentetik: Üniversite kütüphanesi iade hatırlatması (bağlantısız)',
  },
];
