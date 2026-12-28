// chrome.* taklidi: arka plan ve içerik betiği aynı sayfada çalışır.
const listeners = [];
const settingsListeners = [];
// Test sayfası ağa çıkmasın: USOM kapalı başlar.
const store = { settings: { consent: 'granted', usomLookup: false } };
window.__opened = [];
window.open = (url) => { window.__opened.push(url); return null; };
window.chrome = {
  runtime: {
    id: 'harness',
    onMessage: { addListener: (f) => listeners.push(f) },
    onInstalled: { addListener() {} },
    sendMessage: (msg) => new Promise((resolve) => {
      for (const l of listeners) { if (l(msg, { id: 'harness' }, resolve) === true) return; }
      resolve(undefined);
    }),
    openOptionsPage: async () => {},
    getContexts: async () => [],
    ContextType: { OFFSCREEN_DOCUMENT: 'OFFSCREEN_DOCUMENT' },
  },
  storage: {
    local: {
      get: async (k) => ({ [k]: store[k] }),
      set: async (o) => { Object.assign(store, o); },
    },
    onChanged: { addListener: (f) => settingsListeners.push(f) },
  },
  permissions: { contains: async () => false, request: async () => false },
  offscreen: { Reason: { DOM_PARSER: 'DOM_PARSER' } },
};
