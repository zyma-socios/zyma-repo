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
 * ⚠️ E a segunda garantia depende do DUBLÊ ser fiel. A primeira versão deste
 * arquivo ordenava por conta própria e ignorava o `orderBy` da consulta: a
 * trava contra trava vazia era, ela mesma, uma trava vazia (B222). Ver a nota
 * no `findMany` — é o erro mais instrutivo desta noite inteira.
 *
 * O segundo é o que sustenta o sprint inteiro: se a leitura devolvesse "o custo
 * atual", o relatório de um mês fechado passaria a ser recalculado com o preço
 * de hoje, que é a reescrita silenciosa do passado que o versionamento existe
 * para impedir.
 */

/**
 * ⚠️ `id` E `corrigeId` ENTRARAM AQUI COM A D70, e não são enfeite: a fonte
 * única passou a percorrer a CADEIA DE CORREÇÕES (B290), e uma regra sem eles
 * não é resolvível. O dublê que os omitisse faria a função devolver `null` e o
 * teste "provaria" um fallback que não é o comportamento real.
 */
interface RegraFalsa {
  id: string;
  key: string;
  validFrom: string;
  corrigeId: string | null;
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
       * ⚠️ ESTE DUBLÊ JÁ FOI UMA TRAVA VAZIA — dentro do arquivo que existe
       * para impedir travas vazias.
       *
       * A primeira versão prometia imitar o `ORDER BY DESC` e ORDENAVA POR
       * CONTA PRÓPRIA, ignorando o `args.orderBy`. Trocar `desc` por `asc` no
       * código real deixava TUDO verde — inclusive o teste chamado "é a regra
       * VIGENTE NO PERÍODO", que é a garantia central do sprint. Em produção
       * isso congelaria as três telas no preço mais VELHO, para sempre.
       *
       * O erro tem nome e já tinha mordido duas vezes esta noite (B182, B222):
       * dublê que decide sozinho o que o banco decidiria não testa o código —
       * testa o dublê. Agora ele LÊ o `orderBy` e o `where` que recebeu, e um
       * `orderBy` que ele não saiba interpretar EXPLODE em vez de adivinhar:
       * silêncio aqui é o que produziu o buraco.
       */
      findMany: async (args: {
        where: { id: "r1", corrigeId: null, key: string; validFrom: { lte: string } };
        orderBy?: { validFrom?: "asc" | "desc" };
        take?: number;
      }) => {
        const direcao = args.orderBy?.validFrom;
        if (direcao !== "asc" && direcao !== "desc") {
          throw new Error(
            `dublê: orderBy.validFrom precisa ser "asc" ou "desc", veio ${JSON.stringify(args.orderBy)}`,
          );
        }
        const sinal = direcao === "desc" ? -1 : 1;
        const candidatas = h.regras
          .filter((r) => r.key === args.where.key && r.validFrom <= args.where.validFrom.lte)
          .sort((a, b) => sinal * a.validFrom.localeCompare(b.validFrom));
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
      { id: "r2", corrigeId: null, key: "IA_POR_CONSULTA", validFrom: "2026-08", faixas: [{ minQty: 1, maxQty: null, unitCents: 120 }] },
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
      { id: "r3", corrigeId: null, key: "IA_POR_CONSULTA", validFrom: "2026-01", faixas: [{ minQty: 1, maxQty: null, unitCents: 80 }] },
      { id: "r4", corrigeId: null, key: "IA_POR_CONSULTA", validFrom: "2026-08", faixas: [{ minQty: 1, maxQty: null, unitCents: 85 }] },
      { id: "r5", corrigeId: null, key: "IA_POR_CONSULTA", validFrom: "2026-11", faixas: [{ minQty: 1, maxQty: null, unitCents: 120 }] },
    ];

    expect((await custoDeConsultaNoPeriodo("2026-08")).centavos).toBe(85);
    expect((await custoDeConsultaNoPeriodo("2026-10")).centavos).toBe(85);
    expect((await custoDeConsultaNoPeriodo("2026-11")).centavos).toBe(120);
  });

  it("mês anterior a toda regra cai na env, e AVISA que caiu", async () => {
    h.regras = [
      { id: "r6", corrigeId: null, key: "IA_POR_CONSULTA", validFrom: "2026-08", faixas: [{ minQty: 1, maxQty: null, unitCents: 85 }] },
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
   * ⚠️ A TRAVA DO B290 — o defeito que o evaluator achou, e que é o IRMÃO do
   * selo duplo que o dono viu na tela.
   *
   * Eu consertei `regraVigenteEm` para percorrer a cadeia de correções e deixei
   * ESTA função na consulta ingênua (`orderBy validFrom desc` + `take: 1`).
   * Como correção e corrigida dividem o mesmo `validFrom` por construção da
   * D70, o desempate virava o que o Postgres devolvesse — nada promete qual das
   * duas vem primeiro.
   *
   * Medido: com agosto corrigido de 85¢ para 120¢, a tela de custos mostrava
   * R$ 1,20 e o Início devolvia 85. Duas telas do mesmo número discordando —
   * exatamente o que a "fonte única" existe para não ter, no caminho que decide
   * margem e repasse.
   */
  it("a CORREÇÃO ganha da regra corrigida — a cadeia chega aqui (B290)", async () => {
    h.regras = [
      {
        id: "orig",
        corrigeId: null,
        key: "IA_POR_CONSULTA",
        validFrom: "2026-08",
        faixas: [{ minQty: 1, maxQty: null, unitCents: 85 }],
      },
      {
        id: "corr",
        corrigeId: "orig",
        key: "IA_POR_CONSULTA",
        validFrom: "2026-08",
        faixas: [{ minQty: 1, maxQty: null, unitCents: 120 }],
      },
    ];

    const r = await custoDeConsultaNoPeriodo("2026-08");

    expect(r.centavos).toBe(120);
    expect(r.daEnv).toBe(false);
  });

  /**
   * A ordem em que o banco devolve não pode decidir o preço. Este é o teste que
   * a versão anterior passava por SORTE — com `take: 1`, bastava o Postgres
   * devolver a corrigida primeiro para o número virar 85.
   */
  it("e a ordem de retorno do banco não muda o resultado", async () => {
    const orig = {
      id: "orig",
      corrigeId: null,
      key: "IA_POR_CONSULTA",
      validFrom: "2026-08",
      faixas: [{ minQty: 1, maxQty: null, unitCents: 85 }],
    };
    const corr = {
      id: "corr",
      corrigeId: "orig",
      key: "IA_POR_CONSULTA",
      validFrom: "2026-08",
      faixas: [{ minQty: 1, maxQty: null, unitCents: 120 }],
    };

    h.regras = [orig, corr];
    expect((await custoDeConsultaNoPeriodo("2026-08")).centavos).toBe(120);

    h.regras = [corr, orig];
    expect((await custoDeConsultaNoPeriodo("2026-08")).centavos).toBe(120);
  });

  /**
   * A regra de OUTRA chave não pode servir de custo de consulta. Parece óbvio
   * até alguém esquecer o `where` — e aí a assinatura digital vira o preço da
   * IA sem nada quebrar.
   */
  it("a regra da assinatura digital NÃO responde pela IA", async () => {
    h.regras = [
      { id: "r7", corrigeId: null, key: "ASSINATURA_DIGITAL", validFrom: "2026-01", faixas: [{ minQty: 1, maxQty: null, unitCents: 33 }] },
    ];

    const r = await custoDeConsultaNoPeriodo("2026-08");

    expect(r.centavos).toBe(85);
    expect(r.daEnv).toBe(true);
  });
});
