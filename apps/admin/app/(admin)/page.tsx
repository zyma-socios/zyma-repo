import Link from "next/link";
import {
  BadgeCheck,
  CircleAlert,
  CircleDollarSign,
  Info,
  RotateCcw,
  Settings2,
  UserPlus,
  Wallet,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { PLANS, formatBRL } from "@repo/contracts";
import {
  formatPeriodLabel,
  formatPeriodShortLabel,
  periodosDisponiveis,
  normalizaPeriodo,
} from "@/lib/period";
import {
  getDashboardMetrics,
  type DashboardMonthlyNewClients,
  type DashboardPlanUsage,
} from "@/lib/actions/dashboard";
import { KpiCard, KpiGrid } from "./_components/kpi-card";
import { PageHeader } from "./_components/page-header";
import { PeriodSelect } from "./_components/period-select";
import {
  NewClientsChart,
  type NewClientsPoint,
} from "./_components/new-clients-chart";
import {
  PlanUsageChart,
  type PlanUsagePoint,
} from "./_components/plan-usage-chart";

/**
 * Dashboard "Início" — a home do painel do Admin.
 *
 * Server component sob o gate: o `(admin)/layout.tsx` já roda
 * `requireAdminContext()`; a action `getDashboardMetrics` reexige a identidade e
 * a leitura (auditada, D5) vive TODA em `business-data-access.ts`. Esta tela só
 * apresenta — nenhuma linha toca `@repo/db`.
 *
 * REGRA-MÃE: nenhum número é inventado. Cada valor rastreia linhas reais (ver a
 * doc de `readDashboardMetrics`). Onde o dado não permite precisão, a UI mostra
 * pendência/rótulo honesto — nunca um placeholder que pareça real:
 *   - custo de API sem env de custo → "Não configurado", COM o caminho para
 *     resolver (e o total de consultas REAL continua visível);
 *   - MRR é preço-base aproximado (assentos extras não refletidos) — dito no rodapé;
 *   - série grande = "novos clientes por mês" (contagem real), NÃO receita: a
 *     série histórica de receita é pendência (sem snapshot para reconstruí-la).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * SPRINT 5 — A COMPARAÇÃO DE PERÍODO SÓ ENTRA ONDE EXISTE
 *
 * O sprint pede KPI com comparação de período e direção ROTULADA. Duas das
 * quatro métricas ganham isso de verdade: consultas/custo (o `UsageCounter`
 * guarda `period`, então o mês passado é leitura) e novos clientes (mesmo bucket
 * mensal da série). As outras duas — MRR e assinaturas ativas — descrevem o
 * ESTADO ATUAL e não têm snapshot histórico (DIV2): elas dizem por que não têm
 * delta, em vez de exibir um número reconstruído que pareceria certo.
 *
 * O seletor de período segue a mesma honestidade: ele move o que tem período e
 * marca como "agora" o que não tem. Um filtro global que fingisse mover os
 * quatro faria dois cards mentirem em silêncio.
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Início" };

const nf = new Intl.NumberFormat("pt-BR");

export default async function AdminHomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const periodo = normalizaPeriodo(params.periodo);
  const opcoesDePeriodo = periodosDisponiveis().map((valor) => ({
    valor,
    rotulo: formatPeriodLabel(valor),
  }));

  const result = await getDashboardMetrics(periodo);

  const seletor = <PeriodSelect periodo={periodo} opcoes={opcoesDePeriodo} />;

  if (!result.ok) {
    return <DashboardError message={result.error} seletor={seletor} />;
  }

  const m = result.data;
  const periodLabel = formatPeriodLabel(m.period);
  const periodoAnteriorLabel = formatPeriodLabel(m.previous.period);
  const consultsLabel = `${nf.format(m.aiConsultsTotal)} ${
    m.aiConsultsTotal === 1 ? "consulta com IA" : "consultas com IA"
  }`;
  const activeSubsLabel = `${nf.format(m.activeSubscriptions)} ${
    m.activeSubscriptions === 1 ? "assinatura ativa" : "assinaturas ativas"
  }`;
  // ACTIVE sem plano resolvido (legado per-seat) que ficaram fora do MRR — nunca
  // deixa "Ganhos" e "Assinaturas ativas" divergirem em silêncio.
  const mrrExcluded = m.activeSubscriptions - m.mrrPricedSubscriptions;

  /*
   * Sem a env de custo, a comparação segue as CONSULTAS em vez do dinheiro: o
   * número de consultas é real dos dois lados, e a variação de uso é exatamente
   * o que o operador quer ver enquanto o custo não pode ser estimado. Comparar
   * `null` com `null` não diria nada — e inventar o valor está fora de questão.
   */
  const custoAtual = m.apiCostCents;
  const custoAnterior = m.previous.apiCostCents;
  const custoIndisponivel = custoAtual === null || custoAnterior === null;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Início"
        description={
          <>
            Visão agregada de todas as clínicas-cliente da Zyma — referente a{" "}
            <span className="text-text-2">{periodLabel}</span>.
          </>
        }
        actions={seletor}
      />

      {/* KPIs */}
      <section aria-label={`Indicadores de ${periodLabel}`} className="flex flex-col gap-3">
        <KpiGrid columns={4}>
          <KpiCard
            label="Gastos no mês"
            icon={Wallet}
            value={custoAtual === null ? "Não configurado" : formatBRL(custoAtual)}
            valueMuted={custoAtual === null}
            hint={consultsLabel}
            delta={{
              atual: custoIndisponivel ? m.aiConsultsTotal : custoAtual,
              anterior: custoIndisponivel ? m.previous.aiConsultsTotal : custoAnterior,
              base: `vs ${periodoAnteriorLabel}`,
              formato: "percentual",
              // A ARMADILHA que a SPEC nomeia: seta verde em "Gastos" é ambígua
              // — gasto subindo pode ser bom (mais uso) ou ruim (custo fora de
              // controle). Direção ROTULADA, cor neutra.
              tone: "neutro",
              nota: { subiu: "mais uso de IA", caiu: "menos uso de IA" },
            }}
            /*
             * ☠️ B244 — O NÚMERO DIZ DE ONDE VEIO.
             *
             * O rodapé só aparecia quando NÃO havia número. Havendo, "R$ 850,00"
             * saía igual vindo do `.env` e vindo de uma regra do banco — e a
             * diferença entre as duas é a pergunta que abriu o sprint 12 ("0,85
             * de onde?"), feita justamente nesta tela.
             */
            footer={
              custoAtual === null ? (
                <CustoNaoConfigurado />
              ) : m.avgCostVemDaEnv ? (
                <CustoVemDaEnv />
              ) : null
            }
          />
          <KpiCard
            label="Novos clientes"
            icon={UserPlus}
            value={nf.format(m.newClientsThisMonth)}
            hint={periodLabel}
            // Absoluto, não percentual: com 1 cliente novo no mês anterior,
            // "↑ 200%" diz menos que "+2" e assusta mais.
            delta={{
              atual: m.newClientsThisMonth,
              anterior: m.previous.newClients,
              base: `vs ${periodoAnteriorLabel}`,
              formato: "absoluto",
              tone: "positivo",
            }}
          />
          <KpiCard
            label="Ganhos no mês"
            icon={CircleDollarSign}
            value={formatBRL(m.mrrCents)}
            hint={activeSubsLabel}
            // Uma linha, não um parágrafo: o card diz QUE não há comparação; o
            // porquê mora no rodapé da seção, que é onde as outras aproximações
            // desta tela já são documentadas. Card com parágrafo dentro é card
            // afogado (autoauditoria da `design-dashboards`, item 4).
            semComparacao="Sem comparação: é o MRR de agora."
          />
          <KpiCard
            label="Assinaturas ativas"
            icon={BadgeCheck}
            value={nf.format(m.activeSubscriptions)}
            hint="com status ativo agora"
            semComparacao="Sem comparação: contagem de agora."
          />
        </KpiGrid>

        {/* Rodapé honesto: documenta as aproximações dos dois KPIs financeiros. */}
        <p className="flex items-start gap-2 text-small text-muted">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
          <span>
            <span className="font-medium text-text-2">Ganhos no mês</span> é o MRR
            pelo preço-base dos planos ativos (anual normalizado ÷ 12); a cobrança
            de assentos extras não está refletida.{" "}
            <span className="font-medium text-text-2">Gastos no mês</span> ={" "}
            consultas com IA do período × custo médio estimado por consulta
            {custoIndisponivel
              ? " — indisponível enquanto o custo médio por consulta não estiver configurado."
              : "."}
            {mrrExcluded > 0
              ? ` ${nf.format(mrrExcluded)} ${
                  mrrExcluded === 1 ? "assinatura ativa" : "assinaturas ativas"
                } sem plano resolvido não ${
                  mrrExcluded === 1 ? "entrou" : "entraram"
                } no MRR.`
              : ""}{" "}
            <span className="font-medium text-text-2">
              Ganhos e Assinaturas ativas não têm comparação de período
            </span>{" "}
            porque descrevem o estado de agora: não existe snapshot histórico de
            preço e assinatura, e o valor do mês passado teria de ser
            reconstruído a partir do que existe hoje — um número que pareceria
            certo sem ser.
          </span>
        </p>
      </section>

      {/* Blocos maiores */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <PlanUsageCard planUsage={m.planUsage} />
        <NewClientsChartCard data={m.newClientsByMonth} />
      </div>
    </div>
  );
}

