// @vitest-environment node
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fromZonedWallClock, toZonedParts } from "@repo/core";

/**
 * SABOTAGEM da escrita do assistente (gate `testar-sistema:falhas`, sprint 5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O QUE ESTE ARQUIVO PERGUNTA
 *
 * O gate de features pergunta *funciona?*. Este pergunta *falha bem?* — e num
 * sprint em que a IA passa a escrever, "falha bem" tem um significado estreito:
 * **nada acontece pela metade sem alguém saber**. As três formas de falhar mal
 * aqui são:
 *
 *   1. escreveu no mundo e disse que não escreveu (ou o contrário);
 *   2. vazou entranha de banco no texto que a pessoa lê — e, pior, GRAVOU essa
 *      entranha na linha da proposta, onde ela fica;
 *   3. executou duas vezes o que a pessoa pediu uma.
 *
 * ⚠️ Cada caso SABOTA de verdade e olha o BANCO depois. "Deve funcionar" não
 * conta; só o observado — é a regra do roteiro de sabotagem.
 *
 *   RUN_DB_TESTS=1 pnpm --filter web test -- assistant-escrita-sabotagem
 */

const aqui = dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile?.(join(aqui, "..", "..", "..", "packages", "db", ".env"));
} catch {
  // Ausente: os casos falham com erro de conexão claro, não em silêncio.
}
process.env.STRIPE_SECRET_KEY ||= "sk_test_bancada_sabotagem";

const h = vi.hoisted(() => ({
  ctx: {
    userId: "",
    userName: "Joana Ribeiro",
    userEmail: "teste@zyma.dev",
    tenantId: "",
    clinicName: "Clínica da Sabotagem",
    role: "ADMIN" as never,
    memberRole: "ADMIN,MEDICO",
    inactiveSeat: false,
  },
  /** Liga a queda do carimbo pós-execução (cenário 2). */
  derrubarCarimbo: false,
}));

vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

vi.mock("@/lib/app-context", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/app-context")>();
  return { ...real, requireAppContext: async () => h.ctx };
});

/*
 * ☠️ A SABOTAGEM DO CENÁRIO 2 mora aqui: o `marcarExecutada` cai DEPOIS de a
 * action de produção ter escrito. É a janela entre "o mundo mudou" e "a linha
 * sabe disso", e ela existe em qualquer sistema que faça as duas coisas em
 * transações diferentes.
 */
vi.mock("@repo/db", async (importOriginal) => {
  const real = await importOriginal<typeof import("@repo/db")>();
  return {
    ...real,
    marcarExecutada: async (...args: Parameters<typeof real.marcarExecutada>) => {
      if (h.derrubarCarimbo) throw new Error("banco caiu ao carimbar a proposta");
      return real.marcarExecutada(...args);
    },
  };
});

const { prisma, withTenant, criarProposta } = await import("@repo/db");
const { confirmAssistantProposal } = await import("@/lib/actions/assistant");
const { executarFerramenta } = await import("@/lib/assistant/registry");

const requireDoDb = createRequire(join(aqui, "..", "..", "..", "packages", "db", "package.json"));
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
const DE_FORA = randomUUID();
const PACIENTE = randomUUID();
const THREAD = randomUUID();
const AMANHA = toZonedParts(new Date(Date.now() + 24 * 60 * 60 * 1000)).date;

function ctxDaFerramenta() {
  return { tenantId: T, userId: USUARIO, memberRole: h.ctx.memberRole, threadId: THREAD };
}

function argsDeAgendar(profissionalId = USUARIO, hora = "14:00") {
  return {
    pacienteId: PACIENTE,
    profissionalId,
    inicio: fromZonedWallClock(AMANHA, hora)!.toISOString(),
    tipo: "ROTINA",
    observacao: null,
  };
}

async function propor(args: Record<string, unknown>): Promise<string> {
  const r = await executarFerramenta(ctxDaFerramenta(), "agendar_consulta", args);
  expect(r.ok, JSON.stringify(r)).toBe(true);
  if (!r.ok) throw new Error("a proposta não nasceu");
  return (r.dados as { propostaId: string }).propostaId;
}

async function linhaDaProposta(id: string) {
  const [linha] = await owner.$queryRaw<
    Array<{ state: string; motivo: string | null; executedAt: Date | null }>
  >`SELECT "state"::text AS state, "motivo", "executedAt"
      FROM "AssistantProposal" WHERE "id" = ${id}`;
  return linha;
}

