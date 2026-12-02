// components/Header.tsx
'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Container } from '@/components/Container';
import { APP_NAME } from '@/lib/brand';
import { useSettings } from '@/components/AppShell';
import { Logo } from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { isActiveNav } from '@/lib/navigation';
import { useLang, useT } from '@/lib/i18n';

// Kompakt ikon düğmesi: 40 px kare görsel; ::after ile 44 px dokunma alanı
// (docs/DESIGN.md — tüm dokunma hedefleri ≥ 44 px).
const ICON_BUTTON =
  'relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-inv-ink transition hover:bg-inv-ink/10 after:absolute after:-inset-0.5 after:rounded-[14px] after:content-[""]';

function GearIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="3" />
      <path
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Header() {
  const pathname = usePathname();
  const { settings, openSettings } = useSettings();
  const { lang, setLang } = useLang();
  const t = useT();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const NAV_ITEMS = [
    { href: '/', label: t('header.nav.analyze') },
    { href: '/batch', label: t('header.nav.batch') },
    { href: '/history', label: t('header.nav.history') },
    // F3: eğitim oyunu
    { href: '/egitim', label: t('header.nav.quiz') },
    { href: '/about', label: t('header.nav.about') },
  ];

  // Dil düğmesi: mevcut dili yazar, tıklayınca diğer dile geçer.
  const langLabel = `${t('langSwitch.label')}: ${lang.toUpperCase()} — ${t('langSwitch.switchTo')}`;

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
  }, []);

  // Yol değişince menüyü kapat: bağlantı tıkları onClick ile kapatır; geri/ileri
  // (popstate) gezinmesini aşağıdaki dinleyici kapsar.
  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    window.addEventListener('popstate', closeMenu);
    return () => window.removeEventListener('popstate', closeMenu);
  }, [menuOpen, closeMenu]);

  // Açılır panel erişilebilirliği: açılışta ilk öğeye odak, Esc ile kapanma
  // (odak hamburger düğmesine döner) ve panel dışı işaret ile kapanma.
  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    panelRef.current?.querySelector<HTMLElement>('a[href], button')?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        !panelRef.current?.contains(target) &&
        !menuButtonRef.current?.contains(target)
      ) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [menuOpen]);

  const openSettingsFromMenu = useCallback(() => {
    closeMenu();
    openSettings();
  }, [closeMenu, openSettings]);

  const aiOffPill = (
    <span className="inline-flex items-center self-start rounded-full border border-risk-suspicious/40 bg-risk-suspicious-surface px-2.5 py-1 text-[11px] font-semibold text-risk-suspicious">
      {t('header.aiOff')}
    </span>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-inv-ink/15 bg-inv-bg text-inv-ink">
      <Container className="flex h-14 items-center gap-2">
        {/* Sol: logo + ad (slogan hero'da) */}
        <Link
          href="/"
          className="relative inline-flex h-10 shrink-0 items-center gap-2 rounded-xl after:absolute after:-inset-0.5 after:rounded-[14px] after:content-['']"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-inv-ink/10 ring-1 ring-inv-ink/25">
            <Logo className="h-7 w-7 text-inv-ink" />
          </span>
          <span className="text-base font-semibold tracking-tight text-inv-ink">
            {APP_NAME}
          </span>
        </Link>

        {/* Orta/sağ (≥ 1024 px): tek tip sade metin bağlantıları; aktif sayfa
            ince alt çizgiyle (.nav-link + aria-current) belli olur */}
        <nav
          aria-label={t('header.navLabel')}
          className="ml-auto hidden items-center gap-1 lg:flex"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = isActiveNav(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className={`nav-link inline-flex min-h-[44px] items-center whitespace-nowrap rounded-xl px-2.5 text-sm transition xl:px-3 ${
                  isActive
                    ? 'font-semibold text-inv-ink'
                    : 'font-medium text-inv-muted hover:text-inv-ink'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* En sağ: tek kompakt ikon grubu — dil, tema, ayarlar */}
        <div className="ml-auto flex items-center gap-2 lg:ml-2">
          <button
            type="button"
            onClick={() => setLang(lang === 'tr' ? 'en' : 'tr')}
            aria-label={langLabel}
            title={langLabel}
            className={ICON_BUTTON}
          >
            <span className="text-[11px] font-semibold tracking-wide">
              {lang.toUpperCase()}
            </span>
          </button>
          <ThemeToggle />
          <button
            type="button"
            onClick={openSettings}
            aria-label={t('header.openSettings')}
            title={t('header.openSettings')}
            className={`${ICON_BUTTON} hidden lg:inline-flex`}
          >
            <GearIcon />
          </button>
          {/* Mobil/tablet (< 1024 px): hamburger */}
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="header-mobile-panel"
            aria-label={menuOpen ? t('header.menu.close') : t('header.menu.open')}
            className={`${ICON_BUTTON} lg:hidden`}
          >
            {menuOpen ? (
              <svg
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M5 5l14 14M19 5 5 19" />
              </svg>
            ) : (
              <svg
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M4 6.5h16M4 12h16M4 17.5h16" />
              </svg>
            )}
          </button>
        </div>
      </Container>

      {/* Mobil/tablet açılır panel: nav bağlantıları + Ayarlar */}
      {menuOpen && (
        <div
          id="header-mobile-panel"
          ref={panelRef}
          className="absolute inset-x-0 top-full border-b border-inv-ink/15 bg-inv-bg lg:hidden"
        >
          <Container className="flex flex-col gap-1 py-2">
            {!settings.aiEnabled && aiOffPill}
            <nav aria-label={t('header.navLabel')} className="flex flex-col">
              {NAV_ITEMS.map((item) => {
                const isActive = isActiveNav(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={closeMenu}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex min-h-[44px] items-center rounded-xl px-3 text-sm transition ${
                      isActive
                        ? 'bg-inv-ink/10 font-semibold text-inv-ink'
                        : 'font-medium text-inv-muted hover:bg-inv-ink/10 hover:text-inv-ink'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={openSettingsFromMenu}
              className="flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-sm font-medium text-inv-ink transition hover:bg-inv-ink/10"
            >
              <GearIcon />
              {t('header.settings')}
            </button>
          </Container>
        </div>
      )}
    </header>
  );
}
