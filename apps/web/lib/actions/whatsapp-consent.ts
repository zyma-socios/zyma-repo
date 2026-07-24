"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@repo/contracts";
import { withTenant } from "@repo/db";
import { requireAppContext } from "@/lib/app-context";
import { WHATSAPP_CONTACT_TERM_VERSION } from "@/lib/legal";

/**
 * Consentimento de CONTATO por WhatsApp — o opt-in que o lembrete exige.
 *
 * Finalidade distinta da gravação (LGPD art. 9º), por isso Consent tem `scope`.
 * Sem uma linha ATIVA de `CONTATO_WHATSAPP` (revokedAt nulo), o sweeper não
 * enfileira lembrete — é o que impede mandar mensagem a quem nunca autorizou.
 *
 * O outro lado (o paciente responder "parar") já grava a revogação no
 * whatsapp-inbound; aqui é o registro do "sim", feito pela clínica na ficha.
 */

type ActionResult = { ok: true } | { ok: false; error: string };

const InputSchema = z.object({
  patientId: z.string().min(1),
  allowed: z.boolean(),
});

export async function setWhatsAppContactConsent(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  // Mesmo gate de editar paciente: quem cadastra o telefone registra o opt-in.
  if (!can(ctx.memberRole, "patient", "update")) {
    return { ok: false, error: "Você não tem permissão para alterar o paciente." };
  }

  const parsed = InputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };
  const { patientId, allowed } = parsed.data;

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const ativo = await tx.consent.findFirst({
        where: { patientId, scope: "CONTATO_WHATSAPP", revokedAt: null },
        select: { id: true },
      });

      if (allowed && !ativo) {
        await tx.consent.create({
          data: {
            tenantId: ctx.tenantId,
            patientId,
            scope: "CONTATO_WHATSAPP",
            termVersion: WHATSAPP_CONTACT_TERM_VERSION,
          },
        });
        await tx.auditLog.create({
          data: {
            tenantId: ctx.tenantId,
            userId: ctx.userId,
            action: "consent.given",
            metadata: { patientId, scope: "CONTATO_WHATSAPP", termVersion: WHATSAPP_CONTACT_TERM_VERSION },
          },
        });
      } else if (!allowed && ativo) {
        // Revoga TODAS as linhas ativas (defensivo: nunca deve haver mais de uma).
        await tx.consent.updateMany({
          where: { patientId, scope: "CONTATO_WHATSAPP", revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.auditLog.create({
          data: {
            tenantId: ctx.tenantId,
            userId: ctx.userId,
            action: "consent.revoked",
            metadata: { patientId, scope: "CONTATO_WHATSAPP", via: "ficha" },
          },
        });
      }
      // allowed && ativo, ou !allowed && !ativo: já está no estado pedido, no-op.
    });
  } catch {
    return { ok: false, error: "Não foi possível salvar o consentimento." };
  }

  revalidatePath(`/pacientes/${patientId}`);
  return { ok: true };
}
