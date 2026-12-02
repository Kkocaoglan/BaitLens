// tests/round4.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { checkUrlSafety } from '@/lib/analyzers/redirect';
import { classifyQrPayload, maskWifiPassword } from '@/lib/analyzers/qr';
import type { UsomResult } from '@/lib/types';
import { analyze } from '@/lib/pipeline';

vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(),
}));

import { lookup } from 'node:dns/promises';

const lookupMock = vi.mocked(lookup);

describe('maskWifiPassword', () => {
  it('masks only the P field and keeps every other byte intact', () => {
    const raw = 'WIFI:T:WPA;S:Ucretsiz_Kafe;P:CokGizliSifre99;;';
    const masked = maskWifiPassword(raw);
    expect(masked).toBe('WIFI:T:WPA;S:Ucretsiz_Kafe;P:****;;');
    expect(masked).not.toContain('CokGizliSifre99');
  });

  it('handles escaped characters inside the password without leaking them', () => {
    const raw = 'WIFI:T:WPA;S:Kafe\\;Bahce;P:gu\\;zli\\;sifre;;';
    const masked = maskWifiPassword(raw);
    expect(masked).toBe('WIFI:T:WPA;S:Kafe\\;Bahce;P:****;;');
    expect(masked).not.toContain('gu');
  });

  it('leaves lowercase wifi: payloads and non-wifi payloads untouched', () => {
    expect(maskWifiPassword('wifi:S:ag;P:sifre;;')).toBe('wifi:S:ag;P:****;;');
    expect(maskWifiPassword('https://ornek.com')).toBe('https://ornek.com');
    expect(maskWifiPassword('merhaba dunya')).toBe('merhaba dunya');
  });

  it('produces a still-valid wifi payload after masking', () => {
    const masked = maskWifiPassword('WIFI:T:WPA;S:Kafe;P:GerçekŞifre1;;');
    const info = classifyQrPayload(masked);
    expect(info.kind).toBe('wifi');
    expect(info.display).toContain('Kafe');
    expect(info.display).not.toContain('GerçekŞifre1');
    expect(info.warnings.join(' ')).toContain('şifre: ****');
  });
});

describe('checkUrlSafety', () => {
  beforeEach(() => {
    lookupMock.mockReset();
    lookupMock.mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as never);
  });

  it('rejects direct loopback and private IP targets', async () => {
    const loopback = await checkUrlSafety('http://127.0.0.1/admin');
    expect(loopback.ok).toBe(false);
    if (!loopback.ok) {
      expect(loopback.error).toBe('blocked_private_address');
    }

    const cgnat = await checkUrlSafety('http://100.64.0.10/');
    expect(cgnat.ok).toBe(false);
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it('rejects localhost-style hostnames and non-http(s) schemes without DNS', async () => {
    const localhost = await checkUrlSafety('http://localhost:8080/metadata');
    expect(localhost.ok).toBe(false);
    if (!localhost.ok) {
      expect(localhost.error).toBe('blocked_private_address');
    }

    const ftp = await checkUrlSafety('ftp://ornek.com/dosya');
    expect(ftp.ok).toBe(false);
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it('allows a public domain that resolves to a public address via DNS', async () => {
    const res = await checkUrlSafety('https://ornek.com/kampanya');
    expect(res).toEqual({ ok: true });
    expect(lookupMock).toHaveBeenCalledTimes(1);
    expect(lookupMock.mock.calls[0]?.[0]).toBe('ornek.com');
  });

  it('rejects a public-looking domain whose DNS resolves to a private address', async () => {
    lookupMock.mockResolvedValue([{ address: '192.168.1.10', family: 4 }] as never);
    const res = await checkUrlSafety('https://ic-ag-ornek.com/panel');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toBe('blocked_private_address');
    }
  });
});

describe('pipeline USOM matching per finding', () => {
  it('evaluates each URL with its own urlNoScheme when two URLs share one registrable domain', async () => {
    const usom = vi.fn(
      async (target: {
        hostname: string;
        registrableDomain: string;
        urlNoScheme: string;
      }): Promise<UsomResult> => {
        if (target.urlNoScheme === 'ornek.com/uyelik') {
          return {
            checked: true,
            listed: true,
            entries: [
              {
                url: 'ornek.com/uyelik',
                type: 'url',
                desc: 'PH',
                descTitle: 'Oltalama',
                source: 'USOM',
                date: '2026-11-29 10:00:00',
                criticality: 2,
              },
            ],
          };
        }
        return { checked: true, listed: false, entries: [] };
      }
    );

    const report = await analyze(
      {
        text: 'Uyeliginizi yenilemek icin https://ornek.com/uyelik , kampanya icin https://ornek.com/kampanya ziyaret edin.',
        options: { aiEnabled: false, followRedirects: false },
      },
      {
        usom,
        domainAgeLookup: false,
        cert: async () => undefined,
      }
    );

    // Her finding kendi urlNoScheme'i ile sorgulanır; önbellek sayesinde ağ
    // maliyeti artmaz ama eşleştirme URL bazında yapılır.
    expect(usom).toHaveBeenCalledTimes(2);
    const queriedUrls = usom.mock.calls.map((call) => call[0]?.urlNoScheme);
    expect(queriedUrls).toContain('ornek.com/uyelik');
    expect(queriedUrls).toContain('ornek.com/kampanya');

    const listedFinding = report.urls.find((f) => f.input.includes('ornek.com/uyelik'));
    const cleanFinding = report.urls.find((f) => f.input.includes('ornek.com/kampanya'));
    expect(listedFinding).toBeDefined();
    expect(cleanFinding).toBeDefined();

    expect(listedFinding?.usom?.listed).toBe(true);
    expect(listedFinding?.signals.some((s) => s.id === 'threat_intel.usom')).toBe(true);

    expect(cleanFinding?.usom?.listed).toBe(false);
    expect(cleanFinding?.signals.some((s) => s.id === 'threat_intel.usom')).toBe(false);
    expect(cleanFinding?.signals.some((s) => s.id === 'threat_intel.usom_clean')).toBe(true);
  });
});
