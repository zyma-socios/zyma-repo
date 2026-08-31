import "server-only";
import { after } from "next/server";
import {
  prisma,
  Prisma,
  chargeRegistryStart,
  recordAdminSupportReply,
  resolveTenantAdminEmails,
  searchTermVariants,
  type AdminSupportReplyPorts,
  type SubscriptionStatus,
} from "@repo/db";
import {
  ANNOUNCEMENT_PAGE_SIZE,
  CLIENTS_PAGE_SIZE,
  ENTITLEMENT_KEYS,
  PLANS,
  PLAN_IDS,
  SUPPORT_STATUS_AGUARDANDO,
  ZERO_ENTITLEMENTS,
  type SuspensionReason,
  type TenantSuspensionView,
  avisoNoAr,
  classificarCobrancas,
  clinicaNoSegmento,
  decodeEntitlementValue,
  encodeEntitlementValue,
  parseAudience,
  planEntitlementsFromCatalog,
  type AdminSupportSort,
  type AdminSupportTicketDetail,
  type AdminSupportTicketRow,
  type AnnouncementAudience,
  type AnnouncementRow,
  type AnnouncementState,
  type BillingInterval,
  type ClientSortBy,
  type ClinicaSegmento,
  type EntitlementKey,
  type EntitlementSource,
  type EntitlementValue,
  type HistoricoDeCobranca,
  type ListAdminSupportTicketsInput,
  type ListAdminSupportTicketsResult,
  type ListAnnouncementsInput,
  type ListAnnouncementsResult,
  type PlanId,
  type ResolvedEntitlements,
  type SaveAnnouncementInput,
  type SortDirection,
  type SupportCategory,
  type SupportStatus,
} from "@repo/contracts";
import {
  AI_ASSISTANT_USAGE_KIND,
  CompanyCostKeySchema,
  regraVigenteEm,
  type LancamentoParaRelatorio,
} from "@repo/contracts";
import type { CotacaoDoPreco, QuebraDeConsumo, UsdToBrlSource } from "@repo/contracts";
import { ACOES_DA_TIMELINE } from "./timeline-acoes";
import { recordAdminAudit } from "./admin-audit";
import { sendEmail } from "./email";
import { escapeLikeWildcards } from "./like-escape";
import { capturarFalha, log } from "./observability";
import { getAvgCostCentsPerConsult } from "./env";
import {
  currentPeriodSaoPaulo,
  nextPeriod,
  previousPeriod,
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
  /** default `CLIENTS_PAGE_SIZE` (10), teto 200. */
  pageSize?: number;
  /** Filtro por status de assinatura; vazio/ausente = todas as clínicas. */
  statusFilter?: SubscriptionStatus[];
  /**
   * Texto livre, comparado contra a `searchKey` derivada (nome, slug e CNPJ
   * normalizados — D58). Já vem trimado da borda.
   */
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
 * A PÁGINA DE ORGANIZAÇÕES — um lugar só para os DOIS ramos de `readOrganizations`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE ELA EXISTE: `sort=ia` NÃO CABE NO `ORDER BY` DO BANCO
 *
 * O consumo de mensagens do assistente mora em `UsageCounter`, que — como
 * `Subscription` — não tem relação Prisma com `organization` (o `tenantId` é só
 * um `String`). Não existe `orderBy: { usageCounter: … }` para o Prisma resolver,
 * e SQL cru está barrado no admin pelo `check-admin-access.mjs`.
 *
 * Então este eixo, e SÓ ele, ordena em memória. A razão longa, a medição que a
 * torna defensável e o gatilho de reabertura estão no `ClientSortBySchema`
 * (`@repo/contracts/admin`) — ⛔ leia lá antes de acrescentar um quarto eixo.
 *
 * ⚠️ O QUE VAI PARA A MEMÓRIA É **UMA COLUNA DE ID**, não a linha da lista. A
 * página continua materializando `pageSize` linhas completas. É a mesma
 * disciplina que o sprint 7 do admin aplicou ao ramo do filtro de status, e a
 * diferença entre as duas é de ordem de grandeza, não cosmética.
 *
 * ⚠️ E A ORDENAÇÃO É ESTÁVEL DE PROPÓSITO. `Array.prototype.sort` é estável no
 * ES2019 em diante, então clínicas com o MESMO consumo preservam a ordem que o
 * banco já tinha dado (`createdAt` + `id` como desempate). Sem isso a mesma linha
 * fecharia uma página e abriria a seguinte enquanto outra sumia da listagem —
 * com o total do rodapé correto, porque o `count` não erra. É exatamente o
 * defeito que o desempate por `id` foi criado para impedir no `orderBy`.
 */
async function paginaDeOrganizacoes(params: {
  where: Prisma.organizationWhereInput | undefined;
  orderBy: Prisma.organizationOrderByWithRelationInput[];
  sortBy: ClientSortBy;
  sortDir: SortDirection;
  skip: number;
  pageSize: number;
}): Promise<{
  total: number;
  orgs: Prisma.organizationGetPayload<{ select: typeof ORG_LIST_SELECT }>[];
}> {
  const { where, orderBy, sortBy, sortDir, skip, pageSize } = params;

  if (sortBy !== "ia") {
    const [total, orgs] = await Promise.all([
      prisma.organization.count({ where }),
      prisma.organization.findMany({ where, orderBy, skip, take: pageSize, select: ORG_LIST_SELECT }),
    ]);
    return { total, orgs };
  }

  /*
   * O eixo `ia`, em quatro passos. O primeiro é o único que toca a base inteira,
   * e ele traz UMA coluna.
   */
  const todos = await prisma.organization.findMany({ where, orderBy, select: { id: true } });

  /*
   * ⚠️ O PERÍODO É O MÊS CORRENTE, e a coluna se chama "IA (mês)" por isso. Ela
   * NÃO acompanha o `?periodo=` de outras telas: a franquia é do mês corrente por
   * definição (é ele que se esgota e é ele que rearma), e uma coluna que
   * mostrasse a franquia de julho ao lado de um status de assinatura de hoje
   * misturaria dois tempos numa linha só.
   */
  const franquia = await franquiaDeAssistentePorTenant(currentPeriodSaoPaulo());

  const ordenados = [...todos].sort((a, b) => {
    const ua = franquia.get(a.id)?.usadas ?? 0;
    const ub = franquia.get(b.id)?.usadas ?? 0;
    return sortDir === "asc" ? ua - ub : ub - ua;
  });

  const idsDaPagina = ordenados.slice(skip, skip + pageSize).map((o) => o.id);
  if (idsDaPagina.length === 0) return { total: todos.length, orgs: [] };

  const linhas = await prisma.organization.findMany({
    where: { id: { in: idsDaPagina } },
    select: ORG_LIST_SELECT,
  });

  /*
   * ⚠️ O `IN` NÃO PRESERVA A ORDEM — e este `map` é o que a devolve. Sem ele a
   * página voltaria na ordem que o banco quisesse, e a coluna "ordenável"
   * ordenaria só qual clínica CAI em cada página, não como elas aparecem dentro
   * dela. É o tipo de defeito que passa despercebido com poucas linhas.
   */
  const porId = new Map(linhas.map((l) => [l.id, l]));
  const orgs = idsDaPagina.flatMap((id) => {
    const linha = porId.get(id);
    return linha ? [linha] : [];
  });

  return { total: todos.length, orgs };
}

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
  const pageSize = Math.min(200, Math.max(1, Math.trunc(input.pageSize ?? CLIENTS_PAGE_SIZE)));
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
  /*
   * ⚠️ `ia` NÃO É COLUNA DE `organization` — passá-la ao `orderBy` do Prisma
   * seria um `undefined` silencioso na cláusula, e a lista voltaria numa ordem
   * qualquer sem nada acender. Neste eixo o banco ordena por `createdAt` e a
   * ordenação de verdade acontece depois, em memória, sobre a franquia
   * (ver `paginaDeOrganizacoes`). A ordem do banco vira o DESEMPATE — é o que
   * faz duas clínicas com o mesmo consumo terem ordem estável entre páginas.
   */
  const eixoNoBanco: "name" | "createdAt" = sortBy === "ia" ? "createdAt" : sortBy;
  const orderBy: Prisma.organizationOrderByWithRelationInput[] = [
    { [eixoNoBanco]: sortDir } as Prisma.organizationOrderByWithRelationInput,
    { id: "asc" },
  ];

  /**
   * Busca textual contra a coluna derivada `searchKey` (D58, sprint 7).
   *
   * Os DOIS lados passam pela mesma régua (`searchTermVariants` e
   * `buildSearchKey` vivem no mesmo módulo, `@repo/db/search-key`): a coluna
   * guarda nome e slug sem acento e o CNPJ só com dígitos, e o termo do usuário
   * é normalizado do mesmo jeito antes de comparar. É o que faz "clinica" e
   * "clínica" devolverem o MESMO conjunto e o CNPJ ser encontrável digitado com
   * ou sem pontuação — os dois defeitos do B48.
   *
   * Normalizar só o termo NÃO resolveria: a comparação acontece no banco, contra
   * o dado como está gravado. Por isso a coluna, e não uma função no meio do
   * caminho.
   *
   * `searchTermVariants` devolve uma forma, ou duas quando o termo tem cara de
   * CNPJ (a normalizada e a só-dígitos). Lista vazia = termo sem conteúdo
   * comparável (só pontuação, só espaço) e a busca some, em vez de virar um
   * `contains: ""` que casa com tudo.
   *
   * O `escapeLikeWildcards` (sprint 1) continua aplicado, agora sobre cada
   * variante: o `contains` do Prisma vira `LIKE '%' || $1 || '%'` e NÃO escapa
   * curinga, então sem ele `?q=%` volta a devolver a base inteira. Não é injeção
   * de SQL (o parâmetro está ligado) — é resultado mentiroso, que é pior porque
   * ninguém desconfia.
   *
   * Sem `mode: "insensitive"` de propósito: a coluna já é minúscula e as
   * variantes também, então o `ILIKE` só custaria caro sem mudar resultado.
   */
  const variantes = search ? searchTermVariants(search).map(escapeLikeWildcards) : [];
  /*
   * A rede para `searchKey` nula, e por que ela existe.
   *
   * A coluna é preenchida pela extensão do Prisma Client e a migration
   * backfilou as linhas antigas — mas existe uma janela real entre aplicar a
   * migration e o deploy do código: uma clínica criada nela nasce com
   * `searchKey` nula e SUMIRIA da busca sem nada denunciar. Some da busca é o
   * pior desfecho possível aqui: o operador conclui que o cliente não existe.
   *
   * Então linhas com a chave nula (e SÓ elas) continuam sendo comparadas do
   * jeito antigo. É estritamente um superconjunto: nunca esconde linha, e nunca
   * toca em quem já tem chave.
   *
   * GATILHO PARA REMOVER: quando um `SELECT count(*) ... WHERE "searchKey" IS
   * NULL` der zero em produção depois do deploy. Aí este ramo vira código morto
   * e deve sair junto com o `String?` do schema.
   */
  const termoLegado = search ? escapeLikeWildcards(search) : null;
  const searchWhere: Prisma.organizationWhereInput | undefined =
    variantes.length > 0
      ? {
          OR: [
            ...variantes.map((variante) => ({ searchKey: { contains: variante } })),
            ...(termoLegado
              ? [
                  {
                    searchKey: null,
                    OR: [
                      { name: { contains: termoLegado, mode: "insensitive" as const } },
                      { slug: { contains: termoLegado, mode: "insensitive" as const } },
                      { cnpj: { contains: termoLegado, mode: "insensitive" as const } },
                    ],
                  },
                ]
              : []),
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
     * Caminho com filtro de status: `skip`/`take` NO BANCO (sprint 7).
     *
     * Até o sprint 6 este ramo carregava todas as organizações do status, com
     * todas as colunas da lista, e cortava a página com `.slice()` em memória —
     * a tela pedia 50 linhas e o processo materializava a base inteira, a cada
     * tecla digitada na busca, com uma linha de auditoria junto.
     *
     * O que sobrou em memória, e por quê: `Subscription` não tem relação Prisma
     * com `organization` (o `tenantId` é só um `String`), então não existe
     * `where: { subscription: { status } }` para o Prisma resolver num JOIN. A
     * saída seria SQL cru — e o `check-admin-access.mjs` o barra no admin, com
     * exceção só para o `SELECT 1` do health. Sobra resolver os ids do status
     * primeiro e passá-los como recorte.
     *
     * A diferença é de ordem de grandeza, não cosmética: antes vinham N linhas
     * completas de `organization` (nome, slug, datas) mais N de `Subscription`;
     * agora vem uma coluna de id por assinatura naquele status, e o banco
     * devolve `pageSize` linhas. O `count` também virou do banco.
     *
     * DÍVIDA REGISTRADA: a lista de ids ainda é O(assinaturas no status).
     * Enquanto o teto for algumas milhares, o `IN` custa menos que qualquer
     * alternativa disponível. Passando disso, o caminho é dar a `Subscription`
     * uma relação Prisma de verdade — o que exige FK e tropeça nas assinaturas
     * órfãs que já existem na base (uma, medida em 07/08/2026).
     */
    const subs = await prisma.subscription.findMany({
      where: { status: { in: statusFilter } },
      select: { tenantId: true },
    });
    const tenantIds = subs.map((s) => s.tenantId);
    // Sem assinatura no status pedido não há o que paginar — e um `IN ()` vazio
    // faria o banco varrer para não achar nada.
    if (tenantIds.length === 0) return { items: [], total: 0, page, pageSize };

    // A busca entra junto do recorte por id: quem filtra por status E digita um
    // nome tem que ver a interseção, não a união.
    const where: Prisma.organizationWhereInput = searchWhere
      ? { AND: [{ id: { in: tenantIds } }, searchWhere] }
      : { id: { in: tenantIds } };
    const { total, orgs } = await paginaDeOrganizacoes({ where, orderBy, sortBy, sortDir, skip, pageSize });

    // A assinatura só é buscada para os ids DESTA página — é o segundo lugar
    // onde o ramo antigo pagava pela base inteira.
    const ids = orgs.map((o) => o.id);
    const [pageSubs, memberCounts] = await Promise.all([
      prisma.subscription.findMany({
        where: { tenantId: { in: ids }, status: { in: statusFilter } },
        select: SUB_LIST_SELECT,
      }),
      countMembersByOrg(ids),
    ]);
    const subByTenant = new Map(pageSubs.map((s) => [s.tenantId, s]));
    // A assinatura órfã (organização removida) não tem par em `organization`, e
    // o recorte por id já a deixou de fora — o `flatMap` fica como fecho contra
    // a corrida de a linha sumir entre as duas queries.
    const items = orgs.flatMap((org) => {
      const sub = subByTenant.get(org.id);
      if (!sub) return [];
      return [toListItem(org, sub, memberCounts.get(org.id) ?? 0)];
    });
    return { items, total, page, pageSize };
  }

  const { total, orgs } = await paginaDeOrganizacoes({
    where: searchWhere,
    orderBy,
    sortBy,
    sortDir,
    skip,
    pageSize,
  });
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
/**
 * O período ANTERIOR ao consultado, para os dois KPIs que admitem comparação.
 *
 * ⚠️ São dois, e não quatro, e isso é decisão e não lacuna. MRR e "assinaturas
 * ativas" descrevem o estado ATUAL das assinaturas — não existe snapshot
 * histórico de preço e assinatura (DIV2), então o valor do mês passado teria de
 * ser reconstruído a partir do que existe hoje. O resultado seria um número
 * plausível e falso, que é exatamente o que a REGRA-MÃE desta tela proíbe. A UI
 * mostra o motivo no lugar do delta.
 */
export interface DashboardPreviousPeriod {
  /** Período AAAA-MM imediatamente anterior ao consultado. */
  period: string;
  /** Σ `UsageCounter.count` do período anterior. REAL. */
  aiConsultsTotal: number;
  /** `aiConsultsTotal × avgCost`; `null` pelo mesmo motivo do período corrente. */
  apiCostCents: number | null;
  /** Clínicas criadas no período anterior. REAL. */
  newClients: number;
}

export interface DashboardMetrics {
  /** Período consultado AAAA-MM (America/Sao_Paulo) — rótulo dos KPIs do mês. */
  period: string;
  /** Comparação com o período imediatamente anterior (só o que é comparável). */
  previous: DashboardPreviousPeriod;

  /* ── Métrica 1 — Custo de API do mês (agregado de todas as clínicas) ── */
  /** Σ `UsageCounter.count` (kind "ai_consults", período corrente). REAL. */
  aiConsultsTotal: number;
  /** Custo médio por consulta em centavos; `null` = sem regra e sem env. */
  avgCostCentsPerConsult: number | null;
  /**
   * ⚠️ B244 — DE ONDE VEM O NÚMERO, e esta é a pergunta que originou o sprint.
   *
   * `custoDeConsultaNoPeriodo` devolve `{ centavos, daEnv }` e o docblock dela
   * afirma que quem exibe é OBRIGADO a dizer a origem, porque número sem origem
   * visível é indistinguível de número configurado. Os dois consumidores criados
   * no mesmo commit descartavam o flag — só a aba de custos o usava. Resultado:
   * o Início e a ficha do cliente mostravam "R$ 0,85" sem dizer se veio do banco
   * ou do `.env`, deixando sem resposta exatamente a pergunta do dono nas duas
   * telas onde ele a fez.
   */
  avgCostVemDaEnv: boolean;
  /** `aiConsultsTotal × avgCost`; `null` quando o custo é indisponível (env ausente). */
  apiCostCents: number | null;

  /* ── Métrica 2 — Novos clientes no período consultado ── */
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
 *    Derivado do MESMO bucket mensal da métrica 5 (`saoPauloPeriodOf` sobre
 *    `organization.createdAt` da janela), lendo a chave do período consultado.
 *    Fronteira ancorada no mês em America/Sao_Paulo (Brasil UTC-3 fixo →
 *    meia-noite SP = 03:00 UTC do dia 1), o MESMO fuso de `period.ts`.
 *      Até o sprint 5 era um `organization.count({ gte: monthStart })` próprio,
 *      que estava certo para o mês CORRENTE e passaria a mentir com o período
 *      parametrizável: sem `lt`, escolher um mês passado contaria tudo o que
 *      veio depois dele também.
 *
 * 2b. COMPARAÇÃO COM O PERÍODO ANTERIOR — `previous`.
 *    Só para as duas métricas que admitem: consultas/custo (o `UsageCounter`
 *    guarda `period`, então o mês passado é leitura, não reconstrução) e novos
 *    clientes (mesmo bucket). MRR e assinaturas ativas NÃO entram — ver o
 *    docblock de `DashboardPreviousPeriod`.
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
  periodoPedido?: string,
): Promise<DashboardMetrics> {
  const period = periodoPedido ?? currentPeriodSaoPaulo();
  const periodoAnterior = previousPeriod(period);
  const seriesPeriods = recentPeriods(DASHBOARD_SERIES_MONTHS); // + antigo → atual

  /*
   * A janela de `organization.createdAt` cobre a série de 12 meses E o período
   * anterior ao consultado, o que for mais antigo.
   *
   * Isto deixou de ser detalhe quando o período virou parâmetro: a série é
   * ancorada em HOJE, e um período escolhido perto da borda da janela teria o
   * seu mês anterior fora dela — a comparação viria 0 sem erro nenhum, que é a
   * pior forma de errar um número. Com o `min` a derivação abaixo é sempre
   * verdadeira, sem query extra.
   */
  const seriesStartUtc = saoPauloMonthStartUtc(seriesPeriods[0] ?? period);
  const anteriorStartUtc = saoPauloMonthStartUtc(periodoAnterior);
  const janelaStartUtc =
    anteriorStartUtc < seriesStartUtc ? anteriorStartUtc : seriesStartUtc;

  // Invariante do módulo: AUDITA antes de qualquer leitura (US4, fail-closed).
  await recordAdminAudit({ adminUserId, action: "dashboard.viewed", metadata: { period } });

  const [usageAgg, usageAggAnterior, activeSubs, activeByPlan, orgsInWindow, activePriceRows] =
    await Promise.all([
      // 1) Total de consultas com IA no período (agregado cross-tenant).
      prisma.usageCounter.aggregate({
        where: { kind: AI_CONSULTS_KIND, period },
        _sum: { count: true },
      }),
      // 2) O MESMO agregado no período anterior — a única comparação de custo
      //    que existe de verdade, porque `UsageCounter` guarda `period`.
      prisma.usageCounter.aggregate({
        where: { kind: AI_CONSULTS_KIND, period: periodoAnterior },
        _sum: { count: true },
      }),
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
      // 5) createdAt das clínicas da janela (bucketiza por mês SP). Alimenta a
      //    série de 12 meses E as duas contagens de "novos clientes" — a do
      //    período e a do anterior. Uma leitura, três respostas: a contagem por
      //    `count()` que existia aqui virou redundante e saiu.
      prisma.organization.findMany({
        where: { createdAt: { gte: janelaStartUtc } },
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
  const aiConsultsTotalAnterior = usageAggAnterior._sum.count ?? 0;
  /*
   * ⚠️ O CUSTO VEM DA REGRA DO PERÍODO, e não mais da env direto (Sprint 12).
   *
   * O período anterior usa o custo VIGENTE NELE, não o de hoje: comparar dois
   * meses com preços diferentes usando o preço de um só produziria uma variação
   * que é da tabela, não do consumo — e o card diria "o custo subiu 40%" quando
   * o que mudou foi a régua.
   */
  const [custoAtual, custoAnterior] = await Promise.all([
    custoDeConsultaNoPeriodo(period),
    custoDeConsultaNoPeriodo(periodoAnterior),
  ]);
  const apiCostCents =
    custoAtual.centavos === null ? null : aiConsultsTotal * custoAtual.centavos;
  const apiCostCentsAnterior =
    custoAnterior.centavos === null ? null : aiConsultsTotalAnterior * custoAnterior.centavos;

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

  // ── Métrica 2 — novos clientes, do período e do anterior ──
  // Derivadas do MESMO bucket da série: os dois meses estão garantidamente
  // dentro da janela (ver `janelaStartUtc`), então não há query a mais.
  const newClientsThisMonth = countByPeriod.get(period) ?? 0;
  const newClientsAnterior = countByPeriod.get(periodoAnterior) ?? 0;

  return {
    period,
    previous: {
      period: periodoAnterior,
      aiConsultsTotal: aiConsultsTotalAnterior,
      apiCostCents: apiCostCentsAnterior,
      newClients: newClientsAnterior,
    },
    aiConsultsTotal,
    avgCostCentsPerConsult: custoAtual.centavos,
    avgCostVemDaEnv: custoAtual.daEnv,
    apiCostCents,
    newClientsThisMonth,
    activeSubscriptions: activeSubs.length,
    mrrPricedSubscriptions,
    mrrCents,
    planUsage,
    newClientsByMonth,
  };
}

/* ── Avisos de plataforma (Sprint 2, D50/D56/P21) ─────────────────────── */

/**
 * O aviso não existe (id de link velho, ou apagado por outro caminho). Erro de
 * NEGÓCIO tipado, para a action devolver 404 em vez de 500 cru.
 */
export class AnnouncementNotFoundError extends Error {
  constructor(readonly id: string) {
    super(`Aviso não encontrado: ${id}`);
    this.name = "AnnouncementNotFoundError";
  }
}

/**
 * O aviso não está no estado que a operação exige (publicar o que já foi
 * publicado ou arquivado). 422 na action — a forma está certa, o pedido é que
 * não faz sentido para este estado.
 */
export class AnnouncementStateError extends Error {
  constructor(
    readonly id: string,
    readonly estadoAtual: AnnouncementState,
  ) {
    super(`Aviso ${id} está em ${estadoAtual}`);
    this.name = "AnnouncementStateError";
  }
}

const ANNOUNCEMENT_SELECT = {
  id: true,
  title: true,
  body: true,
  linkLabel: true,
  linkUrl: true,
  kind: true,
  state: true,
  audience: true,
  startsAt: true,
  endsAt: true,
  createdAt: true,
} satisfies Prisma.AnnouncementSelect;

/**
 * O plano e o status de CADA clínica existente, numa tacada.
 *
 * Duas queries e o join em memória, pelo mesmo motivo de `readOrganizations`:
 * `Subscription` não tem relação Prisma com `organization` (o `tenantId` é só
 * um `String`). Clínica sem assinatura entra com os dois campos nulos — ela
 * existe, está em onboarding, e só é alcançada por `TODOS`.
 *
 * Uma tacada e não uma query por aviso: a página tem 20 linhas e cada uma
 * precisa da sua contagem de alcance. Vinte `count` com `IN (…)` seriam vinte
 * idas ao banco para responder a mesma pergunta com recortes diferentes.
 */
async function carregarSegmentos(): Promise<ClinicaSegmento[]> {
  const [orgs, subs] = await Promise.all([
    prisma.organization.findMany({ select: { id: true } }),
    prisma.subscription.findMany({ select: { tenantId: true, plan: true, status: true } }),
  ]);
  const subByTenant = new Map(subs.map((s) => [s.tenantId, s]));
  return orgs.map((o) => {
    const sub = subByTenant.get(o.id);
    return {
      plan: (sub?.plan ?? null) as PlanId | null,
      status: sub?.status ?? null,
    };
  });
}

/**
 * Quantas clínicas o segmento alcança.
 *
 * Roda `clinicaNoSegmento` — a MESMA função que o `apps/web` usa para decidir se
 * o aviso entra no sino. É isso que faz a contagem mostrada antes de confirmar
 * ser uma promessa e não uma estimativa: se ela dissesse 12 por um caminho e a
 * entrega alcançasse 9 por outro, o número na tela seria pior que nenhum número.
 */
function contarAlcance(audience: AnnouncementAudience, segmentos: ClinicaSegmento[]): number {
  return segmentos.reduce((n, c) => (clinicaNoSegmento(audience, c) ? n + 1 : n), 0);
}

/**
 * Contagem de leitura por aviso — AGREGADA, nunca a lista de quem.
 *
 * `groupBy` com `_count` é o formato certo aqui e também o limite do que o
 * painel pode saber: `AnnouncementRead` guarda `userId`, que é dado de tenant,
 * e o admin não vê dado de tenant nominal. O GRANT de produção reforça isso
 * pelo banco (só SELECT, nada de escrita — ver prisma/sql/grant-admin-write.sql).
 */
async function contarLeituras(ids: string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.announcementRead.groupBy({
    by: ["announcementId"],
    where: { announcementId: { in: ids } },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.announcementId, r._count._all]));
}

type AnnouncementRowDb = Prisma.AnnouncementGetPayload<{ select: typeof ANNOUNCEMENT_SELECT }>;

function toAnnouncementRow(
  row: AnnouncementRowDb,
  segmentos: ClinicaSegmento[],
  leituras: number,
  agora: Date,
): AnnouncementRow {
  // `audience` é `Json`, ou seja, `unknown` em runtime: linha gravada por outra
  // versão do código — ou editada à mão no banco — chega aqui como qualquer
  // coisa. `null` significa "não sei para quem isto vale", e a UI mostra isso em
  // vez de fingir um alcance.
  const audience = parseAudience(row.audience);
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    linkLabel: row.linkLabel,
    linkUrl: row.linkUrl,
    kind: row.kind,
    state: row.state,
    audience,
    startsAtISO: row.startsAt.toISOString(),
    endsAtISO: row.endsAt?.toISOString() ?? null,
    clinicasAlcancadas: audience ? contarAlcance(audience, segmentos) : 0,
    leituras,
    noAr: avisoNoAr(row, agora),
  };
}

export interface ReadAnnouncementsInput extends ListAnnouncementsInput {
  adminUserId: string;
}

/**
 * Lista os avisos com filtro, busca, ordenação e paginação REAL no banco (US4).
 *
 * TABELAS: `Announcement`, `AnnouncementRead` (só contagem), `organization` e
 * `Subscription` (para o alcance). Nenhuma clínica.
 *
 * A busca é sobre o TÍTULO. O corpo fica de fora não por segurança — ele é
 * conteúdo da Zyma, não da clínica — mas porque um `contains` sobre 2.000
 * caracteres a cada tecla digitada é trabalho gratuito para o banco, e quem
 * procura um aviso procura pelo título dele.
 */
export async function readAnnouncements(
  input: ReadAnnouncementsInput,
): Promise<ListAnnouncementsResult> {
  const pageSize = ANNOUNCEMENT_PAGE_SIZE;
  const { q, state, kind, ord, page: paginaPedida } = input;

  // Mesmo escape de curinga da busca de clientes: o `contains` do Prisma vira
  // `ILIKE '%' || $1 || '%'` e NÃO escapa `%`/`_`. Sem isto, `?q=%` casaria com
  // a tabela inteira — resultado mentiroso, mais um full scan por tecla.
  const termo = q ? escapeLikeWildcards(q) : null;
  const where: Prisma.AnnouncementWhereInput = {
    ...(state ? { state } : {}),
    ...(kind ? { kind } : {}),
    ...(termo ? { title: { contains: termo, mode: "insensitive" } } : {}),
  };

  // O `{ id: "asc" }` de desempate pela mesma razão de `readOrganizations`: sem
  // ele, duas linhas com o mesmo `createdAt` não têm ordem definida e uma pode
  // aparecer em duas páginas enquanto outra some.
  const orderBy: Prisma.AnnouncementOrderByWithRelationInput[] =
    ord === "antigos"
      ? [{ createdAt: "asc" }, { id: "asc" }]
      : ord === "inicio"
        ? [{ startsAt: "desc" }, { id: "asc" }]
        : [{ createdAt: "desc" }, { id: "asc" }];

  // Auditoria ANTES da leitura (US4, fail-closed) — inclusive do que foi
  // filtrado: saber O QUE alguém procurou é metade do valor da trilha.
  await recordAdminAudit({
    adminUserId: input.adminUserId,
    action: "announcements.listed",
    metadata: {
      page: paginaPedida,
      pageSize,
      ord,
      ...(state ? { state } : {}),
      ...(kind ? { kind } : {}),
      ...(q ? { search: q } : {}),
    },
  });

  const total = await prisma.announcement.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  // Página EFETIVA: pedir a 9 de uma lista com 2 devolve a última em vez de uma
  // tela vazia sem explicação. Mesmo contrato da listagem de suporte.
  const page = Math.min(paginaPedida, totalPages);

  const rows = await prisma.announcement.findMany({
    where,
    orderBy,
    skip: (page - 1) * pageSize,
    take: pageSize,
    select: ANNOUNCEMENT_SELECT,
  });

  const [segmentos, leituras] = await Promise.all([
    carregarSegmentos(),
    contarLeituras(rows.map((r) => r.id)),
  ]);
  const agora = new Date();

  return {
    rows: rows.map((r) => toAnnouncementRow(r, segmentos, leituras.get(r.id) ?? 0, agora)),
    total,
    page,
    pageSize,
    totalPages,
  };
}

/**
 * Quantas clínicas um segmento alcança AGORA — a contagem que a UI mostra na
 * prévia do editor e na confirmação de publicar.
 *
 * Sem auditoria própria de propósito: não devolve dado de clínica nenhuma, só um
 * inteiro derivado de contagens. A leitura auditada da tela já aconteceu em
 * `readAnnouncements`, e uma linha de trilha por tecla mexida no seletor de
 * audiência afogaria a trilha no ruído que ela existe para deixar visível.
 */
export async function countAudienceReach(audience: AnnouncementAudience): Promise<number> {
  return contarAlcance(audience, await carregarSegmentos());
}

export interface WriteAnnouncementInput extends SaveAnnouncementInput {
  adminUserId: string;
}

export interface WrittenAnnouncement {
  id: string;
  state: AnnouncementState;
  clinicasAlcancadas: number;
  /** Editou um aviso que JÁ ESTAVA no ar? A UI avisa que quem leu não verá. */
  jaEstavaPublicado: boolean;
}

/**
 * Cria ou atualiza um aviso, com a auditoria na MESMA transação (G3).
 *
 * TABELAS: `Announcement`, `AdminAuditLog`. Nenhuma clínica.
 *
 * Editar um aviso JÁ PUBLICADO é permitido — e a SPEC é explícita nisso — mas
 * quem já leu não vê a correção, porque `AnnouncementRead` marca o AVISO, não a
 * versão dele. Por isso a transação devolve `jaEstavaPublicado`: a UI precisa
 * dizer isso na hora, senão alguém "corrige" um aviso achando que corrigiu para
 * todo mundo. O estado anterior também vai para o metadata da trilha.
 *
 * Sem lock otimista (dívida DIV4): duas edições concorrentes do mesmo aviso →
 * a segunda vence. Aceitável num painel de dois operadores, e registrado como
 * tal no AuditLog em vez de simular uma garantia que não existe.
 *
 * O estado NÃO é tocado aqui: salvar rascunho não publica, e salvar um aviso no
 * ar não o tira do ar. Publicar e arquivar são atos próprios, com trilha própria.
 */
export async function writeAnnouncement(
  input: WriteAnnouncementInput,
): Promise<WrittenAnnouncement> {
  const { adminUserId, id, ...campos } = input;
  const dados = {
    title: campos.title,
    body: campos.body,
    linkLabel: campos.linkLabel,
    linkUrl: campos.linkUrl,
    kind: campos.kind,
    audience: campos.audience,
    startsAt: campos.startsAt,
    endsAt: campos.endsAt,
  };

  const row = await prisma.$transaction(async (tx) => {
    if (id === null) {
      const criado = await tx.announcement.create({
        data: { ...dados, createdByAdminId: adminUserId },
        select: { id: true, state: true },
      });
      await recordAdminAudit(
        {
          adminUserId,
          action: "announcement.created",
          metadata: { announcementId: criado.id, ...metadataDoAviso(campos) },
        },
        tx,
      );
      return { ...criado, jaEstavaPublicado: false };
    }

    const anterior = await tx.announcement.findUnique({
      where: { id },
      select: { id: true, state: true },
    });
    if (!anterior) throw new AnnouncementNotFoundError(id);

    const atualizado = await tx.announcement.update({
      where: { id },
      data: dados,
      select: { id: true, state: true },
    });
    await recordAdminAudit(
      {
        adminUserId,
        action: "announcement.updated",
        metadata: {
          announcementId: id,
          estadoNaEdicao: anterior.state,
          ...metadataDoAviso(campos),
        },
      },
      tx,
    );
    return { ...atualizado, jaEstavaPublicado: anterior.state === "PUBLICADO" };
  });

  return {
    id: row.id,
    state: row.state,
    jaEstavaPublicado: row.jaEstavaPublicado,
    clinicasAlcancadas: await countAudienceReach(campos.audience),
  };
}

/**
 * Publica um aviso: `RASCUNHO` → `PUBLICADO`, com auditoria atômica.
 *
 * Só rascunho publica. Republicar o que já está no ar seria um no-op com cara de
 * ação, e "publicar" o que foi arquivado ressuscitaria um aviso que alguém tirou
 * do ar de propósito — os dois viram 422 (`AnnouncementStateError`).
 *
 * A contagem de clínicas alcançadas volta junto porque é ela que a UI mostrou na
 * confirmação, e o número é recalculado AQUI: entre abrir o diálogo e confirmar,
 * uma clínica pode ter entrado ou mudado de plano.
 */
export async function publishAnnouncement(input: {
  adminUserId: string;
  id: string;
}): Promise<{ clinicasAlcancadas: number }> {
  const audience = await prisma.$transaction(async (tx) => {
    const atual = await tx.announcement.findUnique({
      where: { id: input.id },
      select: { id: true, state: true, audience: true, startsAt: true, endsAt: true },
    });
    if (!atual) throw new AnnouncementNotFoundError(input.id);
    if (atual.state !== "RASCUNHO") throw new AnnouncementStateError(input.id, atual.state);

    await tx.announcement.update({
      where: { id: input.id },
      data: { state: "PUBLICADO" },
      select: { id: true },
    });
    await recordAdminAudit(
      {
        adminUserId: input.adminUserId,
        action: "announcement.published",
        metadata: {
          announcementId: input.id,
          audience: atual.audience as Prisma.InputJsonValue,
          startsAt: atual.startsAt.toISOString(),
          endsAt: atual.endsAt?.toISOString() ?? null,
        },
      },
      tx,
    );
    return parseAudience(atual.audience);
  });

  return { clinicasAlcancadas: audience ? await countAudienceReach(audience) : 0 };
}

/**
 * Arquiva um aviso: some do app dos usuários no próximo render, mas a LINHA
 * permanece — a trilha de auditoria referencia o id, e um aviso apagado deixaria
 * a trilha apontando para o nada.
 *
 * Arquivar o que já está arquivado é 422; arquivar rascunho é permitido (é o
 * jeito de aposentar um rascunho sem apagá-lo).
 */
export async function archiveAnnouncement(input: {
  adminUserId: string;
  id: string;
}): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const atual = await tx.announcement.findUnique({
      where: { id: input.id },
      select: { id: true, state: true },
    });
    if (!atual) throw new AnnouncementNotFoundError(input.id);
    if (atual.state === "ARQUIVADO") throw new AnnouncementStateError(input.id, atual.state);

    await tx.announcement.update({
      where: { id: input.id },
      data: { state: "ARQUIVADO" },
      select: { id: true },
    });
    await recordAdminAudit(
      {
        adminUserId: input.adminUserId,
        action: "announcement.archived",
        metadata: { announcementId: input.id, estadoAnterior: atual.state },
      },
      tx,
    );
  });
}

/**
 * O que da escrita entra no metadata da trilha.
 *
 * O CORPO não entra, e a omissão é deliberada: ele tem até 2.000 caracteres e
 * copiá-lo em cada edição encheria a `AdminAuditLog` — que é append-only e vive
 * para sempre — de texto que já está na linha do aviso. O que a trilha precisa
 * responder é "para quem isto foi, em que janela, e havia link" — e o link entra
 * INTEIRO, porque é o campo que um admin comprometido usaria para phishing e é
 * ele que uma investigação vai procurar.
 */
function metadataDoAviso(campos: Omit<SaveAnnouncementInput, "id">): Prisma.JsonObject {
  return {
    title: campos.title,
    kind: campos.kind,
    audience: campos.audience,
    startsAt: campos.startsAt.toISOString(),
    endsAt: campos.endsAt?.toISOString() ?? null,
    linkUrl: campos.linkUrl,
    linkLabel: campos.linkLabel,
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

/* ── Portas de e-mail da resposta de suporte (Sprint 3) ───────────────────── */

/**
 * O que o painel injeta em `recordAdminSupportReply`.
 *
 * A transação mora em `@repo/db/support-reply` e é a MESMA do `apps/web`; o que
 * muda entre os dois apps é só a infraestrutura — e é por isso que ela chega por
 * porta, em vez de estar embutida no pacote de dados.
 *
 * ⚠️ `reason` e `attempt` em INGLÊS, e não `motivo`/`tentativa`: o scrub de PHI
 * (`SAFE_CONTEXT_KEYS` em `@repo/core`) é uma ALLOWLIST, então chave fora dela
 * sai como "[removido]" e o log perde justamente o porquê. Mesma pegadinha que o
 * `apps/web` documenta na porta dele.
 */
const PORTAS_DE_EMAIL_DO_ADMIN: AdminSupportReplyPorts = {
  enviarEmail: sendEmail,
  // `after()` do Next: o e-mail sai DEPOIS da resposta HTTP. Quem respondeu não
  // espera o provedor — e provedor lento não pode segurar a fila.
  agendar: after,
  aoPular: (motivo, contexto) => {
    log.suporte.info("aviso de resposta sem e-mail", { ...contexto, reason: motivo });
  },
  aoFalhar: async (erro, { tentativas, ...contexto }) => {
    await capturarFalha("E-mail de resposta do suporte não foi entregue", erro, {
      ...contexto,
      attempt: tentativas,
    });
  },
};

/* ── Suporte (Sprint 3) ───────────────────────────────────────────────────── */

/**
 * A FILA DE SUPORTE, e as três coisas que este bloco NÃO faz.
 *
 * 1. NÃO reimplementa a transação de resposta. Ela mora em
 *    `@repo/db/support-reply` e é a MESMA que o `apps/web` chama — mover para lá
 *    foi decisão do dono (07/08/2026), e o cabeçalho daquele arquivo explica por
 *    quê. Aqui só se resolve o `tenantId` a partir do chamado e se grava a
 *    trilha do painel.
 * 2. NÃO toca tabela clínica, e nem o `user` da clínica: `SupportTicket`,
 *    `SupportMessage`, `organization`, `Subscription` e `AdminUser`, e nada mais.
 *    Nome de quem escreveu do lado da clínica NÃO é lido — ver
 *    `AdminSupportThreadMessage.autorNome`.
 * 3. NÃO pagina em memória. O `.slice()` que a lista de clientes fazia com
 *    filtro foi corrigido no sprint 7 e não volta aqui: é `skip`/`take` no banco,
 *    com desempate por `id`.
 */

const SUPPORT_TICKET_SELECT = {
  id: true,
  tenantId: true,
  category: true,
  subject: true,
  status: true,
  assignedAdminId: true,
  lastMessageAt: true,
  createdAt: true,
} satisfies Prisma.SupportTicketSelect;

type SupportTicketRowDb = Prisma.SupportTicketGetPayload<{
  select: typeof SUPPORT_TICKET_SELECT;
}>;

/** O chamado pedido não existe (ou sumiu entre a fila e o clique). 404 na action. */
export class SupportTicketNotFoundError extends Error {
  constructor(readonly id: string) {
    super(`Chamado não encontrado: ${id}`);
    this.name = "SupportTicketNotFoundError";
  }
}

/**
 * Contagem de mensagens por chamado — numa tacada, nunca uma query por linha.
 *
 * `_count` agregado e não a lista: a fila só precisa saber SE houve conversa e
 * quanta. O conteúdo é lido na tela do chamado, com trilha própria
 * (`support.ticket_viewed`).
 */
async function contarMensagens(ticketIds: string[]): Promise<Map<string, number>> {
  if (ticketIds.length === 0) return new Map();
  const rows = await prisma.supportMessage.groupBy({
    by: ["ticketId"],
    where: { ticketId: { in: ticketIds } },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.ticketId, r._count._all]));
}

/**
 * Nome da clínica e status da assinatura dos tenants DESTA página.
 *
 * Duas queries e o join em memória pelo motivo de sempre: `Subscription` não tem
 * relação Prisma com `organization` (o `tenantId` é só um `String`). O recorte é
 * a página, não a base — a lição de custo do sprint 7.
 */
async function carregarContextoDasClinicas(tenantIds: string[]): Promise<
  Map<string, { nome: string; statusAssinatura: SubscriptionStatus | null }>
> {
  if (tenantIds.length === 0) return new Map();
  const ids = [...new Set(tenantIds)];
  const [orgs, subs] = await Promise.all([
    prisma.organization.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    }),
    prisma.subscription.findMany({
      where: { tenantId: { in: ids } },
      select: { tenantId: true, status: true },
    }),
  ]);
  const statusPorTenant = new Map(subs.map((s) => [s.tenantId, s.status]));
  return new Map(
    orgs.map((o) => [
      o.id,
      { nome: o.name, statusAssinatura: statusPorTenant.get(o.id) ?? null },
    ]),
  );
}

