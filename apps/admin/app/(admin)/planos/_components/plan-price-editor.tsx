"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CircleAlert, CircleCheck, Pencil, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@repo/ui/dialog";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import { formatBRL, type BillingInterval, type PlanId } from "@repo/contracts";
import { updatePlanPricing } from "@/lib/actions/plans";

/**
 * Editor de PREÇO de um [plano, intervalo] (US7, Feature 6.5) — a ação de maior
 * risco financeiro da tela.
 *
 * A SPEC crava CONFIRMAÇÃO EXPLÍCITA antes de executar (não um clique): mudar o
 * preço cria um Price NOVO no Stripe, irreversível. Por isso o diálogo tem DOIS
 * passos — (1) digitar o novo valor, (2) uma tela de "tem certeza?" mostrando
 * ANTIGO → NOVO e o efeito (Price novo, grandfathering) antes de confirmar.
 *
 * Erros são distinguidos como a SPEC pede:
 *   - erro do Stripe (502) aparece com destaque próprio ("O Stripe recusou"),
 *     separado de validação — e o usuário pode tentar de novo no mesmo passo;
 *   - valor implausível (422) volta para o passo de edição;
 *   - inconsistência crítica (500, Price órfão) tem aviso próprio de "não repita".
 *
 * Sucesso → fecha o diálogo, mostra o NOVO price_id/lookup_key imediatamente e
 * `router.refresh()` reexecuta o server component (o card reflete o novo preço).
 *
 * `requestId` (UUID) nasce ao entrar no passo de confirmação e é REUSADO em
 * retentativas do mesmo passo (idempotência: não cria Price duplicado); voltar e
 * revisar de novo gera um requestId novo.
 */

type Step = "form" | "confirm";

