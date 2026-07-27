import Link from "next/link";
import {
  BadgeCheck,
  CircleAlert,
  CircleDollarSign,
  Info,
  RotateCcw,
  UserPlus,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { cn } from "@repo/ui/cn";
import { PLANS, formatBRL } from "@repo/contracts";
import { formatPeriodLabel, formatPeriodShortLabel } from "@/lib/period";
import {
  getDashboardMetrics,
  type DashboardMonthlyNewClients,
  type DashboardPlanUsage,
} from "@/lib/actions/dashboard";

/**
 * Dashboard "Início" (redesign, Fase 1) — a home do painel do Admin.
 *
 * Server component sob o gate: o `(admin)/layout.tsx` já roda
 * `requireAdminContext()`; a action `getDashboardMetrics` reexige a identidade e
 * a leitura (auditada, D5) vive TODA em `business-data-access.ts`. Esta tela só
 * apresenta — nenhuma linha toca `@repo/db`.
 *
 * REGRA-MÃE: nenhum número é inventado. Cada valor rastreia linhas reais (ver a
 * doc de `readDashboardMetrics`). Onde o dado não permite precisão, a UI mostra
 * pendência/rótulo honesto — nunca um placeholder que pareça real:
 *   - custo de API sem env de custo → "Indisponível" (mas o total de consultas
 *     REAL continua visível);
 *   - MRR é preço-base aproximado (assentos extras não refletidos) — dito no rodapé;
 *   - série grande = "novos clientes por mês" (contagem real), NÃO receita: a
 *     série histórica de receita é pendência (sem snapshot para reconstruí-la).
 */
export const dynamic = "force-dynamic";
export const metadata = { title: "Início" };

const nf = new Intl.NumberFormat("pt-BR");

export default async function AdminHomePage() {
  const result = await getDashboardMetrics();

  if (!result.ok) {
    return <DashboardError message={result.error} />;
  }

  const m = result.data;
  const periodLabel = formatPeriodLabel(m.period);
  const consultsLabel = `${nf.format(m.aiConsultsTotal)} ${
    m.aiConsultsTotal === 1 ? "consulta com IA" : "consultas com IA"
  }`;
  const activeSubsLabel = `${nf.format(m.activeSubscriptions)} ${
    m.activeSubscriptions === 1 ? "assinatura ativa" : "assinaturas ativas"
  }`;
  // ACTIVE sem plano resolvido (legado per-seat) que ficaram fora do MRR — nunca
  // deixa "Ganhos" e "Assinaturas ativas" divergirem em silêncio.
  const mrrExcluded = m.activeSubscriptions - m.mrrPricedSubscriptions;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-h1 text-text">Início</h1>
        <p className="text-small text-muted">
          Visão agregada de todas as clínicas-cliente da Zyma — referente a{" "}
          <span className="text-text-2">{periodLabel}</span>.
        </p>
      </header>

      {/* KPIs */}
      <section aria-label="Indicadores do mês" className="flex flex-col gap-3">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Gastos no mês"
            icon={Wallet}
            value={m.apiCostCents === null ? "Indisponível" : formatBRL(m.apiCostCents)}
            valueMuted={m.apiCostCents === null}
            hint={consultsLabel}
          />
          <KpiCard
            label="Novos clientes"
            icon={UserPlus}
            value={nf.format(m.newClientsThisMonth)}
            hint={periodLabel}
          />
          <KpiCard
            label="Ganhos no mês"
            icon={CircleDollarSign}
            value={formatBRL(m.mrrCents)}
            hint={activeSubsLabel}
          />
          <KpiCard
            label="Assinaturas ativas"
            icon={BadgeCheck}
            value={nf.format(m.activeSubscriptions)}
            hint="com status ativo agora"
          />
        </div>

        {/* Rodapé honesto: documenta as aproximações dos dois KPIs financeiros. */}
        <p className="flex items-start gap-2 text-small text-muted">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
          <span>
            <span className="font-medium text-text-2">Ganhos no mês</span> é o MRR
            pelo preço-base dos planos ativos (anual normalizado ÷ 12); a cobrança
            de assentos extras não está refletida.{" "}
            <span className="font-medium text-text-2">Gastos no mês</span> ={" "}
            consultas com IA do período × custo médio estimado por consulta
            {m.apiCostCents === null
              ? " — indisponível enquanto o custo médio por consulta não estiver configurado."
              : "."}
            {mrrExcluded > 0
              ? ` ${nf.format(mrrExcluded)} ${
                  mrrExcluded === 1 ? "assinatura ativa" : "assinaturas ativas"
                } sem plano resolvido não ${
                  mrrExcluded === 1 ? "entrou" : "entraram"
                } no MRR.`
              : ""}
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

/* ── KPI ──────────────────────────────────────────────────────────────── */

function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  valueMuted = false,
}: {
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
  valueMuted?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-6 shadow-soft">
      <div className="flex items-center justify-between gap-2">
        <span className="text-overline uppercase text-text-2">{label}</span>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-surface-2 text-primary">
          <Icon aria-hidden className="size-5" strokeWidth={1.75} />
        </span>
      </div>
      <p className={cn("text-h2 tabular-nums", valueMuted ? "text-muted" : "text-text")}>
        {value}
      </p>
      <p className="text-small text-muted">{hint}</p>
    </div>
  );
}

