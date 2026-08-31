// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Redis } from "@upstash/redis";
import { __setRedisClientForTest, rateLimit } from "@/lib/rate-limit";

/**
 * SABOTAGEM DO RATE-LIMIT — A TROCA DO MAP EM MEMÓRIA POR UPSTASH REDIS (B10,
 * 31/08/2026).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ESTE ARQUIVO PROVA, E POR QUE
 *
 * Espelha o bloco "SABOTAGEM 8" de `apps/admin/test/cupons-sabotagem.test.ts`
 * (a implementação de referência desta troca) — mesma técnica, mesmo
 * `rate-limit.ts` REAL sob teste, só o cliente Upstash é dublado via
 * `__setRedisClientForTest` (hook exportado só para teste). A rede nunca é
 * tocada; a lógica de decisão é a de produção.
 *
 * ⚠️ O DUBLÊ NÃO INTERPRETA O SCRIPT LUA. Ele reproduz em JS a MESMA
 * semântica do `SLIDING_WINDOW_SCRIPT` (filtra pela janela, confere o teto,
 * grava o hit) contra um `Map` compartilhado — é esse `Map` que faz o papel
 * do Redis: dois clientes fake DIFERENTES, apontando para o MESMO `Map`,
 * simulam duas instâncias serverless falando com o MESMO Upstash. É a
 * propriedade que esta troca existe para garantir — o `Map` antigo era um
 * por PROCESSO, e a Vercel roda N processos por trás do mesmo deploy.
 *
 * Um segundo bloco, mais abaixo, cobre uma decisão que NÃO existe no admin:
 * o `apps/web` não tem `lib/env.ts` central, então a obrigatoriedade da env
 * em produção mora dentro do próprio `getRedisClient()` — e por isso precisa
 * do MESMO padrão de `vi.stubEnv` + `vi.resetModules()` que
 * `assinatura-escolha-do-adapter.test.ts` já usa para `buildSignature()`.
 */

function criarUpstashFake(store: Map<string, { score: number; member: string }[]>): Redis {
  return {
    eval: async (_script: string, keys: string[], args: (string | number)[]) => {
      const key = keys[0]!;
      const [now, windowMs, max, member] = args as [number, number, number, string];
      const janela = (store.get(key) ?? []).filter((e) => now - e.score < windowMs);
      if (janela.length >= max) {
        store.set(key, janela);
        return 0;
      }
      janela.push({ score: now, member });
      store.set(key, janela);
      return 1;
    },
  } as unknown as Redis;
}

/** Um cliente cujo `eval` sempre rejeita — simula o Upstash fora do ar. */
function criarUpstashIndisponivel(): Redis {
  return {
    eval: async () => {
      throw new Error("connect ETIMEDOUT upstash-rest-endpoint");
    },
  } as unknown as Redis;
}

