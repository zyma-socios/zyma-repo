/**
 * Grafismo de rede molecular (reaproveitado da landing): nós + ligações em
 * currentColor, com pulso lento de opacidade nos nós (desligado em
 * prefers-reduced-motion via CSS). Decorativo: aria-hidden + pointer-events-none.
 */
export function MolecularBackdrop({ subtle = false }: { subtle?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <svg
        viewBox="0 0 400 400"
        fill="none"
        className={`absolute -right-20 -top-16 h-[420px] w-[420px] text-current md:h-[520px] md:w-[520px] ${
          subtle ? "opacity-[0.05]" : "opacity-[0.14]"
        }`}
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
        <g fill="currentColor" className="molecule-nodes">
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

      <svg
        viewBox="0 0 100 100"
        fill="none"
        className={`absolute -bottom-44 -left-36 h-[440px] w-[440px] text-current ${
          subtle ? "opacity-[0.04]" : "opacity-[0.1]"
        }`}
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
