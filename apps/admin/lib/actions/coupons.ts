"use server";

import { createHash } from "node:crypto";
import {
  CreateCouponSchema,
  DeactivateCouponSchema,
  ListCouponsSchema,
  carimboForaDaJanela,
  redeemByNoPassado,
  type CreateCouponInput,
  type ListCouponsResult,
  type ListOrphanCouponsResult,
  type OrphanCouponRow,
} from "@repo/contracts";
import { requireAdminContext } from "@/lib/admin-context";
import { recordAdminAudit } from "@/lib/admin-audit";
import { readCouponCreationIds } from "@/lib/business-data-access";
import {
  ADMIN_COUPON_LIST_LIMIT,
  ADMIN_COUPON_RECONCILE_LIMIT,
  ADMIN_COUPON_WRITE_LIMIT,
  ADMIN_RATE_LIMIT_MSG,
  rateLimit,
} from "@/lib/rate-limit";
import {
  StripeAdminError,
  createStripeCoupon,
  deactivateStripePromotionCode,
  findStripePromotionCode,
  getStripeMode,
  listStripeCoupons,
  listStripeCouponsByOrigin,
} from "@/lib/stripe-admin";
import type { AdminActionResult } from "./clients";

/**
 * Server Actions dos CUPONS (Sprint 4, Feature 4.1) — D51 e D54.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE TORNA ESTE ARQUIVO DIFERENTE DOS OUTROS DO PAINEL
 *
 * Todas as outras actions escrevem no NOSSO banco, com transação e constraint
 * embaixo. Estas escrevem numa CONTA DE COBRANÇA de terceiro, sem transação,
 * sem constraint e — por D51 — sem nenhuma cópia local para conferir depois.
 * Não existe rollback. O que sai daqui e chega ao Stripe fica.
 *
 * As três consequências práticas, todas visíveis no código abaixo:
 *
 *   1. TUDO que dá para recusar sem rede é recusado sem rede (Zod → 400; prazo
 *      no passado → 422). Toda ida à rede é uma chance de meia-escrita.
 *   2. A idempotência é EXPLÍCITA e determinística — `stripe-admin.ts` roda com
 *      `maxNetworkRetries: 0`, então um retry só é seguro porque a chave é a
 *      mesma.
 *   3. A auditoria é a ÚNICA memória que temos de que um cupom nasceu aqui. Se
 *      ela falhar depois do Stripe confirmar, o resultado não é "log faltando":
 *      é um DESCONTO ATIVO que ninguém sabe que existe. Ver `createCoupon`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * CAMADAS
 *
 * A action ORQUESTRA. O Zod valida a borda, o Stripe é falado SÓ por
 * `lib/stripe-admin.ts` e o banco SÓ por `lib/business-data-access.ts`. Este
 * arquivo NUNCA importa `@repo/db` nem `stripe` direto — `check-admin-access.mjs`
 * falha o lint se tocar.
 *
 * ⚠️ `requireAdminContext()` fica FORA de todo `try/catch`: ele sinaliza a
 * ausência de sessão com `redirect()`, exceção de controle do Next — engoli-la
 * transformaria "sem sessão" em "erro interno".
 *
 * ─────────────────────────────────────────────────────────────────────────
 * SEM RBAC, POR DECISÃO (D54)
 *
 * Qualquer `AdminUser` autenticado com 2FA cria, lista e desativa cupom. Com
 * três sócios não há "menor confiança" para separar. O que substitui o RBAC
 * aqui é a trilha: toda ação grava QUEM fez, com o payload inteiro. O gatilho
 * que reverte é DIV1 — antes de a primeira pessoa não-sócia ganhar conta no
 * painel, o RBAC precisa existir.
 */

/** Chave por admin — nunca por IP: três sócios na mesma rede se atropelariam. */
const chave = (acao: string, adminUserId: string) => `cupom:${acao}:${adminUserId}`;

/** O 429 do contrato, numa forma só. */
function limiteEstourado<T>(): AdminActionResult<T> {
  return { ok: false, code: "rate_limit", error: ADMIN_RATE_LIMIT_MSG };
}

