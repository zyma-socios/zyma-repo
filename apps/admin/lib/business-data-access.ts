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
  type ClientSortBy,
  type EntitlementKey,
  type EntitlementSource,
  type EntitlementValue,
  type PlanId,
  type ResolvedEntitlements,
  type SortDirection,
} from "@repo/contracts";
import { recordAdminAudit } from "./admin-audit";
import { escapeLikeWildcards } from "./like-escape";
import { getAvgCostCentsPerConsult } from "./env";
import {
  currentPeriodSaoPaulo,
  recentPeriods,
  saoPauloMonthStartUtc,
  saoPauloPeriodOf,
} from "./period";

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
  /** Cadastro da clínica. Exposto porque a lista ordena por ele — coluna
      ordenável cujo valor não aparece é ordenação às cegas. */
  createdAt: Date;
}

export interface ReadOrganizationsInput {
  adminUserId: string;
  /** 1-based; default 1. */
  page?: number;
  /** default 50, teto 200. */
  pageSize?: number;
  /** Filtro por status de assinatura; vazio/ausente = todas as clínicas. */
  statusFilter?: SubscriptionStatus[];
  /** Texto livre sobre nome, slug e CNPJ. Já vem trimado da borda. */
  search?: string;
  /** Coluna de ordenação; só as que o banco resolve (ver `ClientSortBySchema`). */
  sortBy?: ClientSortBy;
  sortDir?: SortDirection;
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
  const search = input.search?.trim() || null;
  const sortBy: ClientSortBy = input.sortBy ?? "createdAt";
  const sortDir: SortDirection = input.sortDir ?? "desc";
  /*
   * O `{ id: "asc" }` no fim NÃO é enfeite: sem desempate, duas clínicas com o
   * mesmo nome não têm ordem definida, e o Postgres usa um plano de sort
   * diferente para `LIMIT/OFFSET` (top-N heapsort) do que para o sort completo.
   * O resultado é a mesma linha fechando uma página e abrindo a seguinte
   * enquanto outra some da listagem inteira — com o total do rodapé correto,
   * porque o `count` não erra. Ninguém percebe que um cliente ficou invisível.
   *
   * Hoje é latente (27 clínicas, 50 por página) e vira real no cliente 51.
   * Já existem nomes empatados na base de dev.
   */
  const orderBy: Prisma.organizationOrderByWithRelationInput[] = [
    { [sortBy]: sortDir } as Prisma.organizationOrderByWithRelationInput,
    { id: "asc" },
  ];

  /**
   * Busca textual: nome, slug e CNPJ, sem diferenciar maiúsculas.
   *
   * O termo passa por `escapeLikeWildcards` porque o `contains` do Prisma vira
   * `ILIKE '%' || $1 || '%'` e NÃO escapa curinga: sem isso, `?q=%` casa com a
   * base inteira e `a%b` casa com nomes que não contêm `a%b` em lugar nenhum.
   * Não é injeção de SQL (o parâmetro está ligado) — é resultado mentiroso,
   * mais um full scan por tecla digitada.
   */
  const termo = search ? escapeLikeWildcards(search) : null;
  const searchWhere: Prisma.organizationWhereInput | undefined = termo
    ? {
        OR: [
          { name: { contains: termo, mode: "insensitive" } },
          { slug: { contains: termo, mode: "insensitive" } },
          { cnpj: { contains: termo, mode: "insensitive" } },
        ],
      }
    : undefined;

  // Auditoria ANTES de qualquer leitura (US4, fail-closed). O termo buscado
  // entra na trilha: saber O QUE alguém procurou é metade do valor da auditoria.
  await recordAdminAudit({
    adminUserId: input.adminUserId,
    action: "organizations.listed",
    metadata: {
      page,
      pageSize,
      sortBy,
      sortDir,
      ...(statusFilter ? { statusFilter } : {}),
      ...(search ? { search } : {}),
    },
  });

