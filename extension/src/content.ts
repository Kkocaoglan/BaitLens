// İçerik betiği (Gmail / Outlook web): açılan e-postayı bulur, arka plana
// analiz ettirir, gövdenin üstüne sonuç bandı koyar ve riskli bağlantılara
// tıklanınca araya uyarı penceresi koyar. Sayfadaki hiçbir şeyi göndermez;
// e-posta içeriği yalnızca bu eklentinin hizmet çalışanına iletilir.
import { MAX_LINKS, clampBody, senderFromTexts } from './mail';
import type { LinkVerdict, MailInput } from './engine';
import type { AnalyzeResponse, ErrorResponse, Request } from './messages';
import { loadSettings } from './settings';
import { STYLES, renderCorner, renderFailure, renderMailResult } from './ui/render';

const SCAN_DEBOUNCE_MS = 500;
// Tarayıcı, tıklamadan birkaç saniye sonra yeni sekme açmayı engeller; bekleme bunun altında kalır.
const HOLD_CLICK_MS = 2500;
// Yerel sonuç temizse, USOM yanıtı için tıklama en çok bu kadar bekletilir.
const EXTRA_CHECK_MS = 1000;

interface Adapter {
  name: string;
  bodies(): HTMLElement[];
  /** Açık yazışmanın adresteki kimliği; liste görünümünde undefined. */
  openThread(): string | undefined;
  from(body: HTMLElement): string | undefined;
  subject(body: HTMLElement): string | undefined;
  /** Posta istemcisi gönderenin kimliğini doğruluyor mu? */
  verifiedSender(body: HTMLElement): boolean;
}

// Gmail, başlıktaki "Abonelikten çık" bağlantısını yalnızca kimliği doğrulanmış
// toplu göndericilere gösterir. Gövdedeki (e-posta içeriğindeki) bağlantılar sayılmaz.
const UNSUBSCRIBE_LABEL = /^(abonelikten çık|e-posta listesinden çık|aboneliği iptal et|unsubscribe)$/i;
// Başlıkta karşı tarafın yazdığı metinler de durur: gönderen ve alıcı adları, konu, ek adı.
// Adını "Unsubscribe" koyan biri doğrulanmış sayılmamalı.
const NAME_FIELD = '[email], [data-hovercard-id], .gD, .go, .g2, .hb, .gI';
const CLICKABLE = 'a, button, [role="link"], [role="button"], .Ca';

/** E-posta içeriğindeki sahte "ileti gövdesi" ayrı bir ileti sayılmaz. */
const outermost = (nodes: HTMLElement[]): HTMLElement[] =>
  nodes.filter((node) => !nodes.some((other) => other !== node && other.contains(node)));

const gmail: Adapter = {
  name: 'gmail',
  bodies: () => outermost([...document.querySelectorAll<HTMLElement>('div.a3s')]).filter(isVisible),
  openThread: () => /^#.*\/([A-Za-z0-9]{16,})$/.exec(location.hash)?.[1],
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
      if (!UNSUBSCRIBE_LABEL.test((node.textContent ?? '').trim())) continue;
      // Düğme başlıktadır; gövde ve altındaki ekler sayılmaz.
      if (body.contains(node) || !(node.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      if (node.closest(NAME_FIELD) || node.querySelector(NAME_FIELD)) continue;
      const button = node.closest(CLICKABLE);
      if (button && msg.contains(button) && !button.contains(body)) return true;
    }
    return false;
  },
};

