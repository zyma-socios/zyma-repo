/**
 * Rate-limit das server actions do painel — janela deslizante sobre Upstash
 * Redis (REST, sem TCP), com fallback local só para dev/test.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE O PAINEL PRECISA DISSO, se toda action já exige sessão + 2FA
 *
 * A `api_spec` do sprint 3 lista `429` para `listSupportTickets` e para
 * `replyToTicket`, e não era capricho: server action é endpoint HTTP como
 * qualquer outro, e o MESMO fluxo de suporte do lado da clínica já tem três
 * limitadores (`apps/web/lib/actions/support.ts`). O painel nunca portou o
 * módulo — o gate `verificar-seguranca:full` chamou isso de regressão de padrão,
 * e está certo.
 *
 * O agravante é o custo por chamada: cada resposta dispara um e-mail pelo
 * Resend. Sem teto, um laço de UI ou uma sessão comprometida queima a cota de
 * e-mail da empresa E bombardeia a caixa de entrada da clínica — o dano sai da
 * fronteira do produto.
 *
 * ⚠️ A CHAVE É O ADMIN, NUNCA O IP. O painel tem três pessoas atrás,
 * possivelmente da mesma rede; por IP, uma delas trabalhando esgotaria o teto
 * das outras duas. `ctx.adminUserId` vem de `requireAdminContext()`, que é
 * fail-closed — não há caminho anônimo para limitar.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A DÍVIDA QUE ESTE ARQUIVO FECHA (2026-08-31)
 *
 * Até aqui o teto vivia num `Map` em memória — válido para UMA instância. Com
 * o admin em múltiplas instâncias serverless na Vercel, cada processo tinha o
 * seu próprio mapa: o teto real virava `max × instâncias`, folgado para três
 * operadores e insuficiente no dia em que não fosse (documentado desde a
 * cópia deste módulo a partir de `apps/web/lib/rate-limit.ts`, que TEM a
 * mesma dívida e continua com ela — fora do escopo desta troca).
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
 * FAIL-OPEN × FAIL-CLOSED, POR TIPO DE AÇÃO (não por call-site)
 *
 * Se o Upstash não responder (rede, timeout, erro 5xx do REST), a decisão
 * segue o padrão que o resto do repo já usa para dependência externa fora do
 * ar em caminho de dinheiro/escrita vs. leitura degradável:
 *
 *   `kind: "write"` → FAIL-CLOSED (recusa). Escrita aqui é dinheiro real
 *   (cupom, lançamento financeiro, repasse, suspensão) ou e-mail para fora
 *   (resposta de suporte). Permitir ilimitado durante uma instabilidade do
 *   Upstash seria reabrir exatamente o buraco que esta troca fecha — um
 *   500 do provedor de rate-limit não pode virar "sem rate-limit".
 *
 *   `kind: "read"` → FAIL-OPEN com log de aviso. Listagem/leitura sem o
 *   Upstash de pé é degradação aceitável — travar a tela inteira do painel
 *   porque o contador de teto caiu é pior que deixar passar por alguns
 *   minutos, com o aviso no log para alguém notar.
 *
 * O `kind` mora na PRÓPRIA constante do teto (abaixo), não no call-site: é o
 * mesmo padrão do resto deste arquivo — a decisão de risco fica perto do
 * número, documentada uma vez, sem repetir julgamento em cada action.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * FALLBACK LOCAL SÓ PARA DEV/TEST (sem envs do Upstash configuradas)
 *
 * `UPSTASH_REDIS_REST_URL`/`TOKEN` são OPCIONAIS fora de produção — cair num
 * Map em memória local é aceitável ali porque dev/test roda um processo só (a
 * dívida que este arquivo resolve é especificamente MULTI-instância). Em
 * produção as duas envs são OBRIGATÓRIAS no schema de boot (`lib/env.ts`): o
 * app não sobe sem rate-limit durável, dado que ele protege ação com dinheiro
 * real. Este módulo lê `process.env` DIRETO (não `getAdminEnv()`) para não
 * acoplar todo call-site de rate-limit à validação do app inteiro — ver o
 * porquê no docblock de `getRedisClient`.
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

  /*
   * Lê `process.env` DIRETO, sem passar por `getAdminEnv()`. A obrigatoriedade
   * em produção já é imposta pelo boot (`lib/env.ts`, chamado em
   * `instrumentation.ts`); se este módulo chamasse `getAdminEnv()` aqui,
   * qualquer teste que exercite uma action com rate-limit — e não seja SOBRE
   * env — passaria a exigir DATABASE_URL/ADMIN_BETTER_AUTH_SECRET/etc só para
   * cair no fallback local, acoplando este arquivo à validação do app inteiro.
   */
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  redisSingleton = url && token ? new Redis({ url, token }) : null;
  return redisSingleton;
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
        `[admin] rate-limit: Upstash indisponível — RECUSANDO por segurança (chave "${key}", ` +
          "escrita/dinheiro real). Ver política fail-closed no docblock de rate-limit.ts.",
        error,
      );
      return false;
    }
    console.warn(
      `[admin] rate-limit: Upstash indisponível — permitindo leitura sem teto (chave "${key}"). ` +
        "Degradação aceita por política fail-open; ver docblock de rate-limit.ts.",
      error,
    );
    return true;
  }
}

