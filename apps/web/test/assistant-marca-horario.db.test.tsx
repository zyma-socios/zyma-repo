// @vitest-environment jsdom
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fromZonedWallClock, toZonedParts } from "@repo/core";

/**
 * A MARCA DE HORÁRIO SUSPEITO, DO LAÇO ATÉ O OLHO DE QUEM LÊ (Sprint 5, feature
 * 5.4 — D138/D142).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE
 *
 * A marca é visível ao usuário desde o sprint 4 e nunca teve acceptance
 * criterion — observação do `evaluator` de pé nas QUATRO rodadas. Medido antes
 * de escrever: dos quatro saltos entre o laço e a tela, só o PRIMEIRO tinha
 * teste, e o `data-testid` da marca aparecia uma vez no repo inteiro — na linha
 * que a renderiza.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O EVENTO É CAPTURADO DA ROTA, NUNCA ESCRITO À MÃO (AC-5.4.1)
 *
 * O caminho aqui é: rota DE VERDADE (com o laço, as ferramentas e o banco) →
 * os BYTES do SSE que ela produziu → `fetch` dublado devolvendo **esses mesmos
 * bytes** → `useConversa` de verdade → `MessageList` de verdade.
 *
 * Escrever o evento à mão testaria a minha crença sobre a forma dele — e é
 * exatamente assim que a B388, a B351 e a B402 nasceram, três vezes a mesma
 * causa. O `fetch` é o único dublê, e ele não INVENTA nada: ele repete.
 *
 * ⚠️ jsdom + banco no mesmo arquivo é incomum nesta base, e é o preço de o
 * critério pedir os quatro saltos. Roda em RECORTE (B407):
 *
 *   RUN_DB_TESTS=1 pnpm --filter web test -- assistant-marca-horario
 */

const aqui = dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile?.(join(aqui, "..", "..", "..", "packages", "db", ".env"));
} catch {
  // Ausente: os casos falham com erro de conexão claro, não em silêncio.
}
process.env.STRIPE_SECRET_KEY ||= "sk_test_bancada_marca";

const h = vi.hoisted(() => ({
  ctx: {
    userId: "",
    userName: "Joana Ribeiro",
    userEmail: "teste@zyma.dev",
    tenantId: "",
    clinicName: "Clínica da Marca",
    role: "ADMIN" as never,
    memberRole: "ADMIN,MEDICO",
    inactiveSeat: false,
  },
  roteiro: [] as Array<{ tool?: string; args?: unknown; text?: string }>,
}));

vi.mock("@/lib/app-context", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/app-context")>();
  return {
    ...real,
    requireAppContext: async () => h.ctx,
    getApiContext: async () => ({ ok: true as const, ctx: h.ctx }),
    apiForbidden: () => new Response("forbidden", { status: 403 }),
  };
});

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

const { prisma, withTenant } = await import("@repo/db");
const { POST } = await import("@/app/api/assistant/stream/route");
const { useConversa } = await import("@/components/assistant/use-conversa");
const { MessageList } = await import("@/components/assistant/message-list");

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

const T = randomUUID();
const USUARIO = randomUUID();
const PACIENTE = randomUUID();
const AMANHA = toZonedParts(new Date(Date.now() + 24 * 60 * 60 * 1000)).date;

/**
 * Roda a rota DE VERDADE e devolve os bytes do SSE.
 *
 * ⚠️ `res.text()` e não os eventos parseados: o que o `useConversa` consome é o
 * corpo, e é ele que o dublê de `fetch` vai repetir. Parsear aqui e remontar
 * depois seria eu inventando a forma de novo, no meio do caminho.
 */
async function bytesDaRota(mensagem: string): Promise<string> {
  const req = new Request("http://localhost/api/assistant/stream", {
    method: "POST",
    body: JSON.stringify({ threadId: null, superficie: null, mensagem }),
  }) as never;
  const res = (await POST(req)) as Response;
  expect(res.status, "a porta recusou o turno").toBe(200);
  return res.text();
}

/** O `fetch` do navegador devolvendo os MESMOS bytes que a rota produziu. */
function fetchQueRepete(corpo: string) {
  return vi.fn(async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(corpo));
        controller.close();
      },
    });
    return new Response(stream, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    });
  });
}

