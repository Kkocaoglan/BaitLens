// tests/csv.test.ts
import { describe, expect, it } from 'vitest';
import { csvEscape } from '@/lib/csv';

describe('csvEscape', () => {
  it('formül enjeksiyonu karakterleriyle başlayan hücrelerin önüne tırnak ekler', () => {
    expect(csvEscape('=1+1')).toBe("'=1+1");
    expect(csvEscape('+90')).toBe("'+90");
    expect(csvEscape('-5')).toBe("'-5");
    expect(csvEscape('@import')).toBe("'@import");
    expect(csvEscape('\tzararlı')).toBe('zararlı');
    expect(csvEscape('\rzararlı')).toBe('zararlı');
  });

  // F14 (QA): formül kontrolü baştaki boşluk/tab/CR kırpmasından SONRA yapılır —
  // ' =1+1' de formül olarak korunur (kırpmadan bakılsaydı kaçırılırdı).
  it('baştaki boşluktan sonraki formül enjeksiyonu da korunur (F14)', () => {
    expect(csvEscape(' =1+1')).toBe("'=1+1");
    expect(csvEscape('\t+90')).toBe("'+90");
    expect(csvEscape('  @import')).toBe("'@import");
  });

  it('noktalı virgül ayracında ayraç içeren hücreleri de tırnak içine alır (F14)', () => {
    expect(csvEscape('a;b', ';')).toBe('"a;b"');
    expect(csvEscape('a,b', ';')).toBe('a,b');
    expect(csvEscape('dedi ki "x"', ';')).toBe('"dedi ki ""x"""');
  });

  it('virgül ve tırnak içeren hücreleri standart biçimde kaçırır', () => {
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('dedi ki "merhaba"')).toBe('"dedi ki ""merhaba"""');
  });

  it('satır sonlarını boşlukla değiştirir ve normal hücrelere dokunmaz', () => {
    expect(csvEscape('satır1\nsatır2')).toBe('satır1 satır2');
    expect(csvEscape('satır1\r\nsatır2')).toBe('satır1 satır2');
    expect(csvEscape('normal')).toBe('normal');
    expect(csvEscape(42)).toBe('42');
  });
});