/**
 * Traduz uma falha do Stripe em resposta do painel, POR CÓDIGO.
 *
 * A regra que a `api_spec` cobra é literal: "erro TRADUZIDO, nunca a mensagem
 * crua da API". Nenhuma string do SDK atravessa esta função — o que chega ao
 * cliente é escrito aqui, em português, e o original vai inteiro para o log.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A RÉGUA DE QUEM ERROU: 502 É DELES, 500 É NOSSO
 *
 * As quatro actions usavam os dois códigos para o MESMO tipo de falha — 502 na
 * criação e na desativação, 500 na listagem e na reconciliação — o que fazia o
 * código de erro dizer qual função quebrou em vez de o que quebrou. A régua
 * agora é uma, e vale nas quatro:
 *
 *   502 (`bad_gateway`) .. a falha veio do STRIPE. Rede, timeout, 5xx,
 *                          credencial recusada, rate limit deles. Nós fizemos a
 *                          nossa parte; o gateway não respondeu. É o significado
 *                          literal de "bad gateway", e é o que diz a quem lê o
 *                          log que não adianta procurar defeito no painel.
 *   500 (`internal`) ..... a falha foi NOSSA. Auditoria que não gravou, banco
 *                          fora, defeito de código. Fica reservado para isso —
 *                          e é por isso que o passo 5 de `createCoupon` (Stripe
 *                          OK, trilha não gravada) continua sendo 500: ali quem
 *                          falhou foi o nosso lado, depois de o Stripe cumprir.
 *
 * ⚠️ DIVERGÊNCIA CONSCIENTE COM A `api_spec`. Ela lista `500: "Stripe
 * indisponível"` em `listCoupons`, `deactivateCoupon` e `listOrphanCoupons`.
 * Está uniformizado como 502 aqui de propósito — o `docs-writer` concilia a SPEC
 * no fechamento do sprint. Manter os dois códigos para a mesma causa era o
 * achado; escolher o que a SPEC diz seria trocar o achado de lugar, porque aí a
 * criação (502) é que ficaria fora do padrão.
 *
 * ⚠️ O ramo `auth` NÃO pode virar erro genérico. Uma restricted key rotacionada,
 * revogada ou vencida derruba a tela de cupons de um jeito indistinguível de "o
 * Stripe está fora" — e as duas coisas pedem providências opostas (esperar ×
 * gerar chave nova). Por isso ele tem log próprio, com `ALERTA` no texto, e uma
 * mensagem que manda conferir a credencial.
 */
function traduzirFalhaDoStripe<T>(
  contexto: string,
  error: unknown,
  quandoFalhaGenerica: { error: string },
): AdminActionResult<T> {
  const kind = error instanceof StripeAdminError ? error.kind : "desconhecido";

  if (kind === "auth") {
    console.error(
      `[admin] ALERTA DE CREDENCIAL (${contexto}): o Stripe recusou a chave do painel ` +
        "(inválida, revogada, expirada ou sem permissão para esta operação). " +
        "Confira STRIPE_ADMIN_RESTRICTED_KEY — não é indisponibilidade do Stripe.",
      error,
    );
    return {
      ok: false,
      code: "bad_gateway",
      error:
        "A credencial do Stripe foi recusada. Nada foi alterado — avise quem cuida " +
        "das chaves antes de tentar de novo.",
    };
  }

  if (kind === "rate_limit") {
    console.warn(`[admin] ${contexto}: rate limit do Stripe`, error);
    return {
      ok: false,
      code: "rate_limit",
      error: "O Stripe pediu para diminuir o ritmo. Espere alguns instantes e tente de novo.",
    };
  }

  if (kind === "idempotencia") {
    /*
     * `idempotency_error`: a MESMA chave está em voo (dois submits da mesma
     * confirmação) ou já foi usada com outro corpo. Ramo próprio porque o
     * desfecho mais provável é SUCESSO — o primeiro submit ganhou a corrida e
     * está criando o cupom agora. Cair no genérico faria a pessoa ler "não foi
     * possível criar" logo depois de criar, e tentar de novo; com carimbo novo,
     * o retry vira um SEGUNDO desconto ativo.
     */
    console.warn(`[admin] ${contexto}: chave de idempotência em uso (submit duplo)`, error);
    return {
      ok: false,
      code: "conflict",
      error:
        "Esta mesma operação já foi enviada e está sendo processada. NÃO repita — " +
        "atualize a lista de cupons para conferir o resultado.",
    };
  }

  console.error(`[admin] ${contexto} falhou`, error);
  /*
   * A RÉGUA, MECÂNICA em vez de escrita em cada call-site: só quem veio do
   * Stripe (`StripeAdminError`) vira 502. Qualquer outra exceção que chegue aqui
   * é NOSSA — uma auditoria que não gravou, uma leitura de banco que caiu — e sai
   * como 500. Deixar o código a cargo de quem chama foi como as quatro actions
   * acabaram divergindo entre si para a mesma causa.
   */
  const code = error instanceof StripeAdminError ? "bad_gateway" : "internal";
  return { ok: false, code, error: quandoFalhaGenerica.error };
}

/* ── listCoupons() ────────────────────────────────────────────────────────── */

