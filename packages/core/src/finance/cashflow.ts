/**
 * Agregações de fluxo de caixa (Financeiro v2) — funções puras sobre o ledger.
 *
 * Convenções do ledger (schema FinanceTransaction):
 * - amountCents positivo, exceto a perna de SAÍDA de TRANSFERENCIA (negativa).
 * - Entrada efetiva de uma RECEITA = amount - fee (líquido de taxa de cartão).
 * - REALIZADO conta na data do pagamento (paidAt); PREVISTO na do vencimento.
 * - Transferências NÃO entram no fluxo consolidado (soma zero entre contas),
 *   mas entram no saldo POR CONTA.
 */

export interface LedgerEntry {
  type: "RECEITA" | "DESPESA" | "TRANSFERENCIA";
  status: "PREVISTO" | "REALIZADO";
  amountCents: number;
  feeCents: number;
  dueDate: Date;
  paidAt: Date | null;
  accountId?: string | null;
}

export interface DailyCashflowPoint {
  /** yyyy-MM-dd (fuso local). */
  date: string;
  realizadoInCents: number;
  realizadoOutCents: number;
  previstoInCents: number;
  previstoOutCents: number;
  /** Saldo REALIZADO acumulado desde o início do período (+ abertura). */
  accumulatedCents: number;
  /**
   * Último dia do bloco, quando o ponto representa mais de um dia
   * (ver `rollupCashflow`). Ausente na série diária.
   */
  endDate?: string;
}

export interface MonthlyCashflowPoint {
  /** yyyy-MM. */
  month: string;
  realizadoInCents: number;
  realizadoOutCents: number;
  previstoInCents: number;
  previstoOutCents: number;
  /** Resultado realizado do mês (entradas - saídas). */
  resultCents: number;
}

export const dayKey = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const monthKeyOf = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** Data efetiva do lançamento: pagamento quando REALIZADO, senão vencimento. */
export function effectiveDate(entry: LedgerEntry): Date {
  return entry.status === "REALIZADO" && entry.paidAt ? entry.paidAt : entry.dueDate;
}

/** Valor que efetivamente entra/sai do caixa (líquido de taxa para receitas). */
function flowValue(
  entry: Pick<LedgerEntry, "type" | "amountCents" | "feeCents">,
): number {
  if (entry.type === "RECEITA") return entry.amountCents - (entry.feeCents ?? 0);
  return entry.amountCents;
}

/**
 * Resultado REALIZADO de uma lista de lançamentos: entradas − saídas, líquido
 * de taxa e ignorando transferências. É a MESMA regra de `cashflowTotals`
 * (`resultCents`), mas sobre lançamentos crus — sem passar por `aggregateDaily`,
 * que reagrupa por dia no fuso DO PROCESSO e reintroduziria o deslocamento de
 * fuso do B9 quando a janela é um único dia da clínica.
 *
 * Serve ao KPI "Caixa de hoje" do Início: a query já recorta [início, fim) do
 * dia no fuso da clínica pela `paidAt`, então aqui só resta somar o fluxo dos
 * lançamentos que caíram nessa janela. Positivo = o caixa fecha no azul.
 */
export function realizedResultCents(
  entries: readonly Pick<
    LedgerEntry,
    "type" | "status" | "amountCents" | "feeCents"
  >[],
): number {
  let net = 0;
  for (const entry of entries) {
    // Só o que efetivamente movimentou o caixa; previsto e transferência (soma
    // zero entre contas) não entram no "fechou o dia".
    if (entry.status !== "REALIZADO" || entry.type === "TRANSFERENCIA") continue;
    const value = flowValue(entry);
    net += entry.type === "RECEITA" ? value : -value;
  }
  return net;
}

/**
 * Série diária do período [from, to]: entradas/saídas previsto vs realizado e
 * saldo realizado acumulado (partindo de `openingCents`). Todos os dias do
 * intervalo aparecem, mesmo zerados (gráfico contínuo).
 */
