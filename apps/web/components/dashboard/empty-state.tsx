import { cn } from "@repo/ui/cn";

/**
 * Empty state padrão (DS §2.9): grafismo molecular + título + 1 linha + CTA.
 * Nada de tela "morta".
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center gap-3 overflow-hidden rounded-lg border border-border bg-surface px-6 py-14 text-center",
        className,
      )}
    >
      {/* Grafismo molecular sutil de fundo. */}
      <svg
        aria-hidden
        viewBox="0 0 400 400"
        fill="none"
        className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 text-primary opacity-[0.06]"
      >
        <g stroke="currentColor" strokeWidth="1.5">
          <path d="M40 120 L130 60" />
          <path d="M130 60 L230 100" />
          <path d="M230 100 L330 40" />
          <path d="M200 180 L130 60" />
          <path d="M200 180 L90 230" />
          <path d="M90 230 L40 120" />
        </g>
        <g fill="currentColor">
          <circle cx="40" cy="120" r="6" />
          <circle cx="130" cy="60" r="8" />
          <circle cx="230" cy="100" r="5" />
          <circle cx="330" cy="40" r="7" />
          <circle cx="200" cy="180" r="6" />
          <circle cx="90" cy="230" r="7" />
        </g>
      </svg>

      {icon && (
        <span
          aria-hidden
          className="inline-flex size-12 items-center justify-center rounded-full bg-sec-container text-on-sec-container [&_svg]:size-6"
        >
          {icon}
        </span>
      )}
      <p className="text-base font-semibold text-text">{title}</p>
      {description && <p className="max-w-sm text-sm text-text-2">{description}</p>}
      {action && <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