/** Nome dos admins atribuídos nesta página — `AdminUser` está no allowlist. */
async function carregarNomesDeAdmins(ids: (string | null)[]): Promise<Map<string, string>> {
  const alvos = [...new Set(ids.filter((id): id is string => id !== null))];
  if (alvos.length === 0) return new Map();
  const admins = await prisma.adminUser.findMany({
    where: { id: { in: alvos } },
    select: { id: true, name: true },
  });
  return new Map(admins.map((a) => [a.id, a.name]));
}

function toSupportRow(
  row: SupportTicketRowDb,
  clinicas: Map<string, { nome: string; statusAssinatura: SubscriptionStatus | null }>,
  adminNomes: Map<string, string>,
  mensagens: Map<string, number>,
): AdminSupportTicketRow {
  const clinica = clinicas.get(row.tenantId);
  return {
    id: row.id,
    tenantId: row.tenantId,
    clinicaNome: clinica?.nome ?? null,
    category: row.category,
    subject: row.subject,
    status: row.status,
    lastMessageAtISO: row.lastMessageAt.toISOString(),
    createdAtISO: row.createdAt.toISOString(),
    assignedAdminId: row.assignedAdminId,
    assignedAdminNome: row.assignedAdminId
      ? (adminNomes.get(row.assignedAdminId) ?? null)
      : null,
    statusAssinatura: clinica?.statusAssinatura ?? null,
    mensagens: mensagens.get(row.id) ?? 0,
  };
}

