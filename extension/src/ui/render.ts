// Ortak sonuç görünümü (içerik betiği bandı + açılır pencere). Yalnız DOM API;
// metinler textContent ile basılır (e-posta içeriği asla innerHTML'e girmez).
import type { Signal } from '@/lib/types';
import type { LinkVerdict } from '../engine';

export type Band = 'low' | 'suspicious' | 'high';

export interface ViewModel {
  band: Band;
  score: number;
  summary: string;
  signals: Signal[];
  recommendations: string[];
  links: LinkVerdict[];
  ai: { used: boolean; requested?: boolean; model?: string; failureMessage?: string };
  usomChecked: boolean;
}

// Kesin hüküm yerine yumuşak, olasılık bildiren dil: araç bir karar
// desteğidir; "güvenli" ya da "kesin dolandırıcılık" demez.
export const BAND_TEXT: Record<Band, { title: string; hint: string }> = {
  high: {
    title: 'Bu mesaj oltalama olabilir',
    hint: 'Birden fazla güçlü işaret var. Bağlantılara tıklamadan ve bilgi paylaşmadan önce kurumu resmi kanalından doğrulayın.',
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

export const STYLES = `
:host, .bl-root { all: initial; }
.bl { font: 13px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #10202a;
  border: 1px solid #d5dde2; border-left-width: 5px; border-radius: 8px; background: #fbfdfd;
  padding: 10px 12px; margin: 8px 0 12px; max-width: 900px; box-sizing: border-box; }
.bl * { box-sizing: border-box; }
.bl.high { border-left-color: #b42318; background: #fff7f6; }
.bl.suspicious { border-left-color: #b54708; background: #fffaf2; }
.bl.low { border-left-color: #0f5257; }
.bl-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.bl-brand { font-weight: 600; color: #0f5257; font-size: 12px; letter-spacing: .02em; }
.bl-title { font-weight: 600; font-size: 14px; }
.bl-score { margin-left: auto; font-size: 12px; color: #475467; white-space: nowrap; }
.bl-hint { margin: 4px 0 0; color: #344054; }
.bl ul { margin: 8px 0 0; padding-left: 18px; }
.bl li { margin: 3px 0; }
.bl-ev { display: block; font: 12px/1.4 ui-monospace, Consolas, monospace; color: #475467; word-break: break-all; }
.bl-sev { font-size: 11px; font-weight: 600; padding: 0 6px; border-radius: 999px; margin-right: 6px; }
.bl-sev.critical, .bl-sev.high { background: #fee4e2; color: #912018; }
.bl-sev.medium { background: #fef0c7; color: #93370d; }
.bl-sev.low, .bl-sev.info { background: #e8eef1; color: #344054; }
.bl-meta { margin-top: 8px; font-size: 11px; color: #667085; }
.bl-btn { font: inherit; font-size: 12px; border: 1px solid #c4ced4; background: #fff; color: #10202a;
  border-radius: 6px; padding: 3px 9px; cursor: pointer; }
.bl-btn:hover { background: #f2f5f7; }
.bl-btn:focus-visible { outline: 2px solid #0f5257; outline-offset: 2px; }
.bl-details[hidden] { display: none; }
.bl-compact { font: 12px/1.4 system-ui, sans-serif; color: #475467; margin: 6px 0 10px; display: flex; gap: 8px; align-items: center; }
.bl-dot { width: 8px; height: 8px; border-radius: 50%; background: #0f5257; display: inline-block; }
.bl-h { font-weight: 600; margin-top: 10px; }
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

const SEV_TR: Record<string, string> = {
  critical: 'kritik',
  high: 'yüksek',
  medium: 'orta',
  low: 'düşük',
  info: 'bilgi',
};

function signalItem(s: Signal): HTMLLIElement {
  const li = el('li');
  li.append(el('span', `bl-sev ${s.severity}`, SEV_TR[s.severity] ?? s.severity));
  li.append(el('span', undefined, s.title));
  if (s.evidence) li.append(el('span', 'bl-ev', s.evidence));
  return li;
}

export function renderVerdict(
  vm: ViewModel,
  opts: { compactLow?: boolean; onOpenSettings?: () => void } = {}
): HTMLElement {
  const text = BAND_TEXT[vm.band];
  const visible = vm.signals.filter((s) => s.weight > 0 || s.severity !== 'info');
  const risky = vm.links.filter((l) => l.risk !== 'none');

  if (vm.band === 'low' && opts.compactLow && visible.length === 0 && risky.length === 0) {
    const row = el('div', 'bl-compact');
    row.append(el('span', 'bl-dot'));
    row.append(el('span', undefined, `BaitLens: ${text.title}. ${text.hint}`));
    return row;
  }

  const box = el('div', `bl ${vm.band}`);
  box.setAttribute('role', 'status');
  const head = el('div', 'bl-head');
  head.append(el('span', 'bl-brand', 'BaitLens'));
  head.append(el('span', 'bl-title', text.title));
  head.append(el('span', 'bl-score', `Risk puanı ${vm.score}/100`));
  box.append(head);
  box.append(el('p', 'bl-hint', text.hint));

  // Genel bant düşük olsa da dikkat gerektiren bağlantı varsa doğrudan görünür.
  if (vm.band === 'low' && risky.length) {
    box.append(el('div', 'bl-h', 'Yine de dikkat gerektiren bağlantılar'));
    const ul = el('ul');
    risky.slice(0, 4).forEach((l) => {
      const li = el('li');
      li.append(el('span', `bl-sev ${l.risk === 'danger' ? 'high' : 'medium'}`, l.risk === 'danger' ? 'riskli' : 'dikkat'));
      li.append(el('span', undefined, l.domain || l.target));
      li.append(el('span', 'bl-ev', l.reasons[0] ?? ''));
      ul.append(li);
    });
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
  if (vm.summary) details.append(el('p', 'bl-hint', vm.summary));
  if (visible.length > top.length) {
    details.append(el('div', 'bl-h', 'Diğer işaretler'));
    const ul = el('ul');
    visible.slice(top.length).forEach((s) => ul.append(signalItem(s)));
    details.append(ul);
  }
  if (risky.length && vm.band !== 'low') {
    details.append(el('div', 'bl-h', 'Dikkat gerektiren bağlantılar'));
    const ul = el('ul');
    risky.slice(0, 8).forEach((l) => {
      const li = el('li');
      li.append(el('span', `bl-sev ${l.risk === 'danger' ? 'high' : 'medium'}`, l.risk === 'danger' ? 'riskli' : 'dikkat'));
      li.append(el('span', undefined, l.domain || l.target));
      li.append(el('span', 'bl-ev', l.reasons[0] ?? ''));
      ul.append(li);
    });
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
      ? `Yapay zekâ kullanılamadı${vm.ai.failureMessage ? ` (${vm.ai.failureMessage})` : ''}; yalnız kural motoru`
      : 'Yalnız kural motoru (yapay zekâ kapalı)';
  meta.append(
    el(
      'span',
      undefined,
      `${aiNote} · USOM ${vm.usomChecked ? 'sorgulandı' : 'sorgulanmadı'} · Karar desteğidir, kesin hüküm değildir. `
    )
  );
  const toggle = el('button', 'bl-btn', 'Ayrıntılar');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.addEventListener('click', () => {
    details.hidden = !details.hidden;
    toggle.setAttribute('aria-expanded', String(!details.hidden));
    toggle.textContent = details.hidden ? 'Ayrıntılar' : 'Gizle';
  });
  meta.append(toggle);
  if (opts.onOpenSettings) {
    const settings = el('button', 'bl-btn', 'Ayarlar');
    settings.type = 'button';
    settings.style.marginLeft = '6px';
    settings.addEventListener('click', opts.onOpenSettings);
    meta.append(settings);
  }
  box.append(meta);
  return box;
}