/* ── Estado "não configurado" do custo ────────────────────────────────── */

/**
 * O KPI de custo sem env NÃO é erro, é configuração pendente — e a diferença
 * estava só no tom do texto: um valor cinza escrito "Indisponível", que parece
 * falha do sistema.
 *
 * O que muda: o rótulo nomeia a pendência, um ícone de configuração a
 * caracteriza, e o caminho para resolver fica à vista. O que NÃO muda, e é o
 * ponto: continua sem número. A tela nunca troca honestidade por um valor
 * inventado (caso alternativo da SPEC).
 */
function CustoNaoConfigurado() {
  return (
    <p className="flex items-start gap-1.5 rounded-md bg-surface-2 px-2.5 py-2 text-xs text-text-2">
      <Settings2 aria-hidden className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} />
      <span>
        Defina <code className="font-mono">ADMIN_AVG_COST_CENTS_PER_CONSULT</code> para
        estimar o custo. As consultas continuam sendo contadas.
      </span>
    </p>
  );
}

/**
 * O rodapé do card quando o custo unitário ainda vem do `.env` (B244).
 *
 * ⚠️ TOM DE AVISO, E NÃO NEUTRO. O irmão (`CustoNaoConfigurado`) é neutro de
 * propósito: lá não há número, e o card inteiro já diz "Não configurado". Aqui
 * HÁ número, ele parece definitivo, e o que a linha precisa comunicar é que ele
 * ainda não é — que é o que o `--warning` faz e o `surface-2` não.
 *
 * O link vai para a aba de custos porque é lá que a resposta muda; mandar a
 * pessoa procurar seria repetir a viagem que originou o sprint.
 */
