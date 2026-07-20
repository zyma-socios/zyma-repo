/**
 * Emite um token EFÊMERO do Deepgram para o browser abrir a conexão de streaming
 * (CLAUDE.md §5.5: token gerado no backend para NUNCA expor a DEEPGRAM_API_KEY no
 * cliente). Só para sessões autenticadas. O token tem TTL curto; a conexão WS,
 * uma vez aberta, persiste além da expiração do token.
 *
 * Requisito: a DEEPGRAM_API_KEY precisa ter role Member+ (permissão de grant).
 */
import { NextResponse } from "next/server";
import { DeepgramClient } from "@deepgram/sdk";
import { getSession } from "@/lib/tenant";
import { assertActiveSubscriptionApi } from "@/lib/billing";

export const runtime = "nodejs";

const TTL_SECONDS = 60;

export async function POST() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  }

  // Token pago: clínica sem assinatura ativa não cunha transcrição (402).
  const tenantId = session.session.activeOrganizationId;
  if (!tenantId) {
    return NextResponse.json({ error: "sem clínica ativa" }, { status: 403 });
  }
  const blocked = await assertActiveSubscriptionApi(tenantId);
  if (blocked) return blocked;

  const apiKey = process.env.DEEPGRAM_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "DEEPGRAM_API_KEY ausente no servidor" },
      { status: 500 },
    );
  }

  try {
    const dg = new DeepgramClient({ apiKey });
    const res = await dg.auth.v1.tokens.grant({ ttl_seconds: TTL_SECONDS });
    return NextResponse.json({
      accessToken: res.access_token,
      expiresIn: res.expires_in ?? TTL_SECONDS,
    });
  } catch (err) {
    console.error("Falha ao gerar token Deepgram:", err);
    return NextResponse.json(
      {
        error: "falha ao gerar token de transcrição",
        hint: "A DEEPGRAM_API_KEY precisa ter role Member+ (permissão de grant).",
      },
      { status: 502 },
    );
  }
}
