import { z } from "zod";
import { TenantIdSchema } from "./common";
import { BillingIntervalSchema, PlanIdSchema, SubscriptionStatusSchema } from "./billing";
import { ENTITLEMENT_KEYS, EntitlementValueSchema } from "./entitlements";

/**
 * Contratos de fronteira do Zyma Admin (`apps/admin`).
 *
 * Só Zod, como o resto de `@repo/contracts` — nada de Prisma nem Next. Estes
 * schemas validam o INPUT das Server Actions do Admin na borda, antes de tocar
 * a camada de dados (`business-data-access.ts`). O `statusFilter` reusa o
 * `SubscriptionStatusSchema` já existente (billing) em vez de redeclarar o enum:
 * uma segunda lista de status divergiria da primeira no primeiro `git blame`.
 */

/* ── Lista de clientes (US2, Feature 4.1) ─────────────────────────────────── */

/**
 * Input de `listClients()`.
 *
 * - `page` — 1-based, default 1. Página fora da faixa não é erro aqui; a camada
 *   de dados clampa (URL montada na mão nunca deve dar 400 por paginação).
 * - `pageSize` — default `CLIENTS_PAGE_SIZE`, teto DURO de 200. Acima de 200 é
 *   recusado na borda (400) em vez de clampado: o único chamador real (a tela)
 *   não passa `pageSize`, então um valor > 200 só chega por engano de
 *   integração — e falhar alto é melhor do que devolver silenciosamente menos
 *   linhas do que o cliente pediu.
 * - `statusFilter` — filtra por status de assinatura; vazio/ausente = todas as
 *   clínicas (inclusive as sem assinatura, que só aparecem SEM filtro).
 * - `search` — texto livre comparado contra a `searchKey` derivada da clínica
 *   (nome, slug e CNPJ normalizados — D58, sprint 7). Espaços nas pontas são
 *   removidos e string vazia vira `undefined`: `?q=` na URL não deve virar uma
 *   busca por "" que não casa com nada.
 * - `sortBy`/`sortDir` — ordenação.
 */

/**
 * Clientes por página na listagem do painel.
 *
 * Dez, e a razão é ROLAGEM — não velocidade (D58). Página menor NÃO acelera a
 * busca: o banco varre o recorte inteiro do mesmo jeito, e o `LIMIT` só reduz o
 * que trafega e o que a tela desenha. Registrar "performance" aqui faria alguém
 * medir daqui a seis meses, não achar ganho nenhum e desfazer a mudança.
 *
 * O pedido do dono (06/08/2026) foi literalmente não ficar rolando a lista: com
 * 50 por página e 22 clínicas, a tela inteira era uma coluna única de rolagem e
 * a paginação nunca aparecia.
 */
export const CLIENTS_PAGE_SIZE = 10;

/** Teto do termo de busca. A URL trunca nele; a action recusa acima dele. */
export const MAX_SEARCH_LENGTH = 100;

/**
 * O que o termo de busca NÃO pode carregar até o banco.
 *
 * Duas famílias, com a mesma consequência:
 *
 * 1. **NUL e demais caracteres de controle.** O Postgres recusa `0x00` em
 *    parâmetro de texto (`22021: invalid byte sequence for encoding "UTF8"`).
 * 2. **Metade de um par substituto.** Um emoji cortado ao meio é recusado pelo
 *    driver do Prisma antes de virar query (`InvalidArg: unexpected end of hex
 *    escape`). Chega aqui porque o corte da URL conta unidades UTF-16.
 *
 * Nos dois casos o erro estoura no INSERT de auditoria, que é a PRIMEIRA query
 * de `readOrganizations`: a lista inteira vira banner de erro, sem dado servido
 * e — pior — SEM trilha, por um caractere que ninguém digitou de propósito.
 *
 * A limpeza mora na borda do CONTRATO, e não só no parser de URL, porque
 * `listClients` é uma Server Action: um endpoint HTTP que aceita payload
 * arbitrário, alcançável sem passar pela tela.
 *
 * Achado pelo gate `verificar-seguranca:piso` do sprint 7 (F1 e F2), com as
 * entradas provadas contra o banco.
 */
