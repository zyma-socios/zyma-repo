import "server-only";
import Stripe from "stripe";
import {
  COUPON_PAGE_SIZE,
  PLANS,
  type AdminCouponRow,
  type BillingInterval,
  type CouponDiscountView,
  type CouponDurationView,
  type OrphanCouponRow,
  type PlanId,
  type StripeKeyMode,
} from "@repo/contracts";
import { getAdminEnv } from "./env";

/**
 * Cliente Stripe do Admin com a RESTRICTED KEY própria (D8, Feature 6.2).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ESTE ARQUIVO É — E O QUE NÃO É
 *
 * É a ÚNICA porta do Admin para o Stripe. Não toca `@repo/db` (o guard
 * `check-admin-access.mjs` falharia): banco é assunto de `business-data-access.ts`.
 * A action (`lib/actions/plans.ts`) orquestra: primeiro AQUI (criar Price),
 * depois lá (gravar a cópia). A ordem é o coração do tudo-ou-nada da US7.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * CREDENCIAL (D8)
 *
 * Lê `STRIPE_ADMIN_RESTRICTED_KEY` — NUNCA a `STRIPE_SECRET_KEY` completa do web.
 * Em produção essa key é least-privilege (só Prices/Products/Subscription
 * Schedules). Em dev ela aponta, por decisão do founder, para a `sk_test_` do
 * web como stand-in — MODO TEST sempre. A least-privilege real é condição de
 * produção (docs/specs/SEGURANCA-ADMIN.md, seção Sprint 6), mesma lógica do
 * banco (owner em dev → role escopada em prod).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE `maxNetworkRetries: 0`
 *
 * Criar Price NÃO é idempotente por natureza: cada POST /v1/prices gera um Price
 * NOVO. Se o SDK reenviasse sozinho após um timeout de rede, poderíamos acabar
 * com DOIS Prices para a mesma edição — cobrança fantasma. A idempotência aqui é
 * EXPLÍCITA, via `idempotencyKey` determinística por operação (a action compõe),
 * não via retry automático. Por isso `maxNetworkRetries: 0` no cliente inteiro:
 * uma falha de rede vira erro tratado (→ 502, banco intocado), nunca uma segunda
 * tentativa às cegas. `timeout` explícito pelo mesmo motivo — pendurar numa
 * request travada seria pior que falhar rápido e não gravar nada.
 */

/** apiVersion FIXA (a default do SDK 22.x): pin explícito evita que um bump de
 *  dependência mude o shape das respostas do billing sem revisão. */
const STRIPE_API_VERSION = "2026-06-24.dahlia";

/** Teto de espera por chamada. Criar um Price é rápido; 20s é ceilling de
 *  sanidade — passar disso é rede ruim, e falhar rápido mantém o banco intocado. */
const STRIPE_TIMEOUT_MS = 20_000;

/**
 * Classificação da falha do Stripe, por CÓDIGO — nunca pela mensagem da API.
 *
 * A `api_spec` do sprint 4 exige status diferentes para situações que o SDK
 * entrega como a mesma classe de exceção: 429 no rate limit, 409 no duplicado,
 * 502 no resto. Sem esta classificação a action teria que ler `error.message`,
 * que é texto em inglês, mutável sem aviso e escrito para desenvolvedor —
 * amarrar comportamento a ele é amarrar o painel a uma string da Stripe.
 *
 *   - `rate_limit` ....... a API pediu para diminuir o ritmo (429). Nada falhou;
 *                          em LEITURA o backoff tenta de novo, em ESCRITA não.
 *   - `auth` ............. credencial inválida, expirada ou sem permissão. É a
 *                          que NÃO pode virar "erro genérico": uma restricted
 *                          key rotacionada derrubaria a tela de cupons em
 *                          silêncio, e ninguém liga "o Stripe está fora" a "a
 *                          chave venceu". Sai com alerta próprio no log.
 *   - `conflict` ......... o recurso já existe (código de cupom repetido).
 *   - `not_found` ........ o recurso não existe (ou não existe mais).
 *   - `invalid` .......... o Stripe recusou o parâmetro. Se chegou aqui, o Zod
 *                          deixou passar algo — é defeito NOSSO, e o log diz.
 *   - `idempotencia` ..... a MESMA chave de idempotência está em voo (ou já foi
 *                          usada com outro corpo). Ramo PRÓPRIO, e não um
 *                          "indisponível" a mais: o desfecho provável é que a
 *                          operação DEU CERTO — dois submits da mesma
 *                          confirmação, o primeiro ganhando a corrida. Dizer
 *                          "não foi possível criar" para quem acabou de criar
 *                          um cupom convida a pessoa a tentar de novo, que é a
 *                          única coisa que ela não deve fazer aqui.
 *   - `indisponivel` ..... rede, timeout, 5xx. É o caso do retry em leitura.
 *   - `desconhecido` ..... nada acima casou.
 */
export type StripeAdminErrorKind =
  | "rate_limit"
  | "auth"
  | "conflict"
  | "not_found"
  | "invalid"
  | "idempotencia"
  | "indisponivel"
  | "desconhecido";

/**
 * Falha ao falar com o Stripe (rede, timeout, credencial inválida/sem permissão,
 * parâmetro recusado). Erro TIPADO para a action traduzir em 502 sem vazar
 * detalhe do SDK ao cliente. `cause` preserva o erro original para o log.
 *
 * `kind` entrou no sprint 4 (cupons) e é OPCIONAL: os chamadores antigos
 * (`createPlanPrice`) continuam válidos sem ele e seguem virando 502.
 *
 * `parcial` carrega o que JÁ foi criado no Stripe quando a falha aconteceu no
 * meio de uma sequência de escritas — hoje, o `couponId` criado antes de o
 * promotion code falhar. Sem ele a action não teria o que registrar para a
 * reconciliação, e o cupom ficaria no Stripe sem ninguém saber.
 */
export class StripeAdminError extends Error {
  readonly kind: StripeAdminErrorKind;
  readonly parcial?: { couponId?: string };

  constructor(
    message: string,
    options?: { cause?: unknown; kind?: StripeAdminErrorKind; parcial?: { couponId?: string } },
  ) {
    super(message, options);
    this.name = "StripeAdminError";
    this.kind = options?.kind ?? "desconhecido";
    this.parcial = options?.parcial;
  }
}

/**
 * Lê a classificação de um erro do SDK sem `instanceof`.
 *
 * `instanceof Stripe.errors.*` depende de a exceção ter sido criada pela MESMA
 * instância do pacote que este módulo importa — o que num monorepo com pnpm não
 * é garantido (duas cópias de `stripe` sob `.pnpm` produzem duas hierarquias de
 * classe e o `instanceof` devolve `false` em silêncio). Ler os campos que o
 * `StripeError` publica (`rawType`, `type`, `code`, `statusCode`) funciona
 * independente de instância — e é o mesmo dado.
 *
 * A ordem importa: o `code` é mais específico que o `rawType`, então vem antes.
 */
function classificarErroStripe(error: unknown): StripeAdminErrorKind {
  if (typeof error !== "object" || error === null) return "desconhecido";
  const e = error as {
    rawType?: string;
    type?: string;
    code?: string;
    statusCode?: number;
  };

  /*
   * ☠️ B210 — 401/403 DECIDE PRIMEIRO, E ANTES ELE DECIDIA POR ÚLTIMO.
   *
   * A checagem morava dentro do `case "invalid_request_error"`, abaixo dos dois
   * `return` por `code` e ao lado dos ramos `api_error`/`idempotency_error`/
   * `rate_limit` — todos decidindo antes dela. Matriz executada: um 403 com
   * `code=resource_missing`, com `code=resource_already_exists`, com
   * `rawType=api_error` ou com `rawType=idempotency_error` voltava a sair
   * genérico; e nos ramos `api_error`/`rate_limit` ainda queimava o backoff de
   * leitura (três tentativas com jitter) antes de falhar por uma credencial que
   * não vai melhorar com espera.
   *
   * ⚠️ ISSO NÃO REABRE O B172, e a diferença importa: provado contra o SDK que a
   * API v1 não produz essas combinações num 403 (`generateV1Error` despacha só
   * por `statusCode`, e a recusa de chave restrita vem como
   * `invalid_request_error` SEM `code`). É a mesma FORMA de armadilha do B172 —
   * checagem correta morando abaixo de um `return` anterior —, e é a forma que
   * esta base já viu no B42 e no B124.
   *
   * Nenhuma semântica nova: nenhum 401/403 legítimo deve ser classificado por
   * outro eixo. Estas são as duas coisas que este painel mais vai ver antes da
   * produção, e as duas funções que existem só para NOMEAR a permissão que falta
   * começam com `if (erro.kind !== "auth") return erro`.
   */
  if (e.statusCode === 401 || e.statusCode === 403) return "auth";

  if (e.code === "resource_already_exists") return "conflict";
  if (e.code === "resource_missing") return "not_found";

  switch (e.rawType) {
    case "rate_limit":
    case "rate_limit_error":
      return "rate_limit";
    case "authentication_error":
      return "auth";
    case "invalid_request_error":
      /*
       * ⚠️ O 403 DE PERMISSÃO CHEGA AQUI, E ESTE `case` JÁ O ENGOLIU UMA VEZ.
       *
       * Chave restrita SEM a permissão não produz `authentication_error`: o
       * Stripe responde `StripePermissionError`, com `rawType`
       * `invalid_request_error` e `statusCode` 403. Como este `case` devolvia
       * `"invalid"` para tudo que não fosse 404, o `return` acontecia ANTES das
       * checagens de `type === "StripePermissionError"` (l. abaixo) e de
       * `statusCode === 403` — elas eram inalcançáveis para o caminho que mais
       * importa.
       *
       * O estrago não era teórico: as duas funções que existem só para NOMEAR a
       * permissão que falta (`invoices.read` na leitura de fatura,
       * `subscriptions.write` na suspensão) começam com `if (erro.kind !==
       * "auth") return erro`. Classificado como `"invalid"`, o erro saía
       * genérico — e a promessa registrada no `AGENTS.md` de que a primeira
       * suspensão real diria qual campo do dashboard falta não se cumpria.
       *
       * 401 é chave ERRADA; 403 é chave certa com escopo de menos. São os dois
       * erros que este painel mais vai ver antes da produção, e o segundo é o
       * único que o código consegue explicar. Os dois status entram aqui porque
       * o 401 também chega com `rawType` de `invalid_request_error` em parte
       * das respostas. Achado por execução contra o SDK real (B172), por dois
       * caminhos independentes na mesma noite.
       *
       * O status é mais confiável que a ausência de `code` também no 404.
       */
      /* 401/403 já saiu no topo (B210) — aqui sobra o 404 e o resto. */
      return e.statusCode === 404 ? "not_found" : "invalid";
    case "idempotency_error":
      return "idempotencia";
    case "api_error":
      return "indisponivel";
    default:
      break;
  }

  // Sem `rawType`: erro de transporte (o SDK não chegou a receber corpo).
  if (e.type === "StripeConnectionError" || e.type === "StripeAPIError") return "indisponivel";
  if (e.type === "StripeAuthenticationError" || e.type === "StripePermissionError") return "auth";
  if (e.type === "StripeRateLimitError") return "rate_limit";
  if (typeof e.statusCode === "number") {
    if (e.statusCode === 401 || e.statusCode === 403) return "auth";
    if (e.statusCode === 404) return "not_found";
    if (e.statusCode === 409) return "conflict";
    if (e.statusCode === 429) return "rate_limit";
    if (e.statusCode >= 500) return "indisponivel";
  }
  return "desconhecido";
}

