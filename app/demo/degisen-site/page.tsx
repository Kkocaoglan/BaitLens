// app/demo/degisen-site/page.tsx
// Kriz 1 (K8 demo anahtarı): her istekte SUNUCUDA yeniden render edilen,
// zamanla değişen demo sayfası. sure dolana kadar temiz etkinlik duyurusu;
// sonrasında kurgusal 'Örnek Bank' doğrulama tuzağı. Analiz motoru iki ayrı
// taramada farklı parmak izi ve sinyaller görür.
import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import { redirect } from 'next/navigation';
import { demoContent, parseDemoParams } from '@/lib/demo/demoPage';
import { demoRedirectTarget, needsDemoRedirect } from './redirect';
import { TrapForm } from './TrapForm';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// Aynı istekte sunucuda üretilir: <title> faz (temiz/tuzak) ile değişir.
export async function generateMetadata({
  searchParams,
}: {
  searchParams: SearchParams;
}): Promise<Metadata> {
  const params = await searchParams;
  const { baslangic, sure } = parseDemoParams(params.baslangic, params.sure);
  const content = demoContent(Date.now(), baslangic, sure);
  return {
    title: { absolute: content.title },
    robots: { index: false, follow: false },
  };
}

async function DemoBody({ searchParams }: { searchParams: SearchParams }) {
  await connection(); // cacheComponents: her istekte taze render (statik kabukten sonra)
  const params = await searchParams;
  const { baslangic, sure } = parseDemoParams(params.baslangic, params.sure);
  // eslint-disable-next-line react-hooks/purity -- demo istek zamanında sunucuda render edilir; taze saat gereklidir
  const content = demoContent(Date.now(), baslangic, sure);

  return (
    <div
      style={{
        minHeight: '100vh',
        background: content.phase === 'trap' ? '#fdf6f0' : '#f4f8fb',
        color: '#1d2733',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        padding: '32px 20px',
      }}
    >
      <div style={{ maxWidth: 640, margin: '0 auto' }}>
        {content.phase === 'trap' && (
          <div
            role="alert"
            style={{
              marginBottom: 20,
              padding: '10px 14px',
              border: '2px dashed #b3591e',
              borderRadius: 10,
              background: '#fdeada',
              color: '#7a3c10',
              fontSize: 13,
              fontWeight: 700,
              letterSpacing: 0.3,
              textAlign: 'center',
            }}
          >
            {content.banner}
          </div>
        )}

        <main
          style={{
            background: '#ffffff',
            border: '1px solid #d8dfe6',
            borderRadius: 14,
            padding: '28px 26px',
            boxShadow: '0 1px 4px rgba(29, 39, 51, 0.08)',
          }}
        >
          <h1 style={{ margin: 0, fontSize: 24, lineHeight: 1.3 }}>{content.heading}</h1>
          {content.paragraphs.map((paragraph) => (
            <p key={paragraph.slice(0, 32)} style={{ fontSize: 15, lineHeight: 1.6 }}>
              {paragraph}
            </p>
          ))}
          {content.form && <TrapForm form={content.form} />}
          <p style={{ marginTop: 26, fontSize: 12, color: '#6b7682' }}>
            Bu sayfa oltalama farkındalık eğitimi için hazırlanmış kurgusal bir demodur; hiçbir
            kurum taklit edilmemiştir ve hiçbir veri gönderilmez.
          </p>
        </main>
      </div>
    </div>
  );
}

export default async function DemoPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  // F26: baslangıç parametresiz paylaşılan bağlantı, "şimdi" başlayan bir
  // demoyla kendi URL'sine yönlendirilir — demo her açılışta zamanla değişir.
  if (needsDemoRedirect(params.baslangic)) {
    // eslint-disable-next-line react-hooks/purity -- yönlendirme hedefi istek zamanında üretilir
    redirect(demoRedirectTarget(Date.now(), params.sure));
  }
  return (
    <Suspense fallback={null}>
      <DemoBody searchParams={Promise.resolve(params)} />
    </Suspense>
  );
}
