import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@repo/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@repo/ui/card";
import {
  ENTITLEMENTS,
  ENTITLEMENT_KEYS,
  PLANS,
  type EntitlementSource,
  type PlanId,
} from "@repo/contracts";
import type {
  AdminActionResult,
  ClientDetailData,
  EstimatedApiCost,
} from "@/lib/actions/clients";
import { StatusBadge } from "../../_components/status-badge";
import { EntitlementEditor } from "./entitlement-editor";
import { ApiCostBlock } from "./api-cost-block";

/**
 * Detalhe do cliente (US3, Feature 4.4): organização, assinatura, assentos, uso
 * do período, entitlements resolvidos e histórico de plano.
 *
 * Dois cuidados que a SPEC/PRD cravam e a tela honra:
 *   - uso `null` vira "sem uso registrado neste período", NUNCA "0" — zero
 *     enganoso e ausência de registro são coisas diferentes para decidir ação;
 *   - entitlement mostra o VALOR e a ORIGEM (plano/exceção/padrão), com a exceção
 *     destacada e o motivo à vista — é o que embasa conceder/revogar (US5).
 *
 * A auditoria (`client.viewed`, US4) já foi gravada na camada de dados quando
 * esta página foi montada — a tela NÃO audita nada.
 */

const DATE_FMT = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

function formatDate(date: Date | null | undefined): string {
  return date ? DATE_FMT.format(date) : "—";
}

function planName(plan: PlanId | null | undefined): string {
  return plan ? PLANS[plan].name : "—";
}

function intervalLabel(interval: string | null | undefined): string {
  if (interval === "month") return "Mensal";
  if (interval === "year") return "Anual";
  return interval ?? "—";
}

/**
 * Rótulo AAAA-MM → "julho de 2026" para o cabeçalho do bloco de uso. A data é
 * montada e formatada em UTC (o mesmo fuso da construção): sem fixar `timeZone`,
 * num servidor em horário de Brasília o dia 1 às 00:00 UTC recuaria para o mês
 * anterior e o rótulo mostraria o mês errado.
 */
const MONTH_FMT = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
function periodLabel(period: string): string {
  const [year, month] = period.split("-").map((n) => Number.parseInt(n, 10));
  if (!year || !month) return period;
  return MONTH_FMT.format(new Date(Date.UTC(year, month - 1, 1)));
}

const SOURCE_LABEL: Record<EntitlementSource, string> = {
  plan: "Plano",
  override: "Exceção",
  fallback: "Padrão",
};

