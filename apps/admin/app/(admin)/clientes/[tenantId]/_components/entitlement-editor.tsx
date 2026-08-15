"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, Pencil } from "lucide-react";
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
import { Textarea } from "@repo/ui/textarea";
import {
  ENTITLEMENTS,
  ENTITLEMENT_KEYS,
  type EntitlementKey,
  type EntitlementValue,
  type ResolvedEntitlements,
} from "@repo/contracts";
import { setEntitlementOverride } from "@/lib/actions/entitlements";

/**
 * Formulário de exceção de entitlement no detalhe do cliente (US5, Feature 5.2).
 *
 * Client component isolado: o resto do detalhe é server component. Abre um
 * diálogo com chave, novo valor e MOTIVO (obrigatório), chama a Server Action
 * `setEntitlementOverride` e, no sucesso, faz `router.refresh()` — o server
 * component reexecuta e o bloco "Capacidades" reflete o novo valor/origem SEM
 * recarregar a página (o estado deste componente, incluindo o aviso de sucesso,
 * sobrevive ao refresh porque ele não desmonta o cliente).
 *
 * Regras da tela que a SPEC crava:
 *   - motivo vazio nunca submete: o botão fica desabilitado E há erro inline —
 *     dupla trava, servidor é a autoridade final (400);
 *   - o valor tem três modos: número específico, ilimitado, ou herdar do plano
 *     (= null, remove o efeito da exceção);
 *   - erro do servidor aparece claro no diálogo, distinto da validação de campo;
 *   - loading fica no botão (não spinner de tela cheia).
 */

/** Modo do valor: casa com o contrato `number | "unlimited" | null`. */
type ValueMode = "numero" | "ilimitado" | "herdar";

const MODE_LABEL: Record<ValueMode, string> = {
  numero: "Número específico",
  ilimitado: "Ilimitado",
  herdar: "Herdar do plano (padrão)",
};

/** Deriva o estado inicial do formulário a partir do valor em vigor da chave. */
function modeFromValue(v: EntitlementValue): { mode: ValueMode; numberValue: string } {
  if (v === "unlimited") return { mode: "ilimitado", numberValue: "" };
  if (v === null) return { mode: "herdar", numberValue: "" };
  return { mode: "numero", numberValue: String(v) };
}

export function EntitlementEditor({
  tenantId,
  currentValues,
}: {
  tenantId: string;
  /** Valores resolvidos em vigor (plano + exceção), para pré-preencher a edição. */
  currentValues: ResolvedEntitlements;
}) {
  const router = useRouter();
  const keyId = useId();
  const modeId = useId();
  const numberId = useId();
  const reasonId = useId();

  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const [entKey, setEntKey] = useState<EntitlementKey>("ai_consults_per_month");
  const [mode, setMode] = useState<ValueMode>("numero");
  const [numberValue, setNumberValue] = useState("");
  const [reason, setReason] = useState("");

  const [numberError, setNumberError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const reasonEmpty = reason.trim().length === 0;

  /** Reinicia o formulário para a chave dada (pré-preenche valor, limpa motivo). */
  function resetFor(key: EntitlementKey) {
    const derived = modeFromValue(currentValues[key]);
    setEntKey(key);
    setMode(derived.mode);
    setNumberValue(derived.numberValue);
    setReason("");
    setNumberError(null);
    setReasonError(null);
    setFormError(null);
  }

  function onOpenChange(next: boolean) {
    if (next) resetFor(entKey);
    setOpen(next);
  }

  function onKeyChange(next: string) {
    resetFor(next as EntitlementKey);
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setNumberError(null);
    setReasonError(null);
    setFormError(null);

    // Validação de campo na borda do cliente (o servidor revalida tudo).
    let invalid = false;
    if (reasonEmpty) {
      setReasonError("Informe o motivo da exceção.");
      invalid = true;
    }

    let value: EntitlementValue;
    if (mode === "ilimitado") {
      value = "unlimited";
    } else if (mode === "herdar") {
      value = null;
    } else {
      const parsed = Number.parseInt(numberValue.trim(), 10);
      if (!Number.isFinite(parsed) || String(parsed) !== numberValue.trim()) {
        setNumberError("Informe um número inteiro.");
        invalid = true;
      }
      value = parsed;
    }
    if (invalid) return;

    startTransition(async () => {
      const result = await setEntitlementOverride({
        tenantId,
        key: entKey,
        value,
        reason: reason.trim(),
      });

      if (result.ok) {
        setOpen(false);
        setReason("");
        setSuccess(
          `Exceção de "${ENTITLEMENTS[entKey].label}" salva. Novo valor em vigor: ${ENTITLEMENTS[entKey].format(result.data.value)}.`,
        );
        // Reexecuta o server component → o bloco "Capacidades" mostra o novo
        // valor/origem sem reload.
        router.refresh();
        return;
      }

      // Erro do servidor: fica no diálogo, claro e distinto da validação de campo.
      setFormError(result.error);
    });
  }

  return (
    <div className="flex w-full flex-col gap-3 sm:w-auto sm:items-start">
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogTrigger asChild>
          <Button
            type="button"
            variant="secondary"
            size="lg" /* B106 — ver a nota em `suspension-dialog.tsx`. */
            aria-label="Editar exceção"
            className="w-full sm:w-auto"
          >
            <Pencil aria-hidden className="size-4" strokeWidth={1.5} />
            {/* Rótulo curto até `sm` — ver a nota em `suspension-dialog.tsx`. */}
            <span className="sm:hidden">Editar</span>
            <span className="hidden sm:inline">Editar exceção</span>
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Exceção de entitlement</DialogTitle>
            <DialogDescription>
              Sobrescreve o valor do plano só para este cliente. O motivo fica
              registrado na auditoria.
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
              <Select value={entKey} onValueChange={onKeyChange} disabled={isPending}>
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
                    placeholder="Ex.: 500"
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
              {mode === "herdar" && (
                <p className="text-xs text-text-2">
                  Remove a exceção: o cliente volta a seguir o valor do plano.
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor={reasonId} required>
                Motivo
              </Label>
              <Textarea
                id={reasonId}
                placeholder="Ex.: cliente negociou 500 consultas no contrato anual."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={isPending}
                maxLength={500}
                aria-required
                aria-invalid={reasonError ? true : undefined}
                aria-describedby={reasonError ? `${reasonId}-error` : undefined}
              />
              {reasonError && (
                <p id={`${reasonId}-error`} className="text-small text-danger">
                  {reasonError}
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
                Salvar exceção
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {success && (
        // B111: a receita do `color-mix` virou `variant="success"` no design
        // system. Mesmo pixel, e agora com um dono só.
        <Alert variant="success" className="w-full">
          <CircleCheck aria-hidden />
          <AlertDescription>{success}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
