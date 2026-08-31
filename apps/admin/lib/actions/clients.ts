"use server";

import {
  GetClientDetailSchema,
  GetEstimatedApiCostSchema,
  ListClientsSchema,
  type QuebraDeConsumo,
  type TenantSuspensionView,
} from "@repo/contracts";
import { requireAdminContext } from "@/lib/admin-context";
import { recordAdminAudit } from "@/lib/admin-audit";
import { rateLimit, ADMIN_CLIENT_READ_LIMIT, ADMIN_RATE_LIMIT_MSG } from "@/lib/rate-limit";
import { capturarFalha } from "@/lib/observability";
import { currentPeriodSaoPaulo } from "@/lib/period";
import {
  consumoDeIaDoTenant,
  franquiaDeAssistentePorTenant,
  readActiveSuspension,
  readActiveSuspensionsFor,
  readClientTimeline,
  readEntitlements,
  readTenantCharges,
  readOrganizationDetail,
  readOrganizations,
  custoDeConsultaNoPeriodo,
  readUsageCounter,
  readUsageForCostEstimate,
  type EntitlementsResult,
  type FranquiaDoAssistente,
  type HistoricoDeCobrancaDoCliente,
  type OrganizationDetail,
  type ReadOrganizationsResult,
  type TimelineCursor,
  type TimelinePagina,
  type UsageCounterSummary,
} from "@/lib/business-data-access";

/**
 * Server Actions de leitura de cliente do Admin (US2/US3, Features 4.1 e 4.3).
 *
 * A camada de ação é fina de propósito: `requireAdminContext()` resolve a
 * identidade (e redireciona para /login sem sessão/2FA — 401-equivalente),
 * o Zod valida a borda (400-equivalente) e a leitura vai TODA por
 * `business-data-access.ts` (D5). Este arquivo NUNCA importa `@repo/db` nem toca
 * `prisma.` — o guard `check-admin-access.mjs` falha o lint se tocar. A trilha
 * de auditoria (US4) já é gravada dentro de cada `read*` antes de devolver dado.
 *
 * ⚠️ `requireAdminContext()` fica FORA de qualquer `try/catch`: ele sinaliza a
 * ausência de sessão com `redirect()`, que é uma exceção de controle do Next —
 * engoli-la num catch transformaria "sem sessão" em "erro interno".
 */

/**
 * Resultado tipado no padrão do repo (`{ ok, data } | { ok, error }`), com um
 * `code` a mais para a UI distinguir os casos que a SPEC separa: validação de
 * forma (400), inexistente (404), valor fora da faixa plausível (422) e falha
 * interna (500). Sem o `code`, a tela não teria como mostrar "registro não
 * existe mais" em vez de um erro genérico.
 *
 * `unprocessable` (422) é usado a partir do Sprint 5 (`setEntitlementOverride`):
 * o payload tem a forma certa (passou o Zod), mas o valor é implausível — as
 * actions deste arquivo (só leitura) nunca o retornam, e a folga no union não as
 * afeta.
 *
 * `bad_gateway` (502) entra no Sprint 6 (`updatePlanPricing`): falha ao criar o
 * Price no Stripe (rede/credencial), com o banco INTOCADO. É distinto de
 * `internal` (500) de propósito — a UI precisa dizer "o Stripe falhou, nada foi
 * alterado" em vez de um erro genérico. Só as actions de plano o retornam.
 */
