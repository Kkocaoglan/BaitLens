// app/paylas/page.tsx — F1: 'Paylaş → BaitLens' hedef sayfası.
// Paylaşımı public/sw.js cihazda karşılar ve metni #title=&text=&url= olarak verir;
// adresin # sonrası sunucuya gönderilmez. İçerik sessionStorage'a yazılır,
// ardından /?paylasim=1'e yönlendirilir; ana sayfa analizi otomatik başlatır.
'use client';

import React, { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { PAYLASIM_STORAGE_KEY } from '@/lib/clientConfig';
import { useT } from '@/lib/i18n';
import { Container } from '@/components/Container';

export default function PaylasPage() {
  const router = useRouter();
  const t = useT();
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const params = new URLSearchParams(window.location.hash.slice(1) || window.location.search);
    const title = (params.get('title') ?? '').trim();
    const text = (params.get('text') ?? '').trim();
    const url = (params.get('url') ?? '').trim();

    // Paylaşılan metin içinde URL varsa metin olarak kalır; ayrıca url geldiyse
    // metnin sonuna eklenir.
    const parts = [title, text].filter(Boolean);
    const combined = url ? [...parts, url].join('\n') : parts.join('\n');

    try {
      if (combined) {
        window.sessionStorage.setItem(
          PAYLASIM_STORAGE_KEY,
          JSON.stringify({ text: combined, nonce: Date.now() })
        );
      }
    } catch {
      // Depolama yoksa yönlendirme yine denenir; ana sayfa boş öndoldurmayı yoksayar.
    }

    // Yönlendirme URL'sinde ham metin taşınmaz; yalnızca işaret parametresi.
    router.replace('/?paylasim=1');
  }, [router]);

  return (
    <Container className="flex min-h-[50vh] items-center justify-center">
      <div className="card max-w-md p-6 text-center" role="status" aria-live="polite">
        <svg
          className="mx-auto h-8 w-8 text-accent"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" className="opacity-25" />
          <path d="M12 6v6l3.5 2" strokeLinecap="round" />
        </svg>
        <h1 className="mt-3 text-lg font-medium text-ink">{t('paylas.title')}</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          {t('paylas.detail')}
        </p>
      </div>
    </Container>
  );
}
