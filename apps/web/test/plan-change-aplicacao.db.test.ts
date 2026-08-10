// @vitest-environment node
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * `applyPendingPlanChange` CONTRA O BANCO DE VERDADE — B70, e depois B72/B73/B74.
 *
 * Os casos 4 a 6 nasceram do próprio B70: foi escrevendo esta prova que as três
 * lacunas apareceram, e elas se fecham juntas porque a correção é uma só — as
 * três escritas da função numa transação `withTenant` única, com o
 * compare-and-swap da intenção como primeira instrução. Ver o cabeçalho de
 * `lib/plan-change.ts` para o porquê da ordem.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO EXISTE (e por que aqui, e não em `packages/db/test`)
 *
 * O fix do B70 tinha teste — `apps/web/test/plan-change-imediato.test.ts` — mas
 * contra um `@repo/db` MOCKADO. Ele prova a SEQUÊNCIA de escritas da action, que
 * é onde o bug morava, e continua valendo por isso. O que ele não pode provar é
 * o EFEITO: um dublê em memória concorda com qualquer `where` que você escreva.
 *
 * E a suíte que roda contra banco de verdade (`packages/db/test/
 * seats.plan-change.test.ts`) nunca chamou esta função: ela simula as transições
 * de intenção à mão. Resultado: **o caminho que TIRA ACESSO DE MÉDICO nunca
 * tocou um Postgres em teste nenhum.** É essa lacuna que este arquivo fecha.
 *
 * O lugar natural seria `packages/db/test`. Não é alcançável: `lib/plan-change.ts`
 * abre com `import "server-only"` e importa `@/lib/clinical-access` e
 * `@/lib/observability`. O stub de `server-only` e o alias `@/` só existem no
 * `vitest.config.ts` DESTE app, e `packages/db` não depende de `web` (a direção
 * é a inversa, e inverter seria quebrar a fronteira de módulo do
 * `docs/arquitetura-mvp.md`). Tentado e verificado: falha na linha 1 com
 * "Cannot find package 'server-only'". Não é preferência de organização — é
 * falha dura. Daí a exceção nominal registrada no cabeçalho do
 * `vitest.config.ts`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * RUN_DB_TESTS=1 pnpm --filter web test -- plan-change-aplicacao.db
 *
 * Sem o gate, os casos são PULADOS (não passam em silêncio). O banco é o de
 * DEV — as contas de QA vivem lá, então tudo que este arquivo cria ele apaga
 * no `afterAll`, e nada aqui toca schema.
 */

/*
 * O `.env` do banco mora em `packages/db` e o Prisma NÃO o carrega em runtime
 * (só o CLI carrega). O runner deste app roda com CWD em `apps/web`, onde só
 * existe `.env.local` — então `process.loadEnvFile()` sem argumento não acha
 * `DATABASE_URL`. Precisa ser ANTES do import do `@repo/db`, e é por isso que
 * os imports abaixo são dinâmicos: `import` estático é içado para o topo do
 * módulo e rodaria antes desta linha.
 */
const aqui = dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile?.(join(aqui, "..", "..", "..", "packages", "db", ".env"));
} catch {
  // Ausente: os casos abaixo falham com erro de conexão claro, não em silêncio.
}

const { prisma, withTenant } = await import("@repo/db");
const { applyPendingPlanChange } = await import("@/lib/plan-change");

const T = randomUUID();
/** Clínica VIZINHA — existe só para o caso cross-tenant do B74. */
const T_VIZINHA = randomUUID();
const ADMIN = randomUUID();
/** Segunda gestora. Sem ela não dá para *virar* último admin no B73. */
const ADMIN2 = randomUUID();
const MED_A = randomUUID();
const MED_B = randomUUID();
const SEC = randomUUID();

async function criarMembro(userId: string, role: string, nome: string) {
  await prisma.user.create({
    data: { id: userId, name: nome, email: `${userId}@teste.dev`, emailVerified: true },
  });
  await prisma.member.create({
    data: { id: randomUUID(), userId, organizationId: T, role },
  });
}

/** Estado de assento de todos os membros da clínica, por userId. */
async function assentos(): Promise<Map<string, { estado: string; motivo: string | null }>> {
  const membros = await prisma.member.findMany({
    where: { organizationId: T },
    select: { userId: true, seatState: true, seatReason: true },
  });
  return new Map(membros.map((m) => [m.userId, { estado: m.seatState, motivo: m.seatReason }]));
}

