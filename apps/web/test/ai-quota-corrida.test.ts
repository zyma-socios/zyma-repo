import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ✅ TRAVA — A CORRIDA PERDIDA É "JÁ CONTABILIZADO", NÃO UM ERRO (B384).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ESTAVA ERRADO, E O QUE NUNCA ESTEVE
 *
 * ⚠️ **A invariante NUNCA quebrou.** Sob corrida real (duas entregas do MESMO
 * rascunho ao mesmo tempo) o contador anda **1** e nasce **um** `AiUsageEvent`,
 * exatamente como a SPEC promete — quem segura é o `UNIQUE (tenantId, kind,
 * refId)` do BANCO. É por isso que o bug é fácil de subestimar: o número certo
 * saía, e mesmo assim a experiência estava errada.
 *
 * O que a transação perdedora recebia era `P2002` **cru**: semanticamente "já
 * contabilizado", entregue como erro opaco. **Custo real: um job de scribe
 * marcado como FALHOU onde tudo deu certo** — o médico abre a consulta e vê
 * falha numa nota que foi processada.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE TESTE DUBLA O ERRO EM VEZ DE ENCENAR A CORRIDA
 *
 * Porque a corrida de verdade é do POSTGRES, e ele já a resolve — encená-la aqui
 * mediria o banco, não o nosso código. O que este arquivo trava é a única parte
 * que é nossa: **traduzir o conflito de idempotência em `already_counted`**.
 *
 * ⚠️ E o formato do erro dublado não é inventado: `code: "P2002"` com
 * `meta.target`, que é o que o Prisma entrega. O `target` aparece nas DUAS
 * formas que o conector usa — lista de campos e nome de restrição — porque casar
 * só uma delas seria a trava que passa no ambiente de teste e falha no real.
 */

const h = vi.hoisted(() => ({
  erroDoCreate: null as unknown,
  contador: 7,
  chamadasDeCreate: 0,
}));

vi.mock("server-only", () => ({}));

vi.mock("@repo/db", () => ({
  prisma: {},
  withTenant: async (_t: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      aiUsageEvent: {
        /* Ninguém encontrou nada: é o caminho de quem PENSA que vai debitar. */
        findUnique: async () => null,
        create: async () => {
          h.chamadasDeCreate += 1;
          if (h.erroDoCreate) throw h.erroDoCreate;
          return { id: "evt" };
        },
      },
      usageCounter: {
        findUnique: async () => ({ count: h.contador }),
      },
      $queryRaw: async () => [{ count: h.contador + 1 }],
    }),
}));

vi.mock("@/lib/entitlements", () => ({
  entitlements: async () => ({ values: { ai_consults_per_month: 100 } }),
}));

vi.mock("@/lib/observability", () => ({
  captureIssue: () => {},
  log: { info: () => {}, warn: () => {}, error: () => {} },
}));

/** O erro que o Prisma entrega quando o unique de idempotência estoura. */
function p2002(target: string[] | string) {
  return Object.assign(new Error("Unique constraint failed"), {
    code: "P2002",
    meta: { target },
    name: "PrismaClientKnownRequestError",
  });
}

beforeEach(() => {
  h.erroDoCreate = null;
  h.contador = 7;
  h.chamadasDeCreate = 0;
  vi.resetModules();
});

describe("consumeAiConsult — B384: a perdedora da corrida", () => {
  it("com `target` em LISTA de campos, devolve `already_counted` em vez de estourar", async () => {
    h.erroDoCreate = p2002(["tenantId", "kind", "refId"]);
    const { consumeAiConsult } = await import("@/lib/ai-quota");

    const r = await consumeAiConsult("t1", "draft-1");

    expect(r.ok, "a perdedora recebeu erro em vez de seguir o jogo").toBe(true);
    expect(r.reason).toBe("already_counted");
  });

  it("com `target` como NOME DA RESTRIÇÃO, idem — as duas formas existem", async () => {
    /*
     * ⚠️ Este é o par que impede a trava de nascer amarrada ao ambiente: o
     * conector devolve ora a lista, ora `AiUsageEvent_tenantId_kind_refId_key`.
     * Uma trava que casasse só a lista passaria aqui e falharia em produção.
     */
    h.erroDoCreate = p2002("AiUsageEvent_tenantId_kind_refId_key");
    const { consumeAiConsult } = await import("@/lib/ai-quota");

    const r = await consumeAiConsult("t1", "draft-1");

    expect(r.ok).toBe(true);
    expect(r.reason).toBe("already_counted");
  });

  it("⛔ P2002 de OUTRA restrição continua subindo — não se engole conflito alheio", async () => {
    /*
     * ☠️ O caso que impede o conserto de virar um `catch` que esconde defeito.
     * Um unique diferente estourando aqui é bug de verdade; traduzi-lo para
     * "deu tudo certo" seria trocar um erro visível por um silêncio.
     */
    h.erroDoCreate = p2002(["tenantId", "period"]);
    const { consumeAiConsult } = await import("@/lib/ai-quota");

    await expect(consumeAiConsult("t1", "draft-1")).rejects.toMatchObject({ code: "P2002" });
  });

  it("erro que NÃO é P2002 continua subindo", async () => {
    h.erroDoCreate = Object.assign(new Error("conexão caiu"), { code: "P1001" });
    const { consumeAiConsult } = await import("@/lib/ai-quota");

    await expect(consumeAiConsult("t1", "draft-1")).rejects.toThrow(/conexão caiu/);
  });

  it("sem conflito, o caminho feliz continua debitando — o par obrigatório", async () => {
    /*
     * ⚠️ Sem este caso, um `consumeAiConsult` que devolvesse `already_counted`
     * SEMPRE passaria nos dois primeiros — e o produto pararia de cobrar
     * franquia de todo mundo, que é um defeito bem pior que o original.
     */
    const { consumeAiConsult } = await import("@/lib/ai-quota");

    const r = await consumeAiConsult("t1", "draft-1");

    expect(r.reason).toBe("consumed");
    expect(h.chamadasDeCreate).toBe(1);
  });
});