/** A conversa como o painel a monta: o hook de verdade, a lista de verdade. */
function Painel({ pergunta }: { readonly pergunta: string }) {
  const { estado, enviar } = useConversa();
  return (
    <div>
      <button type="button" data-testid="disparar" onClick={() => void enviar(pergunta)}>
        enviar
      </button>
      <MessageList
        mensagens={estado.mensagens}
        parcial={estado.parcial}
        ferramentaEmCurso={estado.ferramentaEmCurso}
      />
    </div>
  );
}

/** Roda o turno pela rota e devolve a tela já montada com o que ela respondeu. */
async function turnoNaTela(pergunta: string) {
  const corpo = await bytesDaRota(pergunta);
  vi.stubGlobal("fetch", fetchQueRepete(corpo));
  render(<Painel pergunta={pergunta} />);
  await act(async () => {
    screen.getByTestId("disparar").click();
  });
  await waitFor(() => expect(screen.getByTestId("conversa")).toBeInTheDocument());
  return corpo;
}

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "a marca de horário suspeito chega a quem lê (feature 5.4)",
  () => {
    beforeAll(async () => {
      h.ctx.tenantId = T;
      h.ctx.userId = USUARIO;

      await prisma.organization.create({
        data: { id: T, name: "Clínica da Marca", slug: `mrc-${T.slice(0, 8)}` },
      });
      await prisma.user.create({
        data: { id: USUARIO, name: "Joana Ribeiro", email: `${USUARIO}@teste.dev`, emailVerified: true },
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
        /*
         * ☠️ NOVE HORAS DE PAREDE DA CLÍNICA, e é aqui que a B402 mora: colar
         * `T09:00Z` gravaria 6h em São Paulo, a ferramenta devolveria "06:00" e
         * o detector acharia que "9h30" é invenção sobre 6h — passando pelo
         * motivo errado. A semeadura tem de falar o MESMO relógio da leitura.
         */
        await tx.appointment.create({
          data: {
            tenantId: T,
            patientId: PACIENTE,
            doctorId: USUARIO,
            startsAt: fromZonedWallClock(AMANHA, "09:00")!,
          },
        });
      });
    });

    afterAll(async () => {
      await owner.$executeRaw`DELETE FROM "AssistantThread"  WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "AiCallUsage"      WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "AiUsageEvent"     WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "UsageCounter"     WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "Appointment"      WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "Patient"          WHERE "tenantId" = ${T}`;
      await owner.$executeRaw`DELETE FROM "Subscription"     WHERE "tenantId" = ${T}`;
      await prisma.member.deleteMany({ where: { organizationId: T } });
      await prisma.user.deleteMany({ where: { id: USUARIO } });
      await prisma.organization.deleteMany({ where: { id: T } });
      await owner.$disconnect();
      await prisma.$disconnect();
    });

    afterEach(() => {
      cleanup();
      vi.unstubAllGlobals();
    });

    beforeEach(async () => {
      await owner.$executeRaw`DELETE FROM "AssistantThread" WHERE "tenantId" = ${T}`;
    });

    const AGENDA = {
      tool: "resumo_da_agenda",
      args: { de: AMANHA, ate: AMANHA, profissionalId: null },
    };

    it("☠️ a ferramenta devolveu 9h, ela escreveu 9h30, e a TELA avisa @spec:AC-5.4.1", async () => {
      h.roteiro = [AGENDA, { text: "Você tem 1 amanhã. Maria às 9h30." }];
      const corpo = await turnoNaTela("como está minha agenda amanhã?");

      /* Salto 2 — a rota emitiu a marca nos bytes que ela mesma produziu. */
      expect(corpo).toContain("horariosSuspeitos");

      /* Saltos 3 e 4 — o hook montou a mensagem e a lista a mostrou. */
      const marca = await screen.findByTestId("marca-horario-suspeito");
      /*
       * ⚠️ Ela NOMEIA o horário. "Confira os horários" obrigaria a pessoa a
       * reconferir a resposta inteira, e um aviso que custa isso é um aviso que
       * ela para de ler.
       */
      expect(marca).toHaveTextContent("9h30");
    });

    it("☠️ a marca entra na MESMA inserção da mensagem — um anúncio, não dois @spec:AC-5.4.1", async () => {
      h.roteiro = [AGENDA, { text: "Você tem 1 amanhã. Maria às 9h30." }];
      await turnoNaTela("como está minha agenda amanhã?");

      /*
       * ☠️ A região viva JÁ EXISTIA (ela é sempre montada — o conserto da B406);
       * o que muda é o conteúdo. E a marca está DENTRO do mesmo nó da mensagem:
       * é uma inserção só, e o leitor de tela a lê junto com a resposta.
       * Renderizá-la num segundo `setState` produziria um segundo anúncio — ou
       * nenhum, que é pior.
       */
      const regiao = screen.getByTestId("conversa");
      expect(regiao).toHaveAttribute("aria-live", "polite");

      const marca = screen.getByTestId("marca-horario-suspeito");
      const mensagem = marca.closest("div");
      expect(mensagem, "a marca não está dentro do nó da mensagem").toBeTruthy();
      expect(within(mensagem!).getByText(/Maria às 9h30/)).toBeInTheDocument();
    });

    it("☠️ a marca NÃO corrige e NÃO esconde: o texto chega inteiro @spec:AC-5.4.3", async () => {
      h.roteiro = [AGENDA, { text: "Você tem 1 amanhã. Maria às 9h30." }];
      await turnoNaTela("como está minha agenda amanhã?");

      /*
       * ☠️ O horário ERRADO continua na tela, com todas as letras. Adivinhar qual
       * horário do dado ela quis dizer some com o rastro — e o rastro é o que
       * permite alguém descobrir que o modelo inventa. A marca aponta; ela não
       * conserta.
       */
      expect(screen.getByText(/Você tem 1 amanhã\. Maria às 9h30\./)).toBeInTheDocument();
      /* E não aparece um "9h00" que ninguém escreveu. */
      expect(screen.queryByText(/Maria às 9h\./)).toBeNull();
    });

    it("a resposta CERTA não é marcada — senão o aviso apareceria sempre @spec:AC-5.4.2", async () => {
      h.roteiro = [AGENDA, { text: "Você tem 1 amanhã. Maria às 9h." }];
      const corpo = await turnoNaTela("como está minha agenda amanhã?");

      expect(corpo).not.toContain("horariosSuspeitos");
      expect(screen.queryByTestId("marca-horario-suspeito")).toBeNull();
    });

    it("☠️ sem ferramenta nenhuma, horário no texto NÃO é marcado @spec:AC-5.4.2", async () => {
      /*
       * "Atendemos das 8h às 18h" não veio de leitura de agenda. Sem dado com o
       * que comparar não há como distinguir invenção de leitura correta, e
       * marcar tudo ensinaria a pessoa a ignorar a marca — o pior desfecho de um
       * aviso.
       */
      h.roteiro = [{ text: "Atendemos das 8h às 18h." }];
      await turnoNaTela("qual o horário de atendimento?");

      expect(screen.queryByTestId("marca-horario-suspeito")).toBeNull();
    });
  },
);