export type ListCouponsData = ListCouponsResult;

/**
 * Lista os cupons do Stripe para a seção de cupons da tela de planos.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * `coupons.viewed` É GRAVADO ANTES DA CHAMADA AO STRIPE
 *
 * Mesmo invariante das leituras de `business-data-access.ts` ("audita antes de
 * devolver o dado"), aplicado a uma leitura que não é de banco. Se a auditoria
 * falhar, o Stripe nem é consultado — fail-closed (invariante 8 do AGENTS.md).
 * Auditar DEPOIS deixaria uma leitura sem rastro sempre que a gravação falhasse,
 * que é exatamente o caso em que o rastro importa.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * `modo` VEM JUNTO DA LISTA, NÃO DE UMA CHAMADA SEPARADA
 *
 * Casos alternativos da SPEC: "criar cupom achando que é produção e não ser é
 * erro caro". Se o modo viesse de outro lugar, existiria um instante em que a
 * tabela está na tela e o badge ainda não — e é nesse instante que alguém clica.
 * Vindo no mesmo payload, os dois aparecem juntos ou nenhum aparece.
 *
 * PAGINAÇÃO POR CURSOR: `nextCursor` é o id do último item, não um número de
 * página. Ver `listStripeCoupons`.
 */
export async function listCoupons(input: unknown): Promise<AdminActionResult<ListCouponsData>> {
  const ctx = await requireAdminContext();
  if (!(await rateLimit(chave("listar", ctx.adminUserId), ADMIN_COUPON_LIST_LIMIT))) {
    return limiteEstourado();
  }

  const parsed = ListCouponsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Parâmetros de listagem inválidos.",
    };
  }

  try {
    await recordAdminAudit({
      adminUserId: ctx.adminUserId,
      action: "coupons.viewed",
      metadata: { cursor: parsed.data.cursor },
    });

    const modo = getStripeMode();
    const pagina = await listStripeCoupons({ startingAfter: parsed.data.cursor });
    return {
      ok: true,
      data: {
        modo,
        rows: pagina.rows,
        hasMore: pagina.hasMore,
        nextCursor: pagina.nextCursor,
      },
    };
  } catch (error) {
    // O `try` cobre a auditoria E a leitura do Stripe, e os dois erros não têm o
    // mesmo dono: 502 quando o Stripe não respondeu, 500 quando foi a nossa
    // gravação que caiu. Quem decide é `traduzirFalhaDoStripe`, pelo tipo do
    // erro — ver a régua no docblock de lá.
    return traduzirFalhaDoStripe("listCoupons", error, {
      error: "Não foi possível carregar os cupons agora. Tente de novo.",
    });
  }
}

/* ── createCoupon() ───────────────────────────────────────────────────────── */

export interface CreateCouponData {
  couponId: string;
  promotionCode: string;
}

