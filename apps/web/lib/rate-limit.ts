/**
 * Rate-limit das server actions e rotas de API do dashboard — janela
 * deslizante sobre Upstash Redis (REST, sem TCP), com fallback local só
 * para dev/test.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A DÍVIDA QUE ESTE ARQUIVO FECHA (31/08/2026, B10)
 *
 * Até aqui o teto vivia num `Map` em memória — válido para UMA instância. A
 * Vercel roda N lambdas por trás do mesmo deploy: cada processo tinha o seu
 * próprio mapa, e o teto real virava `max × instâncias` (documentado, com a
 * dívida em aberto, em `AGENTS.md`, na D121 de `SPEC-ASSISTENTE-IA` e nos
 * docblocks de `signature.ts`, `clinical-export.ts` e
 * `app/api/assistant/stream/route.ts`). O mesmo módulo foi copiado para
 * `apps/admin/lib/rate-limit.ts` com a mesma dívida; a troca de lá
 * (`fix/admin-rate-limit-upstash`, 31/08/2026) é a IMPLEMENTAÇÃO DE
 * REFERÊNCIA deste arquivo — mesmo script Lua, mesmo fallback, mesma
 * política fail-open/fail-closed por `kind`. Este arquivo reaproveita o
 * desenho; a classificação por `kind` nos call-sites é NOVA aqui, porque o
 * risco de cada rota do web é diferente do risco de cada action do painel.
 *
 * A saída é Upstash Redis via REST (`@upstash/redis`): sem pool de conexão,
 * funciona em serverless/edge sem configuração extra, e tem free tier. O
 * contador agora vive num Redis compartilhado por TODAS as instâncias — duas
 * requisições em duas lambdas diferentes enxergam o MESMO balde.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE UM SCRIPT LUA (`EVAL`) EM VEZ DE `@upstash/ratelimit`
 *
 * A biblioteca oficial existe e foi considerada — mas ela embrulha o mesmo
 * script Lua atrás de uma API que não dá controle fino sobre o dublê de teste
 * (o algoritmo interno não é contrato público, e testar contra ele seria
 * testar a biblioteca alheia, não o nosso comportamento). Implementar o
 * sliding-window aqui, com um script PRÓPRIO, mantém:
 *   (a) a MESMA semântica do código anterior (log de timestamps por chave,
 *       filtrado pela janela) — só que atômico no lado do Redis;
 *   (b) um contrato de teste estável: o dublê da suíte implementa `eval()`
 *       reproduzindo em JS exatamente este script, e duas instâncias do
 *       cliente apontando para o MESMO Map (o "backing store" fake) provam a
 *       propriedade que esta troca existe para garantir.
 *
 * ATOMICIDADE IMPORTA: sem ela, duas requisições concorrentes em duas
 * lambdas fariam "ler contagem" e "incrementar" como dois passos separados —
 * exatamente a corrida que o Map em memória, de um jeito diferente, também
 * tinha por instância. O `EVAL` roda o script inteiro num único passo
 * server-side no Redis, sem essa janela.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * FAIL-OPEN × FAIL-CLOSED, POR TIPO DE ROTA (não por call-site)
 *
 * Se o Upstash não responder (rede, timeout, erro 5xx do REST), a decisão
 * segue o padrão que o admin já estabeleceu para dependência externa fora do
 * ar em caminho de dinheiro/segurança vs. leitura degradável:
 *
 *   `kind: "write"` → FAIL-CLOSED (recusa). Permitir ilimitado durante uma
 *   instabilidade do Upstash reabriria exatamente o buraco que esta troca
 *   fecha — um 500 do provedor de rate-limit não pode virar "sem rate-limit"
 *   numa rota que protege dinheiro (assinatura ICP-Brasil, custo de IA),
 *   segurança de conta (troca de senha/e-mail) ou PHI sem outra defesa
 *   (link público de documento clínico).
 *
 *   `kind: "read"` → FAIL-OPEN com log de aviso. Degradação aceitável em
 *   vez de travar a tela ou o endpoint por alguns minutos, com o aviso no
 *   log para alguém notar.
 *
 * O `kind` mora na CONSTANTE do teto (ou no literal do call-site), perto do
 * `max`/`windowMs` — nunca decidido de novo em cada chamada.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * FALLBACK LOCAL SÓ PARA DEV/TEST (sem envs do Upstash configuradas)
 *
 * `UPSTASH_REDIS_REST_URL`/`TOKEN` são OPCIONAIS fora de produção — cair num
 * Map em memória local é aceitável ali porque dev/test roda um processo só (a
 * dívida que este arquivo resolve é especificamente MULTI-instância).
 *
 * ⚠️ DIFERENÇA DELIBERADA DO ADMIN NESTE PONTO: o admin valida a
 * obrigatoriedade em produção num `lib/env.ts` central, chamado no boot por
 * `instrumentation.ts`. O `apps/web` não tem esse módulo — aqui cada arquivo
 * valida a própria env inline com `isProd` (ver `signature.ts`,
 * `billing.ts`, `entitlements.ts`, `scribe-services.ts`, `whatsapp.ts`).
 * Construir um `lib/env.ts` novo só para esta troca importaria uma
 * arquitetura que o resto do app não usa, para um problema que o padrão já
 * existente resolve: `getRedisClient()`, abaixo, LANÇA se
 * `NODE_ENV === "production"` e as envs não estiverem presentes — mesma
 * forma de `buildSignature()` recusando produção sem adapter explícito.
 * Continua sendo verdade que "o app não sobe sem rate-limit durável em
 * produção para rota com dinheiro real": a diferença é que aqui o boot falha
 * no primeiro uso (primeira sessão, primeiro POST), não antes de aceitar
 * qualquer request — suficiente para o mesmo tipo de app que já aceita essa
 * forma em outros módulos.
 *
 * Este módulo lê `process.env` DIRETO — não há `getWebEnv()` equivalente
 * para acoplar.
 */

