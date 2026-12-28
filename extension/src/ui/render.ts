// Ortak sonuç görünümü (içerik betiği bandı + açılır pencere). Yalnız DOM API;
// metinler textContent ile basılır (e-posta içeriği asla innerHTML'e girmez).
import type { Signal } from '@/lib/types';
import type { LinkVerdict } from '../engine';

export type Band = 'low' | 'suspicious' | 'high';

export interface ViewModel {
  band: Band;
  /** Uyarı mesajın puanından değil, aldatıcı bir bağlantıdan geliyor. */
  raisedByLink?: boolean;
  score: number;
  summary: string;
  signals: Signal[];
  recommendations: string[];
  links: LinkVerdict[];
  ai: { used: boolean; requested?: boolean; model?: string; failureMessage?: string };
  usomChecked: boolean;
  /** Yapılamayan kontroller. */
  notes: string[];
}

// Kesin hüküm yerine yumuşak, olasılık bildiren dil: araç bir karar
// desteğidir; "güvenli" ya da "kesin dolandırıcılık" demez.
export const BAND_TEXT: Record<Band, { title: string; hint: string }> = {
  high: {
    title: 'Bu mesaj oltalama olabilir',
    hint: 'Bağlantılara tıklamadan ve bilgi paylaşmadan önce kurumu resmi kanalından doğrulayın.',
  },
  suspicious: {
    title: 'Bu mesajda şüpheli işaretler var',
    hint: 'Dikkatli olun; bağlantıya tıklamak yerine adresi kendiniz yazarak resmi siteye gidin.',
  },
  low: {
    title: 'Belirgin risk işareti bulunamadı',
    hint: 'Bu, mesajın güvenli olduğu anlamına gelmez; yalnızca kontrol edilen işaretlere rastlanmadı.',
  },
};

/** İşaret düşük, ama tek bir bağlantı dikkat istiyor. */
export const LOW_LINK_TEXT = {
  title: 'Bir bağlantı dikkat gerektiriyor',
  hint: 'Açmadan önce gittiği adrese bakın.',
};

/** Yerel sonuç gösterilirken USOM ya da yapay zekâ yanıtı bekleniyor. */
export const PENDING_NOTE = 'İlk sonuç; ek kontroller sürüyor.';

const STRONG_WEIGHT = 0.25;

/** Kaç güçlü işaret olduğunu olduğu gibi söyler. */
export function strengthOf(signals: readonly Signal[]): string {
  const strong = signals.filter((s) => s.weight >= STRONG_WEIGHT || s.severity === 'high' || s.severity === 'critical').length;
  if (strong > 1) return 'Birden fazla güçlü işaret var.';
  return strong === 1 ? 'Güçlü bir işaret var.' : 'Birkaç zayıf işaret bir arada.';
}

export const LINK_TEXT = {
  title: 'Bir bağlantı göründüğü yere gitmiyor',
  hint: 'Yazan adres ile açılan adres farklı. Tıklamak yerine adresi kendiniz yazın.',
};

export const STYLES = `
:host, .bl-root { all: initial; }
.bl { font: 13px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #1f2a30;
  border: 1px solid #e3e7ea; border-radius: 10px; background: #fff;
  padding: 12px 14px; margin: 8px 0 12px; max-width: 760px; box-sizing: border-box; }
.bl * { box-sizing: border-box; }
.bl-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.bl-pill { font-size: 11.5px; font-weight: 600; padding: 1px 8px; border-radius: 999px;
  font-variant-numeric: tabular-nums; white-space: nowrap; }
.bl.high .bl-pill { background: #fdecea; color: #a3261b; }
.bl.suspicious .bl-pill { background: #fdf1e1; color: #8a4b0b; }
.bl.low .bl-pill { background: #eaf2f2; color: #0f5257; }
.bl-title { font-weight: 600; font-size: 14px; }
.bl-hint { margin: 4px 0 0; color: #4a5961; }
.bl ul { list-style: none; margin: 8px 0 0; padding: 0; }
.bl li { display: flex; gap: 9px; margin: 6px 0; }
.bl-dot { flex: none; width: 7px; height: 7px; border-radius: 50%; margin-top: 7px; background: #9aa6ad; }
.bl-dot.critical, .bl-dot.high { background: #d1453b; }
.bl-dot.medium { background: #d98a1c; }
.bl-li-main { min-width: 0; }
.bl-ev { display: block; font: 12px/1.45 ui-monospace, Consolas, monospace; color: #6b7880; word-break: break-word; }
.bl-h { font-size: 12px; font-weight: 600; color: #4a5961; margin-top: 12px; }
.bl-meta { display: flex; align-items: center; gap: 4px 10px; flex-wrap: wrap; margin-top: 10px; padding-top: 8px;
  border-top: 1px solid #eef1f3; font-size: 11.5px; color: #7a868d; }
.bl-actions { margin-left: auto; display: flex; gap: 2px; }
.bl-btn { font: inherit; font-size: 12px; font-weight: 600; border: 0; background: transparent; color: #0f5257;
  border-radius: 6px; padding: 2px 6px; cursor: pointer; }
.bl-btn:hover { background: #eef4f4; }
.bl-btn:focus-visible { outline: 2px solid #0f5257; outline-offset: 1px; }
.bl-details[hidden] { display: none; }
.bl-compact { font: 12px/1.4 system-ui, sans-serif; color: #6b7880; margin: 6px 0 10px; display: flex; gap: 8px; align-items: center; }
.bl-compact .bl-dot { margin-top: 0; background: #0f5257; }
.bl-corner { position: fixed; right: 16px; bottom: 16px; z-index: 2147483646; width: min(340px, calc(100vw - 32px));
  box-sizing: border-box; background: #fff; color: #1f2a30; border: 1px solid #d5dde2; border-left: 4px solid #0f5257; border-radius: 10px;
  box-shadow: 0 6px 24px rgba(16,32,42,.18); padding: 12px 14px; font: 13px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.bl-corner strong { display: block; font-size: 14px; }
.bl-corner p { margin: 4px 0 8px; color: #4a5961; }
.bl-corner div { display: flex; gap: 6px; justify-content: flex-end; }
`;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

