import { z } from "zod";

/**
 * Contratos dos CUPONS DE DESCONTO (SPEC-ADMIN-OPERACAO Sprint 4, D51/D54).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO É O CORAÇÃO DO SPRINT
 *
 * D51 decidiu que NÃO existe tabela local de cupom: o Stripe é a única fonte da
 * verdade. Isso tira do caminho a rede de segurança que todo o resto do painel
 * tem — não há constraint de banco, não há transação, não há linha para
 * consultar antes de agir. O que sobra entre o formulário e uma cobrança REAL é
 * este schema.
 *
 * Daí a régua do sprint: as regras mutuamente exclusivas são recusadas AQUI,
 * antes de qualquer byte sair para a rede. Deixar o Stripe recusar pareceria
 * equivalente e não é, por três motivos:
 *
 *   1. A mensagem voltaria em inglês e com vocabulário da API (`percent_off`),
 *      que a pessoa do outro lado da tela não tem como interpretar.
 *   2. Um teste que passa porque o Stripe recusou não prova nada sobre o nosso
 *      código — prova que a rede funciona. Os dois acceptance criteria do
 *      sprint dizem "400 SEM chamar o Stripe" exatamente por isso.
 *   3. Toda ida à rede é uma chance de timeout no meio de uma escrita que
 *      cobra dinheiro. A validação de forma não tem por que assumir esse risco.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE MORA AQUI E O QUE NÃO MORA
 *
 * Mora: FORMA. Tipo, faixa estática, obrigatoriedade e as combinações que se
 * anulam (percentual × valor fixo; duração × meses).
 *
 * NÃO mora: relação com o INSTANTE atual. `redeemBy` no passado e `criadoEm`
 * fora da janela dependem de "agora", que não é parte do payload — um schema
 * que consultasse o relógio seria não-determinístico e intestável. Esses dois
 * são 422 na server action, mesmo corte que `plans.ts` faz com a faixa de preço
 * (o payload tem a forma certa; o VALOR é implausível). As funções puras
 * `redeemByNoPassado` e `carimboForaDaJanela`, no fim deste arquivo, são a
 * regra — a action só decide o código HTTP.
 */

/* ── Tetos e formato ──────────────────────────────────────────────────── */

export const COUPON_CODE_MIN = 3;
export const COUPON_CODE_MAX = 40;

/**
 * O código é NORMALIZADO para maiúsculas, não recusado em minúsculas.
 *
 * A escolha tem consequência prática: o Stripe trata o código do promotion code
 * como case-insensitive para resgate, mas o guarda com o case que recebeu. Se
 * aceitássemos os dois, `fundador` e `FUNDADOR` seriam o MESMO cupom para quem
 * resgata e DUAS linhas diferentes na nossa tabela de auditoria — e a
 * reconciliação, que cruza texto, não fecharia. Normalizar na borda faz o que
 * está gravado, o que aparece na tela e o que o cliente digita serem a mesma
 * string.
 *
 * Hífen fica de fora (o Stripe aceitaria) porque a `api_spec` do sprint diz
 * `A-Z0-9` e cupom se dita por telefone: hífen vira "menos", "traço" ou nada.
 */
export const COUPON_CODE_RE = /^[A-Z0-9]+$/;

/**
 * Teto de meses de um cupom `repeating`.
 *
 * Não é limite do Stripe — é limite de erro de digitação. Um desconto recorrente
 * de 120 meses é indistinguível de "para sempre" na vida da empresa, e a única
 * forma de esse número aparecer num formulário é alguém ter digitado meses onde
 * pensava dias. Quem quiser desconto permanente tem `duration: "forever"`, que
 * é explícito e aparece assim na tela.
 */
export const COUPON_DURATION_MONTHS_MAX = 36;

/**
 * Teto de sanidade do desconto em valor fixo (R$ 100.000,00 em centavos).
 *
 * Mesma faixa de `PLAN_PRICE_MAX_CENTS`: um abatimento maior que o preço mais
 * caro que o catálogo consegue ter é, na prática, "assinatura de graça" escrito
 * de um jeito que ninguém lê como tal. É teto ESTÁTICO (não depende de nada
 * fora do payload), por isso fica no Zod e sai como 400.
 */
export const COUPON_AMOUNT_OFF_MAX_CENTS = 10_000_000;

