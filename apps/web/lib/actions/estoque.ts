"use server";

import { revalidatePath } from "next/cache";
import { withTenant, type Prisma } from "@repo/db";
import {
  ArchiveInsumoSchema,
  INSUMO_DEFAULT_CATEGORY,
  RegisterMovementSchema,
  SaveInsumoSchema,
  STOCK_REASON_LABEL,
  can,
} from "@repo/contracts";
import { canWithdraw, movementCostCents, movementIsCost, stockBalance } from "@repo/core";
import { requireAppContext, type AppContext } from "@/lib/app-context";
import { ensureFinanceDefaults, systemCategoryId } from "@/lib/finance";

/**
 * Estoque de insumos (Épico 31, Fase 1) — CRUD e movimentação manual.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * RBAC: `financeiro:manage_expenses`.
 *
 * O prompt diz "provavelmente ADMIN e quem tem gestão financeira". Reusei a
 * concessão que JÁ existe em vez de criar um recurso `estoque` novo, por dois
 * motivos: a baixa de insumo lança despesa no ledger, então quem pode mexer em
 * estoque é exatamente quem pode lançar despesa; e cada recurso novo na matriz
 * é mais uma coisa para manter em sincronia nos quatro papéis. Se um dia
 * estoque precisar de gente que não mexe em dinheiro, aí sim vira recurso
 * próprio — e a mudança é num lugar só.
 * ─────────────────────────────────────────────────────────────────────────
 */

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

function assertStock(ctx: AppContext): string | null {
  return can(ctx.memberRole, "financeiro", "manage_expenses")
    ? null
    : "Somente quem administra o financeiro mexe no estoque.";
}

/** Saldo atual de um insumo, sempre recalculado dos movimentos. */
async function balanceOf(
  tx: Prisma.TransactionClient,
  insumoId: string,
): Promise<number> {
  const movs = await tx.stockMovement.findMany({
    where: { insumoId },
    select: { kind: true, quantity: true },
  });
  return stockBalance(movs);
}

/* ── Cadastro ─────────────────────────────────────────────────────────── */

export async function saveInsumo(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireAppContext();
  const denied = assertStock(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = SaveInsumoSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { id, name, unit, unitCostCents, minQuantity, categoryId } = parsed.data;

  try {
    const saved = await withTenant(ctx.tenantId, async (tx) => {
      // A categoria vem do cliente: confirma que existe NESTA clínica e que é
      // de DESPESA. Sem isso, um id de categoria de receita entraria e a baixa
      // lançaria custo numa categoria de entrada.
      if (categoryId) {
        const cat = await tx.financeCategory.findUnique({
          where: { id: categoryId },
          select: { type: true },
        });
        if (!cat) throw new Error("Categoria não encontrada.");
        if (cat.type !== "DESPESA") {
          throw new Error("A categoria do insumo tem que ser de despesa.");
        }
      }

      const data = { name, unit, unitCostCents, minQuantity, categoryId: categoryId ?? null };
      const row = id
        ? await tx.insumo.update({ where: { id }, data })
        : await tx.insumo.create({ data: { tenantId: ctx.tenantId, ...data } });

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: id ? "estoque.insumo.updated" : "estoque.insumo.created",
          metadata: { insumoId: row.id, name, unit, unitCostCents },
        },
      });
      return row;
    });

    revalidatePath("/estoque");
    return { ok: true, data: { id: saved.id } };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Falha ao salvar o insumo.";
    return {
      ok: false,
      error: msg.includes("Unique constraint")
        ? "Já existe um insumo com esse nome."
        : msg,
    };
  }
}

/**
 * Arquiva (ou desarquiva) um insumo — nunca apaga.
 *
 * Apagar levaria junto o histórico de movimentos, que é o que explica o custo
 * já lançado no financeiro. A FK é `ON DELETE RESTRICT` justamente para o banco
 * recusar, caso alguém tente por outro caminho.
 */
export async function archiveInsumo(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertStock(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = ArchiveInsumoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const row = await tx.insumo.update({
        where: { id: parsed.data.id },
        data: { archived: parsed.data.archived },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: parsed.data.archived ? "estoque.insumo.archived" : "estoque.insumo.restored",
          metadata: { insumoId: row.id, name: row.name },
        },
      });
    });
    revalidatePath("/estoque");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao arquivar." };
  }
}

/* ── Movimentação ─────────────────────────────────────────────────────── */

/**
 * Registra entrada ou saída e, quando for custo, lança a despesa no financeiro.
 *
 * Tudo numa transação só: movimento e lançamento nascem juntos ou não nascem.
 * Estoque baixado sem o custo correspondente (ou o contrário) é exatamente o
 * tipo de divergência que ninguém descobre até fechar o mês.
 */
