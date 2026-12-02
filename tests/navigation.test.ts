// tests/navigation.test.ts
// Header'daki aktif bağlantı eşleşmesi — saf mantık (lib/navigation.ts).
import { describe, expect, it } from 'vitest';
import { isActiveNav } from '@/lib/navigation';

describe('aktif bağlantı eşleşmesi', () => {
  it('kök bağlantı yalnızca tam eşleşmede aktiftir', () => {
    expect(isActiveNav('/', '/')).toBe(true);
    expect(isActiveNav('/batch', '/')).toBe(false);
    expect(isActiveNav('/egitim', '/')).toBe(false);
  });

  it('diğer bağlantılar önek eşleşmesiyle aktifleşir', () => {
    expect(isActiveNav('/batch', '/batch')).toBe(true);
    expect(isActiveNav('/egitim', '/egitim')).toBe(true);
    expect(isActiveNav('/about', '/about')).toBe(true);
  });

  it('aktif olmayan yollar eşleşmez', () => {
    expect(isActiveNav('/', '/history')).toBe(false);
    expect(isActiveNav('/batch', '/history')).toBe(false);
  });
});