/**
 * Quantos cupons a listagem pede por página ao Stripe.
 *
 * ⚠️ A paginação do Stripe é por CURSOR (`starting_after`), não por offset —
 * ver `listStripeCoupons` em `apps/admin/lib/stripe-admin.ts`. Este número é
 * `limit` de página, NUNCA base de um cálculo de "página N".
 */
export const COUPON_PAGE_SIZE = 20;

/**
 * Forma de um id de cursor do Stripe (`promo_1AbC...`).
 *
 * O mesmo saneamento que a URL da tela já aplica
 * (`coupons-list-url.ts:108`), agora também na BORDA da action — porque o valor
 * não vai só para `starting_after` do Stripe: ele é copiado inteiro para o
 * `metadata` da linha `coupons.viewed` (`coupons.ts:183`). Sem o formato, um
 * link forjado com 255 caracteres livres escreve texto arbitrário numa trilha
 * append-only que vive para sempre — poluir a auditoria é barato demais para
 * uma validação que custa uma regex.
 *
 * A regex é a MESMA da tela (letras, dígitos e `_`), e não por acaso: dois
 * saneamentos diferentes para o mesmo valor produziriam um cursor que a URL
 * aceita e a action recusa, ou o contrário.
 */
export const COUPON_CURSOR_RE = /^[A-Za-z0-9_]{1,255}$/;

/**
 * Janela de tolerância do carimbo `criadoEm` — ASSIMÉTRICA, e os dois lados
 * existem por motivos diferentes.
 *
 * Ver o docblock de `criadoEm` no schema: o carimbo é do CLIENTE, e é ele que
 * torna a idempotência estável entre retries. Fora desta janela ele deixa de
 * proteger — a chave de idempotência do Stripe é retida ~24h, então um carimbo
 * mais velho que isso reenviaria o mesmo corpo com uma chave que o Stripe já
 * esqueceu, criando um SEGUNDO cupom.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * PASSADO — 1h, e NÃO as 24h da retenção
 *
 * A versão anterior aceitava até exatamente 24h, que é o tamanho da própria
 * garantia: no limite da janela a chave já venceu no Stripe e a validação ainda
 * passava, autorizando justamente o reenvio que ela existe para barrar. Uma
 * janela de validação precisa ser MENOR que a garantia que a sustenta, com
 * folga suficiente para o relógio do navegador estar errado por minutos sem
 * atrapalhar ninguém. Uma hora é ordens de grandeza acima do tempo real entre
 * confirmar a etapa 2 e a request chegar (segundos), e ordens de grandeza
 * abaixo do vencimento.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * FUTURO — 5min, e a assimetria é o ponto
 *
 * Um carimbo no futuro não protege contra NADA: o vazio de idempotência de um
 * carimbo adiantado é ainda maior (ele "vale" por mais tempo pela conta do
 * passado), então tolerar futuro com generosidade é estender o buraco em vez de
 * fechá-lo — e a tolerância é ditada pelo relógio do CLIENTE, que é exatamente
 * o que não se confia. Cinco minutos cobrem o skew de um computador
 * desincronizado; qualquer coisa além disso é relógio errado o bastante para a
 * pessoa precisar saber.
 */
export const COUPON_CARIMBO_PASSADO_MS = 60 * 60 * 1000;
export const COUPON_CARIMBO_FUTURO_MS = 5 * 60 * 1000;

/**
 * A mensagem da regra 3 do `superRefine` — cupom aberto EXIGE teto de resgates.
 *
 * Exportada, e não escrita duas vezes, porque a etapa 1 do diálogo ESPELHA a
 * validação do Zod para dar erro sem ida à rede (ver o cabeçalho de
 * `coupon-editor.tsx`). Espelho que copia texto à mão diverge no primeiro ajuste
 * de redação, e aqui a redação é a regra: a frase precisa dizer POR QUE o teto
 * passou a ser exigido, senão a pessoa lê "campo obrigatório", preenche `1` para
 * o formulário parar de reclamar e cria um cupom que não é o que ela queria.
 *
 * Duas frases de propósito: a primeira explica a consequência, a segunda oferece
 * as DUAS saídas — porque restringir a quem nunca assinou costuma ser o que a
 * pessoa realmente queria, e a mensagem tem que deixar essa porta visível.
 */