/**
 * O `where` da fila, montado uma vez e reusado pelas três contagens.
 *
 * A busca compara contra `SupportTicket.searchKey` — a coluna derivada do
 * assunto (sprint 3), pelo MESMO método que o sprint 7 aplicou a `organization`.
 * Comparar contra `subject` cru traria o B48 de volta: `ILIKE` é
 * case-insensitive e NUNCA accent-insensitive, então "manutenção" não acharia
 * "manutencao".
 *
 * A rede para `searchKey` nula existe pela mesma razão da lista de clientes:
 * entre aplicar a migration e subir o código há uma janela em que um chamado
 * novo nasce sem chave e SUMIRIA da busca sem nada denunciar. Sumir é o pior
 * desfecho aqui — o operador conclui que o chamado não existe. Linhas com chave
 * nula (e só elas) continuam comparadas pelo assunto cru: é estritamente um
 * superconjunto, nunca esconde linha.
 *
 * GATILHO PARA REMOVER a rede: quando `count(*) WHERE "searchKey" IS NULL` der
 * zero em produção depois do deploy — aí o ramo vira código morto e sai junto
 * com o `String?` do schema.
 */
function whereDaFila(input: {
  q: string;
  status: SupportStatus | null;
  category: SupportCategory | null;
}): Prisma.SupportTicketWhereInput {
  const termo = input.q.trim();
  const variantes = termo ? searchTermVariants(termo).map(escapeLikeWildcards) : [];
  const termoLegado = termo ? escapeLikeWildcards(termo) : null;

  const buscaWhere: Prisma.SupportTicketWhereInput | undefined =
    variantes.length > 0
      ? {
          OR: [
            ...variantes.map((variante) => ({ searchKey: { contains: variante } })),
            ...(termoLegado
              ? [
                  {
                    searchKey: null,
                    subject: { contains: termoLegado, mode: "insensitive" as const },
                  },
                ]
              : []),
          ],
        }
      : undefined;

  return {
    ...(input.status ? { status: input.status } : {}),
    ...(input.category ? { category: input.category } : {}),
    ...(buscaWhere ?? {}),
  };
}

/**
 * A ordenação da fila.
 *
 * `fila` (padrão) é `status ASC, lastMessageAt ASC`, e o primeiro campo é o que
 * faz a tela cumprir o que ela promete: o Postgres ordena enum pela ordem de
 * DECLARAÇÃO, e `SupportStatus` foi declarado em ordem de urgência (ABERTO,
 * EM_ANDAMENTO, RESPONDIDO, FECHADO). Resultado: o não respondido mais antigo
 * abre a lista, e o índice `@@index([status, lastMessageAt])` — criado no sprint
 * 4 do web com o comentário "fila do admin" — cobre a consulta exatamente.
 *
 * A amarra com a ordem do enum está declarada em `SUPPORT_QUEUE_PRIORITY` e
 * travada por teste; não é conhecimento tribal.
 *
 * O `{ id: "asc" }` final NÃO é enfeite (herança do sprint 1): sem desempate,
 * duas linhas com o mesmo `lastMessageAt` não têm ordem definida e o Postgres
 * usa um plano diferente para `LIMIT/OFFSET` (top-N heapsort) do que para o sort
 * completo — a mesma linha fecha uma página e abre a seguinte enquanto outra
 * some da listagem, com o total do rodapé correto. Foram 25 de 80 rodadas
 * medidas naquele sprint.
 */
function orderByDaFila(ord: AdminSupportSort): Prisma.SupportTicketOrderByWithRelationInput[] {
  if (ord === "recentes") return [{ lastMessageAt: "desc" }, { id: "asc" }];
  if (ord === "antigos") return [{ lastMessageAt: "asc" }, { id: "asc" }];
  return [{ status: "asc" }, { lastMessageAt: "asc" }, { id: "asc" }];
}

export interface ReadSupportTicketsInput extends ListAdminSupportTicketsInput {
  adminUserId: string;
}

/**
 * Lista a fila de chamados com filtro, busca, ordenação e paginação REAL (3.1).
 *
 * TABELAS: `SupportTicket`, `SupportMessage` (só contagem), `organization`,
 * `Subscription`, `AdminUser`. Nenhuma clínica, nenhum `user`.
 */
export async function readSupportTickets(
  input: ReadSupportTicketsInput,
): Promise<ListAdminSupportTicketsResult> {
  const { q, status, category, ord, page: paginaPedida, pageSize } = input;
  const where = whereDaFila({ q, status, category });

  /*
   * Auditoria ANTES da leitura (US4, fail-closed) — e com o RECORTE, porque
   * saber O QUE alguém procurou é metade do valor da trilha.
   *
   * ⚠️ O termo da busca ENTRA (`search`), e isso é seguro por construção: a
   * busca é sobre o ASSUNTO, e o que vai aqui é o que o operador DIGITOU, não o
   * que a clínica escreveu. O assunto e o corpo do chamado não entram em lugar
   * nenhum desta trilha.
   */
  await recordAdminAudit({
    adminUserId: input.adminUserId,
    action: "support.queue_listed",
    metadata: {
      page: paginaPedida,
      pageSize,
      ord,
      ...(status ? { status } : {}),
      ...(category ? { category } : {}),
      ...(q ? { search: q } : {}),
    },
  });

  // As duas contagens saem juntas: `total` pagina, `aguardando` é o número do
  // cabeçalho ("quantos ainda estão comigo neste recorte").
  const [total, aguardando] = await Promise.all([
    prisma.supportTicket.count({ where }),
    prisma.supportTicket.count({
      where: { AND: [where, { status: { in: [...SUPPORT_STATUS_AGUARDANDO] } }] },
    }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  // Página EFETIVA: pedir a 9 de uma lista com 2 devolve a última, em vez de uma
  // tela vazia sem explicação. Mesmo contrato da lista de avisos.
  const page = Math.min(paginaPedida, totalPages);

  const rows = await prisma.supportTicket.findMany({
    where,
    orderBy: orderByDaFila(ord),
    skip: (page - 1) * pageSize,
    take: pageSize,
    select: SUPPORT_TICKET_SELECT,
  });

  const [clinicas, adminNomes, mensagens] = await Promise.all([
    carregarContextoDasClinicas(rows.map((r) => r.tenantId)),
    carregarNomesDeAdmins(rows.map((r) => r.assignedAdminId)),
    contarMensagens(rows.map((r) => r.id)),
  ]);

  return {
    rows: rows.map((r) => toSupportRow(r, clinicas, adminNomes, mensagens)),
    total,
    aguardando,
    page,
    pageSize,
    totalPages,
  };
}

/**
 * Um chamado com a thread inteira e o contexto comercial da clínica (3.3).
 *
 * Devolve `null` quando o chamado não existe — a action converte para 404
 * amigável, nunca 500 cru.
 *
 * ⚠️ A trilha aqui é `support.ticket_viewed`, separada da leitura da fila de
 * propósito: abrir um chamado é LER O TEXTO de uma clínica específica, que pode
 * conter dado de paciente digitado apesar do aviso. Numa consulta da ANPD, "quem
 * leu o quê" precisa ser filtrável sem estar afogado nas aberturas de lista.
 * Mesma escolha que o `apps/web` fez em `support.ticket_read`.
 */
export async function readSupportTicketDetail(
  adminUserId: string,
  ticketId: string,
): Promise<AdminSupportTicketDetail | null> {
  await recordAdminAudit({
    adminUserId,
    action: "support.ticket_viewed",
    metadata: { ticketId },
  });

  const ticket = await prisma.supportTicket.findUnique({
    where: { id: ticketId },
    select: SUPPORT_TICKET_SELECT,
  });
  if (!ticket) return null;

  // O `targetTenantId` só é conhecido depois de achar o chamado, e a trilha
  // acima já garantiu que a leitura deixou rastro. Esta segunda linha é o que
  // liga o acesso à CLÍNICA — é por ela que se filtra "quem leu chamado da
  // clínica X". Sem assunto e sem corpo, como a de cima.
  await recordAdminAudit({
    adminUserId,
    action: "support.ticket_viewed",
    targetTenantId: ticket.tenantId,
    metadata: { ticketId, category: ticket.category, status: ticket.status },
  });

  const [mensagens, clinicas, adminNomes, org, sub] = await Promise.all([
    prisma.supportMessage.findMany({
      where: { ticketId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        authorType: true,
        authorId: true,
        body: true,
        createdAt: true,
      },
    }),
    carregarContextoDasClinicas([ticket.tenantId]),
    carregarNomesDeAdmins([ticket.assignedAdminId]),
    prisma.organization.findUnique({
      where: { id: ticket.tenantId },
      select: { id: true, name: true, slug: true, createdAt: true },
    }),
    prisma.subscription.findFirst({
      where: { tenantId: ticket.tenantId },
      select: { plan: true, status: true },
    }),
  ]);

  // Nome dos admins que ESCREVERAM na thread — o atribuído já veio acima, mas
  // quem respondeu no passado pode ser outro (não há lock, DIV4).
  const autoresAdmin = await carregarNomesDeAdmins(
    mensagens.filter((m) => m.authorType === "ADMIN").map((m) => m.authorId),
  );

  const base = toSupportRow(
    ticket,
    clinicas,
    adminNomes,
    new Map([[ticket.id, mensagens.length]]),
  );

  return {
    ...base,
    thread: mensagens.map((m) => ({
      id: m.id,
      authorType: m.authorType,
      authorId: m.authorId,
      // Só o ADMIN tem nome aqui. `user` está fora do allowlist do painel de
      // propósito — ver `AdminSupportThreadMessage.autorNome`.
      autorNome: m.authorType === "ADMIN" ? (autoresAdmin.get(m.authorId) ?? null) : null,
      body: m.body,
      createdAtISO: m.createdAt.toISOString(),
    })),
    clinica: org
      ? {
          tenantId: org.id,
          nome: org.name,
          slug: org.slug,
          plano: sub?.plan ?? null,
          statusAssinatura: sub?.status ?? null,
          criadaEmISO: org.createdAt.toISOString(),
        }
      : null,
  };
}

export interface WriteSupportReplyInput {
  adminUserId: string;
  ticketId: string;
  body: string;
  /** Estado a aplicar DEPOIS da resposta; `null` = deixar em RESPONDIDO. */
  novoStatus: SupportStatus | null;
}

export interface WrittenSupportReply {
  messageId: string;
  status: SupportStatus;
  /** O aviso in-app foi gravado junto da resposta (é a garantia; o e-mail não). */
  avisoCriado: boolean;
}

/**
 * Responde um chamado — e a resposta em si NÃO é escrita aqui.
 *
 * Quem grava é `recordAdminSupportReply`, em `@repo/db/support-reply`: a MESMA
 * transação que o `apps/web` executa, com as cinco escritas atômicas (mensagem
 * ADMIN · `lastMessageAt` por comparação · status · `Notification` do sino ·
 * `AuditLog` do tenant). Duplicá-la aqui era a alternativa recusada pelo dono —
 * ver o cabeçalho daquele arquivo.
 *
 * O que é DESTE módulo:
 *
 *   1. resolver o `tenantId` a partir do `ticketId`. A UI não o manda, e não
 *      deve: quem responde escolheu um chamado numa fila, não uma clínica;
 *   2. a trilha do PAINEL (`support.replied`), que é outra da trilha do tenant
 *      gravada dentro da transação — uma responde "o que a Zyma fez", a outra
 *      "o que aconteceu nesta clínica";
 *   3. o `novoStatus` opcional, aplicado DEPOIS: responder já leva a
 *      RESPONDIDO, e fechar no mesmo ato é um segundo fato, com trilha própria.
 *
 * ⚠️ A auditoria do painel vem DEPOIS da resposta, e não antes como nas
 * leituras. A régua de reads ("audita antes, senão o dado não sai") não serve à
 * escrita: auditar antes deixaria um `support.replied` órfão se a gravação
 * falhasse — a trilha afirmando um ato que não houve, que é a invariante 5 do
 * AGENTS ao contrário. Também não dá para pôr na mesma transação: ela é do
 * TENANT (RLS) e a `AdminAuditLog` é global. O commit da resposta é o fato; a
 * linha do painel é o registro dele.
 */
export async function writeSupportReply(
  input: WriteSupportReplyInput,
): Promise<WrittenSupportReply> {
  const ticket = await prisma.supportTicket.findUnique({
    where: { id: input.ticketId },
    select: { id: true, tenantId: true, status: true },
  });
  if (!ticket) throw new SupportTicketNotFoundError(input.ticketId);

  const resultado = await recordAdminSupportReply(
    {
      tenantId: ticket.tenantId,
      ticketId: input.ticketId,
      adminUserId: input.adminUserId,
      body: input.body,
    },
    PORTAS_DE_EMAIL_DO_ADMIN,
  );

  if (!resultado.ok || !resultado.data) {
    // `nao_encontrado` aqui significa que o RLS não achou o chamado no tenant
    // que acabamos de ler dele — corrida com uma remoção, ou dado inconsistente.
    // `entrada_invalida` não deveria chegar (o Zod da action já barrou), e
    // tratá-lo como 404 seria mentir; os dois viram o mesmo erro de negócio.
    throw new SupportTicketNotFoundError(input.ticketId);
  }

  let status = resultado.data.status;

  // Fechar (ou qualquer outro estado) junto da resposta é um ATO À PARTE, com
  // linha própria na trilha: "respondi" e "respondi e fechei" são coisas
  // diferentes para quem audita, e achatá-las num campo do metadata da resposta
  // esconderia o fechamento de quem filtra por `support.status_changed`.
  if (input.novoStatus !== null && input.novoStatus !== status) {
    await prisma.supportTicket.update({
      where: { id: input.ticketId },
      data: { status: input.novoStatus },
      select: { id: true },
    });
    await recordAdminAudit({
      adminUserId: input.adminUserId,
      action: "support.status_changed",
      targetTenantId: ticket.tenantId,
      metadata: { ticketId: input.ticketId, de: status, para: input.novoStatus },
    });
    status = input.novoStatus;
  }

  await recordAdminAudit({
    adminUserId: input.adminUserId,
    action: "support.replied",
    targetTenantId: ticket.tenantId,
    // Sem o CORPO da resposta: a `AdminAuditLog` é append-only e vive para
    // sempre, e o corpo é texto livre. O tamanho entra porque responde "houve
    // resposta de verdade ou um 'ok'?" sem carregar uma letra do conteúdo.
    metadata: {
      ticketId: input.ticketId,
      messageId: resultado.data.messageId,
      status,
      caracteres: input.body.trim().length,
      avisoAgrupado: resultado.data.avisoJaPendente,
    },
  });

  return {
    messageId: resultado.data.messageId,
    status,
    avisoCriado: resultado.data.avisoCriado,
  };
}

/**
 * Muda o estado do chamado SEM responder — fechar o que foi resolvido por
 * telefone, ou reabrir o que foi fechado cedo demais.
 *
 * Escrita e auditoria na MESMA transação (G3), como as escritas comerciais: aqui
 * a mutação é uma só e cabe num `$transaction`, ao contrário da resposta (que
 * atravessa o RLS de um tenant).
 *
 * Idempotente por desenho: pedir o estado que já vale devolve sem escrever e sem
 * poluir a trilha com uma mudança que não houve.
 */
export async function writeSupportStatus(input: {
  adminUserId: string;
  ticketId: string;
  status: SupportStatus;
}): Promise<{ status: SupportStatus; mudou: boolean }> {
  return prisma.$transaction(async (tx) => {
    const atual = await tx.supportTicket.findUnique({
      where: { id: input.ticketId },
      select: { id: true, tenantId: true, status: true },
    });
    if (!atual) throw new SupportTicketNotFoundError(input.ticketId);
    if (atual.status === input.status) return { status: atual.status, mudou: false };

    await tx.supportTicket.update({
      where: { id: input.ticketId },
      data: { status: input.status },
      select: { id: true },
    });
    await recordAdminAudit(
      {
        adminUserId: input.adminUserId,
        action: "support.status_changed",
        targetTenantId: atual.tenantId,
        metadata: { ticketId: input.ticketId, de: atual.status, para: input.status },
      },
      tx,
    );
    return { status: input.status, mudou: true };
  });
}

/**
 * Atribui (ou solta) o chamado.
 *
 * NÃO é lock, e o código não finge que é (DIV4): a última atribuição vence em
 * silêncio, e dois admins podem responder o mesmo chamado — as duas mensagens
 * entram na thread. O valor está em a fila MOSTRAR quem pegou o quê, que é o que
 * evita o trabalho duplicado sem custo de coordenação.
 *
 * O `adminUserId` de destino é VALIDADO contra `AdminUser`: atribuir a um id que
 * não existe deixaria o chamado com um dono fantasma e um nome nulo na coluna,
 * sem nada dizendo por quê. O campo não tem FK de propósito (o domínio de auth
 * do backoffice é isolado do da clínica), então a checagem é do código.
 */
export async function writeSupportAssignment(input: {
  adminUserId: string;
  ticketId: string;
  /** `null` = soltar o chamado. */
  assignedAdminId: string | null;
}): Promise<{ assignedAdminId: string | null; assignedAdminNome: string | null }> {
  if (input.assignedAdminId !== null) {
    const existe = await prisma.adminUser.findUnique({
      where: { id: input.assignedAdminId },
      select: { id: true },
    });
    if (!existe) throw new AdminUserNotFoundError(input.assignedAdminId);
  }

  const nome = await prisma.$transaction(async (tx) => {
    const atual = await tx.supportTicket.findUnique({
      where: { id: input.ticketId },
      select: { id: true, tenantId: true, assignedAdminId: true },
    });
    if (!atual) throw new SupportTicketNotFoundError(input.ticketId);

    await tx.supportTicket.update({
      where: { id: input.ticketId },
      data: { assignedAdminId: input.assignedAdminId },
      select: { id: true },
    });
    await recordAdminAudit(
      {
        adminUserId: input.adminUserId,
        action: "support.assigned",
        targetTenantId: atual.tenantId,
        metadata: {
          ticketId: input.ticketId,
          de: atual.assignedAdminId,
          para: input.assignedAdminId,
        },
      },
      tx,
    );

    if (!input.assignedAdminId) return null;
    const admin = await tx.adminUser.findUnique({
      where: { id: input.assignedAdminId },
      select: { name: true },
    });
    return admin?.name ?? null;
  });

  return { assignedAdminId: input.assignedAdminId, assignedAdminNome: nome };
}

/** O admin de destino da atribuição não existe. 400 na action, não 500. */
export class AdminUserNotFoundError extends Error {
  constructor(readonly id: string) {
    super(`AdminUser não encontrado: ${id}`);
    this.name = "AdminUserNotFoundError";
  }
}

/**
 * Quem pode receber um chamado — a lista do seletor de atribuição.
 *
 * Todo `AdminUser` aparece, e isso é a DIV1 aparecendo na UI: não há papel no
 * painel, então não há "time de suporte" para filtrar. Quando o RBAC existir,
 * é aqui que o filtro entra.
 *
 * Sem auditoria própria: é a lista de contas do PRÓPRIO painel, não dado de
 * clínica nenhuma, e a leitura auditada da tela já aconteceu em
 * `readSupportTicketDetail`.
 */
export async function readAdminUsers(): Promise<{ id: string; nome: string }[]> {
  const admins = await prisma.adminUser.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true },
  });
  return admins.map((a) => ({ id: a.id, nome: a.name }));
}

/* ── Reconciliação de cupons (Sprint 4, D51) ──────────────────────────── */

/**
 * Quantas linhas `coupon.created` a reconciliação examina por vez.
 *
 * Teto explícito porque a `AdminAuditLog` é APPEND-ONLY e vive para sempre: sem
 * ele, esta query cresceria junto com a idade do painel e um dia travaria a tela
 * de planos. Mil criações de cupom é muito mais do que este produto vai gerar em
 * anos, e a varredura do lado do Stripe já para em 500 códigos — então o teto
 * daqui é folgado em relação ao universo que ele precisa cobrir.
 */
const RECONCILIACAO_MAX_LINHAS_AUDITORIA = 1000;

