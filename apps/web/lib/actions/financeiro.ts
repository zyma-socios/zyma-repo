"use server";

import { revalidatePath } from "next/cache";
import { prisma, withTenant } from "@repo/db";
import {
  PAYMENT_METHOD_LABEL,
  APPT_TYPE_LABEL,
  RecordPaymentSchema,
  SetClinicPricingSchema,
  can,
} from "@repo/contracts";
import { requireAppContext } from "@/lib/app-context";
import { buildStorage } from "@/lib/scribe-services";
import { renderReceiptPdf } from "@/lib/pdf";

/**
 * Financeiro v1 (Épico 6) — honorários por consulta. RBAC (matriz §3.1):
 * ADMIN read/record/manage · MEDICO read (só o próprio) · SECRETARIA record
 * (lança/edita, sem agregados). Recibo é PDF simples — NUNCA NFS-e.
 */

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

/* ── Preços default por tipo (Ajustes, ADMIN) ─────────────────────────── */

export async function setClinicPricing(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "financeiro", "manage")) {
    return { ok: false, error: "Somente administradores configuram preços." };
  }

  const parsed = SetClinicPricingSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  await withTenant(ctx.tenantId, async (tx) => {
    for (const { apptType, priceCents } of parsed.data.prices) {
      if (priceCents === null) {
        await tx.clinicPricing.deleteMany({ where: { apptType } });
      } else {
        await tx.clinicPricing.upsert({
          where: { tenantId_apptType: { tenantId: ctx.tenantId, apptType } },
          create: { tenantId: ctx.tenantId, apptType, priceCents },
          update: { priceCents },
        });
      }
    }
    await tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "pricing.updated",
        metadata: { prices: parsed.data.prices },
      },
    });
  });

  revalidatePath("/ajustes");
  revalidatePath("/financeiro");
  return { ok: true };
}

/* ── Lançamento de pagamento ──────────────────────────────────────────── */

export async function recordPayment(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (
    !can(ctx.memberRole, "financeiro", "record") &&
    !can(ctx.memberRole, "financeiro", "manage")
  ) {
    return { ok: false, error: "Você não tem permissão para lançar pagamentos." };
  }

  const parsed = RecordPaymentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { appointmentId, status, method, priceCents, paidAtISO, notes } = parsed.data;

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const appointment = await tx.appointment.findUnique({
        where: { id: appointmentId },
        include: { payment: true },
      });
      if (!appointment) throw new Error("Consulta não encontrada.");
      // Consulta cancelada não gera honorário (FALTOU pode: ISENTO/PAGO manual).
      if (appointment.status === "CANCELADO") {
        throw new Error("Consulta cancelada não recebe lançamento.");
      }

      const pricing = await tx.clinicPricing.findUnique({
        where: {
          tenantId_apptType: { tenantId: ctx.tenantId, apptType: appointment.type },
        },
      });
      const finalPrice =
        status === "ISENTO"
          ? 0
          : (priceCents ??
            appointment.payment?.priceCents ??
            pricing?.priceCents ??
            0);
      const paidAt =
        status === "PAGO" ? (paidAtISO ? new Date(paidAtISO) : new Date()) : null;
      const finalMethod = status === "PAGO" ? method : null;

      await tx.appointmentPayment.upsert({
        where: { appointmentId },
        create: {
          tenantId: ctx.tenantId,
          appointmentId,
          priceCents: finalPrice,
          status,
          method: finalMethod,
          paidAt,
          notes: notes ?? null,
        },
        update: {
          priceCents: finalPrice,
          status,
          method: finalMethod,
          paidAt,
          ...(notes !== undefined ? { notes } : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: appointment.payment ? "payment.updated" : "payment.recorded",
          metadata: { appointmentId, status, method: finalMethod, priceCents: finalPrice },
        },
      });
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao lançar." };
  }

  revalidatePath("/financeiro");
  revalidatePath("/agenda");
  return { ok: true };
}

/* ── Recibo ───────────────────────────────────────────────────────────── */

export async function issueReceipt(
  appointmentId: string,
): Promise<ActionResult<{ url: string }>> {
  const ctx = await requireAppContext();
  // Mesmo RBAC do download de documentos: MEDICO/ADMIN.
  if (!can(ctx.memberRole, "document", "read")) {
    return { ok: false, error: "Somente médicos e administração emitem recibos." };
  }

  try {
    const payment = await withTenant(ctx.tenantId, (tx) =>
      tx.appointmentPayment.findUnique({
        where: { appointmentId },
        include: { appointment: { include: { patient: { select: { name: true } } } } },
      }),
    );
    if (!payment) return { ok: false, error: "Lançamento não encontrado." };
    if (payment.status !== "PAGO") {
      return { ok: false, error: "Recibo só para consulta PAGA." };
    }

    const storage = buildStorage();
    let key = payment.receiptPdfKey;
    if (!key) {
      const issuer = await prisma.user.findUnique({
        where: { id: ctx.userId },
        select: { name: true, crm: true },
      });
      const pdf = await renderReceiptPdf({
        clinicName: ctx.clinicName,
        receiptNumber: payment.id.slice(-8).toUpperCase(),
        patientName: payment.appointment.patient.name,
        description: `Serviços médicos — ${APPT_TYPE_LABEL[payment.appointment.type]} em ${payment.appointment.startsAt.toLocaleDateString("pt-BR")}`,
        amountCents: payment.priceCents,
        methodLabel: payment.method ? PAYMENT_METHOD_LABEL[payment.method] : null,
        paidAt: payment.paidAt ?? new Date(),
        issuerName: issuer?.name ?? ctx.userName,
        issuerCrm: issuer?.crm,
      });
      key = `receipts/${ctx.tenantId}/${payment.id}.pdf`;
      await storage.putObject({ key, contentType: "application/pdf" }, pdf);
      await withTenant(ctx.tenantId, async (tx) => {
        await tx.appointmentPayment.update({
          where: { appointmentId },
          data: { receiptPdfKey: key },
        });
        await tx.auditLog.create({
          data: {
            tenantId: ctx.tenantId,
            userId: ctx.userId,
            action: "receipt.issued",
            metadata: { appointmentId, paymentId: payment.id },
          },
        });
      });
    }

    const { url } = await storage.getDownloadUrl(key, 900);
    revalidatePath("/financeiro");
    return { ok: true, data: { url } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao emitir o recibo." };
  }
}
