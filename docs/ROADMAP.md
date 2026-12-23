# Yol haritası ve katkı konuları

BaitLens deneysel bir projedir. Bu belge nereye gittiğini ve nerede yardıma ihtiyaç olduğunu gösterir. Bir işe başlamadan önce kısa bir issue açın; iki kişi aynı işi yapmasın.

## Şu anki öncelik

Yeni özellikten önce üç soru yanıtlanmalı:

1. Uyarıların kaçı gerçekten yanlış alarm?
2. Gmail ve Outlook'un kendi korumasının kaçırdığı kaç oltalamayı yakalıyoruz?
3. Kurallar geliştiricinin görmediği posta kutularında da çalışıyor mu?

## Başlamak için kolay işler

| İş | Nerede | Bitti ölçütü |
| --- | --- | --- |
| Eksik banka telefonları (HSBC, Fibabanka, Şekerbank, Türkiye Finans, Albaraka…) | `lib/analyzers/bankPhone.ts` | Numara bankanın kendi sitesinde görülmüş, kaynak PR'da, gerçek numara için test var |
| Kurumların ikinci gönderen adresleri | `lib/data/knownGood.ts` → `BRAND_RELATED_DOMAINS` | Adresin kuruma ait olduğu kanıtlanmış (sertifikadaki şirket adı, kurum sitesi) ve taklidi için test var |
| Arayüzde kesin hüküm bildiren ifadeler | `components/`, `extension/src/`, `lib/i18n/` | "Güvenli" gibi kesin ifadeler olasılık diline çevrilmiş |
| Karartılmış örnek mesaj bildirmek | Issue şablonları | Kişisel veri yok, bağlantılar etkisiz |

## Orta

| İş | Nerede | Bitti ölçütü |
| --- | --- | --- |
| Kendi kutunuzda ölçüm: `npm run kutu` | [CONTRIBUTING.md](../CONTRIBUTING.md#kendi-kutunuzda-ölçüm) | Yalnız toplam sayılar paylaşılmış; gönderen, konu ve içerik paylaşılmamış |
| Bantta "yanlış alarm" ve "kaçırdı" düğmesi | `extension/src/ui/`, `content.ts` | Hazır issue sayfası açılır; e-posta içeriği kendiliğinden eklenmez |
| Eklentide QR kodu okuma | `lib/analyzers/qr.ts`, `extension/src/offscreen.ts` | Görsel cihazdan çıkmaz, bulunan adres diğer bağlantılar gibi incelenir |
| Yabancı dilde, bağlantılı kurum taklitleri (sahte hesap özeti, vergi belgesi) | `lib/analyzers/` | Yakalama artar, `npm run olc -- --base main` yeni yanlış alarm göstermez |
| Yönetici ayarları (Chrome `storage.managed`) | `extension/static/`, `settings.ts` | Kurum ayarı kilitleyebilir, kullanıcı bunu görür |

## Zor / araştırma

| İş | Neden zor? |
| --- | --- |
| Tanıdık gönderen geçmişi | Uyarıların önemli kısmı daha önce de yazmış gönderenlerden geliyor. Ama geçmişe güvenmek ele geçirilmiş hesabı gizleyebilir. Önce hiçbir uyarıyı değiştirmeden, yalnız ne yapacağını kaydeden bir deneme gerekir. |
| Bağımsız Türkçe oltalama seti | İzin, anonimleştirme ve KVKK. Kurallar bu sete bakılarak ayarlanmamalı. |
| Outlook eklentisi (Office add-in) | SPF/DKIM/DMARC başlıklarını okuyabilir, ama her e-postada kendiliğinden çalışması sınırlı. |
| Firefox sürümü | Offscreen belge ve yerleşik AI farklı çalışır. |

## Şimdilik yapmayacaklarımız

- E-posta içeriğini bir sunucuya toplamak.
- Yapay zekânın tek başına karar vermesi.
- Kanıtsız adresi ya da göndereni istisna listesine almak.
- "Yüzde şu kadar güvenli" demek.