export async function registerMovement(
  input: unknown,
): Promise<ActionResult<{ movementId: string; balance: number; costCents: number }>> {
  const ctx = await requireAppContext();
  const denied = assertStock(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = RegisterMovementSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { insumoId, kind, reason, quantity, note, sessionId, postToFinance } = parsed.data;

  try {
    const out = await withTenant(ctx.tenantId, async (tx) => {
      const insumo = await tx.insumo.findUnique({
        where: { id: insumoId },
        select: {
          id: true,
          name: true,
          unit: true,
          unitCostCents: true,
          categoryId: true,
          archived: true,
        },
      });
      if (!insumo) throw new Error("Insumo não encontrado.");
      if (insumo.archived) {
        throw new Error("Insumo arquivado. Restaure antes de movimentar.");
      }

      /*
       * `sessionId` chega do cliente e não tem FK (o vínculo é opcional). Sem
       * esta checagem, dava para gravar um movimento apontando para um encontro
       * que não existe — ou de outra clínica, já que a coluna é texto solto.
       * O RLS impede LER o de outro tenant, mas não impede ESCREVER o id.
       *
       * A Fase 2 vai ler esse vínculo para dar baixa automática por
       * procedimento: um ponteiro podre agora vira baixa no encontro errado
       * depois.
       */
      if (sessionId) {
        const encontro = await tx.consultationSession.findUnique({
          where: { id: sessionId },
          select: { id: true },
        });
        if (!encontro) throw new Error("Encontro não encontrado nesta clínica.");
      }

      /*
       * Saldo lido DENTRO da transação, imediatamente antes de gravar. É o que
       * torna a checagem de saldo insuficiente confiável — ler fora deixaria
       * uma janela entre a leitura e a escrita.
       */
      const balance = await balanceOf(tx, insumo.id);
      if (kind === "SAIDA") {
        const check = canWithdraw(balance, quantity);
        if (!check.allowed) throw new Error(check.error ?? "Baixa não permitida.");
      }

      // Custo do MOMENTO: o do cadastro muda amanhã e o histórico tem que
      // continuar contando a história certa.
      const unitCostCents = parsed.data.unitCostCents ?? insumo.unitCostCents;
      const costCents = movementCostCents(quantity, unitCostCents);
      const viraCusto = movementIsCost(kind, reason) && postToFinance && costCents > 0;

      let financeTransactionId: string | null = null;
      if (viraCusto) {
        await ensureFinanceDefaults(tx, ctx.tenantId);
        /*
         * Categoria da despesa, em três degraus:
         *
         *  1. a do insumo, se ele declara uma;
         *  2. "Material de consumo" — SE existir. Ela é uma das SUGESTÕES do
         *     Épico 28 (`system: false`), ou seja, a clínica pode ter apagado.
         *     Por isso é `findFirst` e não `systemCategoryId`: aquele CRIA o que
         *     falta com `system: true`, e recriar uma sugestão apagada como
         *     categoria do sistema transformaria sugestão em imposição — o
         *     oposto do que o Épico 28 decidiu;
         *  3. "Insumos", que é `system: true` e sempre existe.
         */
        const sugerida = insumo.categoryId
          ? null
          : await tx.financeCategory.findFirst({
              where: { type: "DESPESA", name: INSUMO_DEFAULT_CATEGORY, archived: false },
              select: { id: true },
            });
        const categoryId =
          insumo.categoryId ??
          sugerida?.id ??
          (await systemCategoryId(tx, ctx.tenantId, "DESPESA", "Insumos"));
        const agora = new Date();
        const lancamento = await tx.financeTransaction.create({
          data: {
            tenantId: ctx.tenantId,
            type: "DESPESA",
            // REALIZADO: o insumo já saiu, o custo já aconteceu. Previsto seria
            // dizer que talvez venha a acontecer.
            status: "REALIZADO",
            description: `${STOCK_REASON_LABEL[reason]}: ${quantity} × ${insumo.name}`,
            amountCents: costCents,
            categoryId,
            competenceAt: agora,
            dueDate: agora,
            paidAt: agora,
            notes: note ?? null,
            createdBy: ctx.userId,
          },
        });
        financeTransactionId = lancamento.id;
      }

      const movement = await tx.stockMovement.create({
        data: {
          tenantId: ctx.tenantId,
          insumoId: insumo.id,
          kind,
          reason,
          quantity,
          unitCostCents,
          note: note ?? null,
          sessionId: sessionId ?? null,
          financeTransactionId,
          createdBy: ctx.userId,
        },
      });

      // AuditLog em TODA movimentação (item do DoD) — inclusive nas que não
      // viram dinheiro, porque a pergunta "quem deu baixa nisso?" vale sempre.
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "estoque.movement.created",
          metadata: {
            movementId: movement.id,
            insumoId: insumo.id,
            insumoName: insumo.name,
            kind,
            reason,
            quantity,
            saldoAnterior: balance,
            saldoNovo: kind === "ENTRADA" ? balance + quantity : balance - quantity,
            costCents,
            financeTransactionId,
          },
        },
      });

      return {
        movementId: movement.id,
        balance: kind === "ENTRADA" ? balance + quantity : balance - quantity,
        costCents: viraCusto ? costCents : 0,
      };
    });

    revalidatePath("/estoque");
    revalidatePath("/financeiro");
    return { ok: true, data: out };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Falha ao registrar o movimento.",
    };
  }
}
