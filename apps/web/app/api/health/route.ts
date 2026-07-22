import { NextResponse } from "next/server";
import { prisma } from "@repo/db";
import { environment, release } from "@/lib/observability";

export const dynamic = "force-dynamic";

/**
 * Health check (Épico 24, Bloco 4).
 *
 * Existe para o deploy saber que subiu são, e para um monitor externo saber
 * que continua. Verifica o que, se estiver quebrado, torna o app inútil:
 * o banco. O resto (Stripe, Deepgram, S3) é degradação, não morte — e um
 * health check que falha por causa da API de terceiro treina todo mundo a
 * ignorar o alerta.
 *
 * ⚠️ Rota PÚBLICA e sem sessão, de propósito (senão o monitor não a alcança).
 * Por isso ela não diz mais nada do que precisa: nada de versão de biblioteca,
 * nome de host, string de conexão ou contagem de tenants. `release` sai porque
 * é o commit — é o que responde "o deploy realmente trocou?" e não ajuda um
 * atacante.
 */
export async function GET() {
  const inicio = Date.now();
  let banco: "ok" | "falha" = "falha";

  try {
    // `SELECT 1` e não uma contagem: o objetivo é provar que a conexão vive,
    // não fazer o pooler trabalhar a cada 30 segundos para sempre.
    await prisma.$queryRaw`SELECT 1`;
    banco = "ok";
  } catch {
    // O erro NÃO vai na resposta: mensagem do Prisma carrega a URL de conexão
    // com credencial, e esta rota é pública.
    banco = "falha";
  }

  const ok = banco === "ok";
  return NextResponse.json(
    {
      status: ok ? "ok" : "degradado",
      banco,
      environment: environment(),
      release: release() ?? null,
      durationMs: Date.now() - inicio,
    },
    {
      status: ok ? 200 : 503,
      // Nunca cacheado: um health check em cache responde "ok" depois de
      // morto, que é pior do que não existir.
      headers: { "cache-control": "no-store" },
    },
  );
}