/**
 * Devolve os `couponId` que TÊM linha `coupon.created` na trilha.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A PRIMEIRA LEITURA DA `AdminAuditLog` NO PAINEL
 *
 * Até aqui a tabela só era escrita. O `GRANT SELECT` já existia
 * (`packages/db/prisma/sql/grant-admin-write.sql:186`, concedido junto do INSERT
 * porque US4 quis a trilha legível), e o guard `check-grants-vs-code.mjs` o
 * listava como "concedido e não exercido". É esta função que passa a exercê-lo —
 * nenhum privilégio novo entra por causa dela.
 *
 * ⚠️ MORA AQUI, E NÃO NA ACTION, pela invariante 7 do AGENTS.md: `prisma.` só
 * existe neste módulo. A action de reconciliação orquestra Stripe + este cruzamento.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTA LEITURA NÃO GRAVA UMA LINHA DE AUDITORIA PRÓPRIA
 *
 * A régra "toda leitura audita antes de devolver" existe para dado de CLÍNICA:
 * ela garante que nenhum byte de negócio sai daqui sem rastro. Esta leitura não
 * traz dado de clínica nenhuma — traz `couponId`, que é um identificador do
 * Stripe, da nossa própria trilha. Auditar a leitura da trilha faria a tabela
 * crescer descrevendo a si mesma, e a linha que importa (`coupons.reconciliation_viewed`,
 * com o admin que pediu) já é gravada pela action ANTES de qualquer leitura.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ DÍVIDA REGISTRADA: `AdminAuditLog.action` NÃO TEM ÍNDICE
 *
 * O schema indexa `targetTenantId` e `createdAt`, não `action`. O `orderBy:
 * createdAt desc` + `take` faz o Postgres usar o índice de data e parar cedo, o
 * que segura o custo enquanto a tabela é pequena. Um índice em `action` (ou
 * composto `[action, createdAt]`) é a correção certa — e exige migration, que
 * este sprint não faz por decisão de escopo. Reportado, não resolvido em silêncio.
 */
export async function readCouponCreationIds(): Promise<Set<string>> {
  const linhas = await prisma.adminAuditLog.findMany({
    where: { action: "coupon.created" },
    select: { metadata: true },
    orderBy: { createdAt: "desc" },
    take: RECONCILIACAO_MAX_LINHAS_AUDITORIA,
  });

  const ids = new Set<string>();
  for (const linha of linhas) {
    /*
     * `metadata` é `Json?`: não tem tipo em runtime. Uma linha gravada por outra
     * versão do código, ou por um caminho que não passou pela action, chega aqui
     * como qualquer coisa — e é justamente essa linha que a reconciliação
     * precisa NÃO confundir com um cruzamento válido. Só string entra no set.
     */
    const meta = linha.metadata;
    if (typeof meta !== "object" || meta === null || Array.isArray(meta)) continue;
    const couponId = (meta as Record<string, unknown>).couponId;
    if (typeof couponId === "string" && couponId.length > 0) ids.add(couponId);
  }
  return ids;
}

/* ══════════════════════════════════════════════════════════════════════════
 * SUSPENSÃO DE CLÍNICA (Sprint 8, D61–D66)
 * ══════════════════════════════════════════════════════════════════════════
 *
 * O lado do BANCO da operação. O lado do Stripe é `stripe-admin.ts`, e a ORDEM
 * entre os dois é decisão da action — não deste arquivo. Ver o docblock de
 * `suspendTenant`.
 */

/** A clínica não existe (id de link velho, ou removida). 404 na action. */
export class SuspensionTenantNotFoundError extends Error {
  constructor(readonly tenantId: string) {
    super(`Clínica não encontrada: ${tenantId}`);
    this.name = "SuspensionTenantNotFoundError";
  }
}

/**
 * Já existe suspensão aberta para esta clínica.
 *
 * Nasce do índice único parcial (`P2002`), não de um `SELECT` prévio — e a
 * diferença importa: entre ler e gravar cabe outra requisição, e é justamente o
 * duplo-submit que a idempotência da D61 precisa cobrir. Quem decide é o banco.
 */
export class TenantAlreadySuspendedError extends Error {
  constructor(readonly tenantId: string) {
    super(`Clínica já está suspensa: ${tenantId}`);
    this.name = "TenantAlreadySuspendedError";
  }
}

/** Reativar algo que não está suspenso. Sai do CAS com `count === 0`. */
export class TenantNotSuspendedError extends Error {
  constructor(readonly tenantId: string) {
    super(`Clínica não está suspensa: ${tenantId}`);
    this.name = "TenantNotSuspendedError";
  }
}

/**
 * O que a action precisa saber ANTES de falar com o Stripe.
 *
 * ⚠️ LEITURA DE OPERAÇÃO, NÃO DE APRESENTAÇÃO — e por isso não tem linha de
 * auditoria própria. O resultado nunca sai do servidor: existe só para a action
 * montar a chamada ao Stripe. A trilha do ato é `tenant.suspended` (ou
 * `tenant.suspension_partial`), gravada quando a operação de fato acontece.
 * Auditar esta leitura produziria uma linha por clique que ainda nem decidiu
 * suspender.
 */
export async function readSubscriptionForSuspension(
  tenantId: string,
): Promise<{ existe: boolean; stripeSubId: string | null; stripeCustomerId: string | null }> {
  const org = await prisma.organization.findUnique({
    where: { id: tenantId },
    select: { id: true },
  });
  if (!org) return { existe: false, stripeSubId: null, stripeCustomerId: null };

  const sub = await prisma.subscription.findUnique({
    where: { tenantId },
    // `stripeCustomerId` vem junto porque o `stripeSubId` pode estar DEFASADO: se
    // o Stripe responder 404 nele, o cliente é o único fio que sobra para achar
    // a assinatura que está de fato cobrando. Ver o ramo `not_found` da action.
    select: { stripeSubId: true, stripeCustomerId: true },
  });

  // `stripeSubId` é nullable no schema, e a clínica pode nem ter assinatura
  // (onboarding, INCOMPLETE). Os dois casos viram `null` aqui, e `null` NÃO é
  // erro: significa "não há cobrança para pausar". Tratar como falha deixaria
  // sem suspender justamente a clínica que nunca pagou.
  return {
    existe: true,
    stripeSubId: sub?.stripeSubId ?? null,
    stripeCustomerId: sub?.stripeCustomerId ?? null,
  };
}

/**
 * Grava a suspensão e a trilha, atomicamente.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A ORDEM (Stripe primeiro, isto depois) É DA ACTION — E NÃO É INTUITIVA
 *
 * O instinto é escrever local e depois integrar. Aqui isso produz exatamente o
 * desfecho que a D61 existe para impedir:
 *
 *   banco primeiro + Stripe fora → clínica SEM ACESSO e SENDO COBRADA
 *   Stripe primeiro + banco fora → clínica COM ACESSO e sem ser cobrada
 *
 * O segundo é ruim; o primeiro é o pior desfecho possível de uma ação nossa, e o
 * próximo passo do cliente é chargeback, não chamado. Falha-se para o lado
 * recuperável.
 *
 * ⚠️ Quando ESTA função falha depois de o Stripe já ter pausado, o estado fica
 * meio-aplicado — e isso não pode ser silencioso (mesma família do B70). Quem
 * chama registra `tenant.suspension_partial` com os dois identificadores.
 *
 * A atomicidade é a mesma garantia de `writeEntitlementOverride`: ou a suspensão
 * E o rastro entram juntos, ou nada entra.
 */
export async function suspendTenant(input: {
  adminUserId: string;
  tenantId: string;
  reason: SuspensionReason;
  caseRef?: string;
  /** O que foi pausado no Stripe; `null` = não havia assinatura. */
  stripeSubId: string | null;
  /**
   * O cliente não existe mais no Stripe (id defasado, customer apagado, ou
   * clínica semeada em dev). Distingue "procuramos e não achamos assinatura" de
   * "nem cliente existe para ter assinatura" — fatos diferentes para quem ler a
   * trilha depois, e o segundo explica sozinho por que não houve pausa.
   */
  clienteInexistenteNoStripe?: boolean;
}): Promise<{ suspensionId: string; suspendedAt: Date }> {
  const { adminUserId, tenantId, reason, caseRef, stripeSubId } = input;

  try {
    return await prisma.$transaction(async (tx) => {
      const org = await tx.organization.findUnique({
        where: { id: tenantId },
        select: { id: true },
      });
      if (!org) throw new SuspensionTenantNotFoundError(tenantId);

      const row = await tx.tenantSuspension.create({
        data: { tenantId, reason, suspendedByAdminId: adminUserId, stripeSubId },
        select: { id: true, suspendedAt: true },
      });

      await recordAdminAudit(
        {
          adminUserId,
          action: "tenant.suspended",
          targetTenantId: tenantId,
          // Só CÓDIGO e identificadores. Nenhum campo aqui aceita prosa — ver o
          // comentário da literal em `admin-audit.ts`.
          metadata: {
            suspensionId: row.id,
            reason,
            caseRef: caseRef ?? null,
            stripeSubId,
            cobrancaPausada: stripeSubId !== null,
            ...(input.clienteInexistenteNoStripe ? { clienteInexistenteNoStripe: true } : {}),
          },
        },
        tx,
      );

      return { suspensionId: row.id, suspendedAt: row.suspendedAt };
    });
  } catch (error) {
    // P2002 = violação de índice único. Nesta tabela só existe um: o parcial de
    // suspensão aberta. Traduzir para erro de NEGÓCIO é o que deixa a action
    // devolver 409 em vez de 500 — e é o caminho normal do duplo-submit.
    if (
      typeof error === "object" &&
      error !== null &&
      (error as { code?: string }).code === "P2002"
    ) {
      throw new TenantAlreadySuspendedError(tenantId);
    }
    throw error;
  }
}

/**
 * Fecha a suspensão aberta e grava a trilha.
 *
 * O CAS é `updateMany` condicionado a `reactivatedAt: null` — o mesmo molde de
 * `applyPendingPlanChange` (`apps/web/lib/plan-change.ts`). `count === 0`
 * significa que não havia suspensão aberta: ou nunca houve, ou outro admin
 * reativou primeiro. Nos dois casos a resposta certa é recusar, e não "reativar
 * de novo" — que é o que um `update` por id faria, em silêncio.
 *
 * ⚠️ A ORDEM DA REATIVAÇÃO É A INVERSA da suspensão: esta função PRIMEIRO
 * (devolve o acesso), Stripe depois (retoma a cobrança).
 *
 * As duas ordens obedecem à MESMA regra, e não a duas regras opostas: a clínica
 * nunca pode ficar sem acesso E sendo cobrada. Aplicando isso aos dois sentidos:
 *
 *   suspender  → Stripe primeiro. Se o banco falhar: pausada, acesso intacto.
 *   reativar   → banco primeiro.  Se o Stripe falhar: acesso de volta, pausada.
 *
 * Nos dois casos o estado meio-aplicado deixa a clínica COM acesso e SEM ser
 * cobrada — ruim para nós, nunca para ela. Inverter qualquer uma das duas
 * produz o desfecho que a D61 existe para impedir.
 */
export async function reactivateTenant(input: {
  adminUserId: string;
  tenantId: string;
}): Promise<{ reactivatedAt: Date; stripeSubIdPausado: string | null }> {
  const { adminUserId, tenantId } = input;
  const agora = new Date();

  return prisma.$transaction(async (tx) => {
    /*
     * ⚠️ QUAL ASSINATURA RETOMAR: a que NÓS pausamos, não a que está viva agora.
     *
     * A action lia `Subscription.stripeSubId` de novo na hora de reativar — e
     * durante uma suspensão longa o Stripe mexe naquele campo: assinatura
     * cancelada por inadimplência, cliente que reassina, webhook que troca ou
     * zera a nossa cópia. Nesses casos a reativação retomava a assinatura NOVA
     * e deixava a que pausamos com as faturas anuladas para sempre — ou não
     * chamava o Stripe nenhuma vez e devolvia sucesso.
     *
     * Nas duas variantes o resultado é o mesmo e é silencioso: a clínica volta a
     * ter acesso e ninguém está cobrando. Nenhuma tela mostra, porque as telas
     * leem o nosso banco, e nele a clínica está ativa.
     *
     * A linha da suspensão SABE qual era. É ela a fonte, e é por isso que este
     * `findFirst` vem antes do CAS.
     */
    const aberta = await tx.tenantSuspension.findFirst({
      where: { tenantId, reactivatedAt: null },
      select: { id: true, stripeSubId: true },
    });
    if (!aberta) throw new TenantNotSuspendedError(tenantId);

    // O CAS continua sendo o CAS: condicionado a `reactivatedAt: null`, então
    // outro admin que tenha reativado entre o `findFirst` e aqui ganha a corrida
    // e este caminho recusa em vez de reativar duas vezes.
    const reivindicada = await tx.tenantSuspension.updateMany({
      where: { id: aberta.id, reactivatedAt: null },
      data: { reactivatedAt: agora, reactivatedByAdminId: adminUserId },
    });
    if (reivindicada.count === 0) throw new TenantNotSuspendedError(tenantId);

    await recordAdminAudit(
      {
        adminUserId,
        action: "tenant.reactivated",
        targetTenantId: tenantId,
        metadata: {
          reactivatedAt: agora.toISOString(),
          suspensionId: aberta.id,
          stripeSubId: aberta.stripeSubId,
        },
      },
      tx,
    );

    return { reactivatedAt: agora, stripeSubIdPausado: aberta.stripeSubId };
  });
}

/**
 * A suspensão ABERTA de uma clínica, ou `null`.
 *
 * Sem auditoria própria pelo mesmo motivo de `readSubscriptionForSuspension`:
 * é chamada DENTRO de leituras que já auditam (`client.viewed`,
 * `organizations.listed`), e uma linha extra por chamada afogaria a trilha na
 * própria rotina de abrir a tela.
 */
export async function readActiveSuspension(
  tenantId: string,
): Promise<TenantSuspensionView | null> {
  const row = await prisma.tenantSuspension.findFirst({
    where: { tenantId, reactivatedAt: null },
    select: {
      id: true,
      tenantId: true,
      reason: true,
      suspendedAt: true,
      stripeSubId: true,
    },
  });
  if (!row) return null;
  return {
    id: row.id,
    tenantId: row.tenantId,
    reason: row.reason,
    suspendedAtISO: row.suspendedAt.toISOString(),
    stripeSubId: row.stripeSubId,
  };
}

/**
 * Quais dos `tenantIds` estão suspensos AGORA. Uma query para a lista inteira —
 * a alternativa (uma por linha) é o N+1 clássico numa tela que já pagina.
 */
export async function readActiveSuspensionsFor(
  tenantIds: string[],
): Promise<Set<string>> {
  if (tenantIds.length === 0) return new Set();
  const rows = await prisma.tenantSuspension.findMany({
    where: { tenantId: { in: tenantIds }, reactivatedAt: null },
    select: { tenantId: true },
  });
  return new Set(rows.map((r) => r.tenantId));
}

/**
 * Os DEMAIS admins, para o aviso da D64 — com e-mail, que `readAdminUsers` não
 * traz (lá só o nome importa, para o seletor de responsável do suporte).
 *
 * `exceptAdminId` sai da lista de propósito: quem suspendeu não precisa de aviso
 * do que acabou de fazer, e receber a própria ação de volta treina a pessoa a
 * filtrar o alerta — que é o oposto do que a D64 quer.
 */
export async function readAdminUsersParaAviso(
  exceptAdminId: string,
): Promise<{ id: string; nome: string; email: string }[]> {
  const admins = await prisma.adminUser.findMany({
    where: { id: { not: exceptAdminId } },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true, email: true },
  });
  return admins.map((a) => ({ id: a.id, nome: a.name, email: a.email }));
}

/**
 * Quem avisar na CLÍNICA. Delega para `@repo/db` — e a delegação é a regra, não
 * conveniência.
 *
 * Resolver isto aqui exigiria `$queryRaw` sobre a view `support_reply_recipient`
 * (a única leitura de e-mail que a D59 permitiu, no lugar do `GRANT SELECT ON
 * "user"`), e SQL cru é justamente o que `check-admin-access.mjs` reprova no
 * painel. O módulo estreito em `packages/db/src/tenant-notice.ts` é o mesmo
 * caminho que `recordAdminSupportReply` abriu no sprint 3.
 */
export async function resolverAvisoDaClinica(
  tenantId: string,
): Promise<{ emails: string[]; clinicName: string | null }> {
  return resolveTenantAdminEmails(tenantId);
}

/* ═══════════════════════════════════════════════════════════════════════════
 * LINHA DO TEMPO DO CLIENTE — Sprint 10
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Um evento da linha do tempo, já normalizado. As três fontes viram esta forma
 * antes de se misturarem, e a tradução para português acontece na TELA — aqui
 * só sai código e identificador.
 *
 * `fonte` sobrevive à normalização de propósito: quando a linha do tempo
 * discordar do Stripe, a primeira pergunta é "qual das três disse isso?".
 */
export type TimelineFonte = "painel" | "assinatura" | "pedido_da_clinica";

export interface TimelineEvento {
  id: string;
  fonte: TimelineFonte;
  /** `AdminAuditAction`, `SubscriptionEventKind` ou `plan_change`. */
  tipo: string;
  ocorridoEm: Date;
  /** Códigos e ids. NUNCA prosa — a tela é que escreve frase. */
  dados: Record<string, unknown>;
}

/**
 * O corte para a próxima página. DOIS campos, e o segundo é o conserto.
 *
 * ⚠️ Cursor só de data PERDE EVENTO. Quando dois eventos empatam no instante
 * exato — um webhook que carrega dois fatos, uma suspensão e o aviso dela — e o
 * empate cai na borda da página, o `lt` estrito da data seguinte pula o irmão
 * que ficou de fora. Medido: 30 de 31 eventos, e dois gates independentes
 * chegaram ao mesmo defeito.
 *
 * Frouxar para `lte` trocaria o problema pelo oposto (repetir o mesmo evento em
 * duas páginas). O que resolve é comparar o PAR `(data, id)`, que é único por
 * construção — é o mesmo desempate que a ordenação já usava e que faltava ao
 * cursor.
 */
export interface TimelineCursor {
  ocorridoEm: Date;
  id: string;
}

export interface TimelinePagina {
  eventos: TimelineEvento[];
  /**
   * Há mais eventos antes do mais antigo desta página.
   *
   * ⚠️ Existe para a aba PODER DIZER isso. A DIV9 registra o custo de tetos
   * silenciosos (a reconciliação de cupons some com dado antigo sem avisar), e
   * numa linha do tempo o silêncio é pior: "não tem mais nada" e "não busquei
   * mais nada" são indistinguíveis para quem lê, e a segunda leitura é falsa.
   */
  temMais: boolean;
  /** Corte para a próxima página — o par do mais antigo desta. */
  proximoCursor: TimelineCursor | null;
}

/**
 * Os campos do `metadata` que cada ação leva para a TELA — enumerados, nunca
 * espalhados.
 *
 * ⚠️ A primeira versão fazia `...metadata` e mandava o objeto inteiro para o
 * navegador. As outras duas fontes já enumeravam campo a campo; só a trilha
 * abria. A diferença importa porque o `metadata` é o lugar do painel onde os
 * sprints vão acrescentando chave — o `caseRef` entrou assim, o `etapa` também —
 * e "vai tudo" significa que a PRÓXIMA chave nasce visível na tela sem ninguém
 * decidir que ela deve ser, inclusive se for texto livre.
 *
 * O `reason` da exceção de capacidade é o exemplo vivo: 500 caracteres de prosa
 * digitada por um admin, sem a trava de formato que o `caseRef` ganhou. Ele
 * CONTINUA aparecendo, porque é a justificativa da exceção e é o que alguém quer
 * ler — mas por decisão explícita e com teto, não por espalhamento.
 */
const CAMPOS_POR_ACAO: Record<string, readonly string[]> = {
  "tenant.suspended": ["reason", "caseRef", "cobrancaPausada", "clienteInexistenteNoStripe"],
  "tenant.reactivated": ["stripeSubId"],
  "tenant.suspension_partial": ["etapa", "reason", "kind", "cobrancaPausada"],
  "entitlement.overridden": ["key", "newValue", "previousValue", "hadPreviousOverride", "reason"],
  "support.replied": [],
  "support.status_changed": ["de", "para"],
  "support.assigned": [],
};

/** Teto do único campo de texto livre que chega à tela. */
const TETO_DE_PROSA = 300;

function campanhaDoMetadata(
  acao: string,
  metadata: Record<string, unknown>,
): Record<string, unknown> {
  const permitidos = CAMPOS_POR_ACAO[acao] ?? [];
  const saida: Record<string, unknown> = {};
  for (const campo of permitidos) {
    const v = metadata[campo];
    if (v === undefined) continue;
    saida[campo] = typeof v === "string" && v.length > TETO_DE_PROSA ? `${v.slice(0, TETO_DE_PROSA)}…` : v;
  }
  return saida;
}

/** Tamanho da janela. Declarado, nunca escondido dentro de um `take`. */
export const TIMELINE_PAGINA = 25;

/**
 * A linha do tempo de UMA clínica, fundindo as três fontes.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE TRÊS QUERIES E UM MERGE, E NÃO UM `UNION` NO BANCO
 *
 * Um `UNION ALL` paginaria no Postgres e seria mais eficiente — mas exigiria
 * `$queryRaw`, que `check-admin-access.mjs` reprova no painel por uma razão que
 * continua valendo: SQL cru aqui é o caminho por onde uma coluna clínica entra
 * sem passar por revisão de select.
 *
 * O merge em memória é honesto no tamanho: cada fonte busca `TIMELINE_PAGINA + 1`
 * linhas ANTES do cursor, o merge ordena no máximo 78 objetos e corta na janela.
 * Não é "buscar tudo e ordenar" — é buscar exatamente o que pode entrar.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O `+ 1` DE CADA FONTE É O QUE RESPONDE "TEM MAIS?"
 *
 * Sem ele, uma página cheia seria indistinguível do fim do histórico, e a aba
 * teria de escolher entre mentir ("acabou") ou mentir ("pode ter mais") — as
 * duas erradas metade das vezes.
 */
