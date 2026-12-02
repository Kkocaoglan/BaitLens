// lib/actionCard.ts
import type { AnalysisReport, ClaimedBrand, RiskBand, Signal } from '@/lib/types';

export interface PrimaryAction {
  tone: 'danger' | 'caution' | 'ok';
  title: string;
  body: string;
  officialUrl?: string;
  officialLabel?: string;
  secondary?: string;
}

function resolveOfficialLink(
  claimedBrand?: ClaimedBrand,
): { officialUrl: string; officialLabel: string } | undefined {
  const domain = claimedBrand?.officialDomains?.[0]?.trim().toLowerCase();
  if (!domain) return undefined;
  // Build officialUrl strictly from clean curated hostnames, never arbitrary user input
  if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain)) {
    return undefined;
  }
  return {
    officialUrl: `https://${domain}`,
    officialLabel: `Resmi siteye git: ${domain}`,
  };
}

function collectAllSignals(report: AnalysisReport): Signal[] {
  return [...report.signals, ...report.urls.flatMap((finding) => finding.signals)];
}

export function primaryAction(report: AnalysisReport, band: RiskBand = report.band): PrimaryAction {
  const allSignals = collectAllSignals(report);
  const hasUsom = allSignals.some((signal) => signal.id === 'threat_intel.usom');
  const hasSensitiveData = allSignals.some((signal) => signal.category === 'sensitive_data');
  const awarenessExample = allSignals.some((signal) => signal.id === 'lang.awareness_example');
  const officialLink = resolveOfficialLink(report.claimedBrand);
  const brandName = report.claimedBrand?.name.trim();

  // Farkındalık/uyarı metinleri sahte bir adrese yalnızca ATIF yapabilir
  // ('X gibi sahte sitelere karşı uyarıyor'). Skor yüksek kalabilir; ancak bu
  // işaret varsa kullanıcı 'bağlantıyı açmayın' yerine 'atıf yapılan adresi
  // doğrulayın' yönlendirmesi alır (caution tonu).
  if (band === 'high' && awarenessExample) {
    return {
      tone: 'caution',
      title: 'Uyarı metni olabilir: atıf yapılan adresi doğrulayın',
      body: brandName
        ? `Metin sahte bir adrese atıf yapıyor olabilir. ${brandName} ile ilgili işlemi resmi uygulamadan veya adresi kendiniz yazarak doğrulayın.`
        : 'Metin sahte bir adrese atıf yapıyor olabilir (farkındalık/uyarı metni); içeriği kurumun resmi kanallarından doğrulayın.',
      ...(officialLink ?? {}),
      ...(hasSensitiveData
        ? {
            secondary:
              'Bilgi girdiyseniz: bankanızı hemen arayın, şifrenizi değiştirin, kartınızı kapattırın.',
          }
        : {}),
    };
  }

  if (band === 'high') {
    const bodyParts: string[] = [];

    if (hasUsom) {
      bodyParts.push('Bu adres USOM kara listesinde.');
    }

    if (officialLink && brandName) {
      bodyParts.push(
        `${brandName} ile ilgili işlemi resmi uygulamadan veya adresi kendiniz yazarak yapın.`,
      );
    } else if (!hasUsom) {
      bodyParts.push(
        'Bu içerik yüksek oltalama riski taşıyor; bağlantıyı açmayın ve hiçbir kişisel bilginizi paylaşmayın.',
      );
    } else {
      bodyParts.push('Bu bağlantıyı kesinlikle açmayın ve kişisel bilgilerinizi paylaşmayın.');
    }

    return {
      tone: 'danger',
      title: 'Bu bağlantıyı açmayın, bilgi girmeyin',
      body: bodyParts.join(' '),
      ...(officialLink ?? {}),
      ...(hasSensitiveData
        ? {
            secondary:
              'Bilgi girdiyseniz: bankanızı hemen arayın, şifrenizi değiştirin, kartınızı kapattırın.',
          }
        : {}),
    };
  }

  if (band === 'suspicious') {
    const firstChannel = report.claimedBrand?.officialChannels?.[0]?.trim();
    const body = brandName
      ? firstChannel
        ? `Bağlantıya tıklamadan önce işlemi ${brandName} resmi kanallarından (${firstChannel}) doğrulayın.`
        : `Bağlantıya tıklamadan önce işlemi ${brandName} resmi uygulaması veya web sitesi üzerinden doğrulayın.`
      : 'Mesajın doğruluğunu gönderen kurumun resmi uygulaması, web sitesi veya müşteri hizmetleri üzerinden teyit edin.';

    return {
      tone: 'caution',
      title: 'Emin olmadan tıklamayın',
      body,
      ...(officialLink ?? {}),
    };
  }

  return {
    tone: 'ok',
    title: 'Belirgin bir oltalama izi yok',
    body: 'Beklenmeyen mesaj veya bağlantılarda göndereni resmi kanallardan doğrulamayı sürdürün; yeni açılmış oltalama girişimleri ilk anda fark edilmeyebilir.',
  };
}