/** Embrulha qualquer erro do SDK num `StripeAdminError` já classificado. */
function comoErroDoAdmin(mensagem: string, error: unknown): StripeAdminError {
  if (error instanceof StripeAdminError) return error;
  return new StripeAdminError(mensagem, { cause: error, kind: classificarErroStripe(error) });
}

/**
 * O nome exato da permissão que falta, para os erros de escrita em assinatura.
 *
 * ⚠️ POR QUE ISTO EXISTE. A chave do painel é RESTRITA, e hoje ela não tem
 * `subscriptions.write` — as duas operações de suspensão são as primeiras a
 * precisarem dele. Isso significa que a feature funciona em teste e falha na
 * PRIMEIRA suspensão real, com um 403 cujo texto genérico ("falha ao pausar")
 * manda quem estiver de plantão investigar rede, id de assinatura e código —
 * qualquer coisa menos o campo de um formulário no dashboard do Stripe.
 *
 * Nomear a permissão no erro não conserta a configuração: é configuração, não
 * código. Mas transforma meia hora de investigação em uma frase, e é a única
 * parte que o código pode fazer.
 */
/**
 * O mesmo, para a LEITURA DE FATURAS (Sprint 9).
 *
 * A chave restrita do painel também não tem `invoices.read` hoje — é a segunda
 * permissão que falta, e ela chegou junto com a decisão de tirar a receita das
 * faturas pagas (D68). Sem nomear, o operador vê "falha ao ler faturas" e vai
 * investigar rede; com o nome, resolve num campo do dashboard.
 */
function comoErroDeLeituraDeFatura(mensagem: string, error: unknown): StripeAdminError {
  const erro = comoErroDoAdmin(mensagem, error);
  if (erro.kind !== "auth") return erro;
  return new StripeAdminError(
    `${mensagem} O Stripe recusou por PERMISSÃO: a chave restrita deste painel ` +
      "precisa de `invoices.read` (Dashboard → Developers → API keys → a chave " +
      "restrita → Invoices: Read). Nenhum lançamento foi criado.",
    { cause: error, kind: "auth" },
  );
}

function comoErroDeEscritaDeAssinatura(mensagem: string, error: unknown): StripeAdminError {
  const erro = comoErroDoAdmin(mensagem, error);
  if (erro.kind !== "auth") return erro;
  return new StripeAdminError(
    `${mensagem} O Stripe recusou por PERMISSÃO: a chave restrita deste painel ` +
      "precisa de `subscriptions.write` (Dashboard → Developers → API keys → a " +
      "chave restrita → Subscriptions: Write). Nada foi alterado.",
    { cause: error, kind: "auth" },
  );
}

/** Singleton por processo — o cliente Stripe é stateless e caro de recriar. */
let client: Stripe | null = null;

function getStripe(): Stripe {
  if (client) return client;
  const { STRIPE_ADMIN_RESTRICTED_KEY } = getAdminEnv();
  client = new Stripe(STRIPE_ADMIN_RESTRICTED_KEY, {
    apiVersion: STRIPE_API_VERSION,
    timeout: STRIPE_TIMEOUT_MS,
    maxNetworkRetries: 0,
  });
  return client;
}

/* ── Modo da chave (test × live) ──────────────────────────────────────────── */

/**
 * Deriva o modo do PREFIXO da chave. Função PURA, exportada de propósito.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE PURA E EXPORTADA, se `getStripeMode()` já faz o trabalho
 *
 * Porque o ramo `live` é INALCANÇÁVEL por env neste app: `lib/env.ts:52-62`
 * recusa o boot com `sk_live_`/`rk_live_` (finding Y1), então nenhum teste que
 * dependa do ambiente consegue produzir "live". Sem uma função que aceite a
 * chave como PARÂMETRO, a metade mais perigosa desta lógica ficaria sem
 * cobertura para sempre — e é justamente a metade que decide se o badge da tela
 * diz "dinheiro de verdade".
 *
 * ⚠️ Relaxar aquela recusa é decisão de D8 e pertence ao checklist de go-live.
 * Não é assunto deste módulo, e não deve ser feito para "testar o live".
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O DEFAULT É `live`, E ISSO NÃO É PESSIMISMO
 *
 * Uma chave que não casa com nenhum prefixo conhecido (formato novo da Stripe,
 * variável truncada, valor colado com aspas) precisa cair para algum lado. Os
 * dois erros não custam a mesma coisa: mostrar "test" numa conta live faz a
 * pessoa criar desconto de dinheiro real achando que é ensaio; mostrar "live"
 * numa conta test faz a pessoa conferir. Erra-se para o lado que faz conferir.
 */
export function stripeKeyMode(key: string): StripeKeyMode {
  const limpa = key.trim();
  if (limpa.startsWith("sk_test_") || limpa.startsWith("rk_test_")) return "test";
  return "live";
}

/**
 * Modo da chave configurada AGORA. É o `modo` que `listCoupons()` devolve e que
 * a tela exibe em destaque — criar cupom achando que é produção e não ser (ou o
 * contrário) é o erro caro que o badge existe para evitar.
 */
export function getStripeMode(): StripeKeyMode {
  return stripeKeyMode(getAdminEnv().STRIPE_ADMIN_RESTRICTED_KEY);
}

/** lookup_key estável de um [plano, intervalo] — a mesma fonte que o web usa
 *  no checkout (`PLANS[...].lookupKeys`). "month" → monthly, "year" → annual. */
export function lookupKeyFor(plan: PlanId, interval: BillingInterval): string {
  const keys = PLANS[plan].lookupKeys;
  return interval === "year" ? keys.annual : keys.monthly;
}

export interface CreatePlanPriceInput {
  plan: PlanId;
  interval: BillingInterval;
  /** Já validado (> 0, dentro da faixa de sanidade) pela action — 422 lá. */
  unitAmountCents: number;
  /**
   * lookup_key VERSIONADO e determinístico do Price novo (a action deriva do
   * MESMO material da idempotencyKey). NÃO é o estável — o estável fica no Price
   * ORIGINAL de propósito (ver o docblock: é como `createPlanPrice` resolve o
   * Product). É o que vai para `PlanPricing.lookupKey` (rastreabilidade).
   */
  versionedLookupKey: string;
  /** Idempotência EXPLÍCITA (a action compõe de plan+interval+valor+nonce). */
  idempotencyKey: string;
}

export interface CreatedPlanPrice {
  stripePriceId: string;
  /** O lookup_key VERSIONADO recém-criado (é este que a cópia local guarda). */
  lookupKey: string;
}

