/**
 * Indicadores de gestão (Épico 18) — domínio puro.
 *
 * O módulo financeiro registrava bem o passado e não respondia nenhuma das
 * perguntas que um dono de clínica faz. Estes são os poucos indicadores que
 * respondem, e nada além disso: muitos números vagos é pior que poucos certos.
 */

/* ── Ponto de equilíbrio ──────────────────────────────────────────────── */

export interface BreakEven {
  /** Custo fixo do mês, em centavos. */
  fixedCostCents: number;
  /** Ticket médio usado no cálculo, em centavos. */
  averageTicketCents: number;
  /**
   * Consultas necessárias para cobrir o custo fixo, no mix atual.
   * `null` quando não dá para calcular (sem ticket médio ou sem custo fixo).
   */
  consultationsNeeded: number | null;
  /** Quantas já foram realizadas no período. */
  consultationsDone: number;
  /** Quantas faltam. Nunca negativo. */
  remaining: number;
  /** Já cobriu o custo fixo? */
  covered: boolean;
}

/**
 * Quantas consultas, no mix atual, cobrem o custo fixo do mês.
 *
 * É o indicador mais útil para consultório pequeno e o que ninguém oferece.
 * Usa o ticket médio REALIZADO como proxy do mix: projetar com preço de tabela
 * ignoraria descontos e isenções, e daria um alvo otimista demais.
 *
 * O repasse entra como custo, porque dinheiro repassado não cobre aluguel.
 */
export function computeBreakEven(input: {
  fixedCostCents: number;
  averageTicketCents: number;
  consultationsDone: number;
  /** Repasse do período: reduz o quanto cada consulta contribui. */
  payoutCents?: number;
  /** Receita realizada, base para descontar o repasse proporcionalmente. */
  realizedRevenueCents?: number;
}): BreakEven {
  const { fixedCostCents, averageTicketCents, consultationsDone } = input;

  // Contribuição por consulta: ticket médio menos a fatia média de repasse.
  const payout = input.payoutCents ?? 0;
  const revenue = input.realizedRevenueCents ?? 0;
  const payoutRatio = revenue > 0 ? Math.min(1, payout / revenue) : 0;
  const contributionCents = Math.round(averageTicketCents * (1 - payoutRatio));

  const consultationsNeeded =
    fixedCostCents > 0 && contributionCents > 0
      ? Math.ceil(fixedCostCents / contributionCents)
      : null;

  return {
    fixedCostCents,
    averageTicketCents,
    consultationsNeeded,
    consultationsDone,
    remaining:
      consultationsNeeded === null
        ? 0
        : Math.max(0, consultationsNeeded - consultationsDone),
    covered: consultationsNeeded !== null && consultationsDone >= consultationsNeeded,
  };
}

/* ── Ticket médio ─────────────────────────────────────────────────────── */

export interface AverageTicket {
  averageCents: number;
  count: number;
  totalCents: number;
}

/** Ticket médio de um conjunto de receitas realizadas. */
export function computeAverageTicket(
  amountsCents: readonly number[],
): AverageTicket {
  const count = amountsCents.length;
  const totalCents = amountsCents.reduce((sum, v) => sum + v, 0);
  return {
    count,
    totalCents,
    averageCents: count > 0 ? Math.round(totalCents / count) : 0,
  };
}

/* ── Aging de recebíveis ──────────────────────────────────────────────── */

export type AgingBucket = "a_vencer" | "ate_30" | "de_31_a_60" | "acima_60";

export const AGING_LABEL: Record<AgingBucket, string> = {
  a_vencer: "A vencer",
  ate_30: "Vencido até 30 dias",
  de_31_a_60: "Vencido de 31 a 60 dias",
  acima_60: "Vencido há mais de 60 dias",
};

export interface AgingEntry {
  id: string;
  dueDate: Date;
  amountCents: number;
}

export interface AgingResult {
  buckets: Record<AgingBucket, { count: number; totalCents: number; ids: string[] }>;
  totalCents: number;
  overdueCents: number;
}

/**
 * Aging de recebíveis: quem deve e há quanto tempo.
 *
 * O "A receber" de hoje é uma lista sem noção de atraso, e é ali que mora
 * dinheiro parado. As faixas são as usuais de cobrança (a vencer, 30, 60, 60+).
 */
export function computeAging(
  entries: readonly AgingEntry[],
  reference: Date,
): AgingResult {
  const empty = (): { count: number; totalCents: number; ids: string[] } => ({
    count: 0,
    totalCents: 0,
    ids: [],
  });
  const buckets: AgingResult["buckets"] = {
    a_vencer: empty(),
    ate_30: empty(),
    de_31_a_60: empty(),
    acima_60: empty(),
  };

  const startOfDay = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const ref = startOfDay(reference);

  let totalCents = 0;
  let overdueCents = 0;

  for (const e of entries) {
    const days = Math.floor((ref - startOfDay(e.dueDate)) / 86_400_000);
    const key: AgingBucket =
      days <= 0
        ? "a_vencer"
        : days <= 30
          ? "ate_30"
          : days <= 60
            ? "de_31_a_60"
            : "acima_60";
    buckets[key].count += 1;
    buckets[key].totalCents += e.amountCents;
    buckets[key].ids.push(e.id);
    totalCents += e.amountCents;
    if (key !== "a_vencer") overdueCents += e.amountCents;
  }

  return { buckets, totalCents, overdueCents };
}

/* ── Comparação com o período anterior ────────────────────────────────── */

export interface Variation {
  currentCents: number;
  previousCents: number;
  deltaCents: number;
  /** Variação percentual. `null` quando o anterior é zero (não há base). */
  percent: number | null;
}

/**
 * Variação entre dois períodos. Número sozinho não informa; variação informa.
 *
 * Devolve `percent: null` quando a base é zero, em vez de "infinito" ou 100%:
 * crescer a partir do zero não tem percentual honesto, e a UI deve mostrar
 * apenas o valor absoluto nesse caso.
 */
export function computeVariation(
  currentCents: number,
  previousCents: number,
): Variation {
  return {
    currentCents,
    previousCents,
    deltaCents: currentCents - previousCents,
    percent:
      previousCents === 0
        ? null
        : ((currentCents - previousCents) / Math.abs(previousCents)) * 100,
  };
}