const outlook: Adapter = {
  name: 'outlook',
  bodies: () =>
    outermost([
      ...document.querySelectorAll<HTMLElement>(
        'div[role="document"], div[aria-label="Message body"], div[aria-label="İleti gövdesi"]'
      ),
    ]).filter(isVisible),
  openThread: () => /\/id\/([^/?#]{16,})/.exec(location.pathname)?.[1],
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

// Görsel haritasındaki <area> ve SVG içindeki <a> (xlink:href dahil) da tıklanabilir.
const LINK_SELECTOR = 'a[*|href], area[href]';
type LinkElement = HTMLAnchorElement | HTMLAreaElement | SVGAElement;
const XLINK = 'http://www.w3.org/1999/xlink';
// Yazı yazılmayan alanlar; tarayıcının tanımadığı türler yazı alanıdır.
const NOT_TYPED = new Set(['hidden', 'submit', 'button', 'reset', 'image', 'radio', 'checkbox', 'range', 'color']);

const isWeb = (url: string): boolean => /^https?:/i.test(url);

function absolute(raw: string | null): string {
  if (!raw) return '';
  try {
    return new URL(raw, document.baseURI).href;
  } catch {
    return '';
  }
}

function linkUrl(node: LinkElement): string {
  if (node instanceof SVGElement) return absolute(node.getAttribute('href') ?? node.getAttributeNS(XLINK, 'href'));
  return node.href;
}

// Formda adı "action" ya da "closest" olan bir alan, formun aynı adlı özelliğini örter.
// Bu yüzden e-postadaki öğelere yöntemler doğrudan ilk kaynaktan uygulanır.
const attrOf = (node: Element, name: string): string | null => Element.prototype.getAttribute.call(node, name);
const closestOf = (node: Element, selector: string): Element | null => Element.prototype.closest.call(node, selector);

/** Formda yazı alanı var mı? Formun dışında durup ona bağlanan (form="…") alanlar da sayılır. */
function asksForText(form: HTMLFormElement): boolean {
  const controls = Reflect.get(HTMLFormElement.prototype, 'elements', form) as HTMLFormControlsCollection;
  return Array.from(controls).some(
    (c) => c instanceof HTMLTextAreaElement || (c instanceof HTMLInputElement && !NOT_TYPED.has(c.type))
  );
}

/** Formun gidebileceği adresler: kendi hedefi ve düğmelerdeki farklı hedefler. */
function formUrls(body: HTMLElement): string[] {
  return [
    ...[...body.querySelectorAll('form[action]')].map((form) => attrOf(form, 'action')),
    ...[...body.querySelectorAll('[formaction]')].map((button) => attrOf(button, 'formaction')),
  ].map(absolute).filter(isWeb);
}

const hasText = (node: HTMLElement): boolean => (node.innerText ?? '').trim().length > 0;

/** Okunabilir büyüklükte görsel; 1×1 izleme pikseli sayılmaz. */
const hasPicture = (node: HTMLElement): boolean =>
  [...node.querySelectorAll('img')].some((img) => !img.complete || (img.width > 40 && img.height > 20));

/** Yazısız ama görsel ya da bağlantı içeren e-posta da incelenir. */
function isVisible(node: HTMLElement): boolean {
  return (
    node.offsetParent !== null &&
    (hasText(node) || node.querySelector(`${LINK_SELECTOR}, form`) !== null || hasPicture(node))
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

function altTextOf(node: Element): string {
  if (node instanceof HTMLAreaElement) return node.alt;
  return [...node.querySelectorAll('img')].map((img) => img.alt).join(' ');
}

function collect(body: HTMLElement): MailInput {
  const links = new Map<string, MailInput['links'][number]>();
  const hrefs = new Set<string>();
  let linksTruncated = false;
  const add = (href: string, text: string): void => {
    if (!isWeb(href)) return;
    if (!hrefs.has(href) && hrefs.size >= MAX_LINKS) {
      linksTruncated = true;
      return;
    }
    hrefs.add(href);
    if (links.size < MAX_LINKS * 5) links.set(`${href}\n${text}`, { href, text });
    else linksTruncated = true;
  };
  for (const a of body.querySelectorAll<LinkElement>(LINK_SELECTOR)) {
    add(linkUrl(a), ((a as HTMLElement).innerText || a.textContent || altTextOf(a)).trim().slice(0, 300));
  }
  for (const href of formUrls(body)) add(href, '');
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

function unmountBanner(body: HTMLElement): void {
  banners.get(body)?.remove();
  banners.delete(body);
}

const TITLE_PREFIX = 'BaitLens: ';

/** Önceki taramanın işareti kalmasın. */
function unmark(a: LinkElement): void {
  if (!a.getAttribute('title')?.startsWith(TITLE_PREFIX)) return;
  a.style.outline = '';
  a.removeAttribute('title');
}

function markLinks(body: HTMLElement, links: LinkVerdict[], partial: boolean): void {
  const byHref = new Map(links.map((l) => [l.href, l]));
  linkMaps.set(body, { links: byHref, partial });
  for (const a of body.querySelectorAll<LinkElement>(LINK_SELECTOR)) {
    const v = byHref.get(linkUrl(a));
    if (!v) continue;
    if (v.risk === 'none') {
      unmark(a);
      continue;
    }
    a.style.outline = `2px dashed ${v.risk === 'danger' ? '#b42318' : '#b54708'}`;
    a.style.outlineOffset = '2px';
    a.setAttribute('title', `${TITLE_PREFIX}${v.reasons[0] ?? 'Bu bağlantı dikkat gerektiriyor'}`);
  }
}

// Gövde başına son tarama. `local`, ağ beklenmeden üretilen ilk sonuç gelince çözülür.
// `extra`, USOM ya da yapay zekâ yanıtı bekleniyorsa o yanıt uygulanınca çözülür.
let scans = new WeakMap<HTMLElement, { sig: string; local: Promise<void>; extra?: Promise<void> }>();

/** Gövdeyi tarar; dönen söz ilk (yerel) sonuç uygulanınca çözülür. */
function scanBody(body: HTMLElement): Promise<void> {
  // İmza, incelenen verinin tamamıdır: Gmail göndereni ya da konuyu geç yüklerse yeniden bakılır.
  const mail = collect(body);
  const sig = JSON.stringify(mail);
  const known = scans.get(body);
  if (known?.sig === sig) return known.local;
  // İçerik değişti: eski karar yenisi gelene kadar kullanılmaz.
  if (connected()) linkMaps.delete(body);

  // Aynı içerik ayar değişince yeniden taranır; geç gelen eski yanıt yenisini ezmesin.
  const scan: { sig: string; local: Promise<void>; extra?: Promise<void> } = { sig, local: Promise.resolve() };
  const isCurrent = () => scans.get(body) === scan;
  scan.local = send<AnalyzeResponse | ErrorResponse>({ type: 'analyze-mail', mail, localOnly: true }).then(
    async (res) => {
      if (!isCurrent()) return;
      applyResult(body, mail, res, true);
      // USOM ya da yapay zekâ açıksa sonuç arkadan güncellenir. Yerel uyarı onları beklemez;
      // temiz görünen bağlantıya bu arada tıklanırsa yanıt kısa süre beklenir (intercept).
      if (!res?.ok || !res.pending) return;
      scan.extra = send<AnalyzeResponse | ErrorResponse>({ type: 'analyze-mail', mail }).then((full) => {
        if (isCurrent()) applyResult(body, mail, full, false);
        scan.extra = undefined;
      });
    }
  );
  scans.set(body, scan);
  body.dataset.baitlensScanned = '1';
  return scan.local;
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
  const result = renderMailResult(res.view, {
    showLow: res.showLow,
    onOpenSettings: () => void send({ type: 'open-options' }),
  });
  if (result) mountBanner(body, result);
  else unmountBanner(body);
}

// --- köşe bildirimi ---
let corner: HTMLElement | undefined;
function showCorner(content: HTMLElement): void {
  hideCorner();
  corner = document.createElement('div');
  corner.dataset.baitlensCorner = '1';
  const root = corner.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = STYLES;
  root.append(style, content);
  document.body.append(corner);
}
function hideCorner(): void {
  corner?.remove();
  corner = undefined;
}

// Gmail ya da Outlook sayfa yapısını değiştirirse e-posta bulunamaz ve bant hiç çıkmaz.
// İşaret yokken de bant çıkmadığı için bu sessizlik fark edilmezdi: iki ayrı yazışma
// açılıp hiçbirinde ileti bulunamadıysa söylenir.
const BLIND_AFTER_MS = 8000;
const unread = new Set<string>();
let blindTimer: ReturnType<typeof setTimeout> | undefined;
let blindDismissed = false;
function watchForBlindness(found: boolean): void {
  if (found) {
    unread.clear();
    if (blindShown) hideCorner();
    blindShown = false;
    return;
  }
  const thread = adapter.openThread();
  if (!thread || unread.has(thread) || blindDismissed) return;
  if (blindTimer) clearTimeout(blindTimer);
  blindTimer = setTimeout(() => {
    if (!consented || adapter.openThread() !== thread || adapter.bodies().length > 0) return;
    unread.add(thread);
    if (unread.size < 2) return;
    blindShown = true;
    showCorner(
      renderCorner('BaitLens bu sayfayı okuyamıyor', 'Açtığınız e-postalar bulunamadı, yani incelenmiyor ve bağlantılar korunmuyor. Sayfayı yenileyin; sürerse posta sayfası değişmiş olabilir, eklentinin yeni sürümüne bakın.', [
        ['Kapat', () => { blindDismissed = true; hideCorner(); }],
        ['Sayfayı yenile', () => location.reload()],
      ])
    );
  }, BLIND_AFTER_MS);
}
let blindShown = false;

let timer: ReturnType<typeof setTimeout> | undefined;
function scheduleScan(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    if (!consented) return;
    const bodies = adapter.bodies();
    watchForBlindness(bodies.length > 0);
    for (const body of bodies) void scanBody(body);
  }, SCAN_DEBOUNCE_MS);
}

// Onay verilmeden sayfa izlenmez, e-posta okunmaz ve tıklamaya karışılmaz.
let consented = false;
const observer = new MutationObserver(scheduleScan);

async function applyConsent(): Promise<void> {
  const { consent } = await loadSettings();
  if (consent === 'granted') {
    if (!consented) hideCorner();
    consented = true;
    // Kendi bandımızın içi gölge ağaçtadır, buraya düşmez; e-postadaki benzeri ise izlenir.
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['href', 'action', 'formaction', 'email', 'name', 'alt'],
    });
    scheduleScan();
    return;
  }
  if (consented) {
    // Onay geri alındı: izleme durur, bantlar ve işaretler kalkar.
    observer.disconnect();
    for (const body of adapter.bodies()) {
      body.querySelectorAll<LinkElement>(LINK_SELECTOR).forEach(unmark);
      unmountBanner(body);
    }
  }
  consented = false;
  if (consent === 'unset') {
    showCorner(
      renderCorner('BaitLens henüz çalışmıyor', 'Açtığınız e-postaları inceleyebilmesi için onayınız gerekiyor.', [
        ['Şimdi değil', hideCorner],
        ['Bilgi ve onay', () => void send({ type: 'open-options' })],
      ])
    );
  } else hideCorner();
}
void applyConsent();

chrome.storage.onChanged.addListener(() => {
  // Ayarlar değişti: tüm açık e-postaları yeniden değerlendir.
  scans = new WeakMap();
  linkMaps = new WeakMap();
  void applyConsent();
});

// --- tıklama koruması ---
/**
 * Bağlantının posta istemcisinin denetiminden geçen adresi. Outlook'ta Safe Links zaten
 * href'tedir; Gmail kendi denetim adresini ayrı bir öznitelikte tutar. Uyarıdan "aç" denince
 * çıplak hedef açılsaydı, tam da riskli bağlantıda bu ikinci koruma atlanırdı.
 */
function checkedUrl(a: Element, href: string): string {
  const safe = attrOf(a, 'data-saferedirecturl');
  if (!safe?.startsWith('https://www.google.com/url?')) return href;
  // Öznitelik iletinin kendisinden gelmiş olabilir: yalnız aynı hedefe gidiyorsa kullanılır.
  const targets = new URL(safe).searchParams.getAll('q');
  return targets.length === 1 && absolute(targets[0]) === href ? safe : href;
}

/** `url`: "aç" denince açılacak adres. Pencerede gösterilen `v.target` çözülmüş hedeftir. */
function showGuard(v: LinkVerdict, url: string): void {
  const opener = document.activeElement;
  const host = document.createElement('div');
  host.dataset.baitlensBanner = '1';
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `${STYLES}
  .ov { position: fixed; inset: 0; background: rgba(16,32,42,.45); z-index: 2147483647;
    display: flex; align-items: center; justify-content: center; font: 14px/1.5 system-ui, sans-serif; }
  .dlg { box-sizing: border-box; max-height: calc(100vh - 32px); overflow-y: auto;
    background: #fff; color: #10202a; max-width: 520px; width: calc(100% - 32px); border-radius: 10px;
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
  dlg.setAttribute('aria-describedby', 'bl-d');

  const h = document.createElement('h2');
  h.id = 'bl-t';
  h.textContent =
    v.risk === 'danger' ? 'Bu bağlantı riskli görünüyor' : 'Bu bağlantı dikkat gerektiriyor';
  const p = document.createElement('p');
  p.textContent = 'BaitLens açmadan önce durdurdu. Gerekçeler:';
  const ul = document.createElement('ul');
  ul.id = 'bl-d';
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
    // Klavye kullanan kişi kaldığı bağlantıya döner.
    if (opener?.isConnected) (opener as HTMLElement).focus?.({ preventScroll: true });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      // Odak uyarının içinde döner; arkadaki e-postaya geçmez.
      e.preventDefault();
      e.stopPropagation();
      const buttons = [...row.querySelectorAll('button')];
      const at = buttons.indexOf(root.activeElement as HTMLButtonElement);
      const next = e.shiftKey ? (at <= 0 ? buttons.length - 1 : at - 1) : (at + 1) % buttons.length;
      buttons[next].focus();
    }
  };
  back.addEventListener('click', close);
  open.addEventListener('click', () => {
    close();
    window.open(url, '_blank', 'noopener,noreferrer');
  });
  trust.addEventListener('click', async () => {
    await send({ type: 'trust-domain', domain: v.domain });
    close();
    window.open(url, '_blank', 'noopener,noreferrer');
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
  if (e.type === 'auxclick' && e.button !== 1) return;
  if (!(e.target instanceof Element)) return;
  const a = closestOf(e.target, LINK_SELECTOR) as LinkElement | null;
  if (!a) return;
  const href = linkUrl(a);
  const url = checkedUrl(a, href);
  intercept(e, a, { href, url, go: () => window.open(url, '_blank', 'noopener,noreferrer') });
}

// Bekletildikten sonra gönderilmesine izin verilen form.
let released: Element | undefined;

/** E-postanın içindeki form da bir bağlantı gibi korunur. */
function guardSubmit(e: SubmitEvent): void {
  const form = e.target;
  if (!(form instanceof HTMLFormElement) || form === released) return;
  const button = e.submitter;
  const href = absolute((button && attrOf(button, 'formaction')) || attrOf(form, 'action'));
  intercept(e, form, {
    href,
    url: href,
    go: () => {
      released = form;
      try {
        HTMLFormElement.prototype.requestSubmit.call(form, button);
      } finally {
        released = undefined;
      }
    },
    always: asksForText(form)
      ? unscannedLink(href, 'E-postanın içindeki bu form, yazdıklarınızı bu adrese gönderir. Kurumlar bilgilerinizi e-posta içinden istemez.')
      : undefined,
    note: 'Devam ederseniz yalnız sayfa açılır; formdaki bilgiler gönderilmez.',
  });
}

interface Exit {
  href: string;
  /** Uyarıdan "aç" denince açılacak adres (posta istemcisinin denetimi korunur). */
  url: string;
  go: () => void;
  /** Adres temiz olsa da gösterilecek uyarı. */
  always?: LinkVerdict;
  /** Uyarıya eklenecek açıklama. */
  note?: string;
}

function warn(v: LinkVerdict, exit: Exit): void {
  showGuard(exit.note ? { ...v, reasons: [...v.reasons, exit.note] } : v, exit.url);
}

/** Gidiş riskliyse durdurur; inceleme bitmediyse bekletir. */
function intercept(e: Event, node: Element, exit: Exit): void {
  const { href } = exit;
  if (!consented || !clickGuard || !isWeb(href)) return;
  const body = adapter.bodies().find((b) => b.contains(node));
  if (!body) return;
  const scan = linkMaps.get(body);
  const changed = connected() && scans.get(body)?.sig !== JSON.stringify(collect(body));
  if (!scan || changed || (!scan.links.has(href) && !scan.partial)) {
    // Eklenti yenilendiyse inceleme yapılamaz; posta kutusu çalışmaya devam etsin.
    if (!connected()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    void hold(body, exit);
    return;
  }
  const v = blockingVerdict(body, href) ?? exit.always;
  if (!v) {
    // Yerel sonuç temiz, ama USOM henüz yanıtlamadı: kısa süre beklenir.
    if (!scans.get(body)?.extra || !connected()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    void hold(body, exit);
    return;
  }
  e.preventDefault();
  e.stopImmediatePropagation();
  warn(v, exit);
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
async function hold(body: HTMLElement, exit: Exit): Promise<void> {
  const { href } = exit;
  // Beklerken yeniden tıklanırsa ikinci sekme, uyarı ya da form gönderimi olmasın.
  const waiting = held.get(body) ?? new Set<string>();
  held.set(body, waiting);
  if (waiting.has(href)) return;
  waiting.add(href);
  try {
    await release(body, exit);
  } finally {
    waiting.delete(href);
  }
}

const held = new WeakMap<HTMLElement, Set<string>>();

async function release(body: HTMLElement, exit: Exit): Promise<void> {
  const { href } = exit;
  if (failed.has(body)) scans.delete(body); // başarısız inceleme yeniden denenir
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  await Promise.race([scanBody(body), pause(HOLD_CLICK_MS)]);
  // Yerel karar zaten durduruyorsa ek kontrol beklenmez.
  const extra = linkMaps.has(body) && !blockingVerdict(body, href) ? scans.get(body)?.extra : undefined;
  if (extra) await Promise.race([extra, pause(EXTRA_CHECK_MS)]);
  const v = linkMaps.has(body)
    ? (blockingVerdict(body, href) ?? exit.always)
    : unscannedLink(
        href,
        failed.has(body)
          ? 'E-posta incelenemedi; bu bağlantı kontrol edilmedi.'
          : 'İnceleme henüz bitmedi; bu bağlantı kontrol edilmedi.'
      );
  if (v && clickGuard) warn(v, exit);
  else exit.go();
}

document.addEventListener('click', guard, true);
document.addEventListener('auxclick', guard, true);
document.addEventListener('submit', guardSubmit, true);