export function aggregateDaily(
  entries: readonly LedgerEntry[],
  from: Date,
  to: Date,
  openingCents = 0,
): DailyCashflowPoint[] {
  const buckets = new Map<string, DailyCashflowPoint>();
  const cursor = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  while (cursor <= end) {
    buckets.set(dayKey(cursor), {
      date: dayKey(cursor),
      realizadoInCents: 0,
      realizadoOutCents: 0,
      previstoInCents: 0,
      previstoOutCents: 0,
      accumulatedCents: 0,
    });
    cursor.setDate(cursor.getDate() + 1);
  }

  for (const entry of entries) {
    if (entry.type === "TRANSFERENCIA") continue;
    const bucket = buckets.get(dayKey(effectiveDate(entry)));
    if (!bucket) continue;
    const value = flowValue(entry);
    if (entry.status === "REALIZADO") {
      if (entry.type === "RECEITA") bucket.realizadoInCents += value;
      else bucket.realizadoOutCents += value;
    } else {
      if (entry.type === "RECEITA") bucket.previstoInCents += value;
      else bucket.previstoOutCents += value;
    }
  }

  let running = openingCents;
  const points = [...buckets.values()];
  for (const point of points) {
    running += point.realizadoInCents - point.realizadoOutCents;
    point.accumulatedCents = running;
  }
  return points;
}

/**
 * Comparativo mensal dos últimos `count` meses TERMINANDO em `lastMonth`
 * (inclusive). Realizado por paidAt; previsto por dueDate.
 */
export function aggregateMonthly(
  entries: readonly LedgerEntry[],
  lastMonth: Date,
  count = 12,
): MonthlyCashflowPoint[] {
  const months: MonthlyCashflowPoint[] = [];
  const index = new Map<string, MonthlyCashflowPoint>();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(lastMonth.getFullYear(), lastMonth.getMonth() - i, 1);
    const point: MonthlyCashflowPoint = {
      month: monthKeyOf(d),
      realizadoInCents: 0,
      realizadoOutCents: 0,
      previstoInCents: 0,
      previstoOutCents: 0,
      resultCents: 0,
    };
    months.push(point);
    index.set(point.month, point);
  }

  for (const entry of entries) {
    if (entry.type === "TRANSFERENCIA") continue;
    const point = index.get(monthKeyOf(effectiveDate(entry)));
    if (!point) continue;
    const value = flowValue(entry);
    if (entry.status === "REALIZADO") {
      if (entry.type === "RECEITA") point.realizadoInCents += value;
      else point.realizadoOutCents += value;
    } else {
      if (entry.type === "RECEITA") point.previstoInCents += value;
      else point.previstoOutCents += value;
    }
  }

  for (const point of months) {
    point.resultCents = point.realizadoInCents - point.realizadoOutCents;
  }
  return months;
}

/**
 * Totais do período a partir da série diária já agregada (Épico 28).
 *
 * Existe porque o gráfico passou a ser o topo do painel, e gráfico sem número
 * obriga a pessoa a estimar altura de barra para responder "sobrou quanto?".
 * O resultado do período vira a manchete; o desenho explica como se chegou
 * nele.
 *
 * Deriva da MESMA série que o gráfico desenha, de propósito: somar de novo a
 * partir do ledger seria uma segunda fonte de verdade, e no dia em que as
 * duas divergissem o usuário veria um total que não bate com o desenho logo
 * abaixo — o pior tipo de bug em tela de dinheiro.
 */
export interface CashflowTotals {
  realizadoInCents: number;
  realizadoOutCents: number;
  previstoInCents: number;
  previstoOutCents: number;
  /** Entradas menos saídas, só REALIZADO: o resultado do período. */
  resultCents: number;
  /** Resultado se todo o previsto se confirmar (realizado + previsto). */
  projectedResultCents: number;
  /** Saldo acumulado no último dia da série (0 quando não há série). */
  closingCents: number;
}