import { Redis } from "@upstash/redis";

type LimitKind = "read" | "write";

interface LimitConfig {
  max: number;
  windowMs: number;
  /** Decide fail-open (read) × fail-closed (write) quando o Redis não responde. */
  kind: LimitKind;
}

/* ── Backing store local (fallback dev/test, uma instância) ────────────────── */

const hits = new Map<string, number[]>();

function rateLimitInMemory(key: string, { max, windowMs }: LimitConfig): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    hits.set(key, list);
    return false;
  }
  list.push(now);
  hits.set(key, list);
  // Faxina ocasional para não crescer sem limite.
  if (hits.size > 5000) {
    for (const [k, v] of hits) {
      if (v.every((t) => now - t >= windowMs)) hits.delete(k);
    }
  }
  return true;
}

/* ── Backing store Redis (Upstash, compartilhado entre instâncias) ─────────── */

/**
 * Sliding-window log, atômico: remove os hits fora da janela, confere o teto e
 * só então registra o novo hit — tudo num único `EVAL`, para que duas
 * instâncias concorrentes nunca leiam a mesma contagem "antiga" e as duas
 * decidam "ainda cabe".
 *
 * `member` precisa ser único por hit (dois hits no mesmo milissegundo não
 * podem colidir e virar um só dentro do sorted set) — daí o sufixo aleatório.
 * `PEXPIRE` garante que uma chave parada (ninguém mais bate nela) não fica
 * viva no Redis para sempre.
 */
const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local max = tonumber(ARGV[3])
local member = ARGV[4]

redis.call("ZREMRANGEBYSCORE", key, 0, now - window)
local count = redis.call("ZCARD", key)
if count >= max then
  return 0
end
redis.call("ZADD", key, now, member)
redis.call("PEXPIRE", key, window)
return 1
`;

async function rateLimitRedis(
  redis: Redis,
  key: string,
  { max, windowMs }: LimitConfig,
): Promise<boolean> {
  const now = Date.now();
  const member = `${now}:${Math.random().toString(36).slice(2)}`;
  const allowed = await redis.eval<(string | number)[], number>(
    SLIDING_WINDOW_SCRIPT,
    [key],
    [now, windowMs, max, member],
  );
  return allowed === 1;
}

/* ── Seleção do backing store ────────────────────────────────────────────── */

/** `undefined` = ainda não resolvido; `null` = sem envs, fica no fallback local. */
let redisSingleton: Redis | null | undefined;

function getRedisClient(): Redis | null {
  if (redisSingleton !== undefined) return redisSingleton;

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (url && token) {
    redisSingleton = new Redis({ url, token });
    return redisSingleton;
  }

  // Produção deve ESCOLHER explicitamente (nunca cair em silêncio no Map de
  // uma instância só) — mesmo espírito de `buildSignature()` em
  // `lib/signature.ts` recusando produção sem adapter configurado.
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Rate-limit sem UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN em produção. " +
        "O teto por instância (Map em memória) não protege multi-lambda — configure o " +
        "Upstash antes do deploy (docs/ENVS-POR-APP.md).",
    );
  }

  redisSingleton = null;
  return null;
}

/**
 * Permite injetar um dublê do cliente Redis em teste, sem bater na rede real.
 * Só a suíte usa isto — nenhum call-site de produção chama.
 */
export function __setRedisClientForTest(client: Redis | null): void {
  redisSingleton = client;
}

export async function rateLimit(key: string, config: LimitConfig): Promise<boolean> {
  const redis = getRedisClient();
  if (!redis) {
    // Sem Upstash configurado — dev/test, processo único (ver docblock).
    return rateLimitInMemory(key, config);
  }

  try {
    return await rateLimitRedis(redis, key, config);
  } catch (error) {
    if (config.kind === "write") {
      console.error(
        `[web] rate-limit: Upstash indisponível — RECUSANDO por segurança (chave "${key}", ` +
          "escrita/dinheiro/segurança). Ver política fail-closed no docblock de rate-limit.ts.",
        error,
      );
      return false;
    }
    console.warn(
      `[web] rate-limit: Upstash indisponível — permitindo leitura sem teto (chave "${key}"). ` +
        "Degradação aceita por política fail-open; ver docblock de rate-limit.ts.",
      error,
    );
    return true;
  }
}
