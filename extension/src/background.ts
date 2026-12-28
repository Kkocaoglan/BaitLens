// Hizmet çalışanı: analizleri yürütür, ayarları okur, AI sağlayıcısını seçer.
// E-posta metni bu tarayıcıdan çıkmaz; istisnalar: USOM sorgusu
// (yalnız alan adı; varsayılan açık, ayarlardan kapanır) ve kullanıcının seçtiği
// Gemini (maskelenmiş metin).
import { runByokGemini } from './ai/byokGemini';
import { languageModelApi, runChromeAi } from './ai/chromeAi';
import type { AiInput, AiOutput, AiProviderFn } from './ai/types';
import { analyzeMail } from './engine';
import type { MailInput, MailVerdict } from './engine';
import type { AnalyzeResponse, ErrorResponse, OffscreenAiRequest, Request } from './messages';
import { loadSettings, normalizeDomain, saveSettings } from './settings';
import type { Settings } from './settings';
import { PENDING_NOTE } from './ui/render';
import type { ViewModel } from './ui/render';

const GEMINI_ORIGIN = 'https://generativelanguage.googleapis.com/*';
const CACHE_MAX = 60;
const cache = new Map<string, AnalyzeResponse>();

let settingsVersion = 0;

chrome.storage.onChanged.addListener(() => {
  settingsVersion += 1;
  cache.clear();
});

async function ensureOffscreen(): Promise<void> {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });
  if (contexts.length > 0) return;
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: [chrome.offscreen.Reason.DOM_PARSER],
    justification: 'Chrome yerleşik dil modelini (Prompt API) hizmet çalışanında bulunmadığında çalıştırmak için.',
  });
}

async function chromeAiProvider(input: AiInput, timeoutMs: number): Promise<AiOutput> {
  if (languageModelApi()) return runChromeAi(input, timeoutMs);
  try {
    await ensureOffscreen();
    const msg: OffscreenAiRequest = { target: 'offscreen', type: 'chrome-ai', input, timeoutMs };
    const res = (await chrome.runtime.sendMessage(msg)) as AiOutput | undefined;
    return res ?? { model: 'chrome-built-in', error: 'unavailable' };
  } catch {
    return { model: 'chrome-built-in', error: 'unavailable' };
  }
}

async function aiProviderFor(settings: Settings): Promise<AiProviderFn | undefined> {
  if (settings.aiProvider === 'chrome') return chromeAiProvider;
  if (settings.aiProvider === 'gemini') {
    const granted = await chrome.permissions.contains({ origins: [GEMINI_ORIGIN] });
    if (!granted || !settings.geminiApiKey) {
      return async () => ({ model: settings.geminiModel, error: 'no_api_key' });
    }
    return (input, timeoutMs) =>
      runByokGemini(input, timeoutMs, { apiKey: settings.geminiApiKey, model: settings.geminiModel });
  }
  return undefined;
}

function toView(v: MailVerdict): ViewModel {
  const signals = [...v.extraSignals, ...v.report.signals].sort((a, b) => b.weight - a.weight);
  // Bağlantı metni aldatmacası skora girmez (motor dışı işaret) ama en üstte gösterilir.
  signals.sort((a, b) => Number(b.id === 'link.text_mismatch') - Number(a.id === 'link.text_mismatch'));
  return {
    band: v.displayBand,
    raisedByLink: v.raisedByLink,
    score: v.report.riskScore,
    summary: v.report.summary,
    signals,
    recommendations: v.report.recommendations,
    links: v.links,
    ai: {
      used: v.report.ai.used,
      requested: v.report.ai.requested,
      model: v.report.ai.model,
      failureMessage: v.report.ai.failureMessage,
    },
    notes: v.notes,
    usomChecked: v.report.urls.some((u) => u.usom?.checked),
  };
}

async function analyzeAndView(mail: MailInput, localOnly = false): Promise<AnalyzeResponse> {
  const version = settingsVersion;
  const stored = await loadSettings();
  // Onay yokken elle yapıştırılan metin de yalnız cihazda incelenir.
  const saved: Settings = stored.consent === 'granted' ? stored : { ...stored, usomLookup: false, aiProvider: 'off' };
  const pending = localOnly && (saved.usomLookup || saved.aiProvider !== 'off');
  const settings: Settings = pending ? { ...saved, usomLookup: false, aiProvider: 'off' } : saved;
  // Anahtar verinin kendisidir: kısa özet kullanılsaydı, özeti tutan zararsız bir e-postanın
  // sonucu tuzakta gösterilebilirdi.
  const key = JSON.stringify([mail, settings.aiProvider, settings.usomLookup, pending]);
  const hit = cache.get(key);
  if (hit) return hit;

  const ai = await aiProviderFor(settings);
  const verdict = await analyzeMail(mail, settings, { ai });
  const res: AnalyzeResponse = {
    ok: true,
    view: toView(
      pending
        ? { ...verdict, notes: [...verdict.notes, PENDING_NOTE] }
        : verdict
    ),
    links: verdict.links,
    clickGuard: settings.clickGuard,
    guardCaution: settings.guardCaution,
    showLow: settings.showLow,
    pending,
  };
  // Bu arada ayar değiştiyse sonuç eskidir; saklanmaz.
  if (version !== settingsVersion) return res;
  cache.set(key, res);
  while (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  return res;
}

async function handle(req: Request): Promise<AnalyzeResponse | ErrorResponse | { ok: true }> {
  switch (req.type) {
    case 'analyze-mail':
      if ((await loadSettings()).consent !== 'granted') return { ok: false, error: 'consent_required' };
      return analyzeAndView(req.mail, req.localOnly);
    case 'analyze-text':
      return analyzeAndView({ body: String(req.text ?? ''), links: [] });
    case 'trust-domain': {
      const domain = normalizeDomain(req.domain);
      if (!domain) return { ok: false, error: 'invalid_domain' };
      const settings = await loadSettings();
      await saveSettings({ trustedDomains: [...settings.trustedDomains, domain] });
      return { ok: true };
    }
    case 'open-options':
      await chrome.runtime.openOptionsPage();
      return { ok: true };
    default:
      return { ok: false, error: 'unknown_request' };
  }
}

chrome.runtime.onMessage.addListener((msg: unknown, sender, sendResponse) => {
  // Yalnız bu eklentinin kendi bağlamlarından gelen mesajlar işlenir.
  if (sender.id !== chrome.runtime.id) return false;
  const req = msg as Request & { target?: string };
  if (req?.target === 'offscreen') return false; // offscreen belgesine giden mesaj
  handle(req)
    .then(sendResponse)
    .catch((err: unknown) => {
      const message = err instanceof Error ? err.message : 'analysis_failed';
      sendResponse({ ok: false, error: message } satisfies ErrorResponse);
    });
  return true;
});

// Onay ekranı kurulumda ve onayı olmayan eski kurulum güncellenince bir kez açılır.
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason !== 'install' && details.reason !== 'update') return;
  void loadSettings().then((s) => (s.consent === 'unset' ? chrome.runtime.openOptionsPage() : undefined));
});