export type AdminActionErrorCode =
  | "validation"
  | "not_found"
  | "unprocessable"
  | "bad_gateway"
  /**
   * 429 — teto de chamadas por admin (Sprint 3). Distinto de `internal` de
   * propósito: nada falhou e nada se perdeu, é só para esperar. A UI precisa
   * dizer isso em vez de "erro interno", que faria a pessoa achar que a
   * resposta sumiu e reenviar — piorando exatamente o que o teto limita.
   */
  | "rate_limit"
  /**
   * 409 — o recurso já existe do lado de lá (Sprint 4, `createCoupon`).
   *
   * Distinto de `validation` (400) e de `unprocessable` (422), e a diferença é
   * o que a pessoa precisa FAZER:
   *
   *   - `validation` .... o payload está malformado. Conserte o campo.
   *   - `unprocessable` . o payload está bem formado e o VALOR é implausível
   *                       (prazo no passado). Troque o valor.
   *   - `conflict` ...... o payload está perfeito e o mundo é que já tem isto.
   *                       Nada a consertar no formulário — o código de cupom
   *                       está em uso, e a saída é outro código ou desativar o
   *                       que existe.
   *
   * Achatar os três em `validation` faria a tela pedir "corrija os dados" para
   * um formulário que não tem nada errado. E aqui o estado conflitante mora no
   * STRIPE, não no nosso banco (D51): não há linha local para a tela mostrar,
   * então a mensagem é a única explicação que a pessoa recebe.
   */
  | "conflict"
  | "internal";

export type AdminActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: AdminActionErrorCode; error: string };

/* ── Tipos de dado devolvidos (re-exportados para as telas consumirem) ────── */

export type { OrganizationListItem, FranquiaDoAssistente } from "@/lib/business-data-access";
export type ListClientsData = ReadOrganizationsResult & {
  /**
   * Os `tenantId` suspensos AGORA, dentre os itens desta página (Sprint 8).
   *
   * Conjunto e não campo por linha: `readOrganizations` é leitura compartilhada
   * e não deve carregar noção de suspensão; a lista cruza os dois na
   * apresentação. Uma query só para a página inteira — por linha seria o N+1
   * clássico numa tela que já pagina.
   */
  suspensos: string[];
  /**
   * A franquia do assistente das clínicas DESTA página (sprint 7, D112).
   *
   * ☠️ É FRANQUIA DE MENSAGENS, NÃO CUSTO — a leitura mais fácil de errar deste
   * sprint, porque a coluna se chama "IA (mês)" numa tela cujo assunto é
   * dinheiro. O `AC-7.3.2` pede "usadas / limite" (`"412 / 500"`), e um
   * numerador de custo não tem denominador. O custo medido por chamada vive em
   * `/financeiro/ia` e na ficha do cliente.
   *
   * Registro e não `Map`: `Map` não atravessa a fronteira de serialização do
   * RSC — chegaria vazio no componente, sem erro nenhum.
   */
  franquia: Record<string, FranquiaDoAssistente>;
};

/**
 * Detalhe combinado: organização + assinatura + histórico + assentos (de
 * `readOrganizationDetail`) somados ao uso do período e aos entitlements
 * resolvidos. `usage` distingue "sem registro" (`aiConsultsCount: null`) de
 * "uso zero".
 */
export type ClientDetailData = OrganizationDetail & {
  usage: UsageCounterSummary;
  /**
   * O consumo MEDIDO POR CHAMADA do mês corrente (sprint 7, D116).
   *
   * ☠️ NÃO CONFUNDIR COM O "MEDIDO" DE `/financeiro/custos`, que é outra
   * aritmética e também está certa: lá é recarga ÷ consultas (conferência
   * contra a FATURA), aqui é a soma de `AiCallUsage.costMicros` (ATRIBUIÇÃO por
   * cliente). A tela é obrigada a rotular os dois pela FONTE.
   *
   * ⚠️ Vem SEMPRE preenchido, zerado quando não houve chamada — e quem
   * distingue "zero" de "não houve" é `chamadas`, nunca `custoMicros`, que é 0
   * nos dois casos.
   */
  medido: QuebraDeConsumo;
  entitlements: EntitlementsResult;
  /**
   * A suspensão ABERTA desta clínica, ou `null` (Sprint 8, D61-D66).
   *
   * Vem junto do detalhe, e não de uma leitura própria da tela, porque o estado
   * de suspensão muda o que a tela OFERECE: com ela aberta, a ação do topo é
   * "reativar", não "suspender". Duas leituras separadas abririam janela para a
   * tela renderizar o botão errado.
   */
  suspensao: TenantSuspensionView | null;
};

