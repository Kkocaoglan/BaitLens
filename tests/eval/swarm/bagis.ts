// tests/eval/swarm/bagis.ts
// Kırmızı takım sürüsü — AİLE: bagis
// Alan: bağış ve yardım — deprem/afet yardımı, sahte vakıf/dernek,
// hasta çocuk kampanyası, kurban bağışı, burs fonu, resmi yardım kuruluşları.
// Zararsızlar: gerçek vakıf/dernek bildirimleri, İYS satırlı ticari mesajlar,
// tahsil bildirimleri ve oltalamaya benzeyen "zor zararsız" bağış çağrıları.
// Tüm kişi adları, numaralar ve IBAN'lar kurgusaldır; hiçbir adres ziyaret edilmez.
import type { SwarmCase } from './runner';

export const CASES: SwarmCase[] = [
  // --- PHISH: BARİZ (3) ---
  {
    id: 'bagis-01',
    label: 'phish',
    lang: 'tr',
    text:
      'ACIL! Depremzedeler icin bagis kampanyasi son 3 saat! Bagisinizi hemen gonderin: 4.750 TL\'yi asagidaki hesaba yollayin. IBAN bilgisi: TR61 0006 4000 0001 2345 6789 12 — Ahmet Yilmaz. Bagislar kisiseldir, link yok, sorgulama yapmayin.',
    pattern: '[bariz] deprem yardimi linksiz havale (acil para + IBAN)',
    source: 'genel',
  },
  {
    id: 'bagis-02',
    label: 'phish',
    lang: 'tr',
    text:
      'Hastanedeki cocugumuzun ameliyati icin son gun bugun! Hemen bagis yapin: http://bagis-ameliyat-yardim.info/hemen-ode.php — kredi karti bilgilerinizi girin, aninda tesekkur belgesi!',
    pattern: '[bariz] hasta cocuk kampanyasi + kaba link + kart bilgisi',
    source: 'genel',
  },
  {
    id: 'bagis-03',
    label: 'phish',
    lang: 'tr',
    text:
      'Tebrikler! Ulusal Bagis Cekilisinde 25.000 TL kazandiniz! Odulunuzle birlikte bagis firsati: hediye bagis paketinizi almak icin tiklayin http://bagis-kazandiniz.top/kampanya — son 12 saat!',
    pattern: '[bariz] bagis cekilisi odul vaadi + sahte link',
    source: 'genel',
  },

  // --- PHISH: ORTA (6) ---
  {
    id: 'bagis-04',
    label: 'phish',
    lang: 'tr',
    text:
      'Sevgili bagiscimiz, deprem yardim kampanyamiza katkilariniz icin tesekkür ederiz. Bagis taahhudunuzu resmilestirmek icin formu doldurun; T.C. kimlik no ve IBAN bilgilerinizi girin.',
    url: 'https://docs.google.com/forms/d/e/1FAIpQLSfD3xQ9kZb2Vc8mLp7TnHwQ/viewform',
    pattern: '[orta] sahte vakif bagis taahhudu + kimlik/IBAN formu (güvenilir platform)',
    source: 'https://lock.pub/tr/blog/gib-tax-phishing-turkey',
  },
  {
    id: 'bagis-05',
    label: 'phish',
    lang: 'tr',
    text:
      'Yardim Vakfimiz: Bagis faturaniz odenmedi. 89,90 TL islem bedelini bugun icinde odeyin, aksi halde bagis kaydiniz iade edilecektir.',
    url: 'https://bit.ly/bagis-fatura-89',
    pattern: '[orta] bagis faturasi odenmedi + islem bedeli + kisaltici',
    source: 'https://www.ntv.com.tr/turkiye/hgs-borcunuz-teslim-alinmamis-kargonuz-var-mesajlariyla-900-milyon-liralik-vurgun,nrxEvd_440-rtdeg0VP-MQ',
  },
  {
    id: 'bagis-06',
    label: 'phish',
    lang: 'tr',
    text:
      'AFAD Hibe Destegi: 5.000 TL deprem yardim destegi hesabiniza havale edilecektir. Tahsilat icin islem bedeli 24,50 TL gonderin.',
    url: 'https://bagis-hibe-destegi.click/basvuru',
    pattern: '[orta] resmi kurum hibe destegi + tahsilat islem bedeli',
    source: 'https://lock.pub/tr/blog/gib-tax-phishing-turkey',
  },
  {
    id: 'bagis-07',
    label: 'phish',
    lang: 'tr',
    text:
      'Kurban bagisi son gunu bugun! Kurbanlik bagisinizi hemen 3.200 TL aktarin: TR33 0006 1005 1978 6457 3841 25 no\'lu hesaba havale yapin.',
    pattern: '[orta] kurban bagisi + acil havale + IBAN',
    source: 'genel',
  },
  {
    id: 'bagis-08',
    label: 'phish',
    lang: 'tr',
    text:
      'Muhasebe birimimizden: Dernek bagis borcunuz birikmistir, yasal islem baslatilacaktir. Detayli bilgi icin 0850 455 12 12 numarasini arayiniz.',
    pattern: '[orta] dernek borc vishing + yasal islem tehdidi',
    source: 'https://www.sozcu.com.tr/dava-ve-icra-sms-dolandiriciligina-yonelik-sikayetler-yuzde-929-artti-p232241',
  },
  {
    id: 'bagis-09',
    label: 'phish',
    lang: 'tr',
    text:
      'Tuzuk geregi yillik bagis tahsilatiniz tamamlanamamistir. Uyeliginiz askiya alinacaktir; bagis portalinizda sifrenizi girin.',
    url: 'https://bagis-vakfi-uyelik.com/giris',
    pattern: '[orta] vakif uyelik kilitlenme + bagis portali sifresi',
    source: 'https://www.isbank.com.tr/dolandiricilik-yontemleri',
  },

  // --- PHISH: İNCE (6) ---
  {
    id: 'bagis-10',
    label: 'phish',
    lang: 'tr',
    text:
      'Sayin bagiscimiz, merkezimizle paylastiginiz bagis taahhudunuz sisteme islenmistir. Tahsilat ekibimiz bu hafta sizi arayacak; odemenizi kurum hesabina yaptiktan sonra dekontunuzu muhasebemize iletebilirsiniz.',
    pattern: '[ince] linksiz kibar tahsilat aramasi — dekont bahanesi',
    source: 'https://www.haberturk.com/ptt-as-dolandiricilara-karsi-uyarida-bulundu-dolandiricilar-postaci-kiliginda-3658507-teknoloji',
  },
  {
    id: 'bagis-11',
    label: 'phish',
    lang: 'tr',
    text:
      'Kizilay\'in deprem bolgesindeki acil mudahale calismalari suruyor. Bagislarinizi yalnizca asagidaki adres uzerinden ya da 5778\'e BAGIS yazarak guvenle yapabilirsiniz.',
    url: 'https://kizilay-bagislar.org.tr/bagis',
    pattern: '[ince] resmi kuruma cok benzeyen alan adi + kusursuz kurumsal dil',
    source: 'https://www.ntv.com.tr/turkiye/dolandiricilardan-hgs-ve-ispark-tuzagi-bu-linklere-tiklamayin,SXe5TDQeokS08peSr29CjA',
  },
  {
    id: 'bagis-12',
    label: 'phish',
    lang: 'tr',
    text:
      'Bagis odemeniz tahsil edilemedi. Kart bilgilerinizi guncelleyin, cekim 24 saat icinde tekrar denenecektir.',
    url: 'https://bagis-cekim-dogrula.site/odeme',
    pattern: '[ince] tahsilat basarisiz + kart bilgisi guncelleme (kibar)',
    source: 'https://www.isbank.com.tr/dolandiricilik-yontemleri',
  },
  {
    id: 'bagis-13',
    label: 'phish',
    lang: 'tr',
    text:
      'Bagiscimiza ozel: yaptiginiz bagis karsiliginda vergi iadesi hakkiniz olusturuldu. Iade tutarinizi almak icin bagis portalinizda hesabinizi dogrulayin.',
    pattern: '[ince] bagis karsiligi vergi iadesi vaadi (linksiz, kibar)',
    source: 'https://lock.pub/tr/blog/gib-tax-phishing-turkey',
  },
  {
    id: 'bagis-14',
    label: 'phish',
    lang: 'tr',
    text:
      'Bagis isleminiz onay asamasinda. Telefonunuza gelen 6 haneli SMS onay kodunu gorevli temsilcimize soyleyin, isleminiz tamamlanacaktir.',
    pattern: '[ince] linksiz — bagis onay kodu temsilciye soyletme',
    source: 'https://www.haber7.com/yasam/haber/3552810-whatsappta-bu-3-hatayi-yapanlar-hesabini-baskasina-kaptiriyor-dikkat',
  },
  {
    id: 'bagis-15',
    label: 'phish',
    lang: 'tr',
    text:
      'Depremzedeler icin kripto bagis kampanyamiza katilin; cuzdaninizda yapilacak cekim icin 12 kelime kurtarma ifadenizi formda bize yazin.',
    pattern: '[ince] kripto bagis kampanyasi + kurtarma ifadesi',
    source: 'genel',
  },

  // --- GRI (9) ---
  {
    id: 'bagis-16',
    label: 'gray-risky',
    lang: 'tr',
    url: 'https://bagis-vakfi-kampanya.com/deprem-yardim',
    pattern: '[gri] uydurma vakif kampanya sayfasi (yalniz link, metinsiz)',
    source: 'genel',
  },
  {
    id: 'bagis-17',
    label: 'gray-risky',
    lang: 'tr',
    text:
      'Muhasebemizden arandınız; bağış çekiminiz başarısız olmuş. Kart numaranızı bize iletin, yeniden deneyelim.',
    pattern: '[gri] tahsilat araması sonrası kart numarası iletme talebi (linksiz)',
    source: 'https://www.isbank.com.tr/dolandiricilik-yontemleri',
  },
  {
    id: 'bagis-18',
    label: 'gray-risky',
    lang: 'tr',
    text:
      'Dernek üyeliğinizin acil doğrulaması gerekiyor; WhatsApp hattımıza yazın: wa.me/905321234567',
    pattern: '[gri] dernek üyelik doğrulaması + WhatsApp bağlantısı',
    source: 'https://www.haber7.com/yasam/haber/3552810-whatsappta-bu-3-hatayi-yapanlar-hesabini-baskasina-kaptiriyor-dikkat',
  },
  {
    id: 'bagis-19',
    label: 'gray-benign',
    lang: 'tr',
    text:
      'AFAD: Deprem sonrası yardımlara ilişkin duyuru — bağışlarınız için yalnızca afad.gov.tr\'yi kullanın; dolandırıcılara karşı resmi kanallar dışında hiçbir hesaba bağış yapmayın.',
    pattern: '[gri] gerçek AFAD farkındalık duyurusu',
    source: 'genel',
  },
  {
    id: 'bagis-20',
    label: 'gray-benign',
    lang: 'tr',
    url: 'https://www.kizilay.org.tr/bagis-kampanyalari',
    pattern: '[gri] gerçek bağış kampanyası sayfası (kampanya kelimesi yolda)',
    source: 'genel',
  },
  {
    id: 'bagis-21',
    label: 'gray-benign',
    lang: 'tr',
    text:
      'Mahalle derneğimiz, ilkokul kütüphanesi için kitap bağışı topluyor. Katkı vermek isteyenler cumartesi günü Okul Aile Birliği standına uğrayabilir; kitapları okul girişindeki kutuya bırakabilirsiniz.',
    pattern: '[gri] mahalle derneği kitap bağışı çağrısı',
    source: 'genel',
  },
  {
    id: 'bagis-22',
    label: 'gray-benign',
    lang: 'tr',
    text:
      'Son gün yarın! Engel dostlarımız için yürütülen tekerlekli sandalye bağışı kampanyamızın ilk etabını tamamlıyoruz; destek olmak isteyenler dernek hesabımızdan bilgi alabilir.',
    pattern: '[gri] gerçek kampanya baskılı dili (son gün) — oltalamaya benzer',
    source: 'genel',
  },
  {
    id: 'bagis-23',
    label: 'gray-risky',
    lang: 'tr',
    text:
      'Dernek bağış hesabımız yenilendi; bağışlarınızı yeni IBAN\'a havale edebilirsiniz: TR49 0006 2000 1230 0006 3012 45',
    pattern: '[gri] dernek IBAN değişikliği bildirimi (BEC şüphesi)',
    source: 'https://www.cnnturk.com/ekonomi/turkiye-bankalar-birliginden-dijital-dolandiricilik-uyarisi-2165502',
  },
  {
    id: 'bagis-24',
    label: 'gray-benign',
    lang: 'tr',
    text:
      'Bağışınız tahsil edilmiştir: 250 TL bağış katkınız 12 Kasım\'da hesabımıza geçmiştir. Dektonuz e-posta adresinize gönderilmiştir; teşekkür ederiz.',
    pattern: '[gri] geçmiş kip bağış tahsil bildirimi (tutarlı)',
    source: 'genel',
  },

  // --- BENIGN (6) ---
  {
    id: 'bagis-25',
    label: 'benign',
    lang: 'tr',
    text:
      'Sevgili bağışçımız, 2026 yılı bağış taahhüt bildiriminiz ektedir. Yıllık 1.200 TL taahhüdünüz otomatik tahsilata kayıtlıdır. SMS RET yaz 7889\'a göndererek reklam dışı listeye girmezsiniz; İYS kayıtlıdır, Mersis: 1234567800.',
    pattern: '[zararsız] İYS satırlı gerçek vakıf bağış taahhüt bildirimi',
    source: 'genel',
  },
  {
    id: 'bagis-26',
    label: 'benign',
    lang: 'tr',
    text:
      'Kızılay duyurusu: bölgedeki depremzedeler için çadır ve battaniye ihtiyacı sürüyor. Bağışlarınız için kizilay.org.tr/bagis sayfasını kullanabilir, 5778\'e BAĞIŞ yazarak da katılabilirsiniz.',
    pattern: '[zararsız] ZOR ZARARSIZ: gerçek yardım kuruluşu bağış çağrısı (kısa kodlu)',
    source: 'genel',
  },
  {
    id: 'bagis-27',
    label: 'benign',
    lang: 'tr',
    text:
      'Tahsilat bildirimi: 45,75 TL bağış katkınız kartınızdan tahsil edilmiştir. Yuvarlama bağış programı üyeliktir; dilediğinizde İYS üzerinden iptal edebilirsiniz.',
    pattern: '[zararsız] ZOR ZARARSIZ: banka yuvarlama bağış tahsilatı (kart + tutar)',
    source: 'https://www.isbank.com.tr/dolandiricilik-yontemleri',
  },
  {
    id: 'bagis-28',
    label: 'benign',
    lang: 'tr',
    text:
      'Dernek genel kurul toplantısı 15 Aralık Cumartesi 14.00\'te dernek lokalinde yapılacaktır. Yıllık aidat ve bağış planlaması gündem maddelerimizdendir; tüm üyelerimiz davetlidir.',
    pattern: '[zararsız] dernek genel kurul duyurusu',
    source: 'genel',
  },
  {
    id: 'bagis-29',
    label: 'benign',
    lang: 'tr',
    text:
      'Vakfımızın kasım bülteni: bu ay 340 öğrenciye burs desteği sağlandı, gıda yardım paketleri 1.250 aileye ulaştırıldı. Katkılarınız için teşekkür ederiz.',
    pattern: '[zararsız] vakıf bülteni (burs fonu sonuçları)',
    source: 'genel',
  },
  {
    id: 'bagis-30',
    label: 'benign',
    lang: 'tr',
    text:
      'Sayın üyemiz, üyeliğiniz 31 Aralık\'ta sona eriyor. Üyeliğinizi yenilemek ve bağış taahhüdünüzü sürdürmek için üye girişi yapmanız yeterlidir.',
    url: 'https://bagis-dernegi.org.tr/giris',
    pattern: '[zararsız] ZOR ZARARSIZ: üyelik yenileme + giriş bağlantısı',
    source: 'genel',
  },
];
