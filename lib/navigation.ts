// lib/navigation.ts
// Header gezinme bağlantılarının aktiflik eşleşmesi — saf mantık, birim
// test edilebilir (tests/navigation.test.ts). '/' yalnızca tam eşleşmede
// aktiftir; diğer yollar önek eşleşmesiyle aktif olur (eski davranış korunur).
export function isActiveNav(pathname: string, href: string): boolean {
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}
