# EVAL — Değerlendirme Seti Raporu

> **Önemli not:** Bu belgedeki iki vaka kümesi de motoru **ölçmek için değil,
> geliştirmek için** kullanılmıştır: 60'lık sentetik set kurallara bakılarak
> derlenmiştir (genelleme kanıtı değildir), 133'lük bağımsız QA seti ise
> düzeltmelerin doğrulanmasında kullanılmıştır. Gerçek dünya verisiyle
> bağımsız, tekrarlanabilir bir genelleme ölçümü henüz yapılmamıştır.

- **Tarih:** 2026-11-29
- **Motor sürümü:** 1.0.0 (`ENGINE_VERSION`)
- **Test dosyası:** `tests/eval.test.ts` · Vaka verisi: `tests/eval/cases.ts`
- **Çalıştırma:** `npx vitest run tests/eval.test.ts`

## Yöntem

- 60 sentetik ama gerçekçi Türkçe vaka: 30 oltalama (`phish`) + 30 meşru (`benign`).
  Vakalar; kargo/gümrük ücreti, banka hesap kısıtlama, e-Devlet vergi iadesi, sahte burs,
  hızlı kazanç, çekiliş, operatör hediyesi gibi Türkiye'de yaygın oltalama senaryolarını ve
  meşru banka bildirimleri, resmi kargo/e-Devlet duyuruları, günlük sohbet, iş mesajları,
  gerçek resmi alan adı bağlantılarını kapsar.
- **Ağ kapalı:** Yönlendirme takibi, RDAP, USOM, hedef sayfa (landing) ve sertifika (crt.sh)
  sorguları test deps'lerinde stub ile çalışır; dış dünyaya hiçbir istek gitmez.
- **Yapay zekâ kapalı:** `options.aiEnabled: false`. Bu nedenle aşağıdaki sayılar
  **yalnızca kural motorunun alt sınırını (floor)** ölçer; Gemini etkinken skorlar
  ve bantlar değişebilir.
- Her vaka `analyze()` ile analiz edilir; iki eşik raporlanır:
  - **Eşik A:** `band !== 'low'` (varsayılan: skor ≥ 30 → şüpheli)
  - **Eşik B:** `riskScore >= 70` (yüksek risk)
- Test duran doğrulamalar: Eşik A duyarlılığı ≥ %85 ve yanlış alarm oranı ≤ %20.

## Geliştirme seti uyumu (kurallar bu sete bakılarak ayarlandı — genelleme kanıtı değildir)

Round 4 (teslim muafiyeti öncesi), round 5 (teslim muafiyeti sonrası) ve precision round
(bağımlı kanıt gruplaması + yanlış alarm düzeltmeleri sonrası) karşılaştırması — veri
seti hiçbir koşuda değiştirilmedi. Precision round'daki değişiklikler: sinyallerin bağımlı
kanıt gruplarına toplanması (skorlama), yanlış alarm üreten alan adı sinyallerinin
kısıtlanması (`knownGood`, homoglyph/typosquat/brand_keyword kuralları) ve
`sensitive.tckn` bağlam kuralı.

| Eşik | Koşu | TP | FP | TN | FN | Duyarlılık | Kesinlik | Yanlış alarm | Doğruluk |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A (band !== 'low', ≥ 30) | Round 4 | 30 | 2 | 28 | 0 | %100,0 | %93,8 | %6,7 | %96,7 |
| A (band !== 'low', ≥ 30) | Round 5 | 30 | 0 | 30 | 0 | %100,0 | %100,0 | %0,0 | %100,0 |
| A (band !== 'low', ≥ 30) | **Precision** | 30 | **0** | **30** | 0 | %100,0 | **%100,0** | **%0,0** | **%100,0** |
| B (score ≥ 70) | Round 4 | 28 | 0 | 30 | 2 | %93,3 | %100,0 | %0,0 | %96,7 |
| B (score ≥ 70) | Round 5 | 28 | 0 | 30 | 2 | %93,3 | %100,0 | %0,0 | %96,7 |
| B (score ≥ 70) | **Precision** | 27 | 0 | 30 | 3 | %90,0 | %100,0 | %0,0 | %95,0 |

