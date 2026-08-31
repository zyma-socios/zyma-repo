// @vitest-environment node
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fromZonedWallClock, toZonedParts } from "@repo/core";

/**
 * AS DUAS SUPERFÍCIES DO SPRINT 6 CONTRA O BANCO DE VERDADE.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO EXISTE
 *
 * Achado do `evaluator` nas duas rodadas do sprint 6, e o precedente é desta
 * mesma SPEC: no sprint 3 o achado **E3** produziu o
 * `assistant-ferramentas.db.test.ts` pelo mesmo motivo. `lerKpisDoPainel` e
 * `lerFunilDePacientes` só eram exercitados por DUBLÊ — `superficies-sprint6`
 * abre com `vi.mock("./data")`, então as **11 queries Prisma** dos dois leitores
 * nunca tocaram um Postgres.
 *
 * ☠️ O QUE UM DUBLÊ NÃO PODE PROVAR, e é o que este arquivo prova:
 *
 * 1. **Que os `select` e os `where` existem.** Um dublê concorda com qualquer
 *    campo que você escreva. Contra o schema vivo, campo renomeado é erro na
 *    hora — e este sprint escreveu 11 queries novas de uma vez.
 * 2. **Que o `groupBy` de `patient` roda.** É a única agregação do conjunto e a
 *    que mais depende de forma; `groupBy` com `_count: { _all: true }` sobre uma
 *    coluna anulável é exatamente o tipo de coisa que o dublê aprova e o
 *    Postgres recusa.
 * 3. **Que os flags de visibilidade produzem `null` DE VERDADE.** A D147 diz
 *    que sem permissão a query "nem roda"; com dublê isso é a nossa crença
 *    sobre o leitor, não o leitor.
 * 4. **Que o RLS confina o funil e os KPIs.** Uma clínica VIZINHA é semeada com
 *    dado próprio, e nenhum número dela pode aparecer.
 *
 * ⚠️ O `evaluator` rodou os quatro à mão, nas duas rodadas, e passaram — o
 * CÓDIGO estava certo. O que faltava era a trava automática, e é ela que está
 * aqui: da próxima vez quem confere é a suíte, não uma pessoa.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O QUE ESTE ARQUIVO **NÃO** GUARDA, medido por mutação e declarado
 *
 * Apagar o `where: { tenantId: ctx.tenantId }` das queries **SOBREVIVE** a esta
 * suíte, e isso não é buraco de teste: é um fato do sistema. Quem confina a
 * leitura é o **RLS**, ligado pelo `withTenant`; o `where` explícito é cinto
 * sobre suspensório, e o valor dele só aparece no dia em que a policy estiver
 * errada ou a conexão não for a do tenant.
 *
 * ⚠️ Reproduzir esse dia aqui exigiria desligar o RLS, que é justamente o que
 * `packages/db` testa por conta própria — e onde o teste desta classe DEVE
 * morar. ⛔ **Isto não autoriza tirar o `where`**: defesa em profundidade não
 * se mede pelo que a suíte pega, e a regra do "Não repetir" sobre grants é
 * exatamente sobre o que acontece quando uma das duas camadas some sem que
 * ninguém perceba.
 *
 * As outras quatro mutações que rodei MORREM: `orderBy` apagado, `semEtapa`
 * fixado em zero, e os dois flags de visibilidade ignorados.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE AQUI, E NÃO EM `packages/db/test`
 *
 * Mesma amarra do irmão do sprint 3: `lib/assistant/data.ts` abre com
 * `import "server-only"` e importa `@/lib/ai-quota`, `@/lib/entitlements`,
 * `@/lib/billing` e `@/lib/clinical-access`. O stub de `server-only` e o alias
 * `@/` só existem no config DESTE app, e `packages/db` não depende de `web`.
 *
 *   RUN_DB_TESTS=1 pnpm --filter web test -- assistant-superficies-sprint6.db
 *
 * ⚠️ **RODE EM RECORTE, pela B407**: a suíte cheia com `RUN_DB_TESTS=1` reprova
 * um caso diferente por rodada, por `testTimeout` de 5 s sob contenção.
 *
 * Sem o gate, os casos são PULADOS, não passam em silêncio. O banco é o de DEV:
 * tudo que este arquivo cria ele apaga no `afterAll`, e nada aqui toca schema.
 */

