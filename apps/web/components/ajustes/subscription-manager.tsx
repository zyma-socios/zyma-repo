"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarClock, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import {
  CONTA_SEM_CONFIRMACAO,
  PLANS,
  PLAN_IDS,
  type BillingInterval,
  type PlanId,
} from "@repo/contracts";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import {
  cancelScheduledPlanChange,
  reactivateSeat,
  resumeSubscription,
} from "@/lib/actions/plan-change";
import { chamarAction } from "@/lib/chamar-action";
import { PlanChangeDialog } from "./plan-change-dialog";
import { CancelDialog } from "./cancel-dialog";

export interface InactiveSeat {
  userId: string;
  name: string;
  email: string;
  reason: string | null;
}

export interface ScheduledChange {
  toPlan: PlanId;
  effectiveAtISO: string | null;
}

/**
 * Gestão da assinatura para quem já assina (Épico 21, 1.3).
 *
 * Reúne o que saiu do Customer Portal: trocar de plano e cancelar. Os dois
 * voltaram para cá porque têm consequência dentro do produto — trocar de plano
 * é decisão de EQUIPE (quem continua atendendo) e cancelar exige explicar a
 * retenção do prontuário. O portal do Stripe não tem como ter nenhuma das duas
 * conversas.
 */
export function SubscriptionManager({
  currentPlan,
  interval,
  currentPeriodEndISO,
  cancelScheduled,
  scheduledChange,
  inactiveSeats,
  planMenor,
}: {
  currentPlan: PlanId | null;
  interval: BillingInterval;
  currentPeriodEndISO: string | null;
  cancelScheduled: boolean;
  scheduledChange: ScheduledChange | null;
  /** Quem perdeu o assento num downgrade — para o convite de reativar (1.3.7). */
  inactiveSeats: InactiveSeat[];
  planMenor: PlanId | null;
}) {
  const router = useRouter();
  const [target, setTarget] = useState<PlanId | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const periodEnd = currentPeriodEndISO ? new Date(currentPeriodEndISO) : null;
  const outros = PLAN_IDS.filter((p) => p !== currentPlan);

  /*
   * ☠️ **B446, fatia 8 — os TRÊS call-sites desta tela mexem em dinheiro.**
   *
   * Os três viviam dentro de `startTransition(async …)` com a promessa
   * descartada: na rejeição, zero toast, zero refresh, e o `pending` do
   * `useTransition` voltando ao repouso como se nada tivesse sido pedido. E
   * `pending` é COMPARTILHADO pelos três — um único `useTransition` para a tela
   * inteira —, então a janela sem resposta de um destravava os outros dois.
   *
   * ✅ Os três são da classe de LEITURA, e cada um foi lido na action e no
   * adapter. O detalhe de cada um está no `chamarAction` correspondente.
   */

  /**
   * Desfazer o downgrade agendado.
   *
   * ✅ CONVERGE por GUARDA EXPLÍCITA, e ela roda **antes** do Stripe:
   * `planChangeIntent.findFirst({ status: "PENDENTE" })` — se a primeira
   * chamada já cancelou a intenção, a segunda não acha nada e recusa com
   * *"Não há troca agendada."*, sem tocar em `subscriptionSchedules.release`.
   * ⚠️ E o adapter também converge por conta própria: `release` só é chamado
   * quando a assinatura tem `schedule`, e o próprio código comenta *"nada
   * agendado: idempotente"*.
   */
  function desfazerTroca() {
    startTransition(async () => {
      const res = await chamarAction(() => cancelScheduledPlanChange(), {
        semResposta: CONTA_SEM_CONFIRMACAO,
        rotulo: "plano-desfazer-troca-agendada",
      });
      if (!res) return;
      if (!res.ok) return void toast.error(res.error);
      toast.success("Troca desfeita. O plano atual continua.");
      router.refresh();
    });
  }

  /**
   * Retomar a assinatura cancelada.
   *
   * ✅ CONVERGE, e este é o que mais assusta desta tela: "retomar a cobrança"
   * soa como disparar uma fatura. Não é — `resumeSubscription` no adapter é
   * `stripe.subscriptions.update({ cancel_at_period_end: false })`, o espelho
   * exato do cancelamento. Limpa uma flag; **não emite fatura, não antecipa
   * ciclo, não cobra proporcional**. A segunda chamada escreve o mesmo `false`.
   * ⚠️ Não há guarda no servidor: quem converge aqui é o Stripe, não a action.
   */
  function retomar() {
    startTransition(async () => {
      const res = await chamarAction(() => resumeSubscription(), {
        semResposta: CONTA_SEM_CONFIRMACAO,
        rotulo: "assinatura-retomar",
      });
      if (!res) return;
      if (!res.ok) return void toast.error(res.error);
      toast.success("Assinatura retomada.");
      router.refresh();
    });
  }

  /**
   * Devolver o assento a quem perdeu num downgrade.
   *
   * ☠️ **Assento CUSTA**, e por isso a guarda foi procurada antes de decidir a
   * classe: `if (member.seatState === "ACTIVE") return { ok: true }` está
   * **antes** do `member.update` e, o que importa, antes do `syncSeatQuantity`
   * que mexe na `quantity` do Stripe. Repetir sobre alguém já reativado não
   * cria segundo assento e **não toca na cobrança**.
   *
   * ⛔ **A recusa da repetição é `ok: true` CALADO** — nada aparece na tela. É
   * por isso que a frase daqui não pode prometer *"a resposta vai dizer isso"*,
   * como a `CANCELAMENTO_SEM_CONFIRMACAO` e a `EXCLUSAO_SEM_CONFIRMACAO`
   * prometem: aqui a segunda tentativa simplesmente dá certo de novo, em
   * silêncio.
   *
   * ⚠️ **UM handler, N botões**: um por assento inativo. A decisão de trava vale
   * por gesto, e todos os botões da tela compartilham o mesmo `pending`.
   */
  function reativar(userId: string) {
    startTransition(async () => {
      const res = await chamarAction(() => reactivateSeat({ userId }), {
        semResposta: CONTA_SEM_CONFIRMACAO,
        rotulo: "assento-reativar",
      });
      if (!res) return;
      if (!res.ok) return void toast.error(res.error);
      toast.success("Acesso devolvido.");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Downgrade agendado: CANCELÁVEL enquanto o ciclo não virou (1.3.2). */}
      {scheduledChange && (
        <Alert>
          <CalendarClock strokeWidth={1.5} />
          <AlertTitle>
            Troca para o plano {PLANS[scheduledChange.toPlan].name} agendada
          </AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-2">
            <span>
              Vale a partir de{" "}
              {scheduledChange.effectiveAtISO
                ? format(new Date(scheduledChange.effectiveAtISO), "d 'de' MMMM", {
                    locale: ptBR,
                  })
                : "o fim do ciclo"}
              . Até lá nada muda, e dá para desfazer.
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={pending}
              onClick={desfazerTroca}
            >
              Desfazer a troca
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {cancelScheduled && (
        <Alert>
          <CalendarClock strokeWidth={1.5} />
          <AlertTitle>Cancelamento agendado</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-2">
            <span>
              O acesso continua até{" "}
              {periodEnd
                ? format(periodEnd, "d 'de' MMMM", { locale: ptBR })
                : "o fim do ciclo"}
              . Mudou de ideia?
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={pending}
              onClick={retomar}
            >
              <RotateCcw aria-hidden className="size-4" strokeWidth={1.5} />
              Retomar a assinatura
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/*
        Reativar quem perdeu o assento (1.3.7): upgrade posterior deve OFERECER
        isso em vez de exigir convite novo. A pessoa nunca saiu da clínica.
      */}
      {inactiveSeats.length > 0 && (
        <Alert>
          <AlertTitle>
            {inactiveSeats.length} pessoa(s) com acesso pausado
          </AlertTitle>
          <AlertDescription className="flex flex-col gap-2">
            <span>
              Perderam o assento numa troca de plano. Devolver o acesso é um
              clique, sem convite novo.
            </span>
            <ul className="flex flex-col gap-2">
              {inactiveSeats.map((s) => (
                <li
                  key={s.userId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2.5"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-text">{s.name}</span>
                    <span className="block text-xs text-text-2">{s.email}</span>
                  </span>
                  <Button
                    type="button"
                    variant="tonal"
                    size="sm"
                    loading={pending}
                    onClick={() => reativar(s.userId)}
                  >
                    Reativar
                  </Button>
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap gap-2">
        {outros.map((p) => (
          <Button
            key={p}
            type="button"
            variant="secondary"
            size="md"
            onClick={() => setTarget(p)}
          >
            Mudar para {PLANS[p].name}
          </Button>
        ))}
        {!cancelScheduled && (
          <Button
            type="button"
            variant="ghost"
            size="md"
            onClick={() => setCancelOpen(true)}
          >
            Cancelar assinatura
          </Button>
        )}
      </div>

      <PlanChangeDialog
        target={target}
        interval={interval}
        onOpenChange={(o) => {
          if (!o) setTarget(null);
        }}
      />
      <CancelDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        currentPeriodEnd={periodEnd}
        planMenor={planMenor}
        onEscolherDowngrade={(p) => setTarget(p)}
      />
    </div>
  );
}