  if (statusFilter) {
    /*
     * Caminho com filtro: continua carregando as assinaturas do status e
     * cortando a página em memória (dívida conhecida, sprint 3). O que este
     * sprint garante é que ordenação e busca sejam aplicadas ANTES do corte —
     * ordenar depois de fatiar ordenaria só a fatia, e a página 2 mostraria
     * linhas fora de ordem sem nada denunciar.
     */
    const subs = await prisma.subscription.findMany({
      where: { status: { in: statusFilter } },
      select: SUB_LIST_SELECT,
    });
    const tenantIds = subs.map((s) => s.tenantId);
    // A busca entra aqui, junto do recorte por id: quem filtra por status E
    // digita um nome tem que ver a interseção, não a união.
    const orgs = await prisma.organization.findMany({
      where: searchWhere ? { AND: [{ id: { in: tenantIds } }, searchWhere] } : { id: { in: tenantIds } },
      orderBy,
      select: ORG_LIST_SELECT,
    });
    const subByTenant = new Map(subs.map((s) => [s.tenantId, s]));
    // `orgs` já vem ordenado pelo banco; a assinatura órfã (organização
    // removida) simplesmente não tem par aqui e some da lista.
    const total = orgs.length;
    const pageOrgs = orgs.slice(skip, skip + pageSize);
    const memberCounts = await countMembersByOrg(pageOrgs.map((o) => o.id));
    const items = pageOrgs.flatMap((org) => {
      const sub = subByTenant.get(org.id);
      if (!sub) return [];
      return [toListItem(org, sub, memberCounts.get(org.id) ?? 0)];
    });
    return { items, total, page, pageSize };
  }

