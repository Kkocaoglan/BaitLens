// lib/analyzers/sender.ts
// Gönderici taklidi (spoofing) analizi — SAF modül: yalnızca yapıştırılan metindeki
// e-posta başlık satırlarını ayrıştırır, ağ çağrısı yapmaz (Banka / Kurum Taklidi
// E-Postası test vakası). Tanınan satırlar (büyük/küçük harf duyarsız):
// From:/Kimden:, Reply-To:/Yanıtla:, Return-Path:, Sender:/Gönderen:.
// Biçimler: 'Ad <adres@alan>' ya da 'adres@alan'.
// Hiç başlık satırı yoksa boş dizi döner — sıradan SMS/metinlerde tetiklenmez.
import { getDomain } from 'tldts';
import { weightOf } from '@/lib/config';
import { findBrandByExactName, findBrandsInText } from '@/lib/data/brands';
import { BRAND_RELATED_DOMAINS } from '@/lib/data/knownGood';
import type { Brand, Severity, Signal, TextSpan } from '@/lib/types';

// Ücretsiz posta servisleri (spec): gmail, hotmail, outlook, yahoo, yandex
// (+ Türkiye alan adı varyantları). Reply-To/Return-Path ve From alanında aranır.
const FREE_MAIL_DOMAINS: ReadonlySet<string> = new Set([
  'gmail.com',
  'hotmail.com',
  'outlook.com',
  'yahoo.com',
  'yandex.com',
  'hotmail.com.tr',
  'yahoo.com.tr',
]);

type SenderField = 'from' | 'reply_to' | 'return_path' | 'sender';

interface SenderHeader {
  field: SenderField;
  displayName?: string;
  address: string;
  domain: string;
  span: { start: number; end: number };
}

const HEADER_LINE_RE =
  /^\s*(kimden|from|yan[ıi]tla|reply-to|return-path|g[öo]nderen|sender)\s*:\s*(.+)$/i;

const EMAIL_RE = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;

function fieldOfLabel(label: string): SenderField {
  const lower = label.toLowerCase();
  if (lower === 'kimden' || lower === 'from') return 'from';
  if (lower === 'yanıtla' || lower === 'yanitla' || lower === 'reply-to') return 'reply_to';
  if (lower === 'return-path') return 'return_path';
  return 'sender';
}

function severityFromWeight(weight: number): Severity {
  if (weight >= 0.7) return 'high';
  if (weight >= 0.45) return 'medium';
  if (weight >= 0.2) return 'low';
  return 'info';
}