/**
 * Cria um cupom no Stripe (Feature 4.1). A operação de MAIOR RISCO do sprint:
 * escreve desconto em cobrança real, sem tabela local e sem rollback.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ORDEM ESTRITA, E O QUE ACONTECE EM CADA FALHA
 *
 *   0. Zod ..................................................... 400 (validation)
 *      Percentual E valor juntos, ou nenhum; `repeating` sem meses; código fora
 *      de A-Z0-9. NUNCA toca o Stripe — os dois acceptance criteria do sprint
 *      são literalmente isto.
 *   1. Valor implausível ....................................... 422 (unprocessable)
 *      `redeemBy` no passado e carimbo fora da janela (1h para trás, 5min para
 *      frente — ver `carimboForaDaJanela`). NUNCA toca o Stripe.
 *   2. Rate limit .............................................. 429 (rate_limit)
 *   3. Pré-checagem do código existente ........................ 409 (conflict)
 *      Uma leitura, para dar mensagem boa no caso comum.
 *   4. Stripe: cria o Coupon e o Promotion Code, com idempotencyKey determinística.
 *        falhou por duplicado (corrida) ....................... 409 (conflict)
 *        falhou por outro motivo .............................. 502 (bad_gateway)
 *   5. `recordAdminAudit("coupon.created")` com o payload INTEIRO.
 *        falhou DEPOIS do Stripe confirmar .................... 500 (internal),
 *        ÓRFÃO — ver abaixo.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE O PRAZO NO PASSADO É 422 E NÃO 400 (o mesmo corte de `plans.ts`)
 *
 * O Zod valida FORMA: `redeemBy` é um ISO 8601 válido, e continua sendo válido
 * se apontar para 2020. O que está errado é o VALOR em relação ao instante
 * atual — que não é parte do payload. Um schema que consultasse o relógio seria
 * não-determinístico e intestável (ver `redeemByNoPassado`, em
 * `@repo/contracts/coupon`, que recebe "agora" como parâmetro justamente por
 * isso). É o mesmo corte que `plans.ts` faz com a faixa de preço: forma no Zod
 * (400), plausibilidade na action (422).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A ARMADILHA DA IDEMPOTÊNCIA — e por que `criadoEm` vem do CLIENTE
 *
 * A `idempotencyKey` é um sha256 determinístico do payload INTEIRO, `criadoEm`
 * incluído. O carimbo nasce no navegador, quando o admin confirma a etapa 2 do
 * diálogo.
 *
 * Se o servidor carimbasse com `Date.now()`, um retry da MESMA confirmação
 * mandaria um corpo DIFERENTE (o relógio andou) — e aí, ou a chave muda junto e
 * nasce um SEGUNDO cupom ativo, ou a chave fica igual e o Stripe devolve
 * `idempotency_error`. Com o carimbo do cliente: retry da mesma confirmação =
 * mesmo corpo = mesma chave = mesmo cupom; confirmação NOVA = carimbo novo =
 * cupom novo.
 *
 * ⚠️ `metadata.criadoEm` NÃO É A HORA OFICIAL DA CRIAÇÃO. Ele vem de um relógio
 * que o servidor não controla. A hora confiável é o `createdAt` da
 * `AdminAuditLog`, gravado server-side. Quem investigar um cupom deve datar pelo
 * `createdAt` e usar o `criadoEm` só para ACHAR a linha correspondente.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ O ÓRFÃO — o cenário de `plans.ts:188-211`, só que pior
 *
 * Lá, uma falha depois do Stripe deixava um Price órfão: um preço que ninguém
 * cobra, porque o web resolve preço pela nossa cópia. Aqui não há cópia (D51), e
 * o que sobra é um CÓDIGO DE DESCONTO ATIVO — resgatável por qualquer cliente
 * que o receba, sem nenhuma linha nossa dizendo que ele existe.
 *
 * Por isso a resposta de erro é explícita em duas coisas que a pessoa precisa
 * saber e não teria como deduzir: que o cupom PODE ter sido criado, e que ela
 * NÃO deve repetir a operação (repetir com carimbo novo criaria um segundo).
 * O `console.error` leva tudo o que a reconciliação precisa para achar o órfão.
 */
