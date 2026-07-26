import "server-only";
import { prisma, Prisma, type SubscriptionStatus } from "@repo/db";
import {
  ENTITLEMENT_KEYS,
  PLANS,
  PLAN_IDS,
  ZERO_ENTITLEMENTS,
  decodeEntitlementValue,
  encodeEntitlementValue,
  planEntitlementsFromCatalog,
  type BillingInterval,
  type EntitlementKey,
  type EntitlementSource,
  type EntitlementValue,
  type PlanId,
  type ResolvedEntitlements,
} from "@repo/contracts";
import { recordAdminAudit } from "./admin-audit";

/**
 * PONTO ÚNICO DE ACESSO A DADO DE NEGÓCIO DO ADMIN (D5, Feature 3.1).
 *
 * Espelha `apps/web/lib/clinical-access.ts`: um módulo só toca `@repo/db`, e um
 * guard (`scripts/check-admin-access.mjs`) falha o build se qualquer outro
 * arquivo do `apps/admin` importar `@repo/db`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * DUAS REGRAS DURAS QUE ESTE ARQUIVO CARREGA SOZINHO
 *
 * 1. NUNCA toca tabela clínica. O Admin lê ATRAVÉS de todos os tenants, com o
 *    cliente BASE do Prisma — fora do RLS (D5). Não há rede embaixo: cada
 *    query aqui é 100% responsável pelo que devolve. `Patient`,
 *    `ProntuarioEntry`, `ProntuarioDraft`, `Document`, `ConsultationSession`
 *    e qualquer PHI ficam de fora — nem conteúdo, nem metadado
 *    (docs/REGRA-ACESSO-DADO-CLINICO.md, "O caso do Admin"). Só plano de
 *    negócio: organização, assinatura, uso agregado, entitlements.
 *
 * 2. TODA leitura é auditada ANTES de devolver o dado (US4). Cada função chama
 *    `recordAdminAudit` no começo; se a auditoria falhar, o erro sobe e o dado
 *    não é servido (fail-closed). Auditar antes da leitura — e não depois —
 *    garante que nenhum byte de negócio sai daqui sem rastro durável.
 *
 *    A ESCRITA comercial (Sprint 5, `writeEntitlementOverride`) fecha isso de
 *    outra forma: mutação e auditoria commitam na MESMA transação. A régua de
 *    reads ("audita antes") não serve à escrita — auditar-antes deixaria um log
 *    "overridden" órfão se a gravação falhasse; auditar-depois deixaria escrita
 *    silenciosa se o log falhasse. Atômico não deixa nenhum dos dois (G3).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * CLIENTE E RLS
 *
 * `prisma` é o cliente BASE (`@repo/db`), nunca o `withTenant` do web. Em dev o
 * Admin conecta como `neondb_owner` (BYPASSRLS), então lê `Subscription` e
 * `UsageCounter` (que têm FORCE RLS) cross-tenant. Em produção isso vira a role
 * escopada `zyma_admin` (D6, prisma/sql/grant-admin-write.sql) — mesmo BYPASSRLS,
 * mas com GRANT só no allowlist. O `where: { tenantId }` explícito abaixo é o
 * escopo do PRÓPRIO Admin (buscar UMA clínica), não substituto de RLS.
 */

/* ── Selects explícitos (regra: nunca `select` implícito, nada de clínico) ── */

const ORG_LIST_SELECT = {
  id: true,
  name: true,
  slug: true,
  createdAt: true,
} satisfies Prisma.organizationSelect;

const SUB_LIST_SELECT = {
  tenantId: true,
  plan: true,
  status: true,
  currentPeriodEnd: true,
  createdAt: true,
} satisfies Prisma.SubscriptionSelect;

const ORG_DETAIL_SELECT = {
  id: true,
  name: true,
  slug: true,
  cnpj: true,
  createdAt: true,
} satisfies Prisma.organizationSelect;

