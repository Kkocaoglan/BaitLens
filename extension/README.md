# BaitLens Chrome eklentisi

Manifest V3. En az Chrome 138 gerekir. Kurulum için kök [README](../README.md#chrome-eklentisini-kurma) dosyasına bakın.

## Klasör yapısı

```
extension/
  build.mjs            rolldown ile paketleme + simge üretimi
  static/              manifest.json, popup/options/offscreen HTML, CSS
  src/
    background.ts      hizmet çalışanı: analiz, ayarlar, AI sağlayıcı seçimi, önbellek
    content.ts         Gmail/Outlook: e-postayı bulur, bant + tıklama koruması
    mail.ts            içerik betiği ile motorun ortak sınırları ve yardımcıları
    engine.ts          SAF çekirdek: lib/pipeline.ts'i e-posta bağlamında çalıştırır
    ai/                Chrome yerleşik AI (Prompt API) ve BYOK Gemini sağlayıcıları
    ui/render.ts       ortak sonuç görünümü
    shims/             node:url, node:crypto… için tarayıcı karşılıkları
  dev/                 harness.html (sahte posta kutusu), view.html (popup/options önizleme)
```

`lib/` klasörü web uygulamasıyla ortaktır. Derleyici `@/…` içe aktarmalarını kök dizine çözer ve şu değiştirmeleri yapar:

- `@/lib/ai/gemini` → `src/shims/gemini-server.ts`. Sunucunun `@google/genai` SDK'sı ve `process.env` pakete girmez.
- `node:url` → tarayıcı karşılığı (punycode çözücü dahil).
- `node:crypto`, `node:dns/promises`, `node:net` → eklentide kapalı aşamalar için hata atan karşılıklar.

`npm run test:ext-parity` tüm motor testlerini tarayıcı `node:url` karşılığıyla çalıştırır. Bu sayede eklenti ile web uygulaması aynı kararı verir.

## Derleme

```bash
npm run ext:build       # okunabilir çıktı
npm run ext:build:min   # küçültülmüş çıktı (sürüm paketi)
```

## Gerçek Gmail olmadan deneme

`dev/harness.html`, `chrome.*` API'lerini taklit eden bir sahte posta kutusudur. Derlenmiş arka plan ve içerik betiğini aynı sayfada çalıştırır:

```bash
npm run ext:build
npx http-server extension -p 4178     # ya da: python -m http.server 4178 --directory extension
# http://localhost:4178/dev/harness.html
# http://localhost:4178/dev/view.html?page=popup   |   ?page=options
```

Aynı akış otomatik olarak da denenir: `npm run test:dom` eklentiyi geçici klasöre derler, sahte Gmail ve Outlook sayfasını başsız Chrome'da açar ve tıklama korumasını sınar. Senaryolar `dev/dom-cases.html` içindedir. Chrome bulunamazsa `CHROME_PATH` verin.

## Gmail/Outlook seçicileri

Sayfa yapısı değişirse ilk bakılacak yer `src/content.ts` içindeki `gmail` ve `outlook` bağdaştırıcılarıdır:

- Gmail: gövde `div.a3s`, gönderen `span.gD[email]`, konu `h2.hP`
- Outlook: gövde `div[role="document"]`, gönderen gövdenin üstündeki "Ad <adres>" metni (konu henüz okunmuyor). Bu yöntem gerçek Outlook hesabında henüz denenmedi.

## Yerleşik AI notu

Chrome yerleşik AI'ın (Prompt API) eklenti hizmet çalışanında sunulup sunulmadığı Chrome sürümüne göre değişebilir. Kod önce hizmet çalışanında dener, yoksa bir offscreen belgesinde çalıştırır. Model indirmesi kullanıcı tıklaması gerektirdiği için Ayarlar'daki "Modeli hazırla" düğmesiyle yapılır. Model hazır değilse AI atlanır ve kural motoru tek başına çalışır.
