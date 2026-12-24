// Tarayıcı karşılığı: node:crypto, node:dns/promises, node:net.
// Bu modülleri kullanan aşamalar (yönlendirme takibi, hedef sayfa incelemesi)
// eklentide kapalıdır; pipeline'a ilgili bayraklar false verilir. Yine de
// yanlışlıkla çağrılırlarsa sessizce yanlış sonuç üretmek yerine hata atarlar.

function unavailable(name: string): never {
  throw new Error(`${name} eklentide kullanılamaz`);
}

export function createHash(): never {
  return unavailable('node:crypto.createHash');
}

export async function lookup(): Promise<never> {
  return unavailable('node:dns.lookup');
}

/** Sunucudaki sabit bağlantı aracı; eklentide sayfa açılmadığı için hiç kullanılmaz. */
export class Agent {}

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

export function isIP(input: string): 0 | 4 | 6 {
  if (IPV4.test(input)) return 4;
  if (input.includes(':')) {
    try {
      new URL(`http://[${input}]/`);
      return 6;
    } catch {
      return 0;
    }
  }
  return 0;
}
