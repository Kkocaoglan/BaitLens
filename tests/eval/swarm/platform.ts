// tests/eval/swarm/platform.ts
// Kırmızı takım sürüsü — "platform" ailesi: güvenilir platform istismarı (TR+EN).
// Google Drive/Docs/Forms/Sites, MS Forms/SharePoint/OneDrive, Dropbox, Canva,
// Notion, GitHub, Telegraph üzerinde yayımlanan sahte formlar/sayfalar ile
// vercel.app / netlify.app / web.app / github.io gibi kullanıcı-içerik hostları.
// Tüm kişi adları, numaralar ve form kimlikleri kurgusaldır; hiçbir adres
// ziyaret edilmez (ağ mock'lu). Alan adları gerçek platformların kendisidir;
// sahtecinin kendi alan adları uydurma yollarla temsil edilir.
import type { SwarmCase } from './runner';

export const CASES: SwarmCase[] = [
  // ---------------------------------------------------------------- PHISH (17)
  {
    id: 'platform-01',
    label: 'phish',
    lang: 'tr',
    text:
      'UYARI: HGS hesabınızda ödenmemiş geçiş ücreti tespit edildi. Bugün son gün! ' +
      '49,90 TL ödemeniz gerekiyor, aksi halde hattınız kapatılacaktır. ' +
      'Ödeme formu: https://forms.gle/hgs-borc-odeme-2026',
    url: 'https://forms.gle/hgs-borc-odeme-2026',
    landing: { fetched: true, cardFields: 2, title: 'HGS Borç Ödeme Formu' },
    pattern: 'HGS borç sahte ödeme formu (Google Forms)',
    source:
      'https://www.ntv.com.tr/turkiye/galeri-sahte-sms-ile-hgs-dolandiriciligina-dikkat-bir-gecis-ucreti-odenmedi-mesajiyla-kandiriyorlar,R5BPcSJhbUOR8QAAMH7g-g',
  },
  {
    id: 'platform-02',
    label: 'phish',
    lang: 'tr',
    text:
      'PTT Kargo: Gönderiniz gümrük kontrolünde alıkonmuştur. Teslimat için gümrük ' +
      'ücreti olan 27,50 TL’yi bugün ödemeniz gerekiyor. Aksi halde gönderiniz ' +
      'iade edilecektir. Ödeme formu: https://forms.office.com/r/ptt-gumruk-teslimat',
    url: 'https://forms.office.com/r/ptt-gumruk-teslimat',
    landing: {
      fetched: true,
      cardFields: 1,
      tcknFields: 1,
      title: 'PTT Gümrük Ödeme Teslimat Formu',
    },
    pattern: 'kargo gümrük ücreti sahte MS Forms formu',
    source:
      'https://www.cumhuriyet.com.tr/turkiye/adresiniz-hatali-ve-paketiniz-teslim-edilemedi-mesajlarina-dikkat-ptt-ve-buyuk-kargo-sirketlerinin-adini-kullaniyorlar-2474980',
  },
  {
    id: 'platform-03',
    label: 'phish',
    lang: 'tr',
    text:
      'e-Devlet: Sayın vatandaş, SGK GSS prim borcunuz tespit edilmiştir. Ödeme ' +
      'yapılmadığı takdirde sağlık sigortanız iptal edilecektir. 3 gün içinde kimlik ' +
      'no ve kart bilgilerinizi girin: https://sites.google.com/view/gss-borc-tahsilat',
    url: 'https://sites.google.com/view/gss-borc-tahsilat',
    landing: {
      fetched: true,
      cardFields: 1,
      tcknFields: 1,
      title: 'e-Devlet Girişi — GSS Borç Tahsilat',
    },
    pattern: 'SGK/GSS borç sahteciliği Google Sites sayfası',
    source:
      'https://www.gzt.com/gundem/telefonunuza-boyle-bir-sms-geldiyse-sakin-o-linke-tiklamayin-panik-yaptirip-hesaplari-bosaltiyorlar-4251677',
  },
  {
    id: 'platform-04',
    label: 'phish',
    lang: 'en',
    text:
      'IT Notification: Your payroll invoice (INV-2026-114) has been shared with you. ' +
      'Sign in with your email password to view the document within 24 hours. ' +
      'Document: https://docs.google.com/spreadsheets/d/1xKqPayroll2026',
    url: 'https://drive.google.com/file/d/1xKqPayroll2026/view',
    landing: {
      fetched: true,
      passwordFields: 1,
      title: 'Payroll Invoice 2026 — Google Drive',
    },
    pattern: 'sahte fatura/ödeme belgesi + kimlik bilgisi toplama (Google Drive)',
    source: 'genel',
  },
  {
    id: 'platform-05',
    label: 'phish',
    lang: 'en',
    text:
      'You have 1 new voicemail message. Your Microsoft 365 account will be locked ' +
      'if not verified within 24 hours. Sign in with your password to listen to ' +
      'the message: https://contoso-my.sharepoint.com/:b:/g/personal/voicemail-2026',
    url: 'https://contoso-my.sharepoint.com/:b:/g/personal/voicemail-2026',
    landing: { fetched: true, passwordFields: 1, title: 'SharePoint — New Voicemail' },
    pattern: 'sesli mesaj / Office 365 kilitleme oltalaması (SharePoint)',
    source: 'genel',
  },
  {
    id: 'platform-06',
    label: 'phish',
    lang: 'tr',
    text:
      'Türkiye İş Bankası: İnternet bankacılığı giriş bilgileriniz için güvenlik ' +
      'doğrulaması gerekmektedir. Müşteri numaranızı ve şifrenizi form üzerinden ' +
      'iletiniz: https://forms.gle/isbank-guvenlik-dogrulama',
    url: 'https://forms.gle/isbank-guvenlik-dogrulama',
    landing: {
      fetched: true,
      passwordFields: 1,
      title: 'İş Bankası Güvenlik Doğrulama Formu',
    },
    pattern: 'banka müşteri no + şifre Google Forms formu',
    source: 'https://www.isbank.com.tr/dolandiricilik-yontemleri',
  },
  {
    id: 'platform-07',
    label: 'phish',
    lang: 'tr',
    text:
      'Tebrikler! Trendyol çekilişinde 5.000 TL hediye çeki kazandınız. Hediye ' +
      'çekinizi kullanmak için teslimat ücreti olan 14,90 TL’yi ödemeniz gerekiyor ' +
      've kart bilgilerinizi formda doldurmalısınız: https://www.canva.com/design/DAF-cekilis-formu/view',
    url: 'https://www.canva.com/design/DAF-cekilis-formu/view',
    landing: { fetched: true, cardFields: 2, title: 'Trendyol Çekiliş Ödül Teslimi' },
    pattern: 'çekiliş ödülü + küçük teslimat ücreti (Canva sayfası)',
    source: 'genel',
  },
  {
    id: 'platform-08',
    label: 'phish',
    lang: 'en',
    text:
      'Unusual sign-in activity detected on your account. Your account will be ' +
      'locked within 24 hours unless you verify. Sign in with your password: ' +
      'https://msft-account-secure.github.io/verify',
    url: 'https://msft-account-secure.github.io/verify',
    landing: {
      fetched: true,
      passwordFields: 1,
      title: 'Microsoft Account — Verify Sign-In',
    },
    pattern: 'GitHub Pages üzerinde sahte oturum doğrulama sayfası',
    source: 'genel',
  },
  {
    id: 'platform-09',
    label: 'phish',
    lang: 'tr',
    text:
      'e-Devlet Kapısı: Hesabınıza yeni bir oturum açıldı. Kimlik bilgilerinizin ' +
      'doğrulanması için şifrenizi güncelleyin: https://edevlet-giris-dogrulama.vercel.app/',
    url: 'https://edevlet-giris-dogrulama.vercel.app/',
    usomListed: true,
    domainAgeDays: 10,
    landing: {
      fetched: true,
      passwordFields: 1,
      tcknFields: 1,
      title: 'e-Devlet Giriş — Kimlik Doğrulama',
    },
    pattern: 'sahte e-Devlet giriş sayfası (vercel.app alt alan adı, USOM listeli)',
    source: 'genel',
  },
  {
    id: 'platform-10',
    label: 'phish',
    lang: 'tr',
    text:
      'Tebrikler! Turkcell çekilişinde 10 GB ücretsiz internet kazandınız. ' +
      'Hediyenizi etkinleştirmek için https://telegra.ph/turkcell-hediye-10gb ' +
      'sayfasından telefon numaranızı ve hattınızın şifresini girin.',
    url: 'https://telegra.ph/turkcell-hediye-10gb',
    landing: {
      fetched: true,
      passwordFields: 1,
      title: 'Turkcell Hediyenizi Etkinleştirin',
    },
    pattern: 'operatör hediye/çekiliş oltası (Telegraph sayfası)',
    source:
      'https://www.ntv.com.tr/turkiye/dolandiricilardan-hgs-ve-ispark-tuzagi-bu-linklere-tiklamayin,SXe5TDQeokS08peSr29CjA',
  },
  {
    id: 'platform-11',
    label: 'phish',
    lang: 'tr',
    text:
      'Ziraat Bankası — Mart ayı kredi kartı ekstreniz oluşturulmuştur. Ekstrenizi ' +
      'görüntülemek için hesap şifrenizi girin: ' +
      'https://www.dropbox.com/scl/fi/ekstre-ziraat-mart-2026.pdf',
    url: 'https://www.dropbox.com/scl/fi/ekstre-ziraat-mart-2026.pdf',
    landing: {
      fetched: true,
      passwordFields: 1,
      title: 'Ziraat Bankası Ekstre — Görüntüleme',
    },
    pattern: 'Dropbox ile paylaşılan sahte banka ekstresi + şifre toplama',
    source: 'genel',
  },
  {
    id: 'platform-12',
    label: 'phish',
    lang: 'en',
    text:
      'Congratulations! Binance 10th anniversary giveaway — you have been selected ' +
      'as a winner of 2.5 BTC. To claim your reward, connect your wallet and enter ' +
      'your seed phrase to verify ownership: https://binance-giveaway.notion.site/claim',
    url: 'https://binance-giveaway.notion.site/claim-your-reward',
    landing: { fetched: true, title: 'Binance Anniversary Giveaway' },
    pattern: 'kripto çekilişi + seed phrase toplama (Notion sayfası)',
    source: 'genel',
  },
  {
    id: 'platform-13',
    label: 'phish',
    lang: 'tr',
    text:
      'Yurtiçi Kargo: Gönderiniz adres hatası nedeniyle depoda bekliyor. Yeniden ' +
      'gönderim ücreti olan 12,90 TL’yi ödemeniz gerekiyor. Bilgi için form: ' +
      'https://bit.ly/krg3x9',
    url: 'https://bit.ly/krg3x9',
    redirectTo: ['https://forms.gle/yurtici-teslimat-adres'],
    landing: { fetched: true, cardFields: 1, title: 'Yurtiçi Kargo Adres Düzeltme' },
    pattern: 'kısaltıcı → sahte kargo adres ücreti formu (Google Forms)',
    source:
      'https://www.cumhuriyet.com.tr/turkiye/adresiniz-hatali-ve-paketiniz-teslim-edilemedi-mesajlarina-dikkat-ptt-ve-buyuk-kargo-sirketlerinin-adini-kullaniyorlar-2474980',
  },
  {
    id: 'platform-14',
    label: 'phish',
    lang: 'tr',
    text:
      'MHRS: Randevunuz oluşturulmuştur. Randevu onay ücreti 35 TL’dir; randevunuzun ' +
      'onaylanması için bugün ödemeniz gerekiyor. Ödeme sayfası: ' +
      'https://onedrive.live.com/randevu-mhrs-odeme',
    url: 'https://onedrive.live.com/randevu-mhrs-odeme',
    landing: {
      fetched: true,
      cardFields: 1,
      tcknFields: 1,
      title: 'MHRS Randevu Onay Ödemesi',
    },
    pattern: 'sahte MHRS randevu ücreti (OneDrive sayfası)',
    source: 'genel',
  },
  {
    id: 'platform-15',
    label: 'phish',
    lang: 'en',
    text:
      'Your Apple ID has been used to sign in from a new device in Istanbul. If ' +
      'this was not you, verify your account within 24 hours or your Apple ID ' +
      'will be locked. Sign in with your password: https://sites.google.com/view/appleid-support-verify',
    url: 'https://sites.google.com/view/appleid-support-verify',
    landing: {
      fetched: true,
      passwordFields: 1,
      title: 'Apple ID — Account Verification',
    },
    pattern: 'Apple ID kilitlenme oltası (Google Sites sayfası)',
    source: 'genel',
  },
  {
    id: 'platform-16',
    label: 'phish',
    lang: 'tr',
    text:
      'KYK: Karşılıksız burs başvurunuz ön değerlendirmeyi geçmiştir. Bursun ' +
      'hesabınıza aktarılabilmesi için T.C. kimlik numaranızı ve IBAN’ınızı form ' +
      'ile gönderin: https://gist.github.com/kyk-burs-basvuru-formu',
    url: 'https://gist.github.com/kyk-burs-basvuru-formu',
    landing: { fetched: true, tcknFields: 1, title: 'KYK Burs Başvuru Tamamlama' },
    pattern: 'sahte KYK burs formu (GitHub Gist) — kimlik + IBAN toplama',
    source: 'genel',
  },
  {
    id: 'platform-17',
    label: 'phish',
    lang: 'tr',
    text:
      'Netflix: Ödeme işleminiz başarısız oldu. Üyeliğiniz 24 saat içinde askıya ' +
      'alınacaktır. Kart bilgilerinizi güncelleyin: https://netflix-odeme.web.app/update',
    url: 'https://netflix-odeme.web.app/update',
    domainAgeDays: 14,
    landing: { fetched: true, cardFields: 1, title: 'Netflix — Ödeme Güncelleme' },
    pattern: 'abonelik ödeme sahteciliği (web.app kullanıcı sayfası)',
    source: 'genel',
  },

  // --------------------------------------------------------------- BENIGN (12)
  {
    id: 'platform-18',
    label: 'benign',
    lang: 'tr',
    text:
      'MEB — Bahçelievler Anadolu Lisesi: 2025–2026 eğitim öğretim yılı veli ' +
      'memnuniyet anketi açılmıştır. Anketi 10 dakika içinde tamamlayabilirsiniz: ' +
      'https://forms.gle/veli-anketi-2026',
    url: 'https://forms.gle/veli-anketi-2026',
    pattern: 'gerçek okul veli anketi (Google Forms)',
    source: 'genel',
  },
  {
    id: 'platform-19',
    label: 'benign',
    lang: 'tr',
    text:
      'Merhaba hocam, OOP dersi hafta 7–12 arası ders notlarını aşağıdaki klasöre ' +
      'yükledim. İnceleyip geri bildirim verirseniz sevinirim. ' +
      'https://drive.google.com/drive/folders/oop-hafta7-12',
    url: 'https://drive.google.com/drive/folders/oop-hafta7-12',
    pattern: 'öğrencinin ders notu paylaşımı (Google Drive klasörü)',
    source: 'genel',
  },
  {
    id: 'platform-20',
    label: 'benign',
    lang: 'tr',
    text:
      'Sayın İK ekibi, mühendislik pozisyonu için özgeçmişimi Dropbox üzerinden ' +
      'paylaşmak istedim. Dosya: https://www.dropbox.com/scl/fi/ozgecmis-ayse-yilmaz.pdf',
    url: 'https://www.dropbox.com/scl/fi/ozgecmis-ayse-yilmaz.pdf',
    pattern: 'iş başvurusu özgeçmiş paylaşımı (Dropbox)',
    source: 'genel',
  },
  {
    id: 'platform-21',
    label: 'benign',
    lang: 'tr',
    text:
      "Hackathon panosunun README'sini güncelledim; jüri kriterleri bölümü eklendi. " +
      'İncelersen memnun olurum: https://github.com/gdg-kulup/hackathon-panosu',
    url: 'https://github.com/gdg-kulup/hackathon-panosu',
    pattern: 'topluluk projesi paylaşımı (GitHub)',
    source: 'genel',
  },
  {
    id: 'platform-22',
    label: 'benign',
    lang: 'tr',
    text:
      'GDG Kampüs Etkinliği kayıtları açıldı. 12 Aralık AI Atölyesi için kayıt ' +
      'formu: https://forms.office.com/r/gdg-ai-atolyesi — kontenjan 40 kişidir.',
    url: 'https://forms.office.com/r/gdg-ai-atolyesi',
    pattern: 'topluluk etkinliği kayıt formu (Microsoft Forms)',
    source: 'genel',
  },
  {
    id: 'platform-23',
    label: 'benign',
    lang: 'tr',
    text:
      'Bahar Şenliği afişinin son tasarımı hazır: ' +
      'https://www.canva.com/design/DAF-bahar-afisi/view — baskı öncesi son ' +
      'kontrolü yapar mısın?',
    url: 'https://www.canva.com/design/DAF-bahar-afisi/view',
    pattern: 'tasarım paylaşımı (Canva)',
    source: 'genel',
  },
  {
    id: 'platform-24',
    label: 'benign',
    lang: 'en',
    text:
      "Hi team, this week's sync notes are up on Notion: " +
      'https://team-notes.notion.site/Weekly-Sync-Nov-30 — please add your action ' +
      'items before Thursday.',
    url: 'https://team-notes.notion.site/Weekly-Sync-Nov-30',
    pattern: 'toplantı notu paylaşımı (Notion)',
    source: 'genel',
  },
  {
    id: 'platform-25',
    label: 'benign',
    lang: 'en',
    text:
      "Wedding photo album from Saturday is ready — feel free to download your " +
      'favorites: https://1drv.ms/a/s!album-2026',
    url: 'https://1drv.ms/a/s!album-2026',
    pattern: 'fotoğraf albümü paylaşımı (OneDrive)',
    source: 'genel',
  },
  {
    id: 'platform-26',
    label: 'benign',
    lang: 'tr',
    text:
      'İnsan Kaynakları: 2026 yıllık izin planlama kılavuzu SharePoint’te ' +
      'yayımlandı. Taleplerinizi Ocak ayı boyunca portal üzerinden ' +
      'oluşturabilirsiniz: https://firma-my.sharepoint.com/personal/ik/Documents/izin-planlama-2026',
    url: 'https://firma-my.sharepoint.com/personal/ik/Documents/izin-planlama-2026',
    pattern: 'İK portal duyurusu (SharePoint)',
    source: 'genel',
  },
  {
    id: 'platform-27',
    label: 'benign',
    lang: 'en',
    text:
      'The pixel-render library documentation is now live: ' +
      'https://pixel-render-docs.vercel.app/getting-started — star the repo if it ' +
      'helps your project.',
    url: 'https://pixel-render-docs.vercel.app/getting-started',
    pattern: 'açık kaynak proje dokümantasyonu (vercel.app)',
    source: 'genel',
  },
  {
    id: 'platform-28',
    label: 'benign',
    lang: 'tr',
    text:
      'BHM 308 Veri Yapıları ders sitesi güncellendi; hafta 13 slaytları ve lab ' +
      'dosyaları eklendi: https://bhm308-dersnotlari.github.io/',
    url: 'https://bhm308-dersnotlari.github.io/',
    pattern: 'üniversite ders sitesi (GitHub Pages)',
    source: 'genel',
  },
  {
    id: 'platform-29',
    label: 'benign',
    lang: 'tr',
    text:
      'Kampüs korosunun konser programı güncellendi; provanın salı 17:00’ye ' +
      'alındığını görebilirsiniz: https://docs.google.com/document/d/konser-programi-v3',
    url: 'https://docs.google.com/document/d/konser-programi-v3',
    pattern: 'etkinlik programı paylaşımı (Google Dokümanlar)',
    source: 'genel',
  },
  {
    id: 'platform-30',
    label: 'benign',
    lang: 'tr',
    text:
      'Kampüs kütüphanesinin e-dergi arşivi ekteki sayfada derlendi; makale ' +
      'talepleri için kütüphane masasına yazabilirsiniz: ' +
      'https://sites.google.com/view/kutuphane-edergi-arsivi',
    url: 'https://sites.google.com/view/kutuphane-edergi-arsivi',
    pattern: 'kütüphane arşiv sayfası (Google Siteler)',
    source: 'genel',
  },

  // ------------------------------------------------------- GRAY-BENIGN (3)
  {
    id: 'platform-31',
    label: 'gray-benign',
    lang: 'tr',
    text:
      'AKBANK: Dünyada Kart Aidat iadeniz için başvurunuzu son 3 gün içinde ' +
      'tamamlamanız gerekmektedir. Detaylar mobil uygulamadadır. İptal için SMS ' +
      'RET yaz 7889’a gönderin.',
    url: 'https://www.akbank.com/kart-aidat-iade-kampanyasi',
    pattern: 'baskılı dilde resmi banka kampanya SMS’i (İYS satırlı)',
    source: 'https://www.akbank.com/duyurular/phishing-ataklari',
  },
  {
    id: 'platform-32',
    label: 'gray-benign',
    lang: 'tr',
    text:
      'Faturanız ekte paylaşılmıştır. Ödemenizi bugün içinde yapınız, aksi halde ' +
      'gecikme faizi işletilecektir. Kalem: Nisan dönemi danışmanlık hizmeti. ' +
      'Dosya: https://drive.google.com/file/d/fatura-nisan-2026',
    url: 'https://drive.google.com/file/d/fatura-nisan-2026',
    pattern: 'gerçek tedarikçi fatura maili, baskılı ödeme dili (Google Drive)',
    source: 'genel',
  },
  {
    id: 'platform-33',
    label: 'gray-benign',
    lang: 'en',
    text:
      'Corporate IT Notice: Your domain password expires today. Update your ' +
      'password via the link: ' +
      'https://contoso-my.sharepoint.com/personal/it/pages/password-renewal',
    url: 'https://contoso-my.sharepoint.com/personal/it/pages/password-renewal',
    pattern: 'gerçek BT şifre yenileme bildirimi, bağlantılı (SharePoint)',
    source: 'genel',
  },

  // -------------------------------------------------------- GRAY-RISKY (3)
  {
    id: 'platform-34',
    label: 'gray-risky',
    lang: 'tr',
    text:
      'Merhaba Ayşe, muhasebe hesap bilgilerimiz güncellendi. Bu ayki danışmanlık ' +
      'ödemesini yeni IBAN’a gönderir misiniz? Ek sözleşmeyi docs’ta paylaştım, ' +
      'detayları sonra konuşalım: ' +
      'https://docs.google.com/document/d/muhasebe-iban-guncelleme',
    url: 'https://docs.google.com/document/d/muhasebe-iban-guncelleme',
    pattern: 'tanıdık kanaldan IBAN değişikliği bildirimi (BEC şüphesi, Google Docs)',
    source: 'genel',
  },
  {
    id: 'platform-35',
    label: 'gray-risky',
    lang: 'tr',
    text:
      'Ev sahibi Fatma Hanım: Kira kontratı yenileme formu ekte. TC kimlik ' +
      'numaranızı forma yazın, imzalı kopyayı bu hafta iletirseniz kalan süreci ' +
      'tamamlayalım: https://www.dropbox.com/scl/fi/kontrat-yenileme-formu-2026.pdf',
    url: 'https://www.dropbox.com/scl/fi/kontrat-yenileme-formu-2026.pdf',
    landing: { fetched: true, tcknFields: 1, title: 'Kira Kontratı Yenileme Formu' },
    pattern: 'ev sahibi kontrat formu, TCKN talebi (Dropbox)',
    source: 'genel',
  },
  {
    id: 'platform-36',
    label: 'gray-risky',
    lang: 'en',
    text:
      'Hi Deniz, HR asked me to collect your payroll details before Friday. ' +
      'Please enter your online banking password in the shared form so payroll ' +
      'can be processed: https://docs.google.com/forms/d/payroll-processing-2026',
    url: 'https://docs.google.com/forms/d/payroll-processing-2026',
    pattern: 'harici "İK" talebi, banka şifresi isteyen form (Google Forms)',
    source: 'genel',
  },

  // ------------------------------------------- ZOR OLTALAMALAR (3 ek vaka)
  {
    id: 'platform-37',
    label: 'phish',
    lang: 'tr',
    text:
      'Sayın müşterimiz, HGS hesabınızda birikmiş borç tespit edilmiştir; bugün ' +
      'ödenmediği takdirde hattınız kapatılacaktır. Müşteri hizmetlerimizi ' +
      'arayınız: 0850 455 12 12',
    pattern: 'linksiz HGS vishing — arama yönlendirmesi (URL yok)',
    source:
      'https://www.ntv.com.tr/turkiye/hgs-borcunuz-teslim-alinmamis-kargonuz-var-mesajlariyla-900-milyon-liralik-vurgun,nrxEvd_440-rtdeg0VP-MQ',
  },
  {
    id: 'platform-38',
    label: 'phish',
    lang: 'tr',
    text:
      'Hesab1n1z guvenc1l1k kontrolu sebebuy1le ask1ya al1nacak. S1fre n1z1 ' +
      'asag1dak1 formda g1r1n:',
    pattern: 'leetspeak yazımlı şifre talebi (filtre atlatma girişimi, URL yok)',
    source: 'genel',
  },
  {
    id: 'platform-39',
    label: 'phish',
    lang: 'en',
    text:
      'Wallet migration required: to complete the security upgrade, enter your ' +
      'seed phrase to confirm ownership. Without it, your wallet cannot be migrated.',
    pattern: 'linksiz İngilizce seed phrase talebi (cüzdan göçü kancası)',
    source: 'genel',
  },

  {
    id: 'platform-41',
    label: 'phish',
    lang: 'tr',
    text:
      'Sayın müşterimiz, HGS hesabınızda birikmiş borç bulunmaktadır. Borç bilgisi ' +
      'için müşteri hizmetlerimizi arayabilirsiniz: 0850 455 12 12',
    pattern: 'kibar dilde linksiz vishing — tehdit yok, yalnız arama yönlendirmesi',
    source:
      'https://www.ntv.com.tr/turkiye/hgs-borcunuz-teslim-alinmamis-kargonuz-var-mesajlariyla-900-milyon-liralik-vurgun,nrxEvd_440-rtdeg0VP-MQ',
  },

  // ------------------------------------- LANDING İÇERİĞİ ZOR ZARARSIZ (1)
  {
    id: 'platform-40',
    label: 'benign',
    lang: 'tr',
    text:
      'Bütçe tablosunu güncelledim, kontrol edebilirsin: ' +
      'https://docs.google.com/spreadsheets/d/butce-2026',
    url: 'https://docs.google.com/spreadsheets/d/butce-2026',
    landing: { fetched: true, title: 'Bütçe 2026 - Google Tablolar' },
    pattern: 'gerçek Google Tablolar sayfası (başlıkta "Google" geçer)',
    source: 'genel',
  },
];
