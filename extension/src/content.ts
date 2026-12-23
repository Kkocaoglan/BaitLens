// İçerik betiği (Gmail / Outlook web): açılan e-postayı bulur, arka plana
// analiz ettirir, gövdenin üstüne sonuç bandı koyar ve riskli bağlantılara
// tıklanınca araya uyarı penceresi koyar. Sayfadaki hiçbir şeyi göndermez;
// e-posta içeriği yalnızca bu eklentinin hizmet çalışanına iletilir.
import { MAX_LINKS, clampBody, senderFromTexts } from './mail';
import type { LinkVerdict, MailInput } from './engine';
import type { AnalyzeResponse, ErrorResponse, Request } from './messages';
import { STYLES, renderFailure, renderVerdict } from './ui/render';

const SCAN_DEBOUNCE_MS = 500;
// Tarayıcı, tıklamadan birkaç saniye sonra yeni sekme açmayı engeller; bekleme bunun altında kalır.
const HOLD_CLICK_MS = 2500;

interface Adapter {
  name: string;
  bodies(): HTMLElement[];
  from(body: HTMLElement): string | undefined;
  subject(body: HTMLElement): string | undefined;
  /** Posta istemcisi gönderenin kimliğini doğruluyor mu? */
  verifiedSender(body: HTMLElement): boolean;
}

// Gmail, başlıktaki "Abonelikten çık" bağlantısını yalnızca kimliği doğrulanmış
// toplu göndericilere gösterir. Gövdedeki (e-posta içeriğindeki) bağlantılar sayılmaz.
const UNSUBSCRIBE_LABEL = /^(abonelikten çık|e-posta listesinden çık|aboneliği iptal et|unsubscribe)$/i;

const gmail: Adapter = {
  name: 'gmail',
  bodies: () => [...document.querySelectorAll<HTMLElement>('div.a3s')].filter(isVisible),
  from(body) {
    const msg = body.closest('.adn, .gs, [role="listitem"]');
    const sender = msg?.querySelector<HTMLElement>('span.gD[email], span[email].gD');
    if (!sender) return undefined;
    const email = sender.getAttribute('email') ?? '';
    const name = sender.getAttribute('name') ?? sender.textContent ?? '';
    return email ? `${name.trim()} <${email.trim()}>` : undefined;
  },
  subject: () => document.querySelector('h2.hP')?.textContent?.trim() || undefined,
  verifiedSender(body) {
    const msg = body.closest('.adn, .gs, [role="listitem"]');
    if (!msg) return false;
    for (const node of msg.querySelectorAll<HTMLElement>('span, a, div[role="link"]')) {
      if (node.closest('.a3s')) continue;
      if (UNSUBSCRIBE_LABEL.test((node.textContent ?? '').trim())) return true;
    }
    return false;
  },
};

const outlook: Adapter = {
  name: 'outlook',
  bodies: () =>
    [
      ...document.querySelectorAll<HTMLElement>(
        'div[role="document"], div[aria-label="Message body"], div[aria-label="İleti gövdesi"]'
      ),
    ].filter(isVisible),
  from: outlookSender,
  subject: () => undefined,
  verifiedSender: () => false,
};