/**
 * Cria um Price NOVO no Stripe para um [plano, intervalo] (Feature 6.2).
 *
 * EDIÇÃO DE PREÇO É LIVE (o D9 fechou o staging). Desde o D9.2 o web resolve a
 * BASE de preço por `PlanPricing.stripePriceId` (não mais pelo lookup_key estável
 * no Stripe), então uma edição aqui VALE de verdade: cobra E exibe o preço novo
 * para assinaturas NOVAS; as ativas seguem grandfathered no Price antigo (D7). A
 * correção do sistema vem inteiramente de `PlanPricing.active` — não depende mais
 * de nenhum lookup_key ficar "preso" no Price antigo.
 *
 * SEM `transfer_lookup_key`, POR DECISÃO. O lookup_key ESTÁVEL
 * (`zyma_clinica_monthly_brl` etc.) FICA no Price ORIGINAL de propósito — não é
 * mais mecanismo de correção, mas continua sendo como ESTE método resolve o
 * Product (passo 1: lista o Price do estável → Product); mover o estável quebraria
 * essa resolução. O Price novo recebe um lookup_key VERSIONADO
 * (`<estável>_v_<digest>`) que serve de RASTREABILIDADE permanente no dashboard do
 * Stripe (qual edição gerou qual Price) e é o que vai para `PlanPricing.lookupKey`.
 *
 * Prices são IMUTÁVEIS no Stripe — mudar preço é sempre criar outro. Passos:
 *   1. resolve o Product pelo Price ATUAL do lookup_key ESTÁVEL (o web já os
 *      criou no setup, e o estável NÃO se move — segue no Price original, ATIVO);
 *      sem Price atual não há como saber o Product → erro.
 *   2. cria o Price novo com `unit_amount`/`currency:"brl"`/`recurring:{interval}`,
 *      no mesmo Product, com o `lookup_key` VERSIONADO (SEM transfer). O
 *      versionado é único entre Prices ativos (o digest garante) e determinístico
 *      por operação (retry da mesma operação = mesmo lookup_key → a chamada
 *      idempotente devolve o mesmo Price com o mesmo lookup_key).
 *   3. o Price antigo continua existindo E ATIVO no Stripe, com o lookup_key
 *      estável (grandfathering + resolução do Product); quem marca a NOSSA cópia
 *      como `active=false` é a camada de banco, não aqui.
 *
 * `{ idempotencyKey }` garante que um reenvio da MESMA operação devolva o MESMO
 * Price em vez de criar outro. Qualquer erro do SDK vira `StripeAdminError`
 * (→ 502 na action, banco intocado).
 */
export async function createPlanPrice(
  input: CreatePlanPriceInput,
): Promise<CreatedPlanPrice> {
  const { plan, interval, unitAmountCents, versionedLookupKey, idempotencyKey } = input;
  const stableLookupKey = lookupKeyFor(plan, interval);
  const stripe = getStripe();

  // 1) Product do plano, a partir do Price atual do lookup_key ESTÁVEL (que NÃO
  //    se move — segue no Price original; é assim que resolvemos o Product).
  let productId: string;
  try {
    const existing = await stripe.prices.list({ lookup_keys: [stableLookupKey], limit: 1 });
    const current = existing.data[0];
    if (!current) {
      throw new StripeAdminError(
        `Nenhum Price no Stripe com lookup_key "${stableLookupKey}". Rode o setup do Stripe (scripts/stripe-setup.mjs) antes de editar o preço deste plano.`,
      );
    }
    productId = typeof current.product === "string" ? current.product : current.product.id;
  } catch (error) {
    if (error instanceof StripeAdminError) throw error;
    throw new StripeAdminError(
      "Falha ao resolver o produto do plano no Stripe.",
      { cause: error },
    );
  }

  // 2) Price novo com o lookup_key VERSIONADO (sem transfer — o estável fica no
  //    original). O web passa a cobrar/exibir por PlanPricing.stripePriceId (D9).
  try {
    const price = await stripe.prices.create(
      {
        product: productId,
        unit_amount: unitAmountCents,
        currency: "brl",
        recurring: { interval },
        lookup_key: versionedLookupKey,
      },
      { idempotencyKey },
    );
    return { stripePriceId: price.id, lookupKey: versionedLookupKey };
  } catch (error) {
    throw new StripeAdminError("Falha ao criar o novo Price no Stripe.", {
      cause: error,
    });
  }
}

/* ══════════════════════════════════════════════════════════════════════════
 * CUPONS (Sprint 4, Feature 4.1) — D51: o Stripe é a ÚNICA fonte da verdade
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Não há tabela local de cupom. Não há migration, não há GRANT, não há cópia
 * para conferir. O que este bloco fala com o Stripe é o estado real do produto,
 * e o que ele deixa de fazer não fica registrado em lugar nenhum — daí o
 * metadata de origem, o log de reconciliação e a auditoria com payload inteiro
 * do lado da action.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * DUAS PEÇAS, NÃO UMA: Coupon × Promotion Code
 *
 * O `Coupon` é a REGRA de desconto (percentual/valor, duração, teto). O
 * `PromotionCode` é o CÓDIGO que o cliente digita, apontando para um Coupon. É
 * a distinção que sustenta o "desativar sem deletar":
 *
 *   • desativar o Promotion Code (`active: false`) fecha a porta de entrada —
 *     ninguém mais resgata, e quem já resgatou MANTÉM o desconto, porque o
 *     desconto dele já virou um `Discount` na assinatura;
 *   • deletar o Coupon mexeria na regra que as assinaturas vigentes apontam.
 *     Por isso `deleteStripeCoupon` NÃO EXISTE neste arquivo, e a ausência é
 *     deliberada: não dá para chamar por engano o que não foi escrito.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A FORMA POLIMÓRFICA DO PROMOTION CODE — SÓ ELA, SEM FALLBACK
 *
 * O vínculo código→cupom é `{ promotion: { type: "coupon", coupon: id } }`. O
 * `coupon` no topo do objeto (a forma antiga) foi removido no changelog de
 * 2025-09-30 e o SDK instalado (22.x) só tipa a forma nova —
 * `PromotionCodeCreateParams.promotion` é obrigatório.
 *
 * ⚠️ NÃO copie o `try/catch` de fallback de `scripts/stripe-setup.mjs:286-300`.
 * Aquele script fala REST cru SEM header de versão, então pega a versão DEFAULT
 * DA CONTA, que pode ser anterior ao changelog — por isso ele tenta a forma nova
 * e cai na antiga em `parameter_unknown`. Aqui a `apiVersion` é fixada em
 * `2026-06-24.dahlia`, POSTERIOR à mudança: a forma antiga é recusada sempre, e
 * um ramo de fallback seria código morto que nunca executa — do tipo que alguém,
 * daqui a um ano, "conserta" achando que é caminho vivo.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * RETRY: SÓ EM LEITURA. E o motivo é o mesmo `maxNetworkRetries: 0` do topo.
 *
 * Leitura é idempotente por natureza — repetir um `list` devolve a mesma coisa.
 * ESCRITA não: reenviar um `POST /v1/coupons` cria um SEGUNDO cupom. A
 * idempotência da escrita aqui é EXPLÍCITA, pela `idempotencyKey` determinística
 * que a action compõe, e não por tentar de novo às cegas.
 *
 * ⚠️ Quem for "uniformizar" isto envolvendo `createStripeCoupon` no
 * `comRetryDeLeitura` estará criando descontos duplicados em produção sob rede
 * ruim — exatamente o cenário que o teto de resgates não pega, porque cada cupom
 * duplicado traz o próprio teto.
 */

/** Tentativas de uma LEITURA (1 original + 2 repetições). */
const LEITURA_TENTATIVAS = 3;

/**
 * TETO da espera entre tentativas, em ms — exponencial e com JITTER.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE NÃO É MAIS UM PAR FIXO DE 300/1200
 *
 * O caso que quebra o backoff fixo é o `rate_limit`. Um 429 significa que a
 * conta INTEIRA está sendo estrangulada — a mesma conta em que o checkout do
 * cliente pagante compra. Repetir rápido e no mesmo compasso que todas as
 * outras requests em curso não "recupera" a leitura: soma pressão exatamente
 * onde ela já está doendo, e três operadores com a tela aberta batem no mesmo
 * milissegundo porque as esperas eram determinísticas.
 *
 * Exponencial resolve o ritmo; o jitter resolve a SINCRONIA. Sem ele, dois
 * clientes que falharam juntos repetem juntos para sempre — o efeito manada que
 * transforma um 429 passageiro numa fila que não drena.
 *
 * O jitter é COMPLETO (`random() * teto`, e não `teto ± 10%`): é a forma que
 * espalha de verdade, ao custo de a espera às vezes ser curta — aceitável
 * porque o teto já cresce a cada tentativa. Pior caso desta função: ~4s de
 * espera acumulada, com um humano olhando a tela e o `timeout` de 20s por
 * request como limite duro por trás.
 */
const LEITURA_BACKOFF_TETO_MS = [800, 3200] as const;

/**
 * Espera pseudoaleatória em `[0, teto)`. Isolada para ficar legível no perfil de
 * quem for medir, e para deixar explícito que `Math.random` aqui é jitter de
 * agendamento — não há nada criptográfico nesta decisão.
 */
function esperaComJitter(tetoMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * tetoMs)));
}

/**
 * Tamanho de página da VARREDURA — 100, o máximo que o Stripe aceita.
 *
 * ⚠️ NÃO é o `COUPON_PAGE_SIZE` (20), e a diferença é intencional. Aquele é
 * quanto CABE NA TELA numa listagem paginada por um humano; este é quanto cabe
 * numa REQUEST de uma varredura que ninguém lê item a item. Usar 20 aqui pagava
 * 25 requests pela mesma cobertura que 5 entregam — cinco vezes mais pressão no
 * rate limit de uma conta compartilhada com o checkout dos clientes, sem
 * examinar um cupom a mais.
 */
const RECONCILIACAO_PAGE_SIZE = 100;

/**
 * Teto de páginas de uma varredura (reconciliação).
 *
 * 5 páginas × `RECONCILIACAO_PAGE_SIZE` = 500 registros examinados por lado,
 * exatamente a cobertura que 25 páginas de 20 davam antes. O teto é EXPLÍCITO
 * porque paginação sem teto é laço infinito esperando um cursor bugado, e porque
 * cada página é uma request cobrada no rate limit da conta inteira — inclusive o
 * do checkout dos clientes.
 *
 * Quando o teto é atingido, quem chama recebe `varreduraCompleta: false` e a
 * tela avisa. Silenciar isso transformaria "não terminei de olhar" em "não há
 * órfãos", que é a única mentira que uma tela de reconciliação não pode contar.
 */
