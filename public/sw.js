// public/sw.js — F1: minimal servis worker (BaitLens).
// - Gezinme istekleri: ağ öncelikli; ağ yoksa satır içi çevrimdışı sayfa.
// - /api/* istekleri ASLA önbelleğe alınmaz ve SW ile araya girilmez
//   (analiz istekleri her zaman ağa gider).
// - 'Paylaş → BaitLens' isteği sunucuya İLETİLMEZ: metin, sunucuya hiç gitmeyen
//   adres parçasına (#…) taşınır.
// - Statik varlıklara dokunulmaz (uygulama zaten önbellek başlıklarıyla gelir).

const OFFLINE_HTML = `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>BaitLens — Çevrimdışı</title>
<style>
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
         background: #c3d7e5; color: #141414; font-family: system-ui, sans-serif; }
  .card { background: #f6f9fb; border: 1px solid rgb(20 20 20 / 0.10); border-radius: 16px;
          padding: 2rem; max-width: 24rem; text-align: center; }
  h1 { font-size: 1.25rem; font-weight: 500; margin: 0 0 0.75rem; }
  p { font-size: 0.875rem; line-height: 1.6; color: #4a5068; margin: 0; }
</style>
</head>
<body>
  <div class="card">
    <h1>Bağlantı yok</h1>
    <p>Sayfayı yüklemek için internet gerekir. Bağlantınız geri geldiğinde sayfayı yenileyin.</p>
  </div>
</body>
</html>`;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

const SHARE_FIELDS = ['title', 'text', 'url'];

async function shareRedirect(request, url) {
  let source = url.searchParams;
  if (request.method === 'POST') {
    try {
      source = await request.formData();
    } catch {
      source = new URLSearchParams();
    }
  }
  const kept = new URLSearchParams();
  for (const name of SHARE_FIELDS) {
    const value = source.get(name);
    if (typeof value === 'string' && value) kept.set(name, value);
  }
  return Response.redirect(`${self.location.origin}/paylas#${kept}`, 303);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Eski kurulumlar hâlâ GET ile ?text=… gönderebilir; o da ağa çıkmadan çevrilir.
  const shared = request.method === 'POST' || SHARE_FIELDS.some((name) => url.searchParams.has(name));
  if (url.pathname === '/paylas' && shared) {
    event.respondWith(shareRedirect(request, url));
    return;
  }
  if (request.method !== 'GET') return;
  // Kriz kuralı: analiz API'sine SW karışmaz, önbelleğe alınmaz.
  if (url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => {
        return new Response(OFFLINE_HTML, {
          status: 503,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      })
    );
  }
});