// Outlook'un sınıf adları sürümden sürüme değişir. Bu yüzden gönderen, gövdeden
// yukarı çıkılıp bu iletiye ait başlıktaki "Ad <adres>" metninden bulunur.
function outlookSender(body: HTMLElement): string | undefined {
  for (let box = body.parentElement; box && box !== document.body; box = box.parentElement) {
    // Birden fazla ileti kapsanıyorsa başka bir iletinin göndereni alınabilir: dur.
    if (outlook.bodies().filter((b) => box.contains(b)).length > 1) return undefined;
    const texts: string[] = [];
    for (const node of box.querySelectorAll<HTMLElement>('span, div, button')) {
      if (body.contains(node) || node.contains(body)) continue;
      if (!(node.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
      if (node.closest(RECIPIENT_ROW)) continue;
      for (const value of [node.textContent, node.title, node.getAttribute('aria-label')]) {
        if (value && value.length < 300) texts.push(value);
      }
    }
    const sender = senderFromTexts(texts);
    if (sender) return sender;
  }
  return undefined;
}
const RECIPIENT_ROW = ['To', 'Kime', 'Cc', 'Bilgi']
  .map((label) => `[aria-label^="${label}:"], [aria-label^="${label} "]`)
  .join(', ');

const adapter: Adapter = location.hostname === 'mail.google.com' ? gmail : outlook;

// Görsel haritasındaki <area> da tıklanabilir bir bağlantıdır.
const LINK_SELECTOR = 'a[href], area[href]';
type LinkElement = HTMLAnchorElement | HTMLAreaElement;

const hasText = (node: HTMLElement): boolean => (node.innerText ?? '').trim().length > 0;

/** Okunabilir büyüklükte görsel; 1×1 izleme pikseli sayılmaz. */
const hasPicture = (node: HTMLElement): boolean =>
  [...node.querySelectorAll('img')].some((img) => !img.complete || (img.width > 40 && img.height > 20));

/** Yazısız ama görsel ya da bağlantı içeren e-posta da incelenir. */
function isVisible(node: HTMLElement): boolean {
  return (
    node.offsetParent !== null &&
    (hasText(node) || node.querySelector(LINK_SELECTOR) !== null || hasPicture(node))
  );
}

// --- durum ---
const banners = new WeakMap<HTMLElement, HTMLElement>();
// Her gövdenin kararları ayrı tutulur: aynı adres iki iletide farklı risk taşıyabilir.
let linkMaps = new WeakMap<HTMLElement, { links: Map<string, LinkVerdict>; partial: boolean }>();
// İncelenemeyen gövdeler: bant bunu yazar, tıklama önce sorulur.
const failed = new WeakSet<HTMLElement>();
let clickGuard = true;
let guardCaution = false;

function signatureOf(body: HTMLElement): string {
  const hrefs = [...body.querySelectorAll<LinkElement>(LINK_SELECTOR)].map((a) => a.href);
  return [body.innerText ?? '', ...hrefs].join('\n');
}

function altTextOf(node: HTMLElement): string {
  if (node instanceof HTMLAreaElement) return node.alt;
  return [...node.querySelectorAll('img')].map((img) => img.alt).join(' ');
}

function collect(body: HTMLElement): MailInput {
  const links = new Map<string, MailInput['links'][number]>();
  const hrefs = new Set<string>();
  let linksTruncated = false;
  for (const a of body.querySelectorAll<LinkElement>(LINK_SELECTOR)) {
    if (!/^https?:/i.test(a.href)) continue;
    if (!hrefs.has(a.href) && hrefs.size >= MAX_LINKS) {
      linksTruncated = true;
      continue;
    }
    hrefs.add(a.href);
    const text = (a.innerText || a.textContent || altTextOf(a)).trim().slice(0, 300);
    if (links.size < MAX_LINKS * 5) links.set(`${a.href}\n${text}`, { href: a.href, text });
    else linksTruncated = true;
  }
  const from = adapter.from(body);
  const imageOnly = !hasText(body) && hasPicture(body);
  const { body: text, truncated } = clampBody(imageOnly ? altTextOf(body) : (body.innerText ?? ''));
  return {
    from,
    senderUnreadable: !from,
    bodyTruncated: truncated,
    imageOnly,
    linksTruncated,
    subject: adapter.subject(body),
    clientVerifiedSender: adapter.verifiedSender(body),
    body: text,
    links: [...links.values()],
  };
}

/** Eklenti yenilendiyse bu sekme yenilenene kadar arka plana ulaşılamaz. */
const connected = (): boolean => Boolean(chrome.runtime?.id);

async function send<T>(req: Request): Promise<T | undefined> {
  try {
    return (await chrome.runtime.sendMessage(req)) as T;
  } catch {
    // Eklenti güncellendi/yeniden yüklendi: bu sekme yenilenene kadar sessiz kal.
    return undefined;
  }
}

function mountBanner(body: HTMLElement, content: HTMLElement): void {
  let host = banners.get(body);
  if (!host || !host.isConnected) {
    host = document.createElement('div');
    host.dataset.baitlensBanner = '1';
    host.attachShadow({ mode: 'open' });
    body.parentElement?.insertBefore(host, body);
    banners.set(body, host);
  }
  const root = host.shadowRoot as ShadowRoot;
  root.replaceChildren();
  const style = document.createElement('style');
  style.textContent = STYLES;
  root.append(style, content);
}

const TITLE_PREFIX = 'BaitLens: ';

function markLinks(body: HTMLElement, links: LinkVerdict[], partial: boolean): void {
  const byHref = new Map(links.map((l) => [l.href, l]));
  linkMaps.set(body, { links: byHref, partial });
  for (const a of body.querySelectorAll<LinkElement>(LINK_SELECTOR)) {
    const v = byHref.get(a.href);
    if (!v) continue;
    if (v.risk === 'none') {
      // Önceki taramanın işareti kalmasın.
      if (a.title.startsWith(TITLE_PREFIX)) {
        a.style.outline = '';
        a.title = '';
      }
      continue;
    }
    a.style.outline = `2px dashed ${v.risk === 'danger' ? '#b42318' : '#b54708'}`;
    a.style.outlineOffset = '2px';
    a.title = `${TITLE_PREFIX}${v.reasons[0] ?? 'Bu bağlantı dikkat gerektiriyor'}`;
  }
}

// Gövde başına son tarama. `local`, ağ beklenmeden üretilen ilk sonuç gelince çözülür.
let scans = new WeakMap<HTMLElement, { sig: string; local: Promise<void> }>();

/** Gövdeyi tarar; dönen söz ilk (yerel) sonuç uygulanınca çözülür. */
function scanBody(body: HTMLElement): Promise<void> {
  const sig = signatureOf(body);
  const known = scans.get(body);
  if (known?.sig === sig) return known.local;

  const mail = collect(body);
  const isCurrent = () => scans.get(body)?.sig === sig;
  const local = send<AnalyzeResponse | ErrorResponse>({ type: 'analyze-mail', mail, localOnly: true }).then(
    async (res) => {
      if (!isCurrent()) return;
      applyResult(body, mail, res, true);
      // USOM ya da yapay zekâ açıksa sonuç arkadan güncellenir; koruma onları beklemez.
      if (!res?.ok || !res.pending) return;
      void send<AnalyzeResponse | ErrorResponse>({ type: 'analyze-mail', mail }).then((full) => {
        if (isCurrent()) applyResult(body, mail, full, false);
      });
    }
  );
  scans.set(body, { sig, local });
  body.dataset.baitlensScanned = '1';
  return local;
}

function applyResult(
  body: HTMLElement,
  mail: MailInput,
  res: AnalyzeResponse | ErrorResponse | undefined,
  first: boolean
): void {
  if (!res?.ok) {
    // Yerel sonuç varken yalnız ek kontroller başarısızsa o sonuç geçerli kalır.
    if (!first || !connected()) return;
    failed.add(body);
    linkMaps.delete(body);
    mountBanner(body, renderFailure());
    return;
  }
  failed.delete(body);
  clickGuard = res.clickGuard;
  guardCaution = res.guardCaution;
  markLinks(body, res.links, Boolean(mail.linksTruncated));
  mountBanner(
    body,
    renderVerdict(res.view, {
      compactLow: res.compactLow,
      onOpenSettings: () => void send({ type: 'open-options' }),
    })
  );
}

let timer: ReturnType<typeof setTimeout> | undefined;
function scheduleScan(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    for (const body of adapter.bodies()) void scanBody(body);
  }, SCAN_DEBOUNCE_MS);
}

