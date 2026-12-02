// lib/csvImport.ts
// P-K9: bağlantı listesi CSV ayrıştırıcı — saf, test edilebilir, DOM'suz.
// BOM atılır, CRLF/LF normalize edilir, ayraç otomatik seçilir (',' ';' tab),
// RFC 4180 tırnaklı alanlar desteklenir (çift tırnak kaçışı, alan içi
// virgül/yeni satır). Başlık satırı Türkçe/İngilizce adlardan tanınır.

import { LIMITS } from '@/lib/config';
import { scanKeyFor } from '@/lib/compare';
import { csvEscape } from '@/lib/csv';

export type CsvDelimiter = ',' | ';' | '\t';

export interface ParsedLinkCsvItem {
  row: number; // CSV'deki fiziksel satır numarası (1 tabanlı; hata mesajları için)
  url?: string;
  text?: string;
  id?: string;
}

export interface ParsedLinkCsvRowError {
  row: number;
  message: string;
}

export interface ParseLinkCsvResult {
  items: ParsedLinkCsvItem[];
  errors: ParsedLinkCsvRowError[];
  delimiter: CsvDelimiter;
  hadHeader: boolean;
  duplicatesSkipped: number;
}

export const MAX_CSV_BYTES = 1024 * 1024; // 1 MB dosya sınırı

const URL_HEADERS = new Set(['url', 'link', 'baglanti', 'adres']);
const TEXT_HEADERS = new Set(['text', 'metin', 'mesaj']);
const ID_HEADERS = new Set(['id', 'no', 'sira']);

