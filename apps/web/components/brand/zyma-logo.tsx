/**
 * Logomarca Zyma (enzima + wordmark) em currentColor — herda a cor do contexto
 * (branca sobre o brand panel claro, primary no tema escuro). Decorativa por
 * padrão; passe `title` quando for o único identificador visível da marca.
 */
export function ZymaLogo({
  className,
  title,
}: {
  className?: string;
  title?: string;
}) {
  return (
    <svg
      viewBox="0 0 300 110"
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <g transform="translate(8,15) scale(0.8)">
        <path
          d="M72.3,29.9 A30 30 0 1 0 72.3,70.1"
          fill="none"
          stroke="currentColor"
          strokeWidth="13"
          strokeLinecap="round"
        />
        <circle cx="83" cy="50" r="8.5" fill="var(--mint)" />
      </g>
      <text
        x="100"
        y="73"
        fontFamily="var(--font-inter), Inter, Arial, sans-serif"
        fontSize="56"
        fontWeight="700"
        fill="currentColor"
      >
        Zyma
      </text>
    </svg>
  );
}

/** Só a enzima (ícone quadrado), para topos compactos. */
export function ZymaIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <path
        d="M72.3,29.9 A30 30 0 1 0 72.3,70.1"
        fill="none"
        stroke="currentColor"
        strokeWidth="13"
        strokeLinecap="round"
      />
      <circle cx="83" cy="50" r="8.5" fill="var(--mint)" />
    </svg>
  );
}
