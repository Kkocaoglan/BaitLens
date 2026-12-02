// tests/theme.test.ts
// Tema döngüsü saf mantığı: Sistem → Açık → Koyu sırası (Header'daki tek
// düğmeli tema geçişinin temeli; lib/theme.ts).
import { describe, expect, it } from 'vitest';
import { THEME_OPTIONS, nextThemePreference } from '@/lib/theme';

describe('tema döngüsü sırası', () => {
  it('Sistem → Açık → Koyu sırayla ilerler', () => {
    expect(nextThemePreference('system')).toBe('light');
    expect(nextThemePreference('light')).toBe('dark');
  });

  it('Koyu → Sistem ile döngü kapanır', () => {
    expect(nextThemePreference('dark')).toBe('system');
  });

  it('THEME_OPTIONS sabiti döngü sırasını tanımlar', () => {
    expect(THEME_OPTIONS).toEqual(['system', 'light', 'dark']);
  });

  it('üç tercih üzerinden tam tur atıldığında başlangıca döner', () => {
    let preference = 'system' as 'system' | 'light' | 'dark';
    for (let i = 0; i < 3; i += 1) {
      preference = nextThemePreference(preference);
    }
    expect(preference).toBe('system');
  });
});