export const COUPON_TETO_SEM_TRAVA_MSG =
  "Sem a trava de primeira compra, o limite de usos é a única barreira contra o mesmo cliente resgatar o cupom de novo. Defina um limite de usos ou restrinja o cupom a quem nunca assinou.";

/* ── Enums ────────────────────────────────────────────────────────────── */

/** Espelha `Coupon.duration` do Stripe — os três valores, sem tradução. */
export const CouponDurationSchema = z.enum(["once", "repeating", "forever"]);
export type CouponDuration = z.infer<typeof CouponDurationSchema>;

export const COUPON_DURATION_LABEL: Record<CouponDuration, string> = {
  once: "uma vez",
  repeating: "por alguns meses",
  forever: "para sempre",
};

/**
 * Modo da chave do Stripe. Não é preferência de exibição: é a diferença entre
 * um cupom que desconta dinheiro de verdade e um que não desconta nada.
 */
export type StripeKeyMode = "test" | "live";

/* ── Criação ──────────────────────────────────────────────────────────── */

/**
 * Código do cupom, normalizado antes de ser medido.
 *
 * `transform` roda ANTES do `pipe`, então o comprimento e o formato são
 * conferidos sobre a string já aparada e em maiúsculas — senão `"  ab  "`
 * passaria no mínimo de 3 e viraria `"AB"` depois.
 */
const CouponCodeSchema = z
  .string()
  .transform((v) => v.trim().toUpperCase())
  .pipe(
    z
      .string()
      .min(COUPON_CODE_MIN, `O código precisa de pelo menos ${COUPON_CODE_MIN} caracteres.`)
      .max(COUPON_CODE_MAX, `O código pode ter até ${COUPON_CODE_MAX} caracteres.`)
      .regex(COUPON_CODE_RE, "O código aceita apenas letras de A a Z e números de 0 a 9."),
  );

/** ISO 8601 com fuso (o `Z` do `toISOString()` ou um offset explícito). */
const Iso8601Schema = z.iso.datetime({ offset: true });

/**
 * Criar um cupom (Feature 4.1). Este schema é o que os dois acceptance criteria
 * de "400 SEM chamar o Stripe" exercitam.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * AS TRÊS REGRAS ENTRE CAMPOS, E POR QUE ELAS SÃO `superRefine`
 *
 * 1. `percentOff` XOR `amountOffCents`. Um cupom do Stripe tem UM dos dois,
 *    nunca os dois nem nenhum. Nenhum dos dois é o caso perigoso: seria um
 *    "desconto" de zero, criado com sucesso, aplicado num checkout e sem efeito
 *    nenhum — o tipo de falha que só aparece quando o cliente reclama.
 *
 * 2. `duration: "repeating"` EXIGE `durationInMonths`; `once`/`forever` o
 *    PROÍBEM. A segunda metade não é preciosismo: mandar `duration_in_months`
 *    junto de `once` faz o Stripe recusar a request inteira, e a pessoa veria
 *    uma falha de rede em vez de "meses não se aplica a esta duração".
 *
 * 3. `primeiraCompraApenas: false` EXIGE `maxRedemptions` (ajuste da D60). As
 *    duas primeiras são regras de FORMA — o Stripe recusaria de qualquer jeito,
 *    nós só recusamos antes e em português. Esta é diferente: o Stripe aceita a
 *    combinação de bom grado, e ela é o B42 inteiro de volta sem nenhum limite
 *    (ver o bloco na implementação). É a única das três que existe porque a
 *    combinação é PERIGOSA, e não porque é malformada.
 *
 * Os três pares só existem em relação um ao outro, então são `superRefine` (que
 * enxerga o objeto inteiro) e não validação de campo. O `path` aponta o campo
 * que a tela deve marcar em vermelho.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * `criadoEm` VEM DO CLIENTE — E ISSO É DELIBERADO
 *
 * A `idempotencyKey` da criação é um sha256 determinístico do payload INTEIRO,
 * `criadoEm` incluído. O carimbo nasce quando o admin confirma a etapa 2 do
 * diálogo, no navegador.
 *
 * Se o SERVIDOR carimbasse, um retry da MESMA confirmação (duplo clique, rede
 * instável, F5) mandaria um corpo DIFERENTE — porque o relógio andou — sob uma
 * chave de idempotência derivada desse mesmo corpo. Ou a chave mudaria junto,
 * criando um SEGUNDO cupom ativo, ou ficaria igual e o Stripe devolveria
 * `idempotency_error` ("mesma chave, parâmetros diferentes"). Com o carimbo do
 * cliente: retry da mesma confirmação = mesmo corpo = mesma chave = mesmo cupom;
 * confirmação NOVA = carimbo novo = cupom novo. É exatamente a distinção que a
 * pessoa quer.
 *
 * ⚠️ `criadoEm` NÃO É FONTE DE VERDADE TEMPORAL. É um handle de correlação
 * (payload ↔ metadata do Stripe ↔ linha de auditoria), e vem de um relógio que
 * o servidor não controla. A hora CONFIÁVEL de uma criação é o `createdAt` da
 * `AdminAuditLog`, gravado no servidor. Quem for investigar um cupom deve ler o
 * `createdAt`; `metadata.criadoEm` serve para ACHAR a linha, não para datá-la.
 */
