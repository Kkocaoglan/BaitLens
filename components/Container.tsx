// components/Container.tsx
// Tek yatay hizalama kaynağı: header, main içerik ve footer aynı genişlik ve
// aynı yatay padding'i kullanır (docs/DESIGN.md).
import React from 'react';

export function Container({
  size = '3xl',
  className = '',
  children,
}: {
  size?: '3xl' | '5xl';
  className?: string;
  children: React.ReactNode;
}) {
  const maxWidth = size === '5xl' ? 'max-w-5xl' : 'max-w-3xl';
  return (
    <div className={`mx-auto w-full ${maxWidth} px-4 ${className}`.trimEnd()}>
      {children}
    </div>
  );
}
