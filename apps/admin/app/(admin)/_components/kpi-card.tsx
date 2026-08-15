import { ArrowDownRight, ArrowRight, ArrowUpRight, Info, type LucideIcon } from "lucide-react";
import { cn } from "@repo/ui/cn";

/**
 * Card de KPI do painel (sprint 5) — extraído de `(admin)/page.tsx`, onde era
 * local e não podia ser reusado, e agora servindo também a faixa de métricas do
 * detalhe do cliente.
 *
 * > Por que não reusar o `MetricCard` da ficha de paciente: ele vive em
 * > `apps/web/components/dashboard/` e o admin não atravessa fronteira de app.
 * > Consolidar os dois em `packages/ui` é a mudança certa a prazo e NÃO é deste
 * > sprint — mexeria em 9 call-sites do web sem fechar nenhum bug da fila.
 *
 * ## Anatomia (design-dashboards/cards-e-graficos.md)
 *
 * Ícone identificador · label + valor · delta · no máximo UMA linha extra.
 *
 * ## O delta, e as duas armadilhas que ele evita
 *
 * 1. **Cor nunca é canal único.** A variação vem em três canais juntos — seta,
 *    sinal no número e cor — porque cor sozinha falha para ~8% dos homens e
 *    viola SC 1.4.1.
 * 2. **Direção ROTULADA, não só colorida.** Seta verde em "Gastos" é ambígua:
 *    gasto subindo pode ser bom (mais uso do produto) ou ruim (custo fora de
 *    controle). A SPEC nomeia essa armadilha, e a saída é o `tone: "neutro"` +
 *    uma `nota` dizendo o que a direção significa. Cor semântica só entra onde
 *    subir é inequivocamente bom.
 *
 * ## E onde NÃO há delta, o card diz por quê
 *
 * Duas das quatro métricas do Início não têm comparação possível, e isso não é
 * lacuna de implementação:
 *
 *   - **Ganhos (MRR)** é cálculo do estado ATUAL das assinaturas. Não existe
 *     snapshot histórico de preço e assinatura (DIV2), então "MRR do mês
 *     passado" teria de ser reconstruído a partir do que existe hoje — e o
 *     resultado seria um número plausível e falso.
 *   - **Assinaturas ativas** é contagem instantânea, pelo mesmo motivo.
 *
 * A REGRA-MÃE desta tela é que nenhum número é inventado. Um card que mostra
 * "—" com o motivo à vista é honesto; um que mostra "↑4%" derivado de nada é
 * pior do que não ter card. Daí a prop `semComparacao`.
 */

const NUM_FMT = new Intl.NumberFormat("pt-BR");
const PCT_FMT = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

export type KpiDelta = {
  /** Valor do período corrente, na unidade crua (centavos, contagem…). */
  atual: number;
  /** Mesmo valor no período anterior. */
  anterior: number;
  /** Base abreviada da comparação. Ex.: "vs mês ant.". */
  base: string;
  /**
   * Como a variação é apresentada: `percentual` para valores contínuos (custo),
   * `absoluto` para contagens pequenas — "↑ 2" informa mais que "↑ 200%" quando
   * o mês anterior teve 1 cliente novo.
   */
  formato: "percentual" | "absoluto";
  /**
   * O que a direção SIGNIFICA. Obrigatório em `tone: "neutro"`: é o que
   * desambigua a seta quando subir não é nem bom nem ruim.
   */
  nota?: { subiu: string; caiu: string };
  /**
   * `neutro` = sem cor semântica (a seta não julga) · `positivo` = subir é bom
   * e ganha a cor de sucesso.
   */
  tone: "neutro" | "positivo";
};

