import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ✅ TRAVA — A BORDA DO PAINEL DE IA: PORTÃO, TRILHA E PERÍODO (sprint 7, 7.1).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ "SEM AUDITORIA, SEM DADO" É INVARIANTE 8, E É A LEITURA MAIS AMPLA DO
 * PAINEL QUE ESTÁ EM JOGO AQUI
 *
 * `readPainelDeIa` atravessa **todas as clínicas** — papel com BYPASSRLS, fora
 * da RLS, somando o consumo da base inteira. Se alguma leitura tinha de deixar
 * rastro, é ela: saber QUEM foi olhar o consumo de todo mundo, e quando, é a
 * primeira coisa que uma investigação de acesso pergunta.
 *
 * ⚠️ E o `AC-7.1.7` é literal (*"`recordAdminAudit` grava a leitura; sem
 * auditoria, sem dado"*). O precedente desta base diz que critério assim
 * atravessa duas avaliações sustentado por LEITURA DE CÓDIGO: foi o que
 * aconteceu com a linha do tempo no sprint 10, e a mutação
 * `if (…) await recordAdminAudit(…)` sobreviveu com 972 testes verdes.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A SEGUNDA COISA QUE ESTE ARQUIVO PROVA, e ela não é sobre auditoria
 *
 * O período vem da URL. `2026-13` NÃO pode virar janeiro de 2027 — é a classe de
 * defeito com lastro de REINCIDÊNCIA no `AGENTS.md` (B381 no
 * `ai-usage-report.mts`, corrigida, e o mesmo mecanismo renascido um dia depois
 * no catálogo de ferramentas do assistente). Aqui o `PeriodoSchema` recusa e a
 * tela cai no mês corrente, em vez de somar um mês que não existe.
 *
 * ⚠️ Todos os dublês são de MÓDULO. Nada aqui toca Prisma.
 */

const h = vi.hoisted(() => ({
  /** Ordem real das operações — é ela que prova o fail-closed. */
  log: [] as string[],
  /** Com que período a camada de dados foi chamada. */
  periodos: [] as string[],
  trilha: [] as { action: string; metadata?: unknown }[],
  falhaDaAuditoria: null as Error | null,
  falhaDaLeitura: null as Error | null,
  observabilidade: [] as string[],
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/admin-context", () => ({
  requireAdminContext: async () => {
    h.log.push("portao");
    return { adminUserId: "adm_1", adminUser: { id: "adm_1", email: "op@zyma.app" } };
  },
}));

vi.mock("@/lib/observability", () => ({
  capturarFalha: async (msg: string) => {
    h.observabilidade.push(msg);
  },
  log: { ia: { warn: () => {}, info: () => {}, error: () => {} } },
}));

/*
 * ⚠️ A CAMADA DE DADOS É DUBLADA NO NÍVEL EM QUE A AUDITORIA MORA.
 *
 * `readPainelDeIa` chama `recordAdminAudit` ANTES da consulta, e é essa ORDEM
 * que o invariante 8 exige. O dublê reproduz a ordem em vez de fingi-la: ele
 * empurra "auditoria" no log e só então "leitura", e a falha da primeira impede
 * a segunda — que é exatamente o que o código de produção faz.
 *
 * ⚠️ Isto cobre a FIAÇÃO da borda (a action chama a camada certa, com o período
 * certo, e propaga a falha). Que a função de produção realmente chame o
 * `recordAdminAudit` na ordem certa é conferido pelo caso do fim do arquivo,
 * que lê o FONTE — e o docblock dele declara o limite dessa forma de prova.
 */
vi.mock("@/lib/business-data-access", () => ({
  readPainelDeIa: async (input: { adminUserId: string; periodo: string }) => {
    h.log.push("auditoria");
    h.trilha.push({ action: "ai_spend.viewed", metadata: { period: input.periodo } });
    if (h.falhaDaAuditoria) throw h.falhaDaAuditoria;
    h.log.push("leitura");
    h.periodos.push(input.periodo);
    if (h.falhaDaLeitura) throw h.falhaDaLeitura;
    return {
      periodo: input.periodo,
      total: {
        chave: "total",
        chamadas: 0,
        chamadasSemPreco: 0,
        custoMicros: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheWriteTokens: 0,
        cacheReadTokens: 0,
        thinkingTokens: 0,
      },
      porKind: [],
      porModelo: [],
    };
  },
  readPrecosDeIa: async () => {
    h.log.push("precos");
    return [];
  },
  criarPrecoDeIa: async () => ({ id: "prc_1" }),
  PrecoDeIaJaExisteError: class extends Error {},
}));

vi.mock("@/lib/ptax", () => ({
  buscarCotacaoPtax: async () => ({ ok: false, motivo: "indisponivel" }),
}));

const { getPainelDeIa } = await import("@/lib/actions/ai");

beforeEach(() => {
  h.log.length = 0;
  h.periodos.length = 0;
  h.trilha.length = 0;
  h.observabilidade.length = 0;
  h.falhaDaAuditoria = null;
  h.falhaDaLeitura = null;
});

describe("a borda do painel de custo de IA", () => {
  it("a leitura é auditada, e a trilha leva o período @spec:AC-7.1.7", async () => {
    const r = await getPainelDeIa("2026-08");

    expect(r.ok).toBe(true);
    expect(h.trilha).toHaveLength(1);
    expect(h.trilha[0]!.action).toBe("ai_spend.viewed");
    expect(h.trilha[0]!.metadata).toEqual({ period: "2026-08" });
  });

  /**
   * ☠️ O FAIL-CLOSED, e ele é o caso que o critério nomeia com todas as letras.
   *
   * A auditoria falhando não pode virar "leu e não registrou": a exceção sobe e
   * a action devolve erro. Um `try/catch` silencioso em volta do
   * `recordAdminAudit` quebraria justamente a garantia que a tabela existe para
   * dar — e é uma mudança de uma linha, que passa despercebida numa revisão.
   */
  it("🔴 auditoria falhando NÃO devolve dado @spec:AC-7.1.7", async () => {
    h.falhaDaAuditoria = new Error("AdminAuditLog indisponível");

    const r = await getPainelDeIa("2026-08");

    expect(r.ok).toBe(false);
    // A ordem prova que a leitura nem chegou a acontecer.
    expect(h.log).toEqual(["portao", "auditoria"]);
    expect(h.periodos).toEqual([]);
    expect(h.observabilidade).toHaveLength(1);
  });

  it("a auditoria vem ANTES da leitura, não depois @spec:AC-7.1.7", async () => {
    await getPainelDeIa("2026-08");
    expect(h.log).toEqual(["portao", "auditoria", "leitura", "precos"]);
  });

  /**
   * 🔴 A classe da B381, com lastro de REINCIDÊNCIA no `AGENTS.md`.
   *
   * `\d{2}` aceita `13` e o `Date` rola em SILÊNCIO para o ano seguinte. Não
   * vira erro: vira resposta errada com cara de certa, que é a pior classe deste
   * produto — quem digitou sabe que digitou, quem RECEBE um número acredita.
   */
  it("🔴 período inválido cai no mês corrente, e nunca vira outro mês @spec:AC-7.1.1", async () => {
    for (const lixo of ["2026-13", "2026-99", "0050-03", "agosto", "", null, 42]) {
      h.periodos.length = 0;
      const r = await getPainelDeIa(lixo);

      expect(r.ok).toBe(true);
      expect(h.periodos).toHaveLength(1);
      // Cai no corrente — e o corrente casa com a forma, o que exclui "2026-13".
      expect(h.periodos[0]).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/);
      expect(h.periodos[0]).not.toBe(lixo);
    }
  });

  it("período válido é respeitado como veio @spec:AC-7.1.1", async () => {
    await getPainelDeIa("2026-07");
    expect(h.periodos).toEqual(["2026-07"]);
  });

  it("falha de leitura vira erro brando, não exceção @spec:AC-7.1.1", async () => {
    h.falhaDaLeitura = new Error("banco fora");
    const r = await getPainelDeIa("2026-08");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("internal");
  });
});

