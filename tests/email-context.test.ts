// E-posta bağlamı kalibrasyonu (lib/emailContext.ts). Meşru vakalar gerçek
// gelen kutusu bildirimlerinden (02.12.2026) kişisel veriler çıkarılarak
// sadeleştirildi. Kontrol vakaları: kalibrasyon gerçek oltalamayı gevşetmemeli.
import { describe, expect, it } from 'vitest';
import { analyzeMail } from '@/extension/src/engine';
import type { MailInput } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';
import { senderLooksLikeBrand } from '@/lib/emailContext';

const S = { ...DEFAULT_SETTINGS, usomLookup: false };
const run = (m: MailInput) => analyzeMail(m, S);
const ids = (v: Awaited<ReturnType<typeof run>>) =>
  v.report.signals.filter((s) => s.weight > 0).map((s) => s.id);

const mc = (path: string) => ({ href: `https://us.list-manage.com/${path}?e=1&c2id=2`, text: path });

describe('meşru e-postalar (gerçek bildirimler)', () => {
  it('eğitim bülteni: gövdedeki partner bankalar marka iddiası sayılmaz', async () => {
    const v = await run({
      from: 'Kariyer Platformu <hello@kariyerplatformu.io>',
      subject: 'Kapı yarın kilitleniyor',
      clientVerifiedSender: true,
      body:
        'View this email in your browser\nKAPI YARIN KİLİTLENİYOR ✦ SON KAYIT 3 ARALIK\n' +
        'Siber Güvenlik Okulu yılda yalnızca bir kez açılıyor ve kayıtlar yarın tamamlanıyor. ' +
        'Kapı kilitlendikten sonra bir sonraki dönem için bir yıl beklemen gerekecek.\n' +
        'Bu kapı herkese açık. Seçme ya da ön koşul yok, her deneyim seviyesine uygun.\n' +
        '48 saat canlı eğitim. Network’ten pentest’e, SOC’den siber güvenlikte yapay zekaya 4 haftalık program.\n' +
        'Şirket oturumları. Akbank, Garanti BBVA, Trendyol, Türk Telekom ve daha fazla sektörden yöneticilerle.\n' +
        'Kariyer hazırlığı. Türkiye İş Bankası ile mülakat simülasyonu.\n' +
        'Kapı kapanmadan gir\nMail listesinden çıkmak için tıklayın.',
      links: [
        { href: 'https://us8.campaign-archive.com/?e=1&u=2&id=3', text: 'View this email in your browser' },
        mc('giris'),
        mc('kapi'),
        { href: 'https://kariyerplatformu.us8.list-manage.com/unsubscribe?u=1', text: 'için' },
      ],
    });
    expect(ids(v)).not.toContain('official_source.mismatch');
    expect(v.report.band).toBe('low');
    expect(v.links.every((l) => l.risk !== 'danger')).toBe(true);
  });

  it('kariyer bülteni: konuda anılan kurum, doğrulanmış gönderende yüksek riske çıkmaz', async () => {
    const v = await run({
      from: 'Halkbank x Gençlik Platformu <newsletter@genclikplatformu.com>',
      subject: 'Halkbank Genç Yetenek Programı için son 2 gün!',
      clientVerifiedSender: true,
      body:
        'Halkbank Genç Yetenek Programı başvuruları için son 2 gün! Program boyunca mentorluk, ' +
        'kariyer atölyeleri ve staj fırsatları seni bekliyor. Başvurunu tamamlamayı unutma.',
      links: [{ href: 'https://click.mlsend.com/link/c/abc', text: 'Hemen başvur' }],
    });
    expect(v.report.band).not.toBe('high');
    expect(v.links.every((l) => l.risk !== 'danger')).toBe(true);
  });

  it('sosyal ağ daveti: "ücretsiz deneme" ve http bağlantısı alarm üretmez', async () => {
    const long = 'https://www.linkedin.com/comm/mynetwork/invite-accept/1/?' + 'trk=eml-x&'.repeat(60);
    const v = await run({
      from: 'LinkedIn <invitations@linkedin.com>',
      subject: 'Bağlantı davetiniz var',
      body:
        'Bir kişi sizi bağlantı olmaya davet etti. Kabul Et · Profili göster\n' +
        'Premium ile ağınızı daha hızlı genişletin. 1 aylık ücretsiz deneme. Dilediğiniz zaman iptal edebilirsiniz.',
      links: [
        { href: long, text: 'Kabul Et' },
        { href: 'http://www.linkedin.com/comm/premium/products/?x=1', text: '1 ay boyunca yeniden deneyin' },
      ],
    });
    expect(v.report.band).toBe('low');
  });

  it('kod platformu bildirimi: DNS kaydı adlarındaki "google" marka iddiası değildir', async () => {
    const v = await run({
      from: 'Proje Ekibi <notifications@github.com>',
      subject: 'Re: [ornek/proje] Altyapı hesapları (Issue #100)',
      clientVerifiedSender: true,
      body:
        'Cloudflare taşıma adımları. Alan adı Cloudflare Registrar’da kayıtlı; taşıma panelden yapılır.\n' +
        'DNS › Import and Export › Import ile BIND dosyası yüklenir.\n' +
        'MX, SPF, google._domainkey, _dmarc, google-site-verification ve demo kayıtları satır satır karşılaştırılır.\n' +
        'Alan adları bağlanır: Custom domains › Set up a domain ile www.ornek-proje.com eklenir.\n' +
        'Supabase ve Resend’in son tarihi değişmez: 6 Aralık.',
      links: [
        { href: 'https://github.com/ornek/proje/issues/100#issuecomment-1', text: '(ornek/proje#100)' },
        { href: 'http://www.ornek-proje.com', text: 'www.ornek-proje.com' },
        { href: 'https://github.com/notifications/unsubscribe-auth/x', text: 'unsubscribe' },
      ],
    });
    expect(ids(v)).not.toContain('official_source.mismatch');
    expect(v.report.band).toBe('low');
  });
});

