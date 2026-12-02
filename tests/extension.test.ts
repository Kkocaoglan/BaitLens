// Chrome eklentisinin saf çekirdeği: aynı motorun e-posta bağlamında
// kullanımı, bağlantı kararları, AI sağlayıcıları ve tarayıcı karşılıkları.
import { domainToASCII as nodeDomainToASCII, domainToUnicode as nodeDomainToUnicode } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runByokGemini } from '@/extension/src/ai/byokGemini';
import { toJsonSchema } from '@/extension/src/ai/chromeAi';
import type { AiProviderFn } from '@/extension/src/ai/types';
import {
  analyzeMail,
  anchorMismatch,
  composeText,
  unwrapLink,
} from '@/extension/src/engine';
import type { MailInput } from '@/extension/src/engine';
import { DEFAULT_SETTINGS, normalizeSettings } from '@/extension/src/settings';
import type { Settings } from '@/extension/src/settings';
import { domainToASCII, domainToUnicode, punycodeDecode } from '@/extension/src/shims/node-url';
import { isIP } from '@/extension/src/shims/node-unavailable';
import { RESPONSE_SCHEMA } from '@/lib/ai/shared';
import { classifyAiFailure } from '@/lib/aiFailure';

// Testler ağa çıkmaz: USOM kapalı ve sahte.
const OFFLINE: Settings = { ...DEFAULT_SETTINGS, usomLookup: false };
const noUsom = async () => ({ checked: false, listed: false, entries: [] });

const PHISH: MailInput = {
  from: 'Garanti BBVA Güvenlik <guvenlik@garanti-destek.xyz>',
  subject: 'Hesabınız askıya alınacaktır',
  body:
    'Sayın müşterimiz, hesabınız güvenlik nedeniyle 24 saat içinde askıya alınacaktır. ' +
    'Hemen doğrulayın: www.garantibbva.com.tr İnternet bankacılığı şifrenizi ve SMS doğrulama kodunu girin.',
  links: [
    { href: 'https://garantibbva-guvenlik.com.tr-giris.xyz/login', text: 'www.garantibbva.com.tr' },
  ],
};

const BENIGN: MailInput = {
  from: 'e-Devlet Kapısı <bilgilendirme@turkiye.gov.tr>',
  subject: 'Toplantı notları',
  body: 'Merhaba, yarınki toplantının gündemini ekte bulabilirsiniz. Detaylar: https://www.turkiye.gov.tr',
  links: [{ href: 'https://www.turkiye.gov.tr', text: 'https://www.turkiye.gov.tr' }],
};

describe('unwrapLink', () => {
  it('Gmail yönlendirmesini açar', () => {
    expect(
      unwrapLink('https://www.google.com/url?q=https://example.xyz/a?b%3D1&sa=D&source=editors')
    ).toBe('https://example.xyz/a?b=1');
  });
  it('Outlook Safe Links sarmalayıcısını açar', () => {
    expect(
      unwrapLink(
        'https://eur01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fevil.example%2Fx&data=abc'
      )
    ).toBe('https://evil.example/x');
  });
  it('normal bağlantıyı olduğu gibi bırakır', () => {
    expect(unwrapLink('https://www.turkiye.gov.tr/')).toBe('https://www.turkiye.gov.tr/');
  });
});

describe('anchorMismatch', () => {
  it('görünen alan adı ile hedef farklıysa yakalar', () => {
    expect(anchorMismatch(PHISH.links[0])).toEqual({
      shown: 'garantibbva.com.tr',
      actual: 'tr-giris.xyz',
    });
  });
  it('aynı kayıtlı alan adında uyarmaz', () => {
    expect(
      anchorMismatch({ href: 'https://click.trendyol.com/x', text: 'www.trendyol.com' })
    ).toBeNull();
  });
  it('alan adı olmayan metinde uyarmaz', () => {
    expect(anchorMismatch({ href: 'https://evil.xyz', text: 'Buraya tıklayın' })).toBeNull();
  });
});

describe('composeText', () => {
  it('başlık satırlarını ve gövdede görünmeyen hedefleri ekler', () => {
    const text = composeText(PHISH);
    expect(text.startsWith('Kimden: Garanti BBVA Güvenlik <guvenlik@garanti-destek.xyz>')).toBe(true);
    expect(text).toContain('Bağlantılar:\nhttps://garantibbva-guvenlik.com.tr-giris.xyz/login');
  });
});

