import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * Escala tipográfica do DS (§1.2), declarada como `--text-*` no theme.css.
 *
 * O `tailwind-merge` só conhece a escala DE FÁBRICA (`text-sm`, `text-lg`…).
 * Diante de `text-overline` ele não vê um tamanho: vê `text-<cor>` — e então
 * uma classe de cor que venha DEPOIS o remove como se fosse conflito.
 *
 * O estrago era silencioso e já estava no ar: `cn("text-h2 tabular-nums",
 * "text-muted")` no KPI do painel entregava o número em 16px em vez dos 24px
 * do token, e o `<th>` da tabela nova saía com 16px sem tracking — maior que
 * a célula de 14px, a mesma hierarquia invertida que o Épico 16 corrigiu.
 * Nada disso aparece em code review: a classe está no código e some no DOM.
 *
 * Registrar a escala aqui conserta os dois e qualquer combinação futura de
 * `text-<escala>` com `text-<cor>` dentro do `cn()`. Mantenha esta lista em
 * sincronia com os tokens `--text-*` do theme.css.
 */
const ESCALA_TIPOGRAFICA = [
  "display",
  "h1",
  "h2",
  "h3",
  "body-lg",
  "body",
  "small",
  "label",
  "overline",
  // Escala de marketing (só o apps/site usa).
  "hero",
  "section",
  "lead",
] as const;

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: [...ESCALA_TIPOGRAFICA] }],
    },
  },
});

/** Combina classes Tailwind resolvendo conflitos (padrão shadcn). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
