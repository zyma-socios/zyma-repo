import { addMonthsClamped } from "./installments";

/**
 * Expansão de recorrência mensal (contas a pagar/receber recorrentes).
 * A série nasce de uma âncora (1º vencimento) e cobre `months` ocorrências.
 * `existing` são os vencimentos já materializados no banco: a expansão pula
 * qualquer mês já coberto — rodar duas vezes NÃO duplica.
 */

const monthKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

export function expandMonthlyRecurrence(input: {
  /** Vencimento da 1ª ocorrência da série. */
  anchor: Date;
  /** Total de ocorrências desejadas (inclui a âncora). */
  months: number;
  /** Vencimentos já existentes da série (não duplicar). */
  existing?: readonly Date[];
}): Date[] {
  const { anchor, months, existing = [] } = input;
  if (!Number.isInteger(months) || months < 1) {
    throw new Error("Quantidade de meses inválida.");
  }

  const taken = new Set(existing.map(monthKey));
  const out: Date[] = [];
  for (let i = 0; i < months; i++) {
    const due = addMonthsClamped(anchor, i);
    if (taken.has(monthKey(due))) continue;
    taken.add(monthKey(due));
    out.push(due);
  }
  return out;
}