export async function createCoupon(
  input: unknown,
): Promise<AdminActionResult<CreateCouponData>> {
  const ctx = await requireAdminContext();

  // 0 — forma (400). Nenhum byte sai para a rede antes disto passar.
  const parsed = CreateCouponSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Dados do cupom inválidos.",
    };
  }
  const dados = parsed.data;

  // 1 — valor implausível (422). Também sem tocar o Stripe.
  const agora = new Date();
  if (redeemByNoPassado(dados.redeemBy, agora)) {
    return {
      ok: false,
      code: "unprocessable",
      error: "A data de validade já passou. Escolha uma data futura ou deixe sem prazo.",
    };
  }
  if (carimboForaDaJanela(dados.criadoEm, agora)) {
    // A janela é ASSIMÉTRICA (1h para trás, 5min para frente) e menor que a
    // retenção de ~24h da chave de idempotência do Stripe, com folga: no limite
    // exato da retenção a garantia já venceu, e validar até lá seria autorizar
    // justamente o reenvio que a checagem existe para barrar. Para frente só se
    // tolera skew de relógio — um carimbo adiantado ALARGA o vazio, então
    // generosidade ali é o oposto de proteção.
    return {
      ok: false,
      code: "unprocessable",
      error:
        "Esta confirmação expirou (ou o relógio do computador está fora de hora). " +
        "Feche e abra o formulário de novo antes de criar o cupom.",
    };
  }

  // 2 — teto de chamadas (429). Depois do Zod porque o custo aqui é a REDE, e a
  //     rede só é tocada a partir do passo 3.
  if (!(await rateLimit(chave("criar", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT))) {
    return limiteEstourado();
  }

  // 3 — pré-checagem (409). Uma leitura barata para dar mensagem boa no caso
  //     comum; NÃO elimina a corrida (ver o catch do passo 4).
  try {
    const existente = await findStripePromotionCode(dados.code);
    if (existente) {
      return {
        ok: false,
        code: "conflict",
        error: `Já existe um cupom com o código ${dados.code}. Escolha outro código.`,
      };
    }
  } catch (error) {
    return traduzirFalhaDoStripe("createCoupon (pré-checagem)", error, {
      error:
        "Não foi possível consultar os cupons no Stripe. Nada foi criado — tente de novo.",
    });
  }

  const idempotencyKey = buildCouponIdempotencyKey(dados);

  // 4 — Stripe (409 no duplicado, 502 no resto).
  let criado: { couponId: string; promotionCode: string };
  try {
    criado = await createStripeCoupon({
      code: dados.code,
      percentOff: dados.percentOff,
      amountOffCents: dados.amountOffCents,
      duration: dados.duration,
      durationInMonths: dados.durationInMonths,
      maxRedemptions: dados.maxRedemptions,
      redeemBy: dados.redeemBy,
      primeiraCompraApenas: dados.primeiraCompraApenas,
      adminUserId: ctx.adminUserId,
      criadoEm: dados.criadoEm,
      idempotencyKey,
    });
  } catch (error) {
    const parcial = error instanceof StripeAdminError ? error.parcial : undefined;
    if (parcial?.couponId) {
      /*
       * O Coupon nasceu e o Promotion Code não. Sem código de resgate ninguém
       * desconta nada no checkout — é o desfecho menos ruim de uma falha no
       * meio —, mas ele existe na conta e não tem trilha.
       */
      console.error(
        "[admin] INCONSISTÊNCIA (createCoupon): Coupon criado no Stripe mas o " +
          "Promotion Code FALHOU. O cupom existe e NÃO é resgatável (sem código). " +
          "Reconciliar manualmente pelo id abaixo.",
        {
          couponId: parcial.couponId,
          code: dados.code,
          adminUserId: ctx.adminUserId,
          criadoEm: dados.criadoEm,
          error,
        },
      );

      /*
       * ⚠️ E A TRILHA TAMBÉM RECEBE UMA LINHA — `stdout` não é trilha.
       *
       * O acceptance criterion é "toda ação no `AdminAuditLog` com payload
       * completo", e esta operação MUDOU A CONTA DE COBRANÇA: um Coupon existe
       * hoje que não existia antes. Antes daqui, o único registro era um
       * `console.error` — que não se consulta, não se filtra por ação e some com
       * a retenção de log do provedor.
       *
       * ⚠️ LITERAL PRÓPRIA, e nunca `coupon.created`. Reusar aquela ação faria o
       * `couponId` entrar em `readCouponCreationIds()`, e o cupom parcial
       * deixaria de aparecer no cruzamento da reconciliação — a linha ESCONDERIA
       * o problema em vez de registrá-lo. Com literal própria, ele continua
       * órfão aos olhos do cruzamento (lado `sem_codigo`) E tem registro.
       *
       * A gravação vai em `try/catch` PRÓPRIO, ao contrário do passo 5: aqui já
       * estamos no caminho de erro, e uma auditoria que falhe não pode trocar o
       * 502 do Stripe por um 500 que apaga a causa real. Se ela falhar, o
       * `console.error` acima continua sendo a última memória — e o log diz.
       */
      try {
        await recordAdminAudit({
          adminUserId: ctx.adminUserId,
          action: "coupon.creation_partial",
          metadata: {
            couponId: parcial.couponId,
            // Não há `promotionCode`: o código é justamente o que não nasceu.
            code: dados.code,
            percentOff: dados.percentOff,
            amountOffCents: dados.amountOffCents,
            duration: dados.duration,
            durationInMonths: dados.durationInMonths,
            maxRedemptions: dados.maxRedemptions,
            redeemBy: dados.redeemBy,
            primeiraCompraApenas: dados.primeiraCompraApenas,
            criadoEm: dados.criadoEm,
            idempotencyKey,
            modo: getStripeMode(),
            falha: error instanceof StripeAdminError ? error.kind : "desconhecido",
          },
        });
      } catch (erroDaTrilha) {
        console.error(
          "[admin] INCONSISTÊNCIA CRÍTICA (createCoupon): Coupon parcial criado no " +
            "Stripe e a linha `coupon.creation_partial` NÃO foi gravada. Só o log " +
            "acima sabe que este cupom existe.",
          { couponId: parcial.couponId, code: dados.code, erroDaTrilha },
        );
      }
    }

    if (error instanceof StripeAdminError && error.kind === "conflict") {
      // Escapou da pré-checagem: outra confirmação criou o mesmo código no meio.
      console.warn("[admin] createCoupon: código duplicado (corrida)", {
        code: dados.code,
        adminUserId: ctx.adminUserId,
      });
      return {
        ok: false,
        code: "conflict",
        error: `Já existe um cupom com o código ${dados.code}. Escolha outro código.`,
      };
    }

    return traduzirFalhaDoStripe("createCoupon", error, {
      error:
        "Não foi possível criar o cupom no Stripe. Confira a lista antes de tentar de novo.",
    });
  }

  // 5 — auditoria com o payload INTEIRO. Falha aqui = ÓRFÃO ATIVO (ver docblock).
  try {
    await recordAdminAudit({
      adminUserId: ctx.adminUserId,
      action: "coupon.created",
      /*
       * O payload INTEIRO, mais o que o Stripe devolveu. `couponId` e
       * `promotionCode` são a CHAVE DO CRUZAMENTO da reconciliação — sem eles,
       * `listOrphanCoupons` não tem como dizer que este cupom tem dono.
       *
       * Nada aqui é dado de paciente nem de clínica: é configuração comercial.
       * `criadoEm` é o carimbo do cliente (correlação); a hora oficial é o
       * `createdAt` desta própria linha.
       */
      metadata: {
        couponId: criado.couponId,
        promotionCode: criado.promotionCode,
        code: dados.code,
        percentOff: dados.percentOff,
        amountOffCents: dados.amountOffCents,
        duration: dados.duration,
        durationInMonths: dados.durationInMonths,
        maxRedemptions: dados.maxRedemptions,
        redeemBy: dados.redeemBy,
        primeiraCompraApenas: dados.primeiraCompraApenas,
        criadoEm: dados.criadoEm,
        idempotencyKey,
        modo: getStripeMode(),
      },
    });
  } catch (error) {
    console.error(
      "[admin] INCONSISTÊNCIA CRÍTICA (createCoupon): cupom CRIADO no Stripe e " +
        "auditoria NÃO gravada. É um DESCONTO ATIVO sem trilha — reconciliar já.",
      {
        couponId: criado.couponId,
        promotionCode: criado.promotionCode,
        code: dados.code,
        percentOff: dados.percentOff,
        amountOffCents: dados.amountOffCents,
        duration: dados.duration,
        durationInMonths: dados.durationInMonths,
        maxRedemptions: dados.maxRedemptions,
        redeemBy: dados.redeemBy,
        primeiraCompraApenas: dados.primeiraCompraApenas,
        adminUserId: ctx.adminUserId,
        criadoEm: dados.criadoEm,
        idempotencyKey,
        error,
      },
    );
    return {
      ok: false,
      code: "internal",
      error:
        `O cupom ${dados.code} PODE ter sido criado no Stripe, mas não conseguimos ` +
        "registrar a operação. NÃO repita — confira a lista de cupons; o incidente " +
        "foi registrado para reconciliação manual.",
    };
  }

  return {
    ok: true,
    data: { couponId: criado.couponId, promotionCode: criado.promotionCode },
  };
}