// Türkçe karakter katlama: başlık eşleştirme için (Bağlantı → baglanti).
function foldTr(value: string): string {
  return value
    .trim()
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

// URL benzerliği: http(s):// veya www. ile başlayan değerler.
export function looksLikeUrl(value: string): boolean {
  return /^(https?:\/\/|www\.)/i.test(value.trim());
}

// İlk birkaç satırdaki ayraç sayısına göre ayraç seç; hiçbiri yoksa ','.
function detectDelimiter(text: string): CsvDelimiter {
  const candidates: CsvDelimiter[] = [',', ';', '\t'];
  const sampleLines = text
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .slice(0, 5);
  let best: CsvDelimiter = ',';
  let bestCount = 0;
  for (const d of candidates) {
    const count = sampleLines.reduce(
      (sum, line) => sum + line.split(d).length - 1,
      0
    );
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

interface RawCsvRow {
  row: number; // fiziksel satır numarası
  cells: string[];
}

// RFC 4180 uyumlu toleranslı ayrıştırıcı: tırnaklı alan içinde ayraç,
// çift tırnak kaçışı ve yeni satırlar desteklenir.
// F15 (QA): Dosya sonunda kapanmamış tırnak artık sessizce birleştirilmez;
// hangi satırda açıldığı 'unclosedQuoteRow' ile bildirilir (o satır
// atılır ve 'Satır N: kapanmamış tırnak' hatası üretilir) — böylece iki URL
// tek URL'ye birleşip yanlış analiz edilmez.
interface ParsedRows {
  rows: RawCsvRow[];
  unclosedQuoteRow?: number;
}

function parseRows(text: string, delimiter: CsvDelimiter): ParsedRows {
  const rows: RawCsvRow[] = [];
  let cells: string[] = [];
  let field = '';
  let inQuotes = false;
  let line = 1;
  let rowStartLine = 1;
  let i = 0;
  let unclosedQuoteRow: number | undefined;

  const pushField = () => {
    cells.push(field);
    field = '';
  };
  const pushRow = () => {
    pushField();
    rows.push({ row: rowStartLine, cells });
    cells = [];
  };

  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      if (ch === '\n') line += 1;
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && field === '') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === delimiter) {
      pushField();
      i += 1;
      continue;
    }
    if (ch === '\r') {
      pushRow();
      line += 1;
      rowStartLine = line;
      i += text[i + 1] === '\n' ? 2 : 1;
      continue;
    }
    if (ch === '\n') {
      pushRow();
      line += 1;
      rowStartLine = line;
      i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }

  if (inQuotes) {
    // F15: kapanmamış tırnak — son satır (birleşmiş içerik) atılır.
    unclosedQuoteRow = rowStartLine;
  } else if (field !== '' || cells.length > 0) {
    pushRow();
  }
  return { rows, unclosedQuoteRow };
}

function isBlankRow(cells: string[]): boolean {
  return cells.every((cell) => cell.trim().length === 0);
}

/**
 * Bağlantı listesi CSV'sini ayrıştırır.
 * - Başlık satırı varsa sütunlar url/text/id olarak eşlenir; yoksa ilk sütun
 *   URL benziyorsa URL, benzemiyorsa metin kabul edilir.
 * - Tamamen boş satırlar atlanır; URL'si de metni de olmayan satır hata listesine
 *   düşer (işlem durmaz).
 * - Yinelenen URL/metinler tekilleştirilir (ilk görülen korunur).
 * - Toplam öğe sayısı LIMITS.batchMaxItems'i aşarsa hata fırlatır: analiz başlamaz.
 */
export function parseLinkCsv(rawText: string): ParseLinkCsvResult {
  const text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;

  let byteLength = 0;
  try {
    byteLength = new TextEncoder().encode(text).length;
  } catch {
    byteLength = text.length; // TextEncoder yoksa yaklaşık ölçüm
  }
  if (byteLength > MAX_CSV_BYTES) {
    throw new Error('CSV dosyası en fazla 1 MB olabilir.');
  }

  if (text.trim().length === 0) {
    throw new Error('CSV dosyası boş görünüyor.');
  }

  const delimiter = detectDelimiter(text);
  const { rows: rawRows, unclosedQuoteRow } = parseRows(text, delimiter);
  if (rawRows.length === 0 && unclosedQuoteRow === undefined) {
    throw new Error('CSV dosyası boş görünüyor.');
  }

  // Başlık satırı: en az bir hücre tanımlı başlık adlarından biriyse.
  const headerCells = (rawRows[0]?.cells ?? []).map(foldTr);
  const urlCol = headerCells.findIndex((c) => URL_HEADERS.has(c));
  const textCol = headerCells.findIndex((c) => TEXT_HEADERS.has(c));
  const idCol = headerCells.findIndex((c) => ID_HEADERS.has(c));
  const hadHeader = urlCol >= 0 || textCol >= 0 || idCol >= 0;

  const items: ParsedLinkCsvItem[] = [];
  const errors: ParsedLinkCsvRowError[] = [];
  // F15: dosya sonunda açık kalan tırnak — o satır hata listesine düşer.
  if (unclosedQuoteRow !== undefined) {
    errors.push({
      row: unclosedQuoteRow,
      message: `Satır ${unclosedQuoteRow}: kapanmamış tırnak.`,
    });
  }
  const seenKeys = new Set<string>();
  let duplicatesSkipped = 0;

  const dataRows = hadHeader ? rawRows.slice(1) : rawRows;

  for (const dataRow of dataRows) {
    const { row, cells } = dataRow;
    if (isBlankRow(cells)) continue;

    let item: ParsedLinkCsvItem | null = null;

    if (hadHeader) {
      const urlRaw = urlCol >= 0 ? (cells[urlCol] ?? '').trim() : '';
      const textRaw = textCol >= 0 ? (cells[textCol] ?? '').trim() : '';
      const idRaw = idCol >= 0 ? (cells[idCol] ?? '').trim() : '';

      if (!urlRaw && !textRaw) {
        errors.push({
          row,
          message: `${row}. satır: URL veya metin gerekli.`,
        });
        continue;
      }
      if (urlRaw && !looksLikeUrl(urlRaw)) {
        errors.push({
          row,
          message: `${row}. satır: "${urlRaw.slice(0, 60)}" geçerli bir URL değil (http:// veya https:// ile başlamalı).`,
        });
        continue;
      }
      item = {
        row,
        ...(urlRaw ? { url: urlRaw } : {}),
        ...(textRaw ? { text: textRaw } : {}),
        ...(idRaw ? { id: idRaw } : {}),
      };
    } else {
      const first = (cells[0] ?? '').trim();
      if (!first) {
        errors.push({
          row,
          message: `${row}. satır: URL veya metin gerekli.`,
        });
        continue;
      }
      if (looksLikeUrl(first)) {
        const textRaw = (cells[1] ?? '').trim();
        item = {
          row,
          url: first,
          ...(textRaw ? { text: textRaw } : {}),
        };
      } else {
        // Ayraç metnin içinde de geçebilir (örn. "9,90 TL"); başlıksız modda
        // metin satırı bütün olarak alınır.
        item = { row, text: cells.join(delimiter).trim() };
      }
    }

    // F16 (QA): yinelenen tespiti scanKeyFor ile — www. öneki, sondaki '/'
    // ve büyük/küçük harf farkı aynı tarama kimliğine düşer (compare.ts,
    // Kriz 1 scanKey ile aynı normalizasyon).
    const key = item.url
      ? `u:${scanKeyFor(item.url)}`
      : `t:${item.text ?? ''}`;
    if (seenKeys.has(key)) {
      duplicatesSkipped += 1;
      continue;
    }
    seenKeys.add(key);
    items.push(item);
  }

  if (items.length > LIMITS.batchMaxItems) {
    throw new Error(
      `CSV en fazla ${LIMITS.batchMaxItems} bağlantı içerebilir (dosyada ${items.length} var).`
    );
  }

  return { items, errors, delimiter, hadHeader, duplicatesSkipped };
}

// Örnek CSV: 50 benzersiz satır — meşru ve oltalama örnekleri karışık, başlıklı.
const SAMPLE_LEGIT: Array<[string, string]> = [
  ['https://www.turkiye.gov.tr', 'Resmi başvuru ve belge doğrulamaları için e-Devlet kapısını kullanın.'],
  ['https://www.ptt.gov.tr', 'Kargo takip numaranızı yalnızca resmi PTT sitesinden sorgulayın.'],
  ['https://www.trendyol.com', 'Siparişiniz kargoya verildi, detaylar hesabınızdan görünür.'],
  ['https://www.garantibbva.com.tr', 'Bankanın resmi sitesinden güncel faiz oranlarına ulaşabilirsiniz.'],
  ['https://www.tcdd.gov.tr', 'Yük treni biletleme işlemleri resmî TCDD sitesinden yapılır.'],
  ['https://www.obs.example.edu.tr', 'Öğrenci bilgi sisteminde ders kayıt tarihleri güncellendi.'],
  ['https://www.ysk.gov.tr', 'Seçim takvimi Yüksek Seçim Kurulunun resmi sayfasında yayınlandı.'],
  ['https://www.meb.gov.tr', 'MEB sınav takvimi resmi sitesinde duyuruldu.'],
  ['https://www.google.com', 'Arama sonuçlarından resmi kurum sitelerine ulaşabilirsiniz.'],
  ['https://github.com', 'Proje deposunda yeni sürüm notları yayınlandı.'],
];

const SAMPLE_PHISH: Array<[string, string]> = [
  ['https://ptt-kargo-teslimat.web.app/odeme', 'PTT Kargo: 24 saat içinde 9,90 TL ödeyin: bit.ly/ptt-tr-teslim'],
  ['https://garantibbva-guvenlik.com.tr-giris.xyz/login', 'Sayın müşterimiz, hesabınız askıya alınacaktır. Şifrenizi hemen doğrulayın.'],
  ['https://tobb-etu-burs.com/basvuru', 'TEBRİKLER! Karşılıksız burs kazandınız. T.C. kimlik ve IBAN bilgilerinizi girin.'],
  ['https://e-devlet-dogrulama.guvenli-baglanti.net/tckn', 'e-Devlet kimlik doğrulama süreniz doluyor, TCKN ile giriş yapın.'],
  ['http://195.32.10.7/kampanya/giris', 'Tebrikler! iPhone kazandınız, kargo ücretini hemen ödeyin.'],
  ['https://www.turkiye-gov-tr.biz/sifre-yenile', 'Hesabınız bloke edildi. SMS kodunu ve şifrenizi girin.'],
];

export function buildSampleLinkCsv(): string {
  const lines: string[] = ['url,text,id'];
  for (let i = 1; i <= LIMITS.batchMaxItems; i += 1) {
    const phishy = i % 4 === 0;
    const pool = phishy ? SAMPLE_PHISH : SAMPLE_LEGIT;
    const [base, text] = pool[i % pool.length];
    const url = `${base}${base.includes('?') ? '&' : '?'}kayit=${i}`;
    lines.push(
      [csvEscape(url), csvEscape(text), csvEscape(`ornek-${i}`)].join(',')
    );
  }
  return lines.join('\r\n');
}
