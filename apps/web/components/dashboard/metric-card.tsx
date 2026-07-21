import { Card } from "@repo/ui/card";
import { cn } from "@repo/ui/cn";

/** Metric card — ícone + label + número grande (handoff §5 + feedback). */
export function MetricCard({
  label,
  value,
  icon,
  hint,
  className,
}: {
  label: string;
  value: number | string;
  icon?: React.ReactNode;
  /** Ajuda contextual ao lado do rótulo (InfoHint) — métrica com definição
   *  implícita não é auto-evidente (Épico 16, Bloco 5.1). */
  hint?: React.ReactNode;
  className?: string;
}) {
  return (
    <Card
      className={cn(
        "group flex flex-col gap-2 p-6 transition-[transform,box-shadow,border-color] duration-150 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-sm motion-reduce:hover:translate-y-0",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-small text-text-2">
          {label}
          {hint}
        </span>
        {icon && (
          <span
            aria-hidden
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-sec-container text-on-sec-container transition-transform duration-150 group-hover:scale-110 motion-reduce:group-hover:scale-100 [&_svg]:size-4"
          >
            {icon}
          </span>
        )}
      </div>
      {/* Um degrau abaixo no celular (Épico 20, Bloco 4): 30px de número num
          card de meia largura empurrava valor em reais para duas linhas. */}
      <span className="text-2xl font-bold tabular-nums text-text sm:text-3xl">
        {value}
      </span>
    </Card>
  );
}

/**
 * Grade de métricas — o COMPONENTE já era único (MetricCard), a GRADE não
 * (Épico 20, Bloco 4). Havia `grid-cols-2 lg:grid-cols-5`,
 * `sm:grid-cols-2 lg:grid-cols-4` e `sm:grid-cols-3`, com `gap` 3 num lugar e
 * 4 em outro. O caso ruim era o de 5 cards: em `grid-cols-2` entre 768 e
 * 1024px sobrava um card órfão na terceira linha.
 *
 * Regra: 2 colunas no celular, um degrau intermediário em `md` que evita a
 * órfã, e a contagem cheia em `lg`.
 */
const METRIC_GRID: Record<3 | 4 | 5 | 6, string> = {
  3: "grid-cols-2 md:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
  5: "grid-cols-2 md:grid-cols-3 lg:grid-cols-5",
  6: "grid-cols-2 md:grid-cols-3 lg:grid-cols-6",
};

export function MetricGrid({
  columns,
  className,
  children,
}: {
  /** Quantos cards a grade tem — define os degraus, não o `grid-cols` cru. */
  columns: 3 | 4 | 5 | 6;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("grid gap-3 sm:gap-4", METRIC_GRID[columns], className)}>
      {children}
    </div>
  );
}
