import { describe, expect, it, vi } from "vitest";

/**
 * O ORÇAMENTO DE TEMPO da gravação do consumo (achado 🟡 F4 do gate
 * `testar-sistema:falhas` do sprint 2, fechado no sprint 4).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O QUE FOI MEDIDO, E POR QUE SÓ AGORA VIRA DEFEITO
 *
 * Com o banco travado, a gravação levou **8.295 ms**, e o timeout de 5 s do
 * Prisma NÃO a cortou — ele conta o tempo da query, não o da espera por uma
 * conexão do pool.
 *
 * No worker do scribe isso diluía: o job já demora minutos e ninguém está
 * olhando. Na rota de streaming do sprint 4 não dilui — `reportarChamadaDeIa`
 * roda a CADA iteração do laço (AC-4.2.3), dentro do turno, com o usuário
 * olhando o cursor piscar. Oito segundos por iteração, seis iterações: quase um
 * minuto de silêncio numa conversa.
 *
 * ⚠️ A medição importa; ela não importa MAIS que a conversa. O desenho é:
 * estourou o prazo, a linha é PERDIDA e a perda é alertável — nunca a conversa
 * é que espera.
 */

vi.mock("server-only", () => ({}));
vi.mock("@/lib/observability", () => ({
  log: { assistant: { info: () => {}, warn: () => {}, error: () => {} } },
}));

const h = vi.hoisted(() => ({ demoraMs: 0 }));

vi.mock("@repo/db", () => ({
  prisma: {},
  withTenant: async (_t: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      aiCallUsage: {
        create: async () =>
          new Promise((ok) => setTimeout(() => ok({ id: "x" }), h.demoraMs)),
      },
    }),
}));

const { prismaUsageSink, ORCAMENTO_DE_GRAVACAO_MS } = await import("@/lib/ai-usage");

/** Uma linha de consumo válida — a forma que o schema exige. */
const CONSUMO = {
  tenantId: "t1",
  kind: "assistant" as const,
  provider: "gemini" as const,
  model: "gemini-2.5-flash",
  refId: "msg-1",
  inputTokens: 100,
  outputTokens: 20,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
  thinkingTokens: 0,
  costMicros: 1234,
  priceRuleId: null,
  period: "2026-08",
};

describe("orçamento de tempo da gravação de consumo", () => {
  it("@spec:AC-4.2.3 gravação rápida passa normalmente", async () => {
    h.demoraMs = 1;
    await expect(prismaUsageSink.record(CONSUMO)).resolves.toBeUndefined();
  });

  it("☠️ banco travado NÃO segura a conversa — a gravação estoura o prazo", async () => {
    /*
     * O prazo é o mecanismo, e o teste o exercita pelo caminho real (uma
     * gravação que demora), não plantando o erro pronto.
     *
     * ⚠️ Fake timers de propósito: esperar 2 s de verdade faria esta suíte
     * pagar o preço que o produto deixou de pagar.
     */
    vi.useFakeTimers();
    try {
      h.demoraMs = 30_000; // banco travado
      const promessa = prismaUsageSink.record(CONSUMO);
      const capturada = promessa.catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(ORCAMENTO_DE_GRAVACAO_MS + 1);
      const erro = await capturada;

      expect(erro).toBeInstanceOf(Error);
      expect((erro as Error).message).toContain("passou de");
    } finally {
      vi.useRealTimers();
    }
  });

  it("o prazo é EXPLÍCITO e finito — e o número não entra na asserção", async () => {
    /*
     * A trava é do MECANISMO: existe um orçamento declarado e ele é finito.
     * Fixar o número aqui faria a próxima calibragem (2 s → 1,5 s) reprovar um
     * teste que não tem opinião sobre o valor — foi assim que o
     * `ASR_TIMEOUT_SECONDS` mudou de 150 para 90 sem uma linha de teste tocada.
     */
    expect(Number.isFinite(ORCAMENTO_DE_GRAVACAO_MS)).toBe(true);
    expect(ORCAMENTO_DE_GRAVACAO_MS).toBeGreaterThan(0);
  });

  it("☠️ estourar o prazo REJEITA — é o que torna a perda alertável", async () => {
    /*
     * A parte que quase passa batido: engolir o estouro aqui em silêncio faria
     * o total do mês ficar menor que a fatura sem ninguém saber. Rejeitando,
     * `reportarConsumo` captura e chama `contarPerda("linha_nao_gravada", …)`,
     * que emite um `log.error` com nome de evento estável.
     *
     * Este caso trava o CONTRATO (rejeita), não o efeito — o efeito é do core e
     * tem teste lá.
     */
    vi.useFakeTimers();
    try {
      h.demoraMs = 30_000;
      const promessa = prismaUsageSink.record(CONSUMO);
      let rejeitou = false;
      const capturada = promessa.catch(() => {
        rejeitou = true;
      });
      await vi.advanceTimersByTimeAsync(ORCAMENTO_DE_GRAVACAO_MS + 1);
      await capturada;
      expect(rejeitou).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
