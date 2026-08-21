import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/index";
import { executarPurga } from "../src/purge-assistant";

/**
 * A PURGA DE 30 DIAS contra o banco de verdade (Sprint 4, feature 4.1 — D115).
 *
 * `purge-assistant.test.ts` prova a BORDA (a aritmética do corte, com relógio
 * dublado). Este arquivo prova o que só o Postgres pode responder: que as duas
 * queries do `executarPurga` selecionam o conjunto que a borda descreve, e que
 * a ORDEM dos dois deletes não leva junto mensagem que estava dentro da janela.
 *
 * ☠️ O PREDICADO DA THREAD PRECISA DAS DUAS CONDIÇÕES — vazia **E** antiga — e
 * cada metade morreu de um jeito diferente:
 *
 * - **Só por idade** (sem "vazia"): a thread carrega `onDelete: Cascade`, então
 *   apagar por idade leva junto as mensagens RECENTES de toda conversa velha.
 *   Quem reabre em agosto um fio de junho perde os dois lados dele. A conversa
 *   de 60 dias com mensagem de ontem, semeada abaixo, reprova essa troca.
 * - **Só por vazia** (sem idade): apaga a conversa que está NASCENDO, na janela
 *   entre criar a thread e gravar a primeira mensagem. A conversa `T_NASCENDO`
 *   reprova essa. ⚠️ Esta metade não foi encontrada por leitura: apareceu
 *   porque a suíte alternou de contagem, e a alternância era o defeito falando.
 *
 * Nos dois casos o sintoma é "o produto apagou o que prometeu guardar", e ele
 * não deixa rastro para comparar — dado que sumiu não se percebe faltando.
 *
 * ⚠️ Roda pelo OWNER, não pelo `zyma_app`. As duas tabelas têm RLS e a purga é
 * cross-tenant por natureza — sob o papel do app ela apagaria ZERO linhas sem
 * erro nenhum, que é exatamente o modo de falha que o script avisa.
 *
 *   RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */

const AGORA = new Date();
const DIA = 24 * 60 * 60 * 1000;
const criadaHa = (dias: number) => new Date(AGORA.getTime() - dias * DIA);

const T = randomUUID();
const USER = randomUUID();
const MARCA = `purga-${randomUUID().slice(0, 8)}`;

const owner = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

/** Ids fixos para as asserções nomearem qual conversa sobreviveu. */
const T_29 = randomUUID();
const T_30 = randomUUID();
const T_31 = randomUUID();
const T_VELHA_COM_MSG_NOVA = randomUUID();
/** A conversa que está NASCENDO: existe, ainda sem mensagem. */
const T_NASCENDO = randomUUID();