/**
 * Agrupa a série diária em blocos de `size` dias (Épico 28).
 *
 * Serve ao CELULAR. Trinta e um dias com duas séries cabem em ~213px de área
 * de desenho num aparelho de 375px: são 6,9px por dia para duas barras, ou
 * seja, barra de ~2,9px. Engrossar o fator não resolve — não há pixel para
 * distribuir. O que resolve é mostrar MENOS pontos: cinco blocos semanais na
 * mesma largura dão barras de ~20px, que é uma barra que se enxerga.
 *
 * Isso é redução de densidade, não perda de informação: o total do período
 * continua o mesmo (a manchete sai de `cashflowTotals` sobre a série DIÁRIA),
 * e a tabela sr-only continua listando o bloco com as datas de início e fim.
 *
 * ⚠️ `accumulatedCents` é ESTOQUE, não fluxo: o saldo do bloco é o do ÚLTIMO
 * dia dele, nunca a soma dos saldos diários. Somar saldo acumulado produziria
 * um número que não existe em lugar nenhum — é o erro clássico de agrupar
 * série temporal, e é o que o teste fixa.
 */
export function rollupCashflow(
  points: readonly DailyCashflowPoint[],
  size: number,
): DailyCashflowPoint[] {
  if (size <= 1 || points.length === 0) return [...points];

  const blocks: DailyCashflowPoint[] = [];
  for (let i = 0; i < points.length; i += size) {
    const slice = points.slice(i, i + size);
    const first = slice[0]!;
    const last = slice[slice.length - 1]!;
    blocks.push({
      date: first.date,
      // Bloco de um dia só (a sobra da última divisão) não vira intervalo.
      ...(slice.length > 1 ? { endDate: last.date } : {}),
      realizadoInCents: slice.reduce((s, p) => s + p.realizadoInCents, 0),
      realizadoOutCents: slice.reduce((s, p) => s + p.realizadoOutCents, 0),
      previstoInCents: slice.reduce((s, p) => s + p.previstoInCents, 0),
      previstoOutCents: slice.reduce((s, p) => s + p.previstoOutCents, 0),
      accumulatedCents: last.accumulatedCents,
    });
  }
  return blocks;
}

export function cashflowTotals(
  points: readonly DailyCashflowPoint[],
): CashflowTotals {
  const totals = points.reduce(
    (acc, p) => {
      acc.realizadoInCents += p.realizadoInCents;
      acc.realizadoOutCents += p.realizadoOutCents;
      acc.previstoInCents += p.previstoInCents;
      acc.previstoOutCents += p.previstoOutCents;
      return acc;
    },
    {
      realizadoInCents: 0,
      realizadoOutCents: 0,
      previstoInCents: 0,
      previstoOutCents: 0,
    },
  );

  const resultCents = totals.realizadoInCents - totals.realizadoOutCents;
  return {
    ...totals,
    resultCents,
    projectedResultCents:
      resultCents + totals.previstoInCents - totals.previstoOutCents,
    // `at(-1)` e não `points[points.length - 1]`: série vazia devolve
    // undefined em vez de estourar, e o período sem movimento fecha em 0.
    closingCents: points.at(-1)?.accumulatedCents ?? 0,
  };
}

/**
 * Saldo REALIZADO de uma conta: saldo inicial + receitas líquidas - despesas
 * + transferências (perna positiva entra, negativa sai).
 */
export function accountBalance(
  initialCents: number,
  entries: readonly LedgerEntry[],
): number {
  let balance = initialCents;
  for (const entry of entries) {
    if (entry.status !== "REALIZADO") continue;
    if (entry.type === "RECEITA") balance += entry.amountCents - (entry.feeCents ?? 0);
    else if (entry.type === "DESPESA") balance -= entry.amountCents;
    else balance += entry.amountCents; // TRANSFERENCIA: amount já é assinado
  }
  return balance;
}
