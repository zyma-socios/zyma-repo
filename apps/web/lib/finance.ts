import "server-only";
import type { Prisma } from "@repo/db";
import { FINANCE_SEED_CATEGORIES, type PaymentMethod } from "@repo/contracts";

/**
 * Helpers server-side do Financeiro v2 compartilhados entre a página e as
 * actions (arquivo à parte porque "use server" só exporta actions).
 */

type Tx = Prisma.TransactionClient;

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