const SUB_DETAIL_SELECT = {
  tenantId: true,
  plan: true,
  status: true,
  priceId: true,
  quantity: true,
  currentPeriodEnd: true,
  billingInterval: true,
  cancelAtPeriodEnd: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.SubscriptionSelect;

const PLAN_CHANGE_SELECT = {
  id: true,
  fromPlan: true,
  toPlan: true,
  interval: true,
  status: true,
  effectiveAt: true,
  createdAt: true,
  appliedAt: true,
  error: true,
} satisfies Prisma.PlanChangeIntentSelect;

/* ── Tipos devolvidos ─────────────────────────────────────────────────── */

export interface OrganizationListItem {
  tenantId: string;
  name: string;
  slug: string;
  /** `null` = clínica sem assinatura (ex.: onboarding) — aparece na lista. */
  plan: PlanId | null;
  status: SubscriptionStatus | null;
  currentPeriodEnd: Date | null;
  memberCount: number;
}

export interface ReadOrganizationsInput {
  adminUserId: string;
  /** 1-based; default 1. */
  page?: number;
  /** default 50, teto 200. */
  pageSize?: number;
  /** Filtro por status de assinatura; vazio/ausente = todas as clínicas. */
  statusFilter?: SubscriptionStatus[];
}

export interface ReadOrganizationsResult {
  items: OrganizationListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export type OrganizationDetailData = Prisma.organizationGetPayload<{
  select: typeof ORG_DETAIL_SELECT;
}>;
export type SubscriptionDetail = Prisma.SubscriptionGetPayload<{
  select: typeof SUB_DETAIL_SELECT;
}>;
export type PlanChangeHistoryItem = Prisma.PlanChangeIntentGetPayload<{
  select: typeof PLAN_CHANGE_SELECT;
}>;

export interface OrganizationDetail {
  organization: OrganizationDetailData;
  /** `null` = clínica sem assinatura. */
  subscription: SubscriptionDetail | null;
  planChangeHistory: PlanChangeHistoryItem[];
  /** Contagem de assentos = linhas em `member` da clínica. */
  memberCount: number;
}

export interface UsageCounterSummary {
  period: string;
  /**
   * `null` = SEM registro de uso no período (distinto de `0`, que é "houve
   * atividade e o contador está zerado"). O consumidor (Sprint 4) usa essa
   * distinção para não mostrar "0 consultas" enganoso.
   */
  aiConsultsCount: number | null;
}

export interface EntitlementOverrideView {
  key: EntitlementKey;
  value: EntitlementValue;
  reason: string | null;
  updatedAt: Date;
}

export interface EntitlementsResult {
  /** Plano da assinatura; `null` = sem assinatura/plano resolvido. */
  planId: PlanId | null;
  values: ResolvedEntitlements;
  sources: Record<EntitlementKey, EntitlementSource>;
  /** Overrides por tenant já decodificados (corrompidos/desconhecidos omitidos). */
  overrides: EntitlementOverrideView[];
}

/**
 * O uso de IA vive em `UsageCounter` com `kind` genérico; hoje só existe
 * "ai_consults" (ver o comentário de `AiUsageEvent` no schema). O custo do
 * Admin (US6) sai desse contador agregado — NUNCA de varrer encontros.
 */
const AI_CONSULTS_KIND = "ai_consults";

/* ── Leitores ─────────────────────────────────────────────────────────── */

/**
 * Lista clínicas com plano, status, próxima cobrança e contagem de membros,
 * paginada e opcionalmente filtrada por status (US2).
 *
 * TABELAS: `organization`, `Subscription`, `member`. Nenhuma clínica.
 *
 * `Subscription` não tem relação Prisma com `organization` (o `tenantId` é só
 * um `String`), então o join é feito em código:
 *   - com filtro → resolve as assinaturas no status pedido e depois as
 *     organizações correspondentes (clínica sem assinatura não entra no filtro);
 *   - sem filtro → lista TODAS as organizações e anexa a assinatura quando
 *     existe (clínica em onboarding aparece com `status: null`).
 */
export async function readOrganizations(
  input: ReadOrganizationsInput,
): Promise<ReadOrganizationsResult> {
  const page = Math.max(1, Math.trunc(input.page ?? 1));
  const pageSize = Math.min(200, Math.max(1, Math.trunc(input.pageSize ?? 50)));
  const skip = (page - 1) * pageSize;
  const statusFilter =
    input.statusFilter && input.statusFilter.length > 0 ? input.statusFilter : null;

  // Auditoria ANTES de qualquer leitura (US4, fail-closed).
  await recordAdminAudit({
    adminUserId: input.adminUserId,
    action: "organizations.listed",
    metadata: statusFilter ? { page, pageSize, statusFilter } : { page, pageSize },
  });

  if (statusFilter) {
    const subs = await prisma.subscription.findMany({
      where: { status: { in: statusFilter } },
      select: SUB_LIST_SELECT,
      orderBy: { createdAt: "desc" },
    });
    const total = subs.length;
    const pageSubs = subs.slice(skip, skip + pageSize);
    const ids = pageSubs.map((s) => s.tenantId);
    const [orgs, memberCounts] = await Promise.all([
      prisma.organization.findMany({ where: { id: { in: ids } }, select: ORG_LIST_SELECT }),
      countMembersByOrg(ids),
    ]);
    const orgById = new Map(orgs.map((o) => [o.id, o]));
    const items = pageSubs.flatMap((sub) => {
      const org = orgById.get(sub.tenantId);
      // Assinatura órfã (organização removida): sai da lista em vez de virar erro.
      if (!org) return [];
      return [toListItem(org, sub, memberCounts.get(org.id) ?? 0)];
    });
    return { items, total, page, pageSize };
  }

  const [total, orgs] = await Promise.all([
    prisma.organization.count(),
    prisma.organization.findMany({
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
      select: ORG_LIST_SELECT,
    }),
  ]);
  const ids = orgs.map((o) => o.id);
  const [subs, memberCounts] = await Promise.all([
    prisma.subscription.findMany({ where: { tenantId: { in: ids } }, select: SUB_LIST_SELECT }),
    countMembersByOrg(ids),
  ]);
  const subByTenant = new Map(subs.map((s) => [s.tenantId, s]));
  const items = orgs.map((org) =>
    toListItem(org, subByTenant.get(org.id) ?? null, memberCounts.get(org.id) ?? 0),
  );
  return { items, total, page, pageSize };
}

/**
 * Detalhe de uma clínica: organização, assinatura, histórico de troca de plano
 * e contagem de assentos (US3). Devolve `null` quando a clínica não existe — a
 * camada de action converte para 404, nunca 500 cru.
 *
 * TABELAS: `organization`, `Subscription`, `PlanChangeIntent`, `member`.
 * Nenhuma clínica.
 */
export async function readOrganizationDetail(
  adminUserId: string,
  tenantId: string,
): Promise<OrganizationDetail | null> {
  await recordAdminAudit({ adminUserId, action: "client.viewed", targetTenantId: tenantId });

  const [organization, subscription, planChangeHistory, memberCount] = await Promise.all([
    prisma.organization.findUnique({ where: { id: tenantId }, select: ORG_DETAIL_SELECT }),
    prisma.subscription.findUnique({ where: { tenantId }, select: SUB_DETAIL_SELECT }),
    prisma.planChangeIntent.findMany({
      where: { tenantId },
      select: PLAN_CHANGE_SELECT,
      orderBy: { createdAt: "desc" },
    }),
    prisma.member.count({ where: { organizationId: tenantId } }),
  ]);

  if (!organization) return null;

  return { organization, subscription, planChangeHistory, memberCount };
}

/**
 * Contador de consultas com IA de uma clínica num período (AAAA-MM), para US3/US6.
 *
 * TABELAS: `UsageCounter`. Nenhuma clínica.
 *
 * Devolve `aiConsultsCount: null` quando não há linha no período — o chamador
 * distingue "sem uso registrado" de "uso zero".
 */
export async function readUsageCounter(
  adminUserId: string,
  tenantId: string,
  period: string,
): Promise<UsageCounterSummary> {
  await recordAdminAudit({
    adminUserId,
    action: "usage.viewed",
    targetTenantId: tenantId,
    metadata: { period, kind: AI_CONSULTS_KIND },
  });

  const row = await prisma.usageCounter.findUnique({
    where: { tenantId_kind_period: { tenantId, kind: AI_CONSULTS_KIND, period } },
    select: { count: true },
  });

  return { period, aiConsultsCount: row?.count ?? null };
}

export interface UsageForCostEstimate {
  /** `false` = clínica não existe (ou foi anonimizada) → 404 na action. */
  exists: boolean;
  period: string;
  /**
   * `null` = SEM registro de uso no período (a action trata como 0 consultas →
   * custo 0). Distinto de "clínica não existe" (`exists: false`): sem essa
   * distinção, um tenant inexistente devolveria "R$ 0,00 estimado" — o número
   * enganoso que a US6 manda evitar.
   */
  aiConsultsCount: number | null;
}

/**
 * Uso de IA + EXISTÊNCIA da clínica num período (AAAA-MM), para a estimativa de
 * custo (US6, Feature 7.1).
 *
 * TABELAS: `organization` (existência), `UsageCounter` (contagem). Nenhuma
 * clínica — só plano de negócio.
 *
 * Separado de `readUsageCounter` de propósito: a estimativa precisa distinguir
 * "clínica não existe" (→ 404) de "existe sem uso" (→ custo 0). Resolver as duas
 * leituras aqui, sob UMA auditoria (`usage.viewed` com `purpose: "cost_estimate"`),
 * mantém o invariante do módulo (audita ANTES de devolver) sem gerar uma segunda
 * linha de trilha só para provar existência.
 */
export async function readUsageForCostEstimate(
  adminUserId: string,
  tenantId: string,
  period: string,
): Promise<UsageForCostEstimate> {
  await recordAdminAudit({
    adminUserId,
    action: "usage.viewed",
    targetTenantId: tenantId,
    metadata: { period, kind: AI_CONSULTS_KIND, purpose: "cost_estimate" },
  });

  const [org, row] = await Promise.all([
    prisma.organization.findUnique({ where: { id: tenantId }, select: { id: true } }),
    prisma.usageCounter.findUnique({
      where: { tenantId_kind_period: { tenantId, kind: AI_CONSULTS_KIND, period } },
      select: { count: true },
    }),
  ]);

  return { exists: org !== null, period, aiConsultsCount: row?.count ?? null };
}

/**
 * Entitlements resolvidos de uma clínica: valor do plano + override por tenant
 * (US3/US5). Também devolve a lista de overrides crus (para a UI mostrar "este
 * cliente tem exceção" e o motivo).
 *
 * TABELAS: `Subscription` (resolver o plano), `PlanEntitlement`,
 * `TenantEntitlementOverride`. Nenhuma clínica.
 *
 * Resolução espelha `apps/web/lib/entitlements.ts` (override > valor do plano >
 * fallback), com a MESMA disciplina fail-closed: valor ausente ou corrompido
 * cai em `ZERO_ENTITLEMENTS`, NUNCA em "ilimitado". A diferença é deliberada:
 * este é um leitor de RELATÓRIO do Admin, não um gate de runtime — por isso NÃO
 * aplica o "assinatura inativa → zero" do web (o operador precisa enxergar o que
 * a clínica tem configurado para decidir um override, US5). Override é concessão
 * explícita por tenant e vale mesmo sem plano resolvido.
 */
export async function readEntitlements(
  adminUserId: string,
  tenantId: string,
): Promise<EntitlementsResult> {
  await recordAdminAudit({ adminUserId, action: "entitlements.viewed", targetTenantId: tenantId });

  const [subscription, overrideRows] = await Promise.all([
    prisma.subscription.findUnique({ where: { tenantId }, select: { plan: true } }),
    prisma.tenantEntitlementOverride.findMany({
      where: { tenantId },
      select: { key: true, value: true, reason: true, updatedAt: true },
    }),
  ]);

  const planId = (subscription?.plan ?? null) as PlanId | null;
  const planRows = planId
    ? await prisma.planEntitlement.findMany({
        where: { plan: planId },
        select: { key: true, value: true },
      })
    : [];

  const overrideByKey = new Map(overrideRows.map((r) => [r.key, r.value] as const));
  const planByKey = new Map(planRows.map((r) => [r.key, r.value] as const));

  const values = {} as ResolvedEntitlements;
  const sources = {} as Record<EntitlementKey, EntitlementSource>;

  for (const key of ENTITLEMENT_KEYS) {
    const override = overrideByKey.get(key);
    if (override !== undefined) {
      const decoded = decodeEntitlementValue(override);
      if (decoded !== undefined) {
        values[key] = decoded;
        sources[key] = "override";
        continue;
      }
    }
    const planValue = planByKey.get(key);
    if (planValue !== undefined) {
      const decoded = decodeEntitlementValue(planValue);
      if (decoded !== undefined) {
        values[key] = decoded;
        sources[key] = "plan";
        continue;
      }
    }
    // Ausente ou corrompido: fail-closed em ZERO, nunca ilimitado.
    values[key] = ZERO_ENTITLEMENTS[key];
    sources[key] = "fallback";
  }

  const overrides = overrideRows.flatMap<EntitlementOverrideView>((r) => {
    const key = r.key as EntitlementKey;
    if (!ENTITLEMENT_KEYS.includes(key)) return []; // chave desconhecida
    const value = decodeEntitlementValue(r.value);
    if (value === undefined) return []; // valor corrompido
    return [{ key, value, reason: r.reason ?? null, updatedAt: r.updatedAt }];
  });

  return { planId, values, sources, overrides };
}

/* ── Escrita comercial ────────────────────────────────────────────────── */

/**
 * A clínica-alvo do override não existe (ou foi anonimizada). Erro de NEGÓCIO
 * tipado para a action converter em 404 — nunca um 500 cru, e nunca um override
 * órfão apontando para um tenant que não existe (`api_spec`: 404).
 */
export class EntitlementTenantNotFoundError extends Error {
  constructor(readonly tenantId: string) {
    super(`Clínica não encontrada: ${tenantId}`);
    this.name = "EntitlementTenantNotFoundError";
  }
}

export interface WriteEntitlementOverrideInput {
  adminUserId: string;
  tenantId: string;
  key: EntitlementKey;
  /** Já na faixa plausível (a action barra o 422 antes de chegar aqui). */
  value: EntitlementValue;
  /** Motivo obrigatório, já validado/trimado na borda (nunca vazio aqui). */
  reason: string;
}

export interface WrittenEntitlementOverride {
  tenantId: string;
  key: EntitlementKey;
  value: EntitlementValue;
  reason: string;
  updatedAt: Date;
}

/**
 * Grava (ou sobrescreve) a exceção de entitlement de UMA clínica — a primeira
 * escrita comercial do Admin (US5, Feature 5.1).
 *
 * TABELAS: `organization` (existência), `TenantEntitlementOverride` (upsert),
 * `AdminAuditLog` (auditoria). Nenhuma clínica.
 *
 * Tudo numa transação, nesta ordem:
 *   1. confirma que a clínica existe (senão `EntitlementTenantNotFoundError` →
 *      rollback, nada gravado, nada auditado — 404 na action);
 *   2. `upsert` por `[tenantId, key]` — sem lock otimista no v1 (single-user):
 *      duas edições concorrentes do mesmo par → a segunda vence, e fica
 *      registrada como tal no audit (SPEC 5.1, caso concorrente);
 *   3. `recordAdminAudit("entitlement.overridden")` DENTRO da transação, com o
 *      motivo e os valores antigo→novo no metadata.
 *
 * A atomicidade é a garantia de G3: ou a exceção E seu rastro entram juntos, ou
 * nada entra. Sem transação, uma falha entre upsert e audit produziria uma
 * mudança comercial sem trilha — o oposto do que a auditoria existe para dar.
 *
 * O valor é serializado com `encodeEntitlementValue` (JSON numa coluna de
 * texto), o MESMO formato que `readEntitlements`/`decodeEntitlementValue` leem —
 * a coluna `value` é `String`, não `Json` nativo.
 */
export async function writeEntitlementOverride(
  input: WriteEntitlementOverrideInput,
): Promise<WrittenEntitlementOverride> {
  const { adminUserId, tenantId, key, value, reason } = input;
  const encoded = encodeEntitlementValue(value);

  const row = await prisma.$transaction(async (tx) => {
    const org = await tx.organization.findUnique({
      where: { id: tenantId },
      select: { id: true },
    });
    if (!org) throw new EntitlementTenantNotFoundError(tenantId);

    // Valor anterior (se houver) para o metadata antigo→novo. Decodificado para
    // registrar o valor semântico, não a string crua; ausência é distinguida de
    // "override anterior era null" por `hadPreviousOverride`.
    const existing = await tx.tenantEntitlementOverride.findUnique({
      where: { tenantId_key: { tenantId, key } },
      select: { value: true },
    });
    const previousValue = existing ? decodeEntitlementValue(existing.value) ?? null : null;

    const upserted = await tx.tenantEntitlementOverride.upsert({
      where: { tenantId_key: { tenantId, key } },
      create: { tenantId, key, value: encoded, reason },
      update: { value: encoded, reason },
      select: { updatedAt: true },
    });

    await recordAdminAudit(
      {
        adminUserId,
        action: "entitlement.overridden",
        targetTenantId: tenantId,
        metadata: {
          key,
          reason,
          newValue: value,
          previousValue,
          hadPreviousOverride: existing !== null,
        },
      },
      tx,
    );

    return upserted;
  });

  return { tenantId, key, value, reason, updatedAt: row.updatedAt };
}

/* ── Catálogo de planos (Sprint 6 / US7) ──────────────────────────────── */

/**
 * Preço de um [plano, intervalo] no catálogo. `stripePriceId: null` = ainda NÃO
 * sincronizado com o Stripe: o valor veio do fallback `PLANS` (D9 — web/site
 * seguem lendo a constante até a frente separada), não de uma linha `PlanPricing`.
 */
export interface PlanPriceView {
  interval: BillingInterval;
  unitAmountCents: number;
  stripePriceId: string | null;
  lookupKey: string;
  source: "db" | "fallback";
}

/** Capacidade de um plano no catálogo (do `PlanEntitlement` ou fallback `PLANS`). */
export interface PlanEntitlementView {
  key: EntitlementKey;
  value: EntitlementValue;
  source: "db" | "fallback";
}

export interface PlanCatalogEntry {
  plan: PlanId;
  name: string;
  /** Sempre os dois intervalos: month e year. */
  prices: PlanPriceView[];
  /** Todas as chaves de `ENTITLEMENT_KEYS`, na ordem do catálogo. */
  entitlements: PlanEntitlementView[];
}

export type PlanCatalog = PlanCatalogEntry[];

const INTERVALS: readonly BillingInterval[] = ["month", "year"];

/**
 * Lê o catálogo dos 3 planos para a tela de planos (US7, Feature 6.5).
 *
 * TABELAS: `PlanPricing` (preço ativo sincronizado), `PlanEntitlement`
 * (capacidades). Nenhuma clínica — catálogo comercial global.
 *
 * FALLBACK (D9): quando não há linha `PlanPricing active=true` para um [plano,
 * intervalo], cai no `PLANS` hardcoded (preço + lookup_key), com `stripePriceId:
 * null` e `source:"fallback"` — a UI mostra "ainda não sincronizado". O mesmo
 * vale para capacidades sem linha em `PlanEntitlement` (fallback no seed derivado
 * de `PLANS`). Assim a tela nunca fica vazia antes da 1ª edição.
 *
 * Auditado como `plans.viewed` (US4/G2): mantém o invariante "toda leitura de
 * dado de negócio deste módulo grava trilha ANTES de devolver o dado".
 */
export async function readPlanCatalog(adminUserId: string): Promise<PlanCatalog> {
  await recordAdminAudit({ adminUserId, action: "plans.viewed" });

  const [priceRows, entitlementRows] = await Promise.all([
    prisma.planPricing.findMany({
      where: { active: true },
      select: { plan: true, interval: true, stripePriceId: true, lookupKey: true, unitAmountCents: true },
    }),
    prisma.planEntitlement.findMany({ select: { plan: true, key: true, value: true } }),
  ]);

  // Índices para lookup O(1): preço por [plan|interval], entitlement por [plan|key].
  const priceByKey = new Map(priceRows.map((r) => [`${r.plan}|${r.interval}`, r] as const));
  const entByKey = new Map(entitlementRows.map((r) => [`${r.plan}|${r.key}`, r.value] as const));

  return PLAN_IDS.map((plan) => {
    const def = PLANS[plan];
    const seed = planEntitlementsFromCatalog(plan);

    const prices: PlanPriceView[] = INTERVALS.map((interval) => {
      const row = priceByKey.get(`${plan}|${interval}`);
      if (row) {
        return {
          interval,
          unitAmountCents: row.unitAmountCents,
          stripePriceId: row.stripePriceId,
          lookupKey: row.lookupKey,
          source: "db",
        };
      }
      // Fallback D9: preço e lookup_key do PLANS; sem priceId (não sincronizado).
      return {
        interval,
        unitAmountCents: interval === "year" ? def.annualCents : def.monthlyCents,
        stripePriceId: null,
        lookupKey: interval === "year" ? def.lookupKeys.annual : def.lookupKeys.monthly,
        source: "fallback",
      };
    });

    const entitlements: PlanEntitlementView[] = ENTITLEMENT_KEYS.map((key) => {
      const raw = entByKey.get(`${plan}|${key}`);
      if (raw !== undefined) {
        const decoded = decodeEntitlementValue(raw);
        if (decoded !== undefined) return { key, value: decoded, source: "db" };
      }
      // Ausente ou corrompido: fallback no seed do plano (nunca "ilimitado" por omissão).
      return { key, value: seed[key], source: "fallback" };
    });

    return { plan, name: def.name, prices, entitlements };
  });
}

/* ── Escrita comercial: PREÇO do plano (US7, Feature 6.3) ──────────────── */

export interface WritePlanPricingInput {
  adminUserId: string;
  plan: PlanId;
  interval: BillingInterval;
  /** Price JÁ criado no Stripe pela action (esta função só grava a cópia). */
  stripePriceId: string;
  lookupKey: string;
  unitAmountCents: number;
}

export interface WrittenPlanPricing {
  plan: PlanId;
  interval: BillingInterval;
  stripePriceId: string;
  lookupKey: string;
  unitAmountCents: number;
  /** Preço/id anteriores desativados nesta operação; `null` = 1ª edição do par. */
  previousUnitAmountCents: number | null;
  previousStripePriceId: string | null;
}

/**
 * Grava a cópia local do Price NOVO (US7, Feature 6.3) — o 2º passo do
 * tudo-ou-nada, chamado pela action SÓ DEPOIS de o Stripe confirmar o Price.
 *
 * TABELAS: `PlanPricing` (desativa antigo + insere novo), `AdminAuditLog`.
 * Nenhuma clínica.
 *
 * Tudo numa transação, nesta ORDEM (não é cosmética):
 *   1. desativa o `active=true` anterior do par [plan, interval], SE existir —
 *      PRECISA vir antes do insert, senão o índice UNIQUE PARCIAL barra dois
 *      `active=true` no mesmo par (a invariante do catálogo);
 *   2. insere a linha nova `active=true`;
 *   3. `recordAdminAudit("plan.price_changed")` com antigo→novo, DENTRO da
 *      transação (atômico — mudança de preço e trilha entram juntas ou nada entra).
 *
 * O Price antigo continua existindo no Stripe (grandfathering, D7): esta função
 * só marca a NOSSA cópia como `active=false`. Assinaturas ativas não são tocadas.
 *
 * 1ª edição do par (nenhum `active=true` antes): não há o que desativar — só
 * insere. Se o INSERT violar o índice parcial (duas edições concorrentes venceram
 * a corrida — a outra transação inseriu primeiro), o erro sobe para a action
 * tratar como inconsistência crítica (o Price já foi criado no Stripe → órfão).
 */
export async function writePlanPricing(
  input: WritePlanPricingInput,
): Promise<WrittenPlanPricing> {
  const { adminUserId, plan, interval, stripePriceId, lookupKey, unitAmountCents } = input;

  return prisma.$transaction(async (tx) => {
    const previous = await tx.planPricing.findFirst({
      where: { plan, interval, active: true },
      select: { id: true, stripePriceId: true, unitAmountCents: true },
    });

    if (previous) {
      await tx.planPricing.update({ where: { id: previous.id }, data: { active: false } });
    }

    await tx.planPricing.create({
      data: { plan, interval, stripePriceId, lookupKey, unitAmountCents, active: true },
    });

    await recordAdminAudit(
      {
        adminUserId,
        action: "plan.price_changed",
        metadata: {
          plan,
          interval,
          newStripePriceId: stripePriceId,
          newLookupKey: lookupKey,
          newUnitAmountCents: unitAmountCents,
          previousStripePriceId: previous?.stripePriceId ?? null,
          previousUnitAmountCents: previous?.unitAmountCents ?? null,
        },
      },
      tx,
    );

    return {
      plan,
      interval,
      stripePriceId,
      lookupKey,
      unitAmountCents,
      previousUnitAmountCents: previous?.unitAmountCents ?? null,
      previousStripePriceId: previous?.stripePriceId ?? null,
    };
  });
}

/* ── Escrita comercial: CAPACIDADE do plano (US7, Feature 6.4) ─────────── */

/**
 * Valor de capacidade incoerente com as chaves-irmãs do plano (ex.: `max_doctors`
 * numérico < `included_doctors`). Erro de NEGÓCIO tipado para a action converter
 * em 422 — forma certa (passou o Zod), valor implausível no contexto do plano.
 */
export class PlanEntitlementRangeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlanEntitlementRangeError";
  }
}

