// tests/i18n-keys.test.ts
// Ham anahtar sızıntısı testi: app/, components/ ve lib/ altındaki TÜM
// t('…') ve t(`…${x}…`) kullanımlarını kaynak kod üzerinden regex ile tarar.
// - Sabit anahtarların her biri TR ve EN sözlükte gerçekten bir string'e
//   çözünmelidir.
// - Şablonlu anahtarlar (ör. `bands.${effectiveBand}`) bilinen değer
//   kümeleriyle (bant, kategori, severity vb. — sözlükteki o düğümün tüm
//   alt anahtarları) genişletilerek çözünmelidir.
// Böylece ham anahtarın (ör. 'foo.bar') ekrana basılabileceği her yer
// yakalanır; useT bilinmeyen yolda '' döndürse bile eksik anahtar testte
// patlar.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { en } from '@/lib/i18n/en';
import { tr } from '@/lib/i18n/tr';

type Nested = Record<string, unknown>;

const ROOT = process.cwd();
const SRC_DIRS = ['app', 'components', 'lib'] as const;

// t('anahtar.yolu') ve t("anahtar.yolu") — sabit anahtarlar.
const STATIC_T = /\bt\(\s*['"]([A-Za-z0-9_.-]+)['"]/g;
// t(`bands.${x}`) — şablonlu anahtarlar (backtick içi tam ifade).
const TEMPLATE_T = /\bt\(\s*`([^`]*)`/g;

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === 'node_modules' || entry.startsWith('.')) continue;
      out.push(...listSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

// Nokta ile ayrılmış yolun sözlükte bir string'e çözündüğünü döndürür.
function stringAt(dict: Nested, path: string): boolean {
  let node: unknown = dict;
  for (const part of path.split('.')) {
    if (node && typeof node === 'object' && part in (node as Nested)) {
      node = (node as Nested)[part];
    } else {
      return false;
    }
  }
  return typeof node === 'string';
}

// Şablonlu anahtarı çöz: `${…}` yer tutucuları, o noktadaki sözlük düğümünün
// TÜM alt anahtarlarıyla genişletilir (bant/kategori/severity gibi kapalı TS
// birlikleri sözlük anahtarlarını aynalar). Her genişletme dalı sonunda bir
// string'e çözünmelidir; hiçbir dal çözünmezse ya da bir dal nesnede kalırsa
// anahtar eksiktir.
function resolveTemplate(dict: Nested, template: string): boolean {
  const literals = template.split(/\$\{[^}]*\}/);
  let states: unknown[] = [dict];

  for (let i = 0; i < literals.length; i++) {
    const parts = literals[i].split('.').filter((part) => part.length > 0);
    const descended: unknown[] = [];
    for (const node of states) {
      let cursor: unknown = node;
      let ok = true;
      for (const part of parts) {
        if (cursor && typeof cursor === 'object' && part in (cursor as Nested)) {
          cursor = (cursor as Nested)[part];
        } else {
          ok = false;
          break;
        }
      }
      if (ok) descended.push(cursor);
    }

    if (i === literals.length - 1) {
      return descended.length > 0 && descended.every((n) => typeof n === 'string');
    }

    // Yer tutucu genişletmesi: her dalın tüm alt değerleri yeni dal olur.
    const expanded: unknown[] = [];
    for (const node of descended) {
      if (node && typeof node === 'object') {
        expanded.push(...Object.values(node as Nested));
      }
    }
    states = expanded;
    if (states.length === 0) return false;
  }
  return false;
}

const SOURCE_FILES = SRC_DIRS.flatMap((dir) => listSourceFiles(join(ROOT, dir)));

describe('i18n — ham anahtar sızıntısı (t() anahtar taraması)', () => {
  it('tarayıcı en az bir kaynak dosya bulmalı', () => {
    expect(SOURCE_FILES.length).toBeGreaterThan(0);
  });

  it('bilinen eksik anahtarlar artık her iki sözlükte çözülmeli', () => {
    const keys = [
      'bands.low',
      'bands.suspicious',
      'bands.high',
      'bandShort.low',
      'bandShort.suspicious',
      'bandShort.high',
      'categories.domain',
      'categories.redirect',
      'categories.language',
      'categories.sensitive_data',
      'categories.visual',
      'categories.metadata',
      'categories.official_source',
      'severity.critical',
      'severity.info',
      'verdict.low',
      'verdict.suspicious',
      'verdict.high',
    ];
    const missing = keys.filter((key) => !stringAt(tr, key) || !stringAt(en, key));
    expect(missing).toEqual([]);
  });

  it('her sabit t() anahtarı TR ve EN sözlükte string’e çözülmeli', () => {
    const failures: string[] = [];
    for (const file of SOURCE_FILES) {
      const content = readFileSync(file, 'utf8');
      for (const match of content.matchAll(STATIC_T)) {
        const key = match[1];
        if (!stringAt(tr, key)) failures.push(`${file}: TR eksik — ${key}`);
        if (!stringAt(en, key)) failures.push(`${file}: EN eksik — ${key}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('her şablonlu t() anahtarı bilinen değer kümeleriyle çözülmeli', () => {
    const failures: string[] = [];
    for (const file of SOURCE_FILES) {
      const content = readFileSync(file, 'utf8');
      for (const match of content.matchAll(TEMPLATE_T)) {
        const template = match[1];
        if (!template.includes('${')) continue; // sabit anahtar — üst test kapsar
        if (!resolveTemplate(tr, template)) {
          failures.push(`${file}: TR çözülemedi — ${template}`);
        }
        if (!resolveTemplate(en, template)) {
          failures.push(`${file}: EN çözülemedi — ${template}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});
