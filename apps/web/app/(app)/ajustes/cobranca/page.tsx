import { redirect } from "next/navigation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { AlertCircle, CheckCircle2, CreditCard, Info } from "lucide-react";
import {
  SEAT_PRICE_CENTS,
  SUBSCRIPTION_STATUS_LABEL,
  can,
  isSubscriptionActive,
  type SubscriptionStatus,
} from "@repo/contracts";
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
import { openCustomerPortal, startCheckout } from "@/lib/actions/billing";

export const dynamic = "force-dynamic";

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
  "sem-assinatura": "A clínica ainda não tem assinatura — comece pelo botão Assinar.",
  "nao-configurado": "A cobrança ainda não está configurada neste ambiente.",
  permissao: "Apenas administradores gerenciam a cobrança.",
};

const PRECO = (SEAT_PRICE_CENTS / 100).toLocaleString("pt-BR", {
  style: "currency",
  currency: "BRL",
});

/**
 * Ajustes → Cobrança (P1 M3, passo 5): plano, status, próximo ciclo, nº de
 * médicos e gestão via Customer Portal. Único destino liberado pelo gating —
 * por isso skipBillingGate.
 */
export default async function CobrancaPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string; erro?: string; novo?: string }>;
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
        <h1 className="mb-6 text-3xl font-bold">Cobrança</h1>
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

  const medicos = await countMedicoSeats(ctx.tenantId);
  const status = subscription?.status ?? null;
  const assinante = isSubscriptionActive(status);
  const cicloLabel = status === "TRIALING" ? "Teste grátis termina em" : "Próximo ciclo";

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <h1 className="text-3xl font-bold">Cobrança</h1>

      {params.novo === "1" && (
        <Alert>
          <CheckCircle2 strokeWidth={1.5} />
          <AlertTitle>Clínica criada!</AlertTitle>
          <AlertDescription>
            Comece agora seu teste grátis de {TRIAL_DAYS} dias — é preciso cadastrar um
            cartão, e a primeira cobrança só acontece quando o teste termina.
          </AlertDescription>
        </Alert>
      )}

      {params.checkout === "sucesso" && (
        <Alert>
          <CheckCircle2 strokeWidth={1.5} />
          <AlertTitle>Assinatura confirmada</AlertTitle>
          <AlertDescription>
            Pode levar alguns instantes para o acesso liberar — recarregue a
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
                ? "Reative a assinatura para voltar a usar o app — seus dados continuam guardados."
                : "Assine para liberar o acesso ao app. O teste é grátis por 14 dias."}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle>Plano Zyma</CardTitle>
            <Badge variant={status ? STATUS_BADGE[status] : "neutral"}>
              {status ? SUBSCRIPTION_STATUS_LABEL[status] : "Sem assinatura"}
            </Badge>
          </div>
          <CardDescription>
            {PRECO} por médico/mês · cobrança por clínica, no cartão
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-sm text-muted">Médicos na clínica</dt>
              <dd className="text-lg font-semibold">
                {medicos} {medicos === 1 ? "médico" : "médicos"}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Total mensal</dt>
              <dd className="text-lg font-semibold">
                {((SEAT_PRICE_CENTS * (subscription?.quantity ?? medicos)) / 100).toLocaleString(
                  "pt-BR",
                  { style: "currency", currency: "BRL" },
                )}
              </dd>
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

          {assinante || status === "PAST_DUE" ? (
            <form action={openCustomerPortal}>
              <Button type="submit">
                <CreditCard strokeWidth={1.5} />
                Gerenciar assinatura
              </Button>
            </form>
          ) : (
            <form action={startCheckout}>
              <Button type="submit">
                <CreditCard strokeWidth={1.5} />
                {status === "CANCELED" ? "Reativar assinatura" : "Assinar — 14 dias grátis"}
              </Button>
            </form>
          )}

          <p className="flex items-start gap-1.5 text-sm text-text-2">
            <Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
            <span>
              Cartão, notas e cancelamento são gerenciados com segurança pelo
              Stripe. Tem um cupom (ex.: FUNDADOR)? Aplique na tela de
              pagamento.
            </span>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