export const CreateCouponSchema = z
  .object({
    code: CouponCodeSchema,
    /**
     * Percentual inteiro de 1 a 100.
     *
     * INTEIRO por decisão, e o Stripe aceitaria fração: percentual quebrado
     * (33,33%) sobre um preço em centavos produz arredondamento que ninguém
     * consegue conferir de cabeça, e não há caso de uso — as promoções do
     * produto são 10, 20, 50. Um campo que só aceita inteiro também não tem
     * como receber `33.333333` de um `parseFloat` malfeito na tela.
     */
    percentOff: z
      .number()
      .int("O percentual precisa ser um número inteiro.")
      .min(1, "O percentual precisa ser de pelo menos 1%.")
      .max(100, "O percentual não pode passar de 100%.")
      .nullish()
      .transform((v) => v ?? null),
    /** Abatimento fixo em CENTAVOS (a moeda é sempre BRL — ver `stripe-admin.ts`). */
    amountOffCents: z
      .number()
      .int("O valor precisa ser um número inteiro de centavos.")
      .min(1, "O valor do desconto precisa ser maior que zero.")
      .max(
        COUPON_AMOUNT_OFF_MAX_CENTS,
        `O valor do desconto não pode passar de ${COUPON_AMOUNT_OFF_MAX_CENTS} centavos.`,
      )
      .nullish()
      .transform((v) => v ?? null),
    duration: CouponDurationSchema,
    durationInMonths: z
      .number()
      .int("A quantidade de meses precisa ser um número inteiro.")
      .min(1, "A quantidade de meses precisa ser de pelo menos 1.")
      .max(
        COUPON_DURATION_MONTHS_MAX,
        `A quantidade de meses não pode passar de ${COUPON_DURATION_MONTHS_MAX}.`,
      )
      .nullish()
      .transform((v) => v ?? null),
    /**
     * Teto TOTAL de resgates, somando todos os clientes. `null` = sem teto.
     *
     * ⚠️ OPCIONAL SÓ ENQUANTO `primeiraCompraApenas` FOR `true` — ver a regra 3
     * do `superRefine`. Num cupom aberto a qualquer cliente, este número é a
     * única barreira que sobra contra o replay do B42, e aí ele é obrigatório.
     *
     * Como `restrictions`, `max_redemptions` NÃO é editável depois da criação
     * (só é aceito no POST) — o teto que não nascer aqui não nasce nunca.
     */
    maxRedemptions: z
      .number()
      .int("O limite de usos precisa ser um número inteiro.")
      .min(1, "O limite de usos precisa ser de pelo menos 1.")
      .nullish()
      .transform((v) => v ?? null),
    /** Data após a qual o cupom não pode mais ser resgatado. `null` = sem prazo. */
    redeemBy: Iso8601Schema.nullish().transform((v) => v ?? null),
    /**
     * O cupom vale SÓ para quem nunca teve cobrança bem-sucedida?
     *
     * ─────────────────────────────────────────────────────────────────────
     * ISTO É A TRAVA DO B42, E ELA É IMUTÁVEL DEPOIS DE CRIADA
     *
     * Vira `restrictions[first_time_transaction]` no Promotion Code. O B42
     * provou o replay: sem a trava, quem JÁ pagou (cancelou e reassinou, ou
     * simplesmente já é cliente) resgata de novo um cupom pensado para atrair
     * gente nova. É por isso que `scripts/stripe-setup.mjs` aplica a restrição
     * e o teto ao FUNDADOR na CRIAÇÃO.
     *
     * ⚠️ `restrictions` e `max_redemptions` do Promotion Code NÃO SÃO
     * EDITÁVEIS. A API do Stripe só aceita os dois no POST de criação — um
     * `promotion_codes.update` aceita `active` e `metadata`, mais nada. Cupom
     * que nascer sem a trava fica sem ela PARA SEMPRE, e a única correção é
     * desativar e criar outro com código diferente. Daí o campo ser decidido
     * aqui, na borda, e não "ajustado depois".
     *
     * ─────────────────────────────────────────────────────────────────────
     * SEM `default`, POR DECISÃO DO DONO
     *
     * Um `.default(false)` faria o silêncio virar "aberto para todo mundo" —
     * e o silêncio é justamente o estado de quem não pensou no assunto. Sem
     * default, um payload que não traz o campo é 400: a etapa 1 do diálogo é
     * obrigada a perguntar, e a etapa 2 é obrigada a mostrar a resposta (ver
     * `resumoDoCupom`). É a diferença entre uma escolha e um descuido, numa
     * restrição permanente que afeta dinheiro.
     */
    primeiraCompraApenas: z.boolean({
      error: "Diga se o cupom vale só para quem nunca assinou.",
    }),
    /** Carimbo do CLIENTE — ver o docblock acima. Obrigatório, nunca derivado. */
    criadoEm: Iso8601Schema,
  })
  .superRefine((v, ctx) => {
    // 1 — percentual XOR valor fixo.
    if (v.percentOff !== null && v.amountOffCents !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["percentOff"],
        message:
          "Escolha um tipo de desconto só: percentual OU valor fixo, nunca os dois.",
      });
    }
    if (v.percentOff === null && v.amountOffCents === null) {
      ctx.addIssue({
        code: "custom",
        path: ["percentOff"],
        message: "Informe o desconto: um percentual ou um valor fixo.",
      });
    }

    // 2 — duração × meses, nas duas direções.
    if (v.duration === "repeating" && v.durationInMonths === null) {
      ctx.addIssue({
        code: "custom",
        path: ["durationInMonths"],
        message: "Diga por quantos meses o desconto vale.",
      });
    }
    if (v.duration !== "repeating" && v.durationInMonths !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["durationInMonths"],
        message:
          'A quantidade de meses só vale para a duração "por alguns meses". Remova o valor ou troque a duração.',
      });
    }

    /*
     * 3 — cupom ABERTO exige teto. Ajuste da D60.
     *
     * ⚠️ ESTA É A ÚNICA REGRA DO ARQUIVO QUE O STRIPE NÃO REPETIRIA
     *
     * As duas de cima são forma: mandar os dois descontos ou `duration_in_months`
     * com `once` faz a API recusar, e nós só recusamos antes e em português. Esta
     * o Stripe aceita com prazer — `first_time_transaction: false` sem
     * `max_redemptions` é um Promotion Code perfeitamente válido. E é exatamente
     * o B42, agora sem teto nenhum: resgatável para sempre, por qualquer cliente,
     * quantas vezes ele quiser. As DUAS metades do achado 🟡 do gate juntas.
     *
     * A D60 já tinha fechado a metade cara (a trava virou obrigatória, sem
     * default). O que sobrou foi a COMBINAÇÃO: escolher "para qualquer cliente" e
     * deixar o teto em branco não é uma decisão comercial, é o descuido que a
     * própria D60 existe para impedir — só que deslocado um campo à direita.
     *
     * ⚠️ NÃO GENERALIZAR PARA "teto sempre obrigatório". Com
     * `primeiraCompraApenas: true` a trava já contém o replay: cada cliente
     * resgata no máximo uma vez, na vida. Exigir teto ali encareceria o caso
     * SEGURO, que é justamente o que se quer fácil de escolher — e promoção de
     * lançamento restrita e sem teto é um caso de uso legítimo.
     *
     * O `path` é `maxRedemptions`, e não `primeiraCompraApenas`, porque o teto é
     * o campo que a tela marca em vermelho. As duas saídas resolvem (preencher o
     * teto OU restringir o cupom) e a mensagem diz isso; mas apontar a trava
     * empurraria para a saída que muda quem pode resgatar, que é a decisão mais
     * cara das duas para se tomar por inércia de formulário.
     *
     * Como as outras: sem tocar o Stripe. Um teto imposto pela API voltaria em
     * inglês, depois da rede, e — como `max_redemptions` também é imutável — só
     * depois de o cupom já existir sem ele.
     */
    if (v.primeiraCompraApenas === false && v.maxRedemptions === null) {
      ctx.addIssue({
        code: "custom",
        path: ["maxRedemptions"],
        message: COUPON_TETO_SEM_TRAVA_MSG,
      });
    }
  });
