// Dilden ve kurum adından bağımsız gönderen işaretleri. Toplu saldırılar her gün yeni
// alan adı almak yerine bedava hesap (onmicrosoft.com, firebaseapp.com), uydurma adres
// (no-reply@correios344) ya da ham bulut adresi (run.app) kullanır.
//
// 23.12.2026 ölçümü: phishing_pot'un 2.144 iletilik diliminde sırayla %24, %13 ve %9;
// 4.987 iletilik gerçek bir kutuda hiçbiri yok. Tek kutudur: ağırlıklar bu yüzden
// yalnız "şüpheli" üretir, "yüksek" üretmez.
import { parse } from 'tldts';
import { weightOf } from '@/lib/config';
import type { Signal, UrlFinding } from '@/lib/types';

const THROWAWAY_HOST_RE = /(?:^|\.)(?:onmicrosoft\.com|firebaseapp\.com|web\.app)$/;
const RAW_CLOUD_RE =
  /(?:^|\.)(?:run\.app|cloudfunctions\.net|storage\.googleapis\.com|compute(?:-1)?\.amazonaws\.com|s3[.\w-]*\.amazonaws\.com|cloudfront\.net|web\.core\.windows\.net|blob\.core\.windows\.net|appspot\.com)$/;
// Her bültenin altındaki bağlantılar "asıl hedef" sayılmaz.
const SIDE_LINK_RE = /(?:^|\.)(?:facebook|instagram|twitter|x|linkedin|youtube|apple)\.com$/;

export function senderHostOf(text: string): string | undefined {
  const line = /^\s*(?:kimden|from)\s*:\s*(.+)$/im.exec(text.slice(0, 2000))?.[1];
  // Adres köşeli ayraç içindeyse yalnız orası okunur: görünen ada yazılan sahte adres aldatmasın.
  const address = /<([^<>]*)>\s*$/.exec(line ?? '')?.[1] ?? line;
  return /[^\s<>@"]+@([^\s<>@"'()]+)/.exec(address ?? '')?.[1]?.toLowerCase().replace(/\.+$/, '');
}

function signal(id: string, title: string, detail: string, evidence: string): Signal {
  return { id, category: 'domain', severity: 'medium', weight: weightOf(id), title, detail, evidence, source: 'rule' };
}

export function senderInfraSignals(text: string, findings: readonly UrlFinding[]): Signal[] {
  const host = senderHostOf(text);
  if (!host) return [];
  const sender = parse(host);
  const out: Signal[] = [];

  if (!sender.isIp && !sender.isIcann && !/\.(?:local|lan|internal|corp|home|test|example|invalid|localhost)$/.test(`.${host}`)) {
    out.push(
      signal(
        'sender.invalid_domain',
        'Gönderen adresi gerçek bir alan adına ait değil',
        `Gönderen adresinin "${host}" bölümü internette var olabilecek bir alan adı değil. Gerçek kurumlar böyle bir adresten yazmaz ve bu adrese yanıt verilemez.`,
        host
      )
    );
  }

  const targets = findings.filter((f) => f.registrableDomain && !SIDE_LINK_RE.test(f.registrableDomain));
  // Kendi projesine ya da form/belge platformuna götüren bildirim olağandır.
  const elsewhere = targets.filter(
    (f) => f.hostname !== host && !f.trustedPlatform && !THROWAWAY_HOST_RE.test(f.hostname) && !f.signals.some((s) => s.id === 'domain.official')
  );
  if (THROWAWAY_HOST_RE.test(host) && elsewhere.length > 0) {
    out.push(
      signal(
        'sender.throwaway_host',
        'Bedava açılan bir hesaptan geliyor ve başka siteye götürüyor',
        `Gönderen adresi (${host}) herkesin dakikalar içinde açabildiği bir deneme alanı; bağlantı ise ${elsewhere[0].registrableDomain} sitesine gidiyor. Kurumlar müşterilerine genelde kendi alan adından yazar.`,
        `${host} → ${elsewhere[0].registrableDomain}`
      )
    );
  }

  if (targets.length > 0 && targets.every((f) => RAW_CLOUD_RE.test(f.hostname)) && !RAW_CLOUD_RE.test(host)) {
    out.push(
      signal(
        'domain.raw_cloud_host',
        'Bağlantı adsız bir bulut adresine gidiyor',
        `İletideki asıl bağlantılar (${targets[0].hostname}) bir sitenin kendi adı yerine bulut sağlayıcının otomatik verdiği adrese gidiyor. Kimin açtığı adresten anlaşılmaz.`,
        targets[0].hostname
      )
    );
  }
  return out;
}