const RECONCILIACAO_MAX_PAGINAS = 5;

/**
 * Repete uma LEITURA com backoff, e só nas falhas que passam sozinhas.
 *
 * Rate limit e indisponibilidade são transitórias por definição. Credencial
 * inválida, parâmetro recusado, recurso inexistente e conflito NÃO são: repetir
 * só atrasa a resposta e gasta cota. Por isso a decisão de repetir olha o `kind`
 * e não "deu erro".
 *
 * ⚠️ O `rate_limit` continua na lista, mas com backoff EXPONENCIAL E COM JITTER
 * (ver `LEITURA_BACKOFF_TETO_MS`) — repetir um 429 em compasso fixo e curto
 * multiplica o estrangulamento de uma conta que o checkout dos clientes divide
 * com o painel.
 */
async function comRetryDeLeitura<T>(rotulo: string, fn: () => Promise<T>): Promise<T> {
  let ultimo: unknown;
  for (let tentativa = 0; tentativa < LEITURA_TENTATIVAS; tentativa++) {
    try {
      return await fn();
    } catch (error) {
      ultimo = error;
      const kind = classificarErroStripe(error);
      const vale = kind === "rate_limit" || kind === "indisponivel";
      const teto = LEITURA_BACKOFF_TETO_MS[tentativa];
      if (!vale || teto === undefined) break;
      await esperaComJitter(teto);
    }
  }
  throw comoErroDoAdmin(`Falha ao ler ${rotulo} no Stripe.`, ultimo);
}

/** Segundos do epoch → ISO 8601, preservando o `null` do Stripe. */
function isoDeUnix(segundos: number | null | undefined): string | null {
  if (segundos === null || segundos === undefined) return null;
  return new Date(segundos * 1000).toISOString();
}

/** ISO 8601 → segundos do epoch (o que o Stripe aceita em `redeem_by`). */
function unixDeIso(iso: string): number {
  return Math.floor(new Date(iso).getTime() / 1000);
}

/**
 * Resolve o Coupon EXPANDIDO de um promotion code.
 *
 * Quando a expansão não veio, `promotion.coupon` é a string do id — e sem os
 * campos do cupom não há como montar a linha (desconto e duração moram lá, não
 * no código). Isso só acontece se alguém remover o `expand` de uma chamada, o
 * que é defeito nosso: por isso levanta em vez de devolver linha degradada. Uma
 * tabela que mostra "desconto: —" para um cupom ativo é pior que uma tela de
 * erro, porque parece funcionar.
 */
function couponExpandido(pc: Stripe.PromotionCode): Stripe.Coupon {
  const bruto = pc.promotion.coupon;
  if (bruto === null || typeof bruto === "string") {
    throw new StripeAdminError(
      "Resposta do Stripe sem o cupom expandido — a listagem precisa de `expand: promotion.coupon`.",
      { kind: "invalid" },
    );
  }
  return bruto;
}

/** O desconto, na forma estruturada que a tela consome. */
function descontoDe(coupon: Stripe.Coupon): CouponDiscountView {
  if (coupon.percent_off !== null) {
    return { tipo: "percentual", percentOff: coupon.percent_off };
  }
  return {
    tipo: "valor",
    amountOffCents: coupon.amount_off ?? 0,
    moeda: coupon.currency ?? "brl",
  };
}

/** A duração, idem. `repeating` sem meses não existe no Stripe; cai em 1 mês. */
function duracaoDe(coupon: Stripe.Coupon): CouponDurationView {
  if (coupon.duration === "repeating") {
    return { tipo: "repeating", meses: coupon.duration_in_months ?? 1 };
  }
  return coupon.duration === "forever" ? { tipo: "forever" } : { tipo: "once" };
}

/**
 * Promotion Code do Stripe → linha da tabela do painel.
 *
 * `origem` sai do metadata do CUPOM (com o do código como reforço): é no cupom
 * que a reconciliação procura, e um código criado à mão apontando para um cupom
 * nosso continua sendo "nosso" para efeito de trilha.
 *
 * `resgates`/`maxResgates` são do CÓDIGO, e não do cupom, de propósito — é o
 * código que a pessoa desativa, e é o teto dele que ela precisa ver na linha.
 */
function paraLinha(pc: Stripe.PromotionCode): AdminCouponRow {
  const coupon = couponExpandido(pc);
  const metaCupom = coupon.metadata ?? {};
  const metaCodigo = pc.metadata ?? {};
  const origem =
    metaCupom.origem === "admin" || metaCodigo.origem === "admin" ? "admin" : "externo";

  return {
    promotionCode: pc.code,
    promotionCodeId: pc.id,
    couponId: coupon.id,
    desconto: descontoDe(coupon),
    duracao: duracaoDe(coupon),
    resgates: pc.times_redeemed,
    maxResgates: pc.max_redemptions ?? null,
    validoAte: isoDeUnix(pc.expires_at) ?? isoDeUnix(coupon.redeem_by),
    // A trava do B42, LIDA e não suposta: um código criado antes desta correção
    // (ou direto no dashboard) volta `false`, que é a verdade sobre ele. É este
    // valor que `resumoDoCupom` usa para dizer quem consegue resgatar.
    primeiraCompraApenas: pc.restrictions?.first_time_transaction ?? false,
    ativo: pc.active,
    origem,
    criadoEm: metaCupom.criadoEm ?? metaCodigo.criadoEm ?? null,
  };
}

/** O `expand` que TODA leitura de lista de promotion code precisa carregar. */
const EXPAND_CUPOM = ["data.promotion.coupon"];

export interface ListStripeCouponsInput {
  /** Itens por página. O Stripe aceita 1–100. */
  limit?: number;
  /** `starting_after`: o ID do ÚLTIMO item da página anterior. */
  startingAfter?: string | null;
}

export interface ListStripeCouponsResult {
  rows: AdminCouponRow[];
  hasMore: boolean;
  /** Cursor da PRÓXIMA página, ou `null` quando acabou. */
  nextCursor: string | null;
}

/**
 * Lista Promotion Codes com o Coupon expandido, paginado por CURSOR.
 *
 * ⚠️ CURSOR, NÃO PÁGINA NUMERADA. O Stripe não tem `offset`: a próxima página é
 * "o que vem depois deste id". Não existe "ir para a página 3", e tentar
 * emulá-la só é possível varrendo tudo até lá — que é justamente o defeito B22,
 * removido no sprint 7. Por isso `nextCursor` sai daqui e viaja no
 * `searchParams` da tela (`lib/navegacao-em-voo.ts`), em vez de um número.
 *
 * `nextCursor` é o id do último item DESTA página, e só é devolvido quando
 * `has_more` — assim quem chama não tem como pedir uma página vazia.
 *
 * Leitura: passa pelo backoff (rate limit e indisponibilidade transitória).
 */
export async function listStripeCoupons(
  input: ListStripeCouponsInput = {},
): Promise<ListStripeCouponsResult> {
  const limit = input.limit ?? COUPON_PAGE_SIZE;
  const stripe = getStripe();

  const pagina = await comRetryDeLeitura("a lista de cupons", () =>
    stripe.promotionCodes.list({
      limit,
      expand: EXPAND_CUPOM,
      ...(input.startingAfter ? { starting_after: input.startingAfter } : {}),
    }),
  );

  const rows = pagina.data.map(paraLinha);
  const ultimo = pagina.data[pagina.data.length - 1];
  return {
    rows,
    hasMore: pagina.has_more,
    nextCursor: pagina.has_more && ultimo ? ultimo.id : null,
  };
}

/**
 * Acha UM promotion code pelo código visível, ou `null`.
 *
 * Serve dois chamadores com necessidades opostas e a mesma pergunta: a
 * PRÉ-CHECAGEM da criação (existe? então 409, sem tentar criar) e a
 * DESATIVAÇÃO (existe? está ativo?).
 *
 * ⚠️ O filtro `code` do Stripe é case-insensitive, e é por isso que a
 * pré-checagem funciona mesmo com o schema normalizando para maiúsculas: um
 * `promo10` criado por fora do painel é encontrado por `PROMO10`.
 *
 * ⚠️ Ela NÃO elimina a corrida. Entre a checagem e a criação cabe outra
 * confirmação — daí o `conflict` continuar tratado no catch da criação. A
 * pré-checagem existe para dar mensagem BOA no caso comum, não para garantir
 * unicidade; quem garante é o Stripe.
 */
export async function findStripePromotionCode(code: string): Promise<AdminCouponRow | null> {
  const stripe = getStripe();
  const pagina = await comRetryDeLeitura(`o cupom ${code}`, () =>
    stripe.promotionCodes.list({ code, limit: 1, expand: EXPAND_CUPOM }),
  );
  const encontrado = pagina.data[0];
  return encontrado ? paraLinha(encontrado) : null;
}

export interface CreateStripeCouponInput {
  /** Código já normalizado (A-Z0-9) pelo Zod. */
  code: string;
  percentOff: number | null;
  amountOffCents: number | null;
  duration: "once" | "repeating" | "forever";
  durationInMonths: number | null;
  maxRedemptions: number | null;
  /** ISO 8601 ou `null`. Já validado como futuro (422) pela action. */
  redeemBy: string | null;
  /**
   * A trava do B42: `restrictions[first_time_transaction]` no Promotion Code.
   *
   * Sem default e sem `?`: quem chamar esta função é obrigado a dizer, porque
   * o valor é IMUTÁVEL depois da criação (ver o docblock de `createStripeCoupon`).
   */
  primeiraCompraApenas: boolean;
  /** Metadata de origem — o que torna a reconciliação possível (D51). */
  adminUserId: string;
  /** Carimbo do CLIENTE. Handle de correlação, não fonte de verdade temporal. */
  criadoEm: string;
  /** Idempotência EXPLÍCITA: sha256 determinístico do payload inteiro. */
  idempotencyKey: string;
}

