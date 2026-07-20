import { NextResponse, type NextRequest } from "next/server";
import { withTenant } from "@repo/db";
import { getSession } from "@/lib/tenant";
import { buildSignature, SIGNATURE_SESSION_LIFETIME_SEC } from "@/lib/signature";

export const runtime = "nodejs";

/**
 * Callback da autorização do certificado (Épico 5): o PSC/BRy redireciona de
 * volta com o `state` que geramos. Segurança: rota autenticada (dentro do
 * guard do proxy) + state de uso único com expiração curta + o dono do state
 * precisa ser o usuário logado (anti-CSRF).
 */
export async function GET(req: NextRequest) {
  const auth = await getSession();
  const tenantId = auth?.session.activeOrganizationId;
  if (!auth || !tenantId) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const params = Object.fromEntries(req.nextUrl.searchParams.entries());
  const state = params.state;
  const fail = (reason: string) =>
    NextResponse.redirect(new URL(`/consultas?assinatura=erro&motivo=${reason}`, req.url));

  if (!state) return fail("state_ausente");

  const session = await withTenant(tenantId, (tx) =>
    tx.signatureSession.findFirst({ where: { state, status: "PENDENTE" } }),
  );
  if (!session) return fail("state_invalido");
  if (session.userId !== auth.user.id) return fail("usuario_diferente");
  if (session.expiresAt && session.expiresAt < new Date()) {
    await withTenant(tenantId, (tx) =>
      tx.signatureSession.update({
        where: { id: session.id },
        data: { status: "EXPIRADA", state: null },
      }),
    );
    return fail("state_expirado");
  }

  try {
    const { credential } = await buildSignature().completeAuth({
      callbackParams: params,
    });
    const expiresAt = new Date(
      Math.min(
        credential.expiresAt.getTime(),
        Date.now() + SIGNATURE_SESSION_LIFETIME_SEC * 1000,
      ),
    );
    await withTenant(tenantId, async (tx) => {
      await tx.signatureSession.update({
        where: { id: session.id },
        data: {
          status: "ATIVA",
          state: null, // uso único
          credential: JSON.parse(JSON.stringify(credential)),
          expiresAt,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: auth.user.id,
          action: "signature.connected",
          metadata: { provider: session.provider, expiresAt: expiresAt.toISOString() },
        },
      });
    });
  } catch (error) {
    console.error("[signature] callback falhou:", error);
    return fail("autorizacao_falhou");
  }

  const back = session.returnTo ?? "/consultas";
  const url = new URL(back, req.url);
  url.searchParams.set("assinatura", "conectada");
  return NextResponse.redirect(url);
}