  const [total, orgs] = await Promise.all([
    prisma.organization.count({ where: searchWhere }),
    prisma.organization.findMany({
      where: searchWhere,
      orderBy,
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

/* ── Dashboard "Início" (redesign): visão agregada de TODAS as clínicas ──── */

/** Janela da série "novos clientes por mês" — 12 meses até o corrente. */
const DASHBOARD_SERIES_MONTHS = 12;

export interface DashboardPlanUsage {
  plan: PlanId;
  /** Assinaturas com status ACTIVE nesse plano. `0` REAL quando não há nenhuma. */
  activeCount: number;
}

export interface DashboardMonthlyNewClients {
  /** Período AAAA-MM (America/Sao_Paulo). */
  period: string;
  /** Clínicas criadas nesse mês — contagem REAL de `organization.createdAt`. */
  count: number;
}

/**
 * Agregados do dashboard. TODOS os números rastreiam linhas reais do banco; os
 * campos `null`/aproximados estão marcados como tais (nunca placeholder que
 * pareça real). A UI decide o rótulo honesto a partir destes campos.
 */
export interface DashboardMetrics {
  /** Período corrente AAAA-MM (America/Sao_Paulo) — rótulo dos KPIs do mês. */
  period: string;

  /* ── Métrica 1 — Custo de API do mês (agregado de todas as clínicas) ── */
  /** Σ `UsageCounter.count` (kind "ai_consults", período corrente). REAL. */
  aiConsultsTotal: number;
  /** Custo médio por consulta em centavos (env D2); `null` = env não configurada. */
  avgCostCentsPerConsult: number | null;
  /** `aiConsultsTotal × avgCost`; `null` quando o custo é indisponível (env ausente). */
  apiCostCents: number | null;

  /* ── Métrica 2 — Novos clientes no mês corrente ── */
  newClientsThisMonth: number;

  /* ── Métrica 3 — MRR (receita mensal recorrente APROXIMADA) ── */
  /** Assinaturas com status ACTIVE (denominador do MRR). */
  activeSubscriptions: number;
  /** Quantas ACTIVE entraram no MRR (plano resolvível). ≤ `activeSubscriptions`. */
  mrrPricedSubscriptions: number;
  /** Σ do preço-base mensal-normalizado das ACTIVE, em centavos. Aproximação (ver doc). */
  mrrCents: number;

  /* ── Métrica 4 — Planos mais usados (ACTIVE por plano) ── */
  planUsage: DashboardPlanUsage[];

  /* ── Métrica 5 — Série "novos clientes por mês" (12 meses, do + antigo ao atual) ── */
  newClientsByMonth: DashboardMonthlyNewClients[];
}

/**
 * Lê TODOS os agregados do dashboard "Início" numa tacada (redesign, Fase 1).
 *
 * TABELAS: `UsageCounter` (uso de IA agregado), `organization` (createdAt),
 * `Subscription` (plano/intervalo/status), `PlanPricing` (preço ativo D9).
 * NENHUMA tabela clínica — só plano de negócio, com `select` explícito.
 *
 * Auditado como `dashboard.viewed` ANTES de qualquer query (invariante do
 * módulo: audita-antes-de-devolver, fail-closed).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * FÓRMULA DE CADA MÉTRICA (rastreabilidade — nada é inventado)
 *
 * 1. CUSTO DE API DO MÊS — `apiCostCents`.
 *    `aiConsultsTotal` = Σ `UsageCounter.count` onde `kind="ai_consults"` e
 *    `period = currentPeriodSaoPaulo()` (via `aggregate _sum`) — total REAL de
 *    consultas com IA no mês, somado cross-tenant. Custo = `aiConsultsTotal ×
 *    getAvgCostCentsPerConsult()`. Se a env não está configurada (retorna
 *    `null`), `apiCostCents = null` ("indisponível" na UI, mesma disciplina do
 *    `getEstimatedApiCost`) — mas `aiConsultsTotal` continua REAL e exibível.
 *
 * 2. NOVOS CLIENTES DO MÊS — `newClientsThisMonth`.
 *    `organization.count({ createdAt: { gte: saoPauloMonthStartUtc(period) } })`.
 *    Fronteira ancorada no início do mês em America/Sao_Paulo (Brasil UTC-3
 *    fixo → meia-noite SP = 03:00 UTC do dia 1), o MESMO fuso de `period.ts`.
 *
 * 3. MRR — `mrrCents` (APROXIMAÇÃO declarada de preço-base).
 *    Só assinaturas `status === "ACTIVE"` entram (definição de "paga/ativa"):
 *    TRIALING (ainda não paga), PAST_DUE (em atraso), CANCELED e INCOMPLETE
 *    ficam FORA da receita. Para cada ACTIVE resolve o preço-base do par
 *    (plan, interval) por `PlanPricing active=true` (D9) e, na ausência, cai no
 *    fallback `PLANS` — a MESMA resolução de `readPlanCatalog`. `billingInterval`
 *    null → tratado como "month". Normaliza anual→mensal: assinatura anual
 *    contribui `round(base/12)` por mês. Soma em centavos.
 *      ⚠️ APROXIMAÇÃO: usa o PREÇO-BASE do plano por assinatura, SEM multiplicar
 *      por `Subscription.quantity`. O preço-base é FLAT por conta (cobre
 *      `includedDoctors`); assentos extras são um item Stripe SEPARADO
 *      (`extra_doctor_cents` × médicos além dos inclusos, ver
 *      apps/web/lib/billing.ts) que a Zyma NÃO guarda faturado localmente. Logo
 *      isto é uma estimativa de preço-base, não o faturamento real do Stripe —
 *      a receita de assentos extras não está refletida. ACTIVE sem plano
 *      resolvido (legado per-seat) fica fora do MRR (`mrrPricedSubscriptions <
 *      activeSubscriptions`), sem inventar preço.
 *
 * 4. PLANOS MAIS USADOS — `planUsage`.
 *    `subscription.groupBy({ by: ["plan"], where: { status: "ACTIVE" } })`,
 *    projetado sobre `PLAN_IDS` (planos sem ACTIVE aparecem com `0` real).
 *
 * 5. SÉRIE MENSAL — `newClientsByMonth` (12 meses).
 *    NÃO é receita — a série histórica de MRR é PENDÊNCIA (sem snapshot de
 *    preços/assinaturas ao longo do tempo, não é reconstruível de forma barata
 *    e precisa). No lugar, uma série HONESTA e barata: `organization.createdAt`
 *    da janela de 12 meses, bucketizado por mês em SP (`saoPauloPeriodOf`) —
 *    contagem de NOVAS clínicas, rotulada como tal na UI (jamais "receita").
 */
export async function readDashboardMetrics(
  adminUserId: string,
): Promise<DashboardMetrics> {
  const period = currentPeriodSaoPaulo();
  const monthStartUtc = saoPauloMonthStartUtc(period);
  const seriesPeriods = recentPeriods(DASHBOARD_SERIES_MONTHS); // + antigo → atual
  const seriesStartUtc = saoPauloMonthStartUtc(seriesPeriods[0] ?? period);

  // Invariante do módulo: AUDITA antes de qualquer leitura (US4, fail-closed).
  await recordAdminAudit({ adminUserId, action: "dashboard.viewed", metadata: { period } });

  const [usageAgg, newClientsThisMonth, activeSubs, activeByPlan, orgsInWindow, activePriceRows] =
    await Promise.all([
      // 1) Total de consultas com IA no mês (agregado cross-tenant).
      prisma.usageCounter.aggregate({
        where: { kind: AI_CONSULTS_KIND, period },
        _sum: { count: true },
      }),
      // 2) Novos clientes no mês corrente (fronteira ancorada em SP).
      prisma.organization.count({ where: { createdAt: { gte: monthStartUtc } } }),
      // 3) Assinaturas ativas p/ o MRR — só plano + intervalo (nada clínico).
      prisma.subscription.findMany({
        where: { status: "ACTIVE" },
        select: { plan: true, billingInterval: true },
      }),
      // 4) Contagem de ACTIVE por plano.
      prisma.subscription.groupBy({
        by: ["plan"],
        where: { status: "ACTIVE" },
        _count: { _all: true },
      }),
      // 5) createdAt das clínicas da janela de 12 meses (bucketiza por mês SP).
      prisma.organization.findMany({
        where: { createdAt: { gte: seriesStartUtc } },
        select: { createdAt: true },
      }),
      // Preço ATIVO do catálogo (D9) por [plano, intervalo] — base do MRR.
      prisma.planPricing.findMany({
        where: { active: true },
        select: { plan: true, interval: true, unitAmountCents: true },
      }),
    ]);

  // ── Métrica 1 — custo de API ──
  const aiConsultsTotal = usageAgg._sum.count ?? 0;
  const avgCostCentsPerConsult = getAvgCostCentsPerConsult();
  const apiCostCents =
    avgCostCentsPerConsult === null ? null : aiConsultsTotal * avgCostCentsPerConsult;

  // ── Métrica 3 — MRR (preço-base normalizado, ver doc) ──
  const priceByKey = new Map(
    activePriceRows.map((r) => [`${r.plan}|${r.interval}`, r.unitAmountCents] as const),
  );
  const resolveBaseCents = (plan: PlanId, interval: BillingInterval): number => {
    const hit = priceByKey.get(`${plan}|${interval}`);
    if (hit !== undefined) return hit; // preço sincronizado (D9)
    // Fallback D9 (mesma resolução de readPlanCatalog): cai no PLANS hardcoded.
    return interval === "year" ? PLANS[plan].annualCents : PLANS[plan].monthlyCents;
  };

  let mrrCents = 0;
  let mrrPricedSubscriptions = 0;
  for (const sub of activeSubs) {
    const plan = (sub.plan ?? null) as PlanId | null;
    if (!plan) continue; // ACTIVE sem plano (legado per-seat): fora do MRR, sem inventar preço
    const interval: BillingInterval = sub.billingInterval === "year" ? "year" : "month"; // null → month
    const base = resolveBaseCents(plan, interval);
    mrrCents += interval === "year" ? Math.round(base / 12) : base; // anual→mensal
    mrrPricedSubscriptions += 1;
  }

  // ── Métrica 4 — planos mais usados ──
  const activeCountByPlan = new Map<PlanId, number>();
  for (const row of activeByPlan) {
    if (row.plan) activeCountByPlan.set(row.plan as PlanId, row._count._all);
  }
  const planUsage: DashboardPlanUsage[] = PLAN_IDS.map((plan) => ({
    plan,
    activeCount: activeCountByPlan.get(plan) ?? 0,
  }));

  // ── Métrica 5 — série "novos clientes por mês" ──
  const countByPeriod = new Map<string, number>();
  for (const org of orgsInWindow) {
    const p = saoPauloPeriodOf(org.createdAt);
    countByPeriod.set(p, (countByPeriod.get(p) ?? 0) + 1);
  }
  const newClientsByMonth: DashboardMonthlyNewClients[] = seriesPeriods.map((p) => ({
    period: p,
    count: countByPeriod.get(p) ?? 0,
  }));

  return {
    period,
    aiConsultsTotal,
    avgCostCentsPerConsult,
    apiCostCents,
    newClientsThisMonth,
    activeSubscriptions: activeSubs.length,
    mrrPricedSubscriptions,
    mrrCents,
    planUsage,
    newClientsByMonth,
  };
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
    createdAt: org.createdAt,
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
