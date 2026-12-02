# Literatür ve benzer sistemler → OltaDedektifi'ye ne alıyoruz (29.11.2026)

## A. Akademik yaklaşımlar

| Çalışma | Ana fikir | Bizde karşılığı / fırsat |
|---|---|---|
| **Phishpedia** (USENIX Sec '21) | Ekran görüntüsünden logo → marka tanı; markanın resmi alan adıyla karşılaştır ("reference-based"). Oltalama örneğiyle eğitim gerektirmez. | Bizdeki `brands.ts` + resmi alan adı karşılaştırması aynı mantık. Logo tanımayı Gemini vision yapıyor. |
| **PhishIntention** (USENIX Sec '22) | Sadece marka taklidi değil, **kimlik bilgisi toplama niyeti** (şifre/kart formu) de olmalı → yanlış pozitif düşer. | **Fırsat:** "marka uyuşmazlığı + hassas veri talebi" birlikteyse ayrı güçlü bir bileşik sinyal. Hedef sayfanın HTML'inde şifre alanı/form kontrolü. |
| **KnowPhish / DynaPhish** (2024) | Elle derlenmiş marka listesi (277 marka) sınırlı; bilgi tabanını LLM ve dinamik genişletme ile büyüt. | **Fırsat:** marka tabanını 28 → ~80 Türk kurumuna çıkar; listede olmayan markayı Gemini'nin `claimedBrand` çıktısıyla yakala (zaten var). |
| **PhishLLM** (USENIX Sec '24) | LLM ile marka + niyet çıkarımı, Phishpedia'ya göre recall %21–66 daha yüksek. | Gemini katmanımız bu yönde; halüsinasyon filtresi bizim ek güvencemiz. |
| **Görsel benzerlik sağlamlık değerlendirmesi** (arXiv 2405.19598) | Logo tabanlı yöntemler basit manipülasyonla atlatılabiliyor. | Tek sinyale güvenmeme kararımızı destekliyor (noisy-OR, çok kaynaklı kanıt). |
| **SmishX** (SOUPS '25), **MultiPhishGuard** (2025) | LLM'e çözülmüş URL ve ek bağlam ver; modalite başına ayrı ajan. | Mimarimizin temeli (bkz. ARCHITECTURE §0). |
| **Certificate Transparency** (Phish-Hook; Drichel vd. 2021) | Oltalama alan adları kara listeye girmeden **önce** TLS sertifikası alıyor; sertifika yaşı/çoklu ad güçlü sinyal. | **Fırsat:** RDAP başarısızsa (ör. .tr) crt.sh'den ilk sertifika tarihi = alan adı yaşı vekili. |
| **Uyarı tasarımı**: Egelman vd. "You've Been Warned" (CHI '08); Berkeley; "How Johnny Experiences Phishing Warnings"; 16 yıllık kullanıcı çalışmaları derlemesi (arXiv 2109.04661) | Kullanıcıların %97'si en az bir oltaya düştü; **pasif uyarılar işe yaramıyor**; dikkat yetmez, **kullanıcı uyarıya inanmalı**; önerilen eylemin ifadesi uyumu etkiliyor. | Kanıtı vurgulamamız "inanma" sorununu çözüyor. **Fırsat:** raporun en üstüne tek, net, aktif eylem ("Bu bağlantıyı açma → resmi siteye git: ptt.gov.tr"). |
| **Türkçe oltalama** — Turhanlar & Acartürk (ODTÜ 2019, SciTePress 2021) | E-posta + SMS + tweet içeren Türkçe oltalama metinleri; 119 metinlik veri seti (turkceoltalama.org). Körpe vd. (İTÜ 2026) Türkçe ELECTRA ile e-posta. | **Fırsat:** bu setle motorumuzu **ölçüp README'ye tespit oranı yazmak** (jüri: etki/ölçeklenebilirlik %20). Lisans kontrol edilecek. |

## B. Ücretsiz tehdit istihbaratı

| Kaynak | Erişim | Not |
|---|---|---|
| **USOM zararlı bağlantılar** (`usom.gov.tr/url-list.txt`) | Anahtarsız, düz metin; GitHub aynaları günlük | **Türkiye'nin resmi kara listesi** — senaryonun "resmi kaynak doğrulaması" maddesine birebir. En yüksek öncelik. |
| URLhaus (abuse.ch) | Ücretsiz API | Kötü amaçlı URL; anahtar şartı değişmiş olabilir, kontrol edilecek. |
| Google Safe Browsing v4/v5 | Ücretsiz, ticari olmayan kullanım; Google Cloud API anahtarı | Google teknoloji puanı; anahtar gelince. |
| phishunt.io, PhishStats, PhishDestroy, Phishing.Database | Ücretsiz, çoğu anahtarsız, CC0/açık | Yedek kaynaklar. |

## C. Önerilen iyileştirmeler (değer / efor)

| # | İş | Değer | Efor |
|---|---|---|---|
| 1 | **USOM kara liste kontrolü** (derleme anında anlık görüntü + sunucuda önbellekli yenileme) | Çok yüksek | Orta |
| 2 | **Bileşik niyet sinyali** (marka uyuşmazlığı ∧ hassas veri → kritik) — PhishIntention | Yüksek | Düşük |
| 3 | **Tek aktif eylem kartı** raporun tepesinde — uyarı tasarımı literatürü | Yüksek (UX %25) | Düşük |
| 4 | **QR kod çözme** (afiş/ekran görüntüsündeki QR → URL analizi, "quishing") | Yüksek (burs afişi senaryosu) | Düşük |
| 5 | **Hedef sayfa HTML kontrolü** (şifre alanı, başka alana giden form, başlıkta marka) | Yüksek | Orta |
| 6 | Marka tabanını ~80 kuruma genişlet | Orta | Düşük |
| 7 | **Değerlendirme**: Türkçe set + iyi huylu mesajlarla tespit/yanlış alarm oranı, README'de tablo | Yüksek (jüri) | Orta |
| 8 | crt.sh sertifika yaşı yedeği | Orta | Düşük |
| 9 | Google Safe Browsing (anahtar gelince) | Orta + Google puanı | Düşük |

## Kaynaklar
- Phishpedia: https://www.usenix.org/conference/usenixsecurity21/presentation/lin
- PhishIntention: https://gangw.cs.illinois.edu/class/cs562/papers/PhishIntention-sec22.pdf
- KnowPhish: https://arxiv.org/html/2403.02253v2
- PhishLLM: https://usenix.org/system/files/usenixsecurity24-liu-ruofan.pdf
- Görsel benzerlik sağlamlığı: https://arxiv.org/html/2405.19598v2
- CT ile oltalama: https://ar5iv.labs.arxiv.org/html/2106.12343 , https://pure.tugraz.at/ws/portalfiles/portal/25394076/156259641564590.pdf
- Uyarılar: https://css.csail.mit.edu/6.566/2018/readings/youve-been-warned.pdf , https://blues.cs.berkeley.edu/wp-content/uploads/2014/07/2-1.pdf , https://orbilu.uni.lu/bitstream/10993/66938/1/How_Johnny_Experiences_Phishing_Warnings_A_Qualita.pdf , https://arxiv.org/pdf/2109.04661
- Türkçe: https://www.scitepress.org/Papers/2021/107179/107179.pdf , https://research.itu.edu.tr/en/publications/a-lightweight-approach-forphishing-email-detection-inturkish-with/
- USOM listesi: https://www.github.com/elliotwutingfeng/USOM-Blocklists
- Ücretsiz beslemeler: https://bolster.ai/blog/phishing-threat-intelligence , https://phishunt.io/api/ , https://dev.to/0012303/urlhaus-has-a-free-api-check-if-any-url-is-malicious-with-python-4mh8