export function PlanPriceEditor({
  plan,
  planName,
  interval,
  intervalLabel,
  currentUnitAmountCents,
  currentSource,
}: {
  plan: PlanId;
  planName: string;
  interval: BillingInterval;
  intervalLabel: string;
  currentUnitAmountCents: number;
  currentSource: "db" | "fallback";
}) {
  const router = useRouter();
  const priceId = useId();

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("form");
  const [isPending, startTransition] = useTransition();

  // Valor digitado em REAIS (string do input controlado).
  const [reais, setReais] = useState("");
  const [requestId, setRequestId] = useState<string | null>(null);

  const [fieldError, setFieldError] = useState<string | null>(null);
  const [stripeError, setStripeError] = useState<string | null>(null);
  const [criticalError, setCriticalError] = useState<string | null>(null);

  const [success, setSuccess] = useState<{ priceId: string; lookupKey: string } | null>(null);

  // Reais → centavos, robusto a vírgula e espaços. NaN quando vazio/malformado.
  const newCents = reaisToCents(reais);
  const newCentsValid = Number.isInteger(newCents) && newCents > 0;

  function resetForm() {
    setStep("form");
    setReais((currentUnitAmountCents / 100).toString());
    setRequestId(null);
    setFieldError(null);
    setStripeError(null);
    setCriticalError(null);
  }

  function onOpenChange(next: boolean) {
    if (next) resetForm();
    setOpen(next);
  }

  function goToConfirm(event: React.FormEvent) {
    event.preventDefault();
    setFieldError(null);
    if (!newCentsValid) {
      setFieldError("Informe um valor maior que zero (ex.: 449,00).");
      return;
    }
    // Nonce da operação: fixado ao entrar na confirmação, reusado em retry.
    setRequestId(crypto.randomUUID());
    setStripeError(null);
    setCriticalError(null);
    setStep("confirm");
  }

  function onConfirm() {
    if (!newCentsValid || !requestId) return;
    setStripeError(null);
    setCriticalError(null);

    startTransition(async () => {
      const result = await updatePlanPricing({
        plan,
        interval,
        newUnitAmountCents: newCents,
        requestId,
      });

      if (result.ok) {
        setOpen(false);
        setSuccess({ priceId: result.data.newStripePriceId, lookupKey: result.data.newLookupKey });
        router.refresh();
        return;
      }

      if (result.code === "bad_gateway") {
        // Erro do Stripe: distinto, permanece no passo de confirmação para retry.
        setStripeError(result.error);
        return;
      }
      if (result.code === "internal") {
        setCriticalError(result.error);
        return;
      }
      // validation/unprocessable: valor implausível → volta ao passo de edição.
      setFieldError(result.error);
      setStep("form");
    });
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogTrigger asChild>
          <Button type="button" variant="secondary" size="md">
            <Pencil aria-hidden className="size-4" strokeWidth={1.5} />
            Editar preço
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Preço {intervalLabel.toLowerCase()} — {planName}
            </DialogTitle>
            <DialogDescription>
              Mudar o preço cria um Price novo no Stripe e sincroniza a nossa cópia.
              Assinaturas ativas continuam no preço antigo.
            </DialogDescription>
          </DialogHeader>

          {step === "form" ? (
            <form onSubmit={goToConfirm} noValidate className="flex flex-col gap-4">
              <div className="flex flex-col gap-1 rounded-md border border-border bg-surface-2 px-3 py-2 text-small">
                <span className="text-text-2">Preço atual</span>
                <span className="text-body font-semibold text-text">
                  {formatBRL(currentUnitAmountCents)}
                  {currentSource === "fallback" && (
                    <span className="ml-2 text-xs font-normal text-muted">
                      (padrão, ainda não sincronizado)
                    </span>
                  )}
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor={priceId} required>
                  Novo preço (R$)
                </Label>
                <Input
                  id={priceId}
                  type="number"
                  inputMode="decimal"
                  min={0.01}
                  step={0.01}
                  placeholder="Ex.: 449,00"
                  value={reais}
                  onChange={(e) => setReais(e.target.value)}
                  aria-invalid={fieldError ? true : undefined}
                  aria-describedby={fieldError ? `${priceId}-error` : `${priceId}-preview`}
                />
                {fieldError ? (
                  <p id={`${priceId}-error`} className="text-small text-danger">
                    {fieldError}
                  </p>
                ) : (
                  <p id={`${priceId}-preview`} className="text-xs text-text-2">
                    {newCentsValid
                      ? `Será cobrado ${formatBRL(newCents)} por ciclo.`
                      : "Informe o valor em reais."}
                  </p>
                )}
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  onClick={() => setOpen(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" size="md" disabled={!newCentsValid}>
                  Revisar mudança
                  <ArrowRight aria-hidden className="size-4" strokeWidth={1.5} />
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <div className="flex flex-col gap-4">
              {stripeError && (
                <Alert variant="destructive">
                  <CircleAlert aria-hidden />
                  <AlertTitle>O Stripe recusou a operação</AlertTitle>
                  <AlertDescription>
                    {stripeError} Nada foi alterado no catálogo — você pode tentar de novo.
                  </AlertDescription>
                </Alert>
              )}
              {criticalError && (
                <Alert variant="destructive">
                  <TriangleAlert aria-hidden />
                  <AlertTitle>Inconsistência registrada</AlertTitle>
                  <AlertDescription>{criticalError}</AlertDescription>
                </Alert>
              )}

              <div className="flex items-center justify-between gap-3 rounded-md border border-border px-4 py-3">
                <div className="flex flex-col">
                  <span className="text-xs text-text-2">Atual</span>
                  <span className="text-body font-semibold text-text">
                    {formatBRL(currentUnitAmountCents)}
                  </span>
                </div>
                <ArrowRight aria-hidden className="size-5 text-muted" strokeWidth={1.5} />
                <div className="flex flex-col items-end">
                  <span className="text-xs text-text-2">Novo</span>
                  <span className="text-body font-semibold text-primary">
                    {formatBRL(newCents)}
                  </span>
                </div>
              </div>

              <Alert variant="default">
                <TriangleAlert aria-hidden />
                <AlertDescription>
                  Isto cria um Price novo no Stripe (ação irreversível), registrado só no
                  catálogo do Admin. Enquanto o web não ler o preço do banco (D9), a
                  cobrança e a exibição para o cliente continuam no valor atual. Assinaturas
                  ativas seguem no preço antigo.
                </AlertDescription>
              </Alert>

              <DialogFooter>
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  disabled={isPending}
                  onClick={() => setStep("form")}
                >
                  Voltar
                </Button>
                <Button type="button" size="md" loading={isPending} onClick={onConfirm}>
                  Confirmar e criar Price
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {success && (
        <Alert
          variant="default"
          className="w-full border-primary/30 bg-[color-mix(in_srgb,var(--mint)_18%,var(--surface))]"
        >
          <CircleCheck aria-hidden className="text-primary" />
          <AlertTitle className="text-primary">Preço atualizado</AlertTitle>
          <AlertDescription className="flex flex-col gap-0.5 text-primary">
            <span className="break-all font-mono text-xs">price_id: {success.priceId}</span>
            <span className="break-all font-mono text-xs">
              lookup_key: {success.lookupKey}
            </span>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

/**
 * Reais (string do input) → centavos inteiros. Aceita vírgula ou ponto decimal;
 * devolve `NaN` para vazio/malformado. `Math.round` fecha o erro de ponto
 * flutuante (ex.: 449.99 * 100 = 44998.9999… → 44999).
 */
function reaisToCents(input: string): number {
  const normalized = input.trim().replace(/\s/g, "").replace(",", ".");
  if (normalized === "") return Number.NaN;
  const value = Number(normalized);
  if (!Number.isFinite(value)) return Number.NaN;
  return Math.round(value * 100);
}
