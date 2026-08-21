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
 * Os DOIS carimbos. O `updatedAt` é `@updatedAt` no schema, e é ele que
 * responde a pergunta que a corrida NÃO responde: *houve escrita?*
 */
async function lerCarimbos(id: string): Promise<{ lastMessageAt: Date; updatedAt: Date }> {
  return withTenant(TENANT, (tx) =>
    tx.supportTicket.findUniqueOrThrow({
      where: { id },
      select: { lastMessageAt: true, updatedAt: true },
    }),
  );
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

    /*
     * ☠️ B379 — AQUI HAVIA UM `setTimeout(300)`, E ELE ERA O DEFEITO.
     *
     * A linha era `await new Promise((r) => setTimeout(r, 300))`, com o
     * comentário *"folga para garantir que a leitura dela aconteceu"*. Folga é
     * palpite: ela AFIRMAVA um fato (a leitura aconteceu) medindo outra coisa
     * (o relógio de parede). Sob carga o palpite erra, e erra do jeito mais
     * caro — o gate `testar-sistema:features` do sprint 2 rodou 4 processos de
     * vitest na mesma máquina e este caso reprovou a **5186 ms**, contra
     * **1502 ms** sozinho.
     *
     * ⚠️ E o vermelho NÃO era a asserção: era `P2028`. Reproduzido por execução
     * em 20/08/2026 —
     *
     *     Transaction already closed: … The timeout for this transaction was
     *     5000 ms, however 5369 ms passed since the start of the transaction.
     *
     * `withTenant` chama `prisma.$transaction(fn)` **sem opções**, então vale o
     * teto padrão do Prisma: **5000 ms**. A transação da "mais velha" fica
     * aberta de propósito atravessando a transação inteira da "mais nova"; o
     * `setTimeout` acrescentava a esse orçamento um temporizador que é
     * exatamente o que mais sofre com CPU disputada — event loop faminto não
     * entrega timer em 300 ms.
     *
     * O conserto NÃO é aumentar timeout (isso adia o vermelho para a próxima
     * máquina mais lenta). É parar de medir o relógio e passar a **esperar o
     * fato**: o ponto onde a leitura terminou já existia — é o callback. Ele
     * agora AVISA que leu e só então espera o portão. Zero tempo de parede.
     */
    let avisarQueLeu!: () => void;
    const leituraDaMaisVelhaAconteceu = new Promise<void>((resolve) => {
      avisarQueLeu = resolve;
    });
    let liberarAMaisVelha!: () => void;
    const portao = new Promise<void>((resolve) => {
      liberarAMaisVelha = resolve;
    });

    // A "mais velha" lê, avisa que leu, e fica segurada no portão.
    const maisVelha = responderComoOModuloFaz(id, MAIS_VELHA, async () => {
      avisarQueLeu();
      await portao;
    });

    /*
     * `race` e não `await` seco: se a transação da "mais velha" falhar ANTES de
     * ler (conexão, RLS, o que for), `avisarQueLeu` nunca é chamado e um await
     * simples penduraria o caso até o timeout do vitest — trocaríamos um erro
     * legível por um travamento. Com o `race`, a rejeição real chega primeiro e
     * aparece na mensagem.
     */
    await Promise.race([leituraDaMaisVelhaAconteceu, maisVelha]);

    // A "mais nova" atravessa inteira e commita.
    await responderComoOModuloFaz(id, MAIS_NOVA);

    // Só agora a mais velha escreve e commita, com a leitura obsoleta.
    liberarAMaisVelha();
    await maisVelha;

    expect((await lerLastMessageAt(id)).toISOString()).toBe(MAIS_NOVA.toISOString());
  });

  /*
   * ═══════════════════════════════════════════════════════════════════════════
   * ☠️ B398 — OS DOIS CASOS ABAIXO EXISTEM PORQUE A CORRIDA NÃO PROVAVA NADA.
   *
   * Ao consertar a B379 rodei a mutação obrigatória: troquei o corpo de
   * `avancarLastMessageAt` pela forma EM MEMÓRIA que ele existe para substituir
   * (`findUniqueOrThrow` → `Math.max` → `update`). Resultado medido em
   * 20/08/2026: **2 passed**. A mutação SOBREVIVEU aos dois casos de corrida.
   *
   * A razão é aritmética, não sorte: a versão em memória faz a leitura DENTRO
   * da própria transação, no instante da escrita. Sob READ COMMITTED essa
   * leitura é FRESCA — enxerga o 12h que a outra transação acabou de commitar —
   * e `max(12h, 11h)` dá 12h. O desfecho bate. As duas implementações só
   * divergem numa corrida de TRÊS pontas, que este arquivo não encena.
   *
   * ⚠️ Ou seja: a trava mais cara do arquivo (duas transações sobrepostas contra
   * o Postgres de verdade) é a que menos discrimina. É a família do B343 —
   * prova que afirma o desfecho e não o MECANISMO.
   *
   * O discriminador certo não precisa de concorrência nenhuma, e é este:
   * `updateMany` com guarda no `where` casa ZERO linhas quando o carimbo que
   * chega é mais velho — então NADA é escrito e o `@updatedAt` NÃO anda. A
   * forma em memória escreve a linha de qualquer jeito (com o mesmo valor) e o
   * `updatedAt` pula. Determinístico, sem relógio, sem carga, sem Neon disputado.
   *
   * Os dois casos andam JUNTOS de propósito: sozinho, o negativo passa também
   * para um `avancarLastMessageAt` que não faz nada.
   */
  it("carimbo mais VELHO não escreve linha nenhuma — quem compara é o Postgres", async () => {
    const id = await abrirChamado(MAIS_NOVA);
    const antes = await lerCarimbos(id);

    await withTenant(TENANT, (tx) => avancarLastMessageAt(tx, id, MAIS_VELHA));

    const depois = await lerCarimbos(id);
    expect(depois.lastMessageAt.toISOString()).toBe(MAIS_NOVA.toISOString());
    // A asserção que mata a forma em memória: NENHUMA escrita aconteceu.
    expect(depois.updatedAt.getTime()).toBe(antes.updatedAt.getTime());
  });

  it("carimbo mais NOVO escreve — senão o caso de cima passaria para um no-op", async () => {
    const id = await abrirChamado(MAIS_VELHA);
    const antes = await lerCarimbos(id);

    await withTenant(TENANT, (tx) => avancarLastMessageAt(tx, id, MAIS_NOVA));

    const depois = await lerCarimbos(id);
    expect(depois.lastMessageAt.toISOString()).toBe(MAIS_NOVA.toISOString());
    expect(depois.updatedAt.getTime()).toBeGreaterThanOrEqual(antes.updatedAt.getTime());
  });
});