export interface CreatedStripeCoupon {
  couponId: string;
  promotionCode: string;
  promotionCodeId: string;
}

/**
 * Cria o Coupon e o Promotion Code que aponta para ele (Feature 4.1).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * DUAS ESCRITAS, E O QUE ACONTECE SE A SEGUNDA FALHAR
 *
 * Não há transação do outro lado da rede. Se o Coupon nascer e o Promotion Code
 * falhar, sobra um Coupon SEM código de resgate — que é o desfecho MENOS ruim
 * possível de uma falha no meio: sem promotion code ninguém digita nada no
 * checkout, então ele não desconta dinheiro de ninguém. Ainda assim não pode
 * sumir do radar: o erro sobe com `parcial.couponId` para a action registrar.
 *
 * A ordem é essa e não a inversa porque o Promotion Code EXIGE um Coupon
 * existente — não há como criar a porta antes da regra.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * SEM `id` EXPLÍCITO NO COUPON, por decisão
 *
 * Seria tentador usar o próprio código como id (é o que `stripe-setup.mjs` faz
 * com o FUNDADOR). Aqui não: o Stripe exige unicidade do CÓDIGO só entre
 * promotion codes ATIVOS, mas o id do Coupon é único PARA SEMPRE. Reaproveitar
 * um código desativado — caso legítimo, e o motivo de desativar em vez de
 * deletar — colidiria no id e devolveria um 409 que a pessoa não teria como
 * entender ("mas eu desativei aquele"). Deixar o Stripe gerar o id resolve, e a
 * correlação código↔cupom vem do metadata, que é para isso.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * IDEMPOTÊNCIA
 *
 * Duas chaves DERIVADAS da mesma (`-c` para o cupom, `-p` para o código):
 * precisam ser distintas porque são endpoints diferentes, e precisam ser
 * derivadas para que um retry da MESMA confirmação reencontre as duas. Ver o
 * docblock de `criadoEm` em `@repo/contracts/coupon` — é ele que faz o corpo do
 * retry ser idêntico ao original.
 *
 * SEM retry automático: ver o cabeçalho deste bloco.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ AS TRAVAS DO B42 SÓ EXISTEM NO POST. DEPOIS, NUNCA MAIS.
 *
 * `restrictions.first_time_transaction`, `max_redemptions` e `expires_at` do
 * Promotion Code são aceitos APENAS na criação. Conferido na tipagem do SDK
 * instalado: `PromotionCodeUpdateParams` (22.3.1) tem `active`, `metadata` e um
 * `restrictions` que só carrega `currency_options` — `first_time_transaction`
 * não existe lá. Um cupom que nascer sem a trava fica resgatável
 * por quem JÁ pagou PARA SEMPRE — foi o replay que o B42 provou, e é por isso
 * que `scripts/stripe-setup.mjs:278-282` aplica a restrição e o teto ao FUNDADOR
 * na criação, com um aviso mandando apagar e recriar quem estiver sem.
 *
 * Consequência de projeto, não de estilo: `primeiraCompraApenas` vem do
 * formulário (sem default, ver `CreateCouponSchema`) e é serializado inteiro
 * aqui. Não existe "corrige depois" — a correção é desativar e criar outro.
 *
 * `expires_at` e `max_redemptions` do CÓDIGO, e `redeem_by`/`max_redemptions` do
 * CUPOM, todos conferidos contra a tipagem do SDK instalado (22.3.1):
 * `expires_at?: number` (segundos do epoch), `max_redemptions?: number`,
 * `restrictions?: { first_time_transaction?: boolean }`.
 */
export async function createStripeCoupon(
  input: CreateStripeCouponInput,
): Promise<CreatedStripeCoupon> {
  const stripe = getStripe();
  const metadata = {
    origem: "admin",
    adminUserId: input.adminUserId,
    criadoEm: input.criadoEm,
  };

  let coupon: Stripe.Coupon;
  try {
    coupon = await stripe.coupons.create(
      {
        duration: input.duration,
        metadata,
        ...(input.percentOff !== null ? { percent_off: input.percentOff } : {}),
        // `currency` só faz sentido com `amount_off`, e é sempre BRL: o catálogo
        // inteiro é em real (ver `createPlanPrice`). Mandá-la com `percent_off`
        // faria o Stripe recusar a request.
        ...(input.amountOffCents !== null
          ? { amount_off: input.amountOffCents, currency: "brl" }
          : {}),
        ...(input.durationInMonths !== null
          ? { duration_in_months: input.durationInMonths }
          : {}),
        ...(input.maxRedemptions !== null ? { max_redemptions: input.maxRedemptions } : {}),
        ...(input.redeemBy !== null ? { redeem_by: unixDeIso(input.redeemBy) } : {}),
        name: `Cupom ${input.code}`,
      },
      { idempotencyKey: `${input.idempotencyKey}-c` },
    );
  } catch (error) {
    throw comoErroDoAdmin("Falha ao criar o cupom no Stripe.", error);
  }

  try {
    const promotionCode = await stripe.promotionCodes.create(
      {
        // A forma polimórfica, e SÓ ela — ver o cabeçalho deste bloco.
        promotion: { type: "coupon", coupon: coupon.id },
        code: input.code,
        metadata,
        /*
         * A TRAVA DO B42 — imutável a partir daqui (ver o docblock).
         *
         * Vai SEMPRE, nos dois valores, e não só quando é `true`: mandar o campo
         * com `false` documenta no próprio recurso do Stripe que a escolha foi
         * feita, enquanto omitir deixa o cupom indistinguível de um criado antes
         * desta correção. E é o que faz `paraLinha` conseguir dizer a verdade na
         * tabela.
         */
        restrictions: { first_time_transaction: input.primeiraCompraApenas },
        // O teto vai no CÓDIGO também: o do cupom conta resgates da regra, o do
        // código conta os daquela porta. Iguais, porque hoje há uma porta só.
        ...(input.maxRedemptions !== null ? { max_redemptions: input.maxRedemptions } : {}),
        ...(input.redeemBy !== null ? { expires_at: unixDeIso(input.redeemBy) } : {}),
      },
      { idempotencyKey: `${input.idempotencyKey}-p` },
    );
    return {
      couponId: coupon.id,
      promotionCode: promotionCode.code,
      promotionCodeId: promotionCode.id,
    };
  } catch (error) {
    const classificado = comoErroDoAdmin("Falha ao criar o código do cupom no Stripe.", error);
    // O Coupon JÁ existe. Repassa o id para a action registrar — ver o docblock.
    throw new StripeAdminError(classificado.message, {
      cause: classificado.cause,
      kind: classificado.kind,
      parcial: { couponId: coupon.id },
    });
  }
}

/**
 * Desativa um Promotion Code (`active: false`).
 *
 * É a ÚNICA forma de "tirar um cupom do ar" neste módulo, e a assimetria com o
 * Coupon é o ponto: quem já resgatou mantém o desconto, porque o desconto dele
 * já é um `Discount` na assinatura e não depende mais desta porta. A confirmação
 * da tela precisa dizer isso — senão alguém desativa achando que parou a
 * cobrança com desconto de quem já está dentro.
 *
 * Recebe o `promo_...`, não o código: quem resolveu código→id foi
 * `findStripePromotionCode`, que a action já chamou para decidir entre 404
 * (não existe) e 422 (já inativo).
 *
 * ESCRITA: sem retry. Um `update` é idempotente por natureza (setar `false` duas
 * vezes dá no mesmo), mas repetir às cegas mascararia uma indisponibilidade que
 * a pessoa precisa ver — e desativar cupom não é operação em laço.
 */
export async function deactivateStripePromotionCode(promotionCodeId: string): Promise<void> {
  const stripe = getStripe();
  try {
    await stripe.promotionCodes.update(promotionCodeId, { active: false });
  } catch (error) {
    throw comoErroDoAdmin("Falha ao desativar o código do cupom no Stripe.", error);
  }
}

export interface ListStripeCouponsByOriginResult {
  rows: OrphanCouponRow[];
  /** `false` = o teto de páginas foi atingido e há cupons não examinados. */
  varreduraCompleta: boolean;
}

