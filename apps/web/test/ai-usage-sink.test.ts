import { beforeEach, describe, expect, it, vi } from "vitest";
import { reportarConsumo } from "@repo/core";
import type { NovoConsumoDeIa } from "@repo/contracts";

/**
 * ✅ A GRAVAÇÃO do consumo de IA (feature 2.3) — `apps/web/lib/ai-usage.ts`.
 *
 * O que se prova aqui é a BORDA: que a linha entra no tenant certo, com os
 * campos certos, e que o que não pode ser gravado falha alto em vez de virar
 * linha errada. A aritmética não é reexercitada — ela é pura, mora em
 * `@repo/contracts` e tem os testes dela.
 *
 * ☠️ As mutações que este arquivo reprova:
 *  • escrever fora do `withTenant` (a RLS recusaria em produção e o teste aqui
 *    perde o tenant);
 *  • aceitar consumo sem `tenantId` — a linha seria recusada pela policy e a
 *    causa apareceria como um erro de Postgres sem dono;
 *  • ler `AiModelPrice` sem filtrar por `provider`+`model` (varredura por chamada
 *    de IA, e o índice existe justamente para isso).
 */

const h = vi.hoisted(() => ({
  tenants: [] as string[],
  criados: [] as Record<string, unknown>[],
  consultasDePreco: [] as unknown[],
  falhaAoCriar: null as Error | null,
}));

vi.mock("server-only", () => ({}));

vi.mock("@repo/db", () => ({
  withTenant: async (tenantId: string, fn: (tx: unknown) => Promise<unknown>) => {
    h.tenants.push(tenantId);
    return fn({
      aiCallUsage: {
        create: async (args: { data: Record<string, unknown> }) => {
          if (h.falhaAoCriar) throw h.falhaAoCriar;
          h.criados.push(args.data);
          return { id: `uso-${h.criados.length}` };
        },
      },
    });
  },
  prisma: {
    aiModelPrice: {
      findMany: async (args: unknown) => {
        h.consultasDePreco.push(args);
        return [];
      },
    },
  },
}));

const { contextoDeConsumo, precosVigentes, prismaUsageSink } = await import("@/lib/ai-usage");

function consumo(over: Partial<NovoConsumoDeIa> = {}): NovoConsumoDeIa {
  return {
    tenantId: "tenant-1",
    kind: "scribe",
    provider: "gemini",
    model: "gemini-2.0-flash",
    refId: "draft-1",
    inputTokens: 1_000,
    outputTokens: 200,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    thinkingTokens: 0,
    costMicros: 2_700,
    priceRuleId: "price-1",
    period: "2026-08",
    ...over,
  };
}

beforeEach(() => {
  h.tenants.length = 0;
  h.criados.length = 0;
  h.consultasDePreco.length = 0;
  h.falhaAoCriar = null;
});

describe("prismaUsageSink", () => {
  it("@spec:AC-2.3.1 grava a linha DENTRO do tenant, com todos os campos", async () => {
    await prismaUsageSink.record(consumo());

    expect(h.tenants).toEqual(["tenant-1"]);
    expect(h.criados[0]).toEqual({
      tenantId: "tenant-1",
      kind: "scribe",
      provider: "gemini",
      model: "gemini-2.0-flash",
      refId: "draft-1",
      inputTokens: 1_000,
      outputTokens: 200,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      /* B388: a coluna existe e o sink a repassa. Se ela sumisse do `create`,
         a linha nasceria com o `DEFAULT 0` do banco — silenciosamente, porque
         nada lança e o custo continua certo. Este `toEqual` é o que impede. */
      thinkingTokens: 0,
      costMicros: 2_700,
      priceRuleId: "price-1",
      period: "2026-08",
    });
  });

  it("@spec:AC-2.3.1 consumo sem tenantId é RECUSADO — a RLS não deixaria gravar mesmo", async () => {
    await expect(prismaUsageSink.record(consumo({ tenantId: null }))).rejects.toThrow(
      /tenantId/,
    );
    expect(h.criados).toHaveLength(0);
  });

  it("@spec:AC-2.3.1 número impossível é barrado pelo schema, não gravado", async () => {
    // `NaN` como custo não dá erro em lugar nenhum: só faz o total do mês sumir.
    await expect(
      prismaUsageSink.record(consumo({ costMicros: Number.NaN })),
    ).rejects.toThrow();
    expect(h.criados).toHaveLength(0);
  });

  it("@spec:AC-2.3.3 falha da gravação NÃO sobe — quem engole é o reportarConsumo do core", async () => {
    h.falhaAoCriar = new Error("banco fora do ar");
    const visto: unknown[] = [];

    await reportarConsumo(prismaUsageSink, consumo(), { onErro: (e) => visto.push(e) });

    expect(visto).toHaveLength(1);
  });

  it("@spec:AC-2.3.1 o preço é consultado filtrado por provider+model", async () => {
    await precosVigentes("gemini", "gemini-2.0-flash");

    expect(h.consultasDePreco[0]).toMatchObject({
      where: { provider: "gemini", model: "gemini-2.0-flash" },
    });
  });

  it("@spec:AC-2.3.1 o contexto de consumo leva kind, refId e o sink de produção", () => {
    const ctx = contextoDeConsumo({ kind: "ai_import", tenantId: "t9", refId: "imp-3" });

    expect(ctx).toMatchObject({ kind: "ai_import", tenantId: "t9", refId: "imp-3" });
    expect(ctx.sink).toBe(prismaUsageSink);
    expect(typeof ctx.precos).toBe("function");
  });
});