export function ClientDetail({
  data,
  apiCostCurrent,
  apiCostPrevious,
}: {
  data: ClientDetailData;
  apiCostCurrent: AdminActionResult<EstimatedApiCost>;
  apiCostPrevious: AdminActionResult<EstimatedApiCost>;
}) {
  const { organization, subscription, planChangeHistory, memberCount, usage, entitlements } =
    data;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/clientes"
          className="inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-text-2 transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          <ArrowLeft aria-hidden className="size-4" strokeWidth={1.5} />
          Voltar para clientes
        </Link>
      </div>

      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold text-text">{organization.name}</h1>
        <StatusBadge status={subscription?.status ?? null} />
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        <Section title="Organização">
          <FieldList>
            <Field label="Nome">{organization.name}</Field>
            <Field label="Identificador (slug)">{organization.slug}</Field>
            <Field label="CNPJ">{organization.cnpj ?? "—"}</Field>
            <Field label="Cadastrada em">{formatDate(organization.createdAt)}</Field>
          </FieldList>
        </Section>

        <Section title="Assinatura">
          {subscription ? (
            <FieldList>
              <Field label="Plano">{planName(subscription.plan as PlanId | null)}</Field>
              <Field label="Status">
                <StatusBadge status={subscription.status} />
              </Field>
              <Field label="Cobrança">{intervalLabel(subscription.billingInterval)}</Field>
              <Field label="Próxima cobrança">
                {formatDate(subscription.currentPeriodEnd)}
              </Field>
              <Field label="Assentos cobrados">{subscription.quantity}</Field>
              {subscription.cancelAtPeriodEnd ? (
                <Field label="Cancelamento">Agendado para o fim do ciclo</Field>
              ) : null}
              <Field label="Price (Stripe)">
                <span className="break-all font-mono text-xs text-text-2">
                  {subscription.priceId}
                </span>
              </Field>
            </FieldList>
          ) : (
            <p className="text-sm text-text-2">
              Clínica sem assinatura — provavelmente em onboarding.
            </p>
          )}
        </Section>

        <Section title="Uso do período">
          <p className="text-xs uppercase tracking-wide text-muted">
            {periodLabel(usage.period)} · consultas com IA
          </p>
          {usage.aiConsultsCount === null ? (
            <p className="mt-1 text-sm text-text-2">
              Sem uso registrado neste período.
            </p>
          ) : (
            <p className="mt-1 text-3xl font-semibold tabular-nums text-text">
              {usage.aiConsultsCount}
            </p>
          )}
        </Section>

        <Section title="Assentos">
          <p className="text-xs uppercase tracking-wide text-muted">Membros na clínica</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums text-text">{memberCount}</p>
        </Section>
      </div>

      <ApiCostBlock current={apiCostCurrent} previous={apiCostPrevious} />

      <Section title="Capacidades (entitlements)">
        <p className="-mt-1 mb-3 text-sm text-text-2">
          Valor em vigor por capacidade e de onde ele vem. Exceções deste cliente
          aparecem destacadas.
        </p>
        <ul className="flex flex-col divide-y divide-border">
          {ENTITLEMENT_KEYS.map((key) => {
            const source = entitlements.sources[key];
            const isOverride = source === "override";
            const reason = entitlements.overrides.find((o) => o.key === key)?.reason;
            return (
              <li
                key={key}
                className={`flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between ${
                  isOverride ? "-mx-3 rounded-md bg-warning/10 px-3" : ""
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-text">{ENTITLEMENTS[key].label}</p>
                  {isOverride && reason ? (
                    <p className="mt-0.5 text-xs text-text-2">Motivo: {reason}</p>
                  ) : null}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm tabular-nums text-text">
                    {ENTITLEMENTS[key].format(entitlements.values[key])}
                  </span>
                  <Badge variant={isOverride ? "warning" : "neutral"}>
                    {SOURCE_LABEL[source]}
                  </Badge>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 border-t border-border pt-4">
          <EntitlementEditor
            tenantId={organization.id}
            currentValues={entitlements.values}
          />
        </div>
      </Section>

      <Section title="Histórico de plano">
        {planChangeHistory.length === 0 ? (
          <p className="text-sm text-text-2">Nenhuma mudança de plano registrada.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {planChangeHistory.map((change) => (
              <li key={change.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                <span className="text-sm text-muted tabular-nums">
                  {formatDate(change.createdAt)}
                </span>
                <span className="text-sm text-text">
                  {planName(change.fromPlan as PlanId | null)} →{" "}
                  {planName(change.toPlan as PlanId)}
                </span>
                <span className="text-xs text-text-2">
                  {intervalLabel(change.interval)}
                </span>
                <Badge variant={planChangeVariant(change.status)}>{change.status}</Badge>
                {change.error ? (
                  <span className="w-full text-xs text-danger">{change.error}</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

/* ── Blocos reutilizados ──────────────────────────────────────────────────── */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle as="h2" className="text-lg">
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function FieldList({ children }: { children: React.ReactNode }) {
  return <dl className="flex flex-col divide-y divide-border">{children}</dl>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
      <dt className="text-sm text-text-2">{label}</dt>
      <dd className="text-sm font-medium text-text sm:text-right">{children}</dd>
    </div>
  );
}

/** Status da intenção de troca de plano → cor do badge (texto sempre junto). */
function planChangeVariant(
  status: string,
): "neutral" | "success" | "warning" | "danger" {
  switch (status) {
    case "APLICADA":
      return "success";
    case "PENDENTE":
      return "warning";
    case "FALHOU":
      return "danger";
    default:
      return "neutral";
  }
}