function CustoVemDaEnv() {
  return (
    <p className="flex items-start gap-1.5 rounded-md bg-surface-warning px-2.5 py-2 text-xs text-warning-strong">
      <Settings2 aria-hidden className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} />
      <span>
        Base vinda da configuração do servidor, não de uma regra.{" "}
        <Link href="/financeiro/custos" className="underline underline-offset-2">
          Definir em Custos
        </Link>
        .
      </span>
    </p>
  );
}

/* ── Planos mais usados ───────────────────────────────────────────────── */

function PlanUsageCard({ planUsage }: { planUsage: DashboardPlanUsage[] }) {
  const totalActive = planUsage.reduce((sum, p) => sum + p.activeCount, 0);

  const points: PlanUsagePoint[] = planUsage.map((p) => ({
    name: PLANS[p.plan].name,
    activeCount: p.activeCount,
    share: totalActive === 0 ? 0 : Math.round((p.activeCount / totalActive) * 100),
  }));

  return (
    <section
      aria-labelledby="plan-usage-heading"
      className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-6 shadow-soft"
    >
      <header className="flex flex-col gap-1">
        <h2 id="plan-usage-heading" className="text-h3 text-text">
          Quais planos sustentam a base?
        </h2>
        <p className="text-small text-muted">
          Assinaturas ativas por plano, com a participação de cada um no total.
        </p>
      </header>

      {totalActive === 0 ? (
        <p className="text-small text-muted">Nenhuma assinatura ativa ainda.</p>
      ) : (
        <PlanUsageChart data={points} />
      )}
    </section>
  );
}

