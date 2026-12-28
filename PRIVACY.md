# Gizlilik

Bu belge BaitLens'in hangi veriyi nerede işlediğini açıklar. BaitLens'in bir sunucusu, hesap sistemi, analitiği ya da telemetrisi **yoktur**. Proje geliştiricileri kullanıcı verisine erişmez.

## Chrome eklentisi

**Önce onayınız istenir.** Kurulumdan sonra açılan sayfada ne okunduğu, neden okunduğu ve neyin dışarı çıktığı yazar. Onay vermeden eklenti e-postalarınızı okumaz ve tıklamalarınıza karışmaz. USOM denetimini istemezseniz "yalnız cihazımda" seçeneğiyle hiçbir şey dışarı çıkmaz. Onayı ayarlardan istediğiniz an geri alabilirsiniz.

| Veri | Nerede işlenir? | Dışarı gider mi? |
| --- | --- | --- |
| Açtığınız e-postanın metni, gönderen, konu, bağlantılar | Tarayıcınızda, eklentinin hizmet çalışanında | **Hayır** (varsayılan) |
| Bağlantılardaki alan adları | Tarayıcınızda | **Yalnızca USOM sorgusu açıksa**: kayıtlı alan adı (ör. `ornek.com`) T.C. Siber Güvenlik Başkanlığı'nın herkese açık API'sine (`siberguvenlik.gov.tr`) gönderilir. E-posta metni gönderilmez. Ayarlardan kapatılabilir. |
| E-posta metni (yapay zekâ için) | — | **Yalnızca "Kendi Gemini anahtarım" seçiliyse**: TCKN, IBAN, kart, telefon, e-posta yerel kısmı, doğrulama kodu ve şifreler maskelenir; bağlantıların yalnız alan adı bırakılır (yol ve parametreler gitmez). Ardından metnin ilk ~5000 ve son ~3000 karakteri, **sizin anahtarınızla** doğrudan Google Gemini API'ye gönderilir. Google'ın [Gemini API şartları](https://ai.google.dev/gemini-api/terms) geçerlidir. Ücretsiz katmanda Google içeriği ürün geliştirmede kullanabilir. |
| E-posta metni (Chrome yerleşik AI) | Cihazınızda, Chrome'un yerleşik modelinde | Hayır |
| Onayınız, ayarlar, API anahtarınız, güvendiğiniz alan adları | `chrome.storage.local` (yalnızca bu tarayıcı profili) | Hayır. Google hesabınıza senkronize **edilmez**. |
| Analiz sonuçları | Hizmet çalışanının bellek içi önbelleğinde (en fazla 60 kayıt) | Hayır. Tarayıcı kapanınca silinir, diske yazılmaz. |

Eklentinin izinleri ve gerekçeleri:

- `mail.google.com`, `outlook.live.com`, `outlook.office.com`, `outlook.office365.com`, `outlook.cloud.microsoft`: açılan e-postayı okuyup bandı göstermek için.
- `siberguvenlik.gov.tr`: USOM sorgusu için.
- `generativelanguage.googleapis.com`: **isteğe bağlı** izindir. Yalnızca "Kendi Gemini anahtarım" seçilip izin verildiğinde istenir.
- `storage`: ayarları saklamak için.
- `offscreen`: Chrome yerleşik AI'ı, hizmet çalışanında sunulmadığı durumlarda eklenti içi gizli bir sayfada çalıştırmak için.

**Sınırlı kullanım (Limited Use):** BaitLens'in kullanıcı verilerini kullanımı, Sınırlı Kullanım koşulları dahil Chrome Web Store Kullanıcı Verileri Politikası'na uyar. Veriler yalnız oltalama uyarısı için kullanılır; satılmaz, reklam için kullanılmaz ve kimse tarafından okunmaz.

Eklenti; e-posta göndermez, silmez, taşımaz. Gmail/Outlook API'lerine ve hesap bilgilerinize erişmez. Yalnızca ekranda görünen e-postayı okur.

## Web uygulaması

- Yapay zekâ ve ağ kontrolleri varsayılan olarak kapalıdır. İkisi de kapalıyken analiz tarayıcıda çalışır, sunucuya istek gönderilmez.
- Telefondan "Paylaş → BaitLens" ile gelen metin cihazınızda karşılanır ve kendiliğinden incelenir. Sunucuya yalnızca siz yapay zekâyı ya da ağ kontrollerini açtıysanız gider. Tarayıcı, uygulamanın servis çalışanını kuramadıysa (ör. kapalıysa) paylaşılan metin sunucuya ulaşabilir. 0.2.3 ve önceki web sürümlerinde bu metin adres satırıyla sunucuya ulaşabiliyordu.
- Yapay zekâ kapalıyken görsel hiçbir durumda gönderilmez; yazısı cihazda okunur.
- Sunucuya gönderilen içerik herhangi bir veritabanına kaydedilmez. Geçmiş ve tercihler yalnızca kullanıcının tarayıcısındaki `localStorage` alanında tutulur. Geçmişe tarih, puan, bulgu başlıkları, öneriler, taklit edilen kurum, alan adı, sorgusuz adres ve yönlendirme adımları, alan adının yaşı, USOM sonucu, hedef sayfanın özeti (içerik özeti, form ve şifre alanı sayıları) ve yapay zekânın kullanılıp kullanılmadığı yazılır; mesaj metni, kanıt alıntıları, sayfa içeriği ve URL sorgusu yazılmaz.
- Web uygulaması incelenen bağlantılar için yönlendirme takibi, RDAP/crt.sh alan adı yaşı, USOM ve hedef sayfa incelemesi amacıyla **sunucudan** bu adreslere istek atabilir. Bunun için ayarlardan ağ kontrollerinin açılması gerekir. Ağ kontrolleri açıkken yapıştırdığınız metin, görselden cihazınızda okunan yazı, QR kodun içeriği ve görselin EXIF bilgisi (cihaz modeli, düzenleme yazılımı, tarih) sunucuya gider; görselin kendisi gitmez.
- Sunucuda `GEMINI_API_KEY` tanımlıysa ve AI açıksa, metin aynı şekilde maskelendikten sonra Gemini API'ye gönderilir. Görsel maskelenemez, olduğu gibi gider.

**Kendi kurulumunuz:** Web uygulamasını kendi sunucunuzda çalıştırırsanız, o kurulumda işlenen veriler açısından veri sorumlusu sizsiniz. KVKK aydınlatma yükümlülüğü dahil ilgili mevzuata uyum kurulumu yapanın sorumluluğundadır.

## İletişim

Gizlilikle ilgili sorular için GitHub'da issue açabilirsiniz. Güvenlik açıkları için [SECURITY.md](SECURITY.md) dosyasına bakın.
