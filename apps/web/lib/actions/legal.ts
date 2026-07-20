"use server";

import { headers } from "next/headers";
import { prisma, withTenant } from "@repo/db";
import { getSession } from "@/lib/tenant";
import { TERMS_VERSION } from "@/lib/legal-terms";

/**
 * Aceite de termos autenticado (Épico 7): usado pelo TermsGate (re-aceite ao
 * publicar nova versão) e como retry quando o registro do signup falhou.
 * Evidência §3.3: userId + versão + data/hora + IP + user-agent.
 */

type ActionResult = { ok: true } | { ok: false; error: string };

export async function recordTermsAcceptance(): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Sessão expirada — entre novamente." };

  const hdrs = await headers();
  const ip = (hdrs.get("x-forwarded-for") ?? hdrs.get("x-real-ip") ?? "local")
    .split(",")[0]!
    .trim();
  const userAgent = hdrs.get("user-agent")?.slice(0, 500) ?? null;

  try {
    // Idempotente por (user, versão): re-cliques não duplicam a evidência.
    const existing = await prisma.termsAcceptance.findFirst({
      where: { userId: session.user.id, version: TERMS_VERSION },
    });
    if (!existing) {
      await prisma.termsAcceptance.create({
        data: { userId: session.user.id, version: TERMS_VERSION, ip, userAgent },
      });
    }

    // AuditLog quando já existe clínica ativa (aceite pode preceder o tenant).
    const tenantId = session.session.activeOrganizationId;
    if (tenantId && !existing) {
      await withTenant(tenantId, (tx) =>
        tx.auditLog.create({
          data: {
            tenantId,
            userId: session.user.id,
            action: "terms.accepted",
            metadata: { version: TERMS_VERSION },
          },
        }),
      ).catch((error) => console.error("[legal] auditoria do aceite falhou:", error));
    }
  } catch (error) {
    console.error("[legal] falha ao registrar aceite:", error);
    return { ok: false, error: "Não foi possível registrar o aceite. Tente novamente." };
  }
  return { ok: true };
}
