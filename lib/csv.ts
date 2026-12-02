// lib/csv.ts
// CSV çıktısı için hücre güvenliği: elektronik tablo uygulamalarında formül
// enjeksiyonunu önlemek üzere =, +, -, @, sekme ve CR ile başlayan hücrelerin
// önüne ' eklenir; tırnak/virgül/noktalı virgül/satır sonu durumu standart
// biçimde kaçırılır.
//
// F14 (QA): Formül kontrolü, baştaki boşlukların/sekmelerin/CR'nin KIRPILMIŞ
// değer üzerinden yapılır — bazı tablo uygulamaları hücre başındaki boşluğu
// yutup ' =1+1' gibi hücreyi formül olarak yorumlayabildiği için ' =1+1' de
// korunur. Kırpılan değer döndürülür.
//
// F14 (QA): Ayraç parametresi — Türkçe Excel için sonuç CSV'leri ';'
// ayracıyla yazılır; ayraç içeren hücreler de tırnak içine alınır.
export type CsvOutputDelimiter = ',' | ';';

export function csvEscape(value: string | number, delimiter: CsvOutputDelimiter = ','): string {
  const str = String(value).replace(/\r?\n/g, ' ').trim();
  const guarded = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (guarded.includes('"') || guarded.includes(delimiter)) {
    return `"${guarded.replace(/"/g, '""')}"`;
  }
  return guarded;
}