async function semear(
  threadId: string,
  idadeDaThread: number,
  idadesDasMensagens: number[],
): Promise<void> {
  await owner.$executeRaw`
    INSERT INTO "AssistantThread" ("id","tenantId","userId","title","createdAt","updatedAt")
    VALUES (${threadId}, ${T}, ${USER}, ${MARCA}, ${criadaHa(idadeDaThread)}, now())
  `;
  for (const idade of idadesDasMensagens) {
    await owner.$executeRaw`
      INSERT INTO "AssistantMessage" ("id","tenantId","threadId","role","content","createdAt")
      VALUES (${randomUUID()}, ${T}, ${threadId}, 'user', ${`${MARCA} ${idade}d`},
              ${criadaHa(idade)})
    `;
  }
}

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "purga do assistente contra o banco (Sprint 4, feature 4.1)",
  () => {
    beforeAll(async () => {
      await prisma.organization.create({
        data: { id: T, name: "Clínica Purga", slug: `pg-${T.slice(0, 8)}` },
      });
      await semear(T_29, 29, [29]);
      await semear(T_30, 30, [30]);
      await semear(T_31, 31, [31]);
      /*
       * O caso que a ordem dos deletes decide: conversa de 60 dias em que
       * alguém escreveu ontem. A mensagem velha sai; a de ontem fica; e a
       * thread NÃO pode sumir, porque ainda tem mensagem dentro da janela.
       */
      await semear(T_VELHA_COM_MSG_NOVA, 60, [60, 1]);
      // A conversa que está NASCENDO: criada agora, ainda sem mensagem nenhuma.
      await semear(T_NASCENDO, 0, []);
    });

    afterAll(async () => {
      await owner.$executeRaw`DELETE FROM "AssistantThread" WHERE "tenantId" = ${T}`;
      await prisma.organization.deleteMany({ where: { id: T } });
      await owner.$disconnect();
      await prisma.$disconnect();
    });

    it("o dry-run CONTA e não apaga nada @spec:AC-4.1.9", async () => {
      const antes = await owner.$queryRaw<{ n: bigint }[]>`
        SELECT count(*) AS n FROM "AssistantMessage" WHERE "tenantId" = ${T}
      `;
      expect(Number(antes[0]!.n)).toBe(5);

      const r = await executarPurga(owner as never, { agora: AGORA, aplicar: false });
      expect(r.aplicado).toBe(false);

      /*
       * ☠️ OS NÚMEROS, E NÃO SÓ O "NÃO APAGOU". O dry-run existe para um humano
       * DECIDIR olhando estes dois números — se eles estiverem errados, o ensaio
       * é pior que inútil: ele autoriza uma execução com base em contagem falsa.
       *
       * A primeira versão deste caso conferia só `aplicado: false` e que as
       * cinco mensagens continuavam lá. A campanha de mutação mostrou o buraco:
       * trocar `every` por `some` na conta de conversas (o que faria o ensaio
       * relatar 2 em vez de 1) **sobreviveu à suíte inteira**.
       *
       * 2 mensagens: a de 31 dias e a de 60. 1 conversa: só a de 31 dias fica
       * sem nenhuma mensagem — a de 60 tem a de ontem e continua de pé.
       */
      expect(r.mensagens).toBe(2);
      expect(r.conversasVazias).toBe(1);
      expect(r.cutoff.getTime()).toBe(AGORA.getTime() - 30 * DIA);

      const depois = await owner.$queryRaw<{ n: bigint }[]>`
        SELECT count(*) AS n FROM "AssistantMessage" WHERE "tenantId" = ${T}
      `;
      /*
       * ☠️ A ASSERÇÃO QUE FAZ O DRY-RUN VALER: as cinco continuam lá. Sem ela,
       * "o padrão é dry-run" é uma frase no README — e um `--aplicar` invertido
       * por engano passaria neste arquivo inteiro.
       */
      expect(Number(depois[0]!.n)).toBe(5);
    });

    it("apaga o que passou de 30 dias, e NADA com menos @spec:AC-4.1.9", async () => {
      await executarPurga(owner as never, { agora: AGORA, aplicar: true });

      const restantes = await owner.$queryRaw<{ content: string }[]>`
        SELECT "content" FROM "AssistantMessage" WHERE "tenantId" = ${T}
         ORDER BY "createdAt" DESC
      `;
      /*
       * 29 fica, 30 fica, 31 sai — e é o 30 que separa "mais de 30 dias" de "30
       * ou mais". Com 29 e 31 só, um `lte` no lugar do `lt` passaria batido.
       */
      expect(restantes.map((m) => m.content)).toEqual([
        `${MARCA} 1d`,
        `${MARCA} 29d`,
        `${MARCA} 30d`,
      ]);
    });

    it("a conversa velha com mensagem recente NÃO some @spec:AC-4.1.9", async () => {
      // Já purgado pelo caso anterior — este confere o efeito na thread.
      const threads = await owner.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "AssistantThread" WHERE "tenantId" = ${T} ORDER BY "createdAt"
      `;
      const ids = threads.map((t) => t.id);

      expect(ids).toContain(T_VELHA_COM_MSG_NOVA); // 60 dias, mas escreveu ontem
      expect(ids).toContain(T_29);
      expect(ids).toContain(T_30);
      // A de 31 dias perdeu a única mensagem que tinha: virou casca e saiu.
      expect(ids).not.toContain(T_31);

      // E a mensagem de ontem dela continua inteira — é o que o cascade levaria.
      const dela = await owner.$queryRaw<{ content: string }[]>`
        SELECT "content" FROM "AssistantMessage" WHERE "threadId" = ${T_VELHA_COM_MSG_NOVA}
      `;
      expect(dela.map((m) => m.content)).toEqual([`${MARCA} 1d`]);
    });

    it("☠️ a conversa que está NASCENDO não é apagada @spec:AC-4.1.9", async () => {
      /*
       * ═══════════════════════════════════════════════════════════════════════
       * ESTE CASO NASCEU DE UM DEFEITO DE PRODUÇÃO, achado por a suíte alternar
       * de contagem — e não por leitura de código.
       *
       * A rota cria a `AssistantThread` e escreve a primeira `AssistantMessage`
       * em seguida. ENTRE as duas escritas, a conversa tem zero mensagens. O
       * predicado original da purga era só "thread sem nenhuma mensagem", sem
       * olhar idade — então uma passada da purga nessa janela apagaria a
       * conversa que o usuário acabou de abrir.
       *
       * ⚠️ O SINTOMA SERIA INTERMITENTE E IRREPRODUZÍVEL: "sumiu a conversa que
       * eu acabei de abrir", uma vez a cada tantas, sem erro em log nenhum. Com
       * cron diário varrendo muitas clínicas, a janela é pequena e real.
       *
       * Foi assim que apareceu aqui: este arquivo roda `executarPurga` sem
       * filtro de tenant (a purga É cross-tenant), e ele apagava as threads
       * recém-criadas do `assistant-thread.rls.test.ts` rodando em paralelo.
       * A "flakiness" era o defeito falando.
       * ═══════════════════════════════════════════════════════════════════════
       */
      const viva = await owner.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "AssistantThread" WHERE "id" = ${T_NASCENDO}
      `;
      expect(viva.length).toBe(1);

      // E continua viva depois de mais uma passada, com --aplicar.
      await executarPurga(owner as never, { agora: AGORA, aplicar: true });
      const aindaViva = await owner.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "AssistantThread" WHERE "id" = ${T_NASCENDO}
      `;
      expect(aindaViva.length).toBe(1);
    });

    it("rodar de novo é inofensivo — a segunda passada não acha mais nada @spec:AC-4.1.9", async () => {
      // A rotina é diária: rodar duas vezes no mesmo dia não pode ser diferente
      // de rodar uma. Sem isto, um agendador que dispara em duplicata (o cron do
      // WhatsApp já teve reentrega) viraria surpresa.
      const r = await executarPurga(owner as never, { agora: AGORA, aplicar: true });
      expect(r.mensagens).toBe(0);
      expect(r.conversasVazias).toBe(0);
    });
  },
);
