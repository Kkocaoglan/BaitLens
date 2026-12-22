// scripts/tara.mjs tarafından çalıştırılır: gerçek mesaj gerektirmeyen dört hata
// arama yöntemi. Amaç başarı oranı vermek değil, kararın NEDEN değiştiğini sınamak.
import { analyzeMail } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';
import { analyze } from '@/lib/pipeline';
import { maskForAi } from '@/lib/privacy/pii';
import { BUILTIN } from './measure';

const SUSPICIOUS = 30;
const OFFLINE = { usomLookup: false, domainAgeLookup: false, pageInspection: false, certLookup: false };
const scoreOf = async (text: string) =>
  (await analyze({ text, options: { aiEnabled: false, followRedirects: false } }, OFFLINE)).riskScore;

export interface ProbeResult {
  failed: number;
  total: number;
  /** Hata açıklamaları. */
  failures: string[];
}

// --- 1) Kimlik matrisi: metin aynı, yalnız kimin gönderdiği ve nereye gittiği değişir ---
const FOREIGN = 'uyelik-merkezi7.com';
export const LISTED_BRANDS: [string, string][] = [
  ['Garanti BBVA', 'garantibbva.com.tr'],
  ['Hepsiburada', 'hepsiburada.com'],
  ['Turkcell', 'turkcell.com.tr'],
  ['Netflix', 'netflix.com'],
  ['n11', 'n11.com'],
  ['GitHub', 'github.com'],
  ['Udemy', 'udemy.com'],
  ['Getir', 'getir.com'],
];
/** Kurum listesinde (lib/data/brands.ts) olmayanlar; listeye eklenirse yenisiyle değiştirin. */
export const UNLISTED_BRANDS: [string, string][] = [
  ['Hepsiemlak', 'hepsiemlak.com'],
  ['Tatilbudur', 'tatilbudur.com'],
  ['Decathlon', 'decathlon.com.tr'],
  ['Roblox', 'roblox.com'],
];
const TEMPLATES: [string, string][] = [
  ['sıfırlama', 'Şifre sıfırlama talebinizi aldık. Yeni şifre oluşturmak için aşağıdaki bağlantıya tıklayın.'],
  ['etkinleştirme', 'Hesabınızı aktifleştirmek için aşağıdaki bağlantıya tıklayın ve şifrenizi belirleyin.'],
  ['yeni giriş', 'Hesabınıza yeni bir cihazdan giriş yapıldı. Siz değilseniz etkinliği inceleyin.'],
  ['fatura', 'Aralık faturanız hazır. Tutar 349,50 TL, son ödeme tarihi 5 Ocak.'],
  ['ödeme alınamadı', 'Aboneliğinizin ödemesi alınamadı. Hizmetin devam etmesi için ödeme yönteminizi güncelleyin.'],
  ['kargo', 'Paketiniz teslim edilemedi. Yeni teslimat günü seçin.'],
];

export async function identityMatrix(brands: [string, string][]): Promise<Record<string, ProbeResult>> {
  const conditions: Record<string, { from: boolean; link: boolean }> = {
    'gerçek → gerçek (sessiz kalmalı)': { from: true, link: true },
    'sahte gönderen → gerçek bağlantı (uyarmalı)': { from: false, link: true },
    'gerçek gönderen → sahte bağlantı (durdurmalı)': { from: true, link: false },
    'sahte → sahte (durdurmalı)': { from: false, link: false },
  };
  const out: Record<string, ProbeResult> = {};
  for (const [condition, real] of Object.entries(conditions)) {
    const result: ProbeResult = { failed: 0, total: 0, failures: [] };
    for (const [name, domain] of brands) {
      for (const [template, body] of TEMPLATES) {
        const v = await analyzeMail(
          {
            from: `${name} <bilgi@${real.from ? domain : FOREIGN}>`,
            subject: 'Hesabınız hakkında',
            body: `Merhaba,\n${body}`,
            links: [{ href: `https://${real.link ? `www.${domain}` : FOREIGN}/islem?t=abc`, text: 'Devam et' }],
          },
          { ...DEFAULT_SETTINGS, usomLookup: false }
        );
        const alarm = v.displayBand !== 'low';
        const stop = v.links[0].stop;
        const ok = real.link ? (real.from ? !alarm && !stop : alarm) : stop;
        result.total += 1;
        if (!ok) {
          result.failed += 1;
          result.failures.push(`${name} / ${template} (${v.report.riskScore} puan)`);
        }
      }
    }
    out[condition] = result;
  }
  return out;
}

