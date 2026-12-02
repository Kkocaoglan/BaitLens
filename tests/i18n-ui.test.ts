// tests/i18n-ui.test.ts
// i18n arayüz sözlüğü sözleşmesi:
// 1) TR ve EN sözlüklerin anahtar kümeleri birebir aynı olmalı.
// 2) EN sözlükte Türkçeye özgü karakter (ğ, ş, ı, İ, ç, ö, ü) olmamalı;
//    özel adlar istisna listesiyle hariç tutulur.
import { describe, expect, it } from 'vitest';

import { tr } from '@/lib/i18n/tr';
import { en } from '@/lib/i18n/en';

type Nested = Record<string, unknown>;

function flattenKeys(obj: Nested, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      keys.push(...flattenKeys(value as Nested, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

function valueAtPath(obj: Nested, path: string): string {
  let node: unknown = obj;
  for (const part of path.split('.')) {
    if (node && typeof node === 'object') {
      node = (node as Nested)[part];
    }
  }
  return typeof node === 'string' ? node : '';
}

const TR_KEYS = flattenKeys(tr as Nested);
const EN_KEYS = flattenKeys(en as Nested);

describe('i18n — TR/EN sözlük paritesi', () => {
  it('TR ve EN anahtar kümeleri birebir aynı olmalı', () => {
    const missingInEn = TR_KEYS.filter((key) => !EN_KEYS.includes(key));
    const missingInTr = EN_KEYS.filter((key) => !TR_KEYS.includes(key));
    expect(missingInEn).toEqual([]);
    expect(missingInTr).toEqual([]);
    expect(EN_KEYS).toEqual(TR_KEYS);
  });

  it('her iki sözlükte de her anahtarın değeri string olmalı', () => {
    for (const key of TR_KEYS) {
      expect(typeof valueAtPath(tr as Nested, key)).toBe('string');
    }
    for (const key of EN_KEYS) {
      expect(typeof valueAtPath(en as Nested, key)).toBe('string');
    }
  });
});

// Özel adlar: çevrilmedikleri için Türkçeye özgü karakter içerebilirler.
const PROPER_NOUN_EXCEPTIONS: readonly string[] = [
  'TOBB ETÜ',
  'e-Devlet',
];

const TURKISH_CHARS = /[ğışçöüİĞŞÇÖÜ]/;

describe('i18n — EN sözlükte Türkçeye özgü karakter', () => {
  it('özel adlar hariç Türkçeye özgü karakter içermemeli', () => {
    const violations: Array<{ key: string; char: string; value: string }> = [];

    for (const key of EN_KEYS) {
      let value = valueAtPath(en as Nested, key);
      for (const noun of PROPER_NOUN_EXCEPTIONS) {
        value = value.split(noun).join('');
      }
      const match = value.match(TURKISH_CHARS);
      if (match) {
        violations.push({ key, char: match[0] as string, value });
      }
    }

    expect(violations).toEqual([]);
  });
});
