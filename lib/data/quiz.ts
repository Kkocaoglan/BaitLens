// lib/data/quiz.ts
// "Sahte mi, gerçek mi?" eğitim oyunu soru bankası (F3). Antigravity (Gemini) üretti,
// mimar (Opus) gözden geçirdi. Tüm kurum adları, numaralar ve bağlantılar kurgusaldır.
export interface QuizItem {
  id: string;
  channel: 'sms' | 'eposta' | 'whatsapp';
  sender: string;
  text: string;
  answer: 'sahte' | 'gercek';
  clues: string[];
  explanation: string;
  // i18n: İngilizce ipucu/açıklamalar (lib/data/quiz-en.ts → QUIZ_EN[id]);
  // EN modda varsa gösterilir, yoksa Türkçe kalır. Öğe verileri değişmez.
  cluesEn?: string[];
  explanationEn?: string;
}

export const QUIZ_ITEMS: QuizItem[] = [
  {
    id: 'q1',
    channel: 'sms',
    sender: '+90 555 010 24 89',
    text: 'Hızlı Kargo: 849201 takip numaralı paketiniz adres eksikliği nedeniyle dağıtılamadı. 19,90 TL yeniden gönderim ücretini ödemek için hemen tıklayın: https://ornek-hizlikargo-odeme.example.com',
    answer: 'sahte',
    clues: [
      'Mesaj kurumsal başlık yerine bireysel bir cep numarasından gelmiş.',
      'Bağlantı adresi Hızlı Kargo’nun resmi sitesi değil, sahte bir alan adı.',
      'Küçük bir ücret bahanesiyle kredi kartı bilgilerinizi almaya çalışıyor.'
    ],
    explanation:
      'Dolandırıcılar 19,90 TL gibi düşük tutarlar isteyerek dikkatinizi dağıtır; amaç kart bilgilerinizi ve onay kodunuzu ele geçirmektir. Kargo durumunu her zaman firmanın resmi sitesinden kontrol edin.'
  },
  {
    id: 'q2',
    channel: 'sms',
    sender: 'YILDIZMARKET',
    text: 'Yıldız Market’te hafta sonuna özel tüm temizlik ürünlerinde %30 indirim! Fırsatlar mağazalarımızda ve ornekmarket.com.tr adresinde. SMS almak istemiyorsanız RET YILDIZ yazıp 0000’a ücretsiz gönderebilirsiniz. Mersis: 0123456789000011',
    answer: 'gercek',
    clues: [
      'Ticari iletilerde zorunlu olan SMS RET seçeneği ve Mersis numarası yer alıyor.',
      'Bağlantı adresi markanın resmi alan adıyla (ornekmarket.com.tr) uyumlu.',
      'Kişisel bilgi, şifre veya acil ödeme talep edilmiyor.'
    ],
    explanation:
      'İzinli ticari tanıtım mesajlarında firma adı, Mersis numarası ve ret imkanı bulunur. Bu mesajda kullanıcıyı aceleye getiren veya hassas bilgi isteyen bir tuzak yoktur.'
  },
  {
    id: 'q3',
    channel: 'whatsapp',
    sender: '+90 541 012 34 56',
    text: 'Anne benim telefonum bozuldu, tamire verdim. Bu arkadaşımın numarası, geçici kullanıyorum. Akşama kadar acil 6.500 TL lazım, TR12 0000 0000 0000 0000 0000 01 IBAN’ına (Ali Kaya adına) atabilir misin?',
    answer: 'sahte',
    clues: [
      'Bilinmeyen bir numaradan yakınınızmış gibi yazılıyor.',
      'Para transferi üçüncü bir kişinin adına kayıtlı farklı bir IBAN’a isteniyor.',
      'Aciliyet vurgusu yaparak sesli doğrulama yapmanızı engellemeye çalışıyor.'
    ],
    explanation:
      'Yakınlarınızın yeni bir numaradan acil para istemesi çok yaygın bir WhatsApp dolandırıcılığıdır. Eski numarayı arayarak veya görüntülü teyit almadan kesinlikle para göndermeyin.'
  },
  {
    id: 'q4',
    channel: 'sms',
    sender: 'ORNEKBANK',
    text: '29.11.2026 tarihinde 4582 ile biten Örnek Bank kartınızla 785,00 TL tutarında Yıldız Market harcaması yapılmıştır. İşlem size ait değilse 444 0 000 numaralı çağrı merkezimizi arayınız.',
    answer: 'gercek',
    clues: [
      'Onaylı banka başlığı (ORNEKBANK) ile gönderilmiş.',
      'Mesaj içinde tıklanacak herhangi bir web bağlantısı bulunmuyor.',
      'Şifre veya SMS kodu istemiyor, yalnızca işlem size ait değilse resmi numarayı aramanızı söylüyor.'
    ],
    explanation:
      'Bankaların gönderdiği standart harcama bilgilendirmeleri kısa ve nettir; şifre girilecek bir link içermez. Harcamayı siz yapmadıysanız bankanın bilinen resmi numarasından iletişime geçmelisiniz.'
  },
  {
    id: 'q5',
    channel: 'sms',
    sender: '+90 532 019 88 41',
    text: 'HGS BİLDİRİM: Ödenmemiş 142,50 TL otoyol geçiş borcunuz bulunmaktadır. Yasal takip ve icra işlemi başlamadan hemen ödemek için: https://hgs-borc-sorgula.invalid/odeme',
    answer: 'sahte',
    clues: [
      'Resmi HGS hizmeti yerine sıradan bir cep telefonu numarasından gönderilmiş.',
      'Bağlantı adresi resmi kamu veya banka alan adı değil (.invalid).',
      'İcra tehdidiyle panik yaratarak düşünmeden ödeme yapmanızı hedefliyor.'
    ],
    explanation:
      'Sahte HGS borcu mesajları icra korkusuyla kullanıcıları sahte ödeme sayfalarına yönlendirir. HGS borçlarınızı yalnızca e-Devlet veya bankanızın resmi uygulaması üzerinden sorgulayın.'
  },
  {
    id: 'q6',
    channel: 'sms',
    sender: 'MHRS',
    text: 'Sayın Deniz Demir, 30.11.2026 saat 10:30 tarihli Örnek Şehir Hastanesi İç Hastalıkları randevunuzu hatırlatırız. Randevu işlemlerinizi mhrs.gov.tr veya e-Devlet üzerinden yönetebilirsiniz.',
    answer: 'gercek',
    clues: [
      'Resmi MHRS gönderici başlığı kullanılmış ve adınıza özel randevu bilgisi içeriyor.',
      'Yalnızca resmi devlet uzantısı (.gov.tr) ve e-Devlet işaret ediliyor.',
      'Ücret, kart bilgisi veya şifre girişi talep edilmiyor.'
    ],
    explanation:
      'MHRS randevu hatırlatma mesajları bilgilendirme amaçlıdır ve doğrudan kamu (.gov.tr) kanallarını referans verir. Ödeme ya da kişisel bilgi doğrulaması istemediği için güvenilirdir.'
  },
  {
    id: 'q7',
    channel: 'eposta',
    sender: 'e-Tebligat Bilgilendirme <tebligat@ornek-uyap-dosya.invalid>',
    text: 'Konu: Hakkınızda Açılan İcra Takip Dosyası (2026/4819)\nSayın Muhatap, adınıza icra takip dosyası açılmıştır. Haciz işlemini durdurmak ve dosya evraklarını görüntülemek için 12 saat içinde giriş yapınız: https://ornek-uyap-dosya.invalid/sorgu',
    answer: 'sahte',
    clues: [
      'Gönderen adresi resmi .gov.tr uzantısı yerine sahte bir alan adı kullanıyor.',
      'İsimsiz olarak "Sayın Muhatap" diye hitap ediyor.',
      'Haciz korkusu ve 12 saatlik kısa süre baskısı uyguluyor.'
    ],
    explanation:
      'Resmi icra ve tebligat bildirimleri rastgele e-posta adreslerinden ve sahte linklerle yapılmaz. Adınıza açılmış bir dava veya icra dosyası olup olmadığını doğrudan e-Devlet üzerinden kontrol etmelisiniz.'
  },
  {
    id: 'q8',
    channel: 'sms',
    sender: 'ORNEKBANK',
    text: 'GÜVENLİK UYARISI: Hesabınıza yeni bir cihazdan (İstanbul, Mobil) giriş yapılmaya çalışılıyor. Tek kullanımlık doğrulama kodunuz: 749201. Bu kodu Örnek Bank çalışanları dahil kimseyle paylaşmayın. İşlem size ait değilse 444 0 000 numaralı çağrı merkezimizi arayın.',
    answer: 'gercek',
    clues: [
      'Korkutucu görünse de mesajda tıklanacak hiçbir bağlantı (link) yer almıyor.',
      'Doğrulama kodunu banka çalışanları dahil kimseyle paylaşmamanız açıkça vurgulanıyor.',
      'Şüpheli durumda yalnızca bankanın resmi çağrı merkezi numarasını aramanızı istiyor.'
    ],
    explanation:
      'Yeni cihaz girişi ve tek kullanımlık şifre (OTP) uyarısı panik yaratabilir ancak bu SMS’in kendisi gerçektir. Bu girişi siz yapmadıysanız şifreniz ele geçirilmiş olabilir; hemen resmi uygulamadan şifrenizi değiştirin ve bankayı arayın.'
  },
  {
    id: 'q9',
    channel: 'eposta',
    sender: 'Vergi İade Merkezi <iade@ornek-vergi-iade.example.com>',
    text: 'Konu: 4.850,00 TL Vergi İadeniz Onaylandı\nSayın Vatandaşımız, 2025 yılı fazla ödenen vergi iadenizin kartınıza aktarılması için 24 saat içinde kimlik ve banka kartı bilgilerinizi doğrulayın: https://ornek-vergi-iade.example.com/form',
    answer: 'sahte',
    clues: [
      'Kamu kurumu izlenimi verilse de alan adı .gov.tr değil (.example.com).',
      'Vergi iadesi bahanesiyle kredi/banka kartı bilgileri talep ediliyor.',
      '24 saatlik acil süre sınırı konulmuş.'
    ],
    explanation:
      'Kamu kurumları vergi iadesi için e-posta gönderip kredi kartı bilgisi istemez. Tüm vergi ve iade işlemlerinizi yalnızca resmi e-Devlet kapısı üzerinden takip etmelisiniz.'
  },
  {
    id: 'q10',
    channel: 'sms',
    sender: 'HIZLIKARGO',
    text: 'Sayın Deniz Demir, 9182736450 takip numaralı gönderiniz şubemizden yola çıkmıştır. Teslimat durumunu hizlikargo.com.tr üzerinden veya mobil uygulamamızdan takip edebilirsiniz.',
    answer: 'gercek',
    clues: [
      'Kurumsal kısa başlık (HIZLIKARGO) ve adınıza düzenlenmiş takip bilgisi içeriyor.',
      'Ödeme talebi, ek ücret uyarısı veya şüpheli kısaltılmış bağlantı yok.',
      'Firmanın kendi resmi web adresini (hizlikargo.com.tr) ve uygulamasını belirtiyor.'
    ],
    explanation:
      'Standart kargo yola çıktı bildirimleri sizden para veya kart bilgisi talep etmez. Yine de bağlantı içeren durumlarda adresi tarayıcıya kendiniz yazarak kontrol etmek en güvenli yöntemdir.'
  },
  {
    id: 'q11',
    channel: 'eposta',
    sender: 'Örnek Bank Kurumsal Güvenlik <guvenlik@ornekbannk.example.com>',
    text: 'Konu: Güvenlik Politikası Güncellemesi - Oturum Doğrulaması\n[Örnek Bank Logosu]\nSayın Müşterimiz, BDDK düzenlemeleri kapsamındaki güvenlik güncellemeleri nedeniyle dijital bankacılık erişiminizin kesintiye uğramaması için kimlik doğrulamanızı tamamlamanız gerekmektedir. İşleminizi https://sube.ornekbannk.example.com/dogrulama adresinden gerçekleştirebilirsiniz.\nSaygılarımızla, Örnek Bank A.Ş. Güvenlik Merkezi',
    answer: 'sahte',
    clues: [
      'Resmi dil ve logo kullanılsa da alan adında "ornekbank" yerine çift "n" harfiyle "ornekbannk" yazılmış.',
      'Gerçek banka adresi ornekbank.com.tr iken burada farklı ve yanıltıcı bir alan adı (.example.com) kullanılmış.',
      'Resmi düzenleme bahanesiyle kullanıcıyı bağlantı üzerinden giriş yapmaya yönlendiriyor.'
    ],
    explanation:
      'Profesyonel görünümlü oltalama e-postaları kurumsal dili ve logoları birebir taklit eder; tek fark alan adındaki küçük bir harf hilesidir. Oturum açmadan önce gönderici ve bağlantı alan adını harf harf kontrol edin.'
  },
  {
    id: 'q12',
    channel: 'whatsapp',
    sender: '+90 507 014 77 92',
    text: 'Merhabalar, Yapay Zeka Destekli Borsa VIP Grubumuza özel davetlisiniz! Günlük %15 garantili kazanç fırsatını kaçırmayın. İlk yatırımınıza özel hediye bakiyenizi hemen almak için tıklayın: https://ornek-vip-yatirim.example.com',
    answer: 'sahte',
    clues: [
      'Finansal piyasalarda mümkün olmayan "günlük %15 garantili kazanç" vaadi sunuyor.',
      'Tanımadığınız bir numaradan istenmeyen davet mesajı gelmiş.',
      'Resmi olmayan bir yatırım linkine yönlendiriyor.'
    ],
    explanation:
      'Sosyal medya ve WhatsApp üzerinden "garantili yüksek kazanç" vaat eden yatırım grupları sahte platformlarla paranızı veya hesap bilgilerinizi çalmayı amaçlar. Yatırım işlemlerinizi yalnızca lisanslı kurumlar üzerinden yapın.'
  },
  {
    id: 'q13',
    channel: 'eposta',
    sender: 'Kampüs Üniversitesi Öğrenci İşleri <ogrenciisleri@kampusuniversitesi.edu.tr>',
    text: 'Konu: 2026-2027 Güz Dönemi Final Sınav Takvimi\nDeğerli Öğrencilerimiz, final sınav takvimimiz ilan edilmiştir. Sınav salonu ve saat bilgilerinize her zaman kullandığınız obs.kampusuniversitesi.edu.tr adresindeki Öğrenci Bilgi Sistemi üzerinden ulaşabilirsiniz. Başarılar dileriz.',
    answer: 'gercek',
    clues: [
      'Üniversitelere özel resmi .edu.tr uzantılı adresten gönderilmiş.',
      'Doğrudan şifre isteyen bir form yerine bilinen Öğrenci Bilgi Sistemi adresini belirtiyor.',
      'Panik yaratan bir tehdit veya acil bilgi talebi bulunmuyor.'
    ],
    explanation:
      'Okulun resmi .edu.tr alan adından gelen ve olağan eğitim süreçlerini duyuran e-postalar güvenilirdir. Yine de sisteme giriş yaparken tarayıcınızdaki yer imini kullanmak iyi bir alışkanlıktır.'
  },
  {
    id: 'q14',
    channel: 'whatsapp',
    sender: '+90 533 018 55 09',
    text: 'Selam, az önce telefonla aradım ulaşamadım. Yanlışlıkla senin telefonuna benim 6 haneli SMS doğrulama kodumu göndermişim, hesabıma giremiyorum. Gelen kodu buraya hemen yazabilir misin?',
    answer: 'sahte',
    clues: [
      'Başkasına ait olduğu iddia edilen 6 haneli SMS doğrulama kodunu istiyor.',
      'Bu kodu paylaşmanız kendi hesabınızın ele geçirilmesine yol açar.',
      'Aciliyet yaratarak düşünmeden kodu iletmenizi bekliyor.'
    ],
    explanation:
      'Saldırganlar sizin hesabınıza giriş yapmaya çalışırken telefonunuza gelen onay kodunu "yanlışlıkla size geldi" bahanesiyle ister. Telefonunuza gelen doğrulama kodlarını hiçbir koşulda kimseyle paylaşmayın.'
  }
];
