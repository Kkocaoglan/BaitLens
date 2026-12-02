// lib/i18n/index.tsx
// i18n erişim katmanı: LangProvider + useLang() + useT().
// - Seçim localStorage'da tutulur (od.lang) ve <html lang> güncellenir.
// - İlk ziyarette navigator.language 'en*' ise EN, değilse TR seçilir.
// - Sunucu tarafında dil bilinmez; provider ilk render'da TR ile başlar ve
//   istemcide gerçek dile geçer (hydration uyumu için AppShell ile aynı
//   ertelenmiş desen).
'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Dict, tr } from './tr';
import { en } from './en';

export type Lang = 'tr' | 'en';

export const LANG_STORAGE_KEY = 'od.lang';

// Anahtar yolları 'input.tabs.text' gibi nokta ile ayrılır. Derin recursive
// anahtar tipi (DictPath<Dict>) TS derleyicisini 750+ anahtarda zorladığı
// için TKey basit string tutulur; bilinmeyen yol ekrana ASLA ham anahtar
// olarak yansımaz (useT: TR yedeği, sonra boş string + geliştirme uyarısı) ve
// anahtar paritesi tests/i18n-ui.test.ts + tests/i18n-keys.test.ts ile
// doğrulanır.
export type TKey = string;

// Değişkenli şablonlar '{name}' biçimindedir.
export type TVars = Record<string, string | number>;

const DICTS: Record<Lang, Dict> = { tr, en };

function lookup(dict: Dict, path: string): string | undefined {
  let node: unknown = dict;
  for (const part of path.split('.')) {
    if (node && typeof node === 'object' && part in (node as Record<string, unknown>)) {
      node = (node as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof node === 'string' ? node : undefined;
}

function fill(template: string, vars?: TVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}

// Sunucuda ve ilk istemci render'ında TR; gerçek dil istemcide belirlenir.
function detectInitialLang(): Lang {
  if (typeof window === 'undefined') {
    return 'tr';
  }
  try {
    const stored = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (stored === 'en' || stored === 'tr') {
      return stored;
    }
  } catch {
    // Depolama yoksa tarayıcı diline bakılır.
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('en')) {
      return 'en';
    }
  } catch {
    // navigator okunamazsa TR.
  }
  return 'tr';
}

interface LangContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
}

const LangContext = createContext<LangContextValue | null>(null);

export function LangProvider({ children }: { children: React.ReactNode }) {
  // İlk render her dilde aynı olmalı (hydration): TR ile başla, istemcide geç.
  const [lang, setLangState] = useState<Lang>('tr');

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- yalnızca istemcide bir kez ilk dil belirlenir
    setLangState(detectInitialLang());
  }, []);

  // <html lang> ve kalıcılık dil değiştikçe güncellenir.
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('lang', lang);
    }
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, lang);
      } catch {
        // Depolama yoksa seçim yalnızca bu oturum için geçerli.
      }
    }
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
  }, []);

  return <LangContext.Provider value={{ lang, setLang }}>{children}</LangContext.Provider>;
}

export function useLang(): LangContextValue {
  const ctx = useContext(LangContext);
  if (!ctx) {
    throw new Error('useLang yalnızca LangProvider içinde kullanılabilir.');
  }
  return ctx;
}

// Geliştirme ortamında bilinmeyen yollar için her anahtar yalnızca bir kez
// uyarılır (console spam'ini önler).
const warnedPaths = new Set<string>();

export function useT(): (path: TKey, vars?: TVars) => string {
  const { lang } = useLang();
  return useCallback(
    (path: TKey, vars?: TVars) => {
      const template = lookup(DICTS[lang], path) ?? lookup(DICTS.tr, path);
      if (template === undefined) {
        // Ekranda asla ham anahtar görünmemeli: bilinmeyen yol boş string
        // döner; geliştirme ortamında bir kez console.warn verilir.
        if (process.env.NODE_ENV !== 'production' && !warnedPaths.has(path)) {
          warnedPaths.add(path);
          console.warn(`[i18n] Çeviri anahtarı bulunamadı: ${path}`);
        }
        return '';
      }
      return fill(template, vars);
    },
    [lang]
  );
}

// Anahtarın seçili dilde ya da TR yedeğinde karşılığı var mı? useT artık
// bilinmeyen yolda '' döndürdüğü için 'sonuç === anahtar' karşılaştırması
// çalışmaz; koşullu çeviriler (ör. app/about/page.tsx) bu yardımcıyı kullanır.
export function hasTranslation(lang: Lang, path: string): boolean {
  return lookup(DICTS[lang], path) !== undefined || lookup(DICTS.tr, path) !== undefined;
}

// Tarih/sayı biçimi dile göre: tr-TR / en-GB.
export function localeOf(lang: Lang): string {
  return lang === 'en' ? 'en-GB' : 'tr-TR';
}

export function useLocale(): string {
  const { lang } = useLang();
  return localeOf(lang);
}

// '{name}' yer tutucularını React düğümleriyle (ör. <code>/<strong>) dolduran
// yardımcı — zengin metinli arayüz cümleleri için.
export function formatMessage(
  template: string,
  parts: Record<string, React.ReactNode>
): React.ReactNode {
  const segments = template.split(/(\{\w+\})/g);
  return segments.map((segment, index) => {
    const match = /^\{(\w+)\}$/.exec(segment);
    if (match) {
      const name = match[1] as string;
      return (
        <React.Fragment key={`${name}-${index}`}>
          {parts[name] !== undefined ? parts[name] : segment}
        </React.Fragment>
      );
    }
    return <React.Fragment key={`s-${index}`}>{segment}</React.Fragment>;
  });
}
