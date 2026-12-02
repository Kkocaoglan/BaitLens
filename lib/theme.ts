// lib/theme.ts
// Tema tercihi (Sistem / Açık / Koyu) için tek kaynak.
// Sunucu tarafında çalışmaz; yalnızca istemci bileşenlerinde kullanılır.
// İlk boyama öncesi uygulama app/layout.tsx içindeki satır içi script ile yapılır
// (bu modülün mantığının birebir kopyası — FOUC olmaması için).

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'od.theme';

export const THEME_OPTIONS: readonly ThemePreference[] = ['system', 'light', 'dark'];

export const PREFERS_DARK_QUERY = '(prefers-color-scheme: dark)';

// Tek düğmeli tema döngüsü: Sistem → Açık → Koyu → Sistem.
export function nextThemePreference(current: ThemePreference): ThemePreference {
  const index = THEME_OPTIONS.indexOf(current);
  return THEME_OPTIONS[(index + 1) % THEME_OPTIONS.length] as ThemePreference;
}

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function loadThemePreference(): ThemePreference {
  if (typeof window === 'undefined') {
    return 'system';
  }
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(raw) ? raw : 'system';
  } catch {
    return 'system';
  }
}

export function saveThemePreference(preference: ThemePreference): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Depolama erişilemiyorsa sessizce devam et (gizli pencere vb.)
  }
}

// 'system' → prefers-color-scheme; aksi halde seçimin kendisi.
export function resolvedTheme(preference: ThemePreference): ResolvedTheme {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  return window.matchMedia(PREFERS_DARK_QUERY).matches ? 'dark' : 'light';
}

// Seçimi <html data-theme="..."> olarak uygular; globals.css bunu token'a çevirir.
export function applyTheme(preference: ThemePreference): ResolvedTheme {
  const resolved = resolvedTheme(preference);
  document.documentElement.setAttribute('data-theme', resolved);
  return resolved;
}
