"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, SlidersHorizontal } from "lucide-react";
import { Alert, AlertDescription } from "@repo/ui/alert";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import {
  ENTITLEMENTS,
  ENTITLEMENT_KEYS,
  type EntitlementKey,
  type EntitlementValue,
  type PlanId,
} from "@repo/contracts";
import { updatePlanEntitlement } from "@/lib/actions/plans";
import type { PlanEntitlementView } from "@/lib/business-data-access";

/**
 * Editor de CAPACIDADE de um plano (US7, Feature 6.4/6.5). Reusa `PlanEntitlement`
 * — muda o valor da capacidade para o plano INTEIRO (não por cliente; isso é o
 * override do detalhe do cliente, US5).
 *
 * Diálogo com chave, novo valor (número / ilimitado / não se aplica) e sem
 * motivo (é catálogo, não exceção). A coerência entre chaves (`max_doctors` <
 * `included_doctors`) é validada no servidor → 422, exibida clara no diálogo,
 * distinta da validação de forma. Sucesso → refresh do server component (o card
 * mostra o novo valor) + aviso de sucesso.
 */

type ValueMode = "numero" | "ilimitado" | "nao_aplica";

const MODE_LABEL: Record<ValueMode, string> = {
  numero: "Número específico",
  ilimitado: "Ilimitado",
  nao_aplica: "Não se aplica",
};

function modeFromValue(v: EntitlementValue): { mode: ValueMode; numberValue: string } {
  if (v === "unlimited") return { mode: "ilimitado", numberValue: "" };
  if (v === null) return { mode: "nao_aplica", numberValue: "" };
  return { mode: "numero", numberValue: String(v) };
}

export function PlanEntitlementEditor({
  plan,
  planName,
  entitlements,
}: {
  plan: PlanId;
  planName: string;
  entitlements: PlanEntitlementView[];
}) {
  const router = useRouter();
  const keyId = useId();
  const modeId = useId();
  const numberId = useId();

  const valueByKey = new Map(entitlements.map((e) => [e.key, e.value] as const));

  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const [entKey, setEntKey] = useState<EntitlementKey>("ai_consults_per_month");
  const [mode, setMode] = useState<ValueMode>("numero");
  const [numberValue, setNumberValue] = useState("");

  const [numberError, setNumberError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function resetFor(key: EntitlementKey) {
    const derived = modeFromValue(valueByKey.get(key) ?? null);
    setEntKey(key);
    setMode(derived.mode);
    setNumberValue(derived.numberValue);
    setNumberError(null);
    setFormError(null);
  }

  function onOpenChange(next: boolean) {
    if (next) resetFor(entKey);
    setOpen(next);
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setNumberError(null);
    setFormError(null);

    let value: EntitlementValue;
    if (mode === "ilimitado") {
      value = "unlimited";
    } else if (mode === "nao_aplica") {
      value = null;
    } else {
      const parsed = Number.parseInt(numberValue.trim(), 10);
      if (!Number.isFinite(parsed) || String(parsed) !== numberValue.trim() || parsed < 0) {
        setNumberError("Informe um número inteiro ≥ 0.");
        return;
      }
      value = parsed;
    }

    startTransition(async () => {
      const result = await updatePlanEntitlement({ plan, key: entKey, value });

      if (result.ok) {
        setOpen(false);
        setSuccess(
          `"${ENTITLEMENTS[entKey].label}" do plano ${planName} agora é ${ENTITLEMENTS[entKey].format(result.data.value)}.`,
        );
        router.refresh();
        return;
      }
      // 422 (coerência) e demais erros do servidor: claros no diálogo.
      setFormError(result.error);
    });
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogTrigger asChild>
          <Button type="button" variant="secondary" size="sm">
            <SlidersHorizontal aria-hidden className="size-4" strokeWidth={1.5} />
            Editar capacidade
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Capacidade — {planName}</DialogTitle>
            <DialogDescription>
              Muda o valor para o plano inteiro. Vale para todos os clientes nesse
              plano (exceto quem tem exceção própria).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
            {formError && (
              <Alert variant="destructive">
                <CircleAlert aria-hidden />
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}

            <div className="flex flex-col gap-1.5">
              <Label id={`${keyId}-label`}>Capacidade</Label>
              <Select
                value={entKey}
                onValueChange={(next) => resetFor(next as EntitlementKey)}
                disabled={isPending}
              >
                <SelectTrigger id={keyId} aria-labelledby={`${keyId}-label`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ENTITLEMENT_KEYS.map((key) => (
                    <SelectItem key={key} value={key}>
                      {ENTITLEMENTS[key].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-text-2">{ENTITLEMENTS[entKey].description}</p>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label id={`${modeId}-label`}>Novo valor</Label>
              <Select
                value={mode}
                onValueChange={(next) => {
                  setMode(next as ValueMode);
                  setNumberError(null);
                }}
                disabled={isPending}
              >
                <SelectTrigger id={modeId} aria-labelledby={`${modeId}-label`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(MODE_LABEL) as ValueMode[]).map((m) => (
                    <SelectItem key={m} value={m}>
                      {MODE_LABEL[m]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {mode === "numero" && (
                <div className="mt-1 flex flex-col gap-1.5">
                  <Input
                    id={numberId}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    placeholder="Ex.: 200"
                    aria-label="Valor numérico"
                    value={numberValue}
                    onChange={(e) => setNumberValue(e.target.value)}
                    disabled={isPending}
                    aria-invalid={numberError ? true : undefined}
                    aria-describedby={numberError ? `${numberId}-error` : undefined}
                  />
                  {numberError && (
                    <p id={`${numberId}-error`} className="text-small text-danger">
                      {numberError}
                    </p>
                  )}
                </div>
              )}
              {mode === "nao_aplica" && (
                <p className="text-xs text-text-2">
                  A capacidade deixa de valer para este plano (ex.: plano sem médico
                  adicional).
                </p>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                size="md"
                disabled={isPending}
                onClick={() => setOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" size="md" loading={isPending}>
                Salvar capacidade
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {success && (
        <Alert
          variant="default"
          className="w-full border-primary/30 bg-[color-mix(in_srgb,var(--mint)_18%,var(--surface))] text-primary"
        >
          <CircleCheck aria-hidden />
          <AlertDescription className="text-primary">{success}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
