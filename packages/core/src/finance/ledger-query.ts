import type { FinanceFilterV2Input, FinanceStatus } from "@repo/contracts";
import { toZonedParts, zonedDayRange, zonedMonthRange } from "../time/sao-paulo";

/**
 * Filtro do ledger financeiro — FONTE ÚNICA (Épico 20, Bloco 3).
 *
 * Vive em `@repo/core` e não no `apps/web` por um motivo prático: é aqui que
 * dá para TESTAR. Com a lista paginada, três lugares precisam do MESMO
 * `where` — a lista, a contagem/agregados e a exportação. Duas cópias
 * divergem no primeiro ajuste, e divergir aqui significa exportar linha de
 * outro profissional ou somar o que a pessoa não pode ver. O Épico 14 fechou
 * esse furo; um `where` só é o que impede de reabri-lo.
 *
 * Devolve um objeto estrutural, sem tipos do Prisma (core não conhece banco).
 * O app usa como `Prisma.FinanceTransactionWhereInput`.
 */

export interface FinancePermissionsView {
  readAll: boolean;
  readOwn: boolean;
  recordIncome: boolean;
}

export interface FinanceLedgerWhere {
  OR: (
    | { dueDate: { gte: Date; lte: Date } }
    | { paidAt: { gte: Date; lte: Date } }
  )[];
  professionalId?: string;
  type?: "RECEITA";
  accountId?: string;
  categoryId?: string;
  status?: FinanceStatus;
}

export interface FinanceLedgerScope {
  filter: FinanceFilterV2Input;
  permissions: FinancePermissionsView;
  /** Usuário da SESSÃO. Nunca aceite este id vindo do cliente. */
  userId: string;
  /** Período já resolvido (mês corrente quando o filtro não traz datas). */
  period: { de: Date; ate: Date };
}

/**
 * Período do filtro NO FUSO DA CLÍNICA (B9); sem datas, o mês corrente de `now`.
 * A Vercel roda em UTC — construir o mês/dia no fuso do processo recortava a
 * janela 3h deslocada (o extrato de "julho" começava às 21h de 30/06). `ate` é
 * o último instante inclusivo (o ledger usa `lte`).
 */
export function financePeriod(
  filter: FinanceFilterV2Input,
  now: Date,
): { de: Date; ate: Date } {
  const p = toZonedParts(now);
  const month = zonedMonthRange(p.year, p.month);
  const deRange = filter.de ? zonedDayRange(filter.de) : null;
  const ateRange = filter.ate ? zonedDayRange(filter.ate) : null;
  return {
    de: deRange ? deRange.start : month.start,
    ate: ateRange ? new Date(ateRange.end.getTime() - 1) : month.end,
  };
}

/**
 * `where` do ledger: período + filtros da URL + travas de papel.
 *
 * As duas travas (mesma régua do Épico 14, §5.2):
 * - `readOwn` sem `readAll` (MEDICO): só as próprias linhas, `professionalId`
 *   forçado para o usuário da sessão. O `filter.profissional` da URL é
 *   IGNORADO — senão bastava trocar o parâmetro para ver o do colega.
 * - só `recordIncome` (SECRETARIA): só RECEITA, nunca despesa.
 */
export function financeLedgerWhere(scope: FinanceLedgerScope): FinanceLedgerWhere {
  const { filter, permissions, userId, period } = scope;

  const professionalOnly = !permissions.readAll && permissions.readOwn;
  const receptionOnly =
    !permissions.readAll && !permissions.readOwn && permissions.recordIncome;

  return {
    OR: [
      { dueDate: { gte: period.de, lte: period.ate } },
      { paidAt: { gte: period.de, lte: period.ate } },
    ],
    ...(professionalOnly ? { professionalId: userId } : {}),
    ...(receptionOnly ? { type: "RECEITA" as const } : {}),
    ...(filter.conta ? { accountId: filter.conta } : {}),
    ...(filter.categoria ? { categoryId: filter.categoria } : {}),
    ...(filter.situacao ? { status: filter.situacao } : {}),
    // Filtrar por profissional é privilégio de quem vê tudo.
    ...(permissions.readAll && filter.profissional
      ? { professionalId: filter.profissional }
      : {}),
  };
}

/**
 * Ordenação do ledger. `id` no fim é o DESEMPATE: sem ele, dois lançamentos
 * com o mesmo vencimento e o mesmo `createdAt` podem trocar de lugar entre
 * uma página e outra — um aparece duas vezes e outro nunca aparece.
 */
export const FINANCE_LEDGER_ORDER = [
  { dueDate: "desc" },
  { createdAt: "desc" },
  { id: "desc" },
] as const;

/** Lançamentos por página do ledger. */
export const FINANCE_PER_PAGE = 25;

/**
 * Teto da exportação. Alto de propósito (não é o tamanho da página), mas
 * existe: montar um XLSX de 200 mil linhas trava o navegador de quem exporta.
 * Passando disso, a UI AVISA — truncar em silêncio é o bug que o Bloco 3 veio
 * consertar.
 */
export const FINANCE_EXPORT_MAX = 20_000;

/**
 * Normaliza `?p=` e devolve o que a query precisa. Página inválida (0,
 * negativa, texto, além do fim) cai em 1: URL montada na mão nunca deve dar
 * 500 nem lista vazia sem explicação.
 */
export function resolveLedgerPage(
  raw: string | undefined,
  total: number,
  perPage: number,
): { page: number; skip: number; take: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const parsed = Number.parseInt(raw ?? "1", 10);
  const page =
    Number.isFinite(parsed) && parsed >= 1 ? Math.min(parsed, totalPages) : 1;
  return { page, skip: (page - 1) * perPage, take: perPage, totalPages };
}