/**
 * Chave de idempotência do cupom: sha256 determinístico do payload INTEIRO.
 *
 * Todos os campos entram, `criadoEm` incluído — ver a armadilha no docblock de
 * `createCoupon`. A serialização é EXPLÍCITA (campo a campo, em ordem fixa) e
 * não `JSON.stringify(dados)`: a ordem das chaves de um objeto que passou por
 * `safeParse` não é contrato, e um dia em que ela mudasse a chave mudaria junto
 * — fazendo um retry legítimo criar um segundo cupom, silenciosamente.
 *
 * SEM `Date.now()`. A estabilidade por confirmação é o ponto inteiro.
 */
function buildCouponIdempotencyKey(dados: CreateCouponInput): string {
  const material = [
    dados.code,
    dados.percentOff ?? "",
    dados.amountOffCents ?? "",
    dados.duration,
    dados.durationInMonths ?? "",
    dados.maxRedemptions ?? "",
    dados.redeemBy ?? "",
    /*
     * A trava do B42 entra no material, e não é detalhe: dois cupons que só
     * diferem nela são cupons DIFERENTES (um resgatável por quem já paga, o
     * outro não), e a restrição é imutável depois de criada. Sem este campo aqui,
     * corrigir a escolha logo depois de errá-la — mesmo código, mesmo desconto,
     * mesmo carimbo, trava trocada — colidiria na MESMA chave, e o Stripe
     * devolveria o cupom ERRADO como se tivesse criado o certo.
     */
    dados.primeiraCompraApenas ? "1" : "0",
    dados.criadoEm,
  ].join("|");
  const digest = createHash("sha256").update(material).digest("hex").slice(0, 32);
  return `admin-coupon-${digest}`;
}

/* ── deactivateCoupon() ───────────────────────────────────────────────────── */