/* ── Novos clientes por mês (série honesta — NÃO receita) ─────────────── */

function NewClientsChartCard({ data }: { data: DashboardMonthlyNewClients[] }) {
  const total = data.reduce((sum, d) => sum + d.count, 0);
  // O `0` no spread não é decoração: `Math.max()` sem argumento devolve
  // -Infinity, o guard `maxCount === 0` não pegaria, e a tela renderizaria um
  // gráfico vazio dizendo "nos últimos 0 meses".
  const maxCount = Math.max(0, ...data.map((d) => d.count));

  // Rótulos resolvidos AQUI: o gráfico é client component e os helpers de
  // período são do servidor (fuso da clínica, invariante 9 do AGENTS.md).
  const points: NewClientsPoint[] = data.map((d) => ({
    label: formatPeriodShortLabel(d.period),
    fullLabel: formatPeriodLabel(d.period),
    count: d.count,
  }));

  return (
    <section
      aria-labelledby="new-clients-heading"
      className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-6 shadow-soft"
    >
      <header className="flex flex-col gap-1">
        <h2 id="new-clients-heading" className="text-h3 text-text">
          A base está crescendo?
        </h2>
        <p className="text-small text-muted">
          Novos clientes por mês nos últimos {data.length} meses — contagem de
          novas clínicas cadastradas (não é receita). A série é sempre dos{" "}
          {data.length} meses até hoje, independente do período escolhido acima.
        </p>
      </header>

      {maxCount === 0 ? (
        <p className="text-small text-muted">
          Nenhuma clínica nova nos últimos {data.length} meses.
        </p>
      ) : (
        <NewClientsChart data={points} />
      )}

      <p className="mt-auto text-small text-muted">
        {nf.format(total)} {total === 1 ? "nova clínica" : "novas clínicas"} no período.
      </p>
    </section>
  );
}

/* ── Estado de erro ───────────────────────────────────────────────────── */

/**
 * Erro de leitura nunca quebra a página — e o seletor de período continua na
 * tela, porque trocar de mês é um dos caminhos de saída (o erro pode ser do
 * recorte, não do painel).
 *
 * Sem estado de erro POR widget aqui, de propósito: os cinco números vêm de UMA
 * leitura auditada. Fatiá-la em cinco daria cinco linhas de `dashboard.viewed`
 * por visita e transformaria a trilha em ruído — o preço é alto demais para uma
 * granularidade que, com uma fonte só, seria teatro.
 */
function DashboardError({
  message,
  seletor,
}: {
  message: string;
  seletor: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Início"
        description="Visão agregada de todas as clínicas-cliente da Zyma."
        actions={seletor}
      />
      <Alert variant="destructive">
        <CircleAlert aria-hidden />
        <AlertTitle as="h2">Não foi possível carregar o painel</AlertTitle>
        <AlertDescription>{message}</AlertDescription>
        <div className="mt-3">
          <Link
            href="/"
            className="inline-flex h-11 items-center gap-2 rounded-sm border border-border bg-surface px-4 text-small font-medium text-text transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <RotateCcw aria-hidden className="size-4" />
            Tentar de novo
          </Link>
        </div>
      </Alert>
    </div>
  );
}
