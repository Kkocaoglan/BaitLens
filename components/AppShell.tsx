// components/AppShell.tsx
'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  DEFAULT_SETTINGS,
  Settings,
  isAiForcedOff,
  loadSettings,
  saveSettings,
} from '@/lib/clientConfig';
import { Container } from '@/components/Container';
import { APP_NAME } from '@/lib/brand';
import { Header } from '@/components/Header';
import { SettingsDrawer } from '@/components/SettingsDrawer';
import { LangProvider, useT } from '@/lib/i18n';

interface SettingsContextValue {
  settings: Settings;
  setSettings: (next: Settings | ((prev: Settings) => Settings)) => void;
  openSettings: () => void;
  historyVersion: number;
  notifyHistoryChanged: () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettings yalnızca AppShell içinde kullanılabilir.');
  }
  return ctx;
}

// Uygulama kabuğu: dil sağlayıcısı her şeyin dışında, ayarlar bağlamı içinde.
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <LangProvider>
      <AppShellInner>{children}</AppShellInner>
    </LangProvider>
  );
}

function AppShellInner({ children }: { children: React.ReactNode }) {
  const t = useT();
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const pathname = usePathname();
  // Kriz 1: demo rotaları (/demo/…) yalın sayfa olarak sunulur — uygulama
  // başlığı/alt bilgisi gösterilmez, tuzak sayfa bağımsız site gibi görünür.
  const bare = typeof pathname === 'string' && pathname.startsWith('/demo/');

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        setSettingsState(loadSettings());
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const setSettings = useCallback(
    (next: Settings | ((prev: Settings) => Settings)) => {
      setSettingsState((prev) => {
        const computed = typeof next === 'function' ? next(prev) : next;
        saveSettings(computed);
        return isAiForcedOff() ? { ...computed, aiEnabled: false } : computed;
      });
    },
    []
  );

  const openSettings = useCallback(() => {
    setDrawerOpen(true);
  }, []);

  const notifyHistoryChanged = useCallback(() => {
    setHistoryVersion((v) => v + 1);
  }, []);

  return (
    <SettingsContext.Provider
      value={{
        settings,
        setSettings,
        openSettings,
        historyVersion,
        notifyHistoryChanged,
      }}
    >
      {!bare && <Header />}
      <main className={bare ? 'flex-1' : 'flex-1 py-6 sm:py-8'}>{children}</main>
      {!bare && (
        <footer className="bg-inv-bg py-4 text-xs text-inv-muted">
          <Container className="text-center">
            <span className="font-semibold text-inv-ink">{APP_NAME}</span>
            {' · '}
            {t('footer.note')}
          </Container>
        </footer>
      )}
      {!bare && (
        <SettingsDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          settings={settings}
          onChangeSettings={setSettings}
          onHistoryChange={notifyHistoryChanged}
        />
      )}
    </SettingsContext.Provider>
  );
}