/**
 * Varre a conta e devolve os cupons do painel que precisam ser cruzados contra a
 * trilha — a matéria-prima da reconciliação. São DOIS LADOS, não um.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE DOIS LADOS
 *
 * A versão anterior varria SÓ promotion codes, e por isso enxergava só metade
 * dos desfechos. `createStripeCoupon` são duas escritas: quando a segunda falha,
 * o Coupon existe e promotion code NENHUM existe — então o cupom parcial não
 * aparecia em varredura nenhuma, e a única memória dele era um `console.error`.
 * Isso vale para TODA falha do segundo passo (timeout, 429, credencial, 409),
 * não só para a rara. Detectar órfão é mitigação obrigatória de D51; cobrir
 * metade dos casos é dizer "está tudo em ordem" com meia conta examinada.
 *
 *   lado 1 (`sem_trilha`) .. promotion codes com `metadata.origem = "admin"`.
 *                            Cada um é um DESCONTO RESGATÁVEL. A action cruza
 *                            contra `coupon.created` e sobra o que não tem dono.
 *   lado 2 (`sem_codigo`) .. Coupons com `metadata.origem = "admin"` que NÃO
 *                            apareceram como alvo de nenhum promotion code do
 *                            lado 1. A criação parcial.
 *
 * ⚠️ O FILTRO É NOSSO, NÃO DO STRIPE, nos dois lados. `CouponListParams` e
 * `PromotionCodeListParams` (SDK 22.3.1) não sabem consultar por metadata, então
 * a varredura é client-side sobre páginas de cursor. É a razão do teto
 * `RECONCILIACAO_MAX_PAGINAS` e do `varreduraCompleta` — sem os dois, isto seria
 * um laço sem fim varrendo a conta inteira a cada abertura da tela de planos.
 *
 * ⚠️ NADA DE N+1. Seria possível perguntar `promotionCodes.list({ coupon: id })`
 * por cupom candidato e ter a resposta exata; seriam N requests numa cota que o
 * checkout do cliente divide com o painel, e N cresce com o sucesso do produto.
 * O lado 1 já lê todos os códigos: o conjunto de cupons COM código sai de graça
 * dele.
 *
 * ⚠️ O LADO 2 SÓ RODA COM O LADO 1 COMPLETO. Se a varredura de códigos parou no
 * teto, "este cupom não tem código" pode significar apenas "o código dele estava
 * na página que não li" — e um falso órfão numa tela de alarme é como a tela
 * deixa de ser lida. Varredura incompleta devolve o que deu para provar, com
 * `varreduraCompleta: false` dizendo o resto.
 *
 * Só o que é `origem: "admin"` interessa: o FUNDADOR (criado por script) e
 * qualquer coisa feita direto no dashboard não têm linha de auditoria esperada,
 * então apareceriam como órfãos permanentes e a tela de reconciliação viraria
 * ruído que ninguém lê.
 */
export async function listStripeCouponsByOrigin(): Promise<ListStripeCouponsByOriginResult> {
  const rows: OrphanCouponRow[] = [];
  /** Todo Coupon que TEM ao menos um promotion code — de qualquer origem. */
  const comCodigo = new Set<string>();

  let cursor: string | null = null;
  let codigosCompletos = false;

  for (let pagina = 0; pagina < RECONCILIACAO_MAX_PAGINAS; pagina++) {
    const resultado: ListStripeCouponsResult = await listStripeCoupons({
      limit: RECONCILIACAO_PAGE_SIZE,
      startingAfter: cursor,
    });
    for (const linha of resultado.rows) {
      // O set não filtra por origem de propósito: a pergunta que ele responde é
      // "existe porta de entrada para este cupom?", e uma porta criada à mão no
      // dashboard conta tanto quanto uma nossa.
      comCodigo.add(linha.couponId);
      if (linha.origem !== "admin") continue;
      rows.push({
        couponId: linha.couponId,
        promotionCode: linha.promotionCode,
        criadoEm: linha.criadoEm,
        tipo: "sem_trilha",
      });
    }
    if (!resultado.hasMore || resultado.nextCursor === null) {
      codigosCompletos = true;
      break;
    }
    cursor = resultado.nextCursor;
  }

  if (!codigosCompletos) return { rows, varreduraCompleta: false };

  const parciais = await listStripeCouponsSemCodigo(comCodigo);
  rows.push(...parciais.rows);
  return { rows, varreduraCompleta: parciais.varreduraCompleta };
}

/**
 * Lado 2: Coupons de origem `admin` para os quais NENHUM promotion code existe.
 *
 * Recebe o conjunto de cupons COM código já montado pelo lado 1 — não sai
 * perguntando ao Stripe de novo. Ver o docblock de `listStripeCouponsByOrigin`
 * para o porquê de cada uma dessas escolhas.
 */
async function listStripeCouponsSemCodigo(
  comCodigo: ReadonlySet<string>,
): Promise<ListStripeCouponsByOriginResult> {
  const stripe = getStripe();
  const rows: OrphanCouponRow[] = [];
  let cursor: string | null = null;
  let varreduraCompleta = false;

  for (let pagina = 0; pagina < RECONCILIACAO_MAX_PAGINAS; pagina++) {
    const atual: string | null = cursor;
    // Anotação explícita: `cursor` é reatribuído a partir da própria resposta, e
    // sem ela o TS não consegue fechar a inferência do laço (TS7022).
    const resposta: Stripe.ApiList<Stripe.Coupon> = await comRetryDeLeitura(
      "a lista de cupons sem código",
      () =>
        stripe.coupons.list({
          limit: RECONCILIACAO_PAGE_SIZE,
          ...(atual ? { starting_after: atual } : {}),
        }),
    );

    for (const coupon of resposta.data) {
      if ((coupon.metadata ?? {}).origem !== "admin") continue;
      if (comCodigo.has(coupon.id)) continue;
      rows.push({
        couponId: coupon.id,
        // Não há código: este cupom nunca teve porta de entrada. Ver o docblock
        // de `OrphanCouponRow.promotionCode`.
        promotionCode: null,
        criadoEm: coupon.metadata?.criadoEm ?? null,
        tipo: "sem_codigo",
      });
    }

    const ultimo = resposta.data[resposta.data.length - 1];
    if (!resposta.has_more || !ultimo) {
      varreduraCompleta = true;
      break;
    }
    cursor = ultimo.id;
  }

  return { rows, varreduraCompleta };
}

/* ══════════════════════════════════════════════════════════════════════════
 * SUSPENSÃO DE CLÍNICA (Sprint 8, D61) — pausar e retomar a COBRANÇA
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Até aqui esta porta era somente-leitura sobre assinatura: ela criava Price e
 * mexia em cupom, mas nunca tocou a `Subscription` de um cliente. A D61 mudou
 * isso — o dono classificou como inaceitável cortar o acesso de uma clínica e
 * continuar faturando —, e é a mudança mais delicada que o painel já recebeu:
 * daqui em diante uma ação de operador altera a cobrança de um terceiro.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ A CHAVE RESTRITA PRECISA GANHAR `subscriptions.write` ANTES DE PRODUÇÃO
 *
 * O docblock do topo deste arquivo registra que a `STRIPE_ADMIN_RESTRICTED_KEY`
 * de produção é least-privilege, "só Prices/Products/Subscription Schedules".
 * Pausar cobrança é escrita em Subscription — permissão que aquela lista NÃO
 * cobre.
 *
 * O modo de falhar é o pior possível: em DEV a chave é a `sk_test_` completa do
 * web como stand-in (D8), então isto funciona aqui e quebraria SÓ em produção,
 * com `auth` — a mesma família do problema dos GRANTs, que também só aparece do
 * outro lado. Registrado no gate de segurança do sprint e em docs/BUGS.md.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE `behavior: "void"`, E NÃO `keep_as_draft`
 *
 * Esta é decisão de DINHEIRO, não de API, e as duas opções produzem faturas
 * opostas quando a suspensão termina:
 *
 *   • `keep_as_draft` acumula as faturas do período pausado como rascunho e as
 *     finaliza quando a cobrança volta. Ou seja: a clínica passa um mês sem
 *     acesso e recebe a fatura desse mês ao ser reativada — exatamente o
 *     desfecho que a D61 existe para impedir, só que adiado.
 *   • `void` anula as faturas do período. A clínica não é cobrada pelo tempo em
 *     que não teve o produto.
 *
 * Numa suspensão que depois se prove errada, `void` é o único que não deixa
 * conta para trás. Não passamos `resumes_at`: a pausa dura até alguém reativar,
 * nunca até uma data que ninguém lembra de conferir.
 */

/** O que aconteceu do lado do Stripe — a action precisa distinguir. */
export type PausaDeCobranca =
  | { pausada: true }
  /**
   * A assinatura não existe mais no Stripe (cancelada, ou id defasado da nossa
   * cópia). NÃO é falha: não há cobrança para pausar, então a suspensão pode
   * seguir. Bloquear aqui deixaria sem suspender justamente a clínica cuja
   * assinatura já sumiu.
   */
  | { pausada: false; motivo: "assinatura_inexistente" };

/**
 * Pausa a cobrança de uma assinatura.
 *
 * `idempotencyKey` explícita, como manda o padrão deste arquivo — nunca
 * `maxNetworkRetries`. Reenviar a MESMA operação devolve o mesmo resultado em
 * vez de produzir uma segunda escrita.
 */
