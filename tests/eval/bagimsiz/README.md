# Bağımsız Türkçe e-posta seti

BaitLens'in, kuralları yazan kişinin görmediği e-postalarda nasıl çalıştığını ölçer.

```bash
npm run bagimsiz              # yalnız toplamlar
npm run bagimsiz -- --goster  # yanlış sonuçlar da görünür (aşağıdaki kurala bakın)
```

## Kurallar

1. **Seti yazan kural yazmaz, kuralı yazan sete bakmaz.** Set, tespit kuralları okunmadan hazırlanır.
2. **İlk ölçüm esastır.** Yeni dosya eklenince önce yalnız toplamlar ölçülür ve aşağıya yazılır.
3. **Bakılan dosya yanar.** `--goster` ile incelenen ya da kural yazarken kullanılan dosyanın sonraki sonuçları bağımsız kanıt değildir. Yerine yeni bir dosya yazılır.
4. **Kişisel veri yok.** Gerçek iletiden yapılan uyarlamada ad, telefon, adres, tutar ve bağlantı değiştirilir.

## Kayıt biçimi

Satır başına bir JSON: `id`, `label` (`tuzak` / `mesru`), `zorluk` (`kolay` / `orta` / `zor`), `konu_alani`, `from`, `subject`, `body`, `links` (`text`, `href`), `kaynak` (kalıbın görüldüğü sayfa ya da `kurgu`), `kampanya`.

## Dosyalar

| Dosya | Yazan | İlk (kör) ölçüm | Durum |
| --- | --- | --- | --- |
| `2026-12.jsonl` (30 tuzak, 30 meşru) | Kuralları görmeyen bir yapay zekâ modeli; yayımlanmış uyarılardaki kalıplardan uyarlama | tuzak 10/30, meşru iletide uyarı 0/30 | **Bakıldı.** Genel kalıplar bundan sonra yazıldı. |
| `2026-12b` (40 tuzak, 40 meşru) | Aynı model, ayrı oturum | tuzak **8/40**, meşru iletide uyarı 0/40 | Bakılmadı, henüz yayımlanmadı. Yeni kalıplardan önce de 8/40'tı: kalıplar genellemedi. |

## Sınırlar

- Örnekler gerçek gelen kutusundan değildir; `kaynak` adresleri modelin bildirdiği sayfalardır, tek tek doğrulanmadı.
- Kurum ve site adları kurgusaldır (`.example`). Gerçek kurum taklidini tanıma bu sette sınanmaz, bu yüzden yakalama oranı gerçekte olduğundan düşük çıkabilir.
- Küçük set: aralıklar geniştir. İnsanların yazdığı ya da karartarak paylaştığı örnekler çok daha değerlidir.