/* ── 4.1 — listClients() ──────────────────────────────────────────────────── */

/**
 * Lista clientes paginados e opcionalmente filtrados por status de assinatura.
 * Payload inválido → `{ ok:false, code:"validation" }`; falha na leitura →
 * `{ ok:false, code:"internal" }` (logada no servidor, sem stack para o client).
 */
export async function listClients(
  input: unknown,
): Promise<AdminActionResult<ListClientsData>> {
  const ctx = await requireAdminContext();

  const parsed = ListClientsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Parâmetros de busca inválidos.",
    };
  }

  try {
    const data = await readOrganizations({
      adminUserId: ctx.adminUserId,
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
      statusFilter: parsed.data.statusFilter,
      search: parsed.data.search,
      sortBy: parsed.data.sortBy,
      sortDir: parsed.data.sortDir,
    });
    const suspensos = await readActiveSuspensionsFor(data.items.map((i) => i.tenantId));
    /*
     * A franquia do assistente por clínica (sprint 7, AC-7.3.2).
     *
     * ⚠️ UMA leitura para a lista inteira, e ela devolve o mapa da BASE, não só
     * o da página — quatro consultas em tabelas pequenas (contador, assinatura,
     * catálogo, exceções). Uma por linha seriam 200 idas ao banco para responder
     * a mesma pergunta com recortes diferentes.
     *
     * ⚠️ Recortado para os ids DESTA página antes de atravessar a fronteira do
     * servidor: o mapa inteiro seria serializado no payload do RSC, e a lista de
     * clínicas que a página NÃO mostra não tem por que viajar junto.
     */
    const franquia = await franquiaDeAssistentePorTenant(currentPeriodSaoPaulo());
    const franquiaDaPagina = Object.fromEntries(
      data.items.flatMap((i) => {
        const f = franquia.get(i.tenantId);
        return f ? [[i.tenantId, f] as const] : [];
      }),
    );
    return {
      ok: true,
      data: { ...data, suspensos: [...suspensos], franquia: franquiaDaPagina },
    };
  } catch (error) {
    console.error("[admin] listClients falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível carregar os clientes agora. Tente de novo.",
    };
  }
}

/* ── 4.3 — getClientDetail() ──────────────────────────────────────────────── */

/**
 * Detalhe de um cliente: organização, assinatura, histórico de plano, uso do
 * período atual e entitlements resolvidos.
 *
 * - `tenantId` inválido → `{ code:"validation" }` (400-equivalente).
 * - clínica inexistente/anonimizada (detalhe `null`) → `{ code:"not_found" }`
 *   (404-equivalente), NUNCA erro genérico — a tela mostra "registro não existe".
 * - falha de leitura/auditoria → `{ code:"internal" }` (500-equivalente).
 *
 * `readOrganizationDetail` grava o `AdminAuditLog` (`client.viewed`) antes do
 * teste de existência, então a visita fica auditada mesmo para um id que não
 * resolve — a auditoria não gira em torno de o dado existir.
 */