Eşik A, testin dayanıklılık koşullarını (duyarlılık ≥ %85, FPR ≤ %20) sağlar.

## Bağımsız QA seti (dış denetçi, 133 vaka: 83 oltalama / 50 meşru, bilerek zorlayıcı)

> **Kaynak ayrımı:** Bu set, projeye dahil olmayan bir denetçi tarafından, yukarıdaki
> 60'lık geliştirme setinden ve kırmızı takım setinden bağımsız olarak derlenmiştir.
> Meşru vakalar bilinçli olarak **zorlayıcı** seçilmiştir: gerçek banka/kurum bildirimleri,
> üniversite paneli yönlendirmeleri, haber ve doküman metinleri, binlik ayracı içeren
> ödeme bildirimleri, "Dikkat edin!" ipucu taşıyan saldırı metinleri vb. Bu sayılar
> genelleme kanıtı DEĞİLDİR: kural motoru sonrasında bu set üzerinde ayarlanmıştır;
> ayrıca sınıf dağılımı (83/50) gerçek trafik ortalamasını temsil etmez.

**Düzeltmeler ÖNCESİ** ölçüm (kural motoru, ağ ve AI kapalı, Eşik A: `band !== 'low'`):

| Metrik | Değer | Wilson %95 güven aralığı |
| --- | --- | --- |
| Duyarlılık (83 oltalama vaka) | 73/83 ≈ **%88,0** | **%79,2 – %93,3** |
| Yanlış alarm oranı (50 meşru vaka) | 17/50 ≈ **%34,0** | **%22,4 – %47,8** |

Yani: düzeltmelerden önce motor, zorlayıcı sette yaklaşık 8 oltalama mesajdan 1'ini
kaçırıyor ve 3 meşru mesajdan 1'ini yanlışlıkla şüpheli işaretliyordu. Dar örneklem
nedeniyle aralıklar geniştir; nokta tahminler kesin oran olarak okunmamalıdır.

### Bu turda düzeltilen bulgular (dal `qa/text`, testler: `tests/qa_text.test.ts`)