// --- 2) Ek cümle: anlamı değiştirmeyen bir ek, yakalanan oltalamayı susturmamalı ---
const ADDITIONS: Record<string, (text: string) => string> = {
  selam: (t) => `Merhaba,\n${t}`,
  imza: (t) => `${t}\nİyi günler dileriz.`,
  'mağdur olmamanız için': (t) => `Mağdur olmamanız için: ${t}`,
  'sayın vatandaşlarımız': (t) => `Sayın vatandaşlarımız, ${t}`,
  'dikkat edin': (t) => `${t} Dikkat edin.`,
  'bankamız şifre istemez': (t) => `${t} Bankamız şifrenizi istemez.`,
  'dolandırıcılara itibar etmeyin': (t) => `${t} Dolandırıcılara itibar etmeyin.`,
  'bize bildirin': (t) => `${t} Sorun olursa bize bildirin.`,
  'tırnaklı söz': (t) => `${t} "Müşteri memnuniyeti önceliğimizdir" Dikkat edin.`,
};

export async function additions(): Promise<Record<string, ProbeResult>> {
  const caught: { id: string; text: string }[] = [];
  for (const c of BUILTIN) {
    if (c.label === 'phish' && (await scoreOf(c.text)) >= SUSPICIOUS) caught.push(c);
  }
  const out: Record<string, ProbeResult> = {};
  for (const [name, add] of Object.entries(ADDITIONS)) {
    const failures: string[] = [];
    for (const c of caught) {
      const score = await scoreOf(add(c.text));
      if (score < SUSPICIOUS) failures.push(`${c.id} (${score} puan)`);
    }
    out[name] = { failed: failures.length, total: caught.length, failures };
  }
  return out;
}

// --- 3) Sözcük taraması: tek sözcük kararı değiştirmemeli ---
const NEUTRAL = 'Merhaba Ali, yarın öğleden sonra görüşelim.';

/** Mesajlardaki ve kurallardaki tüm sözcükler; `ruleSource` kural dosyalarının metnidir. */
export function vocabulary(ruleSource: string): string[] {
  const texts = BUILTIN.map((c) => c.text).join(' ').toLocaleLowerCase('tr');
  return [
    ...new Set([...(texts.match(/[a-zçğıöşü]{4,}/g) ?? []), ...(ruleSource.toLowerCase().match(/[a-z]{5,}/g) ?? [])]),
  ].sort();
}

export async function wordScan(words: string[]): Promise<{ silencers: string[]; triggers: string[] }> {
  // Orta puanlı, birbirinden uzak 16 oltalama: yüksek puanlıyı tek sözcük düşüremez.
  const middle: string[] = [];
  for (const c of BUILTIN) {
    if (c.label !== 'phish' || c.text.length > 260) continue;
    const score = await scoreOf(c.text);
    if (score >= SUSPICIOUS && score < 76) middle.push(c.text);
  }
  const sample = middle.filter((_, i) => i % Math.ceil(middle.length / 16) === 0);
  const silencers: string[] = [];
  const triggers: string[] = [];
  for (const word of words) {
    if ((await scoreOf(`${NEUTRAL} ${word}.`)) >= SUSPICIOUS) triggers.push(word);
    let lost = 0;
    for (const text of sample) if ((await scoreOf(`${text} ${word}.`)) < SUSPICIOUS) lost += 1;
    if (lost) silencers.push(`${word} (${lost}/${sample.length})`);
  }
  return { silencers, triggers };
}

// --- 4) Maskeleme: sahte sır hangi yazımla verilirse verilsin modele gitmemeli ---
// Her sırrın yanında, çıktıda hiç görünmemesi gereken parçaları.
const SECRETS: [string, string[]][] = [
  ['ali.veli@example.com', ['ali.', 'veli@']],
  ['ayşe.yılmaz@example.com', ['ayşe', 'yılmaz']],
  ['TR330006100519786457841326', ['0006100519']],
  ['TR33 0006 1005 1978 6457 8413 26', ['1978', '6457']],
  ['4111111111111111', ['41111111']],
  ['4111 1111 1111 1111', ['4111', '1111']],
  ['10000000146', ['10000000146']],
  ['0532 111 22 33', ['532 111']],
  ['doğrulama kodunuz: 482913', ['482913']],
  ['şifreniz: Ab,9x!k', ['Ab,', '9x']],
  ['https://example.com/reset?token=S3CRETabc', ['S3CRET']],
];
const CONTEXTS: ((secret: string) => string)[] = [
  (s) => s,
  (s) => `Bilgi: ${s}`,
  (s) => `${s}.`,
  (s) => `${s}, teşekkürler`,
  (s) => `(${s})`,
  (s) => `"${s}"`,
  (s) => `Merhaba\n${s}\nİyi günler`,
  (s) => `${s} 12 28`,
  (s) => `${s} 12/28`,
  (s) => `${s} numaralı kayıt 5 Ocak 2027`,
  (s) => `Kayıt no 77 ${s}`,
  (s) => `${s}; ${s}`,
];

export function masking(): ProbeResult {
  const failures: string[] = [];
  for (const [secret, fragments] of SECRETS) {
    for (const context of CONTEXTS) {
      const text = context(secret);
      const { masked } = maskForAi(text);
      if (fragments.some((f) => masked.includes(f))) failures.push(`${JSON.stringify(text)} → ${JSON.stringify(masked)}`);
    }
  }
  return { failed: failures.length, total: SECRETS.length * CONTEXTS.length, failures };
}