describe("SABOTAGEM — Upstash Redis: a dívida do Map por instância", () => {
  afterEach(() => {
    // Nunca deixar um cliente fake vazar para o teste seguinte (que pode
    // depender do fallback local — sem isto, um teste rodado DEPOIS deste
    // bloco herdaria o último cliente injetado aqui).
    __setRedisClientForTest(null);
  });

  it("⚠️ A PROPRIEDADE QUE ESTA TROCA EXISTE PARA GARANTIR: duas instâncias, MESMO balde", async () => {
    // O `Map` é o único estado compartilhado — representa o Redis único que
    // TODAS as lambdas na Vercel enxergariam, ao contrário do `Map` antigo
    // (um por processo).
    const backingStoreCompartilhado = new Map<string, { score: number; member: string }[]>();
    const instanciaLambdaA = criarUpstashFake(backingStoreCompartilhado);
    const instanciaLambdaB = criarUpstashFake(backingStoreCompartilhado);

    const chave = "senha:sab_upstash_duas_instancias";
    const teto = { max: 5, windowMs: 15 * 60_000, kind: "write" } as const;

    // As cinco primeiras passam pela "instância A".
    __setRedisClientForTest(instanciaLambdaA);
    for (let i = 0; i < 5; i++) {
      expect(await rateLimit(chave, teto)).toBe(true);
    }

    // A 6ª bate na "instância B" — um processo serverless DIFERENTE. Com o
    // Map antigo (um por processo) ela passaria, porque a instância B nunca
    // teria visto as cinco primeiras. Com o backing store compartilhado, ela
    // enxerga o MESMO balde e recusa — a dívida fechada.
    __setRedisClientForTest(instanciaLambdaB);
    expect(await rateLimit(chave, teto)).toBe(false);

    // E uma chave DIFERENTE, na mesma instância B, não é afetada — o
    // isolamento por chave sobrevive à troca de backing store.
    expect(await rateLimit("senha:sab_upstash_outra_chave", teto)).toBe(true);
  });

  it("ESCRITA: Upstash fora do ar → RECUSA (fail-closed) — dinheiro/segurança", async () => {
    __setRedisClientForTest(criarUpstashIndisponivel());

    const permitido = await rateLimit("senha:sab_upstash_fail_closed", {
      max: 5,
      windowMs: 15 * 60_000,
      kind: "write",
    });

    // Permitir ilimitado durante uma instabilidade do Upstash reabriria
    // exatamente o buraco que a troca por Redis existe para fechar — aqui é
    // literalmente o freio de força bruta na senha.
    expect(permitido).toBe(false);
  });

  it("LEITURA: Upstash fora do ar → PERMITE com aviso (fail-open) — degradação aceita", async () => {
    const avisoDeErro = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      __setRedisClientForTest(criarUpstashIndisponivel());

      const permitido = await rateLimit("suporte-listar:sab_upstash_fail_open", {
        max: 120,
        windowMs: 60_000,
        kind: "read",
      });

      // Travar a listagem de chamados porque o contador de teto caiu é pior
      // que deixar passar por alguns minutos, com aviso no log.
      expect(permitido).toBe(true);
      expect(avisoDeErro).toHaveBeenCalled();
    } finally {
      avisoDeErro.mockRestore();
    }
  });

  it("sem Upstash configurado (dev/test), cai no limitador local — nenhuma rede tocada", async () => {
    __setRedisClientForTest(null);

    const chave = "senha:sab_upstash_fallback_local";
    const teto = { max: 5, windowMs: 15 * 60_000, kind: "write" } as const;
    for (let i = 0; i < 5; i++) {
      expect(await rateLimit(chave, teto)).toBe(true);
    }
    expect(await rateLimit(chave, teto)).toBe(false);
  });
});

/**
 * PRODUÇÃO SEM AS ENVS DO UPSTASH — decisão que não existe no admin (lá é
 * `lib/env.ts` central; aqui é o próprio `getRedisClient()`), e por isso
 * precisa reimportar o módulo depois de mexer em `NODE_ENV`/envs, como
 * `assinatura-escolha-do-adapter.test.ts` já faz para `buildSignature()`.
 * `redisSingleton` é estado de MÓDULO resolvido na primeira chamada — sem
 * `vi.resetModules()`, o segundo caso herdaria a decisão do primeiro.
 */
describe("produção sem UPSTASH_REDIS_REST_URL/TOKEN", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function carregar() {
    vi.resetModules();
    return import("@/lib/rate-limit");
  }

  it("🔴 NODE_ENV=production sem as duas envs LANÇA no primeiro uso — nunca cai em Map silencioso", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", undefined);
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);

    const { rateLimit: rateLimitFresco } = await carregar();

    await expect(
      rateLimitFresco("senha:sab_prod_sem_env", { max: 5, windowMs: 60_000, kind: "write" }),
    ).rejects.toThrow(/UPSTASH_REDIS_REST_URL/);
  });

  it("produção com só METADE das envs também lança", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://exemplo.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);

    const { rateLimit: rateLimitFresco } = await carregar();

    await expect(
      rateLimitFresco("senha:sab_prod_metade_env", { max: 5, windowMs: 60_000, kind: "write" }),
    ).rejects.toThrow(/UPSTASH_REDIS_REST_URL/);
  });

  it("fora de produção, sem as envs, cai no fallback local sem lançar", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", undefined);
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);

    const { rateLimit: rateLimitFresco } = await carregar();

    await expect(
      rateLimitFresco("senha:sab_dev_sem_env", { max: 5, windowMs: 60_000, kind: "write" }),
    ).resolves.toBe(true);
  });
});
