// Kullanıcı bildirimleri (#29, #35, #36) ve aynı incelemede bulunan açıklar (0.2.9).
// Her gevşetmenin yanında aynı boşluktan geçmeye çalışan saldırı vardır. Gerçek
// iletilerin metni paylaşılmadı; örnekler aynı kuralları tetikleyecek biçimde yazıldı.
import { describe, expect, it } from 'vitest';
import { analyzeMail, anchorMismatch } from '@/extension/src/engine';
import { DEFAULT_SETTINGS } from '@/extension/src/settings';
import { matchAdvanceFee, matchSafeAccount } from '@/lib/analyzers/financeFraud';
import { foldForMatch } from '@/lib/analyzers/textSpans';
import { analyzeUrl, isOfficialDomain } from '@/lib/analyzers/url';

type Link = string | [text: string, href: string];
const run = (from: string, subject: string, body: string, links: Link[] = [], verified = false) =>
  analyzeMail(
    { from, subject, body, clientVerifiedSender: verified, links: links.map((l) => (Array.isArray(l) ? { text: l[0], href: l[1] } : { text: 'Aç', href: l })) },
    { ...DEFAULT_SETTINGS, usomLookup: false }
  );
const urlSignals = (host: string) => analyzeUrl(`https://${host}/`).signals.filter((s) => s.weight > 0).map((s) => s.id);
const IMITATION = ['domain.homoglyph', 'domain.typosquat', 'domain.brand_in_subdomain', 'domain.brand_keyword'];

describe('#36: cloud.microsoft iCloud taklidi değildir', () => {
  const FROM = 'THY A.O. İnsan Kaynakları <takeoff@mail.turkishairlines.com>';
  const BODY =
    'Türk Hava Yolları A.O. mülakat süreciniz için takvim seçimini yapmanızı rica ederiz. Seçim yapılmadığı takdirde sürecinizin sonlandırılacağını bilgilerinize sunarız.';
  const BOOKING = `https://outlook.cloud.microsoft/bookwithme/user/${'a'.repeat(90)}?anonymous&ep=plink`;

  it.each([false, true])('takvim daveti uyarı almaz, bağlantısı durdurulmaz (doğrulanmış: %s)', async (verified) => {
    const v = await run(FROM, 'Türk Hava Yolları A.O. Takvim Seçim Daveti', BODY, [['Takvim seçimi', BOOKING]], verified);
    expect(v.displayBand).toBe('low');
    expect(v.links[0].stop).toBe(false);
  });

  it.each(['cloud.microsoft', 'outlook.cloud.microsoft', 'teams.cloud.microsoft', 'cloud.com', 'cloud.dev'])('%s taklit sayılmaz', (host) => {
    expect(urlSignals(host).filter((id) => IMITATION.includes(id))).toEqual([]);
  });

  it('formu herkes açabildiği için forms.cloud.microsoft resmî sayılmaz', () => {
    expect(isOfficialDomain('cloud.microsoft', 'https://outlook.cloud.microsoft/mail')).toBe(true);
    expect(isOfficialDomain('cloud.microsoft', 'https://forms.cloud.microsoft/r/abc')).toBe(false);
    expect(analyzeUrl('https://forms.cloud.microsoft/r/abc').trustedPlatform).toBe('Microsoft Forms');
  });

  // Harf çiftiyle yapılan gerçek taklitler ve benzer görünen yabancı adresler.
  it.each([
    'arnazon.com', 'clenizbank.com', 'rnicrosoft.com', 'vvhatsapp.com', 'clhl.com', 'g00gle.com', 'paypa1.com', 'lcloud.com', 'ic1oud.com',
    'ptt1.com', 'cloud.microsoft.giris7.com', 'cloud-microsoft.com', 'outlook.cloud-microsoft7.com',
  ])('%s hâlâ yakalanır', (host) => {
    expect(urlSignals(host).filter((id) => IMITATION.includes(id))).not.toEqual([]);
  });
});

