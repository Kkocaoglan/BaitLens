// Eklenti uyumluluk testi: tüm test paketini, eklentinin node:url tarayıcı
// karşılığıyla çalıştırır. Motorun eklentide web uygulamasıyla aynı kararı
// verdiğini doğrular.  npm run test:ext-parity
import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: [
      { find: /^node:url$/, replacement: fileURLToPath(new URL('./extension/src/shims/node-url.ts', import.meta.url)) },
      { find: '@', replacement: fileURLToPath(new URL('./', import.meta.url)) },
    ],
  },
  test: { environment: 'node', include: ['tests/**/*.test.ts'], exclude: ['tests/extension.test.ts'] },
});