export type CreateCouponInput = z.infer<typeof CreateCouponSchema>;

/* ── Desativação ──────────────────────────────────────────────────────── */

/**
 * Desativar recebe o CÓDIGO visível, não o `promo_...` do Stripe.
 *
 * É o que a pessoa lê na tabela e o que ela consegue conferir antes de
 * confirmar. O id interno é resolvido no servidor, a partir do código — um
 * passo de rede a mais em troca de uma confirmação que o humano consegue ler.
 */
export const DeactivateCouponSchema = z.object({
  promotionCode: CouponCodeSchema,
});
export type DeactivateCouponInput = z.infer<typeof DeactivateCouponSchema>;

/* ── Listagem (cursor, NUNCA página numerada) ─────────────────────────── */

/**
 * Filtro da listagem.
 *
 * ⚠️ `cursor` é o ID do ÚLTIMO item da página anterior (`starting_after` do
 * Stripe), não um número de página. Não existe "ir para a página 3" numa
 * paginação por cursor: existe "a próxima depois deste item". A tela navega com
 * o `nextCursor` que a resposta devolve.
 */
export const ListCouponsSchema = z.object({
  cursor: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .regex(COUPON_CURSOR_RE, "Cursor de paginação inválido.")
    .nullish()
    .transform((v) => v ?? null),
});
export type ListCouponsInput = z.infer<typeof ListCouponsSchema>;

