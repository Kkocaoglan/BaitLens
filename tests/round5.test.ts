// tests/round5.test.ts
// Round 5 düzeltmeleri: karakter kodlaması (charset), OTP/şifre teslim muafiyeti,
// açık yönlendirme (open redirect) sonrası hedef sayfa incelemesi.
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(),
}));

import { lookup } from 'node:dns/promises';
import { inspectLanding } from '@/lib/analyzers/landing';
import { analyzeText } from '@/lib/analyzers/text';
import { analyze } from '@/lib/pipeline';
import type { LandingInfo } from '@/lib/types';

const lookupMock = vi.mocked(lookup);

// windows-1254 (Türkçe) tek baytlık kodlama için minimum eşleyici
const WIN1254_MAP: Record<string, number> = {
  ç: 0xe7,
  Ç: 0xc7,
  ğ: 0xf0,
  Ğ: 0xd0,
  ı: 0xfd,
  İ: 0xdd,
  ö: 0xf6,
  Ö: 0xd6,
  ş: 0xfe,
  Ş: 0xde,
  ü: 0xfc,
  Ü: 0xdc,
};

function encodeWin1254(text: string): Uint8Array {
  const bytes: number[] = [];
  for (const ch of text) {
    const mapped = WIN1254_MAP[ch];
    if (mapped !== undefined) {
      bytes.push(mapped);
      continue;
    }
    const code = ch.codePointAt(0) ?? 0;
    if (code > 0xff) {
      throw new Error(`windows-1254 dışı karakter: ${ch}`);
    }
    bytes.push(code);
  }
  return Uint8Array.from(bytes);
}

function htmlResponse(body: Uint8Array, contentType: string): Response {
  return new Response(body as BodyInit, {
    status: 200,
    headers: { 'content-type': contentType },
  });
}

describe('inspectLanding karakter kodlaması', () => {
  beforeEach(() => {
    lookupMock.mockReset();
    lookupMock.mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as never);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('Content-Type charset bilgisi olmayan UTF-8 gövdeyi doğru çözer (Türkçe başlık)', async () => {
    const html =
      '<html><head><title>Giriş Yap · Örnek</title></head><body><input type="password"></body></html>';
    const bytes = new TextEncoder().encode(html);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => htmlResponse(bytes, 'text/html')),
    );

    const info = await inspectLanding('https://ornek.com/giris', {
      timeoutMs: 1000,
      maxBytes: 100000,
    });

    expect(info.fetched).toBe(true);
    expect(info.title).toBe('Giriş Yap · Örnek');
  });

  it('ilk 2 KB içindeki <meta charset="windows-1254"> ile kodlanan Türkçe başlığı doğru çözer', async () => {
    const html =
      '<html><head><meta charset="windows-1254"><title>Giriş Yap · Şifre Örneği</title></head><body></body></html>';
    const bytes = encodeWin1254(html);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => htmlResponse(bytes, 'text/html')),
    );

    const info = await inspectLanding('https://ornek.com/giris', {
      timeoutMs: 1000,
      maxBytes: 100000,
    });

    expect(info.fetched).toBe(true);
    expect(info.title).toBe('Giriş Yap · Şifre Örneği');
  });

  it('Content-Type charset="windows-1254" bilgisini meta etiketinden önce kullanır', async () => {
    const html =
      '<html><head><title>Doğrulama · Güvenli Giriş</title></head></html>';
    const bytes = encodeWin1254(html);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => htmlResponse(bytes, 'text/html; charset=windows-1254')),
    );

    const info = await inspectLanding('https://ornek.com/giris', {
      timeoutMs: 1000,
      maxBytes: 100000,
    });

    expect(info.fetched).toBe(true);
    expect(info.title).toBe('Doğrulama · Güvenli Giriş');
  });

  it('bilinmeyen charset güvenli şekilde UTF-8 olarak çözülür', async () => {
    const html = '<html><head><title>Giriş Yap · Örnek</title></head></html>';
    const bytes = new TextEncoder().encode(html);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => htmlResponse(bytes, 'text/html; charset=x-bilinmeyen-kodlama')),
    );

    const info = await inspectLanding('https://ornek.com/giris', {
      timeoutMs: 1000,
      maxBytes: 100000,
    });

    expect(info.fetched).toBe(true);
    expect(info.title).toBe('Giriş Yap · Örnek');
  });
});

describe('analyzeText teslim bağlamı muafiyeti', () => {
  const deliveryMessages = [
    'Garanti BBVA: İnternet şubesi giriş şifreniz 482913. Bu şifreyi kimseyle paylaşmayınız.',
    'İş Bankası: 3D Secure alışveriş işleminiz için tek kullanımlık doğrulama şifreniz 719304. Güvenliğiniz için kodu kimse ile paylaşmayınız.',
    'Kargo teslimat kodunuz: 6391. Kapıda kurye görevlisine bu kodu ileterek paketinizi teslim alabilirsiniz.',
  ];

  it.each(deliveryMessages)('teslim mesajında sensitive.* üretmez, bilgi sinyali verir: %s', (message) => {
    const ids = analyzeText(message).map((s) => s.id);
    expect(ids).not.toContain('sensitive.credentials');
    expect(ids).not.toContain('sensitive.otp');
    expect(ids).toContain('lang.otp_delivery');
  });

  it('lang.otp_delivery ağırlığı 0 ve bilgi seviyesindedir', () => {
    const signal = analyzeText(
      'Doğrulama kodunuz: 7731. Kodu kimseyle paylaşmayınız.',
    ).find((s) => s.id === 'lang.otp_delivery');
    expect(signal).toBeDefined();
    expect(signal?.weight).toBe(0);
    expect(signal?.severity).toBe('info');
    expect(signal?.category).toBe('language');
    expect(signal?.detail).toContain('asla');
  });

  it('URL ile gelen kod talebinde eski davranış korunur (sensitive.otp VAR)', () => {
    const text =
      'SMS ile gelen doğrulama kodunu bu bağlantıya girin: https://ornek-guvenlik.xyz/gir';
    const ids = analyzeText(text).map((s) => s.id);
    expect(ids).toContain('sensitive.otp');
    expect(ids).not.toContain('lang.otp_delivery');
  });

  it('paylaşmama uyarısı + tıklama isteğinde eski davranış korunur (sensitive.credentials VAR)', () => {
    const text =
      'Şifrenizi kimseyle paylaşmayın, ancak hesabınızı doğrulamak için buraya tıklayın.';
    const ids = analyzeText(text).map((s) => s.id);
    expect(ids).toContain('sensitive.credentials');
    expect(ids).not.toContain('lang.otp_delivery');
  });
});

