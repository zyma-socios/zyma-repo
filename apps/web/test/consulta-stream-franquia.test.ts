import { beforeEach, describe, expect, it, vi } from "vitest";
import { AI_QUOTA_DRAFT_FAILURE } from "@repo/contracts";

/**
 * ✅ O FIO ENTRE O WORKER E A TELA (D78, critério 9 do sprint 3 da
 * SPEC-PRE-PENTEST).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO EXISTE
 *
 * As duas pontas do critério 9 têm teste próprio: o worker grava
 * `AI_QUOTA_DRAFT_FAILURE` no rascunho (`scribe-worker-retry.test.ts`) e a tela
 * esconde o "Tentar novamente" quando recebe `aiQuotaBlocked: true`
 * (`components/scribe/franquia-ia-tela.test.tsx`).
 *
 * ⚠️ Entre elas há um FIO: esta rota SSE, que traduz a mensagem gravada no
 * rascunho no booleano que a tela consome. Duas pontas certas e o fio sem dono é
 * a forma que mais falhou nesta série — B141, B190, B303, B320, B329. Sem este
 * arquivo, apagar a linha `aiQuotaBlocked` do payload deixaria os dois outros
 * testes VERDES e a tela cega.
 *
 * ☠️ A mutação que cada caso reprova: remover o campo do payload, ou trocar a
 * comparação com a constante por uma busca de trecho de frase (que uma revisão de
 * copy desligaria em silêncio), ou inverter a condição.
 */

const h = vi.hoisted(() => ({
  errorMessage: null as string | null,
  draftState: "FALHOU" as string,
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/app-context", () => ({
  getApiContext: async () => ({
    ok: true as const,
    ctx: { tenantId: "t1", userId: "u1", memberRole: "MEDICO" },
  }),
  apiForbidden: () => new Response("forbidden", { status: 403 }),
}));

vi.mock("@/lib/billing", () => ({
  assertActiveSubscriptionApi: async () => null,
}));

vi.mock("@repo/db", () => ({
  withTenant: async (_t: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      consultationSession: {
        findUnique: async () => ({
          professionalId: "u1",
          state: "FALHOU",
          draftId: "d1",
          pairingUsedAt: null,
          captureMethod: null,
        }),
      },
    }),
}));

vi.mock("@/lib/clinical-access", () => ({
  CLINICAL_ACCESS_METADATA_ONLY: { canReadContent: false },
  readDraft: async () => ({ state: h.draftState, errorMessage: h.errorMessage }),
}));

const { GET } = await import("@/app/api/consulta/[id]/stream/route");

/**
 * Abre o stream, lê o PRIMEIRO quadro e sinaliza abort — o laço da rota roda por
 * 15 minutos e só para quando o `signal` do request avisa.
 *
 * O request é um objeto mínimo em vez de um `Request` de verdade: o
 * `AbortController` do jsdom não é a mesma classe que o `Request` do undici
 * exige, e a rota só usa `req.signal.addEventListener`.
 */
async function primeiroQuadro(): Promise<Record<string, unknown>> {
  // Lista e não variável: atribuir dentro do callback faz o `tsc` estreitar o
  // tipo para `never` (ele não sabe que a rota chama o callback).
  const abortos: (() => void)[] = [];
  const req = {
    signal: {
      addEventListener: (_evento: string, cb: () => void) => {
        abortos.push(cb);
      },
    },
  } as unknown as Parameters<typeof GET>[0];

  const res = await GET(req, { params: Promise.resolve({ id: "s1" }) });
  const reader = res.body!.getReader();
  const { value } = await reader.read();
  for (const abortar of abortos) abortar();
  void reader.cancel();

  const texto = new TextDecoder().decode(value);
  const json = texto.replace(/^data: /, "").trim();
  return JSON.parse(json) as Record<string, unknown>;
}

beforeEach(() => {
  h.errorMessage = null;
  h.draftState = "FALHOU";
});

describe("o stream diz à tela QUE TIPO de falha aconteceu", () => {
  it("recusa por franquia: aiQuotaBlocked verdadeiro", async () => {
    h.errorMessage = AI_QUOTA_DRAFT_FAILURE;

    const quadro = await primeiroQuadro();

    expect(quadro.aiQuotaBlocked, "a tela não tem como saber que o retry é inútil").toBe(true);
    expect(quadro.state).toBe("FALHOU");
    expect(quadro.error).toBe(AI_QUOTA_DRAFT_FAILURE);
  });

  /** ⚠️ Falha de pipeline NÃO pode ser confundida com franquia: ali o retry serve. */
  it("falha de pipeline: aiQuotaBlocked falso", async () => {
    h.errorMessage = "Deepgram fora do ar";

    const quadro = await primeiroQuadro();

    expect(quadro.aiQuotaBlocked).toBe(false);
    expect(quadro.error).toBe("Deepgram fora do ar");
  });

  it("sem mensagem de erro: aiQuotaBlocked falso, e não undefined", async () => {
    h.errorMessage = null;
    h.draftState = "TRANSCREVENDO";

    const quadro = await primeiroQuadro();

    // `false` e não ausente: a tela lê o campo do payload e o `undefined` de um
    // campo que sumiu é indistinguível de "não é franquia" no lado do cliente.
    expect(quadro.aiQuotaBlocked).toBe(false);
    expect(Object.keys(quadro)).toContain("aiQuotaBlocked");
  });

  /**
   * ☠️ A COMPARAÇÃO É COM A CONSTANTE INTEIRA. Uma frase que só CONTÉM as
   * palavras "franquia" e "acabou" não é a mensagem do worker — se a rota casasse
   * por trecho, um erro de pipeline com redação parecida esconderia o botão de
   * reprocessar que ali funciona.
   */
  it("mensagem parecida, mas não a constante, não conta como franquia", async () => {
    h.errorMessage = "A franquia acabou de dar problema no meio da transcrição.";

    const quadro = await primeiroQuadro();

    expect(quadro.aiQuotaBlocked).toBe(false);
  });
});
