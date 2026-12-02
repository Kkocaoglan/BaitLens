// İçerik betiği (Gmail / Outlook web): açılan e-postayı bulur, arka plana
// analiz ettirir, gövdenin üstüne sonuç bandı koyar ve riskli bağlantılara
// tıklanınca araya uyarı penceresi koyar. Sayfadaki hiçbir şeyi göndermez;
// e-posta içeriği yalnızca bu eklentinin hizmet çalışanına iletilir.
import type { LinkVerdict, MailInput } from './engine';
import type { AnalyzeResponse, ErrorResponse, Request } from './messages';
import { STYLES, renderVerdict } from './ui/render';

const MAX_BODY_CHARS = 20000;
const MAX_LINKS = 40;
const SCAN_DEBOUNCE_MS = 500;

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
  from: () => undefined,
  subject: () => undefined,
  verifiedSender: () => false,
};

const adapter: Adapter = location.hostname === 'mail.google.com' ? gmail : outlook;

function isVisible(node: HTMLElement): boolean {
  return node.offsetParent !== null && (node.innerText ?? '').trim().length > 0;
}

// --- durum ---
const signatures = new WeakMap<HTMLElement, string>();
const banners = new WeakMap<HTMLElement, HTMLElement>();
const linkMap = new Map<string, LinkVerdict>();
let clickGuard = true;
let guardCaution = false;

function signatureOf(body: HTMLElement): string {
  const text = body.innerText ?? '';
  return `${text.length}:${text.slice(0, 120)}:${body.querySelectorAll('a[href]').length}`;
}

function collect(body: HTMLElement): MailInput {
  const links = [...body.querySelectorAll<HTMLAnchorElement>('a[href]')]
    .filter((a) => /^https?:/i.test(a.href))
    .slice(0, MAX_LINKS)
    .map((a) => ({ href: a.href, text: (a.innerText || a.textContent || '').trim().slice(0, 200) }));
  return {
    from: adapter.from(body),
    subject: adapter.subject(body),
    clientVerifiedSender: adapter.verifiedSender(body),
    body: (body.innerText ?? '').slice(0, MAX_BODY_CHARS),
    links,
  };
}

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

function markLinks(body: HTMLElement, links: LinkVerdict[]): void {
  const byHref = new Map(links.map((l) => [l.href, l]));
  for (const a of body.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const v = byHref.get(a.href);
    if (!v) continue;
    linkMap.set(a.href, v);
    if (v.risk === 'none') continue;
    a.style.outline = `2px dashed ${v.risk === 'danger' ? '#b42318' : '#b54708'}`;
    a.style.outlineOffset = '2px';
    a.title = `BaitLens: ${v.reasons[0] ?? 'Bu bağlantı dikkat gerektiriyor'}`;
  }
}

async function scanBody(body: HTMLElement): Promise<void> {
  const sig = signatureOf(body);
  if (signatures.get(body) === sig) return;
  signatures.set(body, sig);
  body.dataset.baitlensScanned = '1';

  const res = await send<AnalyzeResponse | ErrorResponse>({ type: 'analyze-mail', mail: collect(body) });
  if (!res || !res.ok) return;
  clickGuard = res.clickGuard;
  guardCaution = res.guardCaution;
  markLinks(body, res.links);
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
}).observe(document.body, { childList: true, subtree: true });
scheduleScan();

chrome.storage.onChanged.addListener(() => {
  // Ayarlar değişti: tüm açık e-postaları yeniden değerlendir.
  for (const body of adapter.bodies()) signatures.delete(body);
  linkMap.clear();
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

function guard(e: MouseEvent): void {
  if (!clickGuard) return;
  if (e.type === 'auxclick' && e.button !== 1) return;
  const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
  if (!a || !a.closest('[data-baitlens-scanned]')) return;
  const v = linkMap.get(a.href);
  if (!v || v.risk === 'none') return;
  if (v.risk === 'caution' && !guardCaution) return; // yalnız işaretli; tooltip gerekçeyi gösterir
  e.preventDefault();
  e.stopImmediatePropagation();
  showGuard(v);
}

document.addEventListener('click', guard, true);
document.addEventListener('auxclick', guard, true);