describe('analyzeMail', () => {
  it('banka taklidi e-postada yüksek risk ve tehlikeli bağlantı üretir', async () => {
    const v = await analyzeMail(PHISH, OFFLINE, { usom: noUsom });
    expect(v.report.band).toBe('high');
    expect(v.displayBand).toBe('high');
    expect(v.links).toHaveLength(1);
    expect(v.links[0].risk).toBe('danger');
    expect(v.links[0].trustable).toBe(false);
    expect(v.links[0].reasons.some((r) => r.includes('gerçekte'))).toBe(true);
    expect(v.extraSignals.map((s) => s.id)).toContain('link.text_mismatch');
    expect(v.report.ai.used).toBe(false);
  });

  it('resmi alan adına giden sıradan e-postada bağlantıyı durdurmaz', async () => {
    const v = await analyzeMail(BENIGN, OFFLINE, { usom: noUsom });
    expect(v.report.band).toBe('low');
    expect(v.links[0].risk).toBe('none');
  });

  it('bülten takip bağlantısını "dikkat" seviyesinde tutar ve güvenilebilir sayar', async () => {
    const v = await analyzeMail(
      {
        body: 'Haftanın fırsatları sizi bekliyor.',
        links: [
          { href: 'https://example.us1.list-manage.com/track/click?u=1', text: 'www.trendyol.com' },
        ],
      },
      OFFLINE,
      { usom: noUsom }
    );
    expect(v.links[0].risk).toBe('caution');
    expect(v.links[0].trustable).toBe(true);
    expect(v.extraSignals).toHaveLength(0);
  });

  it('güvenilen alan adında "dikkat" uyarısını kaldırır ama aldatmacada kaldırmaz', async () => {
    const tracking: MailInput = {
      body: 'Bülten',
      links: [{ href: 'https://x.list-manage.com/track/click?u=1', text: 'www.trendyol.com' }],
    };
    const trusted = { ...OFFLINE, trustedDomains: ['list-manage.com', 'tr-giris.xyz'] };
    expect((await analyzeMail(tracking, trusted, { usom: noUsom })).links[0].risk).toBe('none');
    expect((await analyzeMail(PHISH, trusted, { usom: noUsom })).links[0].risk).toBe('danger');
  });

  it('USOM kaydını bağlantı kararına taşır', async () => {
    const listed = async () => ({
      checked: true,
      listed: true,
      entries: [
        {
          url: 'kargo-takip-ode.xyz',
          type: 'domain' as const,
          desc: 'PH',
          descTitle: 'Oltalama',
          source: 'USOM',
          date: '2026-12-01',
          criticality: 1,
        },
      ],
    });
    const v = await analyzeMail(
      { body: 'Paketiniz bekliyor.', links: [{ href: 'https://kargo-takip-ode.xyz/p', text: 'Takip et' }] },
      { ...DEFAULT_SETTINGS, usomLookup: true },
      { usom: listed }
    );
    expect(v.links[0].risk).toBe('danger');
    expect(v.links[0].reasons[0]).toContain('USOM');
    expect(v.links[0].trustable).toBe(false);
  });

  it('AI sağlayıcısının alıntısı metinde yoksa sinyali atar (halüsinasyon filtresi)', async () => {
    const fakeAi: AiProviderFn = async () => ({
      model: 'fake',
      result: {
        ocrText: '',
        claimedBrand: 'Garanti BBVA',
        tactics: [
          { type: 'urgency', quote: '24 saat içinde askıya alınacaktır', explanation: 'Zaman baskısı', severity: 'high' },
          { type: 'threat', quote: 'bu cümle metinde hiç geçmiyor', explanation: 'uydurma', severity: 'high' },
        ],
        visualIssues: [],
        overallAssessment: '',
        recommendations: [],
      },
    });
    const v = await analyzeMail(PHISH, { ...OFFLINE, aiProvider: 'chrome' }, { usom: noUsom, ai: fakeAi });
    expect(v.report.ai.used).toBe(true);
    const aiIds = v.report.signals.filter((s) => s.source === 'ai').map((s) => s.id);
    expect(aiIds).toContain('ai.urgency');
    expect(aiIds).not.toContain('ai.threat');
  });

  it('AI kapalıyken sağlayıcı verilse bile çağrılmaz', async () => {
    let called = false;
    const ai: AiProviderFn = async () => {
      called = true;
      return { model: 'x', error: 'unavailable' };
    };
    await analyzeMail(BENIGN, OFFLINE, { usom: noUsom, ai });
    expect(called).toBe(false);
  });
});