describe('kontrol: gerçek oltalama gevşetilmez', () => {
  it('marka içeren benzer alan adından gelen banka taklidi yüksek kalır', async () => {
    expect(senderLooksLikeBrand('halkbank-guvenlik.xyz')).toBe(true);
    const v = await run({
      from: 'Halkbank <bilgi@halkbank-guvenlik.xyz>',
      subject: 'Hesabınız askıya alınacak',
      clientVerifiedSender: true,
      body: 'Sayın müşterimiz, hesabınız 24 saat içinde askıya alınacaktır. İnternet bankacılığı şifrenizi doğrulayın.',
      links: [{ href: 'https://halkbank-guvenlik.xyz/giris', text: 'Doğrula' }],
    });
    expect(v.report.band).toBe('high');
  });

  it('Gmail adresinden banka taklidi gevşetilmez', async () => {
    const v = await run({
      from: 'Ziraat Bankası Destek <ziraat.destek.birimi@gmail.com>',
      subject: 'Hesabınız kapatılacak',
      body: 'Ziraat Bankası hesabınız bugün kapatılacaktır. Şifrenizi ve SMS doğrulama kodunu girin.',
      links: [{ href: 'https://hesap-kapatma-iptal.xyz', text: 'Hemen doğrula' }],
    });
    expect(v.report.band).toBe('high');
    expect(ids(v)).toContain('official_source.mismatch');
  });

  it('bülten servisi üzerinden şifre isteyen banka taklidi en az şüpheli kalır', async () => {
    const v = await run({
      from: 'Garanti BBVA <bilgi@kampanya-duyuru.com>',
      subject: 'Garanti BBVA: hesabınızı doğrulayın',
      body: 'Garanti BBVA güvenlik birimi: hesabınızı doğrulamak için internet bankacılığı şifrenizi ve kart numaranızı girin.',
      links: [mc('dogrula')],
    });
    expect(v.report.band).not.toBe('low');
    expect(ids(v).some((id) => id.startsWith('sensitive.'))).toBe(true);
  });

  it('kalibrasyon puanı asla yükseltmez', async () => {
    const m: MailInput = {
      from: 'Duyuru <duyuru@ornek-kurum.com>',
      subject: 'Etkinlik',
      body: 'Son gün! Ücretsiz katılım için kayıt olun.',
      links: [{ href: 'https://ornek-kurum.com/kayit', text: 'Kayıt' }],
    };
    const calibrated = await run({ ...m, clientVerifiedSender: true });
    const plain = await run({ ...m, from: undefined });
    expect(calibrated.report.riskScore).toBeLessThanOrEqual(plain.report.riskScore);
  });
});
