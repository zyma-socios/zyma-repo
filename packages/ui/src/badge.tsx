import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./cn";

/*
 * Badge / status pill — DS §2.4. Sempre cor + TEXTO (nunca só cor).
 * Variantes mapeiam os papéis semânticos; status do prontuário usa `success`
 * (Pronto), `warning` (Em revisão), `info` (Processando), `neutral` (Rascunho).
 *
 * ── B53: a pílula neutra sumia em metade das linhas ──
 *
 * `neutral` usava `bg-surface-2`, e `--table-zebra` é DERIVADO de `--surface-2`
 * (75% dele + 25% de `--surface`). Contra a listra, a pílula dava **1,03:1 no
 * claro e 1,04:1 no escuro** — ou seja, desaparecia. Como a coluna "Tipo" de
 * `/avisos` usa `neutral` em 100% das linhas, metade da tabela mostrava pílula e
 * metade parecia texto solto.
 *
 * Não é falha WCAG — o texto carrega a informação, e a 1.4.11 não alcança
 * decoração de rótulo. É ritmo visual quebrado, que é pior de diagnosticar
 * justamente por não acusar em ferramenta nenhuma.
 *
 * A correção põe `neutral` na MESMA construção das irmãs (`color-mix` de uma
 * cor semântica com a superfície), em vez de reusar um token que a zebra também
 * usa. Medido com `contrast_check.py`:
 *
 *              claro                  escuro
 *   vs zebra   1,03 → 1,19            1,04 → 1,29
 *   vs surface 1,06 → 1,28            1,10 → 1,41
 *   texto      (text-2) 7,32:1        (text-2) 7,10:1
 *
 * Uma borda hairline foi descartada: `--border` contra a zebra dá 1,10 (claro) e
 * 1,21 (escuro) — acrescentaria um traço quase tão invisível quanto o problema.
 */
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap [&_svg]:size-3",
  {
    variants: {
      variant: {
        neutral:
          "bg-[color-mix(in_srgb,var(--muted)_18%,var(--surface))] text-text-2",
        primary: "bg-sec-container text-on-sec-container",
        success:
          "bg-[color-mix(in_srgb,var(--mint)_18%,var(--surface))] text-primary",
        /*
         * ⚠️ B159 — 15% → 24%, E O 24 É TETO, NÃO PREFERÊNCIA.
         *
         * A 15% o selo dava **1,17:1 contra o card** no claro: pílula que não se
         * distingue do fundo lê como texto solto e perde a função de saltar. Não
         * é falha WCAG (o TEXTO sempre passou), é o mesmo sintoma que o B53
         * corrigiu no `neutral`. Mordia mais aqui porque a D68 pôs este selo como
         * a defesa contra "receita de teste exibida sem aviso".
         *
         * Medido canal a canal, resolvendo o `color-mix`:
         *
         *                  claro                    escuro
         *   fundo×surface  1,17 → **1,29**          1,38 → **1,75**
         *   texto×fundo    5,06 → **4,59** ✅ AA     7,21 → **5,71** ✅ AA
         *
         * 1,29 é exatamente a régua que o B53 deixou (`neutral` a 1,28).
         *
         * ⚠️ E 24% é o TETO no tema claro: a 28% o texto cai para **4,39** e
         * reprova a AA. Subir a pílula custa contraste do texto, e o texto é o
         * canal que de fato informa — quem for mexer nisto de novo mede os dois.
         */
        warning:
          "bg-[color-mix(in_srgb,var(--warning)_24%,var(--surface))] text-warning-strong",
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