const aqui = dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile?.(join(aqui, "..", "..", "..", "packages", "db", ".env"));
} catch {
  // Ausente: os casos abaixo falham com erro de conexão claro, não em silêncio.
}

const { prisma, withTenant } = await import("@repo/db");
const { lerKpisDoPainel, lerFunilDePacientes } = await import("@/lib/assistant/data");

const T = randomUUID();
/** Clínica VIZINHA — existe só para provar que o RLS confina os dois leitores. */
const T_VIZINHA = randomUUID();
const MEDICO = randomUUID();

const ctx = { tenantId: T, userId: MEDICO };
const HOJE = toZonedParts(new Date()).date;

/** As etapas do funil, na ordem em que a tela as mostra. */
const ETAPA_NOVO = randomUUID();
const ETAPA_TRATANDO = randomUUID();

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "as superfícies do sprint 6 contra o banco de dev",
  () => {
    beforeAll(async () => {
      await prisma.organization.createMany({
        data: [
          { id: T, name: "Clínica Sprint 6", slug: `s6-${T.slice(0, 8)}` },
          { id: T_VIZINHA, name: "Clínica Vizinha", slug: `s6v-${T_VIZINHA.slice(0, 8)}` },
        ],
      });
      await prisma.user.create({
        data: { id: MEDICO, name: "Dra. Teste", email: `${MEDICO}@teste.dev`, emailVerified: true },
      });
      await prisma.member.create({
        data: { id: randomUUID(), userId: MEDICO, organizationId: T, role: "ADMIN,MEDICO" },
      });

      await withTenant(T, async (tx) => {
        /*
         * ☠️ INSERIDAS NA ORDEM INVERSA DA QUE A TELA MOSTRA, de propósito.
         *
         * A 1ª versão deste arquivo semeava "Novo" primeiro, e o caso da ordem
         * SOBREVIVIA à mutação que apaga o `orderBy` — o Postgres devolvia na
         * ordem física, que por acaso era a esperada. Fixture que concorda com
         * o código não discorda dele nunca; é a armadilha registrada no "Não
         * repetir" com três IDs.
         *
         * Com a inserção invertida, sem `orderBy` a leitura vem
         * ["Em tratamento", "Novo"] e o caso reprova.
         */
        await tx.patientStage.create({
          data: { id: ETAPA_TRATANDO, tenantId: T, name: "Em tratamento", order: 1 },
        });
        await tx.patientStage.create({
          data: { id: ETAPA_NOVO, tenantId: T, name: "Novo", order: 0 },
        });
        /* 2 em "Novo", 1 em "Em tratamento", 1 SEM etapa. O `semEtapa` existe
           porque `stageId` é opcional, e somar só as etapas daria um total
           menor que o número de pacientes. */
        const pacientes = [
          { stageId: ETAPA_NOVO, nome: "Ana Um" },
          { stageId: ETAPA_NOVO, nome: "Bruno Dois" },
          { stageId: ETAPA_TRATANDO, nome: "Carla Tres" },
          { stageId: null, nome: "Davi Quatro" },
        ];
        for (const p of pacientes) {
          await tx.patient.create({
            data: { id: randomUUID(), tenantId: T, name: p.nome, stageId: p.stageId },
          });
        }

        /* Uma falta HOJE e uma consulta futura — os dois KPIs de agenda. */
        const paciente = await tx.patient.findFirst({ where: { tenantId: T }, select: { id: true } });
        await tx.appointment.create({
          data: {
            id: randomUUID(),
            tenantId: T,
            patientId: paciente!.id,
            doctorId: MEDICO,
            status: "FALTOU",
            /* Hora de PAREDE da clínica (B402): 14h em São Paulo, não em UTC. */
            startsAt: fromZonedWallClock(HOJE, "14:00")!,
          },
        });

        /* Uma receita com baixa HOJE — o caixa que a D147 esconde por papel. */
        await tx.financeTransaction.create({
          data: {
            id: randomUUID(),
            tenantId: T,
            type: "RECEITA",
            status: "REALIZADO",
            amountCents: 25_000,
            description: "Consulta de bancada",
            competenceAt: fromZonedWallClock(HOJE, "12:00")!,
            /* Obrigatório no schema. O leitor do caixa filtra por `paidAt`
               (a BAIXA), não por vencimento — mas o registro não nasce sem. */
            dueDate: fromZonedWallClock(HOJE, "12:00")!,
            paidAt: fromZonedWallClock(HOJE, "12:00")!,
          },
        });
      });

      /* A vizinha, com dado próprio: sem ela o caso de isolamento é vazio. */
      await withTenant(T_VIZINHA, async (tx) => {
        await tx.patientStage.create({
          data: { id: randomUUID(), tenantId: T_VIZINHA, name: "Etapa da vizinha", order: 0 },
        });
        for (let i = 0; i < 7; i++) {
          await tx.patient.create({
            data: { id: randomUUID(), tenantId: T_VIZINHA, name: `Vizinho ${i}` },
          });
        }
      });
    });

    afterAll(async () => {
      for (const tenant of [T, T_VIZINHA]) {
        await prisma.$executeRawUnsafe(
          `DELETE FROM "FinanceTransaction" WHERE "tenantId" = $1`,
          tenant,
        );
        await prisma.$executeRawUnsafe(`DELETE FROM "Appointment" WHERE "tenantId" = $1`, tenant);
        await prisma.$executeRawUnsafe(`DELETE FROM "Patient" WHERE "tenantId" = $1`, tenant);
        await prisma.$executeRawUnsafe(`DELETE FROM "PatientStage" WHERE "tenantId" = $1`, tenant);
      }
      await prisma.member.deleteMany({ where: { organizationId: { in: [T, T_VIZINHA] } } });
      await prisma.user.deleteMany({ where: { id: MEDICO } });
      await prisma.organization.deleteMany({ where: { id: { in: [T, T_VIZINHA] } } });
    });

    it("@spec:AC-6.1.1 as 8 queries dos KPIs RODAM, e devolvem o dado semeado", async () => {
      /*
       * ☠️ O CASO QUE SÓ O BANCO PODE PROVAR, item 1: os `select` e os `where`
       * existem. Este sprint escreveu 11 queries de uma vez, e um dublê
       * concorda com qualquer nome de campo.
       */
      const k = await lerKpisDoPainel(ctx, { caixa: true, prontuario: true });

      expect(k.pacientes).toBe(4);
      expect(k.faltasHoje).toBe(1);
      expect(k.caixaDeHojeCents).toBe(25_000);
      /* Prontuário ligado: as três contagens vêm como NÚMERO, não `null`. */
      expect(k.rascunhosParaRevisar).toBe(0);
      expect(k.documentadasNaSemana).toBe(0);
      expect(k.prontuariosAssinados).toBe(0);
      expect(k.href).toBe("/");
    });

    it("@spec:AC-6.1.3 ☠️ com a permissão DESLIGADA o valor vem `null`, não zero", async () => {
      /*
       * ☠️ ITEM 3, e a distinção é a D147 inteira. `null` é AUSÊNCIA de
       * permissão; `0` é uma contagem legítima. Com dublê isto era a nossa
       * crença sobre o leitor — aqui é o leitor.
       *
       * ⚠️ E o valor semeado é 25.000, não zero, de propósito: se o caixa
       * vazasse, viria um número DIFERENTE de `null` e o caso reprovaria. Com
       * um tenant sem receita, `null` e `0` ficariam indistinguíveis e o caso
       * passaria pelo motivo errado.
       */
      const k = await lerKpisDoPainel(ctx, { caixa: false, prontuario: false });

      expect(k.caixaDeHojeCents).toBeNull();
      expect(k.rascunhosParaRevisar).toBeNull();
      expect(k.documentadasNaSemana).toBeNull();
      expect(k.prontuariosAssinados).toBeNull();
      /* E o que NÃO depende de flag continua vindo: recorte, não recusa. */
      expect(k.pacientes).toBe(4);
      expect(k.faltasHoje).toBe(1);
    });

    it("@spec:AC-6.1.1 ☠️ o `groupBy` do funil RODA e conta por etapa", async () => {
      /*
       * ☠️ ITEM 2. É a única agregação do conjunto: `groupBy` por `stageId` com
       * `_count: { _all: true }` sobre uma coluna ANULÁVEL, mais um `count`
       * separado para os sem etapa. Forma que o dublê aprova e o Postgres pode
       * recusar.
       */
      const f = await lerFunilDePacientes(ctx);

      expect(f.etapas).toEqual([
        { nome: "Novo", total: 2 },
        { nome: "Em tratamento", total: 1 },
      ]);
      expect(f.semEtapa).toBe(1);
      expect(f.href).toBe("/pacientes");
      /* A soma fecha com o total de pacientes — é o que `semEtapa` existe para
         garantir, e o que impede a assistente de ver dois números que se
         contradizem. */
      const soma = f.etapas.reduce((a, e) => a + e.total, 0) + f.semEtapa;
      expect(soma).toBe(4);
    });

    it("@spec:AC-6.1.1 a ORDEM das etapas é a da tela, não a de inserção", async () => {
      /* `orderBy: { order: "asc" }`. Sem ele o Postgres devolve na ordem que
         quiser, e a assistente descreveria o funil fora de ordem. */
      const f = await lerFunilDePacientes(ctx);
      expect(f.etapas.map((e) => e.nome)).toEqual(["Novo", "Em tratamento"]);
    });

    it("🔴 @spec:AC-6.1.3 o RLS confina os DOIS leitores — nada da vizinha atravessa", async () => {
      /*
       * ☠️ ITEM 4, e é o caso que justifica semear uma segunda clínica. A
       * vizinha tem 7 pacientes e uma etapa própria. Se o `withTenant` ou o
       * `where: { tenantId }` falhasse, os números viriam somados.
       */
      const k = await lerKpisDoPainel(ctx, { caixa: true, prontuario: true });
      expect(k.pacientes).toBe(4);

      const f = await lerFunilDePacientes(ctx);
      expect(f.etapas.map((e) => e.nome)).not.toContain("Etapa da vizinha");
      expect(f.etapas).toHaveLength(2);

      // E a vizinha EXISTE mesmo — senão os dois casos acima são vazios.
      const daVizinha = await withTenant(T_VIZINHA, (tx) =>
        tx.patient.count({ where: { tenantId: T_VIZINHA } }),
      );
      expect(daVizinha).toBe(7);
    });

    it("☠️ NENHUM NOME DE PACIENTE sai dos dois leitores (D132)", async () => {
      /*
       * A tela de pacientes carrega até mil registros para desenhar o quadro.
       * Se alguém "melhorar" o resolvedor devolvendo quem está em cada coluna,
       * o cadastro inteiro da clínica passa a viajar ao provedor em todo turno.
       * Aqui os nomes semeados são conhecidos, então a varredura é exata.
       */
      const serializado = JSON.stringify([
        await lerKpisDoPainel(ctx, { caixa: true, prontuario: true }),
        await lerFunilDePacientes(ctx),
      ]);
      for (const nome of ["Ana", "Bruno", "Carla", "Davi", "Vizinho"]) {
        expect(serializado, `vazou o nome ${nome}`).not.toContain(nome);
      }
    });
  },
);
