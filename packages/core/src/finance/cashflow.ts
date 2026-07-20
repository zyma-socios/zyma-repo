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
function flowValue(entry: LedgerEntry): number {
  if (entry.type === "RECEITA") return entry.amountCents - (entry.feeCents ?? 0);
  return entry.amountCents;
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
