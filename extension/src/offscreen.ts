// Offscreen belge: Chrome yerleşik AI'ı hizmet çalışanında sunulmuyorsa
// burada (eklenti sayfası bağlamında) çalıştırılır.
import { runChromeAi } from './ai/chromeAi';
import type { OffscreenAiRequest } from './messages';

chrome.runtime.onMessage.addListener((msg: unknown, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  const req = msg as OffscreenAiRequest;
  if (req?.target !== 'offscreen' || req.type !== 'chrome-ai') return false;
  runChromeAi(req.input, req.timeoutMs)
    .then(sendResponse)
    .catch(() => sendResponse({ model: 'chrome-built-in', error: 'unavailable' }));
  return true;
});