export async function readClientTimeline(input: {
  tenantId: string;
  /** Buscar o que aconteceu antes deste PAR. Ausente = do começo. */
  antesDe?: TimelineCursor;
}): Promise<TimelinePagina> {
  const { tenantId, antesDe } = input;
  const teto = TIMELINE_PAGINA + 1;

  /*
   * A janela do BANCO é frouxa (`lte` na data) e o corte fino acontece na
   * memória, contra o par completo.
   *
   * O motivo é que as três fontes têm chaves diferentes (`trilha:`, `assinatura:`,
   * `pedido:`) e o par `(data, id)` só é comparável DEPOIS da normalização —
   * não dá para expressar "menor que este par" numa query por fonte. Buscar com
   * `lte` traz os empates de volta e o filtro abaixo descarta exatamente os que
   * já foram mostrados. O custo é reler os empates da borda, que são poucos por
   * definição.
   */
  const corteDoBanco = antesDe?.ocorridoEm;
  const jaMostrado = (e: TimelineEvento) =>
    antesDe !== undefined &&
    (e.ocorridoEm.getTime() > antesDe.ocorridoEm.getTime() ||
      (e.ocorridoEm.getTime() === antesDe.ocorridoEm.getTime() && e.id >= antesDe.id));

  const [daTrilha, daAssinatura, dosPedidos] = await Promise.all([
    prisma.adminAuditLog.findMany({
      where: {
        targetTenantId: tenantId,
        action: { in: ACOES_DA_TIMELINE },
        ...(corteDoBanco ? { createdAt: { lte: corteDoBanco } } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: teto,
      select: { id: true, action: true, metadata: true, createdAt: true, adminUserId: true },
    }),
    prisma.subscriptionEvent.findMany({
      where: { tenantId, ...(corteDoBanco ? { occurredAt: { lte: corteDoBanco } } : {}) },
      orderBy: { occurredAt: "desc" },
      take: teto,
    }),
    prisma.planChangeIntent.findMany({
      where: { tenantId, ...(corteDoBanco ? { createdAt: { lte: corteDoBanco } } : {}) },
      orderBy: { createdAt: "desc" },
      take: teto,
      select: PLAN_CHANGE_SELECT,
    }),
  ]);

  const todos: TimelineEvento[] = [
    ...daTrilha.map((l) => ({
      id: `trilha:${l.id}`,
      fonte: "painel" as const,
      tipo: l.action,
      ocorridoEm: l.createdAt,
      dados: {
        ...campanhaDoMetadata(l.action, (l.metadata ?? {}) as Record<string, unknown>),
        // QUEM fez. É identificador, não prosa, e é metade da pergunta que a aba
        // responde numa denúncia — "quem suspendeu esta clínica, e quando".
        adminUserId: l.adminUserId,
      },
    })),
    ...daAssinatura.map((e) => ({
      id: `assinatura:${e.id}`,
      fonte: "assinatura" as const,
      tipo: e.kind,
      ocorridoEm: e.occurredAt,
      dados: {
        fromQuantity: e.fromQuantity,
        toQuantity: e.toQuantity,
        fromPlan: e.fromPlan,
        toPlan: e.toPlan,
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        stripeEventId: e.stripeEventId,
      },
    })),
    ...dosPedidos.map((p) => ({
      id: `pedido:${p.id}`,
      fonte: "pedido_da_clinica" as const,
      tipo: "plan_change",
      ocorridoEm: p.createdAt,
      dados: {
        fromPlan: p.fromPlan,
        toPlan: p.toPlan,
        interval: p.interval,
        status: p.status,
        effectiveAt: p.effectiveAt?.toISOString() ?? null,
        appliedAt: p.appliedAt?.toISOString() ?? null,
      },
    })),
  ];

  // Desempate por `id` para a ordem ser ESTÁVEL entre chamadas: dois eventos no
  // mesmo milissegundo (um webhook que carrega dois fatos) alternariam de lugar
  // a cada render, e a paginação por data pularia ou repetiria um deles.
  // O descarte do que a página anterior já mostrou. Precisa vir ANTES do corte
  // da janela, senão os empates relidos ocupariam vagas da página nova.
  const eventos = todos.filter((e) => !jaMostrado(e));

  eventos.sort(
    (a, b) => b.ocorridoEm.getTime() - a.ocorridoEm.getTime() || (a.id < b.id ? 1 : -1),
  );

  const pagina = eventos.slice(0, TIMELINE_PAGINA);
  const ultimo = pagina.at(-1);

  /*
   * ⚠️ `temMais` NÃO PODE SAIR SÓ DO `+1` DEPOIS DO FILTRO.
   *
   * Com o corte frouxo no banco (`lte`), os empates da borda voltam e são
   * descartados aqui — e o descarte come justamente o `+1` que sinalizava "tem
   * mais". Numa varredura de 53 eventos isso fazia a segunda página dizer que o
   * histórico tinha acabado, escondendo 3 fatos.
   *
   * O segundo sinal é a fonte ter voltado CHEIA: se ela devolveu o teto que
   * pedimos, existe pelo menos mais uma linha atrás do que veio.
   *
   * O custo consciente: quando o total é múltiplo exato da página, isto acende
   * `temMais` uma vez a mais e o link leva a uma página vazia — que agora DIZ
   * "não há eventos mais antigos" e tem caminho de volta. Errar para o lado de
   * oferecer uma página a mais é melhor que errar para o lado de afirmar que o
   * histórico acabou quando não acabou.
   */
  const algumaFonteCheia =
    daTrilha.length === teto || daAssinatura.length === teto || dosPedidos.length === teto;

  return {
    eventos: pagina,
    temMais: eventos.length > TIMELINE_PAGINA || algumaFonteCheia,
    proximoCursor: ultimo ? { ocorridoEm: ultimo.ocorridoEm, id: ultimo.id } : null,
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * HISTÓRICO DE COBRANÇA DO CLIENTE — Sprint 14, D71-D74
 *
 * ⚠️ NÃO CONFUNDIR COM O BLOCO SEGUINTE. Este é o dinheiro do CLIENTE (com
 * `tenantId`, sob RLS, escrito pelo webhook); o de baixo é o caixa da EMPRESA
 * (sem `tenantId`, de propósito). A fronteira entre os dois é o que impede
 * receita digitada de se disfarçar de importada, e este sprint não a atravessa.
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Quantas movimentações a tela lê de uma vez.
 *
 * ⚠️ TETO DECLARADO, E A TELA DIZ QUANDO ELE CORTOU. A DIV9 registra o custo de
 * teto silencioso (a reconciliação de cupons some com dado antigo sem avisar), e
 * aqui o silêncio seria pior: cortar uma cobrança antiga faria o classificador
 * deixar de ver uma duplicata que existe. Quando corta, o painel diz.
 */
export const COBRANCAS_TETO = 100;

export interface HistoricoDeCobrancaDoCliente extends HistoricoDeCobranca {
  /** Quantas linhas existem ao todo — para a tela dizer o que ficou de fora. */
  total: number;
  /** `true` = o teto cortou; há movimentação mais antiga que não foi lida. */
  truncado: boolean;
  /**
   * Quando o registro de cobrança começou NESTA base (a data em que a migration
   * foi aplicada). `null` = não deu para saber.
   *
   * ⚠️ ISTO NÃO É ENFEITE, É A RESTRIÇÃO INEGOCIÁVEL Nº 3. Lista vazia sem esta
   * data responde "nunca foi cobrado" a uma pergunta em que isso é falso — e em
   * produção, no primeiro dia, TODA lista estará vazia por construção.
   */
  registroDesde: Date | null;
}

/**
 * O histórico de cobrança de UMA clínica, já classificado (D73/D74).
 *
 * A classificação (agrupar por fatura, achar duplicata, abater estorno) mora em
 * `@repo/contracts` e é função pura: é a regra que decide quando o painel manda
 * um humano DEVOLVER DINHEIRO, e regra dessa consequência precisa ser
 * exercitável sem banco, sem sessão e sem tela.
 *
 * Aqui só se lê e se normaliza — a frase em português é montada na TELA, como na
 * linha do tempo do sprint 10.
 */
export async function readTenantCharges(input: {
  tenantId: string;
}): Promise<HistoricoDeCobrancaDoCliente> {
  const { tenantId } = input;

  const [linhas, total, registroDesde] = await Promise.all([
    prisma.tenantCharge.findMany({
      where: { tenantId },
      // ⚠️ Pelo FATO (`occurredAt`), nunca pela gravação (`createdAt`). Webhook
      // atrasa por desenho, e cobrança recusada e recobrada é justamente o caso
      // mais provável de chegar fora de ordem: ordenar pela gravação poria o
      // fato de ontem no topo de hoje.
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      take: COBRANCAS_TETO,
    }),
    prisma.tenantCharge.count({ where: { tenantId } }),
    /*
     * A data vem do `_prisma_migrations` por um módulo estreito de `@repo/db` —
     * o painel não pode rodar SQL cru. Ler infraestrutura numa tela de produto é
     * um custo real; ele se paga porque a alternativa é escolher entre não dizer
     * a data (critério não cumprido) e cravar uma constante que é FALSA em
     * metade das bases — que foi exatamente o defeito do aviso equivalente do
     * sprint 10.
     *
     * ⚠️ E ELA FALHA SOZINHA — ACHADO DO GATE `testar-sistema:falhas` (15/08).
     *
     * Antes deste `catch`, uma falha aqui derrubava o histórico INTEIRO: a tela
     * dizia "não foi possível carregar" e o suporte ia ao Stripe por causa de
     * uma consulta ao CATÁLOGO do banco. Isso inverte a hierarquia — a frase de
     * rodapé é a parte dispensável; as cobranças são o produto.
     *
     * O grau de degradação certo já existia e faltava chegar até ele: o
     * componente sabe tratar `registroDesde: null` e diz, com todas as letras,
     * que não conseguiu determinar desde quando a base registra — e manda
     * conferir no Stripe antes de responder ao cliente.
     *
     * A degradação NÃO é silenciosa: sem o `capturarFalha`, a base inteira
     * passaria a dizer "não sei desde quando" e ninguém descobriria por quê.
     */
    chargeRegistryStart().catch(async (erro: unknown) => {
      await capturarFalha("[admin] início do registro de cobrança indisponível", erro, {
        tenantId,
      });
      return null;
    }),
  ]);

  const classificado = classificarCobrancas(
    linhas.map((l) => ({
      id: l.id,
      kind: l.kind,
      amountCents: l.amountCents,
      currency: l.currency,
      stripeInvoiceId: l.stripeInvoiceId,
      stripeChargeId: l.stripeChargeId,
      periodStart: l.periodStart,
      periodEnd: l.periodEnd,
      failureCode: l.failureCode,
      failureMessage: l.failureMessage,
      ocorridoEm: l.occurredAt,
    })),
  );

  return { ...classificado, total, truncado: total > linhas.length, registroDesde };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * FINANCEIRO DA ZYMA — Sprint 9, D68
 *
 * ⚠️ NÃO é o financeiro da clínica. Aquele é `FinanceTransaction` e irmãos, por
 * tenant e sob RLS, e o painel não toca. Aqui é o caixa da EMPRESA.
 * ═══════════════════════════════════════════════════════════════════════════ */

export interface ReceitaImportada {
  /** Faturas que viraram lançamento AGORA. */
  criados: number;
  /** Faturas que já tinham lançamento — o `externalRef` barrou. */
  jaExistiam: number;
  /** `false` = o teto de páginas cortou a varredura e há fatura antiga de fora. */
  varreduraCompleta: boolean;
}

/**
 * Importa as faturas pagas do Stripe como lançamentos de RECEITA.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A DUPLICATA É O ÚNICO ERRO QUE IMPORTA AQUI
 *
 * Esta função vai ser chamada de novo — por botão clicado duas vezes, por
 * sincronização repetida, por alguém conferindo se funcionou. Se a segunda
 * chamada recriasse os lançamentos, a receita dobraria num relatório que três
 * sócios usam para decidir repasse.
 *
 * Quem impede é o índice ÚNICO PARCIAL em `externalRef`, no banco — não a
 * checagem em memória, que perderia a corrida entre dois cliques simultâneos.
 * O `skipDuplicates` do `createMany` é a forma de aproveitá-lo sem transformar
 * o caminho normal em tratamento de exceção.
 *
 * ⚠️ AS DUAS DATAS VÊM DE LUGARES DIFERENTES, e é o ponto do sprint:
 * `cashDate` é quando o dinheiro entrou (`paid_at`), `competenceDate` é quando
 * o serviço foi prestado (o início do período da fatura). Numa anual elas ficam
 * a onze meses de distância.
 */
export async function importarReceitaDoStripe(input: {
  adminUserId: string;
  faturas: {
    id: string;
    amountPaidCents: number;
    currency: string;
    paidAt: Date;
    periodStart: Date;
  }[];
  varreduraCompleta: boolean;
  /** `test` ou `live` — a tela precisa dizer de onde veio o número. */
  modo: string;
}): Promise<ReceitaImportada> {
  const { adminUserId, faturas, varreduraCompleta, modo } = input;

  /*
   * Fatura de valor ZERO não vira lançamento. Elas existem (cupom de 100%,
   * ajuste, período de teste) e não são receita — poluiriam o relatório com
   * linhas que somam nada e que alguém teria de explicar toda vez.
   */
  const comValor = faturas.filter((f) => f.amountPaidCents > 0);

  /*
   * ⚠️ A GRAVAÇÃO E A TRILHA NA MESMA TRANSAÇÃO — invariante 8 do AGENTS.md.
   *
   * Esta função era a única das quatro escritas do financeiro sem transação:
   * `criarLancamento`, `estornarLancamento` e `registrarRepasse` já usavam, e
   * ela não. O defeito ficou INERTE enquanto a 9.2 era código morto, e acordou
   * no commit que ligou o botão — é o padrão de sempre: o conserto de uma
   * ausência expõe o que a ausência escondia.
   *
   * O desfecho sem ela é o pior possível num livro-caixa: o `createMany` entra,
   * a trilha explode, o `catch` da action devolve "Nenhum lançamento foi
   * criado" — e a receita ESTÁ lá, sem autor e sem registro de quem trouxe.
   * Quem clicar de novo vê "0 novos, N já estavam" e não tem como distinguir
   * isso de uma importação que funcionou. Achado pela rerodada do gate de
   * segurança (B173).
   */
  return prisma.$transaction(async (tx) => {
    const resultado = await tx.companyLedgerEntry.createMany({
      data: comValor.map((f) => ({
        kind: "RECEITA" as const,
        category: "ASSINATURA" as const,
        amountCents: f.amountPaidCents,
        currency: f.currency.toUpperCase(),
        competenceDate: f.periodStart,
        cashDate: f.paidAt,
        source: "STRIPE" as const,
        externalRef: f.id,
        stripeMode: modo,
        createdByAdminId: adminUserId,
      })),
      skipDuplicates: true,
    });

    // O `tx` é o segundo argumento — sem ele a trilha sairia pelo cliente de
    // fora e a transação não a cobriria, que é exatamente o defeito de origem.
    await recordAdminAudit(
      {
        adminUserId,
        action: "finance.revenue_imported",
        // Sem alvo: receita é da empresa, não de uma clínica.
        metadata: {
          criados: resultado.count,
          faturasLidas: faturas.length,
          semValor: faturas.length - comValor.length,
          varreduraCompleta,
          modo,
        },
      },
      tx,
    );

    return {
      criados: resultado.count,
      jaExistiam: comValor.length - resultado.count,
      varreduraCompleta,
    };
  });
}

/**
 * A data a partir da qual buscar faturas.
 *
 * O lançamento de CAIXA mais recente que veio do Stripe — e um dia para trás,
 * porque fatura paga perto da borda pode ter sido criada antes dela. Repetir
 * algumas faturas é gratuito (o `externalRef` barra); PERDER uma é receita que
 * some do relatório sem ninguém notar.
 *
 * Sem nenhum lançamento ainda, volta 90 dias — o suficiente para a primeira
 * importação trazer história sem varrer a conta inteira.
 */
export async function inicioDaBuscaDeFaturas(): Promise<Date> {
  const ultimo = await prisma.companyLedgerEntry.findFirst({
    where: { source: "STRIPE" },
    orderBy: { cashDate: "desc" },
    select: { cashDate: true },
  });
  const base = ultimo?.cashDate ?? new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  return new Date(base.getTime() - 24 * 60 * 60 * 1000);
}



/**
 * O custo estimado de UMA consulta com IA, no período pedido (Sprint 12).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A FONTE ÚNICA — TRÊS TELAS LIAM A MESMA COISA DE DOIS LUGARES
 *
 * O Início, o detalhe do cliente e a aba de custos mostram o mesmo número. Até
 * aqui, os dois primeiros liam `ADMIN_AVG_COST_CENTS_PER_CONSULT` direto, e o
 * terceiro lia a regra do banco. Bastava uma regra nova para as telas
 * discordarem entre si — e a discordância seria invisível: cada uma sozinha
 * pareceria certa.
 *
 * ⚠️ E ELA É POR PERÍODO. O custo de agosto é o custo VIGENTE em agosto, não o
 * de hoje: o relatório de um mês fechado precisa continuar dizendo o que dizia.
 * Uma função que devolvesse "o custo atual" reintroduziria exatamente a
 * reescrita silenciosa do passado que o versionamento existe para impedir.
 *
 * A variável de ambiente é o ÚLTIMO recurso, e só enquanto não houver regra: no
 * dia do deploy, sem ela, três telas passariam a dizer "indisponível" por causa
 * de uma mudança de lugar, não de uma decisão. Quem exibe é obrigado a dizer de
 * onde veio (`daEnv`), porque número sem origem visível é indistinguível de
 * número configurado.
 */
export interface CustoDeConsulta {
  centavos: number | null;
  daEnv: boolean;
}

export async function custoDeConsultaNoPeriodo(periodo: string): Promise<CustoDeConsulta> {
  /*
   * ⚠️ TRAZ A CADEIA INTEIRA DO MÊS, e não `take: 1` (B290).
   *
   * A versão anterior pedia `orderBy validFrom desc` + `take: 1` — e isso
   * PARECE certo até a D70 existir. Correção e corrigida dividem o mesmo
   * `validFrom` por construção, então o desempate entre elas passava a ser o
   * que o Postgres devolvesse: nada promete qual das duas vem primeiro.
   *
   * O desfecho medido: com agosto corrigido de 85¢ para 120¢, a tela de custos
   * (que percorre a cadeia) mostrava R$ 1,20 e o Início devolvia 85. Duas telas
   * do mesmo número discordando — exatamente o defeito que a "fonte única"
   * existe para não ter, e a mesma classe do selo duplo que o dono achou.
   *
   * ⚠️ E o conserto é REUSAR `regraVigenteEm`, não repetir a lógica. Foi
   * duplicar a resolução que produziu a divergência; uma segunda cópia da
   * correção produziria a terceira.
   */
  const doMes = await prisma.companyCostRule.findMany({
    where: { key: "IA_POR_CONSULTA", validFrom: { lte: periodo } },
    orderBy: { validFrom: "desc" },
    include: { faixas: { orderBy: { minQty: "asc" } } },
  });

  const vigente = regraVigenteEm(
    doMes.map((r) => ({
      id: r.id,
      validFrom: r.validFrom,
      corrigeId: r.corrigeId,
      faixas: r.faixas,
    })),
    periodo,
  );

  /*
   * A IA tem faixa única por contrato, mas a leitura não assume isso: pega a
   * faixa que cobre o volume 1, que é a primeira. Se um dia a API passar a
   * cobrar por volume, esta função continua certa sem ninguém lembrar dela.
   */
  const primeira = vigente?.faixas[0];
  if (primeira) return { centavos: primeira.unitCents, daEnv: false };

  return { centavos: getAvgCostCentsPerConsult(), daEnv: true };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * CUSTOS VARIÁVEIS DA ZYMA — Sprint 12
 *
 * ⚠️ O que estas funções substituem: `ADMIN_AVG_COST_CENTS_PER_CONSULT`, uma
 * variável de ambiente com 85 digitado à mão. Mudar exigia deploy e ninguém
 * sabia dizer quando mudou.
 * ═══════════════════════════════════════════════════════════════════════════ */

export interface RegraDeCustoNaTela {
  id: string;
  key: string;
  validFrom: string;
  note: string | null;
  createdAt: Date;
  /** `null` = regra original; preenchido = corrige a regra deste id (D70). */
  corrigeId: string | null;
  faixas: { minQty: number; maxQty: number | null; unitCents: number }[];
}

/**
 * TODAS as regras de custo, mais nova primeiro.
 *
 * ⚠️ Traz o HISTÓRICO inteiro, e não só a vigente. Um relatório de agosto
 * precisa da regra de agosto, e a tela precisa mostrar que o custo mudou em
 * novembro — as duas coisas morrem se a leitura devolver só a última.
 *
 * O volume é de dezenas de linhas por ano: paginar aqui seria complexidade sem
 * problema para resolver.
 */
/**
 * As regras, para uso INTERNO — sem trilha.
 *
 * ⚠️ A SEPARAÇÃO É O PONTO. `finance.costs_viewed` significa "alguém ABRIU a
 * tela dos custos", e a escrita também precisa ler as regras (para calcular
 * quais meses ela muda). Se as duas usassem a mesma função, salvar produziria
 * uma linha de "visualizou" que ninguém visualizou — e a trilha, que existe
 * para ser lida por humanos, passaria a ter eventos que não aconteceram.
 *
 * Ruído em trilha de auditoria não é inofensivo: ele treina quem lê a ignorá-la.
 */
/**
 * ⚠️ B245 — O TETO É POR CHAVE, E ESSA PARTE NÃO É DETALHE.
 *
 * A leitura era `findMany` SEM `take`, com `include` de todas as faixas, e o
 * resultado inteiro ia para o payload da tela como `historico`. O docblock
 * justificava com "o volume é de dezenas de linhas por ano" — verdade HOJE, e
 * exatamente a forma de teto silencioso que a classe do B143 registra: a tabela
 * é append-only sem `DELETE`, a escrita permite ~2.880 regras/dia por admin, e
 * o crescimento é monotônico.
 *
 * ☠️ UM `take` GLOBAL SERIA PIOR QUE NENHUM. A ordem é `validFrom desc`, e a
 * vigente de cada chave sai de `regraVigenteEm` sobre ESTA MESMA lista. Uma
 * chave movimentada empurraria a única regra (antiga) da outra chave para fora
 * do corte — e a tela mostraria "sem regra configurada" para um custo que ESTÁ
 * configurado, caindo na ponte da env. O corte tem que ser por chave.
 *
 * 60 por chave ≈ 5 anos de histórico mensal, e o que cai fora é sempre o mais
 * antigo — nunca a vigente, que por construção é a mais nova que não é futura.
 */
export const REGRAS_DE_CUSTO_TETO_POR_CHAVE = 60;

export async function regrasDeCustoParaCalculo(): Promise<RegraDeCustoNaTela[]> {
  const porChave = await Promise.all(
    CompanyCostKeySchema.options.map((key) =>
      prisma.companyCostRule.findMany({
        where: { key },
        orderBy: [{ validFrom: "desc" }, { createdAt: "desc" }],
        include: { faixas: { orderBy: { minQty: "asc" } } },
        take: REGRAS_DE_CUSTO_TETO_POR_CHAVE,
      }),
    ),
  );

  /* A ordem global do payload é a mesma de antes — a tela filtra por chave. */
  const linhas = porChave.flat().sort((a, b) => {
    if (a.validFrom !== b.validFrom) return a.validFrom < b.validFrom ? 1 : -1;
    return b.createdAt.getTime() - a.createdAt.getTime();
  });

  return linhas.map((r) => ({
    id: r.id,
    key: r.key,
    validFrom: r.validFrom,
    note: r.note,
    createdAt: r.createdAt,
    corrigeId: r.corrigeId,
    faixas: r.faixas.map((f) => ({
      minQty: f.minQty,
      maxQty: f.maxQty,
      unitCents: f.unitCents,
    })),
  }));
}

/**
 * As regras PARA A TELA — com a trilha que a abertura exige.
 *
 * ⚠️ A TRILHA VEM ANTES DA LEITURA, e é fail-closed de propósito: se o rastro
 * não entra, a leitura não acontece. Parece severo para uma consulta, e é o
 * mesmo desenho do `finance.viewed`, pelo mesmo motivo — o painel não tem
 * papéis, então a trilha é a ÚNICA mitigação contra agir no escuro. Uma tela
 * que serve a margem da empresa sem deixar rastro é onde essa ausência custa
 * mais caro (B240).
 */
export async function readRegrasDeCusto(adminUserId: string): Promise<RegraDeCustoNaTela[]> {
  await recordAdminAudit({ adminUserId, action: "finance.costs_viewed" });
  return regrasDeCustoParaCalculo();
}

/** O erro de "já existe regra desta chave para este mês". */
export class RegraDeCustoJaExisteError extends Error {
  constructor(key: string, validFrom: string) {
    super(`Já existe regra de ${key} valendo a partir de ${validFrom}.`);
    this.name = "RegraDeCustoJaExisteError";
  }
}

/**
 * A regra apontada por `corrigeId` JÁ FOI corrigida — recusado pelo banco.
 *
 * ⚠️ ESTE ERRO EXISTE PORQUE O `P2002` DEIXOU DE SER UM SÓ (B300).
 *
 * Até a migration `20260814050000` havia um único índice único alcançável nesta
 * transação, e mapear qualquer `P2002` para "já existe regra deste mês"
 * acertava por falta de alternativa. Agora há dois, e os dois são alcançáveis
 * por corrida entre dois admins:
 *
 *   `(key, validFrom) WHERE corrigeId IS NULL`   → duas ORIGINAIS no mesmo mês
 *   `(corrigeId) WHERE corrigeId IS NOT NULL`    → duas CORREÇÕES da mesma regra
 *
 * Os dois pedem providências opostas de quem lê: no primeiro, a regra do mês já
 * existe e o caminho é corrigi-la; no segundo, ela já foi corrigida e o caminho
 * é corrigir a CORREÇÃO. Uma mensagem só para os dois mandaria metade das
 * pessoas para o lugar errado — que é exatamente o que o B294 acabou de
 * consertar no texto anterior.
 *
 * A separação é por `meta.target`, e não por ordem de tentativa: o Prisma diz
 * QUAL índice falhou, e adivinhar seria reintroduzir o problema por outro
 * caminho.
 */
export class RegraDeCustoJaCorrigidaError extends Error {
  constructor() {
    super("Esta regra já foi corrigida.");
    this.name = "RegraDeCustoJaCorrigidaError";
  }
}

/** O nome do índice que garante "uma correção por regra" (B300). */
const INDICE_CORRECAO_UNICA = "CompanyCostRule_corrigeId_key";

/**
 * Grava uma regra de custo — a regra, as faixas e a trilha, ou nada.
 *
 * ⚠️ TRÊS ESCRITAS NUMA TRANSAÇÃO SÓ, e cada uma sozinha seria um estrago
 * diferente: regra sem faixa é um custo sem preço (o relatório para de sair);
 * faixa sem regra é linha órfã; e regra sem trilha é mudança de dinheiro sem
 * autor, num painel que três sócios leem. É a invariante 8 do AGENTS.md, e a
 * importação de receita já mostrou o que acontece quando ela é esquecida.
 *
 * ⚠️ QUEM IMPEDE A DUPLICATA É O BANCO. O índice único `(key, validFrom)` é
 * que decide, não uma pré-checagem: entre o `findFirst` e o `create` cabem dois
 * admins salvando ao mesmo tempo, e o desfecho seria duas regras para o mesmo
 * mês — ambiguidade sobre qual preço o relatório usa.
 */
export async function salvarRegraDeCusto(input: {
  adminUserId: string;
  key: string;
  validFrom: string;
  faixas: { minQty: number; maxQty: number | null; unitCents: number }[];
  note?: string;
  /** A regra que esta CORRIGE (D70). Ausente = regra nova. */
  corrigeId?: string;
  /** Os meses que mudam de valor — vão para a trilha, não só para a tela. */
  mesesAfetados?: string[];
}): Promise<{ id: string }> {
  const { adminUserId, key, validFrom, faixas, note, corrigeId, mesesAfetados } = input;

  try {
    return await prisma.$transaction(async (tx) => {
      const regra = await tx.companyCostRule.create({
        data: {
          key: key as never,
          validFrom,
          note: note ?? null,
          corrigeId: corrigeId ?? null,
          createdByAdminId: adminUserId,
        },
      });

      await tx.companyCostTier.createMany({
        data: faixas.map((f) => ({
          ruleId: regra.id,
          minQty: f.minQty,
          maxQty: f.maxQty,
          unitCents: f.unitCents,
        })),
      });

      await recordAdminAudit(
        {
          adminUserId,
          action: "finance.cost_rule_set",
          // Sem alvo: custo é da empresa, não de uma clínica.
          metadata: {
            key,
            validFrom,
            faixas: faixas.length,
            // Os preços vão para a trilha: "por que o custo subiu 40%?" é a
            // pergunta que ela precisa responder sem o banco atual na mão.
            precos: faixas.map((f) => f.unitCents),
            /*
             * ⚠️ A TRILHA GRAVA O QUE MUDOU, e não só o que foi escrito (D70).
             *
             * "Corrigiu a regra de agosto" e "criou regra a partir de agosto"
             * produzem linhas quase idênticas — e pedem reações opostas de quem
             * lê. E a lista de meses afetados é a única prova, meses depois, de
             * que alguém foi avisado antes de substituir o que já valia.
             */
            corrigeId: corrigeId ?? null,
            mesesAfetados: mesesAfetados ?? [],
          },
        },
        tx,
      );

      return { id: regra.id };
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      /*
       * ⚠️ QUAL DOS DOIS ÚNICOS FALHOU — e a pergunta passou a existir (B300).
       *
       * O `meta.target` do Prisma carrega o nome do índice. Adivinhar por
       * "tinha `corrigeId`?" pareceria equivalente e não é: uma correção
       * também pode colidir no PRIMEIRO índice se alguém forjar `corrigeId`
       * nulo no meio da corrida, e aí a mensagem mentiria de novo.
       *
       * O `target` vem como string ou array conforme o conector; normalizo os
       * dois em vez de escolher um e torcer.
       */
      const alvo = (error.meta as { target?: unknown } | undefined)?.target;
      const nomes = Array.isArray(alvo) ? alvo.map(String) : [String(alvo ?? "")];
      if (nomes.some((n) => n.includes(INDICE_CORRECAO_UNICA))) {
        throw new RegraDeCustoJaCorrigidaError();
      }
      throw new RegraDeCustoJaExisteError(key, validFrom);
    }
    throw error;
  }
}

/**
 * Quanto se GASTOU com recarga de IA num período — a metade medida do custo.
 *
 * ⚠️ POR COMPETÊNCIA, e não por caixa. A pergunta é "quanto custou a consulta
 * DESTE mês", e a consulta deste mês queima o crédito atribuído a este mês. Uma
 * recarga paga em agosto e consumida em setembro pertence a setembro nesta
 * conta — é o mesmo regime do DRE, e usar o caixa aqui produziria um custo por
 * consulta altíssimo no mês da compra e zero no mês do uso.
 *
 * Estornado fica de fora: dinheiro que voltou não foi gasto.
 */
export async function gastoDeIaNoPeriodo(input: {
  de: Date;
  ate: Date;
}): Promise<number> {
  const soma = await prisma.companyLedgerEntry.aggregate({
    where: {
      kind: "CUSTO",
      category: "IA_RECARGA",
      voidedAt: null,
      competenceDate: { gte: input.de, lt: input.ate },
    },
    _sum: { amountCents: true },
  });
  return soma._sum.amountCents ?? 0;
}

/* ── 9.3 — lançar, estornar, e o consumo que NÃO é despesa ────────────── */

/**
 * Cria um lançamento manual no livro-caixa da empresa.
 *
 * A transação existe para o mesmo motivo de sempre: ou o lançamento E a trilha
 * entram, ou nenhum dos dois. Lançamento sem trilha num livro que três sócios
 * leem é dinheiro que apareceu sem autor.
 */
export async function criarLancamento(input: {
  adminUserId: string;
  kind: "RECEITA" | "CUSTO";
  category: string;
  amountCents: number;
  description?: string;
  supplier?: string;
  competenceDate: Date;
  cashDate: Date;
}): Promise<{ id: string }> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.companyLedgerEntry.create({
      data: {
        kind: input.kind,
        category: input.category as never,
        amountCents: input.amountCents,
        description: input.description ?? null,
        supplier: input.supplier ?? null,
        competenceDate: input.competenceDate,
        cashDate: input.cashDate,
        source: "MANUAL",
        createdByAdminId: input.adminUserId,
      },
      select: { id: true },
    });

    await recordAdminAudit(
      {
        adminUserId: input.adminUserId,
        action: "finance.entry_created",
        // Sem `targetTenantId`: é dinheiro da EMPRESA. Se um dia aparecer uma
        // linha de finanças com alvo de clínica, alguma coisa se misturou.
        metadata: {
          entryId: row.id,
          kind: input.kind,
          category: input.category,
          amountCents: input.amountCents,
          // A descrição NÃO vai para a trilha: ela é texto livre, e a
          // `AdminAuditLog` é append-only. O valor, a categoria e o id bastam
          // para reconstruir o que foi lançado; o motivo vive no próprio
          // lançamento, onde PODE ser corrigido por estorno.
        },
      },
      tx,
    );

    return row;
  });
}

/** O lançamento já estava estornado — segundo clique, ou dois admins juntos. */
export class LancamentoJaEstornadoError extends Error {
  constructor(entryId: string) {
    super(`Lançamento ${entryId} já estava estornado.`);
    this.name = "LancamentoJaEstornadoError";
  }
}

/**
 * Estorna um lançamento. NÃO apaga.
 *
 * ⚠️ O `updateMany` com `voidedAt: null` no `where` é compare-and-swap, não
 * preciosismo: dois cliques ou dois admins produziriam dois estornos do mesmo
 * lançamento, e a trilha registraria duas vezes um fato que aconteceu uma. O
 * segundo não casa linha e vira erro de negócio.
 *
 * Só duas colunas mudam, e o GRANT do painel só permite essas duas — o muro
 * está no banco, não na boa vontade desta função.
 */
export async function estornarLancamento(input: {
  adminUserId: string;
  entryId: string;
  voidReason: string;
}): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const reivindicado = await tx.companyLedgerEntry.updateMany({
      where: { id: input.entryId, voidedAt: null },
      data: { voidedAt: new Date(), voidReason: input.voidReason },
    });
    if (reivindicado.count === 0) throw new LancamentoJaEstornadoError(input.entryId);

    await recordAdminAudit(
      {
        adminUserId: input.adminUserId,
        action: "finance.entry_voided",
        metadata: { entryId: input.entryId },
      },
      tx,
    );
  });
}

/** Registra um repasse já feito. Registro, nunca cálculo (D68). */
export async function registrarRepasse(input: {
  adminUserId: string;
  partner: string;
  amountCents: number;
  paidAt: Date;
  note?: string;
}): Promise<{ id: string }> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.partnerPayout.create({
      data: {
        partner: input.partner,
        amountCents: input.amountCents,
        paidAt: input.paidAt,
        note: input.note ?? null,
        createdByAdminId: input.adminUserId,
      },
      select: { id: true },
    });
    await recordAdminAudit(
      {
        adminUserId: input.adminUserId,
        action: "finance.payout_recorded",
        metadata: { payoutId: row.id, amountCents: input.amountCents },
      },
      tx,
    );
    return row;
  });
}