new MutationObserver((records) => {
  // Kendi bandımızdaki değişiklikler yeni tarama tetiklemesin.
  const relevant = records.some(
    (r) => !(r.target instanceof HTMLElement && r.target.closest('[data-baitlens-banner]'))
  );
  if (relevant) scheduleScan();
}).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
scheduleScan();

chrome.storage.onChanged.addListener(() => {
  // Ayarlar değişti: tüm açık e-postaları yeniden değerlendir.
  scans = new WeakMap();
  linkMaps = new WeakMap();
  scheduleScan();
});

// --- tıklama koruması ---
function showGuard(v: LinkVerdict): void {
  const host = document.createElement('div');
  host.dataset.baitlensBanner = '1';
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `${STYLES}
  .ov { position: fixed; inset: 0; background: rgba(16,32,42,.45); z-index: 2147483647;
    display: flex; align-items: center; justify-content: center; font: 14px/1.5 system-ui, sans-serif; }
  .dlg { background: #fff; color: #10202a; max-width: 520px; width: calc(100% - 32px); border-radius: 10px;
    padding: 18px 20px; box-shadow: 0 10px 40px rgba(0,0,0,.25); border-top: 5px solid ${v.risk === 'danger' ? '#b42318' : '#b54708'}; }
  .dlg h2 { font-size: 16px; margin: 0 0 6px; }
  .dlg p { margin: 6px 0; }
  .dlg ul { margin: 8px 0; padding-left: 18px; }
  .dlg .to { font: 12px/1.4 ui-monospace, Consolas, monospace; word-break: break-all; background: #f2f5f7; padding: 6px 8px; border-radius: 6px; }
  .row { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; margin-top: 14px; }
  .row button { font: inherit; font-size: 13px; border-radius: 6px; padding: 6px 12px; cursor: pointer; border: 1px solid #c4ced4; background: #fff; color: #10202a; }
  .row .primary { background: #0f5257; border-color: #0f5257; color: #fff; }
  .row button:focus-visible { outline: 2px solid #0f5257; outline-offset: 2px; }`;
  const ov = document.createElement('div');
  ov.className = 'ov';
  const dlg = document.createElement('div');
  dlg.className = 'dlg';
  dlg.setAttribute('role', 'alertdialog');
  dlg.setAttribute('aria-modal', 'true');
  dlg.setAttribute('aria-labelledby', 'bl-t');

  const h = document.createElement('h2');
  h.id = 'bl-t';
  h.textContent =
    v.risk === 'danger' ? 'Bu bağlantı riskli görünüyor' : 'Bu bağlantı dikkat gerektiriyor';
  const p = document.createElement('p');
  p.textContent = 'BaitLens açmadan önce durdurdu. Gerekçeler:';
  const ul = document.createElement('ul');
  for (const r of v.reasons) {
    const li = document.createElement('li');
    li.textContent = r;
    ul.append(li);
  }
  const to = document.createElement('div');
  to.className = 'to';
  to.textContent = v.target;
  const note = document.createElement('p');
  note.textContent =
    'Bu bir uyarıdır, kesin hüküm değildir. Emin değilseniz kurumun adresini kendiniz yazarak resmi siteye gidin.';

  const row = document.createElement('div');
  row.className = 'row';
  const back = document.createElement('button');
  back.className = 'primary';
  back.textContent = 'Geri dön';
  const trust = document.createElement('button');
  trust.textContent = `${v.domain} alan adına güveniyorum`;
  const open = document.createElement('button');
  open.textContent = 'Riski anlıyorum, aç';
  row.append(open, trust, back);

  const close = () => {
    host.remove();
    document.removeEventListener('keydown', onKey, true);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };
  back.addEventListener('click', close);
  open.addEventListener('click', () => {
    close();
    window.open(v.target, '_blank', 'noopener,noreferrer');
  });
  trust.addEventListener('click', async () => {
    await send({ type: 'trust-domain', domain: v.domain });
    close();
    window.open(v.target, '_blank', 'noopener,noreferrer');
  });
  // USOM kaydı veya bağlantı metni aldatmacasında "güveniyorum" seçeneği sunulmaz.
  if (v.trusted || !v.trustable) {
    trust.remove();
  }
  ov.addEventListener('click', (e) => {
    if (e.target === ov) close();
  });
  document.addEventListener('keydown', onKey, true);

  dlg.append(h, p, ul, to, note, row);
  ov.append(dlg);
  root.append(style, ov);
  document.body.append(host);
  back.focus();
}