/* ── Planos mais usados ───────────────────────────────────────────────── */

function PlanUsageCard({ planUsage }: { planUsage: DashboardPlanUsage[] }) {
  const totalActive = planUsage.reduce((sum, p) => sum + p.activeCount, 0);
  // Denominador da barra: o maior plano (mín. 1 evita divisão por zero).
  const maxCount = Math.max(1, ...planUsage.map((p) => p.activeCount));

  return (
    <section
      aria-labelledby="plan-usage-heading"
      className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-6 shadow-soft"
    >
      <header className="flex flex-col gap-1">
        <h2 id="plan-usage-heading" className="text-h3 text-text">
          Planos mais usados
        </h2>
        <p className="text-small text-muted">Assinaturas ativas por plano.</p>
      </header>

      {totalActive === 0 ? (
        <p className="text-small text-muted">Nenhuma assinatura ativa ainda.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {planUsage.map((p) => {
            const barPct = Math.round((p.activeCount / maxCount) * 100);
            const share = Math.round((p.activeCount / totalActive) * 100);
            return (
              <li key={p.plan} className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-label text-text">{PLANS[p.plan].name}</span>
                  <span className="text-small tabular-nums text-text-2">
                    {nf.format(p.activeCount)}
                    <span className="ml-1 text-muted">({share}%)</span>
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
                  <div
                    aria-hidden
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${barPct}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ── Novos clientes por mês (série honesta — NÃO receita) ─────────────── */

function NewClientsChartCard({ data }: { data: DashboardMonthlyNewClients[] }) {
  const total = data.reduce((sum, d) => sum + d.count, 0);
  const maxCount = Math.max(...data.map((d) => d.count));

  return (
    <section
      aria-labelledby="new-clients-heading"
      className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-6 shadow-soft"
    >
      <header className="flex flex-col gap-1">
        <h2 id="new-clients-heading" className="text-h3 text-text">
          Novos clientes por mês
        </h2>
        <p className="text-small text-muted">
          Últimos {data.length} meses — contagem de novas clínicas cadastradas
          (não é receita).
        </p>
      </header>

      {maxCount === 0 ? (
        <p className="text-small text-muted">
          Nenhuma clínica nova nos últimos {data.length} meses.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <div className="flex min-w-[560px] items-end gap-2">
            {data.map((d) => {
              // Barra proporcional ao maior mês; zero fica sem barra (0% = vazio
              // honesto), não-zero tem piso de 6% para permanecer visível.
              const barPct = d.count === 0 ? 0 : Math.max(6, Math.round((d.count / maxCount) * 100));
              return (
                <div key={d.period} className="flex flex-1 flex-col items-center gap-2">
                  <span className="text-overline tabular-nums text-text-2">
                    {nf.format(d.count)}
                  </span>
                  <div className="flex h-32 w-full items-end justify-center">
                    <div
                      aria-hidden
                      className="w-full max-w-9 rounded-t-sm bg-primary"
                      style={{ height: `${barPct}%` }}
                    />
                  </div>
                  <span className="text-overline text-muted">
                    {formatPeriodShortLabel(d.period)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <p className="mt-auto text-small text-muted">
        {nf.format(total)} {total === 1 ? "nova clínica" : "novas clínicas"} no período.
      </p>
    </section>
  );
}

/* ── Estado de erro ───────────────────────────────────────────────────── */

/**
 * Erro de leitura nunca quebra a página. Sem client component: o "tentar de
 * novo" é um link para `/`, que re-roda este server component (mesma leitura).
 */
function DashboardError({ message }: { message: string }) {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-h1 text-text">Início</h1>
        <p className="text-small text-muted">
          Visão agregada de todas as clínicas-cliente da Zyma.
        </p>
      </header>
      <Alert variant="destructive">
        <CircleAlert aria-hidden />
        <AlertTitle>Não foi possível carregar o painel</AlertTitle>
        <AlertDescription>{message}</AlertDescription>
        <div className="mt-3">
          <Link
            href="/"
            className="inline-flex h-10 items-center gap-2 rounded-sm border border-border bg-surface px-4 text-small font-medium text-text transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <RotateCcw aria-hidden className="size-4" />
            Tentar de novo
          </Link>
        </div>
      </Alert>
    </div>
  );
}