describe('analyzeText vishing: telefon üzerinden kod/şifre talebi', () => {
  const vishingMessage =
    'Garanti BBVA: Doğrulama kodunuz 4821. Hesabınızın askıya alınmaması için bu kodu 0850 hattımızdaki temsilciye söyleyiniz.';

  it('temsilciye kod söyletme mesajı teslim muafiyetine takılmaz (sensitive.otp VAR)', () => {
    const ids = analyzeText(vishingMessage).map((s) => s.id);
    expect(ids).toContain('sensitive.otp');
    expect(ids).not.toContain('lang.otp_delivery');
  });

  it('vishing mesajı pipeline ile yüksek risk puanı alır (skor >= 70, ağsız deps)', async () => {
    const report = await analyze(
      { text: vishingMessage, options: { aiEnabled: false, followRedirects: false } },
      {
        gemini: undefined,
        follow: async (u: string) => ({ chain: [u], finalUrl: u }),
        age: async () => undefined,
        usom: async () => ({ checked: true, listed: false, entries: [] }),
        landing: async () => ({
          fetched: false,
          passwordFields: 0,
          cardFields: 0,
          tcknFields: 0,
          forms: [],
          obfuscatedJs: 0,
        }),
        cert: async () => undefined,
        domainAgeLookup: false,
      },
    );
    expect(report.signals.some((s) => s.id === 'sensitive.otp')).toBe(true);
    expect(report.signals.some((s) => s.id === 'lang.otp_delivery')).toBe(false);
    expect(report.riskScore).toBeGreaterThanOrEqual(70);
  });

  it('temsilciye kod okutma talebi sensitive.otp üretir', () => {
    const ids = analyzeText('Kodunuzu bizi arayan temsilciye okuyunuz').map((s) => s.id);
    expect(ids).toContain('sensitive.otp');
    expect(ids).not.toContain('lang.otp_delivery');
  });

  it('olumsuz bilinçlendirme mesajı muaf kalır (kod istenmez)', () => {
    const text = 'Bu kodu kimseyle paylaşmayınız, banka çalışanları dahil.';
    const ids = analyzeText(text).map((s) => s.id);
    expect(ids).toContain('lang.otp_delivery');
    expect(ids).not.toContain('sensitive.otp');
    expect(ids).not.toContain('sensitive.credentials');
  });

  it('olumsuz temsilci uyarısı istek sayılmaz (teslim muafiyeti korunur)', () => {
    const text =
      'Doğrulama kodunuz: 4412. Yetkililerimiz bu kodu sizden asla istemez, kimseyle paylaşmayınız.';
    const ids = analyzeText(text).map((s) => s.id);
    expect(ids).toContain('lang.otp_delivery');
    expect(ids).not.toContain('sensitive.otp');
    expect(ids).not.toContain('sensitive.credentials');
  });
});

describe('pipeline açık yönlendirme (open redirect) sonrası hedef sayfa incelemesi', () => {
  it('resmi girdi resmi olmayan final URL e çıkarsa landingSignals resmi olmayan sayfa gibi çalışır', async () => {
    const input = 'https://www.google.com/url?q=https://evil-login.xyz';
    const landingCalls: string[] = [];
    const landingStub = vi.fn(async (url: string): Promise<LandingInfo> => {
      landingCalls.push(url);
      return {
        fetched: true,
        status: 200,
        passwordFields: 1,
        cardFields: 0,
        tcknFields: 0,
        forms: [],
        obfuscatedJs: 0,
      };
    });

    const report = await analyze(
      { url: input, options: { aiEnabled: false, followRedirects: true } },
      {
        follow: async () => ({
          chain: [input],
          finalUrl: 'https://evil-login.xyz/',
        }),
        age: async () => undefined,
        usom: async () => ({ checked: true, listed: false, entries: [] }),
        landing: landingStub,
        cert: async () => undefined,
        domainAgeLookup: false,
      },
    );

    const finding = report.urls.find((f) => f.input === input);
    expect(finding).toBeDefined();
    expect(finding?.finalUrl).toBe('https://evil-login.xyz/');

    // Hedef sayfa final URL üzerinden incelenir (girdiye göre değil).
    expect(landingCalls).toEqual(['https://evil-login.xyz/']);

    // Şifre alanı sinyali üretilir ve kullanıcıya görünür.
    expect(finding?.signals.some((s) => s.id === 'page.password_field')).toBe(true);

    // allDomainsOfficial false: risk puanı resmi alan adı dengesiyle yarılanmaz;
    // girdi resmi olsa da final URL resmi olmadığı için bant "low"un üzerinde kalır.
    expect(finding?.signals.some((s) => s.id === 'domain.official')).toBe(true);
    expect(report.band).not.toBe('low');
    expect(report.riskScore).toBeGreaterThanOrEqual(30);
  });
});
