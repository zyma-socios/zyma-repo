/**
 * Grafismo abstrato do hero: rede molecular (nós + ligações) e a enzima da
 * marca em escala grande. SVG inline em currentColor + um véu radial em
 * gradiente: ~2 kB, zero JS, se adapta aos dois temas sozinho.
 * Decorativo: aria-hidden e pointer-events-none.
 */
export function HeroBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {/* Véu radial no topo. Gradiente pré-difuso, sem filtro de blur (caro de pintar). */}
      {/* Camada mais ao fundo: move pouco (8px no extremo). O wrapper carrega
          a paralaxe para nao brigar com o -translate-x-1/2 que centraliza. */}
      <div
        className="absolute inset-0"
        style={{ transform: "translate3d(calc(var(--mx, 0) * 8px), calc(var(--my, 0) * 8px), 0)" }}
      >
        <div className="absolute -top-40 left-1/2 h-[420px] w-[760px] -translate-x-1/2 bg-radial from-mint/15 to-transparent to-70% dark:from-mint/[0.06]" />
      </div>

      {/* Rede molecular, canto superior direito. */}
      <svg
        viewBox="0 0 400 400"
        fill="none"
        className="absolute -right-20 -top-16 h-[420px] w-[420px] text-primary opacity-[0.08] dark:opacity-[0.1] md:-right-10 md:h-[520px] md:w-[520px]"
        style={{ transform: "translate3d(calc(var(--mx, 0) * 22px), calc(var(--my, 0) * 22px), 0)" }}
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
          <path d="M90 230 L160 300" />
          <path d="M160 300 L280 320" />
          <path d="M280 320 L300 220" />
          <path d="M280 320 L360 260" />
          <path d="M360 260 L370 150" />
        </g>
        <g fill="currentColor">
          <circle cx="40" cy="120" r="6" />
          <circle cx="130" cy="60" r="8" />
          <circle cx="230" cy="100" r="5" />
          <circle cx="330" cy="40" r="7" />
          <circle cx="370" cy="150" r="5" />
          <circle cx="300" cy="220" r="8" />
          <circle cx="200" cy="180" r="6" />
          <circle cx="90" cy="230" r="7" />
          <circle cx="160" cy="300" r="5" />
          <circle cx="280" cy="320" r="7" />
          <circle cx="360" cy="260" r="5" />
        </g>
      </svg>

      {/* Enzima da marca em escala grande, canto inferior esquerdo. */}
      <svg
        viewBox="0 0 100 100"
        fill="none"
        className="absolute -bottom-44 -left-36 h-[440px] w-[440px] text-primary opacity-[0.06] dark:opacity-[0.08]"
        style={{
          transform:
            "translate3d(calc(var(--mx, 0) * 14px), calc(var(--my, 0) * 14px), 0)",
        }}
      >
        <path
          d="M72.3,29.9 A30 30 0 1 0 72.3,70.1"
          fill="none"
          stroke="currentColor"
          strokeWidth="13"
          strokeLinecap="round"
        />
        <circle cx="83" cy="50" r="8.5" fill="currentColor" />
      </svg>
    </div>
  );
}
