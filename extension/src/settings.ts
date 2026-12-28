// Eklenti ayarları. chrome.storage.local'da tutulur (sync DEĞİL: API anahtarı
// ve güvenilen alan adları kullanıcının Google hesabına senkronlanmaz).

export type AiProvider = 'off' | 'chrome' | 'gemini';
export type UiLang = 'tr' | 'en';
/** unset: henüz sorulmadı ya da yanıtlanmadı. E-posta yalnız 'granted' iken okunur. */
export type Consent = 'unset' | 'granted' | 'declined';

export interface Settings {
  consent: Consent;
  /** off: yalnız kural motoru (varsayılan). chrome: cihazda çalışan Chrome yerleşik AI. gemini: kullanıcının kendi anahtarı. */
  aiProvider: AiProvider;
  geminiApiKey: string;
  geminiModel: string;
  /** Alan adlarını T.C. Siber Güvenlik Başkanlığı (USOM) listesinde sorgula. Yalnız alan adı gönderilir. */
  usomLookup: boolean;
  /** Riskli bağlantıya tıklanınca araya uyarı koy. */
  clickGuard: boolean;
  /** Şüpheli olmayan e-postadaki "dikkat" bağlantılarında da (ör. bülten takip bağlantıları) tıklamayı durdur. Varsayılan kapalı: uyarı yorgunluğunu önler. */
  guardCaution: boolean;
  /** İşaret bulunmayan e-postalarda da küçük bir satır göster. Varsayılan kapalı: "işaret yok" yazısı "güvenli" diye okunuyor. */
  showLow: boolean;
  /** Kullanıcının "bu alan adına güveniyorum" dediği kayıtlı alan adları. */
  trustedDomains: string[];
  lang: UiLang;
}

export const DEFAULT_SETTINGS: Settings = {
  consent: 'unset',
  aiProvider: 'off',
  geminiApiKey: '',
  geminiModel: 'gemini-3.5-flash-lite',
  usomLookup: true,
  clickGuard: true,
  guardCaution: false,
  showLow: false,
  trustedDomains: [],
  lang: 'tr',
};

export function normalizeSettings(raw: unknown): Settings {
  const obj = raw && typeof raw === 'object' ? (raw as Partial<Settings>) : {};
  const provider: AiProvider =
    obj.aiProvider === 'chrome' || obj.aiProvider === 'gemini' ? obj.aiProvider : 'off';
  return {
    consent: obj.consent === 'granted' || obj.consent === 'declined' ? obj.consent : 'unset',
    aiProvider: provider,
    geminiApiKey: typeof obj.geminiApiKey === 'string' ? obj.geminiApiKey.trim() : '',
    geminiModel:
      typeof obj.geminiModel === 'string' && /^[a-z0-9.\-]+$/i.test(obj.geminiModel.trim())
        ? obj.geminiModel.trim()
        : DEFAULT_SETTINGS.geminiModel,
    usomLookup: typeof obj.usomLookup === 'boolean' ? obj.usomLookup : DEFAULT_SETTINGS.usomLookup,
    clickGuard: typeof obj.clickGuard === 'boolean' ? obj.clickGuard : DEFAULT_SETTINGS.clickGuard,
    guardCaution:
      typeof obj.guardCaution === 'boolean' ? obj.guardCaution : DEFAULT_SETTINGS.guardCaution,
    showLow: typeof obj.showLow === 'boolean' ? obj.showLow : DEFAULT_SETTINGS.showLow,
    trustedDomains: Array.isArray(obj.trustedDomains)
      ? [...new Set(obj.trustedDomains.map(normalizeDomain).filter(Boolean))]
      : [],
    lang: obj.lang === 'en' ? 'en' : 'tr',
  };
}

export function normalizeDomain(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[/?#].*$/, '')
    .replace(/\.+$/, '');
}

const KEY = 'settings';

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.local.get(KEY);
  return normalizeSettings(stored[KEY]);
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await loadSettings();
  const next = normalizeSettings({ ...current, ...patch });
  await chrome.storage.local.set({ [KEY]: next });
  return next;
}