describe('#35: "göz atın" para isteği değildir', () => {
  const fold = (s: string) => foldForMatch(s);
  const REFUND = 'İptal ederseniz ödediğiniz tutar iade edilir. Girişten önce ev kurallarını okuyun.';

  it('Airbnb konaklama hatırlatması uyarı almaz', async () => {
    const body = `Beklemeden hazırlanın\u200c \u200c \u200c \u200c\nFiyat dökümü için temizlik ve ücretler bölümüne göz atın. ${REFUND}`;
    const links = ['https://www.airbnb.com.tr/account/trips', 'https://www.google.com/maps/search/?api=1&query=41.0,29.0'];
    for (const verified of [false, true]) {
      const v = await run('Airbnb <automated@airbnb.com>', 'Konaklamanız yaklaşıyor', body, links, verified);
      expect(v.displayBand).toBe('low');
      expect(v.links.some((l) => l.stop)).toBe(false);
    }
  });

  it.each([
    `Ek hizmet ve ücretler listesine göz atın. ${REFUND}`,
    `Yeni kargo ve ücretler sayfamıza göz atmanız yeterli. ${REFUND}`,
    `Hizmet bedeli ve ücretler için sözleşmeye imza atın. ${REFUND}`,
    `Kurs ücreti için bize mesaj atın. ${REFUND}`,
    `Vergiler ve ücretler ödeme adımında görünür, ürünü sepete atın. ${REFUND}`,
  ])('deyim ön ödeme sayılmaz: %s', (text) => {
    expect(matchAdvanceFee(fold(text))).toEqual([]);
  });

  it('"güvenli hesap" sayfasına göz atmak para taşımak değildir', () => {
    expect(matchSafeAccount(fold('Güvenli hesap önerilerimize göz atın.'))).toEqual([]);
  });

  it.each([
    `İadeniz hazır. Tutarın hesabınıza geçmesi için önce dosya masrafını bu IBAN'a atın.`,
    `Krediniz onaylandı. Paranız yatırılmadan önce işlem ücretini hesaba atmanız gerekiyor.`,
    `Kazancınız çekilmeye hazır, önce vergi ve ücretleri gönderin.`,
  ])('gerçek ön ödeme isteği yakalanır: %s', (text) => {
    expect(matchAdvanceFee(fold(text)).length).toBeGreaterThan(0);
  });
});

