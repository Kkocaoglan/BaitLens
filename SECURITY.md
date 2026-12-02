# Güvenlik politikası

## Açık bildirme

BaitLens'te bir güvenlik açığı bulduysanız **herkese açık issue açmayın**. Bunun yerine GitHub'ın özel bildirim kanalını kullanın:

**Repository → Security → Report a vulnerability** (GitHub Private Vulnerability Reporting)

Bildiriminizde şunlar olsun:

- Etkilenen bileşen (eklenti, web uygulaması, analiz motoru)
- Yeniden üretme adımları ya da kavram kanıtı
- Olası etki

Gönüllülerle yürütülen bir proje olduğumuz için kesin süre taahhüt edemiyoruz, ancak bildirimlere öncelik veriyoruz. Düzeltme yayınlandıktan sonra, isterseniz adınızla teşekkür ederiz.

## Kapsam

Kapsamda olanlar:

- Eklentinin e-posta içeriğini beklenmedik bir yere göndermesi ya da sızdırması
- Kötü niyetli bir e-postanın eklenti arayüzünde betik çalıştırabilmesi (XSS) ya da eklenti ayrıcalıklarını ele geçirebilmesi
- API anahtarının açığa çıkması
- Web uygulamasında SSRF, yetkisiz veri erişimi
- Yapay zekâ katmanında, istem enjeksiyonuyla oltalama içeriğinin **düşük risk** gösterilmesini sağlayan atlatmalar

Kapsam dışında olanlar (bunlar için normal issue açın):

- Belirli bir oltalama mesajının yakalanamaması (**kaçırılan oltalama** şablonunu kullanın; bu bir tespit iyileştirmesidir)
- Yanlış alarmlar
- Gmail/Outlook arayüz değişikliği nedeniyle eklentinin çalışmaması

## Desteklenen sürümler

Yalnızca `main` dalındaki son sürüm desteklenir.