function unscannedLink(href: string, reason: string): LinkVerdict {
  return {
    href,
    target: href,
    domain: '',
    risk: 'caution',
    stop: true,
    reasons: [reason],
    trusted: false,
    trustable: false,
  };
}

function guard(e: MouseEvent): void {
  if (!clickGuard) return;
  if (e.type === 'auxclick' && e.button !== 1) return;
  const a = (e.target as Element | null)?.closest?.(LINK_SELECTOR) as LinkElement | null;
  if (!a || !/^https?:/i.test(a.href)) return;
  const body = adapter.bodies().find((b) => b.contains(a));
  if (!body) return;
  const scan = linkMaps.get(body);
  if (!scan || (!scan.links.has(a.href) && !scan.partial)) {
    // Eklenti yenilendiyse inceleme yapılamaz; posta kutusu çalışmaya devam etsin.
    if (!connected()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    void holdClick(body, a.href);
    return;
  }
  const v = blockingVerdict(body, a.href);
  if (!v) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  showGuard(v);
}

/** Tıklamayı durduracak karar; yoksa undefined. */
function blockingVerdict(body: HTMLElement, href: string): LinkVerdict | undefined {
  const scan = linkMaps.get(body);
  if (!scan) return undefined;
  const v = scan.links.get(href);
  if (!v) {
    return unscannedLink(
      href,
      scan.partial
        ? 'Bu e-postada çok fazla bağlantı var; bu bağlantı incelenmedi.'
        : 'Bu bağlantı e-posta incelendikten sonra değişti; incelenmedi.'
    );
  }
  // Durdurulmayan "dikkat" yalnız işaretlenir; tooltip gerekçeyi gösterir.
  return v.stop || (v.risk === 'caution' && guardCaution) ? v : undefined;
}

/** İnceleme bitmeden tıklandı: yerel sonuç beklenir, sonra uyarılır ya da açılır. */
async function holdClick(body: HTMLElement, href: string): Promise<void> {
  if (failed.has(body)) scans.delete(body); // başarısız inceleme yeniden denenir
  await Promise.race([scanBody(body), new Promise((r) => setTimeout(r, HOLD_CLICK_MS))]);
  const v = linkMaps.has(body)
    ? blockingVerdict(body, href)
    : unscannedLink(
        href,
        failed.has(body)
          ? 'E-posta incelenemedi; bu bağlantı kontrol edilmedi.'
          : 'İnceleme henüz bitmedi; bu bağlantı kontrol edilmedi.'
      );
  if (v && clickGuard) showGuard(v);
  else window.open(href, '_blank', 'noopener,noreferrer');
}

document.addEventListener('click', guard, true);
document.addEventListener('auxclick', guard, true);
