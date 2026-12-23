// Yazım oyunları: benzer görünen yabancı harfler ve kelime içine konan noktalar
// kuralları atlatamamalı; aynı düzeltmeler sıradan metinde alarm üretmemeli.
import { describe, expect, it } from 'vitest';
import { analyzeMail } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';
import { extractEntities } from '@/lib/analyzers/extract';
import { latinizeLookalikes } from '@/lib/analyzers/homoglyph';
import { analyzeText } from '@/lib/analyzers/text';
import { findBrandsInText } from '@/lib/data/brands';

const ids = (text: string) => analyzeText(text).filter((s) => s.weight > 0).map((s) => s.id);
const ATTACK = 'Hesabınız askıya alındı. İnternet bankacılığı şifrenizi hemen girin.';
const cyrillic = (t: string) => t.replace(/a/g, 'а').replace(/e/g, 'е').replace(/o/g, 'о');

describe('benzer görünen harfler', () => {
  it('Kiril harfli metin, Latin yazımıyla aynı işaretleri üretir', () => {
    expect(ids(cyrillic(ATTACK))).toEqual(expect.arrayContaining(ids(ATTACK)));
    expect(ids(cyrillic(ATTACK))).toContain('text.lookalike_letters');
  });

  it('işaret orijinal metindeki yeri gösterir', () => {
    const text = cyrillic(ATTACK);
    for (const s of analyzeText(text)) {
      for (const span of s.spans ?? []) expect(text.slice(span.start, span.end)).toBe(span.text);
    }
  });

  it('kurum adı ve gönderen adı da tanınır', async () => {
    expect(findBrandsInText('Gаrаnti BBVА müşterisi').map((b) => b.name)).toEqual(
      findBrandsInText('Garanti BBVA müşterisi').map((b) => b.name)
    );
    const v = await analyzeMail(
      { from: 'Gаranti BBVA <bilgi@haber-merkezi7.com>', clientVerifiedSender: true, body: 'Belgeniz hazır.', links: [] },
      { ...DEFAULT_SETTINGS, usomLookup: false }
    );
    expect(v.report.band).not.toBe('low');
  });

  it.each(['Привет, как дела? Это обычное письмо.', 'Καλημέρα, τι κάνεις;', 'Kalınlık 25 μm, sıcaklık 40 °C', 'Rusçada "привет" merhaba demektir'])(
    'gerçek yabancı metin değiştirilmez ve işaretlenmez: %s',
    (text) => {
      expect(latinizeLookalikes(text).text).toBe(text);
      expect(ids(text)).not.toContain('text.lookalike_letters');
    }
  );
});

describe('kelime içine konan ayraçlar', () => {
  it.each([
    'Hesabınız a.skıya alındı. İnternet bankacılığı ş.ifrenizi hemen g.irin.',
    'Hesabınız ask*ıya alındı. İnternet bankacılığı şif_renizi hemen gi·rin.',
    'Hesabınız a.s.k.ı.y.a alındı. Bankacılık ş-i-f-r-e-n-i-z-i hemen girin.',
  ])('kural yine çalışır: %s', (text) => {
    expect(ids(text)).toEqual(expect.arrayContaining(['sensitive.credentials', 'lang.threat']));
  });

  it.each(['K.argo n.umaralı g.önderiniz ş.ubede', 'Paketiniz ulaştı.takip numarası 123', 'Toplantı bitti.herkese teşekkürler'])(
    'kelime parçası alan adı sanılmaz: %s',
    (text) => {
      expect(extractEntities(text).urls).toEqual([]);
    }
  );

  it.each(['ornek.com', 'x.com', 'garantibbva.com.tr', 'sahte-banka.xyz', 'bit.ly/abc', 't.me/kanal', "ornek.com'a girin", 'deneme.gov.tr'])(
    'gerçek alan adı hâlâ çıkarılır: %s',
    (text) => {
      expect(extractEntities(text).urls).toHaveLength(1);
    }
  );
});

describe('vergi iadesi bildirimi', () => {
  it.each(['Vergi iadeniz hesabınıza yatırılmıştır.', 'Kart aidatı iadeniz hesabınıza aktarıldı. İyi günler dileriz.'])(
    'tamamlanmış ödeme ödül vaadi sayılmaz: %s',
    (text) => {
      expect(ids(text)).not.toContain('lang.too_good');
    }
  );

  it.each([
    'Vergi iadeniz için bilgilerinizi girin.',
    'Vergi iadeniz yatırılmıştır, almak için tıklayın.',
    'Vergi iadeniz yatırılmıştır: http://gib-iade.xyz',
    'Vergi iadeniz hesabınıza yatırılacaktır.',
  ])('istek, bağlantı ya da vaat varsa sayılır: %s', (text) => {
    expect(ids(text)).toContain('lang.too_good');
  });
});
