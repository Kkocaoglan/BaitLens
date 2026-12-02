// lib/i18n/tr.ts
// Türkçe arayüz sözlüğü — mevcut metinlerin BİREBİR aynısı; Türkçe görünüm
// piksel piksel değişmemelidir. EN karşılığı lib/i18n/en.ts'te, aynı anahtar
// kümesiyle tutulur (tests/i18n-ui.test.ts anahtar paritesini doğrular).
// Not: Motor tarafından üretilen rapor içerikleri (sinyal başlık/ayrıntı,
// özet, öneri, trust.headline, faktör etiketleri, failureMessage) bu sözlükte
// DEĞİLDİR; rapor dili için lib/i18n/report-en.ts (başka dal) kullanılır.

import { APP_NAME } from '../brand';

export const tr = {
  meta: {
    description:
      'Şüpheli SMS, e-posta, bağlantı ve ekran görüntülerini kanıta dayalı olarak inceleyen ücretsiz Türkçe oltalama dedektifi.',
  },
  langSwitch: {
    label: 'Dil seçimi',
    tr: 'TR',
    en: 'EN',
    switchTo: 'İngilizceye geç',
  },
  header: {
    nav: {
      analyze: 'Analiz',
      analyzeShort: 'Analiz',
      batch: 'Toplu Analiz',
      batchShort: 'Toplu',
      history: 'Geçmiş',
      historyShort: 'Geçmiş',
      quiz: 'Eğitim',
      quizShort: 'Eğitim',
      about: 'Nasıl çalışır?',
      aboutShort: 'Yöntem',
    },
    tagline: 'Şüpheli mesajı yapıştır, kanıtıyla öğren.',
    aiOff: 'AI kapalı',
    openSettings: 'Ayarları aç',
    navLabel: 'Ana gezinme',
    menu: {
      open: 'Menüyü aç',
      close: 'Menüyü kapat',
    },
    settings: 'Ayarlar',
  },
  footer: {
    note: 'GDG on Campus TOBB ETÜ Build with AI 2026 · Analizler sunucuda saklanmaz, geçmiş yalnızca tarayıcınızda.',
  },
  theme: {
    system: 'Tema: sistem ayarını kullan',
    light: 'Tema: açık',
    dark: 'Tema: koyu',
    group: 'Tema seçimi',
  },
  home: {
    tagline: 'Oltalama dedektifi',
    heading: '{name}: şüpheli mesajı kanıtıyla doğrulayın',
    description:
      'Gelen SMS, e-posta, kısa bağlantı veya ekran görüntüsünü ekleyin; alan adı taklidi, yönlendirme zinciri ve dil tuzaklarını saniyeler içinde görün.',
    factLine:
      '{brands} kurumun resmi alan adı · {rules}+ kırmızı bayrak kuralı · kural motoru < 1 sn, yapay zekâ ile ~5–20 sn',
    quizCta: 'Kendini test et: Sahte mi, gerçek mi?',
    errorTitle: 'Analiz sırasında bir sorun oluştu',
    retry: 'Tekrar dene',
    close: 'Kapat',
    recreateReport: 'Raporu bu dilde yeniden oluştur',
  },
  input: {
    sectionAria: 'Şüpheli içerik girişi',
    tablistAria: 'Giriş türleri',
    tabs: {
      text: 'Metin',
      url: 'Bağlantı (URL)',
      image: 'Ekran görüntüsü',
    },
    filledDot: 'Dolu',
    filledText: 'Metin girildi',
    filledUrl: 'Bağlantı girildi',
    filledImage: 'Görsel eklendi',
    textLabel: 'Şüpheli SMS, e-posta veya kampanya metni',
    textPlaceholder: 'Aldığınız mesajı veya kampanya duyurusunu buraya yapıştırın…',
    urlLabel: 'Şüpheli web adresi veya kısa bağlantı',
    urlPlaceholder: 'ör. bit.ly/ptt-tr-teslim veya https://ornek-site.com',
    urlHintBefore: 'Bağlantının başında ',
    urlHintAfter: ' olmasa da inceleyebilirsiniz.',
    dropTitle: 'Ekran görüntüsünü sürükleyip bırakın veya panodan yapıştırın (Ctrl+V)',
    dropFormats: 'JPG, PNG veya WebP — en fazla 4 MB',
    chooseFile: 'Dosya seç',
    previewAlt: 'Yüklenen ekran görüntüsü önizlemesi',
    exifLine: 'EXIF üst verisi: ',
    exifPresent: 'Mevcut',
    exifAbsent: 'Bulunmadı',
    localOcrNote: 'AI kapalı olduğu için görseldeki yazılar tarayıcınızda yerel OCR ile okunacak.',
    replace: 'Değiştir',
    remove: 'Kaldır',
    qrListAria: 'QR kod içerikleri',
    qrDecoded: 'QR kod çözüldü — bağlantı açılmadı',
    qrEmpty: '(boş QR içeriği)',
    qrKinds: {
      url: 'Bağlantı içeriği',
      sms: 'Kısa mesaj komutu',
      tel: 'Telefon arama komutu',
      mailto: 'E-posta komutu',
      wifi: 'Wi-Fi bağlantı komutu',
      geo: 'Konum verisi',
      text: 'Metin içeriği',
      dangerous: 'Tehlikeli şema',
    },
    errors: {
      onlyImages: 'Yalnızca JPG, PNG veya WebP formatındaki görseller yüklenebilir.',
      imageTooBig: 'Görsel dosyası en fazla 4 MB olabilir.',
      imageReadFailed: 'Görsel dosyası okunamadı.',
      imageLoadFailed: 'Görsel yüklenemedi.',
      imageProcessFailed: 'Görsel işlenirken bir hata oluştu.',
      ocrFailed:
        'Görsel yerel olarak okunamadı. Metni elle yapıştırabilir veya yapay zekâ analizini açabilirsiniz.',
      analyzeFailed: 'Analiz tamamlanamadı. Lütfen bağlantınızı kontrol edip yeniden deneyin.',
      unexpectedResponse: 'Sunucudan beklenmeyen bir yanıt alındı.',
      unexpectedError: 'Beklenmeyen bir hata oluştu.',
      cancelled: 'Analiz iptal edildi. Dilediğiniz zaman yeniden başlatabilirsiniz.',
    },
    ocrStatusLocal: 'Görsel yerel olarak okunuyor (AI kapalı)…',
    ocrStatusFallback: 'Görseldeki yazı yerel OCR ile okunuyor…',
    aiRetrying: 'Tekrar deneniyor…',
    badges: {
      inputs: 'İncelenecek girdiler:',
      textCount: 'Metin ({count} karakter)',
      url: 'Bağlantı (URL)',
      image: 'Ekran görüntüsü',
      clearText: 'Metin girdisini temizle',
      clearUrl: 'Bağlantı girdisini temizle',
      clearImage: 'Görsel girdisini temizle',
    },
    samplesLabel: 'Örnek dene:',
    multiInputHint:
      'Metin, bağlantı ve ekran görüntüsünü aynı anda göndererek daha kapsamlı sonuç alabilirsiniz.',
    aiToggle: 'Yapay zekâ analizi',
    aiOn: 'Açık',
    aiOff: 'Kapalı',
    aiForcedOffBefore: 'Adres çubuğundaki ',
    aiForcedOffAfter: ' nedeniyle kapalı',
    aiTimingNote: 'Yapay zekâ analizi 5–25 sn sürebilir.',
    rescan: 'Yeniden tara',
    rescanTitle: 'Son analiz isteğini (görsel dahil) aynen tekrar gönderir',
    cancel: 'İptal',
    analyze: 'Analiz Et',
    steps: {
      ai: {
        s1: 'Alan adları inceleniyor…',
        s2: 'Yönlendirmeler takip ediliyor…',
        s3: 'Dil kalıpları taranıyor…',
        s4: 'Yapay zekâ analizi…',
      },
      rules: {
        s1: 'Alan adları inceleniyor…',
        s2: 'Yönlendirmeler takip ediliyor…',
        s3: 'Dil kalıpları taranıyor…',
      },
    },
  },
  samples: {
    kargo: {
      label: "Sahte kargo SMS'i",
      description:
        'Aciliyet baskısı, küçük ücret talebi ve kısaltılmış bağlantı içeren sahte teslimat SMS örneği.',
    },
    burs: {
      label: 'Sahte burs duyurusu',
      description:
        'Gerçek dışı burs vaadi, zaman baskısı ve T.C. kimlik / IBAN talebi içeren oltalama örneği.',
    },
    banka: {
      label: 'Banka taklidi e-posta',
      description: 'Tehdit dili, taklit alt alan adı, şifre ve SMS kodu talebi içeren banka oltalama örneği.',
    },
    guvenli: {
      label: 'Resmi site (kontrol)',
      description: 'Resmi devlet portalı e-Devlet adresi üzerinden düşük riskli kontrol örneği.',
    },
    homoglif: {
      label: 'Kiril harfli sahte alan adı',
      description: "İlk 'a' harfi Kiril alfabesinden; Homoglif / Punycode analizi kutusunu gösterir.",
    },
  },
  settings: {
    title: 'Analiz Ayarları',
    close: 'Ayarları kapat',
    server: {
      title: 'Sunucu Durumu',
      checking: 'Kontrol ediliyor…',
      error: 'Sunucuya bağlanılamadı',
      geminiOk: 'Gemini bağlı',
      geminiMissing: 'Gemini yapılandırılmamış',
    },
    ai: {
      title: 'Yapay zekâ analizi',
      description: 'Bağlam, dil nüansları ve ekran görüntüsü yorumu için Gemini kullanılır.',
    },
    redirects: {
      title: 'Yönlendirmeleri takip et',
      description: 'Kısaltılmış bağlantıların gerçek hedef alan adını ortaya çıkarır.',
    },
    trustSplit: {
      title: 'Alan adı / içerik ayrımı',
      description:
        'Rapor, alan adı güveni ve içerik riski bileşenlerini ayrı gösterir. Kapalıyken eski tek-skor görünümü kullanılır (önce/sonra karşılaştırması için).',
    },
    aiForcedOff: {
      before: 'Adres çubuğundaki ',
      after: ' parametresi nedeniyle yapay zekâ analizi kilitli olarak kapalı.',
    },
    aiFailDemo: {
      before: 'Adres çubuğundaki ',
      middle: ' parametresi nedeniyle',
      after:
        ' tüm analizler yapay zekâ çökmesi simülasyonuyla yapılıyor; kural tabanlı yedek analiz kullanılıyor.',
    },
    thresholds: {
      title: 'Risk Eşik Değerleri',
      reset: 'Varsayılana dön',
      suspicious: 'Şüpheli ≥',
      high: 'Yüksek ≥',
      error: 'Şüpheli eşiği yüksek risk eşiğinden küçük olmalıdır.',
    },
    history: {
      title: 'Yerel Geçmiş Yönetimi',
      export: 'Geçmişi JSON dışa aktar',
      import: 'JSON içe aktar',
      clear: 'Geçmişi temizle',
      confirmClear: 'Evet, tümünü sil',
      cancel: 'Vazgeç',
      feedback: {
        emptyExport: 'Dışa aktarılacak kayıtlı analiz bulunmuyor.',
        exported: '{count} analiz raporu JSON olarak indirildi.',
        imported: '{count} rapor geçmişe eklendi.',
        importFailed: 'Dosya içe aktarılamadı.',
        cleared: 'Tarayıcı geçmişi temizlendi.',
      },
    },
  },
  report: {
    securityCard: 'Güvenlik Karnesi',
    boundary: {
      title: 'Bu rapor gösterilemedi',
      detail: 'Rapor verisi bozuk veya eksik görünüyor. Analizi yeniden çalıştırabilirsiniz.',
    },
    inputKinds: {
      text: 'Metin',
      url: 'Bağlantı',
      image: 'Görsel',
    },
    bandLabel: '{band}',
    thresholdNote: 'Eşik ayarlarınıza göre değerlendirildi.',
    claimedBrand: {
      label: 'İddia edilen kurum: {name} — Resmi kanallar: ',
      officialDomains: 'Resmi alan adları:',
    },
    categoryTitle: 'Kategori Risk Dağılımı',
    categoryScoreAria: '{label} risk skoru',
    recommendations: {
      title: 'Korunma Önerileri',
      fallback:
        'Şüpheli bağlantılara tıklamadan önce işleminizi her zaman kurumun resmi mobil uygulaması veya internet sitesi üzerinden doğrulayın.',
    },
    exif: {
      title: 'Görsel Üst Verisi (EXIF)',
      software: 'Yazılım',
      device: 'Cihaz',
      created: 'Oluşturulma tarihi',
      modified: 'Değiştirilme tarihi',
    },
    aiUsed: 'Yapay zekâ analizi',
    aiOff: 'AI kapalı — yalnızca kural motoru',
    piiMasked: 'Kişisel veriler yapay zekâya gönderilmeden maskelendi ({count} öğe)',
    engine: 'Motor v{version}',
    downloadJson: 'Raporu JSON indir',
    copySummary: 'Panoya kopyala (özet)',
    copiedSummary: 'Özet kopyalandı',
    newAnalysis: 'Yeni analiz',
    copyLines: {
      title: '{name} Güvenlik Karnesi',
      score: 'Risk skoru: {score} / 100 ({band})',
      verdict: 'Karar: {verdict}',
      summary: 'Özet: {summary}',
      brand: 'İddia edilen kurum: {brand} (Resmi: {domains})',
      topSignals: 'Öne çıkan bulgular:',
    },
  },
  // Şablonlu anahtarlarla kullanılan üst düzey etiket kümesi (RiskGauge,
  // ReportCard, SignalList, ScanTimeline vb. `bands.${b}` biçiminde çağırır).
  // TR metinleri i18n öncesi bileşenlerdeki birebir Türkçe metinlerdir.
  bands: {
    low: 'Düşük Risk',
    suspicious: 'Şüpheli',
    high: 'Yüksek Risk',
  },
  bandShort: {
    low: 'Düşük',
    suspicious: 'Şüpheli',
    high: 'Yüksek',
  },
  categories: {
    domain: 'Alan adı',
    redirect: 'Yönlendirme',
    language: 'Dil ve manipülasyon',
    sensitive_data: 'Hassas veri talebi',
    visual: 'Görsel',
    metadata: 'Üst veri',
    official_source: 'Resmi kaynak',
  },
  severity: {
    critical: 'Kritik',
    high: 'Yüksek',
    medium: 'Orta',
    low: 'Düşük',
    info: 'Bilgi',
  },
  verdict: {
    low: 'Belirgin risk işareti bulunamadı',
    suspicious: 'Şüpheli içerik',
    high: 'Yüksek oltalama riski',
  },
  trust: {
    heading: 'Alan adı güveni ve içerik riski — iki ayrı bileşen',
    platformAbuseTitle: 'Güvenilir platform istismarı şüphesi',
    domain: {
      title: 'Alan adı güveni',
      aria: 'Alan adı güveni {score} / 100',
      levels: {
        high: 'Yüksek güven',
        medium: 'Orta güven',
        low: 'Düşük güven',
        unknown: 'Bilinmiyor',
      },
      platform: 'Platform: ',
      publisherUnverified: ' — yayıncı doğrulanamadı; içerik üçüncü kişilere aittir',
    },
    content: {
      title: 'İçerik riski',
      aria: 'İçerik riski {score} / 100',
      bands: {
        low: 'Düşük',
        suspicious: 'Şüpheli',
        high: 'Yüksek',
      },
      sourcesLabel: 'İncelenen kaynaklar:',
      sources: {
        message: 'Mesaj metni',
        landing: 'Hedef sayfa',
        image: 'Görsel',
      },
      empty: 'İçerik incelenemedi.',
      points: '{count} puan',
    },
    limitedNote:
      'İçerik incelenemedi; alan adı güveni tek başına güvenli olduğu anlamına gelmez.',
    note: 'Nihai karar iki bileşenin birleşimidir; temiz alan adı içerik riskini düşürmez.',
  },
  signals: {
    title: 'Tespit Edilen Kırmızı Bayraklar',
    riskCount: '{count} risk bulgusu',
    empty: 'Risk artırıcı bir kırmızı bayrak tespit edilmedi.',
    contributionsNote:
      'Kanıtlar birbirini tamamladığı için katkılar toplanmaz; her değer o kanıt çıkarılınca skorun ne kadar düşeceğini gösterir.',
    groupContribution: 'Grubun katkısı: +{count}',
    groupContributionTitle: 'Bu gruptaki tüm kanıtlar çıkarılınca risk skorunun düşeceği miktar',
    sourceAi: 'Yapay zekâ',
    sourceRule: 'Kural',
    contribution: 'Skora katkı: +{count} puan',
    officialFinding: 'Resmi kaynak bulgusu',
    info: 'Bilgi',
  },
  highlighted: {
    title: 'Vurgulanan Metin Kanıtları',
    markAria: '{tooltip} — ilgili kırmızı bayrağa git',
    hint: 'Vurgulu bölümlere tıklayarak aşağıdaki ilgili bulgu açıklamasına gidebilirsiniz.',
  },
  urlSummary: {
    title: 'Alan Adı Özeti',
    linkCount: '{count} bağlantı',
    empty: 'İncelenen içerikte bağlantı (URL) tespit edilmedi.',
    enteredLink: 'Girilen bağlantı',
    qrFrom: 'QR koddan · sunucu ziyaret etmedi',
    usom: {
      listed: 'USOM kara listesinde: ',
      defaultTitle: 'Zararlı bağlantı',
      notListed: 'USOM listesinde yok (bu güvenli olduğu anlamına gelmez)',
      failed: 'USOM sorgulanamadı',
    },
    shortener: 'Kısaltılmış bağlantı',
    userContent: 'Ücretsiz barındırma / kullanıcı içeriği',
    userContentNote:
      'Bu bağlantı herkesin ücretsiz sayfa veya form yayınlayabildiği bir platformda barındırılıyor; güvenilir görünen üst alan adı ({domain}) sayfanın resmi bir kuruma ait olduğunu kanıtlamaz.',
    userContentNoteLabel: 'Kullanıcı içeriği notu:',
    officialDomain: 'Resmi alan adı',
    brandMatch: {
      typosquat: 'Harf oyunu: {a} ↔ {b} ({count} harf farkı)',
      homoglyph: 'Benzer görünen karakterler: {a} ↔ {b}',
      subdomain: 'Marka adı alt alan adına gizlenmiş: gerçek alan adı {a}',
      keyword: 'Marka adı resmi olmayan bir alan adında geçiyor: {a}',
    },
    finalUrl: 'Son hedef URL',
    redirectChain: 'Yönlendirme zinciri',
    landing: {
      title: 'Hedef sayfa (yalnızca metin olarak incelendi)',
      pageTitle: 'Başlık: ',
      passwordField: 'Şifre alanı: ',
      cardField: 'Kart bilgisi alanı: ',
      present: 'Var ({count})',
      absent: 'Yok',
      externalForm: 'Dışa giden form: ',
      metaRefresh: 'Meta yenileme: ',
      failed: 'Hedef sayfa incelenemedi.',
    },
    grid: {
      registrableDomain: 'Kayıtlı alan adı',
      tld: 'Üst uzantı (TLD)',
      punycode: 'Punycode (xn--)',
      yes: 'Evet',
      no: 'Hayır',
      skeleton: 'İskelet (Skeleton)',
      domainAge: 'Alan adı yaşı',
      days: '{count} gün',
      fromCert: ' (sertifika kaydından)',
    },
  },
  confusable: {
    aria: 'Homoglif ve punycode analizi',
    title: 'Homoglif / Punycode analizi',
    mixedWarning: 'Karışık alfabe (mixed-script) uyarısı',
    unicodeForm: 'Unicode biçim',
    punycodeForm: 'Punycode biçim (xn--)',
    scriptsLabel: 'Alfabeler:',
    scripts: {
      Latin: 'Latin',
      'Latin-accented': 'Latin (aksanlı)',
      'Turkish-Latin-ext': 'Latin (Türkçe)',
      Cyrillic: 'Kiril',
      Greek: 'Yunan',
      Armenian: 'Ermeni',
      Cherokee: 'Çeroki',
      Other: 'Diğer',
    },
    charKind: {
      info: 'bilgi',
      suspicious: 'şüpheli',
    },
    table: {
      captionSuspicious:
        'Alan adındaki şüpheli (karıştırılabilir) karakterler, kod noktaları ve benzedikleri ASCII harfler',
      captionLegit:
        'Alan adındaki bilgi niteliğindeki (tek alfabeli) Unicode karakterler, kod noktaları ve benzedikleri ASCII harfler',
      char: 'Karakter',
      codePoint: 'Kod noktası',
      script: 'Alfabe',
      looksLike: 'Benzediği harf',
    },
    legitNote:
      'Alan adının tüm Unicode karakterleri tek alfabeden ({script}); marka taklidi sinyali yok. Karakterler bilgi amaçlı listelendi.',
    skeletonLabel: 'Görsel iskelet (neye benziyor): ',
    sr: {
      punycode:
        'Alan adı punycode (xn--) kodlaması kullanıyor: ASCII biçimi {ascii}, Unicode biçimi {unicode}.',
      unicodeOnly: 'Alan adı Unicode karakterler içeriyor: {host}.',
      mixed:
        'Uyarı: Aynı etikette Latin harflerle başka bir alfabenin harfleri karışık kullanılmış; bu, benzer görünümlü sahte alan adı saldırılarının tipik işaretidir.',
      noMixed: 'Karışık alfabe tespit edilmedi.',
      found: '{count} {kind} karakter bulundu: {list}.',
      foundItem: '{codePoint} {script} alfabesinden, {looksLike} harfine benziyor',
      noneFound: 'Şüpheli karakter bulunmadı.',
      skeleton: 'Alan adının görsel iskeleti (ASCII karşılığı): {skeleton}.',
    },
  },
  timeline: {
    aria: 'Tarama geçmişi',
    title: 'Bu bağlantının tarama geçmişi ({count} tarama)',
    hint: 'Aynı bağlantıyı şimdi tekrar analiz eder ve önceki taramayla karşılaştırır.',
    rescan: 'Yeniden tara',
    rescanning: 'Yeniden taranıyor…',
    empty: 'Henüz kayıtlı tarama yok.',
    current: '(bu tarama)',
    same: 'aynı',
  },
  scanChange: {
    aria: 'Tarama karşılaştırması',
    inlineTitle: 'Tarama karşılaştırması:',
    title: 'Tarama karşılaştırması',
    previous: 'Önceki tarama:',
    current: 'Bu tarama:',
    elapsedSuffix: ' sonra',
    colField: 'Alan',
    colBefore: 'Önceki',
    colNow: 'Şimdi',
    mobileBefore: 'Önceki:',
    mobileNow: 'Şimdi:',
    addedSignals: 'Yeni bulgular',
    removedSignals: 'Kaybolan bulgular',
  },
  share: {
    nativeSend: 'Ailene gönder',
    copyLink: 'Bağlantıyı kopyala',
    linkCopied: 'Bağlantı kopyalandı',
    whatsapp: 'WhatsApp’ta gönder',
    note: 'Paylaşılan bağlantı mesaj metnini içermez; yalnız sonuç özeti.',
    copyError: 'Bağlantı kopyalanamadı. Bağlantıyı elle kopyalayabilirsiniz.',
    nativeTitle: `${APP_NAME} raporu`,
    text: `Bu mesajı ${APP_NAME} ile kontrol ettim: {band} — {reason}. Ayrıntı: {url}`,
  },
  shared: {
    loading: 'Paylaşılan sonuç yükleniyor…',
    errorTitle: 'Paylaşım bağlantısı okunamadı',
    errorDetail:
      'Bağlantı bozuk veya eksik kopyalanmış olabilir. Kontrol etmek için kendi mesajınızı analiz edebilirsiniz.',
    cta: 'Kendi mesajını kontrol et',
    header: `${APP_NAME} sonucu`,
    bands: {
      low: 'Düşük risk',
      suspicious: 'Şüpheli',
      high: 'Yüksek risk',
    },
    kinds: {
      text: 'Metin',
      url: 'Bağlantı',
      image: 'Görsel',
    },
    domainTrust: 'Alan adı güveni',
    contentRisk: 'İçerik riski',
    why: 'Neden?',
    noSignals: 'Belirgin bir risk sinyali bulunmadı.',
    what: 'Ne yapmalı?',
    domainLabel: 'Analiz edilen bağlantının alan adı: ',
    note: 'Paylaşılan bağlantı analiz edilen mesaj metnini içermez; yalnızca sonuç özeti taşır.',
  },
  paylas: {
    title: 'Paylaşılan mesaj analiz ediliyor…',
    detail: `${APP_NAME}’e aktarılıyorsunuz. Analiz ekranı birkaç saniye içinde açılacak.`,
  },
  history: {
    title: 'Analiz Geçmişi',
    description:
      'Son 50 incelemeniz yalnızca kendi tarayıcınızda saklanır. Aynı bağlantıya yapılan taramalar bir arada gruplanır.',
    exportButton: 'Dışa / İçe Aktar',
    empty: {
      title: 'Henüz kayıtlı bir analiz yok',
      detail: 'Şüpheli bir mesajı veya bağlantıyı incelediğinizde sonuçlar burada listelenir.',
      cta: 'Analiz sayfasına git',
    },
    changed: 'Değişti',
    domainTrustPill: 'Alan adı güveni {score}/100',
    domainTrustTitle: 'Alan adı güveni (yüksek = güvenilir alan adı)',
    contentRiskPill: 'İçerik riski {score}/100',
    contentRiskTitle: 'İçerik riski (yüksek = riskli içerik)',
    scansMeta: '{count} tarama · son: {date}',
    rescan: 'Yeniden tara',
    rescanTitle: 'Bu bağlantı için yeni bir tarama başlatır',
    showScans: 'Taramaları göster',
    hideScans: 'Taramaları gizle',
    openReport: 'Raporu aç',
    hideReport: 'Raporu gizle',
    ungrouped: 'Bağlantısız analizler',
    noPreview: 'İçerik önizlemesi yok',
  },
  batch: {
    title: 'Toplu Analiz',
    description:
      'En fazla {max} adet mesaj veya bağlantıyı JSON dosyasıyla, satır satır ya da CSV dosyasıyla sırayla tarayın.',
    exampleCsv: 'Örnek CSV indir',
    exampleJson: 'Örnek JSON indir',
    activeSettings: 'Etkin analiz ayarları:',
    aiOn: 'Yapay zekâ açık',
    aiOff: 'AI kapalı — kural motoru',
    redirectsOn: 'Yönlendirme takibi açık',
    redirectsOff: 'Yönlendirme takibi kapalı',
    useAiEverywhere: 'Tümünde yapay zekâ kullan',
    changeSettings: 'Ayarları değiştir',
    aiNoticeFreeLimit:
      'Ücretsiz yapay zekâ kotasını korumak için ilk 10 bağlantıdan sonra yapay zekâ kapatıldı. Kalan bağlantılar kural motoruyla analiz ediliyor.',
    aiNoticeQuota: 'AI kotası doldu; kalan bağlantılar kural tabanlı yedek analizle sürüyor',
    inputAria: 'Toplu girdi seçimi',
    tablistAria: 'Toplu giriş yöntemi',
    tabs: {
      json: 'JSON Dosyası',
      lines: 'Satır Satır Metin',
      csv: 'CSV Dosyası',
    },
    jsonDrop: {
      title: 'JSON dosyasını sürükleyip bırakın veya seçin',
      formats:
        'Desteklenen biçimler: metin dizisi {array}, nesne dizisi {objects} veya {messages} (en fazla {max} öğe)',
      array: '["..."]',
      choose: 'JSON dosyası seç',
    },
    jsonValidated: '{count} öğe doğrulandı ve sırayla analiz edilmeye hazır.',
    lines: {
      label: 'Her satıra bir mesaj veya bağlantı (URL) yazın',
      count: '{count} / {max} satır',
      placeholder:
        'PTT Kargo: 24 saat içinde 9,90 TL ödeyin: bit.ly/ptt-tr-teslim\nhttps://garanti-bonus.web.app\nYarın saat 14:00 toplantımız var.\nhttps://www.turkiye.gov.tr',
    },
    csvDrop: {
      title: 'CSV dosyasını sürükleyip bırakın veya seçin',
      columns:
        'Sütunlar: {url}, {text}, {id} (başlık satırı isteğe bağlı; ayraç virgül/noktalı virgül/sekme otomatik tanınır, en fazla {max} bağlantı ve 1 MB)',
      choose: 'CSV dosyası seç',
    },
    csvValidated: '{count} bağlantı doğrulandı ve sırayla analiz edilmeye hazır.',
    headerFound: 'Başlık satırı bulundu.',
    headerMissing: 'Başlık satırı yok.',
    delimiter: 'Ayraç: ',
    delimiterTab: 'sekme',
    duplicatesSkipped: '{count} yinelenen satır atlandı.',
    previewRow: 'CSV satırı',
    previewContent: 'İçerik',
    previewMore: '… ilk 10 satır gösteriliyor (toplam {count} bağlantı)',
    errorsTitle: '{count} satır atlanacak:',
    errorsMore: '… {count} hata daha',
    footerNote:
      'Öğeler sunucuya sırayla gönderilir ve etkin ayarlarla (AI / yönlendirme) değerlendirilir.',
    footerRunningNote: ' Arayüz donmaz; her sonuç anında listelenir.',
    stop: 'Durdur',
    resume: 'Devam et',
    start: 'Toplu Analizi Başlat',
    running: 'Analiz Ediliyor…',
    progress: {
      paused: 'Duraklatıldı — ardışık hatalar',
      label: 'İlerleme',
      stopped: 'Durduruldu',
      done: 'Tamamlandı',
      counts: '{done} / {total} öğe (%{percent})',
      aria: 'Toplu analiz ilerlemesi',
      ok: 'Tamamlandı: {count}',
      error: 'Hata: {count}',
      retrying: 'Yeniden deneniyor: {count}',
      eta: 'Tahmini kalan süre: {eta}',
    },
    resultsAria: 'Toplu analiz sonuçları',
    summary: '{count} başarılı analiz',
    bandHigh: '{count} Yüksek',
    bandSuspicious: '{count} Şüpheli',
    bandLow: '{count} Düşük',
    errorRows: '{count} hatalı satır',
    downloadJson: 'Sonuçları JSON indir',
    downloadCsv: 'CSV indir',
    table: {
      shortText: 'Kısa metin',
      risk: 'Risk %',
      status: 'Durum / Bant',
      domainTrust: 'Alan adı güveni',
      contentRisk: 'İçerik riski',
      topTwo: 'En güçlü 2 bayrak',
      detail: 'Detay',
    },
    live: {
      pending: 'Bekliyor',
      running: 'Analiz ediliyor…',
      retrying: 'Yeniden deneniyor ({attempt}/{max})',
    },
    errorBadge: 'Hata',
    aiFallbackBadge: 'AI yedek: kural',
    noSignals: 'Risk bulgusu yok',
    noContent: 'İçerik yok',
    openRowAria: '{row}. satır raporunu {state}',
    rowOpen: 'aç',
    rowClose: 'kapat',
    mobileShow: 'Raporu aç',
    mobileHide: 'Gizle',
    errors: {
      invalidJson: 'Seçilen dosya geçerli bir JSON belgesi değil.',
      jsonFormat:
        'JSON biçimi tanınamadı. Dizi ([...]) veya { "messages": [...] } nesnesi yükleyin.',
      emptyJson: 'İncelenecek en az 1 mesaj veya bağlantı bulunmalıdır.',
      tooManyItems:
        'Tek seferde en fazla {max} öğe analiz edilebilir (dosyada {count} öğe var).',
      emptyItem: '{row}. öğe boş metin olamaz.',
      invalidItem: '{row}. öğe geçersiz: metin veya { id, text, url } nesnesi olmalıdır.',
      idNotString: '{row}. öğedeki "id" alanı metin olmalıdır.',
      textNotString: '{row}. öğedeki "text" alanı metin olmalıdır.',
      urlNotString: '{row}. öğedeki "url" alanı metin olmalıdır.',
      missingValue: '{row}. öğede geçerli bir "text" veya "url" değeri bulunmalıdır.',
      emptyLines: 'Lütfen en az bir satır mesaj veya bağlantı girin.',
      tooManyLines: 'En fazla {max} satır analiz edilebilir (girilen: {count}).',
      onlyJson: 'Lütfen yalnızca .json uzantılı bir dosya seçin.',
      onlyCsv: 'Lütfen yalnızca .csv uzantılı bir dosya seçin.',
      csvTooBig: 'CSV dosyası en fazla 1 MB olabilir.',
      jsonReadFailed: 'JSON dosyası okunamadı.',
      csvReadFailed: 'CSV dosyası okunamadı.',
      needJson: 'Lütfen önce geçerli bir JSON dosyası yükleyin.',
      needCsv: 'Lütfen önce geçerli bir CSV dosyası yükleyin.',
      invalidInput: 'Girdi doğrulanamadı.',
      serverError: 'Sunucu hatası ({status})',
      networkError: 'Ağ hatası',
    },
    historyTrimmed:
      'Geçmiş en fazla {max} rapor saklar; bu çalıştırmadan en yeni {max} rapor geçmişe eklendi, daha eski kayıtlar listeden çıkarıldı.',
  },
  quiz: {
    title: 'Sahte mi, gerçek mi?',
    description:
      'Gelen mesajı oku ve kararını ver: {fake} mi {real} mi? Cevabından sonra ipuçlarını ve dedektif motorunun kararını karşılaştır.',
    challenge: 'Meydan okuma: arkadaşın {score} doğru yaptı. Sıra sende!',
    correctLabel: 'Doğru:',
    messageAria: 'Gelen mesaj',
    senderLabel: 'Gönderen:',
    channels: {
      sms: 'Kısa mesaj (SMS)',
      eposta: 'E-posta',
      whatsapp: 'WhatsApp',
    },
    answers: {
      fake: 'Sahte',
      real: 'Gerçek',
    },
    feedback: {
      correct: 'Doğru!',
      wrongFake: 'Yanlış — bu mesaj sahteydi.',
      wrongReal: 'Yanlış — bu mesaj gerçekti.',
      cluesTitle: 'İpuçları',
      explanationTitle: 'Açıklama',
    },
    detective: {
      aria: 'Dedektif motorunun kararı',
      title: 'Dedektif ne diyor?',
      button: 'Dedektif ne diyor?',
      hint: 'Sezgin ile motorun kararını yan yana gör: mesaj kural motoruna yapay zekâ kapalı biçimde gönderilir.',
      loading: 'Motor analiz ediyor…',
      error: 'Dedektif şu anda yanıt vermedi. Birazdan tekrar deneyebilirsin.',
      noSignals: 'Motor belirgin bir risk sinyali bulamadı.',
      note: 'Not: motorun kararı senin kararından farklı olabilir; motor da yanılır. İpuçları en güçlü kanıttır.',
    },
    next: 'Sonraki',
    seeSummary: 'Özeti gör',
    done: {
      title: 'Oyun bitti!',
      playAgain: 'Tekrar oyna',
      challengeFriend: 'Bir arkadaşına meydan oku',
      whatsappChallenge: 'WhatsApp’ta meydan oku',
      copyChallenge: 'Meydan okumayı kopyala',
      copied: 'Kopyalandı',
      copyError: 'Meydan okuma kopyalanamadı; lütfen tekrar deneyin.',
      note: 'Paylaşılan bağlantı yalnızca puanı taşır; mesaj içermez.',
      back: 'Analiz ekranına dön',
      shareTitle: 'Sahte mi, gerçek mi? — meydan okuma',
      challengeText: `${APP_NAME}’in "Sahte mi, gerçek mi?" oyununda {score} doğru yaptım. Sen de kendini dene: {url}`,
    },
    levels: {
      high: 'Kusursuz bir dedektifsin: sahte mesajların tuzaklarını yakalıyorsun.',
      mid: 'İyi yol aldın; şüpheli mesajların çoğunu fark ediyorsun. İpuçlarına dikkat: aciliyet, ödül vaadi ve hassas bilgi istekleri.',
      low: 'Sahte mesajları ayırt etmek pratik gerektiriyor. İpucu: hiçbir resmî kurum SMS ile şifre, kod veya ödeme istemez.',
    },
    turkishNote: 'Messages are in Turkish (real-world Turkish scams); clues are in English.',
  },
  about: {
    title: 'Nasıl çalışır?',
    intro:
      '{name}, yalnızca bir tahmin skoru üretmek yerine kararını somut teknik kanıtlara dayandırır. Her puan artışının hangi kuraldan veya bulgudan geldiğini şeffaf biçimde görebilirsiniz.',
    formula: {
      label: 'Puanlama Formülü',
      body:
        'Burada wᵢ, tespit edilen her kırmızı bayrağın 0 ile 1 arasındaki risk katkısını temsil eder. Varsayılan olarak %{suspicious} ve üzeri {suspiciousWord}, %{high} ve üzeri {highWord} kabul edilir; bu eşikleri ayarlardan değiştirebilirsiniz.',
    },
    engineSignals: {
      title: 'Kural Motoru Sinyalleri ve Ağırlıkları',
      description:
        'Aşağıdaki tablo, doğrudan sistem yapılandırmasından alınan sinyal kimliklerini ve bireysel ağırlık katsayılarını gösterir.',
      colId: 'Sinyal Kimliği',
      colDescription: 'Açıklama',
      colWeight: 'Ağırlık (wᵢ)',
      defaultDescription: 'Kural motoru risk sinyali',
    },
    metrics: {
      title: 'Ölçüm: ne kadar iyiyiz, nerede yanılıyoruz?',
      intro:
        'Ayarlama seti: kuralları geliştirirken kullandığımız örnekler. Bağımsız set: haber ve kurum uyarılarından derlenen, kurallara göre {notTuned} örnekler.',
      notTuned: 'AYAR YAPILMAYAN',
      tuning: {
        title: 'Ayarlama seti',
        suffix: '(tests/eval)',
        summary:
          '{count} sentetik vaka ({composition}) — kurallar bu sete göre ayarlanmıştır.',
        colThreshold: 'Eşik',
        colCorrect: 'Doğru',
        colFalseAlarm: 'Yanlış alarm',
        colMiss: 'Kaçırma',
        colAccuracy: 'Doğruluk',
        note: 'Yanlış alarm: zararsız mesajı Şüpheli/Yüksek saymak. Kaçırma: oltalamayı Düşük saymak.',
        thresholdA: 'Eşik A (≥ 30 → Şüpheli)',
        thresholdB: 'Eşik B (≥ 70 → Yüksek)',
        composition: '30 oltalama, 30 zararsız örnek',
      },
      heldout: {
        title: 'Bağımsız set',
        suffix: '(tests/heldout)',
        summary: '{count} gerçekçi vaka — bu sete göre hiçbir kural/eşik ayarı yapılmamıştır.',
        phishCaught: 'Oltalama yakalama (≥ Şüpheli)',
        phishHigh: 'Bunların Yüksek banta çıkanı',
        benignFalseAlarm: 'Zararsız yanlış alarm (≠ Düşük)',
        grayBenignHigh: 'Gri-meşru örnekte yanlış Yüksek (hata)',
        grayRiskyLow: 'Gri-riskli örnekte Düşük kalma (yumuşak kaçırma)',
      },
      missesTitle: 'Bilinen kör noktalar',
      falseAlarm: 'yanlış alarm',
      miss: 'kaçırma',
      footer:
        'Ölçüm saati: {measuredAt} — yapay zekâ kapalıyken (yalnızca kural motoru) ölçülmüştür. Değerler {command} çıktısından aynen alınmıştır; hata payı ve güncelleme sorumluluğu bizdedir.',
      misses: {
        'h-benign-12':
          'Meşru bir Google Forms ödev formu paylaşımı Şüpheli çıktı (skor 35): kullanıcı-içerik barındırma sinyali meşru form bağlantılarında da tetikleniyor.',
        'h-phish-12':
          'Arabuluculuk/icra tehdidiyle telefonla aratma mesajı Düşük kaldı (skor 14): telefonla arama ve tehdit dili birlikte Yüksek ağırlığa ulaşamadı.',
        'h-phish-13':
          'UYAP formatlı sahte tebligat bağlantısı yakalanmadı (skor 0): resmî kurum adı taklidi yalnızca marka listesi üzerinden çalışıyor; UYAP anahtarı kural setinde yok.',
        'h-phish-17':
          'Banka çalışanı taklidiyle SMS onay kodu isteme yakalanmadı (skor 0): telefonla arama bağlamındaki kod isteme kalıbı tek başına eşik aşamadı.',
        'h-grayr-01':
          'Kısaltılmış bağlantı + bilgi güncelleme mesajı Düşük kaldı (skor 25): bağlantı kısaltıcısı tek başına zayıf bir sinyal; hedef belirsizliği ölçülemiyor.',
        'h-grayr-05':
          'Ön ödeme istenen "kazanç" mesajı yakalanmadı (skor 0): çekim öncesi vergi/ön ödeme kalıbı kural setinde yok.',
        'h-grayr-09':
          'WhatsApp doğrulama kodunu "yanlışlıkla size gönderildi" hilesiyle isteme yakalanmadı (skor 0).',
        'h-grayr-10':
          'Microsoft Forms üzerinde sahte fatura + oturum açma Düşük kaldı: güvenilir platform istismarı tek başına risk ağırlığı taşımıyor; içerik incelemesi gerekiyor.',
      },
    },
    privacy: {
      title: 'Gizlilik Notu',
      body:
        'Gönderdiğiniz metin, bağlantı ve ekran görüntüleri sunucu veritabanında kalıcı olarak saklanmaz. Analiz geçmişiniz yalnızca kendi cihazınızdaki tarayıcı depolamasında ({localStorage}) tutulur.',
    },
    limits: {
      title: 'Bilinen Sınırlar',
      body:
        'Hiçbir otomatik güvenlik aracı %100 kesinlik garanti edemez. Çok yeni alan adları, yerel ağ bağlantıları veya karmaşık sosyal mühendislik kurguları düşük skor alabilir; şüphe duyduğunuzda kurumu her zaman resmi uygulaması veya {eDevlet} üzerinden doğrulayın.',
    },
    cta: 'Analize Başla',
    // Sinyal kimliği 'grup.ad' biçiminde; lookup nokta ile ayrıştırdığı için
    // iç içe tutulur: about.signalDescriptions.<grup>.<ad>
    signalDescriptions: {
      domain: {
        homoglyph: 'Görünüm benzeşimi (homoglyph) karakterleriyle alan adı taklidi',
        punycode: 'Uluslararası Punycode (xn--) kodlaması ile gizlenen alan adı',
        typosquat: 'Resmi kurum alan adına çok yakın yazım hatası (typosquatting)',
        brand_in_subdomain: 'Bilinen kurum adının aldatıcı alt alan adında kullanılması',
        brand_keyword: 'Resmi olmayan bir alan adında kurum adının geçmesi',
        user_content_host: 'Herkesin sayfa veya form yayınlayabildiği ücretsiz barındırma / kullanıcı içeriği alanı',
        ip_host: 'Alan adı yerine doğrudan ham IP adresi kullanılması',
        suspicious_tld: 'Oltalama saldırılarında sık kullanılan riskli uzantı (TLD)',
        shortener: 'Gerçek hedefi gizleyen bağlantı kısaltma servisi',
        young: 'Yakın zamanda tescil edilmiş genç alan adı',
        no_https: 'Şifreli HTTPS protokolü kullanmayan güvensiz bağlantı',
        many_subdomains: 'Olağandışı sayıda alt alan adı katmanı',
        at_symbol: 'URL adresinde hedefi gizleyen @ işareti kullanımı',
        long_url: 'Parametrelerle karmaşıklaştırılmış aşırı uzun URL',
        phish_keywords: 'Adres içinde login, verify, guncelle, dogrula gibi kelimeler',
      },
      redirect: {
        cross_domain: 'Bağlantının farklı bir alan adına yönlendirmesi',
        too_many: 'Çok aşamalı zincirleme yönlendirme',
      },
      official_source: {
        mismatch: 'İddia edilen kurum ile tespit edilen alan adının uyuşmaması',
      },
      sensitive: {
        credentials: 'Parola veya internet bankacılığı şifresi talebi',
        card: 'Kart numarası, son kullanma tarihi veya CVV talebi',
        tckn: 'T.C. kimlik numarası talebi',
        iban: 'IBAN veya banka hesap bilgisi talebi',
        otp: 'SMS doğrulama / tek kullanımlık şifre (OTP) talebi',
      },
      lang: {
        urgency: 'Acele ettiren zaman baskısı ("son 2 saat", "hemen")',
        threat: 'Hesap askıya alma, haciz veya yasal işlem tehdidi',
        too_good: 'Gerçek dışı karşılıksız burs, ödül veya hediye vaadi',
        payment_request: 'Gönderi veya ödül için küçük ücret / gümrük bedeli talebi',
      },
      metadata: {
        edited: 'Ekran görüntüsü üst verisinde (EXIF) düzenleme yazılımı izi',
      },
      threat_intel: {
        usom: 'T.C. Siber Güvenlik Başkanlığı USOM kara listesinde kayıtlı adres',
      },
      intent: {
        credential_harvest: 'Marka taklidi ile birlikte veri toplama niyeti (PhishIntention)',
      },
      qr: {
        dangerous_scheme: 'QR kodda tehlikeli şema (tel:, sms:, javascript: vb.)',
        non_url_payload: 'QR kodun URL dışı ve doğrulanamayabilir içerik taşıması',
      },
      page: {
        password_field: 'Hedef sayfada şifre giriş alanı tespit edilmesi',
        card_fields: 'Hedef sayfada kart bilgisi giriş alanı tespit edilmesi',
        tckn_field: 'Hedef sayfada T.C. kimlik numarası alanı tespit edilmesi',
        external_form_action: 'Hedef sayfadaki formun verileri başka bir alan adına göndermesi',
        brand_title_mismatch: 'Resmi olmayan alan adında sayfa başlığının bir markayı taklit etmesi',
        meta_refresh: 'Hedef sayfada otomatik HTML yönlendirmesi (meta refresh) bulunması',
        obfuscated_js: 'Hedef sayfa kaynağında gizlenmiş (obfuscated) JavaScript kalıpları',
      },
    },
    steps: {
      s1: {
        title: 'Alan adı ve URL incelemesi',
        detail:
          'Metin içindeki veya doğrudan girilen bağlantılar ayrıştırılır. Punycode kodlaması, görünüm benzeşimi (homoglyph), bilinen kurum alan adlarına yazım yakınlığı (typosquatting), alt alan adı hileleri ve RDAP üzerinden alan adı yaşı kontrol edilir.',
      },
      s2: {
        title: 'Yönlendirme takibi',
        detail:
          'Kısaltılmış veya maskelenmiş bağlantılar en fazla {maxHops} adıma kadar güvenle takip edilir; farklı alan adına sıçrama ve gereksiz yönlendirme zincirleri tespit edilir.',
      },
      s3: {
        title: 'Hedef sayfa incelemesi (PhishIntention)',
        detail:
          'Yönlendirme sonrasındaki hedef sayfa, sunucu tarafından yalnızca metin olarak incelenir: sayfada hiçbir kod çalıştırılmaz ve içerik en fazla {maxBytes} bayt ile sınırlandırılır. Şifre, kart veya T.C. kimlik numarası giriş alanları, verileri başka bir alan adına gönderen formlar, başlıktaki marka taklidi ve otomatik yönlendirme etiketleri tespit edilir. QR kod kaynaklı bağlantılar ve resmi alan adları bu aşamada atlanır.',
      },
      s4: {
        title: 'USOM kara listesi',
        detail:
          'Her alan adı, T.C. Siber Güvenlik Başkanlığı’nın Ulusal Siber Olaylara Müdahale Merkezi (USOM) kara listesinde sorgulanır. Listede kayıtlı bir adres, en güçlü risk sinyallerinden birini üretir; listede olmamak ise güvenli olduğu anlamına gelmez.',
      },
      s5: {
        title: 'Sertifika şeffaflığı',
        detail:
          'RDAP üzerinden alan adı yaşı alınamazsa, alan adının Sertifika Şeffaflığı (Certificate Transparency) kayıtları crt.sh üzerinden sorgulanır ve ilk sertifikanın düzenlendiği tarihe göre yaşı hesaplanır. Çok yeni kayıt edilmiş alan adları oltalama saldırılarında sıkça kullanılır.',
      },
      s6: {
        title: 'Dil kalıpları ve hassas veri taraması',
        detail:
          'Türkçe oltalama kalıpları (zaman baskısı, korku/tehdit dili, küçük ödeme tuzağı, sahte ödül) ve T.C. kimlik, IBAN, kart, parola, SMS onay kodu gibi hassas veri talepleri metin üzerinde tam konumlarıyla işaretlenir. Görsellerde EXIF düzenleme izleri de kontrol edilir.',
      },
      s7: {
        title: 'Halüsinasyon filtreli Gemini yapay zekâ analizi',
        detail:
          'Yapay zekâ etkinse, Gemini metni ve varsa ekran görüntüsünü bağlamsal olarak değerlendirir. Yapay zekâdan gelen her bulgu kanıt filtresinden geçirilir ve tekil ağırlığı en fazla %{aiCap} ile sınırlandırılır; AI kapalıyken yalnızca kural motoru ve yerel tarayıcı OCR’ı çalışır.',
      },
      s8: {
        title: 'Kanıta dayalı Noisy-OR risk puanlaması',
        detail:
          'Tüm bağımsız risk bulguları olasılıksal Noisy-OR modeliyle birleştirilir: Risk = 1 − Π(1 − wᵢ). Tüm bağlantılar iddia edilen kurumun resmi alan adına çıkıyorsa risk puanı resmi kaynak çarpanı ({officialFactor}) ile dengelenir.',
      },
    },
  },
  action: {
    aria: 'Önerilen eylem',
    officialFallback: 'Resmi siteye git',
  },
  demo: {
    title: 'Demo senaryoları',
    subtitle: 'Hazır senaryolar; her biri tek tıkla çalışır.',
    crisis1: {
      title: 'Zamanla değişen site',
      description:
        'Kurgusal etkinlik sayfası, seçtiğiniz süre dolunca sahte banka doğrulama tuzağına dönüşür.',
      durationLabel: 'Değişim süresi:',
      seconds: '{count} sn',
      flow: 'Analiz Et → süre dolunca Yeniden tara.',
      badge: 'Kriz 1',
      buildLink: 'Demo bağlantısı oluştur',
    },
    crisis2: {
      title: 'Güvenilir platformda sahte kampanya',
      description:
        'Sahte kampanya temiz, güvenilir görünen bir alan adında yayınlanır; alan adı güveni tek başına güven vermez.',
      badge: 'Kriz 2',
      analyzePage: 'Demo sayfasını analiz et',
      driveMessage: 'Drive bağlantılı mesaj',
    },
    crisis3: {
      title: 'Yapay zekâ servisi çöktüğünde',
      description:
        'Servis kesildiğinde uygulama çökmez; kural tabanlı yedek analiz otomatik devreye girer.',
      hint: 'AI kapalı anahtarı Analiz Et düğmesinin yanında.',
      badge: 'Kriz 3',
      simulateOutage: 'Çökmeyi taklit et',
      simulateQuota: 'Kota dolmasını taklit et',
    },
  },
  gauge: {
    aria: 'Risk göstergesi: {score} / 100 risk skoru, {band}',
    svgAria: '{score} / 100 risk skoru, {band}',
    scoreLabel: 'risk skoru',
  },
  common: {
    inputKinds: {
      text: 'Metin',
      url: 'Bağlantı',
      image: 'Görsel',
    },
  },
};

export type Dict = typeof tr;