/* ── Formatos de saída (o que a tela da 4.2 consome) ──────────────────── */

/**
 * O desconto, ESTRUTURADO em vez de pré-formatado.
 *
 * A `api_spec` chama o campo de `desconto` sem dizer a forma. Vai estruturado
 * porque a tela precisa dos dois usos: o texto ("50%") e o número (ordenar,
 * destacar, compor o resumo em português da etapa 2 do diálogo). String pronta
 * serve ao primeiro e mata o segundo.
 */
export type CouponDiscountView =
  | { tipo: "percentual"; percentOff: number }
  | { tipo: "valor"; amountOffCents: number; moeda: string };

/** A duração, pelo mesmo motivo do desconto. */
export type CouponDurationView =
  | { tipo: "once" }
  | { tipo: "forever" }
  | { tipo: "repeating"; meses: number };

/**
 * Uma linha da tabela de cupons.
 *
 * `origem` distingue o que NASCEU no painel (`metadata.origem === "admin"`) do
 * que veio de fora — hoje o FUNDADOR, criado por `scripts/stripe-setup.mjs`, e
 * qualquer coisa criada direto no dashboard do Stripe. A distinção não é
 * decorativa: a reconciliação de órfãos só olha para `admin`, porque só desses
 * existe linha de auditoria esperada.
 */
export interface AdminCouponRow {
  /** O código visível, que o cliente digita no checkout. */
  promotionCode: string;
  /** `promo_...` — id interno, necessário para desativar sem ambiguidade. */
  promotionCodeId: string;
  /** Id do Coupon por trás do código. Um Coupon pode ter vários códigos. */
  couponId: string;
  desconto: CouponDiscountView;
  duracao: CouponDurationView;
  /** Quantas vezes ESTE código já foi resgatado. */
  resgates: number;
  /** Teto de resgates do código, ou `null` para sem teto. */
  maxResgates: number | null;
  /** Prazo final em ISO 8601, ou `null` para sem prazo. */
  validoAte: string | null;
  /**
   * `restrictions.first_time_transaction` do promotion code (a trava do B42).
   *
   * Vem da leitura, e não de uma suposição nossa: um cupom criado antes desta
   * correção, ou direto no dashboard do Stripe, aparece como `false` — que é a
   * verdade sobre ele. É o valor que `resumoDoCupom` lê para dizer, na tabela e
   * na confirmação, quem pode resgatar.
   */
  primeiraCompraApenas: boolean;
  ativo: boolean;
  origem: "admin" | "externo";
  /** `metadata.criadoEm` quando existe — handle de correlação, não data oficial. */
  criadoEm: string | null;
}

