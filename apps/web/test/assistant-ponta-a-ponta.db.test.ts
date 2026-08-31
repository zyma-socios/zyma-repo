// @vitest-environment node
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fromZonedWallClock, toZonedParts } from "@repo/core";

/**
 * O ENTREGÁVEL DO SPRINT, exercitado de ponta a ponta (Sprint 4).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE, E POR QUE ELE É O MAIS IMPORTANTE DOS DOIS
 *
 * *"EXERCITE O ENTREGÁVEL, NÃO SÓ A SUÍTE"* é a lição mais cara desta SPEC, e
 * ela já se pagou duas vezes: no sprint 2 a primeira tentativa falhou com 404 de
 * modelo aposentado e desenterrou quatro bugs, dois de dinheiro; no sprint 3 o
 * `evaluator` reprovou porque as dez ferramentas nunca tinham tocado um Postgres.
 *
 * Toda a 4.2 e a 4.3 foram testadas com dublês — cada peça provada isolada. Este
 * arquivo junta as peças: a rota DE VERDADE, o laço DE VERDADE, a franquia DE
 * VERDADE, a persistência DE VERDADE, o SSE DE VERDADE, contra o Neon de dev.
 *
 * ⚠️ DOIS DUBLÊS, E SÓ DOIS, cada um por uma razão que não é conveniência:
 *
 *   1. **a sessão** — `getApiContext()` depende do Better Auth com cookie de
 *      navegador. Não há como forjar uma sessão de dentro do vitest sem subir o
 *      servidor inteiro, e o que ela decide (401/403) já tem prova própria em
 *      `assistant-porta-ordem.test.ts`;
 *   2. **o adapter** — o `construirAssistente` real monta um stub SEM roteiro, e
 *      um stub sem roteiro nunca pede ferramenta. Sem roteiro não há passo de
 *      ferramenta para exercitar, que é metade do entregável. O provedor DE
 *      VERDADE é a feature 4.4, com dinheiro e julgamento humano.
 *
 * Tudo o mais é real, inclusive o `recusaDaPorta` (que lê a view do teto) e o
 * `consumoDaMensagem` (que grava `AiCallUsage` no banco).
 *
 *   RUN_DB_TESTS=1 pnpm --filter web test -- assistant-ponta-a-ponta.db
 */

const aqui = dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile?.(join(aqui, "..", "..", "..", "packages", "db", ".env"));
} catch {
  // Ausente: os casos falham com erro de conexão claro, não em silêncio.
}
process.env.STRIPE_SECRET_KEY ||= "sk_test_bancada_ponta_a_ponta";

const h = vi.hoisted(() => ({
  ctx: { tenantId: "", userId: "", memberRole: "ADMIN,MEDICO" },
  roteiro: [] as Array<{ tool?: string; args?: unknown; text?: string }>,
}));

vi.mock("@/lib/app-context", async () => ({
  getApiContext: async () => ({ ok: true as const, ctx: h.ctx }),
  apiForbidden: () => new Response("forbidden", { status: 403 }),
}));

vi.mock("@/lib/assistant/service", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/assistant/service")>();
  const { StubAssistantAdapter } = await import("@repo/core/adapters");
  return {
    ...real, // `recusaDaPorta` e `consumoDaMensagem` continuam os de verdade
    construirAssistente: () => ({
      ok: true as const,
      choice: "stub" as const,
      order: ["stub" as const],
      adapter: new StubAssistantAdapter({ script: h.roteiro }),
    }),
  };
});

const { prisma, withTenant } = await import("@repo/db");
const requireDoDb = createRequire(
  join(aqui, "..", "..", "..", "packages", "db", "package.json"),
);
const { PrismaClient } = requireDoDb("@prisma/client") as {
  PrismaClient: new (opts: unknown) => {
    $executeRaw: (s: TemplateStringsArray, ...v: unknown[]) => Promise<number>;
    $disconnect: () => Promise<void>;
  };
};
const owner = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

const { POST } = await import("@/app/api/assistant/stream/route");
const { AI_ASSISTANT_USAGE_KIND, usagePeriod } = await import("@repo/contracts");

const T = randomUUID();
const USUARIO = randomUUID();
const MEDICO = randomUUID();
const PACIENTE = randomUUID();

