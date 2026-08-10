// @vitest-environment node
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * `applyPendingPlanChange` CONTRA O BANCO DE VERDADE — B70.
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
const ADMIN = randomUUID();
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

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "B70 — applyPendingPlanChange contra o banco",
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
    });

    afterAll(async () => {
      // Limpeza no molde de `packages/db/test/seats.plan-change.test.ts`. As
      // duas primeiras vão por SQL cru porque a RLS barra o cliente base.
      await prisma.$executeRawUnsafe(
        `DELETE FROM "PlanChangeIntent" WHERE "tenantId" = $1`,
        T,
      );
      await prisma.$executeRawUnsafe(`DELETE FROM "AuditLog" WHERE "tenantId" = $1`, T);
      await prisma.member.deleteMany({ where: { organizationId: T } });
      await prisma.user.deleteMany({ where: { id: { in: [ADMIN, MED_A, MED_B, SEC] } } });
      await prisma.organization.deleteMany({ where: { id: T } });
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
  },
);