/**
 * Resposta de `listCoupons()`.
 *
 * `nextCursor` é `null` quando não há próxima página. `hasMore` vem do Stripe e
 * não é derivado do tamanho da lista — as duas coisas podem divergir quando a
 * página é filtrada.
 */
export interface ListCouponsResult {
  modo: StripeKeyMode;
  rows: AdminCouponRow[];
  hasMore: boolean;
  nextCursor: string | null;
}

/**
 * Por que um cupom do painel está órfão. São DOIS desfechos diferentes, e
 * achatá-los num só faria a tela dar a instrução errada.
 *
 *   - `sem_trilha` ..... o cupom TEM código de resgate e não tem linha
 *                        `coupon.created`. É o desfecho do passo 5 de
 *                        `createCoupon`: a auditoria falhou depois de o Stripe
 *                        confirmar. Um DESCONTO ATIVO que ninguém registrou —
 *                        alguém pode estar resgatando agora.
 *   - `sem_codigo` ..... o Coupon nasceu e o Promotion Code falhou (a criação
 *                        PARCIAL). Ninguém consegue resgatar, porque não há
 *                        código para digitar no checkout; o cupom é lixo na
 *                        conta, não risco de cobrança. Urgência menor, limpeza
 *                        igualmente necessária.
 *
 * A distinção muda o que a pessoa faz: no primeiro caso ela precisa decidir se
 * fecha a porta AGORA; no segundo, apagar o Coupon no dashboard resolve.
 */
export type OrphanCouponKind = "sem_trilha" | "sem_codigo";

/** Um cupom criado pelo painel sem linha `coupon.created` correspondente. */
export interface OrphanCouponRow {
  couponId: string;
  /**
   * O código visível, ou `null` quando o cupom NÃO chegou a ter promotion code
   * (`tipo: "sem_codigo"`). É a razão de o campo ser anulável: um cupom parcial
   * não tem código nenhum, e inventar um texto de preenchimento faria a tela
   * mostrar algo que não existe na conta.
   */
  promotionCode: string | null;
  /** `metadata.criadoEm` do Stripe — pode ser `null` num cupom antigo. */
  criadoEm: string | null;
  tipo: OrphanCouponKind;
}

/**
 * Resposta de `listOrphanCoupons()`.
 *
 * `varreduraCompleta: false` avisa que o teto de páginas foi atingido e existem
 * cupons que NÃO foram examinados. Sem esse sinal, uma lista vazia significaria
 * "não há órfãos" quando na verdade significa "não olhei tudo" — e órfão é
 * justamente o que ninguém sabe que existe.
 */
export interface ListOrphanCouponsResult {
  orfaos: OrphanCouponRow[];
  varreduraCompleta: boolean;
}

/* ── Regras puras de tempo (a action decide o código, elas decidem o fato) ── */

/**
 * `redeemBy` já passou?
 *
 * Fora do Zod de propósito (ver o cabeçalho): depende de "agora". Recebe o
 * instante como parâmetro para ser determinística no teste — nenhum
 * `Date.now()` escondido aqui dentro.
 *
 * A comparação é ESTRITA: um prazo exatamente igual a agora ainda é válido, do
 * mesmo jeito que o último segundo de um prazo conta.
 */
export function redeemByNoPassado(redeemByIso: string | null, agora: Date): boolean {
  if (redeemByIso === null) return false;
  const prazo = new Date(redeemByIso).getTime();
  if (Number.isNaN(prazo)) return false; // forma inválida é assunto do Zod (400).
  return prazo < agora.getTime();
}

/**
 * O carimbo do cliente está fora da janela em que ele ainda protege?
 *
 * ASSIMÉTRICA de propósito — ver `COUPON_CARIMBO_PASSADO_MS` e
 * `COUPON_CARIMBO_FUTURO_MS`. Passado (1h): a chave de idempotência derivada
 * dele precisa continuar viva no Stripe, e a janela é folgadamente menor que a
 * retenção de ~24h para que a validação nunca autorize um reenvio cuja garantia
 * já venceu. Futuro (5min): relógio do navegador adiantado só pode alargar o
 * vazio, então aqui se tolera skew e nada mais.
 *
 * Recebe os limites como parâmetro (e "agora" também) para ser determinística no
 * teste — nenhum `Date.now()` escondido aqui dentro.
 */
