// @vitest-environment node
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fromZonedWallClock, toZonedParts } from "@repo/core";
import { inicioDoDiaNoFusoDoNegocio } from "@repo/contracts";

/**
 * As DEZ FERRAMENTAS DE LEITURA contra o banco de verdade.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO EXISTE
 *
 * Achado **E3** da 1ª rodada do `evaluator` no sprint 3. O `entregavel` do
 * sprint pede que *"cada uma das 10 ferramentas devolve **dado real do
 * tenant**"* — e os cinco arquivos de teste de `lib/assistant/` começam todos
 * com `vi.mock("@repo/db")`. Nenhuma delas jamais tinha tocado um Postgres.
 *
 * ☠️ O QUE UM DUBLÊ NÃO PODE PROVAR, e é exatamente o que este arquivo prova:
 *
 * 1. **Que os `select` existem.** Um dublê concorda com qualquer campo que você
 *    escreva. Contra o schema vivo, um campo renomeado é erro na hora.
 * 2. **Que o `groupBy` do financeiro roda.** É a única consulta agregada do
 *    conjunto, e a que mais depende de forma.
 * 3. **Que o RLS devolve `null` de verdade** para paciente de outra clínica. O
 *    AC-3.2.7 só conhecia esse `null` por dublê — ou seja, conhecia a nossa
 *    CRENÇA sobre o RLS, não o RLS.
 *
 * O precedente é desta mesma SPEC: a 1ª rodada do `evaluator` no sprint 2
 * reprovou por este mesmo motivo, e a prova real "se pagou" com B388, B391,
 * B393 e mais seis.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE AQUI, E NÃO EM `packages/db/test`
 *
 * Mesma amarra do `plan-change-aplicacao.db.test.ts` (a exceção nominal
 * registrada no cabeçalho do `vitest.config.ts`): `lib/assistant/data.ts` abre
 * com `import "server-only"` e importa `@/lib/ai-quota`, `@/lib/entitlements`,
 * `@/lib/billing` e `@/lib/clinical-access`. O stub de `server-only` e o alias
 * `@/` só existem no config DESTE app, e `packages/db` não depende de `web`.
 *
 * RUN_DB_TESTS=1 pnpm --filter web test -- assistant-ferramentas.db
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
const { executarFerramenta, buildRegistry } = await import("@/lib/assistant/registry");

const T = randomUUID();
/** Clínica VIZINHA — existe só para o caso de isolamento do AC-3.2.7. */
const T_VIZINHA = randomUUID();
const MEDICO = randomUUID();
const PACIENTE = randomUUID();
const PACIENTE_VIZINHO = randomUUID();
const CONSULTA = randomUUID();

/* `threadId` entra no contexto no sprint 5: a proposta de escrita nasce DENTRO
   de uma conversa. As dez leituras daqui o ignoram, e o valor é de bancada. */
const ctx = {
  tenantId: T,
  userId: MEDICO,
  memberRole: "ADMIN,MEDICO",
  threadId: "thread-de-bancada",
};

/**
 * Hoje, no fuso da clínica, no formato que as ferramentas aceitam.
 *
 * ⚠️ O comentário já dizia "no fuso da clínica" enquanto a linha usava
 * `toISOString()`, que é UTC. Entre 21h e meia-noite em São Paulo os dois
 * discordam, e a semeadura caía no dia seguinte — teste que só quebra à noite.
 */