async function consultas() {
  return owner.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Appointment" WHERE "tenantId" = ${T}
  `;
}

describe.skipIf(!process.env.RUN_DB_TESTS)("sabotagem da escrita (sprint 5)", () => {
  beforeAll(async () => {
    h.ctx.tenantId = T;
    h.ctx.userId = USUARIO;

    await prisma.organization.create({
      data: { id: T, name: "Clínica da Sabotagem", slug: `sab-${T.slice(0, 8)}` },
    });
    await prisma.user.createMany({
      data: [
        { id: USUARIO, name: "Joana Ribeiro", email: `${USUARIO}@teste.dev`, emailVerified: true },
        /* Existe no produto, mas NÃO é membro desta clínica — o cenário 1. */
        { id: DE_FORA, name: "Alguém de Fora", email: `${DE_FORA}@teste.dev`, emailVerified: true },
      ],
    });
    await prisma.member.create({
      data: { id: randomUUID(), userId: USUARIO, organizationId: T, role: "ADMIN,MEDICO" },
    });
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
      await tx.patient.create({ data: { id: PACIENTE, tenantId: T, name: "Maria Aparecida" } });
      await tx.assistantThread.create({
        data: { id: THREAD, tenantId: T, userId: USUARIO, title: "sabotagem" },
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
    await owner.$executeRaw`DELETE FROM "Subscription"      WHERE "tenantId" = ${T}`;
    await prisma.member.deleteMany({ where: { organizationId: T } });
    await prisma.user.deleteMany({ where: { id: { in: [USUARIO, DE_FORA] } } });
    await prisma.organization.deleteMany({ where: { id: T } });
    await owner.$disconnect();
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    h.derrubarCarimbo = false;
    await owner.$executeRaw`DELETE FROM "AssistantProposal" WHERE "tenantId" = ${T}`;
    await owner.$executeRaw`DELETE FROM "AuditLog" WHERE "tenantId" = ${T}`;
    await owner.$executeRaw`DELETE FROM "FinanceTransaction" WHERE "tenantId" = ${T}`;
    await owner.$executeRaw`DELETE FROM "Appointment" WHERE "tenantId" = ${T}`;
  });

  /* ── 1. Erro de dentro do sistema chegando ao usuário ─────────────────── */

  it("☠️ erro INTERNO não vaza para o cartão nem é gravado na proposta", async () => {
    /*
     * SABOTAGEM: propor com um profissional que existe no produto e NÃO é
     * membro desta clínica. A `createAppointment` chama `assertTenantMember`,
     * que lança — e o `catch` dela devolve `e.message`, que é entranha.
     *
     * ☠️ POR QUE ISTO IMPORTA MAIS AQUI DO QUE NA TELA: o texto da recusa vai
     * para o cartão E É GRAVADO em `AssistantProposal.motivo`, onde fica. Uma
     * mensagem de Prisma carrega nome de coluna e às vezes o VALOR que falhou —
     * num produto de saúde, o valor é dado de paciente.
     */
    const id = await propor(argsDeAgendar(DE_FORA));
    const r = await confirmAssistantProposal(id);

    expect(r.ok).toBe(false);
    if (r.ok) return;

    /* O que a pessoa lê tem de ser frase de gente, não erro de sistema. */
    expect(r.error).not.toMatch(/prisma|invalid|invocation|constraint|\bat\s+\w+\./i);
    expect(r.error).not.toContain("NOT_TENANT_MEMBER");
    expect(r.error.length).toBeLessThan(200);

    /* E o que ficou GRAVADO é a mesma frase — não a entranha. */
    const linha = await linhaDaProposta(id);
    expect(linha?.state).toBe("REJECTED");
    expect(linha?.motivo).toBe(r.error);
    expect(await consultas()).toEqual([]);
  });

  it("argumento que a action recusa vira recusa LEGÍVEL, não 500", async () => {
    /*
     * SABOTAGEM: proposta gravada com `args` vazios — o estado em que uma linha
     * ficaria se o catálogo mudasse de forma entre propor e confirmar.
     */
    const { id } = await criarProposta(T, {
      threadId: THREAD,
      userId: USUARIO,
      tool: "agendar_consulta",
      args: {},
      resumo: "proposta com argumento faltando",
    });

    const r = await confirmAssistantProposal(id);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.status).toBe(422);
    expect(r.error.length).toBeGreaterThan(5);
    expect(await consultas()).toEqual([]);
  });

  /* ── 2. Queda ENTRE a escrita e o carimbo ─────────────────────────────── */

  it("☠️ o banco cai DEPOIS de a consulta nascer: a pessoa não pode ficar sem resposta", async () => {
    /*
     * SABOTAGEM: `marcarExecutada` lança. A consulta JÁ ESTÁ na agenda — o mundo
     * mudou — e o que falha é o carimbo.
     *
     * ☠️ O DESFECHO ERRADO É A EXCEÇÃO SUBIR: o cartão fica em "Confirmando…"
     * para sempre, a pessoa clica de novo (e leva 409, porque a tomada já
     * aconteceu), e ela conclui que não funcionou — com a consulta na agenda.
     * "Não sei o que aconteceu" é pior que "deu erro".
     */
    h.derrubarCarimbo = true;
    const id = await propor(argsDeAgendar());

    const r = await confirmAssistantProposal(id);

    /* A consulta existe: a escrita aconteceu antes da queda. */
    expect((await consultas()).length).toBe(1);

    /*
     * ☠️ E A PESSOA É INFORMADA DE QUE DEU CERTO — porque deu. Responder erro
     * aqui seria mentir sobre o mundo: a consulta está na agenda dela.
     */
    expect(r.ok, JSON.stringify(r)).toBe(true);

    /*
     * ☠️ E A LINHA FICA DETECTÁVEL: CONFIRMED com `executedAt` NULO é exatamente
     * a queda entre a escrita e o carimbo — o motivo de aquela coluna existir.
     * Sem ela, este estado seria indistinguível de sucesso, que é a classe de
     * defeito da B415.
     */
    const linha = await linhaDaProposta(id);
    expect(linha?.state).toBe("CONFIRMED");
    expect(linha?.executedAt).toBeNull();

    /* A auditoria da IA caiu junto — e é por isso que a falha vai para o
       Sentry: a única pessoa que saberia dela não abre chamado sobre uma ação
       que deu certo. */
    const auditoria = await owner.$queryRaw<Array<{ action: string }>>`
      SELECT "action" FROM "AuditLog" WHERE "tenantId" = ${T}
    `;
    expect(auditoria.map((a) => a.action)).toEqual(["appointment.created"]);
  });

  /* ── 3. Concorrência pela porta de verdade ────────────────────────────── */

  it("☠️ duas confirmações PARALELAS pela action: uma consulta, não duas", async () => {
    /*
     * SABOTAGEM: o clique duplo real, no servidor. A trava é a tomada
     * condicional no UPDATE — `Promise.all` sobre a action prova que ela vale
     * também quando as duas chamadas atravessam sessão, `can()` e leitura.
     */
    const id = await propor(argsDeAgendar());

    const [a, b] = await Promise.all([
      confirmAssistantProposal(id),
      confirmAssistantProposal(id),
    ]);

    expect([a.ok, b.ok].filter(Boolean).length).toBe(1);
    const recusada = a.ok ? b : a;
    expect(recusada.ok).toBe(false);
    if (!recusada.ok) expect(recusada.status).toBe(409);

    /* ☠️ A asserção que vale: UMA consulta. Contar respostas provaria só que a
       action devolveu dois objetos diferentes. */
    expect((await consultas()).length).toBe(1);
  });

  it("☠️ confirmar e REJEITAR ao mesmo tempo: quem chegar primeiro decide, e só um efeito", async () => {
    const { rejectAssistantProposal } = await import("@/lib/actions/assistant");
    const id = await propor(argsDeAgendar());

    const [conf, rej] = await Promise.all([
      confirmAssistantProposal(id),
      rejectAssistantProposal(id),
    ]);

    /* Um dos dois passa; nunca os dois. */
    expect([conf.ok, rej.ok].filter(Boolean).length).toBe(1);

    const linha = await linhaDaProposta(id);
    /* E o estado gravado CONCORDA com quem passou — não fica no meio. */
    expect(linha?.state).toBe(conf.ok ? "CONFIRMED" : "REJECTED");
    expect((await consultas()).length).toBe(conf.ok ? 1 : 0);
  });
});
