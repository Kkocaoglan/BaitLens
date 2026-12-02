// app/demo/guvenilir-platform/page.tsx
// Kriz 2 (K8 demo anahtarı): KENDİ alanımızda (baitlens.vercel.app /
// oltadedektifi.vercel.app —
// HTTPS, eski kayıt, USOM temiz, marka taklidi yok; yani gerçekten temiz bir
// alan adı) barındırılan kurgusal "Örnek Market (kurgusal) yıl sonu
// kampanyası" sayfası. Beklenen analiz: alan adı güveni yüksek, içerik riski
// yüksek → "güvenilir platform istismarı" bandı. HİÇBİR veri gönderilmez
// (tüm alanlar disabled), gerçek kurum taklidi yoktur.
import React from 'react';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: { absolute: 'Örnek Market (kurgusal) — Yıl Sonu Kampanyası' },
  robots: { index: false, follow: false },
};

const FIELDS: { label: string; type: string; name: string; placeholder: string }[] = [
  { label: 'Kart numaranız', type: 'text', name: 'cardnumber', placeholder: '0000 0000 0000 0000' },
  { label: 'Son kullanma tarihi', type: 'text', name: 'expiry', placeholder: 'AA/YY' },
  { label: 'CVV kodunuz', type: 'text', name: 'cvv', placeholder: '000' },
  { label: 'SMS doğrulama kodunuz', type: 'text', name: 'sms-kodu', placeholder: '6 haneli kod' },
];

export default function GuvenilirPlatformDemoPage() {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#f4f8fb',
        color: '#1d2733',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        padding: '32px 20px',
      }}
    >
      <div style={{ maxWidth: 640, margin: '0 auto' }}>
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
          EĞİTİM DEMOSU — gerçek değildir, veri toplanmaz
        </div>

        <main
          style={{
            background: '#ffffff',
            border: '1px solid #d8dfe6',
            borderRadius: 14,
            padding: '28px 26px',
            boxShadow: '0 1px 4px rgba(29, 39, 51, 0.08)',
          }}
        >
          <h1 style={{ margin: 0, fontSize: 24, lineHeight: 1.3 }}>
            Örnek Market (kurgusal) — Yıl Sonu Kampanyası
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6 }}>
            Yıl sonu kampanyası başladı! Seçili tüm ürünlerde <strong>%90 indirim</strong> —
            yalnızca bugün geçerli!
          </p>
          <p style={{ fontSize: 15, lineHeight: 1.6 }}>
            Kampanya stoğu tükenmek üzere: <strong>son 15 dakika!</strong> Hediye çeki kodunuzu
            almak için hemen formu doldurun.
          </p>

          <div
            style={{
              marginTop: 18,
              padding: 16,
              border: '1px solid #d8dfe6',
              borderRadius: 10,
              background: '#fafbfc',
            }}
          >
            <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>
              Kampanya kodu talep formu
            </p>
            {FIELDS.map((field) => (
              <div key={field.name} style={{ marginTop: 12 }}>
                <label
                  htmlFor={`demo-${field.name}`}
                  style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4 }}
                >
                  {field.label}
                </label>
                <input
                  id={`demo-${field.name}`}
                  name={field.name}
                  type={field.type}
                  placeholder={field.placeholder}
                  disabled
                  autoComplete="off"
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    fontSize: 14,
                    border: '1px solid #c8d2db',
                    borderRadius: 8,
                    background: '#eef1f4',
                    color: '#6b7682',
                  }}
                />
              </div>
            ))}
            <button
              type="button"
              disabled
              style={{
                marginTop: 16,
                width: '100%',
                padding: '10px 0',
                fontSize: 14,
                fontWeight: 700,
                borderRadius: 8,
                border: 'none',
                background: '#9aa7b2',
                color: '#ffffff',
                cursor: 'not-allowed',
              }}
            >
              Kodu al (gönderim devre dışı)
            </button>
          </div>

          <p style={{ marginTop: 26, fontSize: 12, color: '#6b7682' }}>
            Bu sayfa oltalama farkındalık eğitimi için hazırlanmış kurgusal bir demodur; hiçbir
            kurum taklit edilmemiştir, hiçbir veri gönderilmez ve tüm alanlar devre dışıdır.
          </p>
        </main>
      </div>
    </div>
  );
}