export function carimboForaDaJanela(
  criadoEmIso: string,
  agora: Date,
  janela: { passadoMs?: number; futuroMs?: number } = {},
): boolean {
  const passadoMs = janela.passadoMs ?? COUPON_CARIMBO_PASSADO_MS;
  const futuroMs = janela.futuroMs ?? COUPON_CARIMBO_FUTURO_MS;
  const carimbo = new Date(criadoEmIso).getTime();
  if (Number.isNaN(carimbo)) return true;
  const deriva = agora.getTime() - carimbo; // > 0 = passado, < 0 = futuro.
  return deriva > passadoMs || -deriva > futuroMs;
}

/* ── Resumo em português (a etapa 2 do diálogo) ───────────────────────── */

/**
 * Traduz um cupom para uma frase que um humano confere antes de confirmar.
 *
 * Existe porque `repeating, 3, 50` não é conferível e "50% de desconto por 3
 * meses, até 100 usos, válido até 31/12/2026" é — e a confirmação em duas
 * etapas de D51 só vale alguma coisa se a segunda etapa disser em português o
 * que a primeira montou em campos.
 *
 * Mora no contrato, e não na tela, porque a MESMA frase aparece em dois lugares
 * (a confirmação da criação e a linha da tabela). Duas implementações
 * divergiriam, e a que diverge é sempre a da confirmação — a que cobra.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * QUEM PODE RESGATAR ENTRA NA FRASE, E NOS DOIS SENTIDOS
 *
 * `primeiraCompraApenas` é uma restrição PERMANENTE (imutável no Stripe depois
 * da criação) que decide quem consegue tirar dinheiro da conta. A etapa 2 do
 * diálogo existe exatamente para a pessoa conferir o que vai criar antes de
 * criar; omitir dali a restrição desmonta a razão de a etapa existir.
 *
 * Por isso o campo é OBRIGATÓRIO no parâmetro e as DUAS respostas viram texto —
 * "para qualquer cliente" é informação, não ausência dela. Uma frase que só
 * falasse do caso restrito ensinaria, pelo silêncio, que o outro caso não tem
 * consequência; e o outro caso é justamente o que o B42 mostrou ser caro.
 */
export function resumoDoCupom(
  cupom: {
    desconto: CouponDiscountView;
    duracao: CouponDurationView;
    maxResgates: number | null;
    validoAte: string | null;
    primeiraCompraApenas: boolean;
  },
  formatarData: (iso: string) => string,
): string {
  const desconto =
    cupom.desconto.tipo === "percentual"
      ? `${cupom.desconto.percentOff}% de desconto`
      : `${formatarCentavos(cupom.desconto.amountOffCents)} de desconto`;

  const duracao =
    cupom.duracao.tipo === "repeating"
      ? cupom.duracao.meses === 1
        ? "por 1 mês"
        : `por ${cupom.duracao.meses} meses`
      : cupom.duracao.tipo === "once"
        ? "na primeira cobrança"
        : "em todas as cobranças";

  const partes = [`${desconto} ${duracao}`];
  if (cupom.maxResgates !== null) {
    partes.push(cupom.maxResgates === 1 ? "até 1 uso" : `até ${cupom.maxResgates} usos`);
  }
  if (cupom.validoAte !== null) partes.push(`válido até ${formatarData(cupom.validoAte)}`);
  // Por último de propósito: é a cláusula que responde "quem consegue usar
  // isto?", e ela fecha a frase em vez de se perder no meio dos números.
  partes.push(
    cupom.primeiraCompraApenas ? "só para quem nunca assinou" : "para qualquer cliente",
  );
  return `${partes.join(", ")}.`;
}

/**
 * Centavos → "R$ 1.234,56".
 *
 * Formatação manual, sem `Intl`: o mesmo texto é montado no servidor (que roda
 * em UTC e com locale de container) e no navegador, e `Intl.NumberFormat`
 * produz separadores diferentes conforme o ICU disponível — o que faria a frase
 * da confirmação divergir da frase da tabela para o mesmo cupom.
 */
function formatarCentavos(centavos: number): string {
  const inteiro = Math.trunc(centavos / 100);
  const resto = String(Math.abs(centavos) % 100).padStart(2, "0");
  const milhares = String(inteiro).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `R$ ${milhares},${resto}`;
}
