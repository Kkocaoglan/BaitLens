// lib/analyzers/exifSignals.ts
import { severityFor } from '@/lib/analyzers/url';
import { weightOf } from '@/lib/config';
import type { ExifSummary, Signal } from '@/lib/types';

const EDITING_SOFTWARE_RE =
  /photoshop|gimp|canva|illustrator|picsart|snapseed|lightroom|affinity|pixlr|figma/i;

export function exifSignals(exif?: ExifSummary): Signal[] {
  if (!exif) return [];

  const signals: Signal[] = [];
  const software = exif.software?.trim();

  if (software && EDITING_SOFTWARE_RE.test(software)) {
    const dateParts: string[] = [];
    if (exif.createDate?.trim()) {
      dateParts.push(`oluşturma: ${exif.createDate.trim()}`);
    }
    if (exif.modifyDate?.trim()) {
      dateParts.push(`düzenleme: ${exif.modifyDate.trim()}`);
    }
    const dateInfo = dateParts.length > 0 ? ` (${dateParts.join(', ')})` : '';
    const weight = weightOf('metadata.edited');

    signals.push({
      id: 'metadata.edited',
      category: 'metadata',
      severity: severityFor(weight),
      weight,
      title: 'Görselde düzenleme yazılımı izi bulundu',
      detail: `Görselin EXIF meta verisinde düzenleme yazılımı (${software}) tespit edildi${dateInfo}. Ekran görüntüsü veya belge üzerinde oynama yapılmış olabilir.`,
      evidence: software,
      source: 'rule',
    });
  }

  if (exif.present) {
    const parts: string[] = [];
    const device = [exif.make?.trim(), exif.model?.trim()].filter(Boolean).join(' ');
    if (device) {
      parts.push(`Cihaz: ${device}`);
    }
    if (exif.createDate?.trim()) {
      parts.push(`Oluşturma tarihi: ${exif.createDate.trim()}`);
    }
    if (exif.modifyDate?.trim()) {
      parts.push(`Değişiklik tarihi: ${exif.modifyDate.trim()}`);
    }
    if (software) {
      parts.push(`Yazılım: ${software}`);
    }

    const detail =
      parts.length > 0
        ? `EXIF meta verisi tespit edildi (${parts.join('; ')}).`
        : 'Görselde EXIF meta verisi mevcut ancak cihaz veya tarih alanı bulunamadı.';

    signals.push({
      id: 'metadata.info',
      category: 'metadata',
      severity: 'info',
      weight: 0,
      title: 'EXIF meta veri özeti',
      detail,
      source: 'rule',
    });
  }

  return signals;
}
