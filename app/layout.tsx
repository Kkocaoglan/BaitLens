// app/layout.tsx
import type { Metadata, Viewport } from 'next';
import { DM_Mono, Instrument_Sans } from 'next/font/google';
import './globals.css';
import { APP_NAME, APP_TAGLINE_TR } from '@/lib/brand';
import { AppShell } from '@/components/AppShell';
import { ServiceWorkerRegister } from '@/components/ServiceWorkerRegister';
import { THEME_STORAGE_KEY } from '@/lib/theme';
// i18n: metadata açıklaması iki dilde sözlükte tutulur; sunucu tarafında dil
// bilinmediğinden statik metadata TR gösterir (EN metni lib/i18n/en.ts'te).
import { tr } from '@/lib/i18n/tr';
import { en } from '@/lib/i18n/en';

const instrumentSans = Instrument_Sans({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-instrument-sans',
  display: 'swap',
});

const dmMono = DM_Mono({
  weight: ['400', '500'],
  subsets: ['latin', 'latin-ext'],
  variable: '--font-dm-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: APP_NAME,
    template: `%s · ${APP_NAME}`,
  },
  description: tr.meta.description,
  openGraph: {
    title: `${APP_NAME} — ${APP_TAGLINE_TR}`,
    description: tr.meta.description,
    // EN karşılığı sözlükte tutulur (en.meta.description) — istemci dili
    // değiştirdiğinde arayüz İngilizce olur; statik metadata TR kalır.
    locale: 'tr_TR',
    alternateLocale: ['en_GB'],
    type: 'website',
  },
  other: {
    'description:en': en.meta.description,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Tarayıcı arayüz rengi iki temaya göre (sistem tercihine media ile uyar)
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#c3d7e5' },
    { media: '(prefers-color-scheme: dark)', color: '#0e1620' },
  ],
};

// FOUC önleme: ilk boyamadan ÖNCE <html data-theme> belirlenir.
// lib/theme.ts mantığının satır içi birebir kopyasıdır (istemci bundle'ı beklenmez).
const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem('${THEME_STORAGE_KEY}');var dark=p==='dark'||(p!=='light'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.setAttribute('data-theme',dark?'dark':'light')}catch(e){document.documentElement.setAttribute('data-theme','light')}})()`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="tr"
      className={`${instrumentSans.variable} ${dmMono.variable}`}
      // Tema script'i ilk boyamadan önce data-theme'i değiştirir; hydration
      // uyarısını bastırmak için gerekli.
      suppressHydrationWarning
    >
      <body className="flex min-h-screen flex-col bg-bg font-sans text-ink antialiased">
        {/* Gövdenin ilk öğesi: ilk boyamadan önce çalışır (FOUC yok). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <AppShell>{children}</AppShell>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
