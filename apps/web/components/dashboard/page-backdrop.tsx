/**
 * Fundo decorativo das páginas do app: rede molecular + anéis geométricos e
 * um véu radial, tudo em tokens e opacidade baixa. `pointer-events-none` e
 * aria-hidden — pura decoração (regra do produto: fundo nunca "liso").
 */
export function PageBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="absolute -top-32 left-1/2 h-[360px] w-[720px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,var(--sec-container),transparent)] opacity-25 dark:opacity-10" />

      <svg
        viewBox="0 0 400 400"
        fill="none"
        className="absolute -right-24 top-10 h-[380px] w-[380px] text-primary opacity-[0.05] dark:opacity-[0.07]"
      >
        <g stroke="currentColor" strokeWidth="1.5">
          <path d="M40 120 L130 60" />
          <path d="M130 60 L230 100" />
          <path d="M230 100 L330 40" />
          <path d="M330 40 L370 150" />
          <path d="M370 150 L300 220" />
          <path d="M300 220 L200 180" />
          <path d="M200 180 L130 60" />
          <path d="M200 180 L90 230" />
          <path d="M90 230 L40 120" />
        </g>
        <g fill="currentColor" className="molecule-nodes">
          <circle cx="40" cy="120" r="6" />
          <circle cx="130" cy="60" r="8" />
          <circle cx="230" cy="100" r="5" />
          <circle cx="330" cy="40" r="7" />
          <circle cx="370" cy="150" r="5" />
          <circle cx="300" cy="220" r="8" />
          <circle cx="200" cy="180" r="6" />
          <circle cx="90" cy="230" r="7" />
        </g>
      </svg>

      {/* Anéis concêntricos (eco da enzima da marca), canto inferior esquerdo. */}
      <svg
        viewBox="0 0 200 200"
        fill="none"
        className="absolute -bottom-28 -left-24 h-[320px] w-[320px] text-primary opacity-[0.05] dark:opacity-[0.07]"
      >
        <circle cx="100" cy="100" r="96" stroke="currentColor" strokeWidth="1" />
        <circle cx="100" cy="100" r="72" stroke="currentColor" strokeWidth="1" strokeDasharray="4 6" />
        <circle cx="100" cy="100" r="48" stroke="currentColor" strokeWidth="1" />
        <circle cx="152" cy="100" r="5" fill="currentColor" />
      </svg>

      {/* Linhas finas horizontais no terço inferior. */}
      <svg
        viewBox="0 0 600 120"
        fill="none"
        preserveAspectRatio="none"
        className="absolute bottom-24 right-10 h-24 w-72 text-primary opacity-[0.06] dark:opacity-[0.08]"
      >
        <path d="M0 20 H600" stroke="currentColor" strokeWidth="1" strokeDasharray="1 10" />
        <path d="M60 60 H600" stroke="currentColor" strokeWidth="1" strokeDasharray="1 10" />
        <path d="M0 100 H480" stroke="currentColor" strokeWidth="1" strokeDasharray="1 10" />
      </svg>
    </div>
  );
}
