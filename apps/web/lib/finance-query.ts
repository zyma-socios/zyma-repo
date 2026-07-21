import type { Prisma } from "@repo/db";
import type { FinanceFilterV2Input } from "@repo/contracts";
import {
  financeLedgerWhere as coreLedgerWhere,
  financePeriod as coreFinancePeriod,
  type FinancePermissionsView,
} from "@repo/core";

/**
 * Ponte fina entre o `where` do ledger (que vive em `@repo/core`, onde dá
 * para testar) e os tipos do Prisma.
 *
 * A implementação NÃO está aqui de propósito: com a lista paginada, a lista,
 * a contagem, os agregados e a exportação precisam do mesmo filtro, e é isso
 * que `packages/core/src/finance/ledger-query.test.ts` prova. Se você for
 * "só ajustar o where", ajuste lá.
 */

export {
  FINANCE_EXPORT_MAX,
  FINANCE_PER_PAGE,
  type FinancePermissionsView,
} from "@repo/core";

/** Período do filtro; sem datas, o mês corrente. */
export function financePeriod(
  filter: FinanceFilterV2Input,
  now: Date = new Date(),
): { de: Date; ate: Date } {
  return coreFinancePeriod(filter, now);
}

export function financeLedgerWhere(scope: {
  filter: FinanceFilterV2Input;
  permissions: FinancePermissionsView;
  /** Usuário da SESSÃO. Nunca aceite este id vindo do cliente. */
  userId: string;
  now?: Date;
}): Prisma.FinanceTransactionWhereInput {
  return coreLedgerWhere({
    filter: scope.filter,
    permissions: scope.permissions,
    userId: scope.userId,
    period: coreFinancePeriod(scope.filter, scope.now ?? new Date()),
  });
}

/**
 * Ordenação do ledger, tipada para o Prisma. `id` no fim é o desempate: sem
 * ele, dois lançamentos com o mesmo vencimento e o mesmo `createdAt` trocam
 * de lugar entre páginas — um aparece duas vezes e outro nunca aparece.
 */
export const FINANCE_LEDGER_ORDER: Prisma.FinanceTransactionOrderByWithRelationInput[] =
  [{ dueDate: "desc" }, { createdAt: "desc" }, { id: "desc" }];
