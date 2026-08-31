// @vitest-environment node
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fromZonedWallClock, toZonedParts } from "@repo/core";

/**
 * A IA PASSA A ESCREVER — e a prova de que ela NÃO escreve sozinha (Sprint 5,
 * feature 5.2 — D101/D102/D104).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O QUE ESTE ARQUIVO MEDE, E POR QUE TEM DE SER CONTRA O BANCO
 *
 * Os dois critérios 🔴 do sprint afirmam AUSÊNCIA de efeito, e ausência não se
 * prova com dublê: um mock de `createAppointment` que ninguém chama deixa o teste
 * verde tanto no código certo quanto no código em que a ferramenta escreve por
 * outro caminho. O que separa os dois é OLHAR A AGENDA.
 *
 *   AC-5.2.2 — o stub pede `agendar_consulta`, e a agenda continua VAZIA.
 *   AC-5.2.3 — os argumentos saem do BANCO; o que o cliente mandar é ignorado.
 *
 * ⚠️ DOIS DUBLÊS, e só dois, no molde do `assistant-ponta-a-ponta.db.test.ts`:
 * a SESSÃO (não há como forjar cookie do Better Auth de dentro do vitest) e o
 * ADAPTER (um stub sem roteiro nunca pede ferramenta, e sem chamada de
 * ferramenta não há o que medir). O laço, o registry, as ferramentas, as actions
 * de produção, o RLS e o AuditLog são todos os de verdade.
 *
 * ⚠️ B407: a suíte do `web` com banco reprova um caso DIFERENTE por rodada sob
 * contenção (`testTimeout` de 5 s). Rode este arquivo em RECORTE, sozinho:
 *
 *   RUN_DB_TESTS=1 pnpm --filter web test -- assistant-escrita.db
 */

const aqui = dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile?.(join(aqui, "..", "..", "..", "packages", "db", ".env"));
} catch {
  // Ausente: os casos falham com erro de conexão claro, não em silêncio.
}
process.env.STRIPE_SECRET_KEY ||= "sk_test_bancada_escrita";

const h = vi.hoisted(() => ({
  ctx: {
    userId: "",
    userName: "Dra. Teste",
    userEmail: "teste@zyma.dev",
    tenantId: "",
    clinicName: "Clínica da Escrita",
    role: "ADMIN" as never,
    memberRole: "ADMIN,MEDICO",
    inactiveSeat: false,
  },
  roteiro: [] as Array<{ tool?: string; args?: unknown; text?: string }>,
}));

/*
 * ☠️ O TERCEIRO DUBLÊ, e ele é obrigatório e não conveniência: `revalidatePath`
 * é a invalidação de cache do Next e só existe DENTRO de uma request. Fora
 * dela ele lança `Invariant: static generation store missing`, e as actions o
 * chamam DENTRO do próprio `try` — então a consulta nasce no banco e a action
 * devolve `{ok:false}` com a mensagem do invariante. Sem este dublê, o caminho
 * feliz reprovaria por causa da bancada, e não do produto. É o mesmo dublê que
 * `support-actions.test.ts` e outros dois já usam.
 */
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

vi.mock("@/lib/assistant/service", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/assistant/service")>();
  const { StubAssistantAdapter } = await import("@repo/core/adapters");
  return {
    ...real,
    construirAssistente: () => ({
      ok: true as const,
      choice: "stub" as const,
      order: ["stub" as const],
      adapter: new StubAssistantAdapter({ script: h.roteiro }),
    }),
  };
});

/* A porta do SSE usa `getApiContext`; o mesmo contexto, na forma dela. */
vi.mock("@/lib/app-context-api", async (importOriginal) => {
  try {
    const real = await importOriginal<Record<string, unknown>>();
    return real;
  } catch {
    return {};
  }
});

