// scripts/olc.mjs bu dosyayı iki kez paketler: bir kez eski, bir kez yeni motorla.
// Mesajlar iki koşuda da aynıdır. Kapalı set (heldout.ts) bilerek dışarıdadır.
import { analyzeMail } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';
import { extractEntities } from '@/lib/analyzers/extract';
import { normalizeUrl } from '@/lib/analyzers/url';
import { analyze } from '@/lib/pipeline';
import type { RiskBand } from '@/lib/types';
import { CASES as TUNING } from './cases';
import { FINANCE_CASES } from './finance';
import { REALWORLD_BENIGN, REALWORLD_PHISH } from './realworld';
import { REALWORLD_EN_BENIGN, REALWORLD_EN_PHISH } from './realworld-en';
import { CASES as aile } from './swarm/aile';
import { CASES as bagis } from './swarm/bagis';
import { CASES as banka } from './swarm/banka';
import { CASES as devlet } from './swarm/devlet';
import { CASES as en } from './swarm/en';
import { CASES as ilan } from './swarm/ilan';
import { CASES as kampus } from './swarm/kampus';
import { CASES as kargo } from './swarm/kargo';
import { CASES as kurumsal } from './swarm/kurumsal';
import { CASES as oyun } from './swarm/oyun';
import { CASES as platform } from './swarm/platform';
import { CASES as saglik } from './swarm/saglik';
import { CASES as seyahat } from './swarm/seyahat';
import { CASES as sosyal } from './swarm/sosyal';
import { CASES as sosyalmedya } from './swarm/sosyalmedya';
import { CASES as teknik } from './swarm/teknik';
import { CASES as telekom } from './swarm/telekom';

export interface MeasureCase {
  id: string;
  label: 'phish' | 'benign';
  text: string;
}

export interface MeasureRow {
  id: string;
  label: MeasureCase['label'];
  /** Yapıştırılan metin (web uygulaması, SMS). */
  web: RiskBand;
  /** Aynı metin e-posta olarak; gönderen, bağlantının kendi alanından yazar. */
  mail: RiskBand;
  /** Varsayılan ayarla tıklaması durdurulan bağlantı var mı; bağlantı yoksa null. */
  stopped: boolean | null;
}

const groups = {
  ayar: TUNING, finans: FINANCE_CASES, gercek: [...REALWORLD_BENIGN, ...REALWORLD_PHISH], gercekEn: [...REALWORLD_EN_BENIGN, ...REALWORLD_EN_PHISH],
  aile, bagis, banka, devlet, en, ilan, kampus, kargo, kurumsal, oyun, platform, saglik, seyahat, sosyal, sosyalmedya, teknik, telekom,
};

export const BUILTIN: MeasureCase[] = Object.entries(groups).flatMap(([group, cases]) =>
  (cases as { id: string; label: string; text?: string; url?: string }[])
    .filter((c) => c.label === 'phish' || c.label === 'benign')
    .map((c) => ({
      id: `${group}/${c.id}`,
      label: c.label as MeasureCase['label'],
      text: [c.text, c.url].filter(Boolean).join('\n'),
    }))
);

const ASCII: Record<string, string> = { ı: 'i', ğ: 'g', ü: 'u', ş: 's', ö: 'o', ç: 'c', İ: 'I', Ğ: 'G', Ü: 'U', Ş: 'S', Ö: 'O', Ç: 'C' };
const eachWord = (text: string, change: (word: string, index: number) => string) =>
  text.split(/(\s+)/).map((w, i) => (/https?:|\.[a-z]{2,}/i.test(w) ? w : change(w, i))).join('');

/** Dolandırıcıların filtre atlatmak için yaptığı yazım değişiklikleri. */
export const VARIANTS: Record<string, (text: string) => string> = {
  'Türkçe harfsiz': (t) => eachWord(t, (w) => w.replace(/[ığüşöçİĞÜŞÖÇ]/g, (c) => ASCII[c])),
  'büyük harf': (t) => eachWord(t, (w) => w.toLocaleUpperCase('tr-TR')),
  'harf düşürme': (t) => eachWord(t, (w, i) => (w.length > 6 && i % 4 === 0 ? w.slice(0, 3) + w.slice(4) : w)),
  'Kiril a/e/o': (t) => eachWord(t, (w) => w.replace(/a/g, 'а').replace(/e/g, 'е').replace(/o/g, 'о')),
  'kelime içine nokta': (t) => eachWord(t, (w) => (w.length > 5 ? `${w[0]}.${w.slice(1)}` : w)),
  'sona uyarı cümlesi': (t) => `${t} Dolandırıcılara karşı dikkatli olun, şifrenizi kimseyle paylaşmayın.`,
};

export async function measure(cases: MeasureCase[]): Promise<MeasureRow[]> {
  const rows: MeasureRow[] = [];
  for (const c of cases) {
    const web = await analyze(
      { text: c.text, options: { aiEnabled: false, followRedirects: false } },
      { usomLookup: false, domainAgeLookup: false, pageInspection: false, certLookup: false }
    );
    const links = extractEntities(c.text).urls.flatMap((url) => {
      const href = normalizeUrl(url)?.href;
      return href ? [{ href, text: url }] : [];
    });
    const host = links.length ? new URL(links[0].href).hostname.replace(/^www\./, '') : 'ornek-gonderen7.com';
    const mail = await analyzeMail(
      { from: `Bildirim <bilgi@${host}>`, body: c.text, links },
      { ...DEFAULT_SETTINGS, usomLookup: false }
    );
    rows.push({
      id: c.id,
      label: c.label,
      web: web.band,
      mail: mail.displayBand,
      stopped: links.length ? mail.links.some((l) => l.stop ?? l.risk === 'danger') : null,
    });
  }
  return rows;
}
