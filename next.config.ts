import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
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
// OCR worker, WASM and language files are served from /ocr.
// - 'wasm-unsafe-eval': tesseract çekirdeği WebAssembly derlemesi yapar.
// - blob: (worker-src): createWorker, worker betiğini Blob URL'den açar.
// - jsqr/exifr paketleri dinamik import'la Next chunk'larından yüklenir →
//   'self' ile karşılanır, ekstra kaynak gerekmez.
const csp = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
].join("; ");

function versionLabel(): string {
  try {
    return `v${(JSON.parse(readFileSync("package.json", "utf8")) as { version: string }).version}`;
  } catch {
    return "";
  }
}

// Yayındaki sayfada hangi kodun çalıştığı görünsün: Vercel kendi değişkenini, elle yayın
// BUILD_COMMIT'i verir; ikisi de yoksa git'e sorulur.
function commitId(): string {
  const given = process.env.BUILD_COMMIT ?? process.env.VERCEL_GIT_COMMIT_SHA;
  if (given) return given.slice(0, 7);
  try {
    return execFileSync("git", ["rev-parse", "--short=7", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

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
  env: { NEXT_PUBLIC_BUILD: [versionLabel(), commitId()].filter(Boolean).join(" · ") },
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