/**
 * Desativa um cupom: seta `active=false` no PROMOTION CODE.
 *
 * ⚠️ NUNCA DELETA O COUPON. Deletar mexe na regra de desconto que as assinaturas
 * vigentes apontam; desativar o código só fecha a porta de entrada. Quem já
 * resgatou MANTÉM o desconto — a confirmação da tela precisa dizer isso com
 * todas as letras, senão alguém desativa achando que parou a cobrança com
 * desconto de quem já está dentro, e só descobre na fatura seguinte.
 *
 *   - código ausente/malformado ................. 400 (validation)
 *   - código não existe ......................... 404 (not_found)
 *   - código já está inativo .................... 422 (unprocessable)
 *   - teto de chamadas .......................... 429 (rate_limit)
 *   - Stripe falhou ............................. 502 (bad_gateway)
 *   - auditoria falhou depois da desativação .... 500 (internal), registrado
 *
 * O 422 do "já inativo" não é preciosismo: sem ele, clicar duas vezes devolveria
 * sucesso nas duas, e a pessoa não teria como distinguir "eu desativei agora" de
 * "isto já estava desativado desde ontem, por outra pessoa".
 */
export async function deactivateCoupon(input: unknown): Promise<AdminActionResult<null>> {
  const ctx = await requireAdminContext();

  const parsed = DeactivateCouponSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Código de cupom inválido.",
    };
  }
  const { promotionCode } = parsed.data;

  if (!(await rateLimit(chave("desativar", ctx.adminUserId), ADMIN_COUPON_WRITE_LIMIT))) {
    return limiteEstourado();
  }

  let alvo: Awaited<ReturnType<typeof findStripePromotionCode>>;
  try {
    alvo = await findStripePromotionCode(promotionCode);
  } catch (error) {
    return traduzirFalhaDoStripe("deactivateCoupon (busca)", error, {
      error: "Não foi possível consultar o cupom no Stripe. Nada foi alterado.",
    });
  }

  if (!alvo) {
    return {
      ok: false,
      code: "not_found",
      error: `Não existe cupom com o código ${promotionCode}.`,
    };
  }
  if (!alvo.ativo) {
    return {
      ok: false,
      code: "unprocessable",
      error: `O cupom ${promotionCode} já está desativado.`,
    };
  }

  try {
    await deactivateStripePromotionCode(alvo.promotionCodeId);
  } catch (error) {
    return traduzirFalhaDoStripe("deactivateCoupon", error, {
      error: "Não foi possível desativar o cupom no Stripe. Nada foi alterado.",
    });
  }

  try {
    await recordAdminAudit({
      adminUserId: ctx.adminUserId,
      action: "coupon.deactivated",
      // Payload completo: o estado do cupom NO MOMENTO da desativação. Contagem
      // de resgates inclusa de propósito — é o número que uma investigação
      // futura vai querer ("quantos entraram antes de fecharem?"), e ele não
      // para de crescer no Stripe depois, porque a porta fechou.
      metadata: {
        promotionCode: alvo.promotionCode,
        promotionCodeId: alvo.promotionCodeId,
        couponId: alvo.couponId,
        desconto: alvo.desconto,
        duracao: alvo.duracao,
        resgatesNoMomento: alvo.resgates,
        maxResgates: alvo.maxResgates,
        validoAte: alvo.validoAte,
        modo: getStripeMode(),
      },
    });
  } catch (error) {
    // Menos grave que o órfão da criação (a porta está FECHADA, não aberta), mas
    // ainda é uma mudança de cobrança sem trilha. Registra e devolve erro
    // honesto: repetir aqui é seguro, e a resposta diz isso.
    console.error(
      "[admin] INCONSISTÊNCIA (deactivateCoupon): cupom DESATIVADO no Stripe e " +
        "auditoria NÃO gravada.",
      {
        promotionCode: alvo.promotionCode,
        promotionCodeId: alvo.promotionCodeId,
        couponId: alvo.couponId,
        adminUserId: ctx.adminUserId,
        error,
      },
    );
    return {
      ok: false,
      code: "internal",
      error:
        `O cupom ${promotionCode} foi desativado no Stripe, mas não conseguimos ` +
        "registrar a operação. Atualize a lista para conferir — o incidente foi registrado.",
    };
  }

  return { ok: true, data: null };
}

/* ── listOrphanCoupons() ──────────────────────────────────────────────────── */

export type ListOrphanCouponsData = ListOrphanCouponsResult;

