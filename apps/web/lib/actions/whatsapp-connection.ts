"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma, withTenant } from "@repo/db";
import { requireAppContext } from "@/lib/app-context";
import { buildConnection } from "@/lib/whatsapp";

/**
 * Conectar e desconectar a conta de WhatsApp da clínica.
 *
 * Padrão do repo: `requireAppContext` (RBAC no server) → Zod → `withTenant`
 * com `auditLog` na MESMA transação → `revalidatePath`.
 *
 * Detalhe do isolamento: `WhatsAppConnection` está **fora do RLS** (o webhook
 * precisa lê-la sem contexto de tenant). Aqui o escopo é garantido no
 * `where`/`data` explícito, exatamente como `rotateCalendarFeed` faz com o
 * `CalendarFeed`. Escrever dentro do `withTenant` mesmo assim é de graça e
 * mantém conexão e auditoria atômicas — conexão trocada sem rastro seria pior
 * do que não trocar.
 */

type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

const ConnectSchema = z.object({
  /** Código de uso único devolvido pelo fluxo de autorização do provedor. */
  code: z.string().min(1, "Código de autorização ausente."),
});

/** Só ADMIN conecta: muda por qual número TODOS os pacientes são abordados. */
async function requireAdmin() {
  const ctx = await requireAppContext();
  if (ctx.role !== "ADMIN") throw new Error("Apenas administradores podem alterar a conexão.");
  return ctx;
}

export async function connectWhatsApp(input: unknown): Promise<ActionResult<{ phone: string }>> {
  let ctx;
  try {
    ctx = await requireAdmin();
  } catch {
    return { ok: false, error: "Apenas administradores podem alterar a conexão." };
  }

  const parsed = ConnectSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  try {
    const provider = buildConnection();
    // Troca do código acontece FORA da transação: é request de rede a um
    // provedor externo, e segurar uma transação aberta durante ela é como se
    // perde o pool de conexões.
    const result = await provider.completeSignup({ tenantId: ctx.tenantId, code: parsed.data.code });

    await withTenant(ctx.tenantId, async (tx) => {
      await tx.whatsAppConnection.upsert({
        where: { tenantId: ctx.tenantId },
        create: {
          tenantId: ctx.tenantId,
          wabaId: result.wabaId,
          phoneNumberId: result.phoneNumberId,
          displayPhoneNumber: result.displayPhoneNumber,
          provider: result.provider,
          credentialRef: result.credentialRef,
          status: "ATIVA",
        },
        update: {
          wabaId: result.wabaId,
          phoneNumberId: result.phoneNumberId,
          displayPhoneNumber: result.displayPhoneNumber,
          provider: result.provider,
          credentialRef: result.credentialRef,
          status: "ATIVA",
          disconnectedAt: null,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "whatsapp.connected",
          // Sem segredo no metadata: só identificadores públicos da conta.
          metadata: {
            provider: result.provider,
            wabaId: result.wabaId,
            phoneNumberId: result.phoneNumberId,
          },
        },
      });
    });

    revalidatePath("/ajustes/whatsapp");
    return { ok: true, data: { phone: result.displayPhoneNumber ?? result.phoneNumberId } };
  } catch (error) {
    console.error("[whatsapp:connect] falhou:", error);
    return { ok: false, error: "Não foi possível conectar a conta." };
  }
}

export async function disconnectWhatsApp(): Promise<ActionResult> {
  let ctx;
  try {
    ctx = await requireAdmin();
  } catch {
    return { ok: false, error: "Apenas administradores podem alterar a conexão." };
  }

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      await tx.whatsAppConnection.update({
        where: { tenantId: ctx.tenantId },
        data: { status: "REVOGADA", disconnectedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "whatsapp.disconnected",
          metadata: {},
        },
      });
    });
  } catch (error) {
    console.error("[whatsapp:disconnect] falhou:", error);
    return { ok: false, error: "Não foi possível desconectar a conta." };
  }

  revalidatePath("/ajustes/whatsapp");
  return { ok: true };
}

/** Estado atual, para a tela. Nunca devolve credencial — não há o que devolver. */
export async function getWhatsAppConnection() {
  const ctx = await requireAppContext();
  return prisma.whatsAppConnection.findUnique({
    where: { tenantId: ctx.tenantId },
    select: {
      status: true,
      displayPhoneNumber: true,
      phoneNumberId: true,
      provider: true,
      connectedAt: true,
    },
  });
}