const CONTROLE_OU_SURROGATE_SOLTO =
  // eslint-disable-next-line no-control-regex -- o caractere de controle E o alvo
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/**
 * Colunas ordenáveis, e por que só estas duas.
 *
 * Ambas vivem em `organization`, então o banco resolve a ordenação junto com
 * `skip`/`take` e a página continua correta. `currentPeriodEnd` e `memberCount`
 * ficam DE FORA de propósito: a primeira mora em `Subscription` (que não tem
 * relação Prisma com `organization` — o `tenantId` é só uma String) e a segunda
 * é agregado de `member`. Ordenar por elas obrigaria a carregar a base inteira
 * em memória a cada página — a mesma dívida que a paginação com filtro já tem,
 * e que o sprint 3 vai pagar. Uma dívida não se amplia para caber num critério.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ E ENTÃO ENTROU UMA TERCEIRA (`ia`, sprint 7 da SPEC-ASSISTENTE-IA) — que é
 * EXATAMENTE o que o parágrafo acima diz para não fazer. Fica registrado por
 * inteiro, porque a próxima pessoa vai ler os dois e precisa saber o que mudou.
 *
 * `ia` ordena pelo consumo de mensagens do assistente no mês, que mora em
 * `UsageCounter` — outra tabela sem relação Prisma com `organization`. Então sim:
 * este eixo carrega os IDs da base filtrada e ordena em memória.
 *
 * O que torna a exceção defensável, e é medição e não opinião:
 *   · o que se carrega é UMA COLUNA DE ID por organização, não a linha da lista
 *     inteira — a diferença de ordem de grandeza que o sprint 7 do admin já
 *     tinha pago no ramo do filtro de status;
 *   · a base tem 27 clínicas (07/08/2026) e o produto é vendido para clínicas,
 *     não para consumidor final. O plano dimensionado na D153 fala em 50;
 *   · o critério que a exige (`AC-7.3.2`) é o que torna a coluna acionável —
 *     ordenar por consumo é a única forma de achar quem puxa a franquia numa
 *     lista de 50 linhas.
 *
 * ⛔ GATILHO DE REABERTURA, escrito para não depender de alguém lembrar: passando
 * de ~2.000 clínicas, este eixo sai daqui ou ganha coluna materializada. Ele NÃO
 * é precedente para um quarto eixo em memória — o caminho para o próximo é dar a
 * `Subscription` e a `UsageCounter` relação Prisma de verdade, que é a dívida que
 * as duas notas acima descrevem.
 */
export const ClientSortBySchema = z.enum(["name", "createdAt", "ia"]);
export type ClientSortBy = z.infer<typeof ClientSortBySchema>;

export const SortDirectionSchema = z.enum(["asc", "desc"]);
export type SortDirection = z.infer<typeof SortDirectionSchema>;

export const ListClientsSchema = z.object({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(200).default(CLIENTS_PAGE_SIZE),
  statusFilter: z.array(SubscriptionStatusSchema).optional(),
  search: z
    .string()
    .transform((s) => s.replace(CONTROLE_OU_SURROGATE_SOLTO, "").trim())
    .refine((s) => s.length <= MAX_SEARCH_LENGTH, "A busca aceita no máximo 100 caracteres.")
    .transform((s) => (s.length === 0 ? undefined : s))
    .optional(),
  sortBy: ClientSortBySchema.default("createdAt"),
  sortDir: SortDirectionSchema.default("desc"),
});
export type ListClientsInput = z.infer<typeof ListClientsSchema>;

/* ── Detalhe do cliente (US3, Feature 4.3) ────────────────────────────────── */

/**
 * Input de `getClientDetail()`.
 *
 * `tenantId` é validado como STRING NÃO-VAZIA (via `TenantIdSchema`), não como
 * cuid: `organization.id` é gerado pelo Better Auth (não é `@default(cuid())` no
 * schema), então uma checagem de cuid rejeitaria ids reais e quebraria o detalhe
 * de toda clínica. É a mesma política deliberada de `common.ts` — validar a
 * fronteira sem acoplar ao formato do id.
 */
export const GetClientDetailSchema = z.object({
  tenantId: TenantIdSchema,
});
export type GetClientDetailInput = z.infer<typeof GetClientDetailSchema>;

/* ── Custo estimado de API por cliente (US6, Feature 7.1) ─────────────────── */