export interface WritePlanEntitlementInput {
  adminUserId: string;
  plan: PlanId;
  key: EntitlementKey;
  value: EntitlementValue;
}

export interface WrittenPlanEntitlement {
  plan: PlanId;
  key: EntitlementKey;
  value: EntitlementValue;
  /** Valor anterior (decodificado); `null` = não havia linha ou estava corrompida. */
  previousValue: EntitlementValue | null;
}

/**
 * Upsert de uma capacidade do plano (US7, Feature 6.4), reusando `PlanEntitlement`
 * já existente — NÃO cria tabela nova.
 *
 * TABELAS: `PlanEntitlement` (upsert por [plan, key]), `AdminAuditLog`. Nenhuma
 * clínica.
 *
 * Numa transação:
 *   1. lê as capacidades atuais do plano (fallback no seed de `PLANS` para chave
 *      ainda sem linha) e aplica a mudança em memória;
 *   2. COERÊNCIA: se `max_doctors` e `included_doctors` resultarem ambos numéricos
 *      com `max < included`, lança `PlanEntitlementRangeError` (→ 422), rollback,
 *      nada gravado. `"unlimited"` no teto sempre passa;
 *   3. upsert do valor (serializado com `encodeEntitlementValue`, mesmo formato
 *      que `readEntitlements`/`readPlanCatalog` decodificam);
 *   4. `recordAdminAudit("plan.entitlement_changed")` com antigo→novo, atômico.
 *
 * Sem lock otimista (single-user, v1): duas edições concorrentes da mesma chave →
 * a segunda vence e fica registrada como tal (mesma política do override, US5).
 */
