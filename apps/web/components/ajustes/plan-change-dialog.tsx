"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { AlertTriangle, FileClock, PenLine } from "lucide-react";
import { toast } from "sonner";
import { PLANS, formatBRL, type BillingInterval, type PlanId } from "@repo/contracts";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Checkbox } from "@repo/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Label } from "@repo/ui/label";
import { confirmPlanChange, planChangePreview } from "@/lib/actions/plan-change";
import type { PlanChangePreview } from "@/lib/plan-change";

/**
 * Troca de plano para quem JÁ é assinante (Épico 21, 1.3.3).
 *
 * O fluxo tem duas telas porque tem duas decisões diferentes: "quanto passa a
 * custar" e, quando não cabe, "quem permanece atendendo". Misturar as duas
 * num diálogo só faria a segunda passar batida — e ela é a que tira o acesso
 * de um médico.
 *
 * Quem decide se a etapa 2 aparece é o SERVIDOR (`outcome.kind`).
 */
export function PlanChangeDialog({
  target,
  interval,
  onOpenChange,
}: {
  target: PlanId | null;
  interval: BillingInterval;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [preview, setPreview] = useState<PlanChangePreview | null>(null);
  const [desativar, setDesativar] = useState<Set<string>>(new Set());
  const [aceitaPendencia, setAceitaPendencia] = useState(false);
  const [pending, startTransition] = useTransition();
  const [lastTarget, setLastTarget] = useState<PlanId | null>(null);

  // Carrega o preview quando o plano de destino muda.
  if (target && target !== lastTarget) {
    setLastTarget(target);
    setPreview(null);
    setDesativar(new Set());
    setAceitaPendencia(false);
    startTransition(async () => {
      const res = await planChangePreview(target);
      if (!res.ok) return void toast.error(res.error);
      setPreview(res.data ?? null);
    });
  }

  function toggle(userId: string) {
    setDesativar((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  function confirmar() {
    if (!target || !preview) return;
    startTransition(async () => {
      const res = await confirmPlanChange({
        toPlan: target,
        interval,
        deactivateUserIds: [...desativar],
        acceptPendingWork: aceitaPendencia,
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success(
        preview.timing === "immediate"
          ? "Plano alterado."
          : "Troca agendada para o fim do ciclo. Dá para desfazer até lá.",
      );
      onOpenChange(false);
      router.refresh();
    });
  }

  const precisaEscolher = preview?.outcome.kind === "requires_choice";
  const ativos = preview?.professionals.filter((p) => p.seatState === "ACTIVE") ?? [];
  const restantes = ativos.length - desativar.size;
  const teto =
    preview?.outcome.kind === "requires_choice" ? preview.outcome.maxDoctors : null;
  const cabeAgora = !precisaEscolher || teto === null || restantes <= teto;

  // Alguém marcado tem trabalho clínico preso?
  const comPendencia = ativos.filter(
    (p) => desativar.has(p.userId) && p.draftsAwaitingReview + p.entriesAwaitingSignature > 0,
  );
  const bloqueadoPorAdmin = ativos.some((p) => desativar.has(p.userId) && p.lastAdmin);

  return (
    <Dialog open={!!target} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Mudar para o plano {target ? PLANS[target].name : ""}
          </DialogTitle>
          <DialogDescription>
            {preview?.timing === "end_of_cycle"
              ? "Descer de plano vale no fim do ciclo já pago. Até lá nada muda."
              : "Subir de plano vale na hora, com cobrança proporcional."}
          </DialogDescription>
        </DialogHeader>

        {!preview ? (
          <p className="py-6 text-center text-sm text-muted">Calculando o impacto...</p>
        ) : (
          <div className="flex flex-col gap-4">
            <dl className="flex flex-col gap-2 rounded-md border border-border bg-surface-2 p-4 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-text-2">Nova mensalidade</dt>
                <dd className="font-bold tabular-nums">
                  {formatBRL(preview.newMonthlyCents)}/mês
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-text-2">Quando vale</dt>
                <dd className="font-medium">
                  {preview.timing === "immediate"
                    ? "Agora"
                    : preview.effectiveAt
                      ? format(new Date(preview.effectiveAt), "d 'de' MMMM", {
                          locale: ptBR,
                        })
                      : "No fim do ciclo"}
                </dd>
              </div>
              {preview.outcome.kind === "fits_with_extra" && (
                <p className="text-text-2">
                  {preview.outcome.extras} profissional(is) além dos inclusos,
                  a {formatBRL(preview.outcome.extraMonthlyCents)}/mês cada.
                </p>
              )}
            </dl>

            {/*
              ETAPA "QUEM PERMANECE" (1.3.4). Não é enfeite: o Épico 14 travou
              a aprovação de prontuário no autor, e a assinatura ICP no
              aprovador. Desativar alguém com pendência deixa aquele trabalho
              preso PERMANENTEMENTE — quem decide precisa ver antes.
            */}
            {precisaEscolher && (
              <div className="flex flex-col gap-3">
                <Alert variant="destructive">
                  <AlertTriangle strokeWidth={1.5} />
                  <AlertTitle>Escolha quem continua atendendo</AlertTitle>
                  <AlertDescription>
                    O plano {target ? PLANS[target].name : ""} comporta{" "}
                    {teto ?? "menos"} profissional(is), e a clínica tem{" "}
                    {ativos.length}. Quem for desmarcado perde o acesso quando a
                    troca valer. O registro e a autoria dos prontuários
                    permanecem.
                  </AlertDescription>
                </Alert>

                <ul className="flex flex-col gap-2">
                  {ativos.map((p) => {
                    const sai = desativar.has(p.userId);
                    const pendencia =
                      p.draftsAwaitingReview + p.entriesAwaitingSignature;
                    return (
                      <li
                        key={p.userId}
                        className="flex items-start gap-3 rounded-md border border-border p-3"
                      >
                        <Checkbox
                          id={`sai-${p.userId}`}
                          checked={sai}
                          disabled={p.lastAdmin}
                          onCheckedChange={() => toggle(p.userId)}
                          className="mt-0.5"
                        />
                        <Label
                          htmlFor={`sai-${p.userId}`}
                          className="min-w-0 flex-1 cursor-pointer font-normal"
                        >
                          <span className="block text-sm font-medium text-text">
                            {p.name}
                          </span>
                          <span className="block text-xs text-text-2">{p.email}</span>

                          {p.lastAdmin && (
                            <Badge variant="info" className="mt-1.5">
                              Única pessoa na gestão
                            </Badge>
                          )}

                          {pendencia > 0 && (
                            <span className="mt-1.5 flex flex-col gap-0.5">
                              {p.draftsAwaitingReview > 0 && (
                                <span className="flex items-center gap-1.5 text-xs text-warning">
                                  <FileClock aria-hidden className="size-3.5" strokeWidth={1.5} />
                                  {p.draftsAwaitingReview} rascunho(s) aguardando a revisão dele(a)
                                </span>
                              )}
                              {p.entriesAwaitingSignature > 0 && (
                                <span className="flex items-center gap-1.5 text-xs text-warning">
                                  <PenLine aria-hidden className="size-3.5" strokeWidth={1.5} />
                                  {p.entriesAwaitingSignature} prontuário(s) aguardando a assinatura dele(a)
                                </span>
                              )}
                            </span>
                          )}
                        </Label>
                        {sai && <Badge variant="danger">Perde o acesso</Badge>}
                      </li>
                    );
                  })}
                </ul>

                <p className="text-sm text-text-2">
                  Permanecem: <strong>{restantes}</strong>
                  {teto !== null && ` de ${teto} possíveis`}
                </p>

                {comPendencia.length > 0 && (
                  <label className="flex items-start gap-2 rounded-md border border-danger/40 bg-danger/5 p-3">
                    <Checkbox
                      checked={aceitaPendencia}
                      onCheckedChange={(v) => setAceitaPendencia(v === true)}
                      className="mt-0.5"
                    />
                    <span className="text-sm text-text">
                      Entendo que{" "}
                      {comPendencia.map((p) => p.name).join(", ")} tem trabalho
                      clínico pendente e que,{" "}
                      <strong>
                        sem acesso, ninguém mais pode revisar nem assinar por
                        ele(a)
                      </strong>
                      . Esse trabalho fica preso.
                    </span>
                  </label>
                )}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            type="button"
            loading={pending}
            disabled={
              !preview ||
              !cabeAgora ||
              bloqueadoPorAdmin ||
              (comPendencia.length > 0 && !aceitaPendencia)
            }
            onClick={confirmar}
          >
            {preview?.timing === "immediate" ? "Mudar agora" : "Agendar a troca"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