/**
 * ⚠️ A PROVA POR FONTE, E O LIMITE DELA — declarado, como o `AGENTS.md` exige.
 *
 * Os casos acima provam a BORDA com a camada de dados dublada. O que eles não
 * alcançam é se a função de produção `readPainelDeIa` de fato chama
 * `recordAdminAudit` — o dublê a substituiu inteira.
 *
 * ☠️ Esta é a forma que o repositório já pagou: "asserção verdadeira sobre o
 * objeto errado". Então a conferência abaixo lê o FONTE e é honesta sobre o que
 * isso vale: ela detecta a REMOÇÃO da chamada, e não garante comportamento —
 * trocar o `action` por outra literal, ou movê-la para depois da consulta,
 * sobrevive a ela.
 *
 * ⛔ Quem for fortalecer isto NÃO deve endurecer a varredura: o caminho é um
 * caso `.db` que leia a `AdminAuditLog` depois de chamar a função de verdade.
 * Fica registrado como o próximo passo, não como dívida escondida.
 */
describe("a função de produção chama a auditoria (prova por fonte, com limite declarado)", () => {
  it("`readPainelDeIa` e `readPrecosDeIa` gravam `ai_spend.viewed` @spec:AC-7.1.7", async () => {
    const { existsSync, readFileSync } = await import("node:fs");
    /*
     * A raiz é procurada, e não derivada de `import.meta.url`: sob vitest ele
     * não é uma URL `file:` e `readFileSync` recusa com "The URL must be of
     * scheme file". Mesmo helper do `grants-dos-modulos-estreitos.test.ts`.
     */
    const raiz = [process.cwd(), `${process.cwd()}/../..`]
      .map((b) => b.replace(/\\/g, "/").replace(/\/$/, ""))
      .find((b) => existsSync(`${b}/apps/admin/lib/business-data-access.ts`))!;
    const fonte = readFileSync(`${raiz}/apps/admin/lib/business-data-access.ts`, "utf8");

    const bloco = fonte.slice(fonte.indexOf("export async function readPainelDeIa"));
    const doPainel = bloco.slice(0, bloco.indexOf("export async function consumoDeIaPorTenant"));
    expect(doPainel).toContain("recordAdminAudit");
    expect(doPainel).toContain('action: "ai_spend.viewed"');

    const precos = fonte.slice(fonte.indexOf("export async function readPrecosDeIa"));
    expect(precos.slice(0, 900)).toContain("recordAdminAudit");
  });
});
