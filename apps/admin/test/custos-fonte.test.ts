import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A FONTE ÚNICA DO CUSTO POR CONSULTA (Sprint 12).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESTE ARQUIVO NASCEU DE UMA MUTAÇÃO QUE NÃO ACENDEU
 *
 * Depois de ligar o Início e o detalhe do cliente à regra do banco, os 867
 * testes continuaram verdes — e continuaram verdes TAMBÉM quando eu sabotei a
 * busca da regra para nunca achar nada. O motivo: todos os testes dublam
 * `@/lib/env`, então o caminho exercido era sempre o do FALLBACK. A regra do
 * banco não era testada por ninguém.
 *
 * É a mesma forma do B141 e do B191: a peça existia, estava certa, e nada
 * provava que ela era usada.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE SE PROVA AQUI
 *
 *   • a regra do banco GANHA da variável de ambiente;
 *   • a regra é a VIGENTE NO PERÍODO pedido, não a de hoje;
 *   • sem regra, a env é o último recurso — e a tela é avisada disso.
 *
 * O segundo é o que sustenta o sprint inteiro: se a leitura devolvesse "o custo
 * atual", o relatório de um mês fechado passaria a ser recalculado com o preço
 * de hoje, que é a reescrita silenciosa do passado que o versionamento existe
 * para impedir.
 */

interface RegraFalsa {
  key: string;
  validFrom: string;
  faixas: { minQty: number; maxQty: number | null; unitCents: number }[];
}

const h = vi.hoisted(() => ({
  regras: [] as RegraFalsa[],
  /** O que a variável de ambiente devolve. `null` = não configurada. */
  daEnv: 85 as number | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: (fn: () => void) => fn() }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/env", () => ({
  getAdminEnv: () => ({ STRIPE_ADMIN_RESTRICTED_KEY: "rk_test_falsa" }),
  getAvgCostCentsPerConsult: () => h.daEnv,
}));
vi.mock("@/lib/observability", () => ({
  capturarFalha: async () => {},
  log: new Proxy({}, { get: () => new Proxy({}, { get: () => () => {} }) }),
}));

vi.mock("@repo/db", () => ({
  Prisma: { PrismaClientKnownRequestError: class extends Error {} },
  prisma: {
    companyCostRule: {
      /**
       * ⚠️ O DUBLÊ IMITA O `WHERE validFrom <= periodo` + `ORDER BY DESC` +
       * `TAKE 1` — que é a consulta inteira. Um dublê que devolvesse a lista
       * crua deixaria a ORDENAÇÃO sem prova, e a ordenação é o que decide qual
       * preço vale: é literalmente a garantia que este arquivo existe para
       * trancar.
       */
      findMany: async (args: {
        where: { key: string; validFrom: { lte: string } };
        take?: number;
      }) => {
        const candidatas = h.regras
          .filter((r) => r.key === args.where.key && r.validFrom <= args.where.validFrom.lte)
          .sort((a, b) => b.validFrom.localeCompare(a.validFrom));
        return candidatas.slice(0, args.take ?? candidatas.length);
      },
    },
  },
}));

const { custoDeConsultaNoPeriodo } = await import("@/lib/business-data-access");

beforeEach(() => {
  h.regras = [];
  h.daEnv = 85;
});

describe("de onde vem o custo por consulta", () => {
  /**
   * Enquanto duas telas liam a env e uma lia o banco, bastava uma regra nova
   * para elas discordarem entre si — e a discordância seria invisível, porque
   * cada tela sozinha pareceria certa.
   */
  it("a regra do banco GANHA da variável de ambiente", async () => {
    h.regras = [
      { key: "IA_POR_CONSULTA", validFrom: "2026-08", faixas: [{ minQty: 1, maxQty: null, unitCents: 120 }] },
    ];

    const r = await custoDeConsultaNoPeriodo("2026-08");

    expect(r.centavos).toBe(120);
    expect(r.daEnv).toBe(false);
  });

  /**
   * ⚠️ A GARANTIA QUE SUSTENTA O SPRINT INTEIRO.
   *
   * Devolver "o custo atual" faria o relatório de agosto ser recalculado com o
   * preço de novembro — a reescrita silenciosa do passado. Agosto pergunta
   * quanto custava em agosto.
   */
  it("é a regra VIGENTE NO PERÍODO, e não a mais recente", async () => {
    h.regras = [
      { key: "IA_POR_CONSULTA", validFrom: "2026-01", faixas: [{ minQty: 1, maxQty: null, unitCents: 80 }] },
      { key: "IA_POR_CONSULTA", validFrom: "2026-08", faixas: [{ minQty: 1, maxQty: null, unitCents: 85 }] },
      { key: "IA_POR_CONSULTA", validFrom: "2026-11", faixas: [{ minQty: 1, maxQty: null, unitCents: 120 }] },
    ];

    expect((await custoDeConsultaNoPeriodo("2026-08")).centavos).toBe(85);
    expect((await custoDeConsultaNoPeriodo("2026-10")).centavos).toBe(85);
    expect((await custoDeConsultaNoPeriodo("2026-11")).centavos).toBe(120);
  });

  it("mês anterior a toda regra cai na env, e AVISA que caiu", async () => {
    h.regras = [
      { key: "IA_POR_CONSULTA", validFrom: "2026-08", faixas: [{ minQty: 1, maxQty: null, unitCents: 85 }] },
    ];

    const r = await custoDeConsultaNoPeriodo("2026-07");

    expect(r.centavos).toBe(85); // o valor da env, por coincidência o mesmo
    expect(r.daEnv).toBe(true);
  });

  /**
   * Sem regra e sem env não há estimativa — e `null` é "indisponível", nunca
   * zero. Zero diria que a consulta é de graça, que é a mentira mais atraente
   * que esta tela pode contar.
   */
  it("sem regra e sem env, o custo é indisponível — e não zero", async () => {
    h.daEnv = null;

    const r = await custoDeConsultaNoPeriodo("2026-08");

    expect(r.centavos).toBeNull();
    expect(r.daEnv).toBe(true);
  });

  /**
   * A regra de OUTRA chave não pode servir de custo de consulta. Parece óbvio
   * até alguém esquecer o `where` — e aí a assinatura digital vira o preço da
   * IA sem nada quebrar.
   */
  it("a regra da assinatura digital NÃO responde pela IA", async () => {
    h.regras = [
      { key: "ASSINATURA_DIGITAL", validFrom: "2026-01", faixas: [{ minQty: 1, maxQty: null, unitCents: 33 }] },
    ];

    const r = await custoDeConsultaNoPeriodo("2026-08");

    expect(r.centavos).toBe(85);
    expect(r.daEnv).toBe(true);
  });
});