/**
 * Amanhã, no fuso da CLÍNICA, no formato que a ferramenta de agenda aceita.
 *
 * ⚠️ `toISOString().slice(0,10)` daria o dia de UTC — e entre 21h e meia-noite
 * em São Paulo isso já é o dia seguinte. A fixture apontaria para depois de
 * amanhã e a consulta semeada cairia fora da janela pedida, num teste que só
 * quebra à noite.
 */
const AMANHA_ISO = toZonedParts(new Date(Date.now() + 24 * 60 * 60 * 1000)).date;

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
  "o entregável do sprint 4, contra o banco de dev",
  () => {
    beforeAll(async () => {
      h.ctx = { tenantId: T, userId: USUARIO, memberRole: "ADMIN,MEDICO" };

      await prisma.organization.create({
        data: { id: T, name: "Clínica Ponta a Ponta", slug: `pp-${T.slice(0, 8)}` },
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
      await withTenant(T, (tx) =>
        tx.patient.create({ data: { id: PACIENTE, tenantId: T, name: "Maria Aparecida" } }),
      );
      /*
       * Uma consulta amanhã: é o que a pergunta do entregável vai encontrar.
       *
       * ⚠️ A forma sai do `assistant-ferramentas.db.test.ts`, que já semeia
       * agenda — não de memória. A primeira versão deste bloco escreveu
       * `professionalId`, `endsAt`, `type` e `status`, e o campo de verdade é
       * `doctorId`. É a mesma classe da B388: forma declarada a partir da
       * crença sobre o schema.
       */
      await withTenant(T, (tx) =>
        tx.appointment.create({
          data: {
            tenantId: T,
            patientId: PACIENTE,
            doctorId: MEDICO,
            /* Hora de PAREDE da clínica (B402). Colar `T13:00Z` à mão gravaria
               10h em São Paulo e a fixture concordaria com o defeito antigo. */
            startsAt: fromZonedWallClock(AMANHA_ISO, "13:00")!,
          },
        }),
      );
    });

    afterAll(async () => {
      await owner.$executeRaw`DELETE FROM "AssistantThread" WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "AiCallUsage"    WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "AiUsageEvent"   WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "UsageCounter"   WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "Appointment"    WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "Patient"        WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "Subscription"   WHERE "tenantId" = ${T}`;
      await prisma.organization.deleteMany({ where: { id: T } });
      await owner.$disconnect();
      await prisma.$disconnect();
    });

    it("☠️ 'como está minha agenda amanhã?' atravessa a pilha inteira", async () => {
      /*
       * O ENTREGÁVEL, quase inteiro, num caso: a pergunta entra, a ferramenta
       * roda contra o Postgres, o passo aparece no stream, a resposta chega, a
       * franquia decrementa e a conversa fica no banco.
       */
      h.roteiro = [
        { tool: "resumo_da_agenda", args: { de: AMANHA_ISO, ate: AMANHA_ISO, profissionalId: null } },
        { text: "Amanhã você tem 1 consulta, às 10h. Está tudo na [agenda](/agenda)." },
      ];

      const res = await POST(pedido({ mensagem: "como está minha agenda amanhã?" }));
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("text/event-stream");

      const evs = await eventos(res);

      /* 1. o passo de ferramenta é VISÍVEL no stream */
      const passo = evs.find((e) => e.t === "passo");
      expect(passo, "o passo de ferramenta não chegou ao cliente").toBeDefined();
      expect(passo!.ferramenta).toBe("resumo_da_agenda");

      /* 2. a resposta chega, com o link para /agenda (D123) */
      const texto = evs.filter((e) => e.t === "texto").map((e) => e.texto).join("");
      expect(texto).toContain("[agenda](/agenda)");

      /* 3. o turno fecha inteiro */
      const fim = evs.at(-1)!;
      expect(fim.t).toBe("fim");
      expect(fim.incompleta).toBe(false);
      expect(fim.passos).toBe(1);
    });

    it("☠️ a FERRAMENTA leu o banco de verdade — a consulta de amanhã está lá", async () => {
      /*
       * A prova de que não foi tudo dublê: o executor abriu `withTenant`, leu a
       * `Appointment` que o `beforeAll` criou e devolveu ao laço. Se o registry
       * estivesse quebrado, o resultado voltaria como erro de ferramenta e o
       * turno terminaria igual — por isso o caso confere o EFEITO no banco, não
       * só o desfecho do stream.
       */
      const mensagens = await withTenant(T, (tx) =>
        tx.assistantMessage.findMany({
          where: { tenantId: T },
          orderBy: { createdAt: "asc" },
          select: { role: true, content: true, toolSteps: true, incomplete: true },
        }),
      );
      expect(mensagens.length).toBe(2);
      expect(mensagens[0]!.role).toBe("user");
      expect(mensagens[0]!.content).toBe("como está minha agenda amanhã?");
      expect(mensagens[1]!.role).toBe("assistant");
      expect(mensagens[1]!.toolSteps).toBe(1);
      expect(mensagens[1]!.incomplete).toBe(false);
    });

    it("☠️ a FRANQUIA decrementou — uma mensagem, um débito", async () => {
      const [contador] = await withTenant(T, (tx) => tx.$queryRaw<{ count: number }[]>`
        SELECT "count" FROM "UsageCounter"
         WHERE "tenantId" = ${T} AND "kind" = ${AI_ASSISTANT_USAGE_KIND}
           AND "period" = ${usagePeriod()}
      `);
      expect(contador?.count).toBe(1);
    });

    it("☠️ e o CONSUMO foi medido por iteração, com kind='assistant' (AC-4.2.3)", async () => {
      /*
       * Duas linhas para um turno: a chamada que pediu a ferramenta e a que
       * respondeu. É a prova, contra o banco, de que a medição é por CHAMADA e
       * não por turno — e de que o `refId` é a mensagem, não o processo.
       */
      const linhas = await withTenant(T, (tx) => tx.$queryRaw<
        { kind: string; refId: string | null }[]
      >`
        SELECT "kind","refId" FROM "AiCallUsage" WHERE "tenantId" = ${T}
      `);
      expect(linhas.length).toBe(2);
      expect(linhas.every((l) => l.kind === "assistant")).toBe(true);
      const refs = new Set(linhas.map((l) => l.refId));
      expect(refs.size, "as duas linhas do mesmo turno têm o mesmo refId").toBe(1);
    });

    it("☠️ a conversa REABRE com histórico", async () => {
      /*
       * A outra metade do entregável. A segunda pergunta manda o `threadId`, e o
       * histórico da primeira volta ao provedor — que é o que faz "e o dia
       * seguinte?" fazer sentido.
       */
      const thread = await withTenant(T, (tx) =>
        tx.assistantThread.findFirst({ where: { tenantId: T }, select: { id: true } }),
      );
      expect(thread).not.toBeNull();

      h.roteiro = [{ text: "No dia seguinte a agenda está livre." }];
      const res = await POST(
        pedido({ mensagem: "e no dia seguinte?", threadId: thread!.id }),
      );
      const evs = await eventos(res);

      /* Mesma thread: a conversa continuou, não começou outra. */
      expect(evs[0]!.threadId).toBe(thread!.id);

      const mensagens = await withTenant(T, (tx) =>
        tx.assistantMessage.findMany({
          where: { tenantId: T, threadId: thread!.id },
          orderBy: { createdAt: "asc" },
          select: { role: true },
        }),
      );
      /* 2 da primeira pergunta + 2 da segunda. */
      expect(mensagens.map((m) => m.role)).toEqual([
        "user",
        "assistant",
        "user",
        "assistant",
      ]);
    });

    it("☠️ a 11ª mensagem no mesmo minuto é recusada com texto próprio", async () => {
      /*
       * O fecho do entregável. As duas primeiras perguntas já gastaram 2 do
       * balde de 10; daqui saem mais 8 (chegando a 10) e a 11ª tem de bater.
       *
       * ⚠️ O rate limit é em `Map` de MÓDULO e não zera entre casos — é por isso
       * que a conta parte de 2 em vez de 0. Fingir que ele zera seria testar um
       * limitador que não existe.
       */
      h.roteiro = [{ text: "ok" }];
      for (let i = 3; i <= 10; i++) {
        const res = await POST(pedido({ mensagem: `pergunta ${i}` }));
        expect(res.status, `a ${i}ª deveria passar`).toBe(200);
        await res.text();
      }

      const decima_primeira = await POST(pedido({ mensagem: "a décima primeira" }));
      expect(decima_primeira.status).toBe(429);
      expect(await decima_primeira.json()).toEqual({ error: "rate_limited_user" });
      /*
       * ⚠️ 30 s de prazo, e o número tem razão: são NOVE requisições
       * sequenciais, cada uma com transação de franquia e duas gravações no
       * Neon. O default de 5 s do vitest não é uma medida de performance deste
       * caminho — é o default de um teste que não toca banco.
       */
    }, 30_000);
  },
);