export async function pausarCobrancaDaAssinatura(input: {
  stripeSubId: string;
  idempotencyKey: string;
}): Promise<PausaDeCobranca> {
  const stripe = getStripe();
  try {
    await stripe.subscriptions.update(
      input.stripeSubId,
      { pause_collection: { behavior: "void" } },
      { idempotencyKey: input.idempotencyKey },
    );
  } catch (error) {
    const erro = comoErroDeEscritaDeAssinatura("Falha ao pausar a cobrança no Stripe.", error);
    if (erro.kind === "not_found") return { pausada: false, motivo: "assinatura_inexistente" };
    throw erro;
  }

  /*
   * ⚠️ A LEITURA DE VOLTA É O CONSERTO DO B78, E ELA NÃO É PARANOIA.
   *
   * A versão anterior concluía "pausada" da AUSÊNCIA DE EXCEÇÃO. Só que o Stripe
   * retém a `idempotencyKey` por 24h e, na repetição, REPETE A RESPOSTA ORIGINAL
   * SEM EXECUTAR — resposta 200, nada feito. Como o `criadoEm` que compõe a
   * chave vem do cliente, a sequência suspender → reativar → suspender
   * reenviando o mesmo carimbo devolvia um 200 antigo, a função dizia
   * `pausada: true`, a action gravava a suspensão e a tela afirmava "cobrança
   * pausada".
   *
   * Resultado: clínica SEM acesso e SENDO cobrada — exatamente o desfecho que a
   * D61 existe para impedir. Aberto por leitura no gate de segurança e
   * reproduzido em execução no de falhas.
   *
   * `retrieve` NÃO passa pelo cache de idempotência (ele vale para escrita), então
   * é a única forma de saber o estado REAL. Confirmar o `behavior` além da
   * presença do objeto importa: `keep_as_draft` também é uma pausa, e é a errada
   * — ela acumula as faturas para finalizar na reativação, que é a D61 adiada.
   *
   * O custo é uma chamada a mais por suspensão. Barato para a única operação do
   * painel que pode deixar uma clínica sem acesso e faturando.
   */
  try {
    const atual = await stripe.subscriptions.retrieve(input.stripeSubId);
    if (atual.pause_collection?.behavior === "void") return { pausada: true };

    // O update "passou" e a assinatura não está pausada como pedimos. É a
    // resposta repetida do cache, ou uma divergência que não sabemos nomear —
    // nos dois casos, afirmar que pausou seria mentir para quem clicou.
    throw new StripeAdminError(
      "A cobrança não ficou pausada no Stripe (a resposta pode ter vindo do cache de idempotência). Nada foi suspenso.",
      { kind: "invalid" },
    );
  } catch (error) {
    if (error instanceof StripeAdminError) throw error;
    throw comoErroDoAdmin("Falha ao confirmar a pausa da cobrança no Stripe.", error);
  }
}

/**
 * Retoma a cobrança pausada.
 *
 * A API do Stripe desfaz a pausa com o valor VAZIO — `pause_collection: ""` —, e
 * não com `null`. É o `Emptyable<T>` do SDK: `null` seria "não mexa neste
 * campo", que faria a reativação passar sem erro e sem efeito, deixando a
 * clínica com acesso de volta e a cobrança ainda parada. Silencioso e caro.
 */
export async function retomarCobrancaDaAssinatura(input: {
  stripeSubId: string;
  idempotencyKey: string;
}): Promise<PausaDeCobranca> {
  const stripe = getStripe();
  try {
    await stripe.subscriptions.update(
      input.stripeSubId,
      { pause_collection: "" },
      { idempotencyKey: input.idempotencyKey },
    );
  } catch (error) {
    const erro = comoErroDeEscritaDeAssinatura("Falha ao retomar a cobrança no Stripe.", error);
    if (erro.kind === "not_found") return { pausada: false, motivo: "assinatura_inexistente" };
    throw erro;
  }

  /*
   * Mesma leitura de volta do B78, por simetria — e aqui ela pega um segundo
   * modo de falhar: `pause_collection: null` em vez de `""` faria o update
   * passar SEM EFEITO (`null` é "não mexa neste campo" no `Emptyable` do SDK),
   * devolvendo acesso à clínica com a cobrança ainda parada. O `retrieve` não
   * deixa isso passar por silêncio, e o teste de mutação do gate provou que a
   * troca de `""` por `null` reprova.
   */
  try {
    const atual = await stripe.subscriptions.retrieve(input.stripeSubId);
    if (!atual.pause_collection) return { pausada: true };

    throw new StripeAdminError(
      "A cobrança continua pausada no Stripe (a resposta pode ter vindo do cache de idempotência). Retome a assinatura no painel do Stripe.",
      { kind: "invalid" },
    );
  } catch (error) {
    if (error instanceof StripeAdminError) throw error;
    throw comoErroDoAdmin("Falha ao confirmar a retomada da cobrança no Stripe.", error);
  }
}

/**
 * A assinatura que está DE FATO cobrando este cliente, quando o id que guardamos
 * não serve mais.
 *
 * ⚠️ POR QUE ISTO EXISTE, E POR QUE É UMA PERGUNTA DE SEGURANÇA
 *
 * `pausarCobrancaDaAssinatura` devolve `assinatura_inexistente` no 404, e a
 * suspensão seguia daí concluindo "não há cobrança para pausar". A inferência não
 * se sustenta: 404 no NOSSO id tem duas causas com consequências opostas —
 *
 *   • a assinatura foi cancelada de verdade ⇒ não há o que pausar, e seguir está
 *     certo;
 *   • o nosso id está DEFASADO (webhook perdido, cliente que cancelou e
 *     reassinou) ⇒ existe assinatura ATIVA que o 404 não menciona.
 *
 * No segundo caso, cortar o acesso e seguir deixa a clínica **sem acesso e sendo
 * cobrada** — o desfecho que a D61 existe para impedir, chegando pela porta que
 * ninguém olhou. O cliente é o único fio que sobra para descobrir qual dos dois é.
 *
 * Devolve a PRIMEIRA que cobra, e sinaliza `varias` quando há mais de uma.
 *
 * ⚠️ QUEM DECIDE O QUE FAZER COM `varias` É A ACTION, E ELA RECUSA. Este
 * docblock dizia "avisa em vez de escolher em silêncio", descrevendo um
 * comportamento que o B94 derrubou: pausar a primeira e seguir gravava a
 * suspensão AFIRMANDO que a cobrança parou, enquanto as outras faturavam.
 * Hoje a suspensão é recusada com o banco intocado. Corrigido em 13/08 (B126) —
 * o texto tinha sobrevivido ao conserto e descrevia a decisão antiga.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O CLIENTE TAMBÉM PODE NÃO EXISTIR — E ISSO NÃO PODE DERRUBAR A SUSPENSÃO
 *
 * A primeira versão desta função propagava QUALQUER erro, e isso quebrou o
 * fluxo inteiro na primeira suspensão testada no painel: a clínica semeada em
 * dev tem `stripeCustomerId = "seed_cus_…"`, que não existe no Stripe. O
 * `list` responde **400 `resource_missing` — "No such customer"** (e não uma
 * lista vazia), a exceção subia, e a suspensão era recusada com "não foi
 * possível pausar a cobrança". Antes desta função existir, essa mesma clínica
 * suspendia normalmente pelo 404 da assinatura. Ou seja: a defesa contra
 * "concluir demais" passou a impedir a operação inteira.
 *
 * A distinção que resolve é a MESMA que vale no resto deste arquivo — o que a
 * gente SABE contra o que a gente NÃO SABE:
 *
 *   • cliente INEXISTENTE (`not_found`) ⇒ a resposta É informação: cliente que
 *     não existe não tem assinatura nenhuma. Concluir "não há cobrança" aqui é
 *     dedução, não chute — e a suspensão segue. Vale para a clínica semeada, e
 *     para a de produção cujo cliente foi apagado do Stripe.
 *   • qualquer outro erro (rede, 5xx, credencial, teto) ⇒ a gente NÃO sabe se
 *     existe cobrança viva. Aí a exceção sobe e a suspensão é recusada com o
 *     banco intocado, que é o lado seguro.
 *
 * `clienteInexistente` sai no retorno para a trilha registrar POR QUE seguiu
 * sem pausar — "não achamos assinatura" e "o cliente não existe" são fatos
 * diferentes, e quem ler a trilha daqui a um ano precisa dos dois.
 */
/*
 * ⚠️ "ATIVA" NO STRIPE NÃO É "COBRANDO" — E A DIFERENÇA CAI JUSTO NO CASO MAIS
 * COMUM DESTA FEATURE.
 *
 * A primeira versão perguntava `status: "active"`. Só que no Stripe `trialing`,
 * `past_due` e `unpaid` são status DIFERENTES de `active`, e os três seguem
 * gerando fatura. Com o nosso id defasado e a assinatura em atraso, a busca
 * voltava vazia, a suspensão concluía "não havia assinatura para pausar",
 * cortava o acesso — e a clínica continuava sendo cobrada.
 *
 * A coincidência é o que torna isto grave em vez de teórico: `INADIMPLENCIA` é
 * um dos seis motivos de suspensão, e clínica inadimplente está em `past_due`
 * por definição. O único caso que o filtro errava era o caminho mais provável
 * da feature inteira — e o e-mail ainda diria a ela "não havia assinatura ativa
 * para pausar", que é o oposto do que estaria acontecendo na fatura.
 *
 * `incomplete` e `incomplete_expired` ficam de fora porque não cobram: são
 * checkout que nunca completou. `canceled` e `paused` também não.
 */
const STATUS_QUE_COBRAM = new Set(["active", "trialing", "past_due", "unpaid"]);

export async function acharAssinaturaAtivaDoCliente(
  stripeCustomerId: string,
): Promise<{ stripeSubId: string | null; varias: boolean; clienteInexistente: boolean }> {
  const stripe = getStripe();
  try {
    // `status: "all"` e o filtro do nosso lado — a API aceita UM status por
    // chamada, e quatro chamadas seriam quatro chances de falhar por um
    // resultado que cabe numa página.
    const lista = await stripe.subscriptions.list({
      customer: stripeCustomerId,
      status: "all",
      limit: 20,
    });
    const cobrando = lista.data.filter((a) => STATUS_QUE_COBRAM.has(a.status));
    return {
      stripeSubId: cobrando[0]?.id ?? null,
      varias: cobrando.length > 1,
      clienteInexistente: false,
    };
  } catch (error) {
    const erro = comoErroDoAdmin(
      "Falha ao procurar a assinatura ativa do cliente no Stripe.",
      error,
    );
    if (erro.kind === "not_found") {
      return { stripeSubId: null, varias: false, clienteInexistente: true };
    }
    throw erro;
  }
}

/* ── Receita: o dinheiro que ENTROU (Sprint 9, D68) ────────────────────── */