/**
 * Período de faturamento no formato AAAA-MM (ex.: `"2026-07"`), mês 01–12. Só a
 * FORMA é validada aqui; a semântica ("houve uso?") é resolvida na camada de
 * dados. É o mesmo formato de `UsageCounter.period`.
 */
export const PeriodSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Período deve estar no formato AAAA-MM.");

/**
 * Input de `getEstimatedApiCost()`.
 *
 * - `tenantId` — mesma política de `GetClientDetailSchema` (id do Better Auth,
 *   string não-vazia, não cuid).
 * - `period` — OPCIONAL, AAAA-MM. Ausente = período atual (America/Sao_Paulo),
 *   resolvido na action (o cliente nunca precisa saber o "hoje" do servidor).
 */
export const GetEstimatedApiCostSchema = z.object({
  tenantId: TenantIdSchema,
  period: PeriodSchema.optional(),
});
export type GetEstimatedApiCostInput = z.infer<typeof GetEstimatedApiCostSchema>;

/* ── Exceção de entitlement por tenant (US5, Feature 5.1) ─────────────────── */

/**
 * Chave de capacidade, validada contra o catálogo (`ENTITLEMENT_KEYS`). Reusa a
 * ÚNICA fonte de verdade das chaves em vez de redeclarar a lista — uma segunda
 * cópia divergiria de `entitlements.ts` no primeiro `git blame`, exatamente o
 * problema que o catálogo veio matar.
 */
export const EntitlementKeySchema = z.enum(ENTITLEMENT_KEYS);

/**
 * Faixa de sanidade para o valor NUMÉRICO de um override. NÃO é regra de produto
 * por chave (o teto plausível de "consultas/mês" ≠ o de "centavos do adicional")
 * — isso o founder afina depois. É uma cerca grossa contra dedo-gordo/overflow e
 * contra número NEGATIVO, que não faz sentido para nenhuma chave (médicos,
 * secretárias, consultas, centavos: todos ≥ 0). Fora dela → 422 (faixa), não 400
 * (forma). O teto é generoso de propósito: R$ 100.000/mês em centavos ainda
 * cabe, então nenhum valor legítimo bate no limite; só absurdo/erro de digitação.
 */
export const ENTITLEMENT_OVERRIDE_MIN = 0;
export const ENTITLEMENT_OVERRIDE_MAX = 10_000_000;

/**
 * Valor de um override: inteiro | `"unlimited"` | `null` (herdar do plano).
 *
 * ⚠️ Difere de propósito do `EntitlementValueSchema` de `entitlements.ts`, que
 * tem `.min(0)`. Aqui o número NÃO tem piso — para que o negativo PASSE a forma
 * e seja recusado como 422 (faixa plausível) na action, separando "texto em
 * campo numérico" (400, Zod) de "número implausível" (422). O `.int()` fica na
 * forma: fração de médico/consulta é malformação, não implausibilidade → 400.
 *
 * A forma é uniforme para TODA chave (não amarra `"unlimited"` só a certas
 * chaves): espelha como `readEntitlements`/`decodeEntitlementValue` já tratam
 * qualquer chave, e preserva a latitude que o override existe para dar
 * (exceção comercial). Coerência fina por chave é refinamento futuro do founder.
 */
export const EntitlementOverrideValueSchema = z.union([
  z.number().int(),
  z.literal("unlimited"),
  z.null(),
]);
export type EntitlementOverrideValue = z.infer<typeof EntitlementOverrideValueSchema>;

/**
 * Input de `setEntitlementOverride()`.
 *
 * - `tenantId` — string não-vazia (mesma política de `GetClientDetailSchema`:
 *   id do Better Auth, não cuid).
 * - `key` — precisa estar no catálogo; chave desconhecida → 400.
 * - `value` — forma acima; faixa checada na action (422).
 * - `reason` — OBRIGATÓRIO. `.trim()` antes do `.min(1)`: motivo só com espaços
 *   vira "" e é recusado (400). Exceção sem motivo vira mistério comercial seis
 *   meses depois — por isso é campo, não opcional (US5, J2).
 */
