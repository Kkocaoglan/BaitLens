// Gerçek kullanıcı bildirimi (02.12.2026): Gmail adresinden gönderilen bir
// etkinlik bülteni "Google taklidi" sanılıp 70/100 aldı. Marka ADINA konuşma
// iddiası olmayan geçişler (ücretsiz posta adresi, "Google Takvim'e ekle",
// "App Store ve Google Play'den indirin") resmi kaynak uyuşmazlığı üretmemeli;
// gerçek taklitler ise yakalanmaya devam etmeli.
import { describe, expect, it } from 'vitest';
import { analyzeMail } from '@/extension/src/engine';
import type { MailInput } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';
import { maskIncidentalBrandMentions } from '@/lib/analyzers/officialSource';
import { analyze } from '@/lib/pipeline';

const S = { ...DEFAULT_SETTINGS, usomLookup: false };
const EVENT_BODY =
  "Merhaba,\nModeratör eşliğinde konuğumuzun katıldığı Sektör Buluşmaları bugün gerçekleşecek!\n" +
  '26 Kasım, Perşembe 17.00-18.00, Zoom\nKayıt için tıklayın';
const link = [{ href: 'https://etkinlik-ornek.com/kayit', text: 'Kayıt için tıklayın' }];
const mismatchOf = async (mail: MailInput) =>
  (await analyzeMail(mail, S)).report.signals.some((s) => s.id === 'official_source.mismatch');

describe('marka adına konuşmayan geçişler', () => {
  it('maskeleme konumları korur', () => {
    const t = 'Yazın: kulup@gmail.com veya Google Takvim\'e ekleyin.';
    const m = maskIncidentalBrandMentions(t);
    expect(m).toHaveLength(t.length);
    expect(m).not.toMatch(/gmail|google/i);
    expect(m).toContain('kulup');
  });

  it('Gmail adresinden gönderilen bülten Google taklidi sayılmaz', async () => {
    const v = await analyzeMail({ from: 'Kariyer Kulübü <kariyerkulubu@gmail.com>', body: EVENT_BODY, links: link }, S);
    expect(v.report.band).toBe('low');
    expect(await mismatchOf({ from: 'Kariyer Kulübü <kariyerkulubu@gmail.com>', body: EVENT_BODY, links: link })).toBe(false);
  });

  it('"Google Takvim\'e ekle" ve mağaza alt bilgisi marka iddiası değildir', async () => {
    const body = `${EVENT_BODY}\nGoogle Takvim'e ekle\nUygulamamızı App Store ve Google Play'den indirebilirsiniz.`;
    expect(await mismatchOf({ from: 'Etkinlik <bilgi@etkinlik-ornek.com>', body, links: link })).toBe(false);
  });

  it('görünen adı Google olan Gmail adresi hâlâ yakalanır', async () => {
    const mail: MailInput = {
      from: 'Google Hesap Güvenliği <hesap.guvenlik.ekibi@gmail.com>',
      body: 'Google hesabınız 24 saat içinde kapatılacak. Şifrenizi doğrulayın: https://hesap-dogrula.xyz/login',
      links: [{ href: 'https://hesap-dogrula.xyz/login', text: 'Doğrula' }],
    };
    const v = await analyzeMail(mail, S);
    expect(await mismatchOf(mail)).toBe(true);
    expect(v.report.band).toBe('high');
  });

  it('tek başına "Google Play hesabınız" taklidi hâlâ yakalanır', async () => {
    const r = await analyze(
      {
        text: 'Google Play hesabınız askıya alındı. Ödeme bilgilerinizi güncelleyin: https://play-odeme-guncelle.xyz',
        options: { aiEnabled: false, followRedirects: false },
      },
      { domainAgeLookup: false, usomLookup: false, pageInspection: false, certLookup: false }
    );
    expect(r.signals.some((s) => s.id === 'official_source.mismatch')).toBe(true);
    expect(r.band).not.toBe('low');
  });
});
