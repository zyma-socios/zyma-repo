import { Card } from "@repo/ui/card";
import { cn } from "@repo/ui/cn";

/** Metric card — ícone + label + número grande (handoff §5 + feedback). */
export function MetricCard({
  label,
  value,
  icon,
  hint,
  acao,
  className,
}: {
  label: string;
  value: number | string;
  icon?: React.ReactNode;
  /** Ajuda contextual ao lado do rótulo (InfoHint) — métrica com definição
   *  implícita não é auto-evidente (Épico 16, Bloco 5.1). */
  hint?: React.ReactNode;
  /**
   * Ação no cabeçalho do cartão — hoje só o `<AskAboutButton>` (Sprint 6).
   *
   * ☠️ ELA OCUPA O LUGAR DO ÍCONE, NÃO UMA VAGA NOVA, e é isso que cumpre o
   * `AC-6.1.5`: a fileira do cabeçalho continua com dois itens (rótulo à
   * esquerda, um quadrado de 32px à direita), então a 375px o número não é
   * empurrado para outra linha. O ícone é `aria-hidden`, decoração pura; trocar
   * decoração por affordance no mesmo espaço é ganho, não perda.
   *
   * ⚠️ Passar `acao` E `icon` juntos mostra só a ação, de propósito: dois
   * quadrados no cabeçalho de um cartão de `min-w-44` é onde a densidade
   * quebra, e "some sem avisar" é pior que "não cabem os dois".
   */
  acao?: React.ReactNode;
  className?: string;
}) {
  return (
    <Card
      className={cn(
        "group flex flex-col gap-2 p-6 transition-[transform,box-shadow,border-color] duration-150 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-sm motion-reduce:hover:translate-y-0",
        /*
         * ☠️ COM AÇÃO, O RESPIRO LATERAL CAI DE 24px PARA 16px NO CELULAR — e
         * este número saiu de medição, não de gosto.
         *
         * O `evaluator` reprovou o `AC-6.1.5` medindo a **360px**, a largura de
         * Android mais comum: o botão devolvia o rótulo para 3 linhas de novo
         * (cabeçalho 63px), os mesmos números do defeito que o gate de design já
         * tinha consertado a 375px. A margem lá era de ~7px de cartão, e 360 fica
         * do lado errado dela. O dono emendou o critério para 360px.
         *
         * Medido no cartão "Recebido no período" (`MetricGrid columns={5}`, que é
         * `grid-cols-2` no celular), linhas do rótulo:
         *
         *          320px   344px   360px   375px+
         *   sem botão   2       2       2       2
         *   p-6         3       3       3       2   ⛔
         *   px-4        3       2       2       2   ✅
         *
         * ⛔ **320px continua com 3 linhas, e isso está DECLARADO** (é o iPhone
         * SE de 1ª/2ª geração). Só `px-3` o salvaria, e 12px de respiro lateral
         * num cartão é apertado demais para pagar por um viewport abaixo da régua
         * que o dono fixou. Quem quiser 320px mexe aqui sabendo o preço.
         *
         * ⚠️ **Só no celular e só com `acao`**: do `sm` para cima volta a `p-6`,
         * e cartão sem botão não muda em largura nenhuma — as outras telas que
         * usam `MetricCard` não foram tocadas.
         *
         * ⛔ Uma variante com o botão FLUTUANTE (`float: right` dentro do rótulo)
         * foi medida e é PIOR: a primeira linha fica estreita demais e o rótulo
         * vai a 3,52 linhas a 320px.
         */
        acao && "px-4 sm:px-6",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-small text-text-2">
          {label}
          {/*
            ☠️ COM `acao` E `hint` JUNTOS, O HINT DESCE PARA A LINHA DO NÚMERO —
            e esta regra saiu de MEDIÇÃO, não de gosto.

            Gate `conserta-design-ruim` do sprint 6, a 375px, no cartão
            "Recebido no período" dentro do `MetricGrid columns={5}` (que é
            `grid-cols-2` no celular, ou seja 165,5px de cartão):

              rótulo + hint, sem ação ......... 2 linhas · cabeçalho 42px
              rótulo + hint + ação ............ 3 linhas · cabeçalho 63px  ⛔
              rótulo + ação, hint no número ... 2 linhas · cabeçalho 42px  ✅

            Quer dizer: os três não cabem, e com os três o `AC-6.1.5`
            ("não acrescenta linha") REPROVA. Descer o hint devolve a geometria
            exata de antes do botão — cartão de 164px nos dois casos, número na
            mesma altura.

            ⚠️ A REGRA MORA AQUI, e não em cada chamada, porque a alternativa é
            cada tela decidir por conta e três delas decidirem errado. O
            componente é quem sabe que os dois ocupam o mesmo lado.

            ⛔ Duas saídas foram medidas e RECUSADAS: botão `absolute` no canto
            devolve as 2 linhas mas fica POR CIMA do rótulo (sobreposição
            confirmada por `getClientRects`), e apagar o hint perde a ajuda que
            o Épico 16 pôs ali de propósito.
          */}
          {!acao && hint}
        </span>
        {acao ??
          (icon && (
            <span
              aria-hidden
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-sec-container text-on-sec-container transition-transform duration-150 group-hover:scale-110 motion-reduce:group-hover:scale-100 [&_svg]:size-4"
            >
              {icon}
            </span>
          ))}
      </div>
      {/* Um degrau abaixo no celular (Épico 20, Bloco 4): 30px de número num
          card de meia largura empurrava valor em reais para duas linhas. */}
      {/* A outra metade da regra acima: com ação, o hint acompanha o NÚMERO.
          Medido a 375px — o número continua em UMA linha e o cartão mantém os
          mesmos 164px. */}
      {acao && hint ? (
        <span className="flex items-center gap-1.5">
          <span className="text-2xl font-bold tabular-nums text-text sm:text-3xl">
            {value}
          </span>
          {hint}
        </span>
      ) : (
        <span className="text-2xl font-bold tabular-nums text-text sm:text-3xl">
          {value}
        </span>
      )}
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