export function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  valueMuted = false,
  delta,
  semComparacao,
  footer,
}: {
  label: string;
  value: string;
  /** UMA linha extra, no máximo — e só se acionável. */
  hint?: string;
  icon: LucideIcon;
  /** Valor em tom apagado: usado pelo estado "não configurado". */
  valueMuted?: boolean;
  delta?: KpiDelta;
  /** Motivo da ausência de comparação. Mutuamente exclusivo com `delta`. */
  semComparacao?: string;
  /** Bloco livre no pé do card (ex.: o caminho para resolver uma pendência). */
  footer?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-6 shadow-soft">
      <div className="flex items-center justify-between gap-2">
        <span className="text-overline uppercase text-text-2">{label}</span>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-surface-2 text-primary">
          <Icon aria-hidden className="size-5" strokeWidth={1.75} />
        </span>
      </div>

      <p className={cn("text-h2 tabular-nums", valueMuted ? "text-muted" : "text-text")}>
        {value}
      </p>

      {delta ? <DeltaLine delta={delta} /> : null}

      {semComparacao ? (
        <p className="flex items-start gap-1.5 text-xs text-muted">
          <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} />
          <span>{semComparacao}</span>
        </p>
      ) : null}

      {hint ? <p className="text-small text-muted">{hint}</p> : null}
      {footer}
    </div>
  );
}

/**
 * A linha de variação. Três canais (seta + sinal + cor) e a base sempre visível:
 * delta sem base ("+12%" de quê?) não informa nada.
 */
function DeltaLine({ delta }: { delta: KpiDelta }) {
  const diff = delta.atual - delta.anterior;

  // Base zero não é "aumento de 100%": é ausência de base. Dizer isso é mais
  // barato que um percentual que ninguém consegue interpretar.
  if (delta.anterior === 0 && delta.formato === "percentual") {
    return (
      <p className="flex items-start gap-1.5 text-xs text-muted">
        <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} />
        <span>Sem base de comparação — o período anterior não teve registro.</span>
      </p>
    );
  }

  const subiu = diff > 0;
  const igual = diff === 0;
  const Seta = igual ? ArrowRight : subiu ? ArrowUpRight : ArrowDownRight;

  const magnitude =
    delta.formato === "percentual"
      ? `${PCT_FMT.format(Math.abs((diff / delta.anterior) * 100))}%`
      : NUM_FMT.format(Math.abs(diff));

  // O sinal vai no texto, não só na seta: é o canal que sobrevive ao leitor de
  // tela e à impressão em preto e branco.
  const sinal = igual ? "" : subiu ? "+" : "−";

  const cor =
    delta.tone === "positivo" && !igual
      ? subiu
        ? "text-primary"
        : "text-muted"
      : "text-text-2";

  const nota = igual ? null : subiu ? delta.nota?.subiu : delta.nota?.caiu;

  return (
    <p className={cn("flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs", cor)}>
      <span className="inline-flex items-center gap-1 font-medium tabular-nums">
        <Seta aria-hidden className="size-3.5 shrink-0" strokeWidth={2} />
        {igual ? "estável" : `${sinal}${magnitude}`}
      </span>
      <span className="text-muted">{delta.base}</span>
      {nota ? <span className="text-muted">· {nota}</span> : null}
    </p>
  );
}

/** Grade da faixa de métricas — mesmos degraus em todas as telas do painel. */
const KPI_GRID: Record<3 | 4, string> = {
  /*
   * ⚠️ B205 — O DEGRAU DE 2 COLUNAS FALTAVA, e ele é o que salva a faixa entre
   * 640 e 767px.
   *
   * Era `grid-cols-1 sm:grid-cols-3`: a partir de 640px a faixa saltava direto
   * para três colunas de **186,7px**, com cards de **251,6px de altura** — três
   * torres estreitas de texto. A régua já estava escrita na variante de 4
   * colunas, logo abaixo ("o card tem delta + linha extra e NÃO cabe na variante
   * compacta em ~165px"); 186,7px é o mesmo problema com 20px a mais.
   *
   * Não era defeito de quem reusou o componente: é fraqueza do degrau, e ela só
   * apareceu quando três cards com `semComparacao` e `hint` de duas linhas
   * caíram na mesma faixa.
   */
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  // 1 por linha no celular de propósito: o card tem delta + linha extra e NÃO
  // cabe na variante compacta em ~165px (design-dashboards/mobile.md).
  4: "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4",
};

export function KpiGrid({
  columns,
  children,
}: {
  columns: 3 | 4;
  children: React.ReactNode;
}) {
  return <div className={cn("grid gap-4", KPI_GRID[columns])}>{children}</div>;
}