/**
 * Quanto de IA foi CONSUMIDO num período, somando todas as clínicas.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ISTO NÃO É DESPESA, E A DISTINÇÃO É DECISÃO DO DONO (13/08/2026).
 *
 * O dinheiro saiu quando a RECARGA foi paga, e ela já está lançada como
 * `IA_RECARGA`. Este número é queima de estoque pré-pago: serve para ver quanto
 * do crédito comprado já foi embora, e para prever a próxima recarga.
 *
 * Somar os dois no DRE contaria a mesma despesa duas vezes — e é a "otimização"
 * mais provável de alguém tentar, porque parece que falta custo de IA no
 * relatório quando o mês não teve recarga.
 *
 * ⚠️ ARQUITETURA, registrado sem ação: `AiUsageEvent` indexa `(tenantId,
 * period)`, e esta query filtra só por `period` — ela varre. Com 22 clínicas e
 * poucos eventos é irrelevante. Gatilho para acrescentar `@@index([period])`:
 * a tabela passar da casa das dezenas de milhares de linhas, ou esta leitura
 * aparecer em perfil de lentidão.
 */
export async function consumoDeIaNoPeriodo(periodo: string): Promise<number> {
  const soma = await prisma.aiUsageEvent.aggregate({
    where: { period: periodo, kind: AI_CONSULTS_KIND },
    _sum: { quantity: true },
  });
  return soma._sum.quantity ?? 0;
}

/**
 * Os lançamentos que alcançam um período — por QUALQUER uma das duas datas.
 *
 * ⚠️ O `OR` não é folga: um lançamento cuja competência é setembro e cujo caixa
 * é agosto pertence aos DOIS meses, em relatórios diferentes. Filtrar por uma
 * data só traria metade do que o mês precisa, e a metade que falta é justamente
 * a que o modelo de duas datas existe para não perder.
 *
 * A montagem (somar, separar por categoria, descontar estorno) é aritmética
 * PURA e vive em `@repo/contracts` — testável sem banco, que é onde erro de
 * relatório não produz sintoma nenhum.
 */
export interface LancamentoNaTela extends LancamentoParaRelatorio {
  id: string;
  description: string | null;
  supplier: string | null;
  source: string;
  voidReason: string | null;
  stripeMode: string | null;
}

export async function readLancamentosDoPeriodo(input: {
  adminUserId: string;
  de: Date;
  ate: Date;
}): Promise<LancamentoNaTela[]> {
  await recordAdminAudit({
    adminUserId: input.adminUserId,
    action: "finance.viewed",
    metadata: { de: input.de.toISOString(), ate: input.ate.toISOString() },
  });

  const linhas = await prisma.companyLedgerEntry.findMany({
    where: {
      OR: [
        { competenceDate: { gte: input.de, lt: input.ate } },
        { cashDate: { gte: input.de, lt: input.ate } },
      ],
    },
    /*
     * ⚠️ A LISTA VEM COM `id` E `description`, e não é excesso.
     *
     * O acceptance criterion do 9.3 é literal: "três recargas de IA no mesmo mês
     * aparecem como TRÊS lançamentos com motivo e data — nunca somadas". O
     * agregado por categoria responde "quanto gastamos com IA"; só a lista
     * responde "por que recarregamos três vezes", que é o que o dono pediu em
     * 07/08. E é dela que sai o estorno, que precisa do `id`.
     */
    select: {
      id: true,
      kind: true,
      category: true,
      amountCents: true,
      currency: true,
      description: true,
      supplier: true,
      source: true,
      competenceDate: true,
      cashDate: true,
      voidedAt: true,
      voidReason: true,
      stripeMode: true,
    },
    // Mais recente primeiro pelo CAIXA: quem abre o mês quer ver o que saiu por
    // último, e é a data que a pessoa lembra (a do extrato, não a do consumo).
    orderBy: { cashDate: "desc" },
  });
  return linhas as LancamentoNaTela[];
}