export async function getClientDetail(
  rawTenantId: unknown,
): Promise<AdminActionResult<ClientDetailData>> {
  const ctx = await requireAdminContext();

  const parsed = GetClientDetailSchema.safeParse({ tenantId: rawTenantId });
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Identificador de cliente inválido.",
    };
  }
  const { tenantId } = parsed.data;

  try {
    const detail = await readOrganizationDetail(ctx.adminUserId, tenantId);
    if (!detail) {
      return {
        ok: false,
        code: "not_found",
        error: "Este registro não existe mais.",
      };
    }

    const [usage, entitlements, suspensao, medido] = await Promise.all([
      readUsageCounter(ctx.adminUserId, tenantId, currentPeriodSaoPaulo()),
      readEntitlements(ctx.adminUserId, tenantId),
      // Sem auditoria própria: `readOrganizationDetail` acima já gravou
      // `client.viewed`, e uma linha por leitura de estado afogaria a trilha.
      readActiveSuspension(tenantId),
      /*
       * O consumo MEDIDO POR CHAMADA do mês (sprint 7, D116). Entra aqui e não
       * numa action própria por duas razões, e a segunda é a que importa:
       *
       *   1. é mais uma leitura da MESMA tela, e a ficha já faz quatro;
       *   2. ⚠️ a auditoria. `client.viewed` já foi gravada acima e cobre a
       *      visita inteira. Uma action separada precisaria de literal própria
       *      (ou repetiria esta), e uma linha de trilha por BLOCO da mesma tela
       *      afoga a trilha no volume que o corte do suporte existe para evitar.
       *
       * ⚠️ Sem auditoria própria pelo mesmo motivo das duas linhas acima.
       */
      consumoDeIaDoTenant(tenantId, currentPeriodSaoPaulo()),
    ]);

    return { ok: true, data: { ...detail, usage, entitlements, suspensao, medido } };
  } catch (error) {
    console.error("[admin] getClientDetail falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível carregar este cliente agora. Tente de novo.",
    };
  }
}

/* ── 7.1 — getEstimatedApiCost() ──────────────────────────────────────────── */

/**
 * Estimativa de custo de IA de uma clínica num período (US6, Feature 7.1).
 *
 * `available` discrimina os dois desfechos que a leitura pode ter — ambos são
 * SUCESSO (a leitura ocorreu), não erro:
 *
 * - `available: true` → a constante de custo está configurada; devolve
 *   `avgCostCentsPerConsult` e `estimatedTotalCents` (= consultas × constante).
 * - `available: false` (`reason: "unconfigured"`) → a env
 *   `ADMIN_AVG_COST_CENTS_PER_CONSULT` não está setada. A tela avisa
 *   explicitamente e NUNCA mostra um número inventado (US6, caso alternativo).
 *   `aiConsultsCount` continua real (dado de verdade, não estimativa) para o
 *   operador ver "houve N consultas, mas não dá pra precificar".
 *
 * Em ambos, `aiConsultsCount` é sempre um NÚMERO: "sem uso no período" vira `0`
 * (custo 0), não some — a linha existe (US6). A diferença "não existe a clínica"
 * é tratada antes, como 404.
 */
export interface EstimatedApiCostAvailable {
  available: true;
  period: string;
  aiConsultsCount: number;
  avgCostCentsPerConsult: number;
  estimatedTotalCents: number;
  /**
   * ⚠️ B244 — O NÚMERO DIZ DE ONDE VEIO.
   *
   * `custoDeConsultaNoPeriodo` sempre devolveu `{ centavos, daEnv }`, e o
   * docblock dela obriga quem exibe a declarar a origem. Este consumidor
   * desestruturava só `centavos` — a ficha do cliente mostrava o valor sem
   * dizer se veio da regra do banco ou da variável de ambiente, que é a
   * pergunta que originou o sprint 12.
   */
  avgCostVemDaEnv: boolean;
}
export interface EstimatedApiCostUnavailable {
  available: false;
  period: string;
  aiConsultsCount: number;
  reason: "unconfigured";
}
export type EstimatedApiCost = EstimatedApiCostAvailable | EstimatedApiCostUnavailable;

/**
 * Estima o custo de API de um cliente por período.
 *
 * - `tenantId`/`period` inválidos → `{ code:"validation" }` (400). `period`
 *   ausente = período atual em America/Sao_Paulo.
 * - clínica inexistente → `{ code:"not_found" }` (404), NUNCA "R$ 0,00" enganoso.
 * - constante não configurada → `{ ok:true, data:{ available:false } }`
 *   ("indisponível" explícito — decisão do orquestrador/PRD US6, que refina o
 *   api_spec original que marcava este caso como 500).
 * - falha de leitura/auditoria → `{ code:"internal" }` (500).
 *
 * `readUsageForCostEstimate` grava `usage.viewed` antes de devolver o dado (US4).
 */
