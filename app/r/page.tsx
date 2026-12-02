// app/r/page.tsx — F2: paylaşılabilir salt-okunur rapor sayfası.
// Özet bağlantının fragment'ında (/r#<kod>) taşınır; fragment sunucuya gitmez.
// Bu dosya yalnızca noindex metadata için sunucu sarmalayıcısıdır; kart
// components/SharedResultCard.tsx içinde istemcide çizilir.
import type { Metadata } from 'next';
import { APP_NAME } from '@/lib/brand';
import { SharedResultCard } from '@/components/SharedResultCard';

export const metadata: Metadata = {
  title: `${APP_NAME} — Paylaşılan analiz sonucu`,
  robots: { index: false, follow: false },
};

export default function SharedReportPage() {
  return <SharedResultCard />;
}
