## Ne değişti?

## Neden?

## Nasıl test edildi?

- [ ] `npm test` ve `npm run test:ext-parity` geçiyor
- [ ] Eklenti sayfa kodu değiştiyse: `npm run test:dom` geçiyor
- [ ] Tespit kuralı ya da maskeleme değiştiyse: `npm run tara` sınırları aşmıyor
- [ ] Tespit kuralı değiştiyse: `npm run olc -- --base main` sonucu eklendi; yeni kaçan mesaj ya da yanlış alarm varsa gerekçesi yazıldı
- [ ] Tespit kuralı değiştiyse: yakalanan oltalama **ve** yanlış alarm vermemesi gereken meşru örnek için test eklendi
- [ ] Eklentide yeni bir veri dışarı gönderiliyorsa: varsayılan kapalı, ayarlarda açıklandı, PRIVACY.md güncellendi
- [ ] Arayüz metinleri kesin hüküm ("güvenli") içermiyor
