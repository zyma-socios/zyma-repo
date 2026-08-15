import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "./cn";

/* Alert — DS §2.9: aviso persistente. `destructive` para erro global de form. */
const alertVariants = cva(
  "relative w-full rounded-md border px-4 py-3 text-sm [&>svg]:absolute [&>svg]:left-4 [&>svg]:top-3.5 [&>svg]:size-4 [&>svg+div]:pl-7 [&>svg~*]:pl-7",
  {
    variants: {
      variant: {
        default: "border-border bg-surface-2 text-text",
        /**
         * B61 — AVISO, e ele faltava. O mesmo sinal de SLA saía âmbar na fila
         * (`border-l-warning` + `text-warning-strong`) e CINZA no detalhe, que
         * usava `<Alert>` sem variante porque variante de aviso não existia.
         * Mesmo estado, duas cores, na mesma feature.
         *
         * Os tokens já existiam e estavam sendo repetidos à mão: a
         * `theme.css:36` registra `--surface-warning` como "o mesmo color-mix
         * repetido em 3 telas, agora nomeado". Esta variante é o consumidor que
         * faltava para o nome valer alguma coisa.
         *
         * `--warning-strong` e não `--warning` no texto: é a mesma aritmética do
         * B122 — sobre superfície tingida, o `--warning` do tema claro (#b8860b)
         * não sustenta 4,5:1, e o `-strong` (#8a5a12) sustenta. No escuro os dois
         * são o mesmo valor.
         */
        warning:
          "border-warning/40 bg-surface-warning text-warning-strong [&>svg]:text-warning-strong",
        /**
         * B111 — o call-site do editor de capacidades escrevia
         * `bg-[color-mix(in_srgb,var(--mint)_18%,var(--surface))]` inline, byte a
         * byte a mesma expressão do `Badge variant="success"`. Respeitava a regra
         * 6 (consome `var()`), mas era receita do design system reescrita fora
         * dele: quando o `badge.tsx` foi recalibrado no B53, aquele ponto teria
         * ficado para trás em silêncio.
         *
         * A expressão vira variante, e o call-site vira `variant="success"`.
         * Zero mudança de pixel — o que muda é quem é dono da receita.
         */
        success:
          "border-primary/30 bg-[color-mix(in_srgb,var(--mint)_18%,var(--surface))] text-primary [&>svg]:text-primary",
        destructive:
          "border-danger/40 bg-danger/10 text-danger [&>svg]:text-danger",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

/**
 * ⚠️ `ref` É PROP NORMAL AQUI (React 19), e ela existe por um motivo de uso.
 *
 * `role="alert"` faz o leitor de tela FALAR a mensagem — e só isso. Num diálogo
 * rolável, quem apertou o botão do rodapé continua vendo o rodapé, com o erro
 * fora da viewport: o botão parece não ter feito nada. Os formulários do
 * financeiro focam este elemento depois de `setErro` justamente para o erro
 * chegar a quem enxerga também, e sem a `ref` isso não tinha como ser feito.
 *
 * `tabIndex={-1}` fica com o call-site: nem todo alerta precisa receber foco, e
 * um alerta focável na ordem de tabulação seria ruído.
 */
/**
 * ⚠️ `role="alert"` É REGIÃO VIVA ASSERTIVA — E NEM TODO `Alert` É UM ALERTA.
 *
 * O padrão continua `"alert"`, porque a maioria dos usos é erro de formulário ou
 * falha de operação: coisas que PRECISAM interromper o leitor de tela.
 *
 * Mas a caixa também é o componente certo, visualmente, para uma ressalva
 * PERMANENTE de escopo da tela ("o registro desta base começou em X"). Essas não
 * interrompem nada — elas são conteúdo lateral, e anunciá-las de forma assertiva
 * a cada render é ruído para quem usa leitor de tela.
 *
 * `role="note"` é o que a ARIA reserva para conteúdo "parentético ou auxiliar ao
 * conteúdo principal". Foi o que o B108 pediu sem perceber: promover a ressalva
 * para a caixa do design system trouxe junto uma semântica de urgência que a
 * frase não tem — e três testes acusaram, contando `role="alert"` na tela.
 */
export function Alert({
  className,
  variant,
  role = "alert",
  ref,
  ...props
}: React.HTMLAttributes<HTMLDivElement> &
  VariantProps<typeof alertVariants> & { ref?: React.Ref<HTMLDivElement> }) {
  return (
    <div
      ref={ref}
      role={role}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

/**
 * B62 — O NÍVEL DO TÍTULO É DO CALL-SITE, PORQUE SÓ ELE SABE ONDE O ALERTA ESTÁ.
 *
 * Isto renderizava `<h5>` fixo. O alerta aparece embaixo de um `<h1>` (o
 * `PageHeader` da ficha), dentro de um `<h2>` (a `Section`), ou solto numa tela
 * de erro — e em todos os casos a ordem de títulos pulava níveis: h1 → h5,
 * h2 → h5. O axe reprova como `heading-order` (`moderate`, best-practice), e a
 * WCAG 1.3.1 não é violada (a estrutura É programaticamente determinável), mas
 * quem navega por títulos com leitor de tela perde a noção de profundidade.
 *
 * Medido em três telas: `/suporte/[ticketId]`, a ficha do cliente (duas
 * ocorrências) e o `StatePage` de erro/404 dela.
 *
 * ⚠️ O DEFAULT CONTINUA SENDO `h5`, e isso é deliberado. Trocar o padrão mudaria
 * a semântica dos ~20 usos existentes de uma vez, sem ninguém olhar cada tela —
 * e alerta de erro DENTRO de um formulário, que é a maioria deles, não deveria
 * mesmo virar `h2`. Quem sabe o nível certo é quem conhece a página; a prop
 * torna a escolha possível, e é o mesmo desenho do `CardTitle`.
 */
export function AlertTitle({
  className,
  as: Tag = "h5",
  ...props
}: React.HTMLAttributes<HTMLHeadingElement> & {
  /** Nível do título na página. Escolha pelo que vem ANTES dele no documento. */
  as?: "h2" | "h3" | "h4" | "h5" | "h6";
}) {
  return (
    <Tag className={cn("mb-1 font-semibold leading-none", className)} {...props} />
  );
}

export function AlertDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <div className={cn("text-sm leading-relaxed", className)} {...props} />;
}