const MAX_EVIDENCE = 240;

const SEV_TR: Record<string, string> = {
  critical: 'kritik',
  high: 'yüksek',
  medium: 'orta',
  low: 'düşük',
  info: 'bilgi',
};

function item(severity: string, label: string, title: string, evidence?: string): HTMLLIElement {
  const li = el('li');
  const dot = el('span', `bl-dot ${severity}`);
  dot.setAttribute('role', 'img');
  dot.setAttribute('aria-label', label);
  dot.title = label;
  const main = el('div', 'bl-li-main');
  main.append(el('span', undefined, title));
  if (evidence) {
    const short = evidence.length > MAX_EVIDENCE ? `${evidence.slice(0, MAX_EVIDENCE)}…` : evidence;
    main.append(el('span', 'bl-ev', short));
  }
  li.append(dot, main);
  return li;
}

function signalItem(s: Signal): HTMLLIElement {
  return item(s.severity, `Önem: ${SEV_TR[s.severity] ?? s.severity}`, s.title, s.evidence);
}

function linkItem(l: LinkVerdict): HTMLLIElement {
  return item(
    l.risk === 'danger' ? 'high' : 'medium',
    l.risk === 'danger' ? 'Riskli bağlantı' : 'Dikkat gerektiren bağlantı',
    l.domain || l.target,
    l.reasons[0]
  );
}

/** Analiz çalışmadığında: sessizlik "işaret yok" sanılmasın. */
export function renderFailure(): HTMLElement {
  const row = el('div', 'bl-compact');
  row.setAttribute('role', 'alert');
  row.append(
    el('span', undefined, 'BaitLens: Bu e-posta incelenemedi. Bağlantılar kontrol edilmedi; sayfayı yenilemeyi deneyin.')
  );
  return row;
}

