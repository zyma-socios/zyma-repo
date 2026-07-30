import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./cn";

/*
 * Badge / status pill — DS §2.4. Sempre cor + TEXTO (nunca só cor).
 * Variantes mapeiam os papéis semânticos; status do prontuário usa `success`
 * (Pronto), `warning` (Em revisão), `info` (Processando), `neutral` (Rascunho).
 */
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap [&_svg]:size-3",
  {
    variants: {
      variant: {
        neutral: "bg-surface-2 text-text-2",
        primary: "bg-sec-container text-on-sec-container",
        success:
          "bg-[color-mix(in_srgb,var(--mint)_18%,var(--surface))] text-primary",
        warning:
          "bg-[color-mix(in_srgb,var(--warning)_15%,var(--surface))] text-warning-strong",
        info: "bg-[color-mix(in_srgb,var(--info)_14%,var(--surface))] text-info",
        danger:
          "bg-[color-mix(in_srgb,var(--danger)_12%,var(--surface))] text-danger",
      },
    },
    defaultVariants: { variant: "neutral" },
  },
);

export function Badge({
  className,
  variant,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