vi.mock("@/lib/app-context", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/app-context")>();
  return {
    ...real,
    requireAppContext: async () => h.ctx,
    /* A porta do SSE tem contexto próprio; o mesmo tenant, na forma dela. */
    getApiContext: async () => ({ ok: true as const, ctx: h.ctx }),
    apiForbidden: () => new Response("forbidden", { status: 403 }),
  };
});

const { criarProposta, prisma, withTenant } = await import("@repo/db");
const { POST } = await import("@/app/api/assistant/stream/route");
const { confirmAssistantProposal, rejectAssistantProposal } = await import(
  "@/lib/actions/assistant"
);
const { executarFerramenta } = await import("@/lib/assistant/registry");

const requireDoDb = createRequire(
  join(aqui, "..", "..", "..", "packages", "db", "package.json"),
);
const { PrismaClient } = requireDoDb("@prisma/client") as {
  PrismaClient: new (opts: unknown) => {
    $executeRaw: (s: TemplateStringsArray, ...v: unknown[]) => Promise<number>;
    $queryRaw: <T>(s: TemplateStringsArray, ...v: unknown[]) => Promise<T>;
    $disconnect: () => Promise<void>;
  };
};
const owner = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

const T = randomUUID();
const USUARIO = randomUUID();
const PACIENTE = randomUUID();
const OUTRO_PACIENTE = randomUUID();
const THREAD = randomUUID();
const ESTAGIO = randomUUID();

/** Amanhã, no fuso da CLÍNICA — `toISOString()` daria o dia de UTC à noite. */
const AMANHA = toZonedParts(new Date(Date.now() + 24 * 60 * 60 * 1000)).date;

/**
 * O contexto que a ROTA monta e entrega ao laço. ⚠️ `threadId` vem daqui e não
 * dos argumentos: a conversa é do servidor, e um `threadId` vindo do payload do
 * modelo deixaria a proposta nascer dentro da conversa de outra pessoa.
 */
function ctxDaFerramenta() {
  return { tenantId: T, userId: USUARIO, memberRole: h.ctx.memberRole, threadId: THREAD };
}

/** Os argumentos que o modelo passaria para agendar. */
function argsDeAgendar(pacienteId = PACIENTE, hora = "14:00") {
  return {
    pacienteId,
    profissionalId: USUARIO,
    inicio: fromZonedWallClock(AMANHA, hora)!.toISOString(),
    tipo: "ROTINA",
    observacao: null,
  };
}

async function propostasDoTenant() {
  return owner.$queryRaw<Array<{ id: string; state: string; motivo: string | null }>>`
    SELECT "id", "state"::text AS state, "motivo"
      FROM "AssistantProposal" WHERE "tenantId" = ${T} ORDER BY "createdAt" ASC
  `;
}

async function consultasDoTenant() {
  return owner.$queryRaw<Array<{ id: string; patientId: string }>>`
    SELECT "id", "patientId" FROM "Appointment" WHERE "tenantId" = ${T}
  `;
}

function pedido(corpo: Record<string, unknown>) {
  return new Request("http://localhost/api/assistant/stream", {
    method: "POST",
    body: JSON.stringify({ threadId: null, superficie: null, ...corpo }),
  }) as never;
}

