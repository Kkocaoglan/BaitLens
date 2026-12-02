// components/Logo.tsx
// BaitLens logosu: mercek (daire + sap), merceğin içinde olta kancası.
// Tek çizim kaynağı — app/icon.svg aynı geometriyi accent rengiyle taşır.
// stroke="currentColor": header (inv-ink) ve favicon dışındaki tüm zeminlerde temaya uyar.

export function Logo({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      {/* Mercek sapı */}
      <path
        d="M20.2 20.2 27 27"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {/* Mercek çerçevesi */}
      <circle cx="13.5" cy="13.5" r="8.5" strokeWidth="2.6" />
      {/* Merceğin içinde olta kancası */}
      <path
        d="M13.5 8v7a3 3 0 1 1-6 0"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Kancanın balığı çeken dili */}
      <path d="m13.5 8 2.6 1.6" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