/**
 * Uma fatura PAGA, reduzida ao que a contabilidade precisa.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE FATURA, E NÃO "PLANO × ASSENTOS × PREÇO"
 *
 * A alternativa era derivar receita do nosso banco. Ela responde a pergunta
 * errada: diz o que DEVERIA ser cobrado. Fatura paga diz o que ENTROU — e a
 * diferença entre as duas é exatamente inadimplência, cupom e reembolso, que
 * são as três coisas que corroem margem. Num painel cujo propósito é decidir
 * repasse entre sócios, estimar receita é o erro mais caro possível.
 */
export interface FaturaPaga {
  /** `in_...` — vira `externalRef` no lançamento, e é o que impede duplicar. */
  id: string;
  /** Em centavos, como o Stripe entrega e como o nosso ledger guarda. */
  amountPaidCents: number;
  currency: string;
  /** Quando o dinheiro entrou — a data de CAIXA (DFC). */
  paidAt: Date;
  /**
   * Início do período do serviço — a data de COMPETÊNCIA (DRE).
   *
   * Uma anual paga em janeiro pertence a doze meses de competência e a um só de
   * caixa; guardar a data do pagamento nos dois lugares faria o DRE de janeiro
   * mostrar um lucro que não existe e os onze seguintes um prejuízo que também
   * não. Aqui fica o INÍCIO do período; o rateio de anual é decisão do 9.4.
   */
  periodStart: Date;
  periodEnd: Date;
  stripeCustomerId: string | null;
}

/** Teto de páginas por varredura — o mesmo espírito do da reconciliação. */
const RECEITA_MAX_PAGINAS = 10;
const RECEITA_PAGE_SIZE = 100;

export interface VarreduraDeFaturas {
  faturas: FaturaPaga[];
  /**
   * `false` = o teto de páginas foi atingido e existe fatura mais antiga que
   * não veio. A tela é OBRIGADA a dizer isso: relatório financeiro incompleto
   * que se apresenta como completo é pior que relatório nenhum.
   */
  varreduraCompleta: boolean;
}

/**
 * As faturas PAGAS a partir de um instante.
 *
 * `status: "paid"` e não `"open"`/`"draft"`: só entra dinheiro que entrou. O
 * filtro é do Stripe, não nosso — pedir tudo e filtrar aqui gastaria cota para
 * jogar fora a maior parte.
 */
export async function listarFaturasPagas(desde: Date): Promise<VarreduraDeFaturas> {
  const stripe = getStripe();
  const faturas: FaturaPaga[] = [];
  let cursor: string | null = null;

  for (let pagina = 0; pagina < RECEITA_MAX_PAGINAS; pagina++) {
    const atual: string | null = cursor;
    let resposta: Stripe.ApiList<Stripe.Invoice>;
    try {
      resposta = await comRetryDeLeitura("a lista de faturas pagas", () =>
        stripe.invoices.list({
          status: "paid",
          created: { gte: Math.floor(desde.getTime() / 1000) },
          limit: RECEITA_PAGE_SIZE,
          ...(atual ? { starting_after: atual } : {}),
        }),
      );
    } catch (error) {
      throw comoErroDeLeituraDeFatura("Falha ao ler as faturas no Stripe.", error);
    }

    for (const f of resposta.data) {
      /*
       * ⚠️ SEM DATA DE PAGAMENTO, SEM LANÇAMENTO.
       *
       * `status_transitions.paid_at` é o instante em que o dinheiro entrou, e é
       * a data de CAIXA. Fatura marcada como paga sem esse carimbo existe (paga
       * fora do Stripe, importada), e inventar a data — usando `created`, por
       * exemplo — poria dinheiro no mês errado do DFC. Melhor não lançar e
       * deixar o total menor do que lançar no mês errado: o primeiro erro
       * aparece, o segundo não.
       */
      const pago = f.status_transitions?.paid_at;
      const linha = f.lines?.data?.[0];
      const periodo = linha?.period;
      if (!pago || !periodo?.start) continue;

      faturas.push({
        id: f.id!,
        amountPaidCents: f.amount_paid,
        currency: f.currency,
        paidAt: new Date(pago * 1000),
        periodStart: new Date(periodo.start * 1000),
        periodEnd: new Date((periodo.end ?? periodo.start) * 1000),
        stripeCustomerId: typeof f.customer === "string" ? f.customer : (f.customer?.id ?? null),
      });
    }

    if (!resposta.has_more) return { faturas, varreduraCompleta: true };
    cursor = resposta.data.at(-1)?.id ?? null;
    if (!cursor) return { faturas, varreduraCompleta: true };
  }

  return { faturas, varreduraCompleta: false };
}

/* ── Reconciliação: assinaturas PAUSADAS sem suspensão registrada (B83) ── */

/** Uma assinatura pausada no Stripe, reduzida ao que a reconciliação precisa. */
export interface AssinaturaPausadaRow {
  stripeSubId: string;
  stripeCustomerId: string | null;
  /** O que o Stripe faz com as faturas do período pausado: `void`/`keep_as_draft`/`mark_uncollectible`. */
  comportamento: string | null;
  /** Quando a pausa expira sozinha, se houver. */
  retomaEm: Date | null;
  status: string;
}

export interface ListStripePausedSubscriptionsResult {
  rows: AssinaturaPausadaRow[];
  /** `false` = o teto de páginas foi atingido e há assinaturas não examinadas. */
  varreduraCompleta: boolean;
  /** Quantas assinaturas foram efetivamente examinadas — o denominador do que se afirma. */
  examinadas: number;
}

/**
 * Varre a conta e devolve as assinaturas com `pause_collection` ATIVO.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O LADO A DA RECONCILIAÇÃO DA B83 — e qual buraco ele fecha
 *
 * Suspender uma clínica são DUAS escritas: pausar a cobrança no Stripe e gravar
 * a suspensão no nosso banco. A metade *"Stripe pausou, banco falhou"* já tinha
 * cobertura desde 11/08 (`tenant.suspension_partial`). **A metade oposta não
 * tinha nenhuma**: o `subscriptions.update` APLICOU e a resposta se perdeu —
 * timeout de 20s, queda de rede — e o `catch` devolveu 502 com o banco intocado.
 *
 * Desfecho: a clínica está **com a cobrança pausada no Stripe e sem registro
 * nenhum do nosso lado**. Ela usa o produto de graça por tempo indeterminado, e
 * nenhuma tela sabe. Não há linha nossa para consultar — por definição, o que
 * falhou foi justamente escrever a linha. Cruzar a conta do Stripe com a nossa
 * tabela é a ÚNICA forma de descobrir, e é o mesmo raciocínio (e o mesmo desenho)
 * da reconciliação de cupons órfãos do sprint 4.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O FILTRO É NOSSO, NÃO DO STRIPE
 *
 * `SubscriptionListParams` não sabe consultar por `pause_collection` — dá para
 * filtrar por `status`, e **`paused` NÃO é o que estamos procurando**: aquele
 * status é de assinatura com trial pausado, coisa diferente de cobrança pausada
 * por nós. Uma assinatura com `pause_collection` continua `active`. Então a
 * varredura é client-side sobre páginas de cursor, com o mesmo teto e o mesmo
 * `varreduraCompleta` da reconciliação de cupons, e pela mesma razão: cada página
 * é uma request cobrada no rate limit da conta que o checkout dos clientes
 * divide com o painel.
 *
 * ⚠️ `status: "all"` de propósito. Uma assinatura `canceled` com
 * `pause_collection` pendurado não é o defeito que se procura, mas filtrar por
 * `active` do lado do Stripe deixaria de fora `past_due` e `unpaid` — que SÃO
 * cobrança viva e são exatamente onde uma pausa perdida importa. O recorte fino
 * é feito aqui embaixo, onde dá para explicar.
 *
 * ⚠️ **`examinadas` volta junto e não é enfeite**: sem o denominador, "nenhuma
 * órfã" e "não olhei nada porque a conta está vazia" chegam iguais na tela.
 */
export async function listStripePausedSubscriptions(): Promise<ListStripePausedSubscriptionsResult> {
  const stripe = getStripe();
  const rows: AssinaturaPausadaRow[] = [];
  let cursor: string | null = null;
  let examinadas = 0;

  for (let pagina = 0; pagina < RECONCILIACAO_MAX_PAGINAS; pagina++) {
    const lista = await comRetryDeLeitura("a lista de assinaturas", () =>
      stripe.subscriptions.list({
        status: "all",
        limit: RECONCILIACAO_PAGE_SIZE,
        ...(cursor ? { starting_after: cursor } : {}),
      }),
    );

    for (const assinatura of lista.data) {
      examinadas += 1;
      const pausa = assinatura.pause_collection;
      if (!pausa) continue;
      /*
       * `canceled` fica de fora: não há cobrança para estar indevidamente
       * pausada, e listá-la encheria a tela de alarme com o que já acabou —
       * que é como uma tela de reconciliação deixa de ser lida.
       */
      if (assinatura.status === "canceled") continue;

      rows.push({
        stripeSubId: assinatura.id,
        stripeCustomerId:
          typeof assinatura.customer === "string"
            ? assinatura.customer
            : (assinatura.customer?.id ?? null),
        comportamento: pausa.behavior ?? null,
        retomaEm: pausa.resumes_at ? new Date(pausa.resumes_at * 1000) : null,
        status: assinatura.status,
      });
    }

    if (!lista.has_more) return { rows, varreduraCompleta: true, examinadas };
    cursor = lista.data[lista.data.length - 1]?.id ?? null;
    if (!cursor) return { rows, varreduraCompleta: true, examinadas };
  }

  return { rows, varreduraCompleta: false, examinadas };
}
