// lib/analyzers/officialSource.ts

import { weightOf } from '@/lib/config';
import { findBrandByExactName, findBrandMentions, findBrandsInText } from '@/lib/data/brands';
import { isGoogleLinkDomain } from '@/lib/data/knownGood';
import type { Brand, ClaimedBrand, Signal } from '@/lib/types';

// Marka ADINA konuşma iddiası sayılmaması gereken geçişler. Konumlar korunsun
// diye eşleşmeler aynı uzunlukta boşlukla değiştirilir.
const INCIDENTAL_BRAND_PATTERNS: readonly RegExp[] = [
  // Ücretsiz posta adresleri: "etkinlik@gmail.com" Google adına yazıldığı
  // anlamına gelmez (yanlış alarm: Gmail adresinden gönderilen bültenler).
  /@(?:gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|yandex|icloud|me)\.(?:com(?:\.tr)?|net)(?![\w.-])/giu,
  // Ders ve film adları: "Microsoft Excel sınavı", "Amazon ormanları belgeseli".
  /(?<![\w.])microsoft\s+(?:excel|word|powerpoint|office)\s+(?:\p{L}+\s+){0,2}(?:eğitim|kurs|sınav|ders|atölye|seminer|training|course|workshop)\p{L}*/giu,
  /(?<![\w.])amazon\s+(?:yağmur\s+)?(?:orman|nehr|havza)\p{L}*/giu,
  // DNS / e-posta altyapısı kayıt adları: "google._domainkey",
  // "google-site-verification", "aspmx.l.google.com" (teknik metin, iddia değil).
  /(?<![\w.])google(?:\._domainkey|-site-verification)(?![\w-])/giu,
  /(?<![\w.-])(?:alt\d\.)?aspmx\.l\.google\.com(?![\w-])/giu,
  // Takvim/toplantı/harita eklentileri: "Google Takvim'e ekle", "Google Meet".
  /(?<![\w.])google\s+(?:takvim\S*|calendar|meet|maps|harita\S*)/giu,
  // Uygulama indirme alt bilgisi: "App Store ve Google Play'den indirin".
  /(?<![\w.])(?:app\s*store|google\s*play)\S{0,30}\s*(?:ve|veya|and|or|&|,|\/)\s*(?:app\s*store|google\s*play)\S*/giu,
];

/** Marka araması öncesi, marka adına konuşma iddiası olmayan geçişleri maskeler. */
export function maskIncidentalBrandMentions(text: string): string {
  let out = text;
  for (const pattern of INCIDENTAL_BRAND_PATTERNS) {
    out = out.replace(pattern, (m) => ' '.repeat(m.length));
  }
  return out;
}

// Alıcının kurumdaki hesabı, kartı ya da gönderisi: "Garanti BBVA kartınız…".
export const CUSTOMER_RELATION =
  /(?:hesab|kart|şifre|sifre|parola|müşteri|musteri|borc|borç|kargo|gönderi|gonderi|paket|başvuru|basvuru|abonelik|abonelig|aboneliğ|üyelik|üyeliğ|uyelig|fatura|sipariş|siparis|bilet|rezervasyon|ödeme|odeme|profil)\p{L}{0,20}(?:ınız|iniz|unuz|ünüz|nız|niz|nuz|nüz|mız|miz|muz|müz)|\byour\s+(?:\w+\s+){0,2}(?:account|card|package|parcel|order|subscription|payment|password|membership|shipment|profile)/iu;