// 'Ad <adres@alan>' ya da 'adres@alan' biçimini ayrıştırır.
function parseHeaderValue(
  value: string
): { displayName?: string; address: string; domain: string } | undefined {
  const trimmed = value.trim();
  // Son ayraç: adın içine yazılan "<bilgi@banka.com>" gerçek adres değildir.
  const bracket = /<([^<>]+)>[^<>]*$/.exec(trimmed);
  if (bracket) {
    const rawAddress = bracket[1]?.trim() ?? '';
    const email = EMAIL_RE.exec(rawAddress);
    if (!email) return undefined;
    const displayName = trimmed
      .slice(0, bracket.index)
      .trim()
      .replace(/^["']|["']$/g, '')
      .trim();
    const at = email[0].lastIndexOf('@');
    const domain = email[0].slice(at + 1).toLowerCase();
    return {
      ...(displayName.length > 0 ? { displayName } : {}),
      address: email[0],
      domain,
    };
  }
  const email = EMAIL_RE.exec(trimmed);
  if (!email) return undefined;
  const matched = email[0];
  const at = matched.lastIndexOf('@');
  const domain = matched.slice(at + 1).toLowerCase();
  return { address: matched, domain };
}

function parseSenderHeaders(text: string): SenderHeader[] {
  const headers: SenderHeader[] = [];
  let offset = 0;
  for (const line of text.split('\n')) {
    const match = HEADER_LINE_RE.exec(line);
    if (match) {
      const label = match[1] ?? '';
      const value = match[2] ?? '';
      const parsed = parseHeaderValue(value);
      if (parsed) {
        const lineStart = offset + (match.index ?? 0);
        headers.push({
          field: fieldOfLabel(label),
          ...parsed,
          span: { start: lineStart, end: lineStart + line.length },
        });
      }
    }
    // Başlık bölümü ilk boş satırda biter; sonrası gövdedir ve oradaki "Reply-To:"
    // iletilmiş bir yazışmaya ait olabilir.
    if (headers.length > 0 && line.trim() === '') break;
    offset += line.length + 1;
  }
  return headers;
}

function registrableOf(domain: string): string {
  return (getDomain(domain) ?? domain).toLowerCase();
}

function isOfficialDomainOf(brand: Brand, registrable: string): boolean {
  if (BRAND_RELATED_DOMAINS[brand.id]?.includes(registrable)) return true;
  return brand.officialDomains.some((official) => {
    const lower = official.toLowerCase();
    return registrable === lower || registrable.endsWith(`.${lower}`);
  });
}

function headerSignal(
  id: string,
  category: Signal['category'],
  headers: readonly SenderHeader[],
  title: string,
  detail: string
): Signal {
  const weight = weightOf(id);
  const spans: TextSpan[] = headers.map((header) => ({
    start: header.span.start,
    end: header.span.end,
    text: '',
  }));
  return {
    id,
    category,
    severity: severityFromWeight(weight),
    weight,
    title,
    detail,
    evidence: headers.map((header) => header.address).join(', '),
    ...(spans.length > 0 ? { spans } : {}),
    source: 'rule',
  };
}

// Note: span text'leri dışarıda doldurulur (orijinal metne erişim için ayrı geçiş).
function withSpanText(signal: Signal, text: string): Signal {
  if (!signal.spans || signal.spans.length === 0) return signal;
  return {
    ...signal,
    spans: signal.spans.map((span) => ({
      ...span,
      text: text.slice(span.start, span.end),
    })),
  };
}

/**
 * Yapıştırılan metindeki e-posta başlık satırlarından gönderici taklidi sinyalleri
 * üretir. Yalnızca başlık satırları varsa çalışır; başlıksız metinde boş dizi.
 */
export function senderSignals(text: string): Signal[] {
  if (!text) return [];
  const headers = parseSenderHeaders(text);
  const from = headers.find((header) => header.field === 'from');
  if (!from) return [];

  const signals: Signal[] = [];
  const fromRegistrable = registrableOf(from.domain);

  // 1) sender.display_name_mismatch: görünen ad bilinen bir markayı iddia ediyor
  //    ancak adres alan adı o markanın resmi alan adlarından biri değil.
  const brand = from.displayName
    ? (findBrandsInText(from.displayName)[0] ?? findBrandByExactName(from.displayName))
    : undefined;
  if (brand && !isOfficialDomainOf(brand, fromRegistrable)) {
    signals.push(
      headerSignal(
        'sender.display_name_mismatch',
        'official_source',
        [from],
        'Görünen ad ile gönderici adresi uyuşmuyor',
        `"${from.displayName}" görünen adı "${brand.name}" kurumunu iddia ediyor ancak gönderici adresi bu kurumun resmi alan adlarından (${brand.officialDomains.join(', ')}) birine ait değil: ${fromRegistrable}. Gerçek kurumlar resmi alan adlarından gönderir; başlıktaki görünen ad herhangi bir kişi tarafından taklit edilebilir.`,
      ),
    );
  }

  // 2) sender.reply_to_mismatch: Reply-To / Return-Path alan adı From alan
  //    adından farklı — özellikle ücretsiz posta servisine gidiyorsa.
  const mismatched = headers.filter(
    (header) =>
      (header.field === 'reply_to' || header.field === 'return_path') &&
      registrableOf(header.domain) !== fromRegistrable
  );
  const freeMailMismatched = mismatched.filter((header) =>
    FREE_MAIL_DOMAINS.has(registrableOf(header.domain))
  );
  if (freeMailMismatched.length > 0) {
    signals.push(
      headerSignal(
        'sender.reply_to_mismatch',
        'domain',
        freeMailMismatched,
        'Yanıt adresi farklı bir alan adına yönlendiriyor',
        `Mesaj "${fromRegistrable}" alan adından gönderilmiş görünüyor ancak yanıtlarınız "${freeMailMismatched
          .map((header) => registrableOf(header.domain))
          .join(', ')}" alan adına yönlendiriliyor: bu alan adı bir ücretsiz posta servisidir. Banka ve kurumlar yanıtları ücretsiz posta adreslerine yönlendirmez; gönderenin kimliği başlıktan bağımsız olarak doğrulanmalıdır.`,
      ),
    );
  }

  // 3) sender.free_mail_brand: marka adına gönderilmiş görünen mesaj ücretsiz
  //    posta adresinden geliyor.
  if (brand && FREE_MAIL_DOMAINS.has(fromRegistrable)) {
    signals.push(
      headerSignal(
        'sender.free_mail_brand',
        'official_source',
        [from],
        'Marka adına gönderilmiş mesaj ücretsiz posta adresinden geliyor',
        `"${brand.name}" adına yazılmış görünen mesaj bir ücretsiz posta servisi adresinden gönderilmiş (${from.address}). Gerçek kurumlar kampanya ve güvenlik bildirimlerini kendi resmi alan adlarından gönderir; ücretsiz posta adresleri kurumsal kimlik taklidinin tipik işaretidir.`,
      ),
    );
  }

  return signals.map((signal) => withSpanText(signal, text));
}
