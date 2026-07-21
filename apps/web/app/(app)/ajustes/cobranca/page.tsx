import { redirect } from "next/navigation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { AlertCircle, CheckCircle2, CreditCard, Info } from "lucide-react";
import {
  PLANS,
  SUBSCRIPTION_STATUS_LABEL,
  can,
  formatBRL,
  isSubscriptionActive,
  parsePlanQuery,
  type PlanId,
  type SubscriptionStatus,
} from "@repo/contracts";
import { prisma } from "@repo/db";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import { requireAppContext } from "@/lib/app-context";
import {
  TRIAL_DAYS,
  billingProviders,
  countMedicoSeats,
  getSubscription,
} from "@/lib/billing";
import { getAiQuota } from "@/lib/ai-quota";
import { openCustomerPortal, startCheckout } from "@/lib/actions/billing";
import { PlanPicker } from "@/components/ajustes/plan-picker";
import { PageHeader } from "@/components/dashboard/page-header";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cobrança" };

/** Badge do status — cor + texto, nunca só cor (DS §2.4). */
const STATUS_BADGE: Record<SubscriptionStatus, "info" | "success" | "warning" | "danger" | "neutral"> = {
  INCOMPLETE: "neutral",
  TRIALING: "info",
  ACTIVE: "success",
  PAST_DUE: "warning",
  CANCELED: "danger",
};

const ERRO_MSG: Record<string, string> = {
  checkout: "Não foi possível abrir o checkout. Tente novamente em instantes.",
  portal: "Não foi possível abrir o portal de assinatura. Tente novamente.",
  "sem-assinatura": "A clínica ainda não tem assinatura. Comece escolhendo um plano.",
  "nao-configurado": "A cobrança ainda não está configurada neste ambiente.",
  permissao: "Apenas a gestão da clínica gerencia a cobrança.",
  "plano-invalido": "Escolha um plano válido para continuar.",
  "limite-medicos":
    "A clínica tem mais profissionais de saúde do que esse plano comporta. Escolha um plano maior.",
};

/**
 * Ajustes → Cobrança (Épico 2): escolha de plano (Solo/Clínica/Pro,
 * mensal/anual), status, uso do mês (médicos e IA) e Customer Portal.
 * Único destino liberado pelo gating — por isso skipBillingGate.
 */