const HOJE = toZonedParts(new Date()).date;

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "as ferramentas do assistente contra o banco de dev",
  () => {
    beforeAll(async () => {
      await prisma.organization.create({
        data: { id: T, name: "Clínica Assistente", slug: `s3-${T.slice(0, 8)}` },
      });
      await prisma.organization.create({
        data: { id: T_VIZINHA, name: "Clínica Vizinha", slug: `s3v-${T_VIZINHA.slice(0, 8)}` },
      });
      await prisma.user.create({
        data: { id: MEDICO, name: "Dra. Teste", email: `${MEDICO}@teste.dev`, emailVerified: true },
      });
      await prisma.member.create({
        data: { id: randomUUID(), userId: MEDICO, organizationId: T, role: "ADMIN,MEDICO" },
      });

      await withTenant(T, async (tx) => {
        await tx.patient.create({
          data: { id: PACIENTE, tenantId: T, name: "Maria Aparecida Teste", phone: "11999990000" },
        });
        await tx.appointment.create({
          data: {
            id: CONSULTA,
            tenantId: T,
            patientId: PACIENTE,
            doctorId: MEDICO,
            /* Hora de PAREDE da clínica (B402): 14h em São Paulo, não em UTC. */
            startsAt: fromZonedWallClock(HOJE, "14:00")!,
          },
        });
        await tx.prontuarioDraft.create({
          data: { tenantId: T, appointmentId: CONSULTA, state: "AGUARDANDO_REVISAO" },
        });
        await tx.financeTransaction.createMany({
          data: [
            {
              tenantId: T,
              type: "RECEITA",
              status: "REALIZADO",
              description: "Consulta",
              amountCents: 30_000,
              /* Campo de DATA: a borda é a do dia no fuso do NEGÓCIO (B355), e
                 é o dinheiro que manda aqui, não a agenda. */
              competenceAt: inicioDoDiaNoFusoDoNegocio(HOJE),
              dueDate: inicioDoDiaNoFusoDoNegocio(HOJE),
              professionalId: MEDICO,
            },
            {
              tenantId: T,
              type: "DESPESA",
              status: "PREVISTO",
              description: "Aluguel",
              amountCents: 100_000,
              competenceAt: inicioDoDiaNoFusoDoNegocio(HOJE),
              dueDate: inicioDoDiaNoFusoDoNegocio(HOJE),
            },
          ],
        });
        await tx.supportTicket.create({
          data: {
            tenantId: T,
            openedByUserId: MEDICO,
            category: "DUVIDA",
            subject: "Teste do sprint 3",
          },
        });
      });

      // O paciente da VIZINHA. É o alvo do caso de isolamento.
      await withTenant(T_VIZINHA, (tx) =>
        tx.patient.create({
          data: { id: PACIENTE_VIZINHO, tenantId: T_VIZINHA, name: "Paciente de Outra Clínica" },
        }),
      );
    });

    afterAll(async () => {
      for (const tenant of [T, T_VIZINHA]) {
        await prisma.$executeRawUnsafe(`DELETE FROM "SupportTicket" WHERE "tenantId" = $1`, tenant);
        await prisma.$executeRawUnsafe(
          `DELETE FROM "FinanceTransaction" WHERE "tenantId" = $1`,
          tenant,
        );
        await prisma.$executeRawUnsafe(
          `DELETE FROM "ProntuarioDraft" WHERE "tenantId" = $1`,
          tenant,
        );
        await prisma.$executeRawUnsafe(`DELETE FROM "Appointment" WHERE "tenantId" = $1`, tenant);
        await prisma.$executeRawUnsafe(`DELETE FROM "Patient" WHERE "tenantId" = $1`, tenant);
      }
      await prisma.member.deleteMany({ where: { organizationId: { in: [T, T_VIZINHA] } } });
      await prisma.user.deleteMany({ where: { id: MEDICO } });
      await prisma.organization.deleteMany({ where: { id: { in: [T, T_VIZINHA] } } });
      await prisma.$disconnect();
    });

    it("as ferramentas de LEITURA do papel rodam contra o schema vivo sem estourar", async () => {
      /*
       * ☠️ ESTE CASO É SOBRE OS `select`, e é o mais barato de todos: um dublê
       * concorda com qualquer campo que você escreva, então nenhum teste
       * anterior podia dizer se `patient.cpf` ou `draft.state` ainda existem com
       * esse nome. Aqui, um campo renomeado é erro na hora.
       *
       * ═══════════════════════════════════════════════════════════════════
       * ⚠️ O `toHaveLength(10)` LITERAL ENVELHECEU, E NÃO ERA DEFEITO DE
       * PRODUTO
       *
       * O sprint 5 da `SPEC-ASSISTENTE-IA` acrescentou ao catálogo as SETE
       * propostas de escrita (`EXECUTORES_DE_PROPOSTA`, commit `4f0b99f`), e o
       * `buildRegistry` de um MEDICO passou a devolver **17**. O número 10 aqui
       * ficou mentindo desde então — e ninguém viu porque este arquivo está
       * atrás de `RUN_DB_TESTS=1`, que o CI não ligava. Legítimo do lado do
       * produto: o docblock de `EXECUTORES` já diz *"os dez executores de
       * LEITURA e as sete PROPOSTAS de escrita"*.
       *
       * ✅ O conserto não é trocar 10 por 17: as sete de escrita têm argumentos
       * próprios e GRAVAM `AssistantProposal` — exercitá-las aqui mudaria o que
       * este caso mede. O conjunto passou a ser **derivado** do registry menos a
       * lista fechada `WRITE_TOOLS`, e o mapa de argumentos tem de cobrir
       * exatamente esse conjunto: ferramenta de leitura nova nasce VERMELHA,
       * ferramenta de escrita nova entra sozinha e não polui este caso.
       */
      const argumentos: Record<string, unknown> = {
        buscar_ajuda: { pergunta: "como cadastro um paciente?" },
        resumo_da_agenda: { de: HOJE, ate: HOJE, profissionalId: null },
        buscar_paciente: { termo: "Aparecida", incluirArquivados: null },
        ficha_do_paciente: { pacienteId: PACIENTE },
        resumo_financeiro: { periodo: HOJE.slice(0, 7) },
        meu_resumo_financeiro: { periodo: HOJE.slice(0, 7) },
        contas_a_vencer: { dias: 30 },
        meus_chamados: { apenasAbertos: null },
        estado_do_plano: {},
        pendencias_de_revisao: {},
      };

      const { WRITE_TOOLS } = await import("@repo/contracts");
      const catalogo = buildRegistry(ctx.memberRole).map((t) => t.name);
      const nomes = catalogo.filter(
        (n) => !(WRITE_TOOLS as readonly string[]).includes(n),
      );

      /* ÂNCORA ANTI-VÁCUO: sem ela, um `buildRegistry` que devolvesse lista
         vazia (papel sem permissão, filtro quebrado) faria o laço abaixo não
         executar nada e o caso passaria "provando" os `select` de ninguém. */
      expect(catalogo.length, "o registry não devolveu ferramenta nenhuma").toBeGreaterThan(
        0,
      );
      /* 🔴 O conjunto é DERIVADO, e o mapa de argumentos tem de cobri-lo
         exatamente: leitura nova sem argumento aqui nasce vermelha, e argumento
         órfão (ferramenta removida) também. */
      expect(nomes.slice().sort(), "o mapa de argumentos divergiu do registry").toEqual(
        Object.keys(argumentos).sort(),
      );

      for (const nome of nomes) {
        const resultado = await executarFerramenta(ctx, nome, argumentos[nome]);
        expect(resultado, `${nome} não devolveu ok`).toMatchObject({ ok: true });
      }
    });

    it("o dado que volta é o dado REAL do tenant", async () => {
      const agenda = await executarFerramenta(ctx, "resumo_da_agenda", {
        de: HOJE,
        ate: HOJE,
        profissionalId: null,
      });
      expect(agenda).toMatchObject({ ok: true });
      const consultas = (agenda as {
        dados: { paciente: string; pacienteId: string; href: string; inicio: string }[];
      }).dados;
      expect(consultas).toHaveLength(1);
      /*
       * ☠️ A HORA QUE O MODELO RECEBE, medida contra o Postgres (B402). A
       * consulta foi semeada às 14h de São Paulo; até 21/08/2026 esta ponta
       * entregava `"…T17:00:00.000Z"` e a assistente anunciava 17h. O `dados`
       * daqui é literalmente o que vai no prompt: se voltar a ISO, este caso
       * morre antes de qualquer canária paga precisar descobrir.
       */
      expect(consultas[0]?.inicio).toBe(`${HOJE.slice(8, 10)}/${HOJE.slice(5, 7)}/${HOJE.slice(0, 4)} 14:00`);
      /* Minimização: só o primeiro nome sai na listagem. O paciente semeado se
         chama "Maria Aparecida Teste" — se o sobrenome aparecer aqui, a
         minimização foi desfeita contra o banco de verdade. */
      expect(consultas[0]?.paciente).toBe("Maria");
      expect(JSON.stringify(consultas)).not.toContain("Aparecida");
      expect(consultas[0]?.pacienteId).toBe(PACIENTE);
      expect(consultas[0]?.href).toBe("/agenda");

      const pendencias = await executarFerramenta(ctx, "pendencias_de_revisao", {});
      expect((pendencias as { dados: { total: number } }).dados.total).toBe(1);
    });

    it("o groupBy do financeiro soma de verdade", async () => {
      /* A única consulta agregada do conjunto, e a que mais depende de forma. */
      const resumo = await executarFerramenta(ctx, "resumo_financeiro", {
        periodo: HOJE.slice(0, 7),
      });
      expect((resumo as { dados: { receitaCents: number } }).dados).toMatchObject({
        receitaCents: 30_000,
        // A despesa é PREVISTO, e o resumo só conta REALIZADO.
        despesaCents: 0,
        saldoCents: 30_000,
      });

      const contas = await executarFerramenta(ctx, "contas_a_vencer", { dias: 30 });
      const lista = (contas as { dados: { descricao: string }[] }).dados;
      expect(lista.map((c) => c.descricao)).toContain("Aluguel");
    });

    it("🔴 paciente de OUTRA clínica é não-encontrado, provado pelo RLS @spec:AC-3.2.7", async () => {
      /*
       * ☠️ ESTE É O CASO QUE SÓ O BANCO PODE PROVAR. O teste com dublê provava a
       * TRADUÇÃO (`null` → `not_found`), o que é dizer: provava a nossa crença
       * de que o RLS devolveria `null`. Aqui quem devolve o `null` é o Postgres.
       *
       * E a resposta precisa ser `not_found`, nunca `forbidden`: "sem permissão"
       * CONFIRMA que o registro existe em alguma clínica.
       */
      const resultado = await executarFerramenta(ctx, "ficha_do_paciente", {
        pacienteId: PACIENTE_VIZINHO,
      });

      expect(resultado).toEqual({ ok: false, reason: "not_found" });

      // E o paciente da vizinha EXISTE mesmo — senão o caso acima é vazio.
      const daVizinha = await withTenant(T_VIZINHA, (tx) =>
        tx.patient.findFirst({ where: { id: PACIENTE_VIZINHO }, select: { id: true } }),
      );
      expect(daVizinha?.id).toBe(PACIENTE_VIZINHO);

      // E a busca por termo também não atravessa a fronteira.
      const busca = await executarFerramenta(ctx, "buscar_paciente", {
        termo: "Outra Clínica",
        incluirArquivados: null,
      });
      expect((busca as { dados: unknown[] }).dados).toHaveLength(0);
    });

    it("nenhum campo clínico atravessa, agora com linha de verdade @spec:AC-3.2.6", async () => {
      const ficha = await executarFerramenta(ctx, "ficha_do_paciente", { pacienteId: PACIENTE });
      const chaves = Object.keys((ficha as { dados: Record<string, unknown> }).dados);
      for (const proibido of ["transcript", "structured", "contentHash", "errorMessage"]) {
        expect(chaves, `a ficha devolveu ${proibido}`).not.toContain(proibido);
      }
      expect(chaves).toContain("prontuariosAprovados");
    });
  },
);