export const SetEntitlementOverrideSchema = z.object({
  tenantId: TenantIdSchema,
  key: EntitlementKeySchema,
  value: EntitlementOverrideValueSchema,
  reason: z
    .string()
    .trim()
    .min(1, "Informe o motivo da exceção.")
    .max(500, "Motivo muito longo (máximo de 500 caracteres)."),
});
export type SetEntitlementOverrideInput = z.infer<typeof SetEntitlementOverrideSchema>;

/* ── Catálogo de planos: preço (US7, Feature 6.3) ─────────────────────────── */

/**
 * Faixa de sanidade do preço de um plano, em centavos. NÃO é regra de produto
 * (o preço "certo" do CLINICA o founder decide) — é cerca grossa contra
 * dedo-gordo antes de uma escrita IRREVERSÍVEL no Stripe (criar Price novo).
 *
 * `MIN = 1` (≥ 1 centavo): `0` e negativo NÃO são forma inválida — são valor
 * IMPLAUSÍVEL. Por isso o schema abaixo valida só `.int()` (sem `.positive()`):
 * `newUnitAmountCents ≤ 0` PASSA a forma (não é 400) e é recusado como 422 na
 * action, ANTES de tocar o Stripe. É o mesmo split deliberado de
 * `EntitlementOverrideValueSchema`: "fração de centavo" (malformação → 400) ≠
 * "preço ≤ 0 ou absurdo" (implausível → 422). O teto é generoso (R$ 100.000,00)
 * de propósito: nenhum preço legítimo bate nele; só absurdo/erro de digitação.
 */
export const PLAN_PRICE_MIN_CENTS = 1;
export const PLAN_PRICE_MAX_CENTS = 10_000_000;

/**
 * Input de `updatePlanPricing()` (US7, Feature 6.3).
 *
 * - `plan` — SOLO | CLINICA | PRO.
 * - `interval` — reusa `BillingIntervalSchema` = `"month" | "year"`. A SPEC
 *   (data_models/api_spec) grafou `"monthly" | "annual"` e pediu para CONFIRMAR
 *   contra o tipo real; o contrato real (`BillingInterval`) e a coluna
 *   `Subscription.billingInterval` do schema usam `"month" | "year"` — código
 *   real vence a SPEC no COMO. É o mesmo vocabulário que o adapter do Stripe
 *   (`recurring.interval`) e os `lookupKeys` do `PLANS` já falam.
 * - `newUnitAmountCents` — inteiro (fração → 400); faixa de sanidade (incl. ≤ 0)
 *   checada na action → 422, nunca chama o Stripe.
 * - `requestId` — nonce OPCIONAL vindo do cliente (UUID gerado por confirmação
 *   de preço). Compõe a idempotency key determinística do Stripe na action: o
 *   MESMO requestId reenviado (double-submit, retry após falha do banco) NÃO
 *   cria Price duplicado; uma confirmação NOVA gera requestId novo → Price novo.
 *   Ausente = a idempotency key cai só em `plan+interval+valor` (ver a action).
 */
export const UpdatePlanPricingSchema = z.object({
  plan: PlanIdSchema,
  interval: BillingIntervalSchema,
  newUnitAmountCents: z.number().int(),
  requestId: z.string().uuid().optional(),
});
export type UpdatePlanPricingInput = z.infer<typeof UpdatePlanPricingSchema>;

/* ── Catálogo de planos: capacidades (US7, Feature 6.4) ───────────────────── */

/**
 * Input de `updatePlanEntitlement()` (US7, Feature 6.4).
 *
 * Reusa `PlanEntitlement` já existente (não cria tabela). `value` usa o
 * `EntitlementValueSchema` do catálogo (`number ≥ 0 | "unlimited" | null`), a
 * MESMA forma que o resolvedor de plano lê — negativo/fração/texto → 400. A
 * coerência entre chaves (ex.: `max_doctors` numérico < `included_doctors`) é
 * 422, decidida na escrita (precisa ler a chave-irmã do plano no banco), não na
 * forma. Chave fora de `ENTITLEMENT_KEYS` → 400 (o enum recusa).
 */
export const UpdatePlanEntitlementSchema = z.object({
  plan: PlanIdSchema,
  key: EntitlementKeySchema,
  value: EntitlementValueSchema,
});
export type UpdatePlanEntitlementInput = z.infer<typeof UpdatePlanEntitlementSchema>;
