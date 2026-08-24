import { NextResponse, type NextRequest } from "next/server";
import { withTenant } from "@repo/db";
import { getSession } from "@/lib/tenant";
import { buildSignature } from "@/lib/signature";

export const runtime = "nodejs";

/**
 * Callback da autorização do certificado: o PSC redireciona de volta com o
 * `code` e o `state` que geramos. Segurança: rota autenticada (dentro do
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
    NextResponse.redirect(new URL(`/encontros?assinatura=erro&motivo=${reason}`, req.url));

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

  const code = params.code;
  if (!code) return fail("code_ausente");

  try {
    const { credential } = await buildSignature().completeAuth({
      code,
      /*
       * 🔴 FRONTEIRA COM O SPRINT 2. O `code_verifier` do par PKCE precisa
       * atravessar do início do fluxo até aqui, e o lugar dele é a coluna
       * `SignatureSession.codeVerifier` — que a feature 2.1 cria. Enquanto
       * ela não existe, só o mock completa a autorização (ele ignora o
       * verifier); com a Certillion a `startSignatureAuth` já barra antes de
       * mandar o médico ao PSC, para não queimar autorização real num fluxo
       * que o `/token` recusaria com `invalid_grant`.
       */
      codeVerifier: "",
      pscName: session.provider,
      redirectUri: `${req.nextUrl.origin}/api/assinatura/callback`,
    });
    /*
     * R6: a janela é a que o PSC CONCEDEU, e ela já vem calculada de
     * `expires_in` no adapter. Não existe mais um teto nosso por cima — o
     * antigo `SIGNATURE_SESSION_LIFETIME_SEC` prometia 8 h fixas e podia
     * anunciar uma sessão maior do que a que o provedor deu.
     */
    const expiresAt = credential.expiresAt;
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

  const back = session.returnTo ?? "/encontros";
  const url = new URL(back, req.url);
  url.searchParams.set("assinatura", "conectada");
  return NextResponse.redirect(url);
}