// Alışveriş mesajındaki "Garanti BBVA kartınıza 9 taksit" iddia değildir.
export const CARD_OFFER = /taksit|indirim|kampanya|puan|bonus|fırsat|firsat|iade|peşin|pesin/iu;
const ROLE_AFTER =
  /^[\s'’-]*(?:\p{L}+\s+){0,2}?(?:müşteri|musteri|güvenli[kğ]|guvenli[kg]|destek|hizmetleri|merkezi|birimi|ekibi|bilgilendirme|bildirim|duyuru|şubesi|subesi|yetkili|temsilci|support|security|team|customer|service)/iu;
const SPEAKS_FROM = /^(?:['’]?(?:dan|den|tan|ten|ndan|nden))\b[^.!?\n]{0,40}(?:arıyor|ariyor|yazıyor|yaziyor|ulaşıyor|ulasiyor)/iu;

/**
 * Metin kurumun ADINA mı konuşuyor, yoksa onu yalnız anıyor mu? "Bizi Instagram'da
 * takip edin" ya da "Yurtiçi Kargo ile gönderdik" iddia değildir. İddia sayılan
 * yerler: satır başındaki ad ("PTT Kargo: …"), başlık satırı, imza, "müşteri
 * hizmetleri" gibi bir sıfat ve alıcının o kurumdaki hesabından söz eden cümle.
 */
export function speaksAsBrand(text: string, brandId: string): boolean {
  // Günlük sözcük olan ad yalnız gönderen adından tanınmıştır: zaten iddiadır.
  if (!findBrandsInText(text).some((b) => b.id === brandId)) return true;
  // Adreslerdeki ":" ve "." cümle yapısını bozmasın; uzunluk önemsizdir.
  const lines = text.replace(/(?:https?:\/\/|www\.)\S+/gi, ' ').split('\n');
  const lastLine = lines.findLastIndex((l) => l.trim().length > 0);
  return lines.some((line, i) =>
    findBrandMentions(line)
      .filter((m) => m.brand.id === brandId)
      .some(({ start, end }) => {
        const before = line.slice(0, start);
        const after = line.slice(end);
        if (/^\s*(?:kimden|from|gönderen|gonderen|sender|konu|subject)\s*:/i.test(line)) return true;
        const leading = !/[\p{L}\p{N}]/u.test(before) || /^\W*(?:sayın|sayin|değerli|degerli|dear|t\.?c\.?)\s+$/iu.test(before);
        if (leading && (/^[^\p{L}\p{N}]*$/u.test(after) || /^(?:[^\S\n]+(?:\p{L}+|A\.Ş\.?)){0,2}\s*(?:[:|–—]|\s-\s)|^\s*[,!]/u.test(after))) return true;
        if (ROLE_AFTER.test(after) || SPEAKS_FROM.test(after)) return true;
        if (i === lastLine && i > 0 && line.trim().length <= end - start + 30) return true;
        // Cümle: "ornek.com" içindeki nokta sınır değildir.
        const from = Math.max(...['. ', '! ', '? '].map((p) => before.lastIndexOf(p))) + 1;
        const to = after.search(/[.!?](?:\s|$)/);
        const sentence = line.slice(from, to < 0 ? line.length : end + to);
        return CUSTOMER_RELATION.test(sentence) && !CARD_OFFER.test(sentence);
      })
  );
}

function toClaimedBrand(brand: Brand): ClaimedBrand {
  return {
    brandId: brand.id,
    name: brand.name,
    officialDomains: brand.officialDomains,
    officialChannels: brand.officialChannels,
  };
}

export function checkOfficialSource(
  text: string,
  registrableDomains: string[],
  isOfficial: (d: string) => boolean,
): { claimed?: ClaimedBrand; signals: Signal[] } {
  // "Kimden: Getir <…>": günlük sözcük olan ad yalnız gönderen adında tanınır.
  const senderName = /^\s*(?:kimden|from|gönderen|gonderen)\s*:\s*"?([^"<\n]+?)"?\s*</im.exec(text)?.[1];
  const firstBrand = findBrandsInText(text)[0] ?? (senderName ? findBrandByExactName(senderName) : undefined);
  if (!firstBrand) {
    return { signals: [] };
  }

  const claimed = toClaimedBrand(firstBrand);
  if (registrableDomains.length === 0) {
    return { claimed, signals: [] };
  }

  const brandOfficialSet = new Set(firstBrand.officialDomains.map((d) => d.toLowerCase().trim()));
  const mismatched: string[] = [];
  const seen = new Set<string>();

  for (const rawDomain of registrableDomains) {
    const domain = rawDomain.toLowerCase().trim();
    if (!domain || seen.has(domain)) continue;
    seen.add(domain);

    const googleLink = firstBrand.id === 'google' && registrableDomains.every(isGoogleLinkDomain);
    // gov.tr altında yalnız kamu kurumları ad alabilir: MHRS'nin saglik.gov.tr'ye
    // götürmesi taklit göstermez.
    const sameState = firstBrand.sector === 'government' && /(?:^|\.)gov\.tr$/.test(domain);
    if (!brandOfficialSet.has(domain) && !googleLink && !sameState && !isOfficial(domain)) {
      mismatched.push(domain);
    }
  }

  if (mismatched.length === 0) {
    return { claimed, signals: [] };
  }

  const linkedText = mismatched.join(', ');
  const officialList =
    firstBrand.officialDomains.length > 0
      ? firstBrand.officialDomains.join(', ')
      : 'belirtilmemiş';

  const signal: Signal = {
    id: 'official_source.mismatch',
    category: 'official_source',
    severity: 'high',
    weight: weightOf('official_source.mismatch'),
    title: 'Resmi Kaynak Uyuşmazlığı',
    detail: `Mesaj ${firstBrand.name} adına gönderilmiş gibi görünüyor ancak bağlantı resmi olmayan ${linkedText} alan adına yönlendiriyor; resmi alan adları: ${officialList}.`,
    evidence: `iddia: ${firstBrand.name} | link: ${linkedText} | resmi: ${officialList}`,
    source: 'rule',
  };

  return { claimed, signals: [signal] };
}
