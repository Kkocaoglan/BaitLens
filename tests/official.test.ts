// tests/official.test.ts
import { describe, it, expect } from 'vitest';
import { checkOfficialSource } from '@/lib/analyzers/officialSource';
import { exifSignals } from '@/lib/analyzers/exifSignals';
import type { ExifSummary } from '@/lib/types';

describe('checkOfficialSource', () => {
  it('resmi olmayan alan adına yönlendiren marka metni için mismatch sinyali üretir', () => {
    const { claimed, signals } = checkOfficialSource(
      'PTT Kargo gönderiniz depoda bekliyor. Teslimat için: https://ptt-kargo-takip.com/ode',
      ['ptt-kargo-takip.com'],
      () => false,
    );

    expect(claimed).toBeDefined();
    expect(claimed?.brandId).toBe('ptt');
    expect(signals).toHaveLength(1);
    expect(signals[0]?.id).toBe('official_source.mismatch');
    expect(signals[0]?.category).toBe('official_source');
    expect(signals[0]?.severity).toBe('high');
    expect(signals[0]?.weight).toBeGreaterThan(0);
  });

  it('resmi alan adı (ptt.gov.tr) için mismatch üretmez', () => {
    const { claimed, signals } = checkOfficialSource(
      'PTT Kargo gönderiniz depoda bekliyor. Teslimat için: https://ptt.gov.tr/teslimat',
      ['ptt.gov.tr'],
      () => false,
    );

    expect(claimed).toBeDefined();
    expect(signals).toHaveLength(0);
  });

  it('isOfficial çağrısı doğru dönüyorsa mismatch üretmez', () => {
    const { claimed, signals } = checkOfficialSource(
      'PTT Kargo gönderiniz depoda bekliyor. Takip: https://ptt-ornek.gov.tr',
      ['ptt-ornek.gov.tr'],
      (d) => d.endsWith('.gov.tr'),
    );

    expect(claimed).toBeDefined();
    expect(signals).toHaveLength(0);
  });

  it('marka geçmeyen metinde claimed döndürmez', () => {
    const { claimed, signals } = checkOfficialSource(
      'Kargonuz depoda bekliyor, hemen ödeme yapın.',
      ['firma-ornek.com'],
      () => false,
    );

    expect(claimed).toBeUndefined();
    expect(signals).toHaveLength(0);
  });

  it('alan adı yokken sinyal üretmez ama marka iddiasını döndürür', () => {
    const { claimed, signals } = checkOfficialSource(
      'PTT Kargo gönderiniz depoda bekliyor.',
      [],
      () => false,
    );

    expect(claimed).toBeDefined();
    expect(signals).toHaveLength(0);
  });
});

describe('exifSignals', () => {
  it('Photoshop yazılımı için metadata.edited sinyali üretir', () => {
    const exif: ExifSummary = {
      present: true,
      software: 'Adobe Photoshop 25.0',
    };
    const signals = exifSignals(exif);

    const edited = signals.find((s) => s.id === 'metadata.edited');
    expect(edited).toBeDefined();
    expect(edited?.weight).toBeGreaterThan(0);
    expect(edited?.evidence).toBe('Adobe Photoshop 25.0');
  });

  it('Canva yazılımı için metadata.edited sinyali üretir', () => {
    const exif: ExifSummary = {
      present: true,
      software: 'Canva',
    };
    const signals = exifSignals(exif);

    expect(signals.some((s) => s.id === 'metadata.edited')).toBe(true);
  });

  it('sadece metadata.info sinyali ağırlık 0 olur', () => {
    const exif: ExifSummary = {
      present: true,
      make: 'Apple',
      model: 'iPhone 14',
    };
    const signals = exifSignals(exif);

    expect(signals).toHaveLength(1);
    expect(signals[0]?.id).toBe('metadata.info');
    expect(signals[0]?.weight).toBe(0);
    expect(signals[0]?.severity).toBe('info');
  });

  it('present:false iken sinyal üretmez', () => {
    expect(exifSignals({ present: false })).toHaveLength(0);
  });

  it('exif undefined iken boş dizi döndürür', () => {
    expect(exifSignals(undefined)).toEqual([]);
  });
});