/**
 * Lista os cupons ÓRFÃOS: nasceram no painel (`metadata.origem === "admin"` no
 * Stripe) e NÃO têm linha `coupon.created` correspondente na `AdminAuditLog`.
 *
 * É a mitigação obrigatória de D51. Sem tabela local, esta é a única forma de
 * descobrir um desconto ativo que ninguém registrou — o desfecho do passo 5 de
 * `createCoupon` quando a auditoria falha depois do Stripe confirmar.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O CRUZAMENTO
 *
 *   lado A: `listStripeCouponsByOrigin()` — varre o Stripe e devolve os cupons
 *           de origem `admin` pelos DOIS caminhos (promotion codes existentes e
 *           Coupons sem código nenhum). Teto de páginas explícito lá.
 *   lado B: `readCouponCreationIds()` — os `couponId` que TÊM linha
 *           `coupon.created` na trilha (mora em `business-data-access.ts` pela
 *           invariante 7; é a PRIMEIRA leitura da `AdminAuditLog` no painel).
 *
 * Órfão = está em A e não está em B.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * DOIS TIPOS DE ÓRFÃO, E A DIFERENÇA IMPORTA PARA QUEM VAI AGIR
 *
 *   `sem_trilha` .... existe código de resgate e não existe linha de auditoria.
 *                     É o passo 5 desta action falhando depois de o Stripe
 *                     confirmar: um DESCONTO ATIVO que ninguém registrou.
 *   `sem_codigo` .... o Coupon nasceu e o Promotion Code falhou (criação
 *                     PARCIAL). Ninguém resgata — não há o que digitar no
 *                     checkout —, mas o cupom está na conta. Ele tem linha
 *                     `coupon.creation_partial`, que é deliberadamente uma ação
 *                     DIFERENTE de `coupon.created`: se fosse a mesma, o
 *                     `couponId` entraria no lado B e o cupom parcial sumiria
 *                     deste cruzamento — a trilha esconderia o defeito.
 *
 * A varredura só olhava promotion codes até o gate `testar-sistema:falhas`, e
 * por isso enxergava só o primeiro tipo. Isso vale para TODA falha do segundo
 * passo da criação, não só a rara.
 *
 * A comparação é por `couponId`, e não pelo código: o código pode ser
 * reaproveitado depois de uma desativação (o Stripe só exige unicidade entre
 * códigos ATIVOS), então cruzar por ele casaria linhas de cupons diferentes — o
 * pior tipo de falso negativo, porque esconde um órfão em vez de inventar um.
 *
 * ⚠️ ESTA É UMA LEITURA, NÃO UMA CORREÇÃO. Reconciliação automática (DIV5) está
 * fora do escopo do sprint por decisão: apagar sozinho um cupom que "parece"
 * órfão é destruir cobrança com base numa heurística. A tela lista; o humano age.
 *
 * `varreduraCompleta: false` significa que o teto de páginas foi atingido e há
 * cupons NÃO examinados. A tela precisa mostrar isso — lista vazia com varredura
 * incompleta não é "não há órfãos", é "não olhei tudo".
 */
export async function listOrphanCoupons(): Promise<AdminActionResult<ListOrphanCouponsData>> {
  const ctx = await requireAdminContext();
  if (!(await rateLimit(chave("reconciliar", ctx.adminUserId), ADMIN_COUPON_RECONCILE_LIMIT))) {
    return limiteEstourado();
  }

  try {
    await recordAdminAudit({
      adminUserId: ctx.adminUserId,
      action: "coupons.reconciliation_viewed",
    });

    const [doStripe, comTrilha] = await Promise.all([
      listStripeCouponsByOrigin(),
      readCouponCreationIds(),
    ]);

    const orfaos: OrphanCouponRow[] = doStripe.rows.filter(
      (linha) => !comTrilha.has(linha.couponId),
    );

    if (orfaos.length > 0) {
      // Órfão encontrado é incidente, não estatística: vai para o log do
      // servidor também, porque a tela pode não ser aberta por dias e o alerta
      // não pode depender de alguém estar olhando.
      //
      // Os dois tipos são CONTADOS separado no texto: só `sem_trilha` é desconto
      // resgatável, e um alerta que somasse os dois faria quem lê o log tratar
      // uma limpeza de cupom parcial com a mesma urgência de um desconto solto.
      const semTrilha = orfaos.filter((o) => o.tipo === "sem_trilha").length;
      const semCodigo = orfaos.length - semTrilha;
      console.error(
        `[admin] RECONCILIAÇÃO: ${orfaos.length} cupom(ns) do painel SEM linha de ` +
          `auditoria — ${semTrilha} resgatável(is) sem trilha, ` +
          `${semCodigo} sem código de resgate (criação parcial).`,
        { orfaos, varreduraCompleta: doStripe.varreduraCompleta },
      );
    }

    return {
      ok: true,
      data: { orfaos, varreduraCompleta: doStripe.varreduraCompleta },
    };
  } catch (error) {
    return traduzirFalhaDoStripe("listOrphanCoupons", error, {
      error: "Não foi possível conferir os cupons órfãos agora. Tente de novo.",
    });
  }
}
