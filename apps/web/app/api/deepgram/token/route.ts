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
import { AI_QUOTA_ERROR, can } from "@repo/contracts";
import { apiForbidden, getApiContext } from "@/lib/app-context";
import { assertActiveSubscriptionApi } from "@/lib/billing";
import { getAiQuota } from "@/lib/ai-quota";

export const runtime = "nodejs";

const TTL_SECONDS = 60;

export async function POST() {
  const auth = await getApiContext();
  if (!auth.ok) return auth.response;
  const { tenantId } = auth.ctx;
  // Este token habilita STREAMING DE TRANSCRIÇÃO de consulta: é capacidade de
  // quem grava prontuário, não de qualquer pessoa autenticada (Bloco 1.3).
  if (!can(auth.ctx.memberRole, "prontuario", "create")) return apiForbidden();

  // Franquia de IA (Épico 15, Bloco 1.2): as actions do scribe já checam a
  // quota, mas esta rota não — clínica com a franquia esgotada continuava
  // cunhando token do Deepgram por aqui, o que é custo real fora do plano.
  const quota = await getAiQuota(tenantId);
  if (quota.exhausted) {
    return NextResponse.json({ error: AI_QUOTA_ERROR }, { status: 402 });
  }

  // Token pago: clínica sem assinatura ativa não cunha transcrição (402).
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