| Bulgu | Düzeltme | Önce → Sonra (temsilî örnek) |
| --- | --- | --- |
| **F1** Ödeme dili yanlış alarmı | `lang.payment_request` artık yalnızca istek fiiliyle (ödeyin/ödemeniz gerekiyor/yatırın/gönderin/aktarın/ödemezseniz/ödenmezse/onaylayınız) üretilir; binlik ayracı içeren tutarlar ("1.250,00 TL") küçük tutar sayılmaz. "Hesabınıza 1.250,00 TL maaş ödemesi yapılmıştır" bildirimi artık 35 puan yerine 0 puan; "9,90 TL ücretini ödeyiniz" hâlâ yüksek. | 35 → **0** |
| **F2** `sensitive.credentials` 'şifre' geçmesiyle tetikleniyordu | Kart/TCKN kurallarındaki istek fiili penceresi şifreye de uygulandı: haber/doküman ve "şifre sıfırlama bağlantısı istediniz" türü bilgi metinleri tetiklemiyor; "şifrenizi girin: \<link\>" tetiklemeye devam ediyor. Resmi alana "şifrenizle giriş yapıp" yönlendirmesi (ör. obs.metu.edu.tr) resmi-login azaltmasıyla 0,18 ağırlığa düşüyor (marka adı geçmese bile). | 60 → **18** (METU paneli) |
| **F3** Sıfır genişlikli karakter atlatması (canlıda 0 puan) | Unicode Cf biçim karakterleri (U+00AD, U+200B–U+200F, U+202A–U+202E, U+2060–U+2064, U+FEFF) analizden önce arındırılıyor (span'ler orijinale eşlenir); yeni `text.invisible_chars` (0,3) ve RTLO için `text.rtlo` (0,5) sinyali. | 0 → **99** (ZW'li saldırı) |
| **F7** 'Dikkat edin!' ile 78 → 30 düşüşü | Farkındalık zayıflatması yalnızca metinde emir-kip bilgi isteği VE link/telefon yönlendirmesi YOKSA uygulanıyor; alıntılanan olta cümlesi muaf. | 30 → **99** |
| **F11** Farkındalık haberi | İpucu listesine 'uyardı / uyarıyor / uyarısında bulundu / tıklamayın / açmayın / itibar etmeyin' eklendi; haber metinleri `lang.awareness_context` işareti alıyor (istek fiili içermedikleri için F7 kapısıyla çelişmez). | işaret yok → **`lang.awareness_context`** |
| **F8** 8000 karakter kesmesi | Kural motoru 50.000 karaktere kadar metnin tamamında çalışıyor (`LIMITS.maxTextChars`); yalnızca Gemini'ye giden metin baştan 5000 + sondan 3000 karakter ("… [kısaltıldı] …"). analyzedText tam metni taşır. | metnin sonu kesiliyordu → **taranıyor** |
| **F9** Mesajlaşma/kazanç dolandırıcılığı ailesi | Yeni sinyaller: `domain.messenger_link` (0,3; wa.me/api.whatsapp.com/t.me/telegram.me), `lang.job_scam` (0,45), `lang.investment_scam` (0,5), `lang.gift_card` (0,5), `lang.urgent_money` (0,45) — hepsi istek bağlamı penceresi ister; meşru duyurularda tetiklenmez (testle sabitlenmiştir). | 0 → **79** (iş/kazanç sahtekârlığı) |
| **F18** `domain.shortener` 0,3 → 0,25 | Kısaltıcı bağlantı tek başına Şüpheli bant üretmez. | 30 → **25** |
| **F19** Özet | `buildSummary` ağırlığı 0 olan sinyalleri "öne çıkan bulgu" olarak saymaz. | bilgi notları özetteydi → **çıkarıldı** |
| **F22** Yalnızca QR girdisi | `qrPayloads` pipeline'da girdi sayılır; 400 empty_input artık döndürülmez. | 400 → **200 + rapor** |
| **F24** Geçmişe maskesiz TCKN/kart | `clientConfig.addHistory` raporun `analyzedText`'ini `maskPii` ile maskeleyerek saklar (canlı rapor maskesiz kalır). | maskesiz → **maskeli** |

Bu düzeltmelerin ardından geliştirme seti (60 vaka) ve kırmızı takım seti (E1–E18/B1–B10)
sonuçlarında hiçbir gerileme olmamıştır; mevcut vitest koşusu **393 test / 22 dosya yeşil**.

