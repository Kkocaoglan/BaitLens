// components/ServiceWorkerRegister.tsx — F1: servis worker kaydı.
// Yalnızca production derlemesinde ve tarayıcı destekliyorsa kaydedilir;
// geliştirme ortamında ve desteklemeyen tarayıcılarda hiçbir şey yapmaz.
'use client';

import { useEffect } from 'react';

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Kayıt başarısız olursa uygulama normal şekilde çalışmaya devam eder.
    });
  }, []);

  return null;
}