/**
 * Os tetos do suporte no painel — números diferentes dos do lado da clínica, e
 * de propósito.
 *
 * LEITURA é alta: navegar entre páginas, filtros e busca com debounce é uso
 * normal de quem passa a manhã na fila, e cada tecla que sobrevive ao debounce
 * é uma chamada. O piso existe só contra laço automatizado.
 *
 * ESCRITA é mais apertada que a do usuário (20 em 5 min) porque cada resposta
 * do painel manda um e-mail para FORA. Trinta em cinco minutos é mais do que
 * qualquer humano digita e ainda assim é um teto que uma automação estoura.
 *
 * MUDANÇA DE ESTADO/ATRIBUIÇÃO fica no meio: são cliques, não digitação, e
 * arrastar um seletor por engano não pode travar a tela.
 */
export const ADMIN_SUPPORT_LIST_LIMIT = { max: 180, windowMs: 60_000, kind: "read" } as const;
export const ADMIN_SUPPORT_REPLY_LIMIT = {
  max: 30,
  windowMs: 5 * 60_000,
  kind: "write",
} as const;
export const ADMIN_SUPPORT_MUTATE_LIMIT = { max: 60, windowMs: 60_000, kind: "write" } as const;

/**
 * Os tetos dos CUPONS (Sprint 4). Números próprios, e mais apertados que os do
 * suporte em todas as três linhas — porque aqui cada chamada sai do produto.
 *
 * LEITURA (120/min) é folgada para um humano e menor que a do suporte (180) por
 * um motivo que não tem a ver com o painel: cada listagem é uma request na conta
 * Stripe INTEIRA, e a cota de API é compartilhada com o checkout dos clientes.
 * Um laço de UI aqui não degrada só a tela de cupons — degrada quem está
 * pagando. Somado ao backoff em leitura (`stripe-admin.ts`), um teto alto
 * multiplicaria o problema em vez de conter.
 *
 * ESCRITA (10 em 5 min) é o teto mais apertado do painel, e de longe. Criar
 * cupom não é digitação, é decisão comercial: dez em cinco minutos já é mais do
 * que qualquer sessão honesta de trabalho produz. E o custo de errar não é uma
 * linha a mais numa tabela — é desconto ativo em cobrança real, que continua
 * valendo para quem resgatar antes de alguém perceber.
 *
 * ⚠️ SÃO DOIS BALDES DE 10, NÃO UM DE 10 COMPARTILHADO. Esta constante é o VALOR
 * do teto; o balde é a CHAVE, e a chave é `cupom:${acao}:${adminUserId}`
 * (`lib/actions/coupons.ts:81`). Logo `criar` e `desativar` contam separado, e o
 * teto real de escrita por admin é 20 operações em 5 minutos.
 *
 * É deliberado — quem acabou de criar dez cupons e percebeu o erro precisa
 * conseguir desativar os dez, e um balde único faria o limitador travar
 * justamente a correção. Está escrito aqui porque a redação anterior ("vale para
 * criar E para desativar") se lia como balde único, e quem dimensionar o
 * limitador pelo docblock erraria o número pela metade. Unificar os baldes um
 * dia é decisão, não conserto: `cupons-sabotagem.test.ts` trava o comportamento
 * atual para que a mudança não passe em silêncio.
 *
 * RECONCILIAÇÃO (12/min) é a leitura mais CARA que o painel tem: uma chamada
 * varre até 500 promotion codes no Stripe (5 páginas de 100, por lado) e ainda
 * lê a `AdminAuditLog`. Doze por minuto é um teto que um humano abrindo a tela e
 * clicando "atualizar" nunca encosta, e que impede que a tela de planos vire um
 * varredor da conta Stripe. É LEITURA (não altera cobrança) — fail-open se o
 * Upstash cair.
 */
/**
 * A leitura da ficha do cliente (B96).
 *
 * ⚠️ TETO NOMEADO ONDE NÃO HAVIA NENHUM. `getClientTimeline` é chamada em TODA
 * abertura de ficha, junto do detalhe, e cada página da linha do tempo é uma
 * leitura nova — recarregar a aba num laço (F5 preso, script) multiplicava
 * consultas paginadas e linhas de auditoria sem nada segurando.
 *
 * 240/min é folgado de propósito: o painel é de três sócios e a navegação
 * legítima entre páginas do histórico é rápida. O balde existe para o laço, não
 * para a pessoa.
 */
export const ADMIN_CLIENT_READ_LIMIT = { max: 240, windowMs: 60_000, kind: "read" } as const;

export const ADMIN_COUPON_LIST_LIMIT = { max: 120, windowMs: 60_000, kind: "read" } as const;
export const ADMIN_COUPON_WRITE_LIMIT = {
  max: 10,
  windowMs: 5 * 60_000,
  kind: "write",
} as const;
export const ADMIN_COUPON_RECONCILE_LIMIT = { max: 12, windowMs: 60_000, kind: "read" } as const;

/**
 * A frase do 429. Uma só, e no plural do ato — quem bate no teto num painel
 * interno não precisa saber qual dos limitadores foi, precisa saber que é
 * temporário e que nada se perdeu.
 */
export const ADMIN_RATE_LIMIT_MSG =
  "Muitas ações seguidas. Espere alguns instantes e tente de novo.";
