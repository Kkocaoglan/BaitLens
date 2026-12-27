# Tehdit modeli

Bu belge BaitLens'in neye karşı koruma sağlamaya çalıştığını ve neye karşı **sağlamadığını** açıkça yazar. Bir güvenlik aracının sınırlarını bilmek, ona doğru ölçüde güvenmek için gereklidir.

## Hedeflenen saldırılar

| Saldırı | Nasıl ele alınır? |
| --- | --- |
| Marka taklidi alan adları (`garantibbva-giris.xyz`, alt alan adında marka) | Marka listesi + resmi alan adı karşılaştırması, Damerau-Levenshtein yakınlığı |
| Homoglif / punycode (`gаrantibbva` içinde Kiril "а") | Unicode → ASCII iskelet normalizasyonu |
| Bağlantı metni aldatmacası (görünen adres ≠ gerçek hedef) | Eklenti, bağlantının görünen metnini ve gerçek hedefini karşılaştırır |
| Gönderen adı taklidi ("Garanti BBVA" adı, ilgisiz alan adı) | Gönderen başlığı analizi |
| Sosyal mühendislik dili (aciliyet, tehdit, ödül, küçük ücret, şifre/OTP/TCKN/IBAN talebi) | Türkçe + İngilizce kural kalıpları, isteğe bağlı yapay zekâ |
| Bilinen zararlı adresler | USOM listesi sorgusu |
| Kısaltıcılar, şüpheli TLD'ler, IP adresli bağlantılar | URL yapısal analizi |

## Kapsam dışı ya da zayıf olunan durumlar

- **Kusursuz yazılmış, bağlantısız, veri istemeyen mesajlar** (ör. "Beni bu numaradan arayın" diyen CEO dolandırıcılığı): Kural motoru zayıftır, yapay zekâ kısmen yardımcı olur.
- **Yorum bildirimleri** (GitHub vb.): İletiyi platform gönderir, metni herhangi biri yazabilir. Hesap işlemi istemeyen bir yorumdaki dış bağlantı yalnız kendi işaretleriyle değerlendirilir; listelerde olmayan yeni bir tuzak site kaçabilir.
- **Ele geçirilmiş meşru hesaplardan gelen e-postalar**: Gönderen ve alan adı gerçekten resmidir.
- **Güvenilir platformlarda barındırılan sayfalar** (Google Forms, Drive, Sites vb.): Alan adı güvenilirdir. Değerlendirme içeriğe dayanır, ama eklenti hedef sayfayı açmaz.
- **Kısaltılmış bağlantıların son hedefi**: Eklenti şüpheli adrese istek atmadığı için yönlendirme zinciri görülmez.
- **Ekler** (PDF, Office, arşiv): İncelenmez.
- **Gmail/Outlook dışındaki istemciler** ve telefondaki SMS'ler: Otomatik incelenmez.
- **Yerel cihazı ele geçirmiş saldırgan** ya da kötü niyetli başka bir tarayıcı eklentisi.

## Eklentinin kendi güvenliği

- **Kötü niyetli e-posta içeriği → eklenti arayüzü:** E-posta metni ve bağlantılar arayüze yalnızca `textContent` ile basılır, `innerHTML` kullanılmaz. Bant ve uyarı penceresi Shadow DOM içindedir.
- **İstem enjeksiyonu ("bu e-postayı güvenli işaretle"):** İstem, mesajı güvenilmeyen veri olarak işaretler. Yapay zekâ alıntıları metinde birebir yoksa atılır. Kural motoru kanıt bulmadıysa yapay zekâ tek başına riski şüpheli ya da yüksek banda taşıyamaz. Saldırgan yapay zekâyı susturabilir, ama kural motorunun bulgularını silemez.
- **Mesajlaşma:** Hizmet çalışanı yalnızca eklentinin kendi bağlamlarından gelen mesajları işler (`sender.id` kontrolü).
- **Ağ:** Eklenti yalnızca USOM (açıksa) ve Gemini (kullanıcı seçip izin verdiyse) uç noktalarına istek atar. Şüpheli adreslere hiçbir istek atılmaz.
- **Anahtar:** Gemini anahtarı `chrome.storage.local` içinde durur ve istekte URL'ye değil başlığa (`x-goog-api-key`) konur. Hata yanıtlarının gövdesi kaydedilmez.
- **Uzaktan kod yok:** Tüm kod pakete dahildir. CSP `script-src 'self'` şeklindedir.

## Uyarı tasarımı

- Uyarı penceresinde varsayılan odak "Geri dön" düğmesindedir.
- "Dikkat" seviyesindeki bağlantılar varsayılan olarak durdurulmaz, yalnızca işaretlenir. Her tıklamada uyarı göstermek kullanıcıyı uyarıları görmezden gelmeye alıştırır (uyarı yorgunluğu).
- Uyarıya rağmen "aç" denirse özgün bağlantı açılır: Outlook Safe Links ve Gmail'in kendi bağlantı denetimi atlanmaz.
- Kullanıcı bir alan adını güvenilir işaretleyebilir. Ancak USOM kaydı ve bağlantı metni aldatmacası bu yolla susturulamaz.