describe('#29: GitHub bildirimindeki yorum GitHub adına yazılmamıştır', () => {
  const BOT = '"cloudflare-workers-and-pages[bot]" <notifications@github.com>';
  const FOOTER = '\n—\nReply to this email directly, view it on GitHub, or unsubscribe.\nYou are receiving this because you are subscribed to this thread.';
  const OWN: Link[] = [
    ['view it on GitHub', 'https://github.com/ornek/proje/pull/12#issuecomment-1'],
    ['unsubscribe', 'https://github.com/notifications/unsubscribe-auth/ABC'],
  ];
  const mail = (body: string, links: Link[], verified = true, from = BOT) =>
    run(from, 'Re: [ornek/proje] Yeni özellik (PR #12)', `${body}${FOOTER}`, [...links, ...OWN], verified);
  const signal = (v: Awaited<ReturnType<typeof run>>, id: string) => v.report.signals.find((s) => s.id === id)?.weight ?? 0;

  it.each([
    'https://abc123.proje.pages.dev',
    'https://proje-git-main.vercel.app',
    'https://deploy-preview-1--proje.netlify.app',
    'https://blog.ornek7.dev/yazi',
  ])('yorumdaki dış bağlantı uyarı üretmez, hiçbir bağlantı durdurulmaz: %s', async (url) => {
    const v = await mail(`Deploy successful!\nPreview URL: ${url}`, [[url, `${url}/`]]);
    expect(v.displayBand).toBe('low');
    expect(v.links.filter((l) => l.stop)).toEqual([]);
  });

  it('şüpheli iletide de github.com bağlantısı durdurulmaz ve "resmi değil" denmez', async () => {
    const v = await mail('Hesabınız kapatılacak, şifrenizi girin.', ['https://hesap-merkezi7.com/a']);
    expect(v.displayBand).not.toBe('low');
    const own = v.links.filter((l) => l.domain === 'github.com');
    expect(own.length).toBe(2);
    expect(own.every((l) => !l.stop)).toBe(true);
    expect(v.links.find((l) => l.domain === 'hesap-merkezi7.com')?.stop).toBe(true);
  });

  it.each([
    ['GitHub sürüm dosyası', BOT, 'https://github.com/x/y/releases/download/v1/kurulum.zip'],
    ['Canva tasarımı', 'Canva <no-reply@canva.com>', 'https://www.canva.com/design/DAF-cekilis/view'],
  ])('şüpheli iletide platformda yayımlanan içerik muaf değildir: %s', async (_ad, from, href) => {
    const v = await run(from, 'Ödül', 'Tebrikler, hediye çeki kazandınız. 14,90 TL teslimat ücretini ödeyin ve kart bilgilerinizi girin.', [href], true);
    expect(v.displayBand).not.toBe('low');
    expect(v.links[0].stop).toBe(true);
  });

  it('başkasının iletisindeki github.com durdurulursa gerekçe doğrudur', async () => {
    const v = await run('Destek <a@ornek7.com>', 'Hesap', 'Hesabınız kapatılacak, şifrenizi hemen girin.', ['https://github.com/x/y']);
    const link = v.links[0];
    expect(link.stop).toBe(true);
    expect(link.reasons.join(' ')).toContain('GitHub');
    expect(link.reasons.join(' ')).not.toContain('resmi bir alan adına gitmiyor');
  });

  it.each([
    ['giriş istiyorsa', 'Deponuzda güvenlik açığı bulundu. Oturumunuzu doğrulayın.'],
    ['tehdit ediyorsa', 'Hesabınız kapatılacak.'],
    ['İngilizce giriş istiyorsa', 'Security alert: unusual access. Please sign in to verify your account.'],
  ])('yorum %s kurum iddiası sayılmaya devam eder', async (_ad, body) => {
    const v = await mail(body, ['https://github-scanner7.dev/a']);
    expect(signal(v, 'official_source.mismatch')).toBeGreaterThanOrEqual(0.3);
    expect(v.displayBand).not.toBe('low');
  });

  it('gönderen doğrulanmadıysa ve bağlantıların çoğu yabancıysa gevşetilmez', async () => {
    const v = await run(BOT, 'GitHub PR #12', 'Ayrıntılar burada.', ['https://hesap-merkezi7.com/a', 'https://hediye-merkezi8.com/a', OWN[0]]);
    expect(signal(v, 'official_source.mismatch')).toBeGreaterThanOrEqual(0.3);
  });
});

describe('açık 1: yorumda github.com yazıp tuzağa götürmek', () => {
  const TRAP: Link = ['https://github.com/login', 'https://gh-session-check7.com/a'];
  const OWN: Link = ['view it on GitHub', 'https://github.com/kurban/proje/issues/8'];

  it.each([false, true])('durdurulur ve takip servisi denmez (doğrulanmış: %s)', async (verified) => {
    const v = await run('saldirgan42 <notifications@github.com>', 'Re: [kurban/proje] Uyarı (#8)', 'Bir göz atar mısın: https://github.com/login', [TRAP, OWN], verified);
    const link = v.links.find((l) => l.domain === 'gh-session-check7.com');
    expect(link).toMatchObject({ risk: 'danger', stop: true, trustable: false });
    expect(link?.reasons.join(' ')).not.toContain('takip servisi');
    expect(v.displayBand).not.toBe('low');
  });

  it('tek bağlantı olsa da bilinen kurum bu yolu kullanamaz', async () => {
    const v = await run('Garanti BBVA <bilgi@garantibbva.com.tr>', 'Bilgi', 'Ayrıntılar', [['garantibbva.com.tr', 'https://izleme-servisi7.com/a']], true);
    expect(v.links[0].stop).toBe(true);
  });

  it('tanınmayan sitenin bildirimi de kendi adresine doğrudan bağlantı veriyorsa takip sayılmaz', async () => {
    const v = await run(
      'Forum <bildirim@ornekforum7.org>', 'Yeni yanıt', 'Yeni yanıt var.',
      [['ornekforum7.org/giris', 'https://hesap-merkezi7.com/a'], ['Konuyu aç', 'https://www.ornekforum7.org/konu/5']], true
    );
    expect(v.links[0].stop).toBe(true);
  });

  it('küçük gönderenin bütün bağlantıları ölçümden geçiyorsa yalnız işaretlenir', async () => {
    const v = await run(
      'Okul <a@ornekokul7.org>', 'Duyuru', 'Duyuru',
      [['ornekokul7.org', 'https://izleme-servisi7.com/a'], ['Program', 'https://izleme-servisi7.com/b'], ['Listeden çık', 'https://ornekokul7.org/unsubscribe?u=1']], true
    );
    expect(v.displayBand).toBe('low');
    expect(v.links[0]).toMatchObject({ risk: 'caution', stop: false });
    expect(v.links[0].reasons.join(' ')).toContain('bilinen bir takip servisi değil');
  });
});

