"use server";

import { revalidatePath } from "next/cache";
import {
  CriarLancamentoSchema,
  EstornarLancamentoSchema,
  RegistrarRepasseSchema,
} from "@repo/contracts";
import { requireAdminContext } from "@/lib/admin-context";
import { capturarFalha } from "@/lib/observability";
import { ADMIN_COUPON_WRITE_LIMIT, ADMIN_RATE_LIMIT_MSG, rateLimit } from "@/lib/rate-limit";
import {
  LancamentoJaEstornadoError,
  criarLancamento,
  estornarLancamento,
  registrarRepasse,
} from "@/lib/business-data-access";
import type { AdminActionResult } from "./clients";

/**
 * As três escritas do Financeiro da Zyma (Sprint 9, features 9.3 e 9.5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ESTE ARQUIVO NÃO FAZ, E É DE PROPÓSITO
 *
 * Não lança RECEITA. Ela vem das faturas pagas do Stripe (9.2), e o contrato
 * recusa `ASSINATURA` lançada à mão — deixar um humano digitar receita abriria
 * a porta para o relatório divergir do que o Stripe cobrou, que é justamente o
 * erro que a escolha da D68 existe para não cometer.
 *
 * Não CALCULA repasse. Distribuição de lucros e pró-labore têm tratamento
 * fiscal distinto no Brasil; a tela registra o que já foi repassado e para aí.
 *
 * Não APAGA lançamento. Estorna — e o estorno exige motivo. Livro-caixa em que
 * se apaga linha não serve para transparência entre sócios.
 *
 * ⚠️ `requireAdminContext()` fica FORA de todo `try/catch`: ele sinaliza a
 * ausência de sessão com `redirect()` (exceção de controle do Next), e engoli-la
 * num catch transformaria "sem sessão" em "erro interno".
 */

/** Namespace próprio: o teto do financeiro não divide balde com cupom. */
const chave = (acao: string, adminUserId: string) => `financeiro:${acao}:${adminUserId}`;

function limiteEstourado<T>(): AdminActionResult<T> {
  return { ok: false, code: "rate_limit", error: ADMIN_RATE_LIMIT_MSG };
}

export async function criarLancamentoAction(
  input: unknown,
): Promise<AdminActionResult<{ entryId: string }>> {
  const ctx = await requireAdminContext();
  if (!rateLimit(chave("lancar", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT)) {
    return limiteEstourado();
  }

  const parsed = CriarLancamentoSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      // A mensagem do Zod VAI para a tela aqui, ao contrário do resto do painel.
      // As regras deste formulário são de NEGÓCIO ("assinatura é receita, o
      // resto é custo"), e um "dados inválidos" genérico deixaria a pessoa
      // adivinhando qual das duas datas ou qual categoria recusou.
      error: parsed.error.issues[0]?.message ?? "Dados inválidos para o lançamento.",
    };
  }
  const d = parsed.data;

  try {
    const { id } = await criarLancamento({
      adminUserId: ctx.adminUserId,
      kind: d.kind,
      category: d.category,
      amountCents: d.amountCents,
      description: d.description,
      supplier: d.supplier,
      competenceDate: new Date(d.competenceDate),
      cashDate: new Date(d.cashDate),
    });
    revalidatePath("/financeiro");
    return { ok: true, data: { entryId: id } };
  } catch (error) {
    await capturarFalha("[admin] criarLancamento falhou", error, {
      kind: d.kind,
      category: d.category,
    });
    return { ok: false, code: "internal", error: "Não foi possível criar o lançamento." };
  }
}

export async function estornarLancamentoAction(
  input: unknown,
): Promise<AdminActionResult<{ estornado: true }>> {
  const ctx = await requireAdminContext();
  if (!rateLimit(chave("estornar", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT)) {
    return limiteEstourado();
  }

  const parsed = EstornarLancamentoSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Dados inválidos para o estorno.",
    };
  }

  try {
    await estornarLancamento({
      adminUserId: ctx.adminUserId,
      entryId: parsed.data.entryId,
      voidReason: parsed.data.voidReason,
    });
    revalidatePath("/financeiro");
    return { ok: true, data: { estornado: true } };
  } catch (error) {
    /*
     * Duplo-submit, ou dois admins ao mesmo tempo. O compare-and-swap do banco
     * recusou o segundo, e isso é 409 de NEGÓCIO — não 500. Dizer "erro
     * interno" aqui convidaria a pessoa a tentar de novo uma operação que já
     * aconteceu.
     */
    if (error instanceof LancamentoJaEstornadoError) {
      return { ok: false, code: "conflict", error: "Este lançamento já estava estornado." };
    }
    await capturarFalha("[admin] estornarLancamento falhou", error, {
      entryId: parsed.data.entryId,
    });
    return { ok: false, code: "internal", error: "Não foi possível estornar o lançamento." };
  }
}

export async function registrarRepasseAction(
  input: unknown,
): Promise<AdminActionResult<{ payoutId: string }>> {
  const ctx = await requireAdminContext();
  if (!rateLimit(chave("repasse", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT)) {
    return limiteEstourado();
  }

  const parsed = RegistrarRepasseSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Dados inválidos para o repasse.",
    };
  }
  const d = parsed.data;

  try {
    const { id } = await registrarRepasse({
      adminUserId: ctx.adminUserId,
      partner: d.partner,
      amountCents: d.amountCents,
      paidAt: new Date(d.paidAt),
      note: d.note,
    });
    revalidatePath("/financeiro");
    return { ok: true, data: { payoutId: id } };
  } catch (error) {
    await capturarFalha("[admin] registrarRepasse falhou", error, { partner: d.partner });
    return { ok: false, code: "internal", error: "Não foi possível registrar o repasse." };
  }
}