describe('AI sağlayıcıları', () => {
  it('Gemini şemasını JSON Schema biçimine çevirir', () => {
    const s = toJsonSchema(RESPONSE_SCHEMA) as {
      type: string;
      properties: { tactics: { type: string; items: { type: string } } };
    };
    expect(s.type).toBe('object');
    expect(s.properties.tactics.type).toBe('array');
    expect(s.properties.tactics.items.type).toBe('object');
  });

  it('BYOK: anahtar yoksa istek atmaz', async () => {
    const res = await runByokGemini({ text: 'x', ruleContext: '' }, 1000, {
      apiKey: '',
      model: 'm',
      fetchFn: () => {
        throw new Error('çağrılmamalı');
      },
    });
    expect(classifyAiFailure(res.error)).toBe('no_key');
  });

  it('BYOK: 429 kota olarak sınıflanır, anahtar yanıta sızmaz', async () => {
    const res = await runByokGemini({ text: 'x', ruleContext: '' }, 1000, {
      apiKey: 'GIZLI-ANAHTAR',
      model: 'm',
      fetchFn: async () => new Response('{"error":"GIZLI-ANAHTAR quota"}', { status: 429 }),
    });
    expect(classifyAiFailure(res.error)).toBe('quota');
    expect(JSON.stringify(res)).not.toContain('GIZLI-ANAHTAR');
  });

  it('BYOK: geçerli yanıtı ayrıştırır ve anahtarı başlıkta gönderir (URL\'de değil)', async () => {
    let seenUrl = '';
    let seenKey = '';
    const res = await runByokGemini({ text: 'merhaba', ruleContext: '' }, 1000, {
      apiKey: 'K',
      model: 'gemini-test',
      fetchFn: async (url, init) => {
        seenUrl = String(url);
        seenKey = new Headers(init?.headers).get('x-goog-api-key') ?? '';
        const body = {
          ocrText: '',
          claimedBrand: '',
          tactics: [],
          visualIssues: [],
          overallAssessment: 'ok',
          recommendations: [],
        };
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] } }] }),
          { status: 200 }
        );
      },
    });
    expect(res.result?.overallAssessment).toBe('ok');
    expect(seenKey).toBe('K');
    expect(seenUrl).not.toContain('key=');
  });
});

describe('ayarlar', () => {
  it('bozuk depolama verisini güvenli varsayılanlara indirger', () => {
    const s = normalizeSettings({ aiProvider: 'kötü', trustedDomains: ['HTTPS://WWW.Ornek.com/yol', '', 5] });
    expect(s.aiProvider).toBe('off');
    expect(s.trustedDomains).toEqual(['ornek.com']);
    expect(s.usomLookup).toBe(true);
  });
});

describe('tarayıcı karşılıkları', () => {
  // Kiril 'а' (U+0430) içeren gerçek homoglif alan adının punycode biçimi Node'dan alınır.
  const cyrillic = nodeDomainToASCII('gаrantibbva.com.tr');
  it.each(['xn--mnchen-3ya.de', cyrillic, 'xn--80ak6aa92e.com', 'example.com'])(
    'domainToUnicode(%s) Node ile aynı',
    (d) => {
      expect(domainToUnicode(d)).toBe(nodeDomainToUnicode(d));
    }
  );
  it('punycode çözücü', () => {
    expect(punycodeDecode('mnchen-3ya')).toBe('münchen');
  });
  it('domainToASCII Unicode alan adını punycode yapar', () => {
    expect(domainToASCII('münchen.de')).toBe('xn--mnchen-3ya.de');
  });
  it('isIP', () => {
    expect(isIP('192.168.1.1')).toBe(4);
    expect(isIP('::1')).toBe(6);
    expect(isIP('example.com')).toBe(0);
  });
});