describe('açık 2: "parola" ile "şifre" aynı sözcüktür', () => {
  const FORM = 'https://docs.google.com/forms/d/e/1FAIpQLSabc/viewform';
  const ask = async (text: string) => {
    const v = await run('İnsan Kaynakları <ik@firma-destek7.com>', 'Bordro', `Bordronuz hazır. ${text}`, [['Formu aç', FORM]]);
    return { band: v.displayBand, weight: v.report.signals.find((s) => s.id === 'sensitive.credentials')?.weight ?? 0, stop: v.links[0].stop };
  };
  // [şifre'li cümle, parola'lı cümle]
  const PAIRS: [string, string][] = [
    ['Kurumsal şifrenizle formu doldurun.', 'Kurumsal parolanızla formu doldurun.'],
    ['Kurumsal şifrenizle giriş yapın.', 'Kurumsal parolanızla giriş yapın.'],
    ['Kullanıcı adı ve şifrenizle anketi tamamlayın.', 'Kullanıcı adı ve parolanızla anketi tamamlayın.'],
    ['E-posta şifrenle oturum aç.', 'E-posta parolanla oturum aç.'],
    ['Şifrenizi forma yazın.', 'Parolanızı forma yazın.'],
    ['Şifrenize ihtiyacımız var, forma girin.', 'Parolanıza ihtiyacımız var, forma girin.'],
    ['Şifremizi güncelledik, siz de yeni şifreyi forma girin.', 'Parolamızı güncelledik, siz de yeni parolayı forma girin.'],
  ];
  it.each(PAIRS)('ikisi de yakalanır: %s', async (sifre, parola) => {
    const [a, b] = [await ask(sifre), await ask(parola)];
    expect(a).toMatchObject({ band: 'suspicious', stop: true });
    expect(b).toEqual(a);
  });

  it.each([
    'Parola politikamız güncellendi.',
    'Parolanızı kimseyle paylaşmayın.',
    'Hesabınıza yeni bir cihazdan, parolanızla giriş yapıldı.',
    'Kaydınızı tamamladınız. Parolanız değiştirildi.',
  ])('anma istek sayılmaz: %s', async (text) => {
    const v = await run('Ornekmagaza <bilgi@ornekmagaza7.com>', 'Bilgilendirme', text, ['https://www.ornekmagaza7.com/a'], true);
    expect(v.displayBand).toBe('low');
  });
});

describe('açık 4: aynı platformdaki başka site', () => {
  it.each([
    ['ali.github.io', 'https://veli.github.io/x'],
    ['banka.vercel.app', 'https://tuzak.vercel.app/x'],
    ['https://alpha.pages.dev/giris', 'https://beta.pages.dev/giris'],
  ])('%s yazıp %s adresine gitmek aldatmadır', async (text, href) => {
    expect(anchorMismatch({ text, href })).toMatchObject({ actual: new URL(href).hostname });
    const v = await run('Ali <ali@ornek7.com>', 'Proje', text, [[text, href]]);
    expect(v.links[0]).toMatchObject({ risk: 'danger', stop: true });
    expect(v.displayBand).not.toBe('low');
  });

  it.each([
    ['ali.github.io', 'https://ali.github.io/proje'],
    ['proje.pages.dev', 'https://abc123.proje.pages.dev/'],
    ['vercel.app', 'https://proje.vercel.app/'],
    ['www.trendyol.com', 'https://click.trendyol.com/x'],
    ['mail.google.com', 'https://accounts.google.com/x'],
  ])('%s → %s aynı sitedir', (text, href) => {
    expect(anchorMismatch({ text, href })).toBeNull();
  });
});