/**
 * AC-5.4.4 — as duas marcas convivem.
 *
 * ⚠️ Este bloco NÃO precisa de banco: o que ele mede é a TELA, e a metade do
 * laço (a marca sobrevive ao turno que falha) já tem prova própria em
 * `lib/assistant/loop.test.ts:713`. Forçar uma queda de provedor pela rota só
 * para reproduzir o mesmo estado seria caro e provaria menos.
 */
describe("o turno que caiu no meio ainda avisa (feature 5.4)", () => {
  afterEach(cleanup);

  it("☠️ a tarja de incompleta e a marca de horário convivem @spec:AC-5.4.4", () => {
    render(
      <MessageList
        mensagens={[
          {
            id: "m1",
            role: "assistant",
            content: "Maria às 9h30.",
            incompleta: true,
            horariosSuspeitos: ["09:30"],
          },
        ]}
        parcial={null}
        ferramentaEmCurso={null}
      />,
    );

    /*
     * ☠️ É o caso em que a pessoa mais precisa das duas informações juntas: a
     * resposta parou no meio E o horário que ela alcançou a ler pode estar
     * inventado. Mostrar uma e engolir a outra é escolher qual meia-verdade
     * contar.
     */
    expect(screen.getByTestId("marca-incompleta")).toBeInTheDocument();
    expect(screen.getByTestId("marca-horario-suspeito")).toHaveTextContent("9h30");
  });
});
