# OltaDedektifi — Tasarım Sistemi v2 (29.11.2026)

Kaynak: `design-taste-frontend` skill'i, `--page software --trade ai` deal'i.
Palet **swap-pastels** (serin macun-mavisi zemin, koyu teal vurgu): güvenlik aracı için sakin ve güven veren; korku/alarm rengi zemine değil, yalnızca risk durumlarına ait.
Tipografi **Instrument Sans + DM Mono**: kesin, sakin; mono kanıt metinleri (alan adı, eşleşen ifade) için — "delil" hissi verir.
Radius **soft**. Mor/lila **yasak** (skill kuralı).

> Not: Skill'in "bir ekran = bir bölüm" landing-page kuralları bu ürüne uygulanmadı; bu bir pazarlama sayfası değil, bir araç. Skill'den alınanlar: palet, tip, tek sistem (tek buton çifti, tek kart stili, tek radius ölçeği), hover/press mikro-etkileşimleri, hero'nun tek seferlik girişi, ilk ekranda somut bir gerçek, odak halkaları, 44px dokunma hedefleri, mor yasağı.

## 1. Token'lar (`app/globals.css`, Tailwind v4 `@theme`)

```
--color-bg:        #c3d7e5   sayfa zemini
--color-surface:   #d0e0eb   ikincil paneller, sekme rayı, çipler
--color-card:      #f6f9fb   okuma kartları (rapor, form) — uzun metin okunurluğu için
--color-ink:       #141414   metin
--color-muted:     #4a5068   ikincil metin
--color-line:      rgb(20 20 20 / 0.10)  kenarlıklar
--color-accent:    #0f5257   birincil eylem, aktif sekme, odak halkası
--color-accent-ink:#ffffff
--color-inv-bg:    #141414   üst bar (header) ve footer
--color-inv-ink:   #c3d7e5
--color-inv-muted: #808b94
--color-risk-low:        #1f7a4d   (zemin #e3f2ea)
--color-risk-suspicious: #9a5b00   (zemin #fbefd9)
--color-risk-high:       #b42318   (zemin #fbe4e1)
--font-display / --font-text: Instrument Sans ; --font-mono: DM Mono
```
Kategori vurgu (HighlightedText `mark`) renkleri: domain → kırmızı tonu, language → amber, sensitive_data → koyu kırmızı/pembe değil gül (#fde2e4 / #9f1239), visual → gök mavisi (#dbeafe / #1e40af), metadata → teal açık (#d7ecec / #0f5257), redirect → turuncu (#ffedd5 / #9a3412), official_source → yeşil. **Mor yok.**

## 2. Tipografi
- Fontlar `next/font/google`: `Instrument_Sans` (subsets `latin`, `latin-ext`; Türkçe karakterler için şart), `DM_Mono` (400, 500; `latin`, `latin-ext`). CSS değişkeni olarak `<html>`'e.
- h1: 500 ağırlık, `letter-spacing: -0.028em`, `clamp(2rem, 4.5vw, 3.25rem)`, satır yüksekliği 1.08.
- h2: 500, -0.02em, 1.375rem. Gövde 16px / 1.6. Etiketler 14px 500.
- Mono: kanıt kutuları, alan adları, iskelet, URL zinciri, sinyal id'leri, puan sayıları.

## 3. Bileşen kuralları (tek sistem)
- **Butonlar (tek çift):** birincil = accent dolu; ikincil = surface zemin + ink metin + line kenar. Yükseklik ≥ 44px, radius 10px. Hover: `translateY(-1px)` + biraz koyulaşma; active: `translateY(0) scale(.98)`; 150ms. Devre dışı: %50 opaklık, hareket yok.
- **Kartlar (tek stil):** `bg-card`, 1px `line` kenar, radius 16px, gölge yok ya da çok hafif. Tıklanabilir kartlar (geçmiş, toplu sonuç satırları) hover'da 2px yükselir.
- **Odak:** her etkileşimli öğede `outline: 2px solid var(--color-accent); outline-offset: 2px` (`:focus-visible`).
- **Linkler:** nav linkleri hover'da alttan çizilen 2px çizgi (underline draw, 200ms).
- **Sekmeler:** segmented control — `surface` ray, aktif sekme `card` zemin + ink metin + hafif gölge.
- **Risk pill/gauge:** yalnızca risk token'ları; her zaman ikon + metin (renk tek başına anlam taşımaz).
- **Kategori çubukları:** dolgu rengi değere göre (≥70 high, ≥30 suspicious, >0 low, 0 = line rengi).

## 4. Sayfa
- **Header** (`inv-bg`): logo + ad; slogan yalnızca `sm` ve üstünde. Nav tek satır her genişlikte: mobilde kısa etiketler (Analiz · Toplu · Geçmiş · Yöntem), masaüstünde tam (Analiz · Toplu Analiz · Geçmiş · Nasıl çalışır?). Ayarlar butonu 44px. "AI kapalı" pill'i kalır.
- **Hero** (analiz sayfası üstü): h1 + bir cümle açıklama + **somut gerçek satırı (mono, muted)**: `28 kurumun resmi alan adı · 25+ kırmızı bayrak kuralı · ortalama < 1 sn` (sayıları koddan türet: `BRANDS.length`, `Object.keys(WEIGHTS).length`). Sayfa yüklenince **bir kez** giriş animasyonu: başlık, açıklama, gerçek satırı ve form kartı 8px aşağıdan 400ms, 60ms aralıklı. `prefers-reduced-motion`'da hareket yok.
- **Footer** (`inv-bg`, tek satır): `OltaDedektifi · GDG on Campus TOBB ETÜ Build with AI 2026 · Analizler sunucuda saklanmaz, geçmiş yalnızca tarayıcınızda.`
- Sayfa genişliği: içerik `max-w-3xl` (analiz, geçmiş), toplu analiz `max-w-5xl`; sol-sağ kenarlar eşit.
- `app/icon.svg`: kalkan + olta kancası, accent renk.

## 5. Erişilebilirlik / mobil
- 375px'te yatay kaydırma yok; tüm dokunma hedefleri ≥ 44px; mobilde birincil buton tam genişlik.
- Kontrast: muted metin card/bg üzerinde ≥ 4.5:1 (#4a5068 geçer).