export default async function CobrancaPage({
  searchParams,
}: {
  searchParams: Promise<{
    checkout?: string;
    erro?: string;
    novo?: string;
    plano?: string;
    intervalo?: string;
  }>;
}) {
  const ctx = await requireAppContext({ skipBillingGate: true });
  const params = await searchParams;

  const subscription = billingProviders.stripe ? await getSubscription(ctx.tenantId) : null;
  const bloqueada = billingProviders.stripe && !isSubscriptionActive(subscription?.status);

  // Página administrativa: não-ADMIN só chega aqui trazido pelo gating — e aí
  // precisa VER o aviso (redirecionar para "/" criaria loop com o gate).
  if (!can(ctx.memberRole, "billing", "manage")) {
    if (!bloqueada) redirect("/");
    return (
      <>
        {/* Sem trilha: quem chega aqui pelo gating não acessa /ajustes. */}
        <PageHeader title="Cobrança" className="mb-6" />
        <Alert>
          <AlertCircle strokeWidth={1.5} />
          <AlertTitle>Assinatura da clínica inativa</AlertTitle>
          <AlertDescription>
            O acesso ao app está suspenso até a assinatura ser regularizada.
            Fale com quem administra a clínica {ctx.clinicName}.
          </AlertDescription>
        </Alert>
      </>
    );
  }

  const [medicos, aiQuota, org] = await Promise.all([
    countMedicoSeats(ctx.tenantId),
    getAiQuota(ctx.tenantId),
    prisma.organization.findUnique({
      where: { id: ctx.tenantId },
      select: { metadata: true },
    }),
  ]);

  let perfil: string | null = null;
  try {
    perfil = org?.metadata
      ? ((JSON.parse(org.metadata) as { perfil?: string }).perfil ?? null)
      : null;
  } catch {
    perfil = null;
  }
  // Plano clicado no site (Épico 10) vence a sugestão do perfil.
  const planFromSite = parsePlanQuery(params);
  const highlight: PlanId =
    planFromSite?.planId ?? (perfil === "CONSULTORIO" ? "SOLO" : "CLINICA");

  const status = subscription?.status ?? null;
  const assinante = isSubscriptionActive(status);
  const cicloLabel = status === "TRIALING" ? "Teste grátis termina em" : "Próximo ciclo";
  const planId = (subscription?.plan ?? null) as PlanId | null;
  const plan = planId ? PLANS[planId] : null;

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <PageHeader
        breadcrumbs={[{ label: "Ajustes", href: "/ajustes" }, { label: "Cobrança" }]}
        title="Cobrança"
      />

      {params.novo === "1" && (
        <Alert>
          <CheckCircle2 strokeWidth={1.5} />
          <AlertTitle>
            {perfil === "CONSULTORIO" ? "Consultório criado!" : "Clínica criada!"}
          </AlertTitle>
          <AlertDescription>
            Escolha um plano para começar seu teste grátis de {TRIAL_DAYS} dias. É
            preciso cadastrar um cartão, e a primeira cobrança só acontece
            quando o teste termina.
          </AlertDescription>
        </Alert>
      )}

      {params.checkout === "sucesso" && (
        <Alert>
          <CheckCircle2 strokeWidth={1.5} />
          <AlertTitle>Assinatura confirmada</AlertTitle>
          <AlertDescription>
            Pode levar alguns instantes para o acesso liberar. Recarregue a
            página se necessário.
          </AlertDescription>
        </Alert>
      )}

      {params.erro && ERRO_MSG[params.erro] && (
        <Alert variant="destructive">
          <AlertCircle strokeWidth={1.5} />
          <AlertDescription>{ERRO_MSG[params.erro]}</AlertDescription>
        </Alert>
      )}

      {bloqueada && params.novo !== "1" && (
        <Alert>
          <AlertCircle strokeWidth={1.5} />
          <AlertTitle>
            {status === "PAST_DUE"
              ? "Pagamento pendente"
              : status === "CANCELED"
                ? "Assinatura cancelada"
                : "Sua clínica ainda não tem assinatura ativa"}
          </AlertTitle>
          <AlertDescription>
            {status === "PAST_DUE"
              ? "Não conseguimos cobrar o cartão da clínica. Atualize o pagamento para retomar o acesso ao app."
              : status === "CANCELED"
                ? "Reative escolhendo um plano. Seus dados continuam guardados."
                : `Escolha um plano para liberar o acesso. O teste é grátis por ${TRIAL_DAYS} dias.`}
          </AlertDescription>
        </Alert>
      )}

      {!billingProviders.stripe && (
        <Alert>
          <Info strokeWidth={1.5} />
          <AlertDescription>
            Ambiente sem Stripe configurado: o app roda liberado e esta tela é
            só demonstrativa.
          </AlertDescription>
        </Alert>
      )}

      {/* PAST_DUE mantém o plano: regularizar é no Portal, não em novo checkout. */}
      {assinante || status === "PAST_DUE" ? (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle>
                {plan ? `Plano ${plan.name}` : "Plano Zyma"}
              </CardTitle>
              <Badge variant={status ? STATUS_BADGE[status] : "neutral"}>
                {status ? SUBSCRIPTION_STATUS_LABEL[status] : "Sem assinatura"}
              </Badge>
            </div>
            <CardDescription>
              {plan
                ? `${formatBRL(
                    subscription?.billingInterval === "year"
                      ? plan.annualCents
                      : plan.monthlyCents,
                  )}${subscription?.billingInterval === "year" ? "/ano" : "/mês"} · cobrança por clínica, no cartão`
                : "Assinatura por profissional/mês (modelo anterior). Gerencie no portal."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <dt className="text-sm text-muted">Profissionais de saúde</dt>
                <dd className="text-lg font-semibold">
                  {medicos}
                  {plan && (
                    <span className="text-sm font-normal text-text-2">
                      {" "}
                      de {plan.includedDoctors} incluso{plan.includedDoctors > 1 ? "s" : ""}
                      {medicos > plan.includedDoctors &&
                        ` (+${medicos - plan.includedDoctors} extra${medicos - plan.includedDoctors > 1 ? "s" : ""})`}
                    </span>
                  )}
                </dd>
                {plan && (
                  <UsageBar
                    now={medicos}
                    max={plan.maxDoctors ?? Math.max(medicos, plan.includedDoctors)}
                  />
                )}
              </div>
              <div>
                <dt className="text-sm text-muted">Consultas com IA no mês</dt>
                <dd className="text-lg font-semibold">
                  {aiQuota.used}
                  <span className="text-sm font-normal text-text-2">
                    {" "}
                    de {aiQuota.limit ?? "ilimitadas"}
                  </span>
                </dd>
                {aiQuota.limit !== null && (
                  <UsageBar now={aiQuota.used} max={aiQuota.limit} />
                )}
              </div>
              {subscription?.currentPeriodEnd && assinante && (
                <div>
                  <dt className="text-sm text-muted">{cicloLabel}</dt>
                  <dd className="text-lg font-semibold">
                    {format(subscription.currentPeriodEnd, "d 'de' MMMM", { locale: ptBR })}
                  </dd>
                </div>
              )}
            </dl>

            <form action={openCustomerPortal}>
              <Button type="submit">
                <CreditCard strokeWidth={1.5} />
                Gerenciar assinatura
              </Button>
            </form>

            <p className="flex items-start gap-1.5 text-sm text-text-2">
              <Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
              <span>
                Troca de plano, cartão, notas fiscais e cancelamento são
                gerenciados com segurança pelo portal do Stripe.
              </span>
            </p>
          </CardContent>
        </Card>
      ) : (
        <PlanPicker
          highlight={highlight}
          action={startCheckout}
          initialInterval={planFromSite?.interval ?? "month"}
          ctaLabel={
            status === "CANCELED" ? "Reativar neste plano" : "Assinar (14 dias grátis)"
          }
        />
      )}
    </div>
  );
}

/** Barra de uso simples (cor + números — nunca só cor). */
function UsageBar({ now, max }: { now: number; max: number }) {
  const pct = max <= 0 ? 100 : Math.min(100, Math.round((now / max) * 100));
  const full = now >= max;
  return (
    <div
      role="progressbar"
      aria-valuenow={now}
      aria-valuemin={0}
      aria-valuemax={max}
      className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
    >
      <div
        className={full ? "h-full rounded-full bg-warning" : "h-full rounded-full bg-primary"}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
