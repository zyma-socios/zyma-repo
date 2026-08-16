import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { withTenant } from "../src/index";
import { avancarLastMessageAt } from "../src/support-reply";

/**
 * PROBE DIV4 — duas respostas ao MESMO chamado ao mesmo tempo.
 *
 * O caso alternativo da feature 3.1 diz: "E se dois admins responderem ao mesmo
 * tempo: as duas mensagens entram na thread, em ordem. Sem lock (DIV4)."
 *
 * `nextLastMessageAt` prometia no comentário que a thread "não pode andar para
 * trás". O teste que existe (`support.rls.test.ts`) prova isso para escritas
 * SEQUENCIAIS. Este arquivo pergunta a outra metade: a promessa sobrevive a duas
 * transações CONCORRENTES?
 *
 * ⚠️ O PASSADO NO VERBO CERTO: ela NÃO sobreviveu, e é por isso que
 * `avancarLastMessageAt` existe. `nextLastMessageAt` foi apagada de
 * `@repo/contracts` em 17/08/2026 (B65, sprint 1 da SPEC-PRE-PENTEST), quando o
 * lado da CLÍNICA — que ficara para trás por dez dias — passou a chamar esta
 * função também. Hoje ela é a única forma de escrever o campo, nos dois lados,
 * e este arquivo é a prova dela contra o Postgres de verdade.
 *
 * RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */

const TENANT = randomUUID();
const AUTOR = `zt-user-${randomUUID().slice(0, 8)}`;

async function abrirChamado(lastMessageAt: Date): Promise<string> {
  return withTenant(TENANT, async (tx) => {
    const t = await tx.supportTicket.create({
      data: {
        tenantId: TENANT,
        openedByUserId: AUTOR,
        category: "PROBLEMA",
        subject: "Corrida de lastMessageAt",
        lastMessageAt,
      },
      select: { id: true },
    });
    return t.id;
  });
}

async function lerLastMessageAt(id: string): Promise<Date> {
  const t = await withTenant(TENANT, (tx) =>
    tx.supportTicket.findUniqueOrThrow({ where: { id }, select: { lastMessageAt: true } }),
  );
  return t.lastMessageAt;
}

/**
 * A transação de resposta, com a MESMA sequência de `recordAdminSupportReply`:
 * lê o chamado, escreve o status e avança o carimbo por `avancarLastMessageAt`.
 *
 * A leitura do início não é enfeite — é ela que abre a janela do defeito. Ela
 * existe no módulo real (é de lá que saem `openedByUserId` e `category`), e a
 * versão antiga do código comparava contra ESTE valor, já obsoleto na hora de
 * escrever.
 *
 * `esperar` é o ponto de sincronismo que força a sobreposição das duas
 * transações — sem ele as duas correriam em série e o defeito não apareceria.
 */
async function responderComoOModuloFaz(
  ticketId: string,
  carimboDaMensagem: Date,
  esperar?: () => Promise<void>,
): Promise<void> {
  await withTenant(TENANT, async (tx) => {
    await tx.supportTicket.findUniqueOrThrow({
      where: { id: ticketId },
      select: { lastMessageAt: true },
    });
    if (esperar) await esperar();
    await tx.supportTicket.update({
      where: { id: ticketId },
      data: { status: "RESPONDIDO" },
    });
    await avancarLastMessageAt(tx, ticketId, carimboDaMensagem);
  });
}

const T0 = new Date("2026-08-01T10:00:00.000Z");
const MAIS_NOVA = new Date("2026-08-01T12:00:00.000Z");
const MAIS_VELHA = new Date("2026-08-01T11:00:00.000Z");

describe.skipIf(!process.env.RUN_DB_TESTS)("DIV4 — lastMessageAt sob concorrência", () => {
  afterAll(async () => {
    await withTenant(TENANT, (tx) =>
      tx.supportTicket.deleteMany({ where: { tenantId: TENANT } }),
    );
  });

  it("SEQUENCIAL: a mensagem fora de ordem não faz a fila andar para trás", async () => {
    // A linha de base, que já passa — é o que `support.rls.test.ts` prova.
    const id = await abrirChamado(T0);
    await responderComoOModuloFaz(id, MAIS_NOVA);
    await responderComoOModuloFaz(id, MAIS_VELHA);
    expect((await lerLastMessageAt(id)).toISOString()).toBe(MAIS_NOVA.toISOString());
  });

  it("CONCORRENTE: duas respostas sobrepostas — a mais velha commita por último", async () => {
    /*
     * A sobreposição real: as DUAS transações leem `lastMessageAt = T0` antes de
     * qualquer uma escrever. A que carrega a mensagem MAIS NOVA commita primeiro;
     * a que carrega a MAIS VELHA commita depois, e grava o máximo que ela
     * calculou com a leitura VELHA — max(T0, 11h) = 11h.
     *
     * Se a comparação valesse de verdade, o resultado seria 12h.
     */
    const id = await abrirChamado(T0);

    let liberarAMaisVelha!: () => void;
    const portao = new Promise<void>((resolve) => {
      liberarAMaisVelha = resolve;
    });

    // A "mais velha" lê primeiro e fica segurada no portão, com a leitura em mãos.
    const maisVelha = responderComoOModuloFaz(id, MAIS_VELHA, () => portao);
    // Folga para garantir que a leitura dela aconteceu antes da outra escrever.
    await new Promise((r) => setTimeout(r, 300));

    // A "mais nova" atravessa inteira e commita.
    await responderComoOModuloFaz(id, MAIS_NOVA);

    // Só agora a mais velha escreve e commita, com a leitura obsoleta.
    liberarAMaisVelha();
    await maisVelha;

    expect((await lerLastMessageAt(id)).toISOString()).toBe(MAIS_NOVA.toISOString());
  });
});
