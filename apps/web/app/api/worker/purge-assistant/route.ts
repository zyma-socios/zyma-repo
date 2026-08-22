import { NextResponse, type NextRequest } from "next/server";
import { ASSISTANT_RETENTION_DAYS, executarPurga, prisma, withTenant } from "@repo/db";
import { log } from "@/lib/observability";
import { internalWorkerSecret } from "@/lib/scribe-services";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * AGENDADOR DA PURGA DAS CONVERSAS DO ASSISTENTE — 30 dias (D115), **B415**.
 *
 * O que ele existe para consertar: a lista de histórico **promete ao usuário**
 * que a conversa some em 30 dias (`AC-4.1.10`, com teste) e, até 22/08/2026,
 * nada executava a purga — nem cron, nem QStash, nem rota. A purga funcionava e
 * era testada na borda de 29/30/31 dias; faltava quem a chamasse.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTA ROTA ITERA CLÍNICAS EM VEZ DE APAGAR DE UMA VEZ
 *
 * `AssistantThread` e `AssistantMessage` têm RLS por tenant, e esta rota roda
 * como `zyma_app`, que é **NOBYPASSRLS**. Um `deleteMany` cross-tenant daqui
 * casaria com política nenhuma e apagaria **ZERO linhas devolvendo 200** — o
 * cron ficaria verde para sempre enquanto a conversa segue viva, e nenhum
 * alarme pegaria, porque não há erro para alarmar. É a mesma armadilha da
 * **D133** (a soma do teto global voltando zero sem erro) e a razão pela qual
 * copiar o molde óbvio de worker era a saída errada.
 *
 * O caminho que funciona é o do `whatsapp-sweep`, e é o daqui:
 *
 *   `organization`  ← tabela do Better Auth, SEM RLS: o único jeito legítimo
 *      └─ `withTenant(id, tx => executarPurga(tx, …))`   de enumerar tenants
 *
 * O `zyma_app` **tem** grant de DELETE nestas duas tabelas — elas nascem
 * graváveis de propósito, porque é o runtime que escreve conversa. A RLS apenas
 * o limita ao tenant corrente, que é exatamente o que `withTenant` resolve.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ É UM `GET`, E NÃO POR ESCOLHA: o Vercel Cron invoca a rota com **GET**.
 * Um GET que apaga contraria a higiene de HTTP, e a compensação está na
 * autenticação — sem `CRON_SECRET` casando, ninguém chega no banco.
 *
 * ☠️ **FALHA FECHADA EM PRODUÇÃO.** Sem `CRON_SECRET` configurado, a rota
 * **recusa** em vez de liberar: um endpoint de DELETE que fica aberto porque
 * alguém esqueceu de setar uma env é o pior default possível. Em produção não
 * há atalho de desenvolvimento nenhum.
 *
 * ⚠️ `?ensaio=1` roda em **dry-run**: conta e devolve o que apagaria, sem
 * apagar. É o que permite conferir contra produção sem risco — mesma disciplina
 * do script, cujo padrão também é ensaio.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O ORÇAMENTO DE TEMPO, E A STARVATION QUE ELE PODE CRIAR
 *
 * A passada percorre TODAS as clínicas. Se o orçamento estourar, ela para e
 * **avisa quantas ficaram** — truncar em silêncio faria a varredura parecer
 * completa quando não foi.
 *
 * ☠️ Só que a ordem das clínicas é estável, então uma passada que trunca sempre
 * abandona **as mesmas** do fim da lista, e elas nunca seriam purgadas. Duas
 * coisas seguram isso hoje: o predicado só alcança dado com mais de 30 dias
 * (depois da primeira passada o volume diário é pequeno) e o aviso é `error`,
 * não `warn` — ele existe para ser visto. **Se ele aparecer, a saída imediata é
 * o script manual** (`pnpm --filter @repo/db purge:assistant -- --aplicar`), e a
 * definitiva é ordenar por "quem foi purgada há mais tempo", que exige coluna
 * nova. Não inventei a coluna aqui para não resolver por suposição um problema
 * que ainda não aconteceu.
 */

/**
 * Teto de tempo da passada, com folga sobre o `maxDuration`.
 *
 * ⚠️ Menor que os 300s de propósito: estourar o limite da plataforma mata a
 * função no meio, e aí não há log nenhum dizendo o que ficou para trás. Parar
 * sozinho antes é o que torna a truncagem VISÍVEL.
 */
const ORCAMENTO_MS = 240_000;

function autorizado(req: NextRequest): boolean {
  const segredo = process.env.CRON_SECRET;
  const cabecalho = req.headers.get("authorization");

  if (segredo) return cabecalho === `Bearer ${segredo}`;

  /*
   * Sem `CRON_SECRET`: em produção isto é recusa, e não liberação. Fora dela, o
   * mesmo atalho que o `whatsapp-sweep` usa para dar para testar à mão.
   */
  if (process.env.NODE_ENV === "production") return false;
  return req.headers.get("x-zyma-internal") === internalWorkerSecret();
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const aplicar = req.nextUrl.searchParams.get("ensaio") !== "1";
  const agora = new Date();
  const comecou = Date.now();

  // Sem RLS (Better Auth), e por isso é o único caminho legítimo para enumerar
  // tenants. Cada clínica é purgada depois sob `withTenant`.
  const clinicas = await prisma.organization.findMany({ select: { id: true } });

  let mensagens = 0;
  let conversasVazias = 0;
  let clinicasVisitadas = 0;
  let cutoff: Date | null = null;

  for (const { id: tenantId } of clinicas) {
    if (Date.now() - comecou > ORCAMENTO_MS) break;

    const resumo = await withTenant(tenantId, (tx) =>
      executarPurga(tx, { agora, aplicar }),
    );

    mensagens += resumo.mensagens;
    conversasVazias += resumo.conversasVazias;
    clinicasVisitadas += 1;
    cutoff ??= resumo.cutoff;

    /*
     * Log só de quem TINHA o que apagar. Uma linha por clínica silenciosa
     * afogaria o sinal — e o número que interessa quando nada acontece é o
     * total, que sai no fim.
     */
    if (resumo.mensagens > 0 || resumo.conversasVazias > 0) {
      log.assistant.info("purga", {
        tenantId,
        mensagens: resumo.mensagens,
        conversasVazias: resumo.conversasVazias,
        aplicado: resumo.aplicado,
      });
    }
  }

  const truncado = clinicasVisitadas < clinicas.length;
  if (truncado) {
    /*
     * `error`, não `warn`: ver o docblock sobre starvation. As clínicas do fim
     * da lista são sempre as mesmas, então uma truncagem repetida deixa um
     * grupo fixo sem purga — e a promessa de 30 dias quebra só para ele.
     */
    log.assistant.error("orçamento da purga estourou — clínicas ficaram de fora", {
      visitadas: clinicasVisitadas,
      total: clinicas.length,
      faltaram: clinicas.length - clinicasVisitadas,
    });
  }

  return NextResponse.json({
    ok: true,
    ensaio: !aplicar,
    retencaoDias: ASSISTANT_RETENTION_DAYS,
    cutoff: cutoff?.toISOString() ?? null,
    clinicas: clinicasVisitadas,
    mensagens,
    conversasVazias,
    truncado,
  });
}
