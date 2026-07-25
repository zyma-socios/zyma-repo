import { NextResponse } from "next/server";
import { prisma } from "@repo/db";
import { environment, release } from "@/lib/observability";

export const dynamic = "force-dynamic";

/**
 * Health check do apps/admin (espelha apps/web/app/api/health/route.ts).
 *
 * Existe para o boot local e um monitor externo saberem que o app subiu são e
 * continua. Verifica o que, se quebrar, torna o Admin inútil: o banco. O resto
 * (Stripe, Better Auth) é degradação, não morte.
 *
 * ⚠️ Rota sem sessão, de propósito (senão o monitor não a alcança). Por isso não
 * diz mais do que precisa: nada de string de conexão, host, versão ou contagem
 * de tenants. O erro do banco NÃO vai na resposta — a mensagem do Prisma carrega
 * a URL de conexão com credencial.
 */
export async function GET() {
  const inicio = Date.now();
  let banco: "ok" | "falha" = "falha";

  try {
    // `SELECT 1` e não uma contagem: prova que a conexão vive sem fazer o pooler
    // trabalhar a cada checagem.
    await prisma.$queryRaw`SELECT 1`;
    banco = "ok";
  } catch {
    // Engolido de propósito: o corpo da resposta é público.
    banco = "falha";
  }

  const ok = banco === "ok";
  return NextResponse.json(
    {
      ok,
      banco,
      environment: environment(),
      release: release() ?? null,
      durationMs: Date.now() - inicio,
    },
    {
      status: ok ? 200 : 503,
      // Nunca cacheado: um health check em cache responde "ok" depois de morto,
      // que é pior do que não existir.
      headers: { "cache-control": "no-store" },
    },
  );
}