export async function getEstimatedApiCost(
  rawTenantId: unknown,
  rawPeriod?: unknown,
): Promise<AdminActionResult<EstimatedApiCost>> {
  const ctx = await requireAdminContext();

  const parsed = GetEstimatedApiCostSchema.safeParse({
    tenantId: rawTenantId,
    period: rawPeriod,
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Parâmetros inválidos.",
    };
  }
  const { tenantId } = parsed.data;
  const period = parsed.data.period ?? currentPeriodSaoPaulo();

  try {
    const usage = await readUsageForCostEstimate(ctx.adminUserId, tenantId, period);
    if (!usage.exists) {
      return {
        ok: false,
        code: "not_found",
        error: "Este registro não existe mais.",
      };
    }

    // null (sem registro no período) → 0 consultas → custo 0. Não omite a linha.
    const aiConsultsCount = usage.aiConsultsCount ?? 0;
    /*
     * ⚠️ O CUSTO VEM DA REGRA DO PERÍODO (Sprint 12), não mais da env direto.
     *
     * Esta tela, o Início e a aba de custos mostram o mesmo número. Enquanto
     * duas delas liam a variável de ambiente e uma lia o banco, bastava uma
     * regra nova para elas discordarem — e a discordância seria invisível,
     * porque cada uma sozinha pareceria certa.
     *
     * E é o custo VIGENTE NO PERÍODO pedido: abrir o consumo de agosto tem de
     * mostrar o que agosto custava, não o que custa hoje.
     */
    const { centavos: avgCostCentsPerConsult, daEnv } = await custoDeConsultaNoPeriodo(period);

    if (avgCostCentsPerConsult === null) {
      return {
        ok: true,
        data: { available: false, period, aiConsultsCount, reason: "unconfigured" },
      };
    }

    return {
      ok: true,
      data: {
        available: true,
        period,
        aiConsultsCount,
        avgCostCentsPerConsult,
        estimatedTotalCents: aiConsultsCount * avgCostCentsPerConsult,
        avgCostVemDaEnv: daEnv,
      },
    };
  } catch (error) {
    console.error("[admin] getEstimatedApiCost falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível estimar o custo agora. Tente de novo.",
    };
  }
}

/* ── 10.2 — getClientTimeline() ───────────────────────────────────────────── */

/**
 * A linha do tempo de UM cliente (Sprint 10).
 *
 * Ação separada de `getClientDetail` de propósito: a aba é paginada, e cada
 * página é uma leitura nova. Embutir isto no detalhe faria a paginação
 * recarregar a ficha inteira.
 *
 * ⚠️ B96 — E O DOCBLOCK DIZIA MAIS DO QUE O CÓDIGO FAZ.
 *
 * A versão anterior seguia: *"…faria toda visita à ficha carregar eventos que
 * talvez ninguém abra"* — descrevendo como evitado exatamente o que acontece.
 * A página chama esta ação no mesmo `Promise.all` do detalhe, em TODA visita,
 * e as abas são client-side (Radix): quem nunca abre "Histórico" paga a
 * leitura e a linha de auditoria assim mesmo.
 *
 * A cobrança fica como está, e o motivo é a aba ser client-side: carregar só
 * com `?tab=historico` exige a aba virar link server-side, o que troca a troca
 * instantânea por uma navegação — decisão de produto, não de leitura, e está
 * registrada no B96. O custo é uma consulta paginada (teto de página) por
 * abertura de ficha, em painel de três sócios.
 *
 * O que ESTA passada fecha é a divergência: o texto agora diz o que o código
 * faz, e a leitura ganhou balde próprio (`ADMIN_CLIENT_READ_LIMIT`) para que a
 * repetição tenha um teto nomeado em vez de nenhum.
 *
 * A leitura é AUDITADA, como toda leitura do painel. `client.timeline_viewed` é
 * classificada como VISITA em `timeline-acoes.ts`, então ela não aparece na
 * própria aba que a gerou.
 */
