// components/ThemeToggle.tsx
'use client';

import React, { useEffect, useState } from 'react';
import {
  PREFERS_DARK_QUERY,
  ThemePreference,
  applyTheme,
  loadThemePreference,
  nextThemePreference,
  saveThemePreference,
} from '@/lib/theme';
import { useT } from '@/lib/i18n';

// Tek düğmeli tema geçişi: Sistem → Açık → Koyu sırayla döner (lib/theme.ts
// mantığı korunur); ikon mevcut duruma göre değişir (monitör/güneş/ay).
// SSR ile hydration uyumsuzluğu olmaması için ilk render yer tutucudur.

// i18n: etiketler sözlükten gelir (useT ile).
const LABEL_KEYS: Record<ThemePreference, 'system' | 'light' | 'dark'> = {
  system: 'system',
  light: 'light',
  dark: 'dark',
};

function ThemeIcon({ value }: { value: ThemePreference }) {
  const common = {
    className: 'h-5 w-5',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '2',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };

  if (value === 'system') {
    // Monitör (sistem tercihi)
    return (
      <svg {...common}>
        <rect x="2.5" y="4" width="19" height="12.5" rx="2" />
        <path d="M9 20.5h6M12 16.5v4" />
      </svg>
    );
  }
  if (value === 'light') {
    // Güneş (açık)
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4.25" />
        <path d="M12 2.5v2.25M12 19.25v2.25M2.5 12h2.25M19.25 12h2.25M5.1 5.1l1.6 1.6M17.3 17.3l1.6 1.6M18.9 5.1l-1.6 1.6M6.7 17.3l-1.6 1.6" />
      </svg>
    );
  }
  // Ay (koyu)
  return (
    <svg {...common}>
      <path d="M20.5 14.6A8.75 8.75 0 1 1 9.4 3.5a7 7 0 0 0 11.1 11.1Z" />
    </svg>
  );
}

export function ThemeToggle() {
  const t = useT();
  const [preference, setPreference] = useState<ThemePreference | null>(null);

  useEffect(() => {
    // localStorage okuması yalnızca istemcide yapılabilir; AppShell ile aynı
    // ertelenmiş desen kullanılır (eslint react-hooks/set-state-in-effect).
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        setPreference(loadThemePreference());
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // 'Sistem' seçiliyken işletim sistemi teması değişirse takip et.
  useEffect(() => {
    if (preference !== 'system') {
      return;
    }
    const mq = window.matchMedia(PREFERS_DARK_QUERY);
    const onChange = () => {
      applyTheme('system');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [preference]);

  const cycle = () => {
    if (preference === null) {
      return;
    }
    const next = nextThemePreference(preference);
    setPreference(next);
    saveThemePreference(next);
    applyTheme(next);
  };

  if (preference === null) {
    // Sunucu/ilk render: hydration uyumsuzluğunu önlemek için aynı boyutta yer tutucu.
    return <span className="h-10 w-10 shrink-0" aria-hidden="true" />;
  }

  const label = t(`theme.${LABEL_KEYS[preference]}`);

  return (
    <button
      type="button"
      onClick={cycle}
      aria-label={label}
      title={label}
      className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-inv-ink transition hover:bg-inv-ink/10 after:absolute after:-inset-0.5 after:rounded-[14px] after:content-['']"
    >
      <ThemeIcon value={preference} />
    </button>
  );
}
