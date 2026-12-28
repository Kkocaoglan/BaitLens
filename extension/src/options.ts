import { chromeAiStatus, prepareChromeAi } from './ai/chromeAi';
import { loadSettings, normalizeDomain, saveSettings } from './settings';
import type { AiProvider, Consent } from './settings';

const GEMINI_ORIGIN = 'https://generativelanguage.googleapis.com/*';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const STATUS_TEXT: Record<string, string> = {
  available: 'Hazır — model bu cihazda çalışıyor.',
  downloadable: 'Model indirilebilir. "Modeli hazırla" ile başlatın.',
  downloading: 'Model indiriliyor…',
  unavailable: 'Bu cihazda kullanılamıyor (donanım, dil ya da Chrome sürümü desteklemiyor). Kural motoru yine çalışır.',
  unsupported: 'Bu Chrome sürümü yerleşik AI sunmuyor. Kural motoru yine çalışır.',
};

function selectedProvider(): AiProvider {
  const el = document.querySelector<HTMLInputElement>('input[name="ai"]:checked');
  return (el?.value as AiProvider) ?? 'off';
}

async function refreshChromeStatus(): Promise<void> {
  const status = await chromeAiStatus();
  $('chromeStatus').textContent = STATUS_TEXT[status] ?? status;
  ($('prepare') as HTMLButtonElement).disabled = status === 'available' || status === 'unsupported' || status === 'unavailable';
}

async function refreshGrant(): Promise<void> {
  const granted = await chrome.permissions.contains({ origins: [GEMINI_ORIGIN] });
  $('grantStatus').textContent = granted ? 'İzin verildi.' : 'Henüz izin verilmedi.';
  ($('grant') as HTMLButtonElement).disabled = granted;
}

function syncBoxes(): void {
  const p = selectedProvider();
  $('chromeBox').hidden = p !== 'chrome';
  $('geminiBox').hidden = p !== 'gemini';
  if (p === 'chrome') void refreshChromeStatus();
  if (p === 'gemini') void refreshGrant();
}

const CONSENT_TEXT: Record<Consent, string> = {
  unset: 'Henüz karar vermediniz. BaitLens onayınız olmadan e-postalarınızı okumaz.',
  granted: 'BaitLens açık: Gmail ve Outlook web\'de açtığınız e-postaları inceliyor.',
  declined: 'BaitLens kapalı: e-postalarınız okunmuyor. İstediğiniz zaman açabilirsiniz.',
};

function showConsent(consent: Consent): void {
  $('consentStatus').textContent = CONSENT_TEXT[consent];
  $('consent').classList.toggle('pending', consent === 'unset');
  $('grantFull').hidden = consent === 'granted';
  $('grantLocal').hidden = consent === 'granted';
  $('decline').textContent = consent === 'granted' ? 'Durdur' : 'Kullanma';
  $('decline').hidden = consent === 'declined';
}

// Karar düğmesi anında geçerlidir; alttaki "Kaydet" beklenmez.
async function decide(consent: Consent, usomLookup?: boolean): Promise<void> {
  const next = await saveSettings({ consent, ...(usomLookup === undefined ? {} : { usomLookup }) });
  ($('usom') as HTMLInputElement).checked = next.usomLookup;
  showConsent(next.consent);
}
$('grantFull').addEventListener('click', () => void decide('granted', true));
$('grantLocal').addEventListener('click', () => void decide('granted', false));
$('decline').addEventListener('click', () => void decide('declined'));

async function init(): Promise<void> {
  const s = await loadSettings();
  showConsent(s.consent);
  const radio = document.querySelector<HTMLInputElement>(`input[name="ai"][value="${s.aiProvider}"]`);
  if (radio) radio.checked = true;
  ($('key') as HTMLInputElement).value = s.geminiApiKey;
  ($('model') as HTMLInputElement).value = s.geminiModel;
  ($('clickGuard') as HTMLInputElement).checked = s.clickGuard;
  ($('guardCaution') as HTMLInputElement).checked = s.guardCaution;
  ($('usom') as HTMLInputElement).checked = s.usomLookup;
  ($('showLow') as HTMLInputElement).checked = s.showLow;
  ($('trusted') as HTMLTextAreaElement).value = s.trustedDomains.join('\n');
  syncBoxes();
}

document.querySelectorAll('input[name="ai"]').forEach((el) => el.addEventListener('change', syncBoxes));

$('prepare').addEventListener('click', async () => {
  const btn = $('prepare') as HTMLButtonElement;
  btn.disabled = true;
  $('chromeStatus').textContent = 'Hazırlanıyor…';
  const result = await prepareChromeAi((ratio) => {
    $('chromeStatus').textContent = `İndiriliyor… %${Math.round(ratio * 100)}`;
  });
  $('chromeStatus').textContent = STATUS_TEXT[result] ?? result;
  if (result !== 'available') btn.disabled = false;
});

$('grant').addEventListener('click', async () => {
  // İzin isteği kullanıcı tıklamasıyla yapılmalıdır (isteğe bağlı host izni).
  await chrome.permissions.request({ origins: [GEMINI_ORIGIN] });
  await refreshGrant();
});

$('save').addEventListener('click', async () => {
  const provider = selectedProvider();
  if (provider === 'gemini' && !(await chrome.permissions.contains({ origins: [GEMINI_ORIGIN] }))) {
    const ok = await chrome.permissions.request({ origins: [GEMINI_ORIGIN] });
    await refreshGrant();
    if (!ok) {
      $('saved').textContent = 'Gemini için Google bağlantı izni gerekli; kaydedilmedi.';
      return;
    }
  }
  const trusted = ($('trusted') as HTMLTextAreaElement).value
    .split(/\s+/)
    .map(normalizeDomain)
    .filter(Boolean);
  await saveSettings({
    aiProvider: provider,
    geminiApiKey: ($('key') as HTMLInputElement).value,
    geminiModel: ($('model') as HTMLInputElement).value,
    clickGuard: ($('clickGuard') as HTMLInputElement).checked,
    guardCaution: ($('guardCaution') as HTMLInputElement).checked,
    usomLookup: ($('usom') as HTMLInputElement).checked,
    showLow: ($('showLow') as HTMLInputElement).checked,
    trustedDomains: trusted,
  });
  $('saved').textContent = 'Kaydedildi. Açık e-postalar yeniden değerlendirilecek.';
});

void init();