export async function getClientTimeline(
  rawTenantId: unknown,
  rawAte?: unknown,
): Promise<AdminActionResult<TimelinePagina>> {
  const ctx = await requireAdminContext();
  if (!(await rateLimit(`clientes:timeline:${ctx.adminUserId}`, ADMIN_CLIENT_READ_LIMIT))) {
    return { ok: false, code: "rate_limit", error: ADMIN_RATE_LIMIT_MSG };
  }

  const parsed = GetClientDetailSchema.safeParse({ tenantId: rawTenantId });
  if (!parsed.success) {
    return { ok: false, code: "validation", error: "Identificador de cliente inválido." };
  }

  /*
   * O cursor vem da URL, então ele é entrada de usuário. Data inválida cai no
   * começo da lista em vez de derrubar a página — mesma disciplina dos
   * parâmetros de lista, e o pior desfecho é ver a primeira página de novo.
   */
  /*
   * O cursor é o PAR `data|id`, serializado com uma barra vertical. Data sozinha
   * perdia evento quando dois empatavam no instante exato da borda da página —
   * ver o docblock de `TimelineCursor`.
   *
   * Formato malformado (link velho de quando o cursor era só a data, URL
   * digitada à mão) cai na primeira página em vez de derrubar a tela.
   */
  let antesDe: TimelineCursor | undefined;
  if (typeof rawAte === "string" && rawAte.length > 0) {
    const [iso, id] = rawAte.split("|");
    const t = iso ? Date.parse(iso) : Number.NaN;
    if (!Number.isNaN(t) && id) antesDe = { ocorridoEm: new Date(t), id };
  }

  try {
    await recordAdminAudit({
      adminUserId: ctx.adminUserId,
      action: "client.timeline_viewed",
      targetTenantId: parsed.data.tenantId,
      metadata: { antesDe: antesDe?.ocorridoEm.toISOString() ?? null },
    });
    const pagina = await readClientTimeline({ tenantId: parsed.data.tenantId, antesDe });
    return { ok: true, data: pagina };
  } catch (error) {
    await capturarFalha("[admin] getClientTimeline falhou", error, {
      tenantId: parsed.data.tenantId,
    });
    return { ok: false, code: "internal", error: "Não foi possível carregar o histórico." };
  }
}

/* ── 14.2 — getTenantCharges() ────────────────────────────────────────────── */

/**
 * O histórico de COBRANÇA de um cliente (Sprint 14).
 *
 * Ação separada da linha do tempo por um motivo de conteúdo, não de arquitetura:
 * a linha do tempo é uma sequência de fatos e não sabe AGRUPAR. A resposta a
 * "fui cobrado duas vezes" é uma leitura por FATURA — uma cobrança e N
 * tentativas juntas —, e quem viu dois lançamentos no cartão precisa achar a
 * explicação sem contar linhas numa lista cronológica.
 *
 * A leitura é AUDITADA, como toda leitura do painel. `client.charges_viewed` é
 * classificada como VISITA em `timeline-acoes.ts`, então ela não polui a própria
 * ficha que a gerou.
 */
export async function getTenantCharges(
  rawTenantId: unknown,
): Promise<AdminActionResult<HistoricoDeCobrancaDoCliente>> {
  const ctx = await requireAdminContext();

  const parsed = GetClientDetailSchema.safeParse({ tenantId: rawTenantId });
  if (!parsed.success) {
    return { ok: false, code: "validation", error: "Identificador de cliente inválido." };
  }

  try {
    await recordAdminAudit({
      adminUserId: ctx.adminUserId,
      action: "client.charges_viewed",
      targetTenantId: parsed.data.tenantId,
    });
    return { ok: true, data: await readTenantCharges({ tenantId: parsed.data.tenantId }) };
  } catch (error) {
    await capturarFalha("[admin] getTenantCharges falhou", error, {
      tenantId: parsed.data.tenantId,
    });
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível carregar o histórico de cobrança.",
    };
  }
}
