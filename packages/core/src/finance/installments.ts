/**
 * Geração de parcelas (Financeiro v2). Divide o total em N parcelas mensais:
 * todas recebem floor(total/N) e a ÚLTIMA absorve o resto da divisão, então a
 * soma SEMPRE bate com o total. Datas avançam mês a mês com clamp no fim do
 * mês (31/01 → 28/02) — sem dependência de date-fns no core.
 */

export interface InstallmentSpec {
  /** 1-based (exibição "x/N"). */
  index: number;
  count: number;
  amountCents: number;
  dueDate: Date;
}

/** Soma `months` meses preservando o dia quando possível (clamp no fim do mês). */
export function addMonthsClamped(date: Date, months: number): Date {
  const year = date.getFullYear();
  const month = date.getMonth() + months;
  const lastDay = new Date(year, month + 1, 0).getDate();
  const day = Math.min(date.getDate(), lastDay);
  return new Date(
    year,
    month,
    day,
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds(),
  );
}

export function buildInstallments(input: {
  totalCents: number;
  count: number;
  firstDueDate: Date;
}): InstallmentSpec[] {
  const { totalCents, count, firstDueDate } = input;
  if (!Number.isInteger(totalCents) || totalCents <= 0) {
    throw new Error("Total das parcelas precisa ser positivo.");
  }
  if (!Number.isInteger(count) || count < 1) {
    throw new Error("Quantidade de parcelas inválida.");
  }

  const base = Math.floor(totalCents / count);
  const remainder = totalCents - base * count;

  return Array.from({ length: count }, (_, i) => ({
    index: i + 1,
    count,
    // Última parcela absorve o resto da divisão inteira.
    amountCents: i === count - 1 ? base + remainder : base,
    dueDate: addMonthsClamped(firstDueDate, i),
  }));
}
