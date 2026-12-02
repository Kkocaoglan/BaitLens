import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// F23 (QA): güvenlik başlıkları.
//
// CSP seçimi: nonce tabanlı katı CSP, Next 16 dokümanına göre dinamik render
// zorunlu kılar ve PPR (cacheComponents) ile UYUMLU DEĞİLDİR — bu uygulama
// cacheComponents: true kullandığı için dokümandaki "Without Nonces" yolu
// izlenir: next.config headers ile 'unsafe-inline' içeren temel CSP.
//
// Ek kaynaklar (node_modules/tesseract.js incelenerek):
// - cdn.jsdelivr.net: worker.min.js ana iplikte blob'a sarılır ve blob worker
//   içinden importScripts ile yüklenir; tesseract.js-core*.wasm.js yine
//   importScripts ile, dil verisi (*.traineddata.gz) ise fetch ile CDN'den
//   gelir → script-src (importScripts) + connect-src (fetch) gerekir.
// - 'wasm-unsafe-eval': tesseract çekirdeği WebAssembly derlemesi yapar.
// - blob: (worker-src): createWorker, worker betiğini Blob URL'den açar.
// - jsqr/exifr paketleri dinamik import'la Next chunk'larından yüklenir →
//   'self' ile karşılanır, ekstra kaynak gerekmez.
const csp = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""} https://cdn.jsdelivr.net`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "connect-src 'self' https://cdn.jsdelivr.net",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  { key: "Content-Security-Policy", value: csp },
];

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