/** Os repasses já registrados num período. Registro, nunca cálculo (D68). */
export async function readRepassesDoPeriodo(input: {
  de: Date;
  ate: Date;
}): Promise<{ id: string; partner: string; amountCents: number; paidAt: Date; note: string | null }[]> {
  return prisma.partnerPayout.findMany({
    where: { paidAt: { gte: input.de, lt: input.ate } },
    orderBy: { paidAt: "desc" },
    select: { id: true, partner: true, amountCents: true, paidAt: true, note: true },
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
 * SPRINT 13 — CAPITAL DE GIRO
 *
 * O Financeiro sabia o que entra e o que sai, e não sabia QUANTO TEM NO BANCO.
 * Sem integração bancária, esse número vem de alguém olhando o extrato — e é a
 * única coisa nesta tela que não é medida. Tudo o que se deriva dele é tão
 * fresco quanto a data em que ele foi observado.
 * ═══════════════════════════════════════════════════════════════════════════ */

/** A observação de saldo mais recente. `null` quando ninguém informou ainda. */
export interface SaldoInformado {
  amountCents: number;
  observedAt: Date;
  metaMeses: number;
  note: string | null;
  createdAt: Date;
}

/**
 * O saldo mais recente — por `observedAt`, com `createdAt` desempatando.
 *
 * ⚠️ A ORDEM DOS DOIS CAMPOS É O DESENHO. Duas observações do MESMO dia
 * significam que alguém corrigiu a primeira; a segunda ganha, e a primeira fica
 * no banco. Ordenar só por `observedAt` deixaria o desempate para o Postgres —
 * o buraco exato do B290, e aqui ele escolheria entre dois saldos.
 *
 * ⚠️ SEM TRILHA PRÓPRIA, e é deliberado: esta leitura só acontece dentro de
 * `getPainelFinanceiro`, cuja abertura já grava `finance.viewed` de forma
 * fail-closed. Uma segunda linha por abertura da mesma tela seria ruído — e a
 * lição do `readRegrasDeCusto`/`regrasDeCustoParaCalculo` é que trilha inflada
 * é trilha que ninguém lê. Se um dia isto ganhar chamador FORA daquela tela, a
 * ação de leitura própria passa a ser obrigatória (invariante 8).
 */
export async function readSaldoMaisRecente(): Promise<SaldoInformado | null> {
  const linha = await prisma.companyCashBalance.findFirst({
    orderBy: [{ observedAt: "desc" }, { createdAt: "desc" }],
    select: {
      amountCents: true,
      observedAt: true,
      metaMeses: true,
      note: true,
      createdAt: true,
    },
  });
  return linha ?? null;
}

/**
 * O custo de CAIXA de cada um dos últimos `meses` meses FECHADOS.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ TRÊS DECISÕES MORAM AQUI, E AS TRÊS ERRAM PARA O MESMO LADO
 *
 * A pergunta é "quantos meses o saldo aguenta", e a resposta autoriza (ou não)
 * tirar dinheiro da empresa. Por isso as três escolhas erram na direção que
 * faz CONFERIR, nunca na que faz gastar:
 *
 * 1. **Regime de CAIXA, não de competência.** O que esvazia a conta bancária é
 *    dinheiro saindo, não despesa reconhecida. Uma compra parcelada pesa no mês
 *    em que a parcela sai. Competência responde "quanto custou o mês"; caixa
 *    responde "quanto o mês tirou do banco", e é esta a pergunta.
 *
 * 2. **O mês CORRENTE fica de fora.** Ele está pela metade: incluí-lo baixaria
 *    a média e inflaria a folga — dizer "aguento 9 meses" no dia 3 porque só
 *    houve três dias de despesa. Mesmo erro que o dono já barrou para mês
 *    zerado, por outro caminho.
 *
 * 3. **Mês com custo ZERO sai da média** — mas isso não é decidido aqui, e sim
 *    em `custoMedioMensal` (`@repo/contracts`), junto com a contagem de quantos
 *    meses sobraram. A separação é de propósito: esta função MEDE, e a
 *    aritmética que decide o que entra na média é testável sem banco.
 *
 * Devolve um valor por mês, do mais antigo ao mais recente — inclusive os
 * zeros, porque quem decide o que fazer com eles é quem calcula a média.
 */
export async function custoMensalDeCaixa(meses: number): Promise<number[]> {
  /*
   * `recentPeriods(meses + 1)` traz do mais antigo ao mais recente TERMINANDO
   * no mês corrente; o `slice(0, -1)` derruba o corrente (decisão 2 acima).
   */
  const periodos = recentPeriods(meses + 1).slice(0, -1);
  if (periodos.length === 0) return [];

  const inicio = saoPauloMonthStartUtc(periodos[0]!);
  const fim = saoPauloMonthStartUtc(currentPeriodSaoPaulo());

  const linhas = await prisma.companyLedgerEntry.findMany({
    where: {
      kind: "CUSTO",
      voidedAt: null,
      cashDate: { gte: inicio, lt: fim },
    },
    select: { amountCents: true, cashDate: true },
  });

  /* Balde por período, na ordem dos `periodos` — mês sem linha fica em zero. */
  const porPeriodo = new Map(periodos.map((p) => [p, 0]));
  for (const l of linhas) {
    const p = saoPauloPeriodOf(l.cashDate);
    const atual = porPeriodo.get(p);
    if (atual !== undefined) porPeriodo.set(p, atual + l.amountCents);
  }
  return periodos.map((p) => porPeriodo.get(p) ?? 0);
}

/**
 * Grava uma observação de saldo — a linha e a trilha, ou nenhuma das duas.
 *
 * ⚠️ APPEND-ONLY: não existe `update` nem `delete` aqui, e o GRANT do
 * `zyma_admin` é `SELECT, INSERT`. Informar de novo cria linha nova; a anterior
 * fica. Editar apagaria a série, e é a série que responde a pergunta por trás
 * de "quanto tenho" — se o caixa cresce ou mingua.
 */
export async function informarSaldo(input: {
  adminUserId: string;
  amountCents: number;
  observedAt: Date;
  metaMeses: number;
  note?: string;
}): Promise<{ id: string }> {
  const { adminUserId, amountCents, observedAt, metaMeses, note } = input;

  return prisma.$transaction(async (tx) => {
    const linha = await tx.companyCashBalance.create({
      data: {
        amountCents,
        observedAt,
        metaMeses,
        note: note ?? null,
        createdByAdminId: adminUserId,
      },
    });

    await recordAdminAudit(
      {
        adminUserId,
        action: "finance.cash_balance_reported",
        // Sem alvo: caixa é da empresa, não de uma clínica.
        metadata: {
          amountCents,
          /*
           * ⚠️ `observedAt` NA TRILHA, separado do `createdAt` que a própria
           * linha de auditoria carimba. Ler "informou R$ 40.000 em 14/08" sem
           * saber que o extrato era de 02/08 é ler um número mais fresco do que
           * ele é — e a trilha existe justamente para reconstituir a decisão
           * meses depois.
           */
          observedAt: observedAt.toISOString(),
          metaMeses,
        },
      },
      tx,
    );

    return { id: linha.id };
  });
}

/**
 * Os `stripeSubId` das suspensões ABERTAS — o lado B da reconciliação da B83.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE "ABERTA" SIGNIFICA AQUI, E POR QUE NÃO É O MESMO QUE "EXISTE"
 *
 * Uma `TenantSuspension` com `reactivatedAt` preenchido é uma suspensão que JÁ
 * TERMINOU: a clínica voltou, e a cobrança dela deveria ter sido retomada. Se o
 * Stripe ainda mostra `pause_collection` nessa assinatura, isso **também é um
 * órfão** — o inverso do que a B83 nomeia, e igualmente invisível. Por isso o
 * conjunto tem só as ABERTAS: cruzar contra todas as linhas esconderia a
 * reativação que não chegou ao Stripe.
 *
 * ⚠️ `stripeSubId` é NULÁVEL na tabela, e o nulo é legítimo: clínica em
 * onboarding ou `INCOMPLETE` não tem cobrança para pausar, e a suspensão dela é
 * gravada assim mesmo (está escrito na action). Linha sem id não entra no
 * conjunto — ela não pode casar com assinatura nenhuma, e deixá-la entrar como
 * `null` faria um `has(null)` acidental esconder órfão de verdade.
 *
 * ⚠️ Leitura do PAINEL, sem `withTenant`: a pergunta é cross-tenant por
 * natureza ("existe alguma clínica nesse estado?"), e é exatamente o tipo de
 * leitura que o `zyma_admin` existe para fazer.
 */
export async function readOpenSuspensionSubIds(): Promise<Set<string>> {
  const linhas = await prisma.tenantSuspension.findMany({
    where: { reactivatedAt: null, stripeSubId: { not: null } },
    select: { stripeSubId: true },
  });

  const ids = new Set<string>();
  for (const linha of linhas) {
    if (linha.stripeSubId) ids.add(linha.stripeSubId);
  }
  return ids;
}

/**
 * De `stripeCustomerId` para a clínica — para a tela de reconciliação poder
 * dizer QUEM está pausado, em vez de mostrar um `sub_...` que não significa
 * nada para quem lê.
 *
 * ⚠️ Devolve o que ACHAR. Uma assinatura pausada cujo cliente não casa com
 * nenhuma `Organization` é um achado por si só — cliente do Stripe sem clínica
 * nossa —, e sumir com ele por não ter nome seria perder justamente o caso mais
 * estranho. Quem chama trata a ausência.
 */
export async function readOrganizationsByStripeCustomer(
  stripeCustomerIds: readonly string[],
): Promise<Map<string, { tenantId: string; nome: string; slug: string }>> {
  const ids = [...new Set(stripeCustomerIds.filter((id) => id.length > 0))];
  if (ids.length === 0) return new Map();

  /*
   * ⚠️ DUAS consultas, e não um `include`: `Subscription` NÃO tem relação com a
   * organização no schema — tem só `tenantId`, solto. `tenant: { select }` nem
   * compila, e isso é um bom lembrete de que o vínculo aqui é por convenção e
   * não por chave estrangeira.
   */
  const assinaturas = await prisma.subscription.findMany({
    where: { stripeCustomerId: { in: ids } },
    select: { stripeCustomerId: true, tenantId: true },
  });
  if (assinaturas.length === 0) return new Map();

  const orgs = await prisma.organization.findMany({
    where: { id: { in: [...new Set(assinaturas.map((a) => a.tenantId))] } },
    select: { id: true, name: true, slug: true },
  });
  const porId = new Map(orgs.map((o) => [o.id, o]));

  const mapa = new Map<string, { tenantId: string; nome: string; slug: string }>();
  for (const assinatura of assinaturas) {
    const org = porId.get(assinatura.tenantId);
    if (!assinatura.stripeCustomerId || !org) continue;
    mapa.set(assinatura.stripeCustomerId, {
      tenantId: org.id,
      nome: org.name,
      slug: org.slug,
    });
  }
  return mapa;
}

/* ── Custo MEDIDO de IA (SPEC-ASSISTENTE-IA sprint 7, D110/D111/D153) ──── */

/**
 * ☠️ ANTES DE MEXER EM QUALQUER COISA AQUI: EXISTEM DOIS "MEDIDO", E OS DOIS
 * ESTÃO CERTOS.
 *
 * Este bloco é um deles. O outro mora a 200 linhas daqui, no
 * `gastoDeIaNoPeriodo`, e as duas aritméticas são diferentes de propósito:
 *
 *   · `gastoDeIaNoPeriodo`  — soma `CompanyLedgerEntry` de categoria
 *     `IA_RECARGA`. É **medido pela RECARGA**: o que a Zyma efetivamente PAGOU
 *     ao provedor no período, conferido contra a FATURA. Alimenta
 *     `/financeiro/custos` (sprint 12 do admin).
 *   · o bloco abaixo — soma `AiCallUsage.costMicros`. É **medido POR CHAMADA**:
 *     tokens × preço vigente, carimbado no instante da chamada (D110).
 *     Alimenta `/financeiro/ia`, a ficha do cliente e a lista.
 *
 * ⛔ ELES NÃO BATEM, E NÃO DEVEM BATER. A recarga é caixa (compra-se crédito
 * antes de gastar); a chamada é competência. E há uma terceira razão, que é a
 * que mais engana: **`AiCallUsage` cobre só o LLM.** O Deepgram (ASR do scribe)
 * segue sem medição nenhuma — então a soma por chamada é **PISO, não total**.
 *
 * ⛔ NUNCA rotule os dois com a mesma palavra na tela. "Medido" sozinho, em duas
 * telas, com dois números que discordam, é como nasce o bug de número errado que
 * não tem número errado — ninguém consegue nem formular o defeito. Os rótulos
 * são "medido por chamada" e "medido pela recarga", e eles dizem a FONTE.
 */

/**
 * ⚠️ AGREGADO, NUNCA A LINHA — e isto é alvo nomeado do `verificar-seguranca`
 * deste sprint.
 *
 * A D153 trocou a view por `groupBy` direto na TABELA de chamadas, e o que se
 * herda junto é a responsabilidade que a view dava de graça: `ai_monthly_spend`
 * é um objeto ESTREITO, que não tem como devolver `refId` nem que alguém peça.
 * Aqui a tabela inteira está ao alcance.
 *
 * `refId` é o id do rascunho, do registro importado ou da mensagem do
 * assistente — é a chave que liga a linha de custo a um ATO CLÍNICO de uma
 * clínica específica. O painel não tem nada que fazer com ela: a pergunta que
 * ele responde é "quanto", por tipo, por modelo e por clínica.
 *
 * ⛔ Por isso NENHUM `by` deste bloco inclui `refId`, e nenhuma consulta daqui é
 * `findMany` sobre `AiCallUsage`. `groupBy` devolve as chaves agrupadas e os
 * agregados, e mais nada — a estreiteza volta a ser estrutural em vez de
 * disciplinar.
 */
const SOMA_DE_CONSUMO = {
  costMicros: true,
  inputTokens: true,
  outputTokens: true,
  cacheWriteTokens: true,
  cacheReadTokens: true,
  thinkingTokens: true,
} as const;

/** O que uma linha de `groupBy` devolve, no recorte acima. */
interface SomaCrua {
  _count: { _all: number };
  _sum: {
    costMicros: number | null;
    inputTokens: number | null;
    outputTokens: number | null;
    cacheWriteTokens: number | null;
    cacheReadTokens: number | null;
    thinkingTokens: number | null;
  };
}

/** Monta a quebra da tela a partir da linha crua e da contagem de sem-preço. */
function quebraDe(chave: string, linha: SomaCrua, semPreco: number): QuebraDeConsumo {
  return {
    chave,
    chamadas: linha._count._all,
    chamadasSemPreco: semPreco,
    custoMicros: linha._sum.costMicros ?? 0,
    inputTokens: linha._sum.inputTokens ?? 0,
    outputTokens: linha._sum.outputTokens ?? 0,
    cacheWriteTokens: linha._sum.cacheWriteTokens ?? 0,
    cacheReadTokens: linha._sum.cacheReadTokens ?? 0,
    thinkingTokens: linha._sum.thinkingTokens ?? 0,
  };
}

/** A quebra vazia — zero em tudo, para quem não tem linha nenhuma no período. */
function quebraVazia(chave: string): QuebraDeConsumo {
  return {
    chave,
    chamadas: 0,
    chamadasSemPreco: 0,
    custoMicros: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    thinkingTokens: 0,
  };
}

/** Soma quebras numa só — o total da tela, sem uma sexta ida ao banco. */
function somarQuebras(chave: string, linhas: readonly QuebraDeConsumo[]): QuebraDeConsumo {
  return linhas.reduce<QuebraDeConsumo>(
    (acc, l) => ({
      chave,
      chamadas: acc.chamadas + l.chamadas,
      chamadasSemPreco: acc.chamadasSemPreco + l.chamadasSemPreco,
      custoMicros: acc.custoMicros + l.custoMicros,
      inputTokens: acc.inputTokens + l.inputTokens,
      outputTokens: acc.outputTokens + l.outputTokens,
      cacheWriteTokens: acc.cacheWriteTokens + l.cacheWriteTokens,
      cacheReadTokens: acc.cacheReadTokens + l.cacheReadTokens,
      thinkingTokens: acc.thinkingTokens + l.thinkingTokens,
    }),
    quebraVazia(chave),
  );
}

/** O que a aba `/financeiro/ia` mostra de um período. */
export interface PainelDeIa {
  periodo: string;
  /**
   * ⚠️ O TOTAL É A SOMA DE **TUDO**, inclusive de linha sem clínica.
   *
   * "Quanto a Zyma gastou no mês" e "quanto cada clínica consumiu" são o MESMO
   * dinheiro olhado por dois recortes — toda chamada de IA do produto é feita em
   * nome de alguma clínica, e quem paga o provedor por todas elas é a Zyma. Não
   * há separação entre "gasto da Zyma" e "gasto das clínicas"; há ATRIBUIÇÃO, e
   * é ela que permite ver qual clínica puxa o custo.
   */
  total: QuebraDeConsumo;
  /** scribe · ai_import · assistant · whatsapp_intent. */
  porKind: QuebraDeConsumo[];
  /** 'anthropic · claude-…' — a chave junta provider e model, que é como a linha se lê. */
  porModelo: QuebraDeConsumo[];
}

/**
 * O consumo medido do período, quebrado por tipo de chamada e por modelo.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE `groupBy` E NÃO UMA VIEW (D153, decidida em 23/08/2026)
 *
 * A view `ai_monthly_spend` que já existe agrupa **só por `period`** — devolve
 * `total_micros` e `chamadas`, e nada mais. Não tem `kind`, não tem `model` e
 * não tem `tenantId`; as três telas deste sprint precisam dos três. Ela continua
 * existindo e continua servindo ao que foi feita: o gate de teto do runtime.
 *
 * ☠️ E a RAZÃO que criou aquela view NÃO se aplica aqui — é o que mais engana.
 * Ela nasceu porque o runtime da clínica (`zyma_app`) é NOBYPASSRLS e não
 * conseguia somar cross-tenant; a própria migration diz que conceder BYPASSRLS
 * ao runtime "resolveria em uma linha e abriria o consumo de toda a base". **O
 * painel já tem BYPASSRLS.** Copiar o desenho por semelhança seria decidir por
 * inércia — o modo de falha que a D145 nomeou.
 *
 * ☠️ O ÍNDICE DESTA TELA JÁ EXISTE E FOI CRIADO PARA ELA, no sprint 2:
 * `AiCallUsage_period_kind_idx`, com o comentário *"a leitura do painel da
 * Zyma"* escrito na migration `20260820130000_ai_usage`. Alguém previu esta
 * consulta antes de ela existir.
 *
 * ⚠️ `model` NÃO está indexado: agrupar por `(period, provider, model)` filtra
 * pelo índice e agrupa em memória. Irrelevante na faixa dimensionada (50–150 mil
 * linhas/mês com 50 clínicas de perfil misto) e é o GATILHO DE REABERTURA
 * escrito na D153 — se a tela ficar lenta, virar view é refactor local, e este
 * `groupBy` fica como referência do número certo.
 *
 * ⚠️ QUATRO consultas e não duas: as de `priceRuleId: null` existem porque
 * `costMicros` de uma chamada sem preço é **0**, e 0 somado é indistinguível de
 * "não gastou". A contagem separada é o que deixa a tela dizer "indisponível"
 * em vez de "R$ 0,00" (AC-7.1.2). Sem ela o painel mentiria com cara de número.
 */
export async function readPainelDeIa(input: {
  adminUserId: string;
  periodo: string;
}): Promise<PainelDeIa> {
  /*
   * A auditoria ANTES da leitura, e fora de qualquer `try`: sem auditoria, sem
   * dado (invariante 8, AC-7.1.7). Esta é a leitura que atravessa TODAS as
   * clínicas — se alguma tinha de deixar rastro, é ela.
   */
  await recordAdminAudit({
    adminUserId: input.adminUserId,
    action: "ai_spend.viewed",
    // Sem `targetTenantId`: a leitura é cross-tenant por natureza. Se um dia
    // aparecer alvo aqui, alguma coisa se misturou.
    metadata: { period: input.periodo, alvo: "painel" },
  });

  const where = { period: input.periodo };
  const [porKind, semPrecoPorKind, porModelo, semPrecoPorModelo] = await Promise.all([
    prisma.aiCallUsage.groupBy({
      by: ["kind"],
      where,
      _count: { _all: true },
      _sum: SOMA_DE_CONSUMO,
    }),
    prisma.aiCallUsage.groupBy({
      by: ["kind"],
      where: { ...where, priceRuleId: null },
      _count: { _all: true },
    }),
    prisma.aiCallUsage.groupBy({
      by: ["provider", "model"],
      where,
      _count: { _all: true },
      _sum: SOMA_DE_CONSUMO,
    }),
    prisma.aiCallUsage.groupBy({
      by: ["provider", "model"],
      where: { ...where, priceRuleId: null },
      _count: { _all: true },
    }),
  ]);

  const semPrecoKind = new Map(semPrecoPorKind.map((l) => [l.kind, l._count._all]));
  /*
   * ⚠️ A CHAVE DO MAPA USA `\0` COMO SEPARADOR, e a da TELA usa " · ". Não é
   * inconsistência de estilo.
   *
   * `model` é campo LIVRE — o id vem do fornecedor e nada no schema o impede de
   * conter espaço, ponto ou hífen. Com um separador que pode aparecer no dado,
   * dois pares diferentes de (provider, model) colidiriam numa chave só, e o
   * contador de "sem preço" iria para a linha errada em SILÊNCIO: a tela diria
   * "indisponível" sobre um modelo que tem preço e "ok" sobre um que não tem.
   * `\0` não aparece em identificador de modelo nenhum.
   */
  const chaveDoModelo = (provider: string, model: string) => `${provider}\0${model}`;
  const semPrecoModelo = new Map(
    semPrecoPorModelo.map((l) => [chaveDoModelo(l.provider, l.model), l._count._all]),
  );

  const quebrasPorKind = porKind
    .map((l) => quebraDe(l.kind, l, semPrecoKind.get(l.kind) ?? 0))
    .sort((a, b) => b.custoMicros - a.custoMicros || a.chave.localeCompare(b.chave));

  const quebrasPorModelo = porModelo
    .map((l) =>
      quebraDe(
        `${l.provider} · ${l.model}`,
        l,
        semPrecoModelo.get(chaveDoModelo(l.provider, l.model)) ?? 0,
      ),
    )
    .sort((a, b) => b.custoMicros - a.custoMicros || a.chave.localeCompare(b.chave));

  /*
   * O total sai da quebra por `kind`, e não da por modelo. As duas dão o mesmo
   * número — é a mesma tabela agrupada de dois jeitos —, e escolher a de
   * vocabulário FECHADO (`kind` acompanha o do `UsageCounter`) é o que evita um
   * total que se mexe porque um modelo novo apareceu com nome estranho.
   */
  return {
    periodo: input.periodo,
    total: somarQuebras("total", quebrasPorKind),
    porKind: quebrasPorKind,
    porModelo: quebrasPorModelo,
  };
}

/**
 * O consumo medido POR CLÍNICA no período — a atribuição (features 7.2 e 7.3).
 *
 * ☠️ ESTA SOMA É **POR CLÍNICA**, E ELA DEIXA DE FORA A LINHA DE `tenantId`
 * NULO — de propósito, e o dia em que isso importar não vai avisar.
 *
 * `tenantId` é nulável em `AiCallUsage` como lugar RESERVADO: existe para o dia
 * em que a Zyma fizer uma chamada que não é de nenhuma clínica (o assistente
 * sobre a própria empresa, por exemplo). **Hoje não há nenhuma** — o docblock do
 * campo diz isso com todas as letras, e é por isso que o `readPainelDeIa` pode
 * somar TUDO sem se preocupar.
 *
 * ⚠️ No dia em que existir a primeira, esta soma vai ignorá-la em SILÊNCIO
 * (`NULL = 'x'` nunca é TRUE) e o total por clínica deixará de bater com o total
 * geral. Não é defeito desta função: é a pergunta que ela responde. Quem for
 * investigar "por que os dois totais discordam" começa por este parágrafo.
 */
export async function consumoDeIaPorTenant(
  periodo: string,
): Promise<Map<string, QuebraDeConsumo>> {
  const [porTenant, semPreco] = await Promise.all([
    prisma.aiCallUsage.groupBy({
      by: ["tenantId"],
      where: { period: periodo, tenantId: { not: null } },
      _count: { _all: true },
      _sum: SOMA_DE_CONSUMO,
    }),
    prisma.aiCallUsage.groupBy({
      by: ["tenantId"],
      where: { period: periodo, tenantId: { not: null }, priceRuleId: null },
      _count: { _all: true },
    }),
  ]);

  const semPrecoPorTenant = new Map(semPreco.map((l) => [l.tenantId ?? "", l._count._all]));

  const mapa = new Map<string, QuebraDeConsumo>();
  for (const linha of porTenant) {
    // O `where` já barrou o nulo; a guarda existe para o TIPO, que continua
    // nulável, e some junto no dia em que o campo deixar de ser opcional.
    if (!linha.tenantId) continue;
    mapa.set(
      linha.tenantId,
      quebraDe(linha.tenantId, linha, semPrecoPorTenant.get(linha.tenantId) ?? 0),
    );
  }
  return mapa;
}

/**
 * O consumo medido de UMA clínica no período — o "Medido" da ficha (AC-7.2.1).
 *
 * ⚠️ SEM auditoria própria: a página da ficha já gravou `client.viewed` ao
 * abrir, e uma linha por bloco da mesma tela afogaria a trilha. É a mesma
 * decisão registrada no `readEntitlements`, e a razão pela qual `ai_spend.viewed`
 * existe só para a leitura cross-tenant.
 *
 * ⚠️ Devolve a quebra ZERADA para clínica sem chamada, e quem distingue "zero" de
 * "não houve" é o `chamadas`, não o `custoMicros` — os dois são 0 nos dois casos.
 * É a distinção do `estadoDoCusto`, e ela existe porque "R$ 0,00" e "sem medição
 * no período" são respostas a perguntas diferentes (AC-7.2.3).
 */
export async function consumoDeIaDoTenant(
  tenantId: string,
  periodo: string,
): Promise<QuebraDeConsumo> {
  const porTenant = await consumoDeIaPorTenant(periodo);
  return porTenant.get(tenantId) ?? quebraVazia(tenantId);
}

/** Uma linha da tabela de preços, como a tela a lê. */
export interface PrecoDeIaNaTela {
  id: string;
  provider: string;
  model: string;
  inputMicrosPerMTok: number;
  outputMicrosPerMTok: number;
  cacheWriteMicrosPerMTok: number;
  cacheReadMicrosPerMTok: number;
  /** `null` quando o preço foi informado direto em real. */
  usdToBrl: number | null;
  usdToBrlDate: Date | null;
  /** 'ptax' = buscada no Banco Central · 'manual' = digitada. A diferença é a auditabilidade. */
  usdToBrlSource: UsdToBrlSource | null;
  effectiveFrom: Date;
  createdByAdminId: string;
  createdAt: Date;
}

/**
 * O histórico de preços, do mais novo para o mais velho dentro de cada modelo.
 *
 * ⚠️ HISTÓRICO, e não "o preço atual". A tabela é versionada por
 * `effectiveFrom` e a tela mostra todas as vigências (AC-7.1.3) — é isso que
 * permite conferir por que a chamada de julho custou o que custou. Filtrar aqui
 * pelo que vige hoje esconderia exatamente a informação que a D111 existe para
 * preservar.
 *
 * ⚠️ `Decimal` → `number` acontece AQUI, na leitura, e não no contrato: o
 * `AiModelPriceSchema` fala em número porque a tela e a aritmética falam. A
 * fonte (PTAX) tem 4 casas e a coluna é `Decimal(12,6)`, então o `Number()` não
 * perde nada que a fonte tivesse — e a coluna tem 6 casas em vez do default de
 * 30 justamente para não convidar a acreditar em precisão que a fonte não tem.
 */
export async function readPrecosDeIa(adminUserId: string): Promise<PrecoDeIaNaTela[]> {
  await recordAdminAudit({
    adminUserId,
    action: "ai_spend.viewed",
    metadata: { alvo: "precos" },
  });

  const linhas = await prisma.aiModelPrice.findMany({
    select: {
      id: true,
      provider: true,
      model: true,
      inputMicrosPerMTok: true,
      outputMicrosPerMTok: true,
      cacheWriteMicrosPerMTok: true,
      cacheReadMicrosPerMTok: true,
      usdToBrl: true,
      usdToBrlDate: true,
      usdToBrlSource: true,
      effectiveFrom: true,
      createdByAdminId: true,
      createdAt: true,
    },
    orderBy: [{ provider: "asc" }, { model: "asc" }, { effectiveFrom: "desc" }],
  });

  return linhas.map((l) => ({
    ...l,
    usdToBrl: l.usdToBrl === null ? null : Number(l.usdToBrl),
    usdToBrlSource: (l.usdToBrlSource as UsdToBrlSource | null) ?? null,
  }));
}

/** Já existe preço deste par de provedor/modelo com esta MESMA vigência. */
export class PrecoDeIaJaExisteError extends Error {
  constructor(provider: string, model: string, effectiveFrom: Date) {
    const dia = effectiveFrom.toISOString().slice(0, 10);
    super(`Já existe preço de ${provider}/${model} valendo a partir de ${dia}.`);
    this.name = "PrecoDeIaJaExisteError";
  }
}

/**
 * Acrescenta um preço. **NÃO edita e não apaga** — não existe função para isso
 * neste arquivo, e a ausência é o desenho (AC-7.1.3).
 *
 * ☠️ O BANCO IMPÕE A MESMA COISA, E OS DOIS LADOS EXISTEM DE PROPÓSITO. O
 * `zyma_admin` tem `SELECT, INSERT` em `AiModelPrice` e nem `UPDATE` nem
 * `DELETE` (`prisma/sql/grant-admin-write.sql:404`, com a razão escrita ao lado
 * do grant). ⚠️ Não escreva "a garantia é do GRANT": ela é das duas coisas.
 * Confiar só na primeira produziu o B291 e o B243.
 *
 * ⚠️ O `@@unique([provider, model, effectiveFrom])` não é conveniência: dois
 * preços com a MESMA vigência tornariam o custo do mês dependente da ordem em
 * que o banco devolveu as linhas — o mesmo número mudando entre dois refreshes,
 * sem nada ter mudado. O `P2002` vira erro de negócio em vez de 500.
 */
export async function criarPrecoDeIa(input: {
  adminUserId: string;
  provider: string;
  model: string;
  inputMicrosPerMTok: number;
  outputMicrosPerMTok: number;
  cacheWriteMicrosPerMTok: number;
  cacheReadMicrosPerMTok: number;
  effectiveFrom: Date;
  cotacao: CotacaoDoPreco | null;
}): Promise<{ id: string }> {
  try {
    return await prisma.$transaction(async (tx) => {
      const row = await tx.aiModelPrice.create({
        data: {
          provider: input.provider,
          model: input.model,
          inputMicrosPerMTok: input.inputMicrosPerMTok,
          outputMicrosPerMTok: input.outputMicrosPerMTok,
          cacheWriteMicrosPerMTok: input.cacheWriteMicrosPerMTok,
          cacheReadMicrosPerMTok: input.cacheReadMicrosPerMTok,
          usdToBrl: input.cotacao?.valor ?? null,
          usdToBrlDate: input.cotacao?.data ?? null,
          usdToBrlSource: input.cotacao?.origem ?? null,
          effectiveFrom: input.effectiveFrom,
          createdByAdminId: input.adminUserId,
        },
        select: { id: true },
      });

      await recordAdminAudit(
        {
          adminUserId: input.adminUserId,
          action: "ai_price.created",
          // Sem `targetTenantId`: preço é custo da EMPRESA, não de clínica.
          metadata: {
            priceId: row.id,
            provider: input.provider,
            model: input.model,
            effectiveFrom: input.effectiveFrom.toISOString(),
            // A ORIGEM da cotação vai para a trilha porque é ela que torna o
            // número auditável (AC-7.1.6): uma cotação buscada e uma digitada
            // são a mesma linha sem este campo.
            cotacaoOrigem: input.cotacao?.origem ?? null,
          },
        },
        tx,
      );

      return row;
    });
  } catch (erro) {
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") {
      throw new PrecoDeIaJaExisteError(input.provider, input.model, input.effectiveFrom);
    }
    throw erro;
  }
}

/**
 * A FRANQUIA DE MENSAGENS DO ASSISTENTE, POR CLÍNICA (feature 7.3, D112).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTA FUNÇÃO NÃO FALA DE CUSTO, E A COLUNA QUE ELA ALIMENTA TAMBÉM NÃO
 *
 * É a leitura mais fácil de errar deste sprint, porque a coluna se chama
 * "IA (mês)" numa tela cujo assunto é dinheiro. O `AC-7.3.2` é explícito: a
 * célula mostra **usadas / limite** (`"412 / 500"`), e o `AC-7.3.3` fala em
 * "bateu o TETO" — os dois são a franquia da **D112**
 * (`ai_assistant_messages_per_month`), não a soma de `AiCallUsage.costMicros`.
 *
 * ⚠️ E a razão não é arbitrária: um numerador de CUSTO não tem denominador. "R$
 * 4,12 / 500" não quer dizer nada. O que torna a coluna acionável é saber se a
 * clínica está confortável ou raspando o teto — que é a decisão que a D112 pede
 * para calibrar.
 *
 * ⚠️ DIVERGÊNCIA REGISTRADA: o `page_structure` da 7.3 lista como fonte de dado
 * "agregação de AiCallUsage por tenant no mês". Os acceptance criteria mandam
 * (é o que o `evaluator` roda), e eles pedem a franquia. O consumo medido por
 * chamada continua alimentando `/financeiro/ia` e a ficha do cliente (7.2), que
 * é onde a pergunta é sobre dinheiro.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ QUATRO CONSULTAS PARA A LISTA INTEIRA, e não quatro por linha.
 *
 * Cinquenta clínicas dariam duzentas idas ao banco para responder a mesma
 * pergunta com recortes diferentes. É a mesma disciplina do `contarLeituras` dos
 * avisos e do `carregarSegmentos` — e o `readEntitlements`, que resolve UMA
 * clínica, continua existindo para a ficha, onde a pergunta é de uma só.
 *
 * ⚠️ A RESOLUÇÃO REPETE A PRECEDÊNCIA DO `readEntitlements` (override > plano >
 * ausente), e isso é duplicação com risco: no dia em que a precedência mudar num
 * lugar e não no outro, a lista e a ficha vão discordar sobre a MESMA clínica —
 * sem nada acender. ⛔ Quem mexer numa mexe na outra. (Unificar as duas é
 * refactor legítimo e maior que este sprint: a versão de uma clínica resolve as
 * 14 chaves e esta resolve uma só.)
 */
export interface FranquiaDoAssistente {
  /** Mensagens do assistente consumidas no período. */
  usadas: number;
  /**
   * O teto. `null` = plano SEM teto (ilimitado) — não "desconhecido".
   *
   * ⚠️ A diferença entre `null` e `0` é toda a informação: `0` é clínica sem
   * assinatura resolvida (o fail-closed do resolvedor), e ali quem fala é o gate
   * de assinatura, não a coluna de consumo.
   */
  limite: number | null;
  /** `true` quando o teto veio de uma exceção por tenant, não do plano. */
  porExcecao: boolean;
}

export async function franquiaDeAssistentePorTenant(
  periodo: string,
): Promise<Map<string, FranquiaDoAssistente>> {
  const CHAVE: EntitlementKey = "ai_assistant_messages_per_month";

  const [contadores, assinaturas, doPlano, excecoes] = await Promise.all([
    prisma.usageCounter.findMany({
      where: { kind: AI_ASSISTANT_USAGE_KIND, period: periodo },
      select: { tenantId: true, count: true },
    }),
    prisma.subscription.findMany({ select: { tenantId: true, plan: true } }),
    prisma.planEntitlement.findMany({
      where: { key: CHAVE },
      select: { plan: true, value: true },
    }),
    prisma.tenantEntitlementOverride.findMany({
      where: { key: CHAVE },
      select: { tenantId: true, value: true },
    }),
  ]);

  const usadasPorTenant = new Map(contadores.map((c) => [c.tenantId, c.count]));
  const planoPorTenant = new Map(assinaturas.map((a) => [a.tenantId, a.plan as PlanId | null]));
  const limitePorPlano = new Map(doPlano.map((p) => [p.plan, decodeEntitlementValue(p.value)]));
  const excecaoPorTenant = new Map(
    excecoes.map((e) => [e.tenantId, decodeEntitlementValue(e.value)] as const),
  );

  /*
   * O universo de chaves é a UNIÃO de quem consumiu e quem tem assinatura — não
   * só quem consumiu. Uma clínica com teto e consumo zero precisa aparecer na
   * lista para o "—" da célula significar "não usou" em vez de "não sei".
   */
  const tenants = new Set<string>([...usadasPorTenant.keys(), ...planoPorTenant.keys()]);

  const mapa = new Map<string, FranquiaDoAssistente>();
  for (const tenantId of tenants) {
    const excecao = excecaoPorTenant.get(tenantId);
    const plano = planoPorTenant.get(tenantId) ?? null;
    const doCatalogo = plano ? limitePorPlano.get(plano) : undefined;

    /*
     * ⚠️ A EXCEÇÃO VENCE, E O `undefined` NÃO É EXCEÇÃO. `decodeEntitlementValue`
     * devolve `undefined` para JSON quebrado — tratar isso como "exceção com
     * valor nulo" faria uma linha corrompida no banco virar teto zero, e a
     * clínica apareceria raspando um teto que ninguém definiu.
     */
    const bruto = excecao !== undefined ? excecao : (doCatalogo ?? undefined);
    const limite =
      bruto === undefined
        ? 0
        : bruto === "unlimited"
          ? null
          : bruto === null
            ? 0
            : bruto;

    mapa.set(tenantId, {
      usadas: usadasPorTenant.get(tenantId) ?? 0,
      limite,
      porExcecao: excecao !== undefined,
    });
  }
  return mapa;
}

/* ═══════════════════════════════════════════════════════════════════════════
 * CONSUMO DE ASSINATURAS ICP-BRASIL (SPEC-ICP-CERTILLION, sprint 5, feature 5.2)
 *
 * A PRIMEIRA leitura de `SignatureAttempt` pelo painel. O que se conta é o ATO
 * COBRADO (INV-4, aprovada pelo dono em 30/08/2026): linha com `transactionId`
 * no período, no fuso da clínica — NUNCA por status. O sprint 4 mediu o porquê:
 * linha com `transactionId` PAGOU, inclusive com `status: ERRO` (B453/M15);
 * `BAIXADA` ≠ "guardado" (B465); e a órfã da D84 foi cobrada — a fatura da
 * Certillion a traz, então ela CONTA aqui (decisão de produto, notas do sprint
 * 5). Contar por status divergiria da fatura, e número de dinheiro divergente
 * da fatura é o defeito que esta tela existe para evitar (INV-2).
 *
 * ⚠️ A JANELA É A MESMA DO GATE `podeAssinar` E DA VIEW GLOBAL: mês do fuso da
 * clínica (`America/Sao_Paulo`) sobre `createdAt`, com as duas bordas vindas de
 * `saoPauloMonthStartUtc` (que delega ao banco de fusos — D77 proíbe offset à
 * mão). Mesma coluna, mesma conversão: o número do painel e o número que recusa
 * assinatura não podem brigar.
 *
 * ⚠️ `SignatureAttempt` tem RLS e o painel a lê MESMO ASSIM porque o
 * `zyma_admin` é BYPASSRLS (grant-admin-write.sql) — em dev o papel é o owner.
 * A tabela NÃO tem campo clínico (identificadores, hash, status, bytes), e é
 * assim que tem de continuar: quem quiser guardar conteúdo está criando outra
 * tabela, não ampliando esta (mesma nota estrutural do `aiCallUsage`).
 *
 * ⚠️ DUAS leituras independentes, cada uma com a própria auditoria, DE
 * PROPÓSITO: o AC-5.2.3 exige que a falha de um widget não derrube os demais, e
 * a independência aqui é o que torna isso estrutural em vez de teatral. O custo
 * é uma linha de trilha a mais por visita — o mesmo preço que `/financeiro/ia`
 * já paga com `alvo` distinto.
 * ═══════════════════════════════════════════════════════════════════════════ */

/** A janela `[início do mês, início do mês seguinte)` de um AAAA-MM, em UTC. */
function janelaDoPeriodo(periodo: string): { gte: Date; lt: Date } {
  return {
    gte: saoPauloMonthStartUtc(periodo),
    lt: saoPauloMonthStartUtc(nextPeriod(periodo)),
  };
}

/** O `where` do ato cobrado — a INV-4 escrita uma vez, usada pelas duas leituras. */
function whereAtoCobrado(periodo: string) {
  return {
    transactionId: { not: null },
    createdAt: janelaDoPeriodo(periodo),
  } as const;
}

/** Os KPIs da página de consumo — contagem e transferência do período. */
export interface KpisDeAssinaturas {
  periodo: string;
  /** Atos cobrados no período (linhas com `transactionId`, INV-4). */
  assinaturas: number;
  /**
   * Soma de `bytesSent + bytesReceived` das linhas cobradas. ⚠️ PISO quando
   * `linhasSemMedicao > 0`: linha sem medição soma zero, e zero somado é
   * indistinguível de "não transferiu" — é a mesma classe do custo sem preço
   * do painel de IA, e a tela precisa dizer "piso" em vez de fingir total.
   */
  bytesTransferidos: number;
  /** Linhas cobradas em que a transferência não foi (toda) medida. */
  linhasSemMedicao: number;
}

/**
 * Os KPIs do consumo de assinaturas no período (AC-5.2.1/AC-5.2.4).
 *
 * As duas consultas rodam numa transação: um snapshot consistente é o que faz
 * "a contagem exibida é a soma do banco no instante da exibição" (INV-2) ser
 * literalmente verdade — contagem e soma de bytes saem do mesmo instante.
 */
export async function readKpisDeAssinaturas(input: {
  adminUserId: string;
  periodo: string;
}): Promise<KpisDeAssinaturas> {
  // Auditoria ANTES da leitura, fora de qualquer try: sem auditoria, sem dado.
  // É leitura cross-tenant (BYPASSRLS) — se alguma deixa rastro, é ela.
  await recordAdminAudit({
    adminUserId: input.adminUserId,
    action: "signature_consumption.viewed",
    metadata: { period: input.periodo, alvo: "kpis" },
  });

  const where = whereAtoCobrado(input.periodo);
  const [agregado, semMedicao] = await prisma.$transaction([
    prisma.signatureAttempt.aggregate({
      where,
      _count: { _all: true },
      _sum: { bytesSent: true, bytesReceived: true },
    }),
    /*
     * `OR` e não `AND`: linha com SÓ uma das pontas medida também deixa a soma
     * incompleta (faltou a outra ponta), então também é "sem medição completa".
     */
    prisma.signatureAttempt.count({
      where: { ...where, OR: [{ bytesSent: null }, { bytesReceived: null }] },
    }),
  ]);

  return {
    periodo: input.periodo,
    assinaturas: agregado._count._all,
    bytesTransferidos: (agregado._sum.bytesSent ?? 0) + (agregado._sum.bytesReceived ?? 0),
    linhasSemMedicao: semMedicao,
  };
}

/** Uma linha do detalhe por tenant da página de consumo. */
export interface ConsumoDeAssinaturasDoTenant {
  tenantId: string;
  /** Nome da organização — o `tenantId` cru quando ela não existir mais. */
  nome: string;
  plano: PlanId | null;
  /** Atos cobrados do tenant no período (INV-4). */
  assinaturas: number;
  /**
   * O teto VIGENTE HOJE (override > plano > fail-closed 0; `null` =
   * "unlimited"). ⚠️ Vigente hoje, não no período exibido: teto é configuração
   * sem histórico, e a tela diz isso quando o período não é o corrente.
   */
  teto: number | null;
  /** `true` quando o teto veio de exceção por tenant (D46), não do plano. */
  porExcecao: boolean;
}

/**
 * O consumo por tenant no período, com o teto vigente de cada um
 * (AC-5.2.4/AC-5.2.7).
 *
 * ⚠️ SÓ TENANTS COM CONSUMO NO PERÍODO: tenant sem ato cobrado não tem linha —
 * o estado vazio da tabela fala por ele, e "aproximar-se do teto" exige
 * consumo. (O universo-união da `franquiaDeAssistentePorTenant` serve à lista
 * de clientes, onde "—" precisa distinguir "não usou" de "não sei"; aqui a
 * pergunta é "quem está consumindo a credencial".)
 *
 * ⚠️ A RESOLUÇÃO DO TETO REPETE A PRECEDÊNCIA de `readEntitlements` e
 * `franquiaDeAssistentePorTenant` (override > plano > fail-closed), TERCEIRA
 * instância da duplicação que aquela função já declara com "⛔ quem mexer numa
 * mexe na outra" — agora são três. O refactor que unifica continua legítimo e
 * continua maior que um sprint.
 */
export async function readConsumoDeAssinaturasPorTenant(input: {
  adminUserId: string;
  periodo: string;
}): Promise<ConsumoDeAssinaturasDoTenant[]> {
  const CHAVE: EntitlementKey = "max_signatures_per_month";

  await recordAdminAudit({
    adminUserId: input.adminUserId,
    action: "signature_consumption.viewed",
    metadata: { period: input.periodo, alvo: "por-tenant" },
  });

  const porTenant = await prisma.signatureAttempt.groupBy({
    by: ["tenantId"],
    where: whereAtoCobrado(input.periodo),
    _count: { _all: true },
  });
  if (porTenant.length === 0) return [];

  const ids = porTenant.map((l) => l.tenantId);
  const [organizacoes, assinaturasDePlano, doPlano, excecoes] = await Promise.all([
    prisma.organization.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    }),
    prisma.subscription.findMany({
      where: { tenantId: { in: ids } },
      select: { tenantId: true, plan: true },
    }),
    prisma.planEntitlement.findMany({
      where: { key: CHAVE },
      select: { plan: true, value: true },
    }),
    prisma.tenantEntitlementOverride.findMany({
      where: { key: CHAVE, tenantId: { in: ids } },
      select: { tenantId: true, value: true },
    }),
  ]);

  const nomePorTenant = new Map(organizacoes.map((o) => [o.id, o.name]));
  const planoPorTenant = new Map(
    assinaturasDePlano.map((a) => [a.tenantId, a.plan as PlanId | null]),
  );
  const limitePorPlano = new Map(doPlano.map((p) => [p.plan, decodeEntitlementValue(p.value)]));
  const excecaoPorTenant = new Map(
    excecoes.map((e) => [e.tenantId, decodeEntitlementValue(e.value)] as const),
  );

  const linhas = porTenant.map((linha): ConsumoDeAssinaturasDoTenant => {
    const excecao = excecaoPorTenant.get(linha.tenantId);
    const plano = planoPorTenant.get(linha.tenantId) ?? null;
    const doCatalogo = plano ? limitePorPlano.get(plano) : undefined;

    // A exceção vence, e `undefined` NÃO é exceção (JSON quebrado no banco não
    // vira teto zero) — mesma guarda, mesma razão da franquia do assistente.
    const bruto = excecao !== undefined ? excecao : (doCatalogo ?? undefined);
    const teto =
      bruto === undefined
        ? 0
        : bruto === "unlimited"
          ? null
          : bruto === null
            ? 0
            : bruto;

    return {
      tenantId: linha.tenantId,
      nome: nomePorTenant.get(linha.tenantId) ?? linha.tenantId,
      plano,
      assinaturas: linha._count._all,
      teto,
      porExcecao: excecao !== undefined,
    };
  });

  // Maior consumidor primeiro — é quem a credencial sente; empate por nome.
  return linhas.sort(
    (a, b) => b.assinaturas - a.assinaturas || a.nome.localeCompare(b.nome, "pt-BR"),
  );
}