export async function writePlanEntitlement(
  input: WritePlanEntitlementInput,
): Promise<WrittenPlanEntitlement> {
  const { adminUserId, plan, key, value } = input;
  const encoded = encodeEntitlementValue(value);

  return prisma.$transaction(async (tx) => {
    const rows = await tx.planEntitlement.findMany({
      where: { plan },
      select: { key: true, value: true },
    });
    const existingKeys = new Set(rows.map((r) => r.key));
    const decodedByKey = new Map(rows.map((r) => [r.key, decodeEntitlementValue(r.value)] as const));
    const seed = planEntitlementsFromCatalog(plan);

    // Valor efetivo de uma chave APÓS a mudança (a chave editada usa o novo valor).
    const effective = (k: EntitlementKey): EntitlementValue => {
      if (k === key) return value;
      const decoded = decodedByKey.get(k);
      return decoded !== undefined ? decoded : seed[k];
    };

    // Coerência teto × inclusos: só barra quando AMBOS são números concretos.
    const included = effective("included_doctors");
    const max = effective("max_doctors");
    if (typeof included === "number" && typeof max === "number" && max < included) {
      throw new PlanEntitlementRangeError(
        `O teto de profissionais (${max}) não pode ser menor que os inclusos (${included}).`,
      );
    }

    const previousDecoded = decodedByKey.get(key);
    const previousValue =
      existingKeys.has(key) && previousDecoded !== undefined ? previousDecoded : null;

    await tx.planEntitlement.upsert({
      where: { plan_key: { plan, key } },
      create: { plan, key, value: encoded },
      update: { value: encoded },
    });

    await recordAdminAudit(
      {
        adminUserId,
        action: "plan.entitlement_changed",
        metadata: {
          plan,
          key,
          newValue: value,
          previousValue,
          hadPreviousRow: existingKeys.has(key),
        },
      },
      tx,
    );

    return { plan, key, value, previousValue };
  });
}

/* ── Helpers internos ─────────────────────────────────────────────────── */

type OrgListRow = Prisma.organizationGetPayload<{ select: typeof ORG_LIST_SELECT }>;
type SubListRow = Prisma.SubscriptionGetPayload<{ select: typeof SUB_LIST_SELECT }>;

function toListItem(
  org: OrgListRow,
  sub: SubListRow | null,
  memberCount: number,
): OrganizationListItem {
  return {
    tenantId: org.id,
    name: org.name,
    slug: org.slug,
    plan: (sub?.plan ?? null) as PlanId | null,
    status: sub?.status ?? null,
    currentPeriodEnd: sub?.currentPeriodEnd ?? null,
    memberCount,
  };
}

/** Conta membros por organização numa tacada (evita N+1 na listagem). */
async function countMembersByOrg(orgIds: string[]): Promise<Map<string, number>> {
  if (orgIds.length === 0) return new Map();
  const rows = await prisma.member.groupBy({
    by: ["organizationId"],
    where: { organizationId: { in: orgIds } },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.organizationId, r._count._all]));
}
