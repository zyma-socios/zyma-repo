import "server-only";
import type { Prisma } from "@repo/db";
import {
  FINANCE_SEED_CATEGORIES,
  FINANCE_SUGGESTED_EXPENSE_CATEGORIES,
  type PaymentMethod,
} from "@repo/contracts";

/**
 * Helpers server-side do Financeiro v2 compartilhados entre a página e as
 * actions (arquivo à parte porque "use server" só exporta actions).
 */

type Tx = Prisma.TransactionClient;

/**
 * Marca de "já sugeri as categorias de consultório a esta clínica".
 *
 * Vive no AuditLog de propósito: é a única tabela durável, por tenant, onde
 * cabe um marcador sem migration — e registrar que o SISTEMA criou categorias
 * é informação que um módulo financeiro deve guardar de qualquer jeito.
 */
const SUGGESTED_CATEGORIES_MARKER = "finance.categories.suggested";

/**
 * Seed lazy por clínica (mesmo padrão do kanban): garante a conta default
 * "Caixa" e as categorias system (não deletáveis). Idempotente.
 */
export async function ensureFinanceDefaults(tx: Tx, tenantId: string): Promise<void> {
  const hasAccount = await tx.financeAccount.findFirst({ select: { id: true } });
  if (!hasAccount) {
    await tx.financeAccount.create({
      data: { tenantId, name: "Caixa", kind: "CAIXA" },
    });
  }

  const existing = await tx.financeCategory.findMany({
    select: { name: true, type: true },
  });
  const has = (type: string, name: string) =>
    existing.some((c) => c.type === type && c.name === name);
  const missing = (["RECEITA", "DESPESA"] as const).flatMap((type) =>
    FINANCE_SEED_CATEGORIES[type]
      .filter((name) => !has(type, name))
      .map((name) => ({ tenantId, type, name, system: true })),
  );
  if (missing.length > 0) {
    await tx.financeCategory.createMany({ data: missing, skipDuplicates: true });
  }

  await suggestExpenseCategories(tx, tenantId, has);
}

/**
 * Sugestão de categorias de despesa de consultório (Épico 28) — UMA VEZ só.
 *
 * Por que não entra no bloco acima: aquelas são `system: true` e o loop as
 * recria toda visita, porque o produto depende delas existirem. Estas são
 * sugestão. Recriar sugestão apagada é o mesmo que impor uma lista fixa e
 * chamar de sugestão — e o pedido da reunião foi explícito no contrário.
 *
 * O marcador no AuditLog resolve os dois lados: a clínica nova recebe as
 * sugestões na configuração inicial, a clínica que já existia recebe na
 * primeira visita depois deste épico (senão ninguém que já usa o produto veria
 * a melhoria), e quem apagar "Marketing" não vê "Marketing" de volta.
 */
async function suggestExpenseCategories(
  tx: Tx,
  tenantId: string,
  has: (type: string, name: string) => boolean,
): Promise<void> {
  const alreadySuggested = await tx.auditLog.findFirst({
    where: { action: SUGGESTED_CATEGORIES_MARKER },
    select: { id: true },
  });
  if (alreadySuggested) return;

  // `has` evita colidir com uma categoria de mesmo nome que a clínica já
  // tenha criado na mão — a dela permanece, com o id dela e os lançamentos.
  const names = FINANCE_SUGGESTED_EXPENSE_CATEGORIES.filter(
    (name) => !has("DESPESA", name),
  );

  if (names.length > 0) {
    await tx.financeCategory.createMany({
      // system: false — renomeável e deletável em Ajustes, Financeiro.
      data: names.map((name) => ({
        tenantId,
        type: "DESPESA" as const,
        name,
        system: false,
      })),
      skipDuplicates: true,
    });
  }

  // A marca é gravada mesmo quando nada foi criado: o que ela registra é "esta
  // clínica já passou por aqui", não "criei N linhas".
  await tx.auditLog.create({
    data: {
      tenantId,
      action: SUGGESTED_CATEGORIES_MARKER,
      metadata: { created: names },
    },
  });
}

/** Id da categoria system pelo nome (cria se faltar — resiliente a seed parcial). */
export async function systemCategoryId(
  tx: Tx,
  tenantId: string,
  type: "RECEITA" | "DESPESA",
  name: string,
): Promise<string> {
  const found = await tx.financeCategory.findFirst({
    where: { type, name },
    select: { id: true },
  });
  if (found) return found.id;
  const created = await tx.financeCategory.create({
    data: { tenantId, type, name, system: true },
  });
  return created.id;
}

/**
 * Taxa de cartão da baixa: só para RECEITA recebida com CARTAO em conta com
 * cardFeeBps configurado. Retorna centavos (arredonda para o mais próximo).
 */
export function cardFeeCents(
  amountCents: number,
  method: PaymentMethod | null | undefined,
  cardFeeBps: number | null | undefined,
): number {
  if (method !== "CARTAO" || !cardFeeBps) return 0;
  return Math.round((amountCents * cardFeeBps) / 10_000);
}

/** "YYYY-MM-DD" (input date) → Date ao meio-dia local (imune a fuso). */
export function parseDateInput(iso: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00`) : new Date(iso);
}

/** Período "yyyy-MM" → [início, fim] do mês (local). */
export function periodRange(period: string): { start: Date; end: Date } {
  const [year = 0, month = 1] = period.split("-").map(Number);
  return {
    start: new Date(year, month - 1, 1),
    end: new Date(year, month, 0, 23, 59, 59, 999),
  };
}