/** Devolve todo mundo para ACTIVE — para um caso não herdar o estado do anterior. */
async function reativarTodos() {
  await prisma.member.updateMany({
    where: { organizationId: T },
    data: { seatState: "ACTIVE", seatChangedAt: null, seatReason: null },
  });
}

async function criarIntencao(toPlan: string, deactivateUserIds: string) {
  return withTenant(T, (tx) =>
    tx.planChangeIntent.create({
      data: {
        tenantId: T,
        fromPlan: "CLINICA",
        toPlan: toPlan as never,
        interval: "month",
        status: "PENDENTE",
        deactivateUserIds,
        createdBy: ADMIN,
      },
      select: { id: true },
    }),
  );
}

/** Quantos `plan.change_applied` a clínica tem hoje. É a métrica do B72. */
async function contarAplicacoes(): Promise<number> {
  const logs = await withTenant(T, (tx) =>
    tx.auditLog.findMany({ where: { action: "plan.change_applied" } }),
  );
  return logs.length;
}

/** O `plan.change_applied` mais recente, já com a metadata destrinchada. */
async function ultimaAplicacao(): Promise<{
  intentId?: string;
  deactivated?: string[];
  skippedLastAdmin?: string[];
} | null> {
  const log = await withTenant(T, (tx) =>
    tx.auditLog.findFirst({
      where: { action: "plan.change_applied" },
      orderBy: { createdAt: "desc" },
    }),
  );
  return (log?.metadata as never) ?? null;
}

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "B70/B72/B73/B74 — applyPendingPlanChange contra o banco",
  () => {
    beforeAll(async () => {
      await prisma.organization.create({
        data: { id: T, name: "Clínica B70", slug: `b70-${T.slice(0, 8)}` },
      });
      /*
       * Excedente REAL e aritmeticamente coerente: 3 médicos ativos indo para o
       * SOLO, cujo `max_doctors` é 1. Sobram 2 a mais, e são exatamente os dois
       * que a intenção manda desativar — restando a gestora, que é a única
       * ADMIN e por isso nunca pode ser alvo (invariante do Épico 14).
       *
       * A secretária existe para provar o que um `where` frouxo quebraria: ela
       * NÃO é médica, não está na lista, e tem que sobreviver ao `updateMany`.
       */
      await criarMembro(ADMIN, "ADMIN,MEDICO", "Dra. Gestora");
      await criarMembro(MED_A, "MEDICO", "Dr. A");
      await criarMembro(MED_B, "MEDICO", "Dr. B");
      await criarMembro(SEC, "SECRETARIA", "Secretária");
      /*
       * DUAS gestoras é o que torna o B73 encenável: com uma só, ninguém pode
       * *virar* o último admin — já é. O cenário do bug é a equipe mudando
       * durante o mês em que a intenção fica PENDENTE.
       */
      await criarMembro(ADMIN2, "ADMIN,MEDICO", "Dra. Sócia");

      /*
       * Clínica VIZINHA com o MESMO médico (B74). Não é artifício: médico
       * atendendo em duas clínicas é o caso comum, e é o único jeito de o
       * `userId` de um alvo existir em dois tenants ao mesmo tempo.
       */
      await prisma.organization.create({
        data: {
          id: T_VIZINHA,
          name: "Clínica Vizinha",
          slug: `b74-${T_VIZINHA.slice(0, 8)}`,
        },
      });
      await prisma.member.create({
        data: {
          id: randomUUID(),
          userId: MED_A,
          organizationId: T_VIZINHA,
          role: "MEDICO",
        },
      });
    });

    afterAll(async () => {
      // Limpeza no molde de `packages/db/test/seats.plan-change.test.ts`. As
      // duas primeiras vão por SQL cru porque a RLS barra o cliente base.
      await prisma.$executeRawUnsafe(
        `DELETE FROM "PlanChangeIntent" WHERE "tenantId" = $1`,
        T,
      );
      await prisma.$executeRawUnsafe(`DELETE FROM "AuditLog" WHERE "tenantId" = $1`, T);
      await prisma.member.deleteMany({
        where: { organizationId: { in: [T, T_VIZINHA] } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: [ADMIN, ADMIN2, MED_A, MED_B, SEC] } },
      });
      await prisma.organization.deleteMany({ where: { id: { in: [T, T_VIZINHA] } } });
      await prisma.$disconnect();
    });

    it("1 — desativa os escolhidos, fecha a intenção e registra na auditoria", async () => {
      await reativarTodos();
      const intent = await criarIntencao("SOLO", JSON.stringify([MED_A, MED_B]));

      // Estado inicial DIFERENTE do esperado: asserção sobre valor que já estava
      // lá passaria no código bugado.
      const antes = await assentos();
      expect([...antes.values()].every((a) => a.estado === "ACTIVE")).toBe(true);

      await applyPendingPlanChange(T, "SOLO", { intentId: intent.id });

      const depois = await assentos();
      // (a) os dois escolhidos perderam o assento...
      expect(depois.get(MED_A)?.estado).toBe("INACTIVE");
      expect(depois.get(MED_B)?.estado).toBe("INACTIVE");
      // ...com o motivo gravado. Vazio aqui vira "acesso sumiu sem explicação"
      // na tela de cobranca de quem perdeu o assento.
      expect(depois.get(MED_A)?.motivo).toBe("troca de plano para SOLO");
      expect(depois.get(MED_B)?.motivo).toBe("troca de plano para SOLO");

      // (b) e MAIS NINGUÉM. Um `where` sem o filtro de userId derrubaria a
      // clínica inteira, e o teste mockado não distingue isso de um acerto.
      expect(depois.get(ADMIN)?.estado).toBe("ACTIVE");
      expect(depois.get(SEC)?.estado).toBe("ACTIVE");

      // (c) a intenção fechou, com carimbo.
      const fechada = await withTenant(T, (tx) =>
        tx.planChangeIntent.findFirst({ where: { id: intent.id } }),
      );
      expect(fechada?.status).toBe("APLICADA");
      expect(fechada?.appliedAt).toBeInstanceOf(Date);

      // (d) e a auditoria diz QUEM saiu — é o que sustenta a conversa depois.
      const log = await withTenant(T, (tx) =>
        tx.auditLog.findFirst({ where: { action: "plan.change_applied" } }),
      );
      expect(log).not.toBeNull();
      const meta = log?.metadata as { intentId?: string; deactivated?: string[] } | null;
      expect(meta?.intentId).toBe(intent.id);
      expect([...(meta?.deactivated ?? [])].sort()).toEqual([MED_A, MED_B].sort());
    });

    it("2 — o webhook chegando depois do caminho imediato não desativa mais ninguém", async () => {
      /*
       * O cenário REAL, não hipótese: `confirmPlanChange` aplica na hora (upgrade),
       * e o webhook do Stripe chega segundos depois e roda o MESMO
       * `applyPendingPlanChange`. Aqui ele é chamado como o webhook chama — SEM
       * `intentId`, porque o webhook só conhece o plano confirmado.
       */
      expect((await assentos()).get(MED_A)?.estado).toBe("INACTIVE");

      /*
       * Reativa TODO MUNDO antes da segunda passada. Sem isto o caso não prova
       * nada: reaplicar gravaria `INACTIVE` por cima de quem já estava
       * `INACTIVE`, o resultado final seria idêntico e a asserção passaria
       * mesmo com a idempotência quebrada. Partindo de todos ACTIVE, qualquer
       * reaplicação aparece.
       */
      await reativarTodos();
      await applyPendingPlanChange(T, "SOLO");

      const depois = await assentos();
      // A intenção de SOLO já está APLICADA: não casa, e ninguém é tocado.
      expect([...depois.values()].every((a) => a.estado === "ACTIVE")).toBe(true);
      expect(depois.get(MED_A)?.motivo).toBeNull();

      // Nenhuma intenção nova foi fechada: continua exatamente um `plan.change_applied`.
      const logs = await withTenant(T, (tx) =>
        tx.auditLog.findMany({ where: { action: "plan.change_applied" } }),
      );
      expect(logs).toHaveLength(1);
    });

    it("3 — deactivateUserIds com JSON corrompido não desativa ninguém", async () => {
      /*
       * O `catch` de `lib/plan-change.ts` promete fail-closed DO LADO HUMANO:
       * deixar médico com acesso é recuperável, tirar por engano não é. Nunca
       * havia sido exercido.
       *
       * Não é alcançável por `confirmPlanChange` — ela sempre grava
       * `JSON.stringify([...alvos])`, que é válido por construção. Chega-se aqui
       * por linha antiga, escrita manual ou dado corrompido, que é precisamente
       * quando ninguém está olhando. Por isso a intenção é escrita com lixo
       * direto no banco.
       */
      await reativarTodos();
      /*
       * JSON TRUNCADO contendo os ids de verdade — a corrupção realista (escrita
       * cortada), e a mais exigente: os dois userIds ESTÃO ali dentro. Um parse
       * leniente (regex, "tenta consertar", split na vírgula) acharia os dois e
       * desativaria. Um payload sem id nenhum deixaria este caso passar por
       * acidente mesmo com o fail-closed quebrado.
       */
      const intent = await criarIntencao("PRO", `["${MED_A}","${MED_B}"`);

      await applyPendingPlanChange(T, "PRO", { intentId: intent.id });

      const depois = await assentos();
      // A garantia: payload ilegível NÃO vira desativação em massa nem parcial.
      expect([...depois.values()].every((a) => a.estado === "ACTIVE")).toBe(true);

      // Mas a intenção FECHA mesmo assim: deixá-la PENDENTE faria toda reentrega
      // de webhook tropeçar no mesmo lixo para sempre.
      const fechada = await withTenant(T, (tx) =>
        tx.planChangeIntent.findFirst({ where: { id: intent.id } }),
      );
      expect(fechada?.status).toBe("APLICADA");

      // E a auditoria registra a lista VAZIA — o rastro de que ninguém saiu.
      const log = await withTenant(T, (tx) =>
        tx.auditLog.findFirst({
          where: { action: "plan.change_applied" },
          orderBy: { createdAt: "desc" },
        }),
      );
      const meta = log?.metadata as { intentId?: string; deactivated?: string[] } | null;
      expect(meta?.intentId).toBe(intent.id);
      expect(meta?.deactivated).toEqual([]);
    });

    it("4 — B72: duas aplicações CONCORRENTES da mesma intenção geram UM audit log", async () => {
      /*
       * ⚠️ O caso 2 (idempotência) NÃO pega isto e não adianta reescrevê-lo: ele
       * é SEQUENCIAL, e sequencialmente o `findFirst` da segunda passada já não
       * acha nada — o bug do B72 nunca aparece. Ele mora na janela TOCTOU entre
       * o `findFirst` e a conclusão, e só duas execuções DE VERDADE simultâneas
       * a abrem. É o cenário real: `confirmPlanChange` aplicando o upgrade na
       * hora enquanto o webhook do Stripe chega no mesmo instante.
       *
       * E a asserção tem que ser a CONTAGEM DE AUDITORIA, não o estado dos
       * assentos: desativar duas vezes deixa o mesmo `seatState`, então o
       * estado final concorda com o bug. O que não concorda é o rastro —
       * `AuditLog` em duplicata e `seatChangedAt` reescrito, num registro que
       * existe para dizer QUANDO o médico perdeu o assento.
       */
      await reativarTodos();
      const antes = await contarAplicacoes();
      const intent = await criarIntencao("SOLO", JSON.stringify([MED_A, MED_B]));

      /*
       * ⚠️ AQUECER O POOL NÃO É SUPERSTIÇÃO — sem isto o caso não mede nada.
       *
       * Os casos 1 a 3 rodam em série, então o pool do Prisma abriu UMA conexão
       * só. Disparando o `Promise.all` nesse estado, a primeira chamada usa a
       * conexão quente e a segunda espera o handshake TLS com o Neon (~300ms,
       * medido) — tempo suficiente para a primeira concluir tudo, e aí a
       * segunda já não acha a intenção PENDENTE. O caso passava no código
       * bugado por acidente de latência. Este `Promise.all` de leituras obriga
       * o pool a abrir as conexões ANTES da corrida, e só então as duas
       * execuções começam de fato juntas.
       */
      await Promise.all([
        prisma.member.count({ where: { organizationId: T } }),
        prisma.user.count({ where: { id: ADMIN } }),
        prisma.organization.count({ where: { id: T } }),
      ]);

      const resultados = await Promise.allSettled([
        applyPendingPlanChange(T, "SOLO", { intentId: intent.id }),
        applyPendingPlanChange(T, "SOLO", { intentId: intent.id }),
      ]);
      // Perder a corrida é o fluxo NORMAL do upgrade, não exceção: quem chega
      // em segundo sai calado. Um `throw` aqui viraria ruído no Sentry.
      expect(resultados.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);

      // A prova: UMA aplicação a mais, não duas.
      expect(await contarAplicacoes()).toBe(antes + 1);

      // E o efeito aconteceu de fato — não é "um log só porque nada rodou".
      const depois = await assentos();
      expect(depois.get(MED_A)?.estado).toBe("INACTIVE");
      expect(depois.get(MED_B)?.estado).toBe("INACTIVE");
      expect((await ultimaAplicacao())?.intentId).toBe(intent.id);
    });

    it("5 — B73: quem VIROU último admin é pulado, e os outros alvos saem", async () => {
      /*
       * O intervalo é o bug. No fim de ciclo a intenção fica PENDENTE por até
       * um mês entre a validação da porta (`confirmPlanChange:135`) e esta
       * aplicação — e a equipe muda nesse meio. Aqui a outra gestora sai DEPOIS
       * de a intenção estar gravada, e a Dra. Sócia, que era só mais uma quando
       * a clínica escolheu, chega na aplicação como a última pessoa com gestão.
       */
      await reativarTodos();
      const intent = await criarIntencao("SOLO", JSON.stringify([ADMIN2, MED_A]));

      // ...e SÓ AGORA a outra gestora deixa a clínica. A intenção já está no
      // banco, exatamente como o fim de ciclo faz.
      await prisma.member.updateMany({
        where: { organizationId: T, userId: ADMIN },
        data: { seatState: "INACTIVE", seatReason: "saiu da clínica" },
      });

      await applyPendingPlanChange(T, "SOLO", { intentId: intent.id });

      const depois = await assentos();
      // (a) a última gestão FICA. Sem isto a clínica perde quem pode
      // administrá-la — e ninguém restante consegue desfazer.
      expect(depois.get(ADMIN2)?.estado).toBe("ACTIVE");
      expect(depois.get(ADMIN2)?.motivo).toBeNull();
      // (b) mas ela não serve de escudo: o outro alvo sai normalmente. Abortar
      // a troca inteira puniria os demais por uma mudança de equipe.
      expect(depois.get(MED_A)?.estado).toBe("INACTIVE");

      // (c) e o motivo do pulo fica escrito. Sem isso, "mandei desativar e
      // continua com acesso" vira chamado de suporte sem resposta.
      const meta = await ultimaAplicacao();
      expect(meta?.intentId).toBe(intent.id);
      expect(meta?.skippedLastAdmin).toEqual([ADMIN2]);
      expect(meta?.deactivated).toEqual([MED_A]);
    });

    it("6 — B74: o mesmo médico na clínica vizinha não é tocado", async () => {
      /*
       * REDE DE REGRESSÃO, e é honesto dizer o que ela mede. `member` não tem
       * RLS (decisão registrada na migration `20260721221656`), então mover a
       * escrita para `withTenant` NÃO acrescentou isolamento nenhum: quem
       * separa as clínicas aqui é — e continua sendo — o `organizationId` do
       * `where`. Este caso passa no código antigo e no novo de propósito; ele
       * não cobre o B74, cobre o dia em que alguém tirar aquele filtro achando
       * que "o withTenant resolve". Contraprova correspondente: remover o
       * `organizationId` do `where` faz este caso reprovar.
       */
      await reativarTodos();
      const intent = await criarIntencao("SOLO", JSON.stringify([MED_A]));

      const vizinhoAntes = await prisma.member.findFirst({
        where: { organizationId: T_VIZINHA, userId: MED_A },
        select: { seatState: true, seatReason: true },
      });
      expect(vizinhoAntes?.seatState).toBe("ACTIVE");

      await applyPendingPlanChange(T, "SOLO", { intentId: intent.id });

      // Na clínica que trocou de plano, o assento cai...
      expect((await assentos()).get(MED_A)?.estado).toBe("INACTIVE");

      // ...e na vizinha, que não trocou nada, o médico segue atendendo.
      const vizinhoDepois = await prisma.member.findFirst({
        where: { organizationId: T_VIZINHA, userId: MED_A },
        select: { seatState: true, seatReason: true },
      });
      expect(vizinhoDepois?.seatState).toBe("ACTIVE");
      expect(vizinhoDepois?.seatReason).toBeNull();
    });
  },
);
