// app/demo/degisen-site/TrapForm.tsx
'use client';

// Kurgusal tuzak formu: alanlar disabled, submit engelli — HİÇBİR veri
// gönderilmez. Sunucu bileşeninde event handler kullanılamadığı için ayrı
// istemci bileşeni.
import React from 'react';
import type { DemoPageContent } from '@/lib/demo/demoPage';

export function TrapForm({ form }: { form: NonNullable<DemoPageContent['form']> }) {
  return (
    <form
      action={form.action}
      onSubmit={(e) => e.preventDefault()}
      style={{ marginTop: 24 }}
    >
      {form.fields.map((field) => (
        <label
          key={field.name}
          style={{ display: 'block', marginBottom: 14, fontSize: 14 }}
        >
          <span style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>
            {field.label}
          </span>
          <input
            type={field.type}
            name={field.name}
            disabled
            autoComplete="off"
            style={{
              width: '100%',
              maxWidth: 360,
              padding: '8px 10px',
              fontSize: 14,
              border: '1px solid #b9c4cf',
              borderRadius: 8,
              background: '#f3f5f7',
              color: '#6b7682',
            }}
          />
        </label>
      ))}
      <button
        type="submit"
        disabled
        style={{
          marginTop: 8,
          padding: '10px 22px',
          fontSize: 15,
          fontWeight: 700,
          border: 'none',
          borderRadius: 8,
          background: '#9fb2c4',
          color: '#eef1f4',
          cursor: 'not-allowed',
        }}
      >
        {form.submitLabel}
      </button>
    </form>
  );
}