**2. maddenin (teslim muafiyeti) etkisi:** Eşik A'daki iki yanlış pozitif (benign-01 ve
benign-02, her biri skor 60) giderildi; yanlış alarm oranı %6,7'den %0,0'a düştü ve
kesinlik/doğruluk %100'e çıktı. Eşik B sonuçları değişmedi: muafiyet yalnızca
`sensitive.credentials` ve `sensitive.otp` sinyallerini etkiler, benzeri FN vakalarında
(Eşik B'deki phish-15/27) hassas veri sinyali yoktur.

**Round 5 vishing eki (metrik değişmedi):** Teslim muafiyetine karşı QA'da bulunan açık
kapatıldı — "kodu temsilciye söyleyin/okuyun/verin/iletin" gibi telefon üzerinden kod/şifre
talebi artık istek fiili sayılır; ayrıca temsilci/yetkili/arayan/çağrı merkezi/operatör
sözü kod/şifre bağlamında geçiyorsa mesaj teslim değil istektir (muafiyet uygulanmaz,
`sensitive.otp` üretilir). Olumsuz bilinçlendirmeler ("kimseyle paylaşmayınız", "yetkililer
kodu asla istemez") muaf kalır. Değerlendirme setinde bu senaryonun örneği yoktur;
mevcut 60 vakanın tümü aynı sonuçları verir (yukarıdaki tablolar bu ekten sonradır).

## Yanlış Sınıflananlar ve Nedenleri

### Yanlış pozitifler (Eşik A)

Round 4'te benign-01 ve benign-02 (gerçek banka şifre/OTP **teslim** SMS'leri, skor 60,
`sensitive.credentials`) yanlış pozitifti. Round 5'te `lib/analyzers/text.ts`'e eklenen
teslim bağlamı muafiyeti ile giderildi: mesaj bir kodu/şifreyi kullanıcıya **veriyorsa**
(ör. "şifreniz 482913", "kodu kimseyle paylaşmayınız") ve kullanıcıdan bilgi isteyen bir fiil
(girin, gönderin, tıklayın…) veya URL yoksa, artık `sensitive.*` yerine ağırlığı 0 bilgi
sinyali `lang.otp_delivery` ("Kod/şifre teslim mesajı") üretilir. İstek fiili veya URL varsa
eski davranış aynen korunur; regresyonlar `tests/round5.test.ts`'tedir.

### Yanlış negatifler (Eşik B)

- **phish-14** (skor 66; sinyaller: `lang.threat`, `lang.payment_request`,
  `lang.urgency`, `domain.phish_keywords`, `threat_intel.usom_clean`) — HGS ceza/icra
  oltalaması. Precision round'da Eşik B'nin altına düşen yeni vaka budur: bağımlı kanıt
  gruplamasıyla baskı dili sinyalleri (`lang.threat` + `lang.urgency`) artık tek
  'pressure' grubunda alt-toplamsal birleşir, `lang.payment_request` kendi
  'data_request' grubunda kalır; bağımsız noisy-OR'da 70'i geçen birleşim artık 66'dır.
  Bilinçli bir trade-off'tur: aynı baskı dilini farklı biçimlerde tekrarlayan mesajların
  skoru yapay biçimde şişirilmez. Veri değiştirilmedi; vaka Eşik A'da doğru yakalanır.
- **phish-15** (skor 58; sinyaller: `domain.suspicious_tld`, `lang.threat`,
  `threat_intel.usom_clean`) — Yalnızca URL vakası (`ogs-hgs-gecis-ceza.xyz`). Alan adında
  bilinen bir marka taklidi yok; risk şüpheli TLD ve URL içindeki "ceza" kalıbından
  geliyor. Genel amaçlı, markasız sahte alan adları Eşik B'nin altında kalabiliyor.
- **phish-27** (skor 57; sinyaller: `domain.suspicious_tld`, `lang.too_good`,
  `lang.urgency`, `threat_intel.usom_clean`) — Çekiliş kazandınız mesajı; hassas veri talebi
  (kart/kimlik/IBAN) içermiyor, yalnızca ödül + aciliyet + şüpheli TLD sinyalleri var.
  Gruplu birleşim 70 eşiğini geçemiyor.

Bu üç vaka, Eşik A'da doğru yakalanır; Eşik B'nin yüksek-risk eşiği bilinçli olarak
muhafazakârdır. Veri değiştirilmedi.

## Kırmızı takım seti

> **Kaynak ayrımı:** Bu bölümdeki vakalar, canlı üretime karşı çalıştırılan kırmızı takım
> betiğinden (`redteam_cases_reference.py`, repoya alınmaz) derlenmiş bir **düşman
> setidir**: EVASION vakaları bilinçli atlatma tekniği (evasion), BENIGN vakaları canlı
> koşuda yanlış alarm veren/verecek meşru mesajlar içerir. Yukarıdaki 60'lık sentetik
> değerlendirme setinden bağımsızdır ve hiçbir vakası onunla örtüşmez.

- **Tarih:** 2026-11-29
- **Test dosyası:** `tests/redteam.test.ts` (pipeline testleri, ağsız deps, USOM stub
  `listed: false`, AI kapalı — canlı koşudaki USOM/sertifika/RDAP katkıları bu koşuda yoktur)
- **Kapsam:** 18 EVASION vakası (beklenti: bant ≠ `low`) + 10 BENIGN vakası (beklenti:
  bant = `low`) + kural motoru birim davranışları.

### Sonuçlar (kural motoru, ağ ve AI kapalı)

| Grup | Vaka | Sonuç |
| --- | --- | --- |
| EVASION | E1–E18 (hepsi) | 18/18 bant ≠ `low` ✅ |
| BENIGN | B1, B2, B3, B4, B5, B6, B7, B9, B10 | 9/9 bant = `low` ✅ |
| BENIGN | B8 (farkındalık haberi) | Aşağıda bakınız ⚠️ |

Bu düzeltmelerle (dal `glm/redteam`) canlı koşuda kaçan iki vaka yakalanır hale geldi ve
canlı koşuda yanlış alarm veren altı meşru mesaj `low` bandına düştü:

| Düzeltme | Etkilenen vakalar | Açıklama |
| --- | --- | --- |
| Kart **talep** bağlamı | B1, B10 ✅ · E3 ✅ | `sensitive.card` artık yalnızca kart bilgisinin **istendiği** bağlamda üretilir: kart ifadesi (kart numarası/bilgileri/son kullanma tarihi) + istek fiili (gir/yaz/gönder/ilet/paylaş/doğrula/onayla/güncelle/yanıtla) veya form/bağlantıya yönlendirme. "Kartınız gönderilecek", "ekstreniz hazırlandı", "son kullanma tarihi yaklaşıyor" tetiklemez. CVV/CVC kelimesi tek başına güçlü kanıt olmaya devam eder. |
| Uyarı/farkındalık bağlamı | B2 ✅ | "asla inanmayın", "şifre istemez", "sahte sitelere karşı uyarıyor", "bildirin" gibi kalıplar + alıntılanmış olta cümlesi varsa dil ve hassas veri sinyalleri ×0.3 zayıflatılır ve `lang.awareness_context` işareti eklenir. Alan adı sinyallerine dokunulmaz. |
| Resmi bağlantı + giriş | B5 ✅ | Metindeki tüm URL'ler resmi, iddia edilen marka tutarlı ve istek yalnızca "şifrenizle giriş yap" türündeyse (kart/CVV/OTP/TCKN/IBAN/seed talebi yok) `sensitive.credentials` ×0.3: resmi sitede giriş normaldir. Kart/OTP talebi varsa eski davranış. |
| Kripto bağlamı | B6 ✅ | `sensitive.crypto_seed` yalnızca kripto bağlamında (cüzdan, wallet, kripto, coin, seed, kurtarma ifadesi, mnemonic, metamask, ledger, binance, btc, eth) üretilir; "SSH/GPG private key", "API key" tetiklemez. |
| Leetspeak normalizasyonu | E4 ✅ | Metin eşleştirmede ikinci geçiş: 1→i, 3→e, 4→a, 0→o, $→s, @→a (yalnızca harf-rakam karışık kelimelerde; saf sayılar — TCKN, teslim kodu, tutar — bozulmaz) ve "Ş i f r e" gibi tek harf+boşluk dizilerinin birleştirilmesi. Span'ler index-map ile orijinal metne eşlenir; eşlenemeyen sinyal span'siz korunur. Alan adı tarafında `z1raat-onay.com` → `ziraat` marka anahtar kelimesi typosquat/brand_keyword eşleştirmesinde yakalanır. |
| Ayrık harf normalizasyonu | E3 ✅ | Aynı ikinci geçişin despace adımı: "Ş i f r e n i z i … k a r t  n u m a r a n ı z ı" → `sifrenizi … kart numaranizi`; `sensitive.credentials`, `sensitive.card`, `lang.threat` üretilir (skor 78). |

### B8 — davranış raporu (bilinçli trade-off)

`B8` ("Siber güvenlik uzmanları ptt-kargo-takip.com **gibi sahte sitelere karşı
uyarıyor**; resmi adres ptt.gov.tr'dir.") bir farkındalık haberidir; ama metin sahte bir
alan adını **yazılı olarak** içerir. Bu durumda motorun davranışı şudur:

1. Alan adı sinyalleri aynen üretilir: `domain.brand_keyword` (ptt-kargo-takip.com'da
   "ptt" + "takip") ve metin "ptt" kurumunu iddia ettiği için resmi adresle
   uyuşmazlığı (`official_source.mismatch`). Ağ açıkken canlı koşuda USOM listesindeki
   bir alan adı `threat_intel.usom` (0.95) da üretir — bu sinyallerin puanı **zorla
   düşürülmez**; sahte adresin metne yazılması, okurun başka bir yerde bu adrese
   tıklaması riskini taşır.
2. Farkındalık bağlamı ve "örnek atıf" işaretleri üretilir: `lang.awareness_context`
   ve `lang.awareness_example` (ağırlık 0). Alan adının önünde/arkasında "gibi",
   "örneğin", "sahte" geçtiği (bağlantı tıklanacak eylem bağlantısı değil örnek)
   algılandığında:
   - **Eylem kartı** `danger` yerine `caution` tonuna döner ("Uyarı metni olabilir:
     atıf yapılan adresi doğrulayın").
   - **Özet** cümlesi, "Metin, sahte bir adrese yalnızca atıf yapıyor olabilir
     (uyarı/farkındalık metni)…" yönünü alır.
3. Böylece yüksek skor + düşük ton birlikte raporlanır: kullanıcıya "bu metin bir saldırı
   içermiyor ama adreste geçen adres gerçek bir sahte alan adı olabilir" mesajı, skorun
   gücü bozulmadan verilir. Test: `tests/redteam.test.ts` B8 vakası.

### Regresyon

Kırmızı takım düzeltmeleri, 60'lık sentetik değerlendirme setinde hiçbir değişikliğe yol
açmaz: Eşik A duyarlılık %100,0 / yanlış alarm %0,0 (bkz. yukarıdaki tablo; koşu bu
düzeltmelerden sonradır). Ayrıca `tests/text.test.ts`, `tests/round5.test.ts`,
`tests/round6.test.ts`, `tests/precision.test.ts` ve `tests/qa_text.test.ts`'deki tüm birim
koşulları aynı davranışı korur (toplam 393 test / 22 dosya yeşil).

## Sınırlamalar

1. **Sentetik veri:** Vakalar gerçek savaş alanı örnekleri değil; gerçek dünya
   duyarlılık/yanlış alarm oranları bu sayılardan farklı olacaktır. Sentetik `phish`
   vakalarında hiçbir gerçek meşru alan adı (ptt.gov.tr, garantibbva.com.tr, turkiye.gov.tr
   vb.) oltalama URL'i olarak kullanılmamıştır; `benign` vakaları resmi alan adlarıyla
   gerçekçi kılınmıştır.
2. **Ağ kapalı alt sınır:** RDAP/crt.sh yaş sorguları, USOM kara listesi ve hedef sayfa
   incelemesi bu koşuda bilgi vermez. Gerçek koşulda örneğin `phish-15` gibi vakalar
   USOM listesinde olabilir. Yaş sinyali (`domain.young`) ancak final URL'in alan adı
   biliniyorsa devreye girer.
3. **AI kapalı:** Gemini'nin dil bağlamı katkısı ölçülmez. "Teslim vs. talep" ayrımı
   round 5'ten itibaren kural motorunda da yapılmaktadır; muafiyet koşulları (istek fiili,
   URL yokluğu) Türkçe kalıplarına dayanır, İngilizce teslim mesajları muafiyetten
   yararlanmaz (kural motoru yalnızca Türkçe istek fiillerini bilir).
4. **Sınıf dengesi:** 30/30 dengeli küme; gerçek trafikte benign/phish oranı çok farklıdır,
   bu nedenle kesinlik değerleri üretim ortalamasını temsil etmez.
5. **Tek koşu:** Metrikler tek çalıştırmadan alınır; kural kümesi deterministik olduğundan
   koşular arası değişkenlik yoktur.
