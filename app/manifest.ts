// app/manifest.ts — F1: PWA manifest (Next metadata route).
// Renkler tasarım token'larından: accent #0f5257 (tema), card #f6f9fb (arka plan).
// share_target: telefonda 'Paylaş → BaitLens' ile SMS/bağlantı doğrudan
// /paylas sayfasına gönderilir.
import type { MetadataRoute } from 'next';
import { APP_NAME } from '@/lib/brand';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description:
      'Şüpheli SMS, e-posta, bağlantı ve ekran görüntülerini kanıta dayalı olarak inceleyen Türkçe oltalama dedektifi.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    lang: 'tr',
    theme_color: '#0f5257',
    background_color: '#f6f9fb',
    // 'any maskable' geçerli bir PWA manifest değeridir; Next tip tanımı
    // birleşik değeri içermediği için bilinçli genişleme yapılır.
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any maskable',
      },
    ] as unknown as MetadataRoute.Manifest['icons'],
    share_target: {
      action: '/paylas',
      // POST: paylaşılan metin adrese yazılmaz. İsteği public/sw.js cihazda karşılar.
      method: 'POST',
      enctype: 'application/x-www-form-urlencoded',
      params: {
        title: 'title',
        text: 'text',
        url: 'url',
      },
    },
  };
}