async function eventos(res: Response): Promise<Array<Record<string, unknown>>> {
  const texto = await res.text();
  return texto
    .split("\n\n")
    .filter((b) => b.startsWith("data: "))
    .map((b) => JSON.parse(b.slice(6)) as Record<string, unknown>);
}

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "a escrita do assistente, contra o banco de dev",
  () => {
    beforeAll(async () => {
      h.ctx.tenantId = T;
      h.ctx.userId = USUARIO;

      await prisma.organization.create({
        data: { id: T, name: "Clínica da Escrita", slug: `esc-${T.slice(0, 8)}` },
      });
      await prisma.user.create({
        data: {
          id: USUARIO,
          name: "Joana Ribeiro",
          email: `${USUARIO}@teste.dev`,
          emailVerified: true,
        },
      });
      await prisma.member.create({
        data: { id: randomUUID(), userId: USUARIO, organizationId: T, role: "ADMIN,MEDICO" },
      });
      /*
       * ⚠️ A ASSINATURA É PRÉ-REQUISITO DA PORTA, não enfeite do cenário: sem
       * ela o SSE devolve 403 e o turno nem começa (a `recusaDaPorta` é real
       * neste arquivo). Descobri isso pelo status da resposta, não por leitura.
       */
      await withTenant(T, (tx) =>
        tx.subscription.create({
          data: {
            tenantId: T,
            stripeCustomerId: `cus_${T.slice(0, 12)}`,
            stripeSubId: `sub_${T.slice(0, 12)}`,
            status: "ACTIVE",
            priceId: "price_teste",
            plan: "CLINICA",
            billingInterval: "month",
          },
        }),
      );
      await withTenant(T, async (tx) => {
        await tx.patient.create({
          data: { id: PACIENTE, tenantId: T, name: "Maria Aparecida" },
        });
        await tx.patient.create({
          data: { id: OUTRO_PACIENTE, tenantId: T, name: "Carlos Nunes" },
        });
        await tx.patientStage.create({
          /* ⚠️ `order`, não `position`: eu escrevi `position` de memória e o
             Prisma reprovou na hora. É a B388 em miniatura — forma declarada a
             partir da crença. */
          data: { id: ESTAGIO, tenantId: T, name: "Em tratamento", order: 1 },
        });
        await tx.assistantThread.create({
          data: { id: THREAD, tenantId: T, userId: USUARIO, title: "conversa de teste" },
        });
      });
    });

    afterAll(async () => {
      await owner.$executeRaw`DELETE FROM "AssistantProposal" WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "AssistantThread"   WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "AuditLog"          WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "FinanceTransaction" WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "Appointment"       WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "Patient"           WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "PatientStage"      WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "Subscription"      WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "AiCallUsage"       WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "AiUsageEvent"      WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "UsageCounter"      WHERE "tenantId" = ${T}`;
      await prisma.member.deleteMany({ where: { organizationId: T } });
      await prisma.user.deleteMany({ where: { id: USUARIO } });
      await prisma.organization.deleteMany({ where: { id: T } });
      await owner.$disconnect();
      await prisma.$disconnect();
    });

    beforeEach(async () => {
      h.ctx.memberRole = "ADMIN,MEDICO";
      await owner.$executeRaw`DELETE FROM "AssistantProposal" WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "AuditLog" WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "FinanceTransaction" WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "Appointment" WHERE "tenantId" = ${T}`;
    });

    /* ══ AC-5.2.2 🔴 — o laço não alcança a escrita ═══════════════════════ */

    it("☠️ o modelo pede `agendar_consulta` e a AGENDA CONTINUA VAZIA @spec:AC-5.2.2", async () => {
      const r = await executarFerramenta(ctxDaFerramenta(), "agendar_consulta", {
        ...argsDeAgendar(),
      });

      expect(r.ok).toBe(true);

      /*
       * ☠️ A METADE QUE VALE. Um teste que só olhasse `r.ok` passaria no código
       * em que a ferramenta AGENDA e devolve ok — que é exatamente o defeito que
       * este critério existe para impedir.
       */
      expect(await consultasDoTenant()).toEqual([]);

      const propostas = await propostasDoTenant();
      expect(propostas.length).toBe(1);
      expect(propostas[0]?.state).toBe("PENDING");
    });

    it("o que volta ao modelo é o id e o resumo — nunca a consulta criada @spec:AC-5.2.2", async () => {
      const r = await executarFerramenta(ctxDaFerramenta(), "agendar_consulta", {
        ...argsDeAgendar(),
      });

      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const dados = r.dados as { propostaId?: string; resumo?: string };
      expect(typeof dados.propostaId).toBe("string");

      /*
       * ⚠️ O resumo leva NOME, não id — a lição das três reincidências (B402,
       * B410, `estado_do_plano`): quando a ferramenta devolve id sem nome, a
       * assistente narra o parâmetro e pede um id a uma recepcionista.
       */
      expect(dados.resumo).toContain("Maria");
      expect(dados.resumo).not.toContain(PACIENTE);
    });

    /* ══ AC-5.2.3 🔴 — os argumentos vêm do banco ════════════════════════ */

    it("☠️ `confirmAssistantProposal` recebe UM parâmetro: o id @spec:AC-5.2.3", () => {
      /*
       * A assinatura é a prova de que não há por onde o cliente injetar
       * argumento. `length` conta os parâmetros declarados antes do primeiro com
       * default — se alguém acrescentar um segundo, este caso morre na hora.
       */
      expect(confirmAssistantProposal.length).toBe(1);
    });

    it("☠️ trocar o `pacienteId` na chamada NÃO muda o que é executado @spec:AC-5.2.3", async () => {
      const proposta = await executarFerramenta(ctxDaFerramenta(), "agendar_consulta", {
        ...argsDeAgendar(PACIENTE),
      });
      expect(proposta.ok).toBe(true);
      if (!proposta.ok) return;
      const { propostaId } = proposta.dados as { propostaId: string };

      /*
       * O devtools do entregável: o cliente manda um segundo argumento com outro
       * paciente. A action não tem por onde recebê-lo — e a consulta nasce para
       * quem a PROPOSTA diz.
       */
      const confirmada = await (
        confirmAssistantProposal as unknown as (
          id: string,
          extra: unknown,
        ) => Promise<{ ok: boolean }>
      )(propostaId, { pacienteId: OUTRO_PACIENTE, args: { pacienteId: OUTRO_PACIENTE } });

      expect(confirmada.ok, JSON.stringify(confirmada)).toBe(true);
      const consultas = await consultasDoTenant();
      expect(consultas.length).toBe(1);
      expect(consultas[0]?.patientId).toBe(PACIENTE);
    });

    /* ══ AC-5.1.3 — os códigos de recusa da confirmação ═════════════════ */

    it("☠️ confirmar DUAS vezes: a segunda devolve 409 e não executa @spec:AC-5.1.3", async () => {
      /*
       * ☠️ ESTE CASO NASCEU DO SENSOR DE DISCRIMINAÇÃO. A `tomarPropostaPendente`
       * já tinha prova de corrida contra o banco, mas o `409` que o critério
       * NOMEIA é do outro lado — o mapeamento da action. O sensor virou o
       * `ok: false` do bloco de recusa em `true` e a suíte não percebeu: uma
       * recusa que respondesse "pronto" passaria batido, e o cartão diria
       * "confirmado" numa segunda tentativa que não executou nada.
       */
      const proposta = await executarFerramenta(ctxDaFerramenta(), "agendar_consulta", {
        ...argsDeAgendar(),
      });
      expect(proposta.ok).toBe(true);
      if (!proposta.ok) return;
      const { propostaId } = proposta.dados as { propostaId: string };

      const primeira = await confirmAssistantProposal(propostaId);
      expect(primeira.ok, JSON.stringify(primeira)).toBe(true);

      const segunda = await confirmAssistantProposal(propostaId);
      expect(segunda.ok).toBe(false);
      if (segunda.ok) return;
      expect(segunda.status).toBe(409);

      /* E a agenda tem UMA consulta, não duas. É esta linha que separa "a
         segunda foi recusada" de "a segunda executou e respondeu erro". */
      expect((await consultasDoTenant()).length).toBe(1);
    });

    it("proposta VENCIDA devolve 410 e não executa @spec:AC-5.1.2", async () => {
      /* A expiração é do RELÓGIO: nenhuma varredura passou por esta linha, e
         mesmo assim ela não é confirmável. */
      const { id } = await criarProposta(T, {
        threadId: THREAD,
        userId: USUARIO,
        tool: "agendar_consulta",
        args: argsDeAgendar(),
        resumo: "proposta vencida de teste",
        expiresAt: new Date(Date.now() - 60_000),
      });

      const r = await confirmAssistantProposal(id);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.status).toBe(410);
      expect(await consultasDoTenant()).toEqual([]);
    });

    it("proposta que não existe devolve 404 — nunca 'sem permissão' @spec:AC-5.1.3", async () => {
      /*
       * ⚠️ 404 e não 403, de propósito: "sem permissão" CONFIRMA que a proposta
       * existe em alguma clínica. Mesmo desenho do `null` da `ficha_do_paciente`.
       */
      const r = await confirmAssistantProposal(randomUUID());
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.status).toBe(404);
    });

    it("☠️ proposta de ferramenta fora do catálogo NÃO executa @spec:AC-5.2.1", async () => {
      /*
       * ☠️ O caso do catálogo que encolheu depois de a proposta nascer — e ele é
       * a trava que impede execução POR NOME. Quem autoriza é a lista fechada da
       * D105, não a string gravada na linha: sem esta guarda, uma linha com
       * `tool: "qualquer_coisa"` procuraria um executor pelo nome.
       */
      const { id } = await criarProposta(T, {
        threadId: THREAD,
        userId: USUARIO,
        tool: "ferramenta_que_nao_existe_mais",
        args: {},
        resumo: "proposta órfã de teste",
      });

      const r = await confirmAssistantProposal(id);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.status).toBe(422);
      expect(await consultasDoTenant()).toEqual([]);
    });

    /* ══ AC-5.2.4 — o `can()` roda de novo na confirmação ════════════════ */

    it("papel rebaixado entre propor e confirmar recusa com 403 @spec:AC-5.2.4", async () => {
      /*
       * ☠️ A FERRAMENTA AQUI É O FUNIL, E A ESCOLHA FOI MEDIDA, NÃO SUPOSTA. A
       * primeira versão deste caso propunha `agendar_consulta` e esperava 403 —
       * e recebeu execução, porque `SECRETARIA` PODE agendar: a recepção marca
       * consulta, e a matriz de permissões diz isso com todas as letras. O par
       * que exercita o gate é `patientStage:manage`, que só a gestão tem.
       *
       * ⚠️ A lição é a do sprint 4: fixture escrita a partir da CRENÇA (aqui, "a
       * secretária não pode escrever") concorda com o que o teste quiser. O
       * papel foi conferido em `packages/contracts/src/permissions.ts`.
       */
      const proposta = await executarFerramenta(
        ctxDaFerramenta(),
        "mover_paciente_de_estagio",
        { pacienteId: PACIENTE, estagioId: ESTAGIO },
      );
      expect(proposta.ok, JSON.stringify(proposta)).toBe(true);
      if (!proposta.ok) return;
      const { propostaId } = proposta.dados as { propostaId: string };

      // A permissão de ontem não autoriza a escrita de hoje (D102).
      h.ctx.memberRole = "SECRETARIA";

      const r = await confirmAssistantProposal(propostaId);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.status).toBe(403);

      /*
       * E nada foi escrito — a recusa não pode ter meia execução atrás dela. O
       * paciente continua onde estava, e a proposta continua PENDING: recusar
       * por permissão não pode QUEIMAR a proposta de quem tinha direito a ela.
       */
      const paciente = await owner.$queryRaw<Array<{ stageId: string | null }>>`
        SELECT "stageId" FROM "Patient" WHERE "id" = ${PACIENTE}
      `;
      expect(paciente[0]?.stageId).toBeNull();
      const [depois] = await propostasDoTenant();
      expect(depois?.state).toBe("PENDING");
    });

    /* ══ A REJEIÇÃO PELA PESSOA, pela action (AC-5.3.3) ═════════════════ */

    it("☠️ rejeitar fecha a proposta e grava UMA linha de auditoria @spec:AC-5.3.3", async () => {
      /*
       * ☠️ ACHADO DO SENSOR, a segunda vez no mesmo arquivo: as três guardas da
       * `rejectAssistantProposal` sobreviveram à mutação porque a action nunca
       * era chamada aqui — o cartão a testa contra DUBLÊ, e dublê confirma a
       * forma que eu escrevi.
       *
       * ⚠️ UMA linha, e não duas: não houve action de produção para gravar a
       * dela. Exigir duas aqui seria copiar o AC-5.2.5 sem entender por que ele
       * pede duas.
       */
      const proposta = await executarFerramenta(ctxDaFerramenta(), "agendar_consulta", {
        ...argsDeAgendar(),
      });
      expect(proposta.ok).toBe(true);
      if (!proposta.ok) return;
      const { propostaId } = proposta.dados as { propostaId: string };

      const r = await rejectAssistantProposal(propostaId);
      expect(r.ok, JSON.stringify(r)).toBe(true);

      const [linha] = await propostasDoTenant();
      expect(linha?.state).toBe("REJECTED");
      expect(linha?.motivo).toBeTruthy();

      const auditoria = await owner.$queryRaw<Array<{ action: string }>>`
        SELECT "action" FROM "AuditLog" WHERE "tenantId" = ${T}
      `;
      expect(auditoria.map((a) => a.action)).toEqual(["assistant.proposal.rejected"]);

      /* E nada foi escrito no mundo: rejeitar é o oposto de executar. */
      expect(await consultasDoTenant()).toEqual([]);
    });

    it("rejeitar o que já foi confirmado devolve 409 @spec:AC-5.3.3", async () => {
      /* A aba que ficou aberta não desfaz o que já virou consulta na agenda. */
      const proposta = await executarFerramenta(ctxDaFerramenta(), "agendar_consulta", {
        ...argsDeAgendar(),
      });
      expect(proposta.ok).toBe(true);
      if (!proposta.ok) return;
      const { propostaId } = proposta.dados as { propostaId: string };

      expect((await confirmAssistantProposal(propostaId)).ok).toBe(true);

      const r = await rejectAssistantProposal(propostaId);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.status).toBe(409);
      /* A consulta continua lá — a rejeição tardia não apagou nada. */
      expect((await consultasDoTenant()).length).toBe(1);
    });

    it("rejeitar uma proposta VENCIDA devolve 410 @spec:AC-5.1.2", async () => {
      const { id } = await criarProposta(T, {
        threadId: THREAD,
        userId: USUARIO,
        tool: "agendar_consulta",
        args: argsDeAgendar(),
        resumo: "proposta vencida de teste",
        expiresAt: new Date(Date.now() - 60_000),
      });

      const r = await rejectAssistantProposal(id);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.status).toBe(410);
    });

    /* ══ AC-5.2.5 — DOIS AuditLog por confirmação ════════════════════════ */

    it("☠️ a confirmação grava DOIS AuditLog: o `via:'assistant'` e o da action @spec:AC-5.2.5", async () => {
      const proposta = await executarFerramenta(ctxDaFerramenta(), "agendar_consulta", {
        ...argsDeAgendar(),
      });
      expect(proposta.ok).toBe(true);
      if (!proposta.ok) return;
      const { propostaId } = proposta.dados as { propostaId: string };

      const r = await confirmAssistantProposal(propostaId);
      /* A mensagem carrega o retorno: "expected false to be true" não diz por quê. */
      expect(r.ok, JSON.stringify(r)).toBe(true);

      const linhas = await owner.$queryRaw<Array<{ action: string; metadata: unknown }>>`
        SELECT "action", "metadata" FROM "AuditLog" WHERE "tenantId" = ${T}
      `;

      /*
       * ☠️ DOIS, e não um. Um só não distingue o que a PESSOA fez do que ela
       * AUTORIZOU A IA a fazer — e essa distinção é a única coisa que a trilha
       * tem para contar, seis meses depois, quem agendou aquela consulta.
       */
      expect(linhas.length).toBe(2);
      const daIa = linhas.find((l) => JSON.stringify(l.metadata).includes("assistant"));
      expect(daIa, "falta a linha via:'assistant'").toBeTruthy();
      expect(
        linhas.some((l) => l.action.startsWith("appointment.")),
        "falta a linha da própria action",
      ).toBe(true);
    });

    /* ══ AC-5.3.3 — o cartão chega à interface pela porta SSE ═══════════ */

    /* ⚠️ Título numa LINHA SÓ: a trava `check-spec-tags` lê grafia, e uma tag que
       cai na continuação de uma string concatenada some da varredura. */
    it("☠️ o stub roteirado pede agendar_consulta: agenda vazia e o `fim` traz o cartão @spec:AC-5.2.2 @spec:AC-5.3.3", async () => {
      /*
       * ☠️ O ENTREGÁVEL PELA PORTA DE VERDADE. Os casos acima chamam a ferramenta
       * direto; este atravessa a rota, o laço e o SSE — que é por onde o cartão
       * chega a quem está olhando. Sem ele, a fiação entre o laço e a tela seria
       * garantida só pelo compilador, e tipo não prova que o dado chegou.
       */
      h.roteiro = [
        { tool: "agendar_consulta", args: argsDeAgendar() },
        { text: "Preparei a marcação. Confira e confirme." },
      ];

      const res = (await POST(pedido({ mensagem: "marca a Maria pra quinta às 14h" }))) as Response;
      const linhas = await eventos(res);
      const fim = linhas.find((e) => e.t === "fim");

      expect(fim, `status=${res.status} corpo=${JSON.stringify(linhas)}`).toBeTruthy();
      const propostas = (fim as { propostas?: Array<Record<string, unknown>> }).propostas;
      expect(propostas, "o `fim` não trouxe cartão nenhum").toHaveLength(1);

      const cartao = propostas![0]!;
      /* O resumo vem da LINHA, com nome de gente — nunca do que passou pelo modelo. */
      expect(String(cartao.resumo)).toContain("Maria");
      expect(cartao.tool).toBe("agendar_consulta");
      /* E o prazo em ISO, que é o que a contagem regressiva consome. */
      expect(Number.isNaN(Date.parse(String(cartao.expiraEmISO)))).toBe(false);

      /* ☠️ E a agenda continua vazia — o turno inteiro passou e nada foi escrito. */
      expect(await consultasDoTenant()).toEqual([]);
    });

    /* ══ AC-5.2.7 — recusa da action vira motivo legível ═════════════════ */

    it("☠️ conflito de horário vira o motivo DA ACTION, e a proposta fica REJECTED @spec:AC-5.2.7", async () => {
      // Uma consulta já ocupa o horário — o mesmo profissional, a mesma hora.
      await withTenant(T, (tx) =>
        tx.appointment.create({
          data: {
            tenantId: T,
            patientId: OUTRO_PACIENTE,
            doctorId: USUARIO,
            startsAt: fromZonedWallClock(AMANHA, "15:00")!,
          },
        }),
      );

      const proposta = await executarFerramenta(ctxDaFerramenta(), "agendar_consulta", {
        ...argsDeAgendar(PACIENTE, "15:00"),
      });
      expect(proposta.ok).toBe(true);
      if (!proposta.ok) return;
      const { propostaId } = proposta.dados as { propostaId: string };

      const r = await confirmAssistantProposal(propostaId);
      expect(r.ok).toBe(false);
      if (r.ok) return;

      /*
       * ⚠️ O motivo é o DA ACTION, com as palavras dela. Um genérico ("não foi
       * possível") obrigaria a pessoa a adivinhar o que deu errado — e o que deu
       * errado aqui é conferível na tela ao lado.
       */
      expect(r.error.length).toBeGreaterThan(10);
      expect(r.error.toLowerCase()).toMatch(/hor[áa]rio|conflito|ocupad/);

      const [gravada] = await propostasDoTenant();
      expect(gravada?.state).toBe("REJECTED");
      expect(gravada?.motivo).toBe(r.error);

      // E a agenda continua com UMA consulta: a que já estava lá.
      expect((await consultasDoTenant()).length).toBe(1);
    });
  },
);