/** Sayfanın köşesindeki bildirim: onay bekleniyor ya da sayfa okunamıyor. */
export function renderCorner(title: string, text: string, buttons: readonly [label: string, onClick: () => void][]): HTMLElement {
  const box = el('div', 'bl-corner');
  box.setAttribute('role', 'status');
  const row = el('div');
  for (const [label, onClick] of buttons) {
    const b = el('button', 'bl-btn', label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    row.append(b);
  }
  box.append(el('strong', undefined, title), el('p', undefined, text), row);
  return box;
}

const missedChecks = (vm: ViewModel): string[] => vm.notes.filter((n) => n !== PENDING_NOTE);

/** Gösterilecek bir şey yok: işaret, riskli bağlantı ya da yapılamayan kontrol bulunmuyor. */
export function isQuiet(vm: ViewModel): boolean {
  return vm.band === 'low' && !vm.links.some((l) => l.risk !== 'none') && missedChecks(vm).length === 0;
}

/**
 * E-postanın üstündeki sonuç. İşaret yoksa null döner ve hiçbir şey gösterilmez: her
 * e-postada duran "işaret yok" yazısı, kaçırdığımız tuzakta "güvenli" diye okunur.
 * Yapılamayan bir kontrol varsa yalnız o yazılır.
 */
export function renderMailResult(vm: ViewModel, opts: { showLow?: boolean; onOpenSettings?: () => void } = {}): HTMLElement | null {
  if (vm.band !== 'low' || vm.links.some((l) => l.risk !== 'none')) return renderVerdict(vm, opts);
  if (!opts.showLow && isQuiet(vm)) return null;
  const notes = missedChecks(vm);
  const low = BAND_TEXT.low;
  const row = el('div', 'bl-compact');
  row.append(el('span', 'bl-dot'));
  row.append(el('span', undefined, `BaitLens: ${[...(opts.showLow ? [`${low.title}. ${low.hint}`] : []), ...notes].join(' ')}`));
  return row;
}

export function renderVerdict(vm: ViewModel, opts: { onOpenSettings?: () => void } = {}): HTMLElement {
  const visible = vm.signals.filter((s) => s.weight > 0 || s.severity !== 'info');
  const risky = vm.links.filter((l) => l.risk !== 'none');
  const base = vm.raisedByLink ? LINK_TEXT : vm.band === 'low' && risky.length > 0 ? LOW_LINK_TEXT : BAND_TEXT[vm.band];
  const text = vm.band === 'high' && !vm.raisedByLink ? { ...base, hint: `${strengthOf(visible)} ${base.hint}` } : base;

  const box = el('div', `bl ${vm.band}`);
  box.setAttribute('role', 'status');
  const head = el('div', 'bl-head');
  const pill = el('span', 'bl-pill', `${vm.score}/100`);
  const aboutLink = vm.raisedByLink || base === LOW_LINK_TEXT;
  if (!aboutLink) {
    pill.title = 'Risk puanı';
    pill.setAttribute('aria-label', `Risk puanı ${vm.score}/100`);
  }
  // Eşik altındaki puan, bağlantı uyarısıyla yan yana çelişkili görünür.
  if (aboutLink) pill.textContent = 'Bağlantı';
  head.append(pill, el('span', 'bl-title', text.title));
  box.append(head);
  box.append(el('p', 'bl-hint', text.hint));
  vm.notes.forEach((n) => box.append(el('p', 'bl-hint', n)));

  // Genel bant düşük olsa da dikkat gerektiren bağlantı varsa doğrudan görünür.
  if (vm.band === 'low' && risky.length) {
    box.append(el('div', 'bl-h', 'Dikkat gerektiren bağlantılar'));
    const ul = el('ul');
    risky.slice(0, 4).forEach((l) => ul.append(linkItem(l)));
    box.append(ul);
  }

  const top = visible.slice(0, 4);
  if (top.length) {
    const ul = el('ul');
    top.forEach((s) => ul.append(signalItem(s)));
    box.append(ul);
  }

  const details = el('div', 'bl-details');
  details.hidden = true;
  // Özet mesajın puanını anlatır; bağlantı uyarısıyla çelişirdi.
  if (vm.summary && !vm.raisedByLink) details.append(el('p', 'bl-hint', vm.summary));
  if (visible.length > top.length) {
    details.append(el('div', 'bl-h', 'Diğer işaretler'));
    const ul = el('ul');
    visible.slice(top.length).forEach((s) => ul.append(signalItem(s)));
    details.append(ul);
  }
  if (risky.length && vm.band !== 'low') {
    details.append(el('div', 'bl-h', 'Dikkat gerektiren bağlantılar'));
    const ul = el('ul');
    risky.slice(0, 8).forEach((l) => ul.append(linkItem(l)));
    details.append(ul);
  }
  if (vm.recommendations.length) {
    details.append(el('div', 'bl-h', 'Öneriler'));
    const ul = el('ul');
    vm.recommendations.slice(0, 5).forEach((r) => ul.append(el('li', undefined, r)));
    details.append(ul);
  }
  box.append(details);

  const meta = el('div', 'bl-meta');
  const aiNote = vm.ai.used
    ? `Yapay zekâ: ${vm.ai.model ?? 'açık'}`
    : vm.ai.requested
      ? `Yapay zekâ kullanılamadı${vm.ai.failureMessage ? ` (${vm.ai.failureMessage})` : ''}`
      : 'Kural motoru';
  const note = el(
    'span',
    undefined,
    `BaitLens · ${aiNote}${vm.usomChecked ? ' · USOM' : ''} · Karar desteğidir, kesin hüküm değildir`
  );
  note.title = vm.usomChecked
    ? 'Alan adları USOM zararlı bağlantılar listesinde sorgulandı.'
    : 'USOM sorgusu yapılmadı.';
  meta.append(note);
  const actions = el('div', 'bl-actions');
  const toggle = el('button', 'bl-btn', 'Ayrıntılar');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.addEventListener('click', () => {
    details.hidden = !details.hidden;
    toggle.setAttribute('aria-expanded', String(!details.hidden));
    toggle.textContent = details.hidden ? 'Ayrıntılar' : 'Gizle';
  });
  actions.append(toggle);
  if (opts.onOpenSettings) {
    const settings = el('button', 'bl-btn', 'Ayarlar');
    settings.type = 'button';
    settings.addEventListener('click', opts.onOpenSettings);
    actions.append(settings);
  }
  meta.append(actions);
  box.append(meta);
  return box;
}
