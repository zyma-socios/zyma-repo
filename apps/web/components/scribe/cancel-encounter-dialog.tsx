"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import {
  CANCEL_REASON_LABEL,
  CancelReasonSchema,
  type CancelReason,
} from "@repo/contracts";
import { cancellationOutcome } from "@repo/core";
import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Label } from "@repo/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { Textarea } from "@repo/ui/textarea";
import { cancelEncounter } from "@/lib/actions/prontuario";

/**
 * Cancelamento de encontro (Épico 30).
 *
 * O ponto desta tela é o AVISO, não o formulário: os dois casos de borda têm
 * consequências opostas — um descarta o rascunho para sempre, o outro preserva
 * um registro clínico — e o usuário precisa saber qual dos dois vai acontecer
 * ANTES de clicar. O texto vem de `cancellationOutcome`, a mesma função que o
 * servidor usa para decidir; tela e servidor não podem contar histórias
 * diferentes sobre o destino de um prontuário.
 */
export function CancelEncounterDialog({
  sessionId,
  hasApprovedEntry,
  open,
  onOpenChange,
}: {
  sessionId: string;
  /** Já existe prontuário aprovado neste encontro? */
  hasApprovedEntry: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [reason, setReason] = useState<CancelReason | "">("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);

  const outcome = cancellationOutcome({ hasApprovedEntry, alreadyCanceled: false });
  const needsNote = reason === "OUTRO";
  const canSubmit = !!reason && (!needsNote || note.trim().length > 0);

  async function submit() {
    if (!canSubmit) return;
    setPending(true);
    const res = await cancelEncounter({
      sessionId,
      reason,
      note: note.trim() || undefined,
    });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Encontro cancelado.");
    onOpenChange(false);
    router.push("/encontros");
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-text">Cancelar este encontro?</DialogTitle>
          <DialogDescription>
            O motivo fica registrado na trilha de auditoria da clínica.
          </DialogDescription>
        </DialogHeader>

        {/*
          O aviso vem ANTES dos campos, e não como nota de rodapé: é a
          informação que muda a decisão. Fundo de aviso porque as duas
          consequências são irreversíveis, cada uma à sua maneira.
        */}
        <div className="flex gap-2.5 rounded-lg border border-warning/40 bg-surface-warning p-3">
          <TriangleAlert
            aria-hidden
            className="mt-0.5 size-4 shrink-0 text-warning"
            strokeWidth={1.5}
          />
          <p className="text-small leading-relaxed text-text">{outcome.warning}</p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cancel-reason">Motivo</Label>
          <Select
            value={reason || undefined}
            onValueChange={(v) => setReason(v as CancelReason)}
          >
            <SelectTrigger id="cancel-reason">
              <SelectValue placeholder="Escolha o motivo" />
            </SelectTrigger>
            <SelectContent>
              {CancelReasonSchema.options.map((r) => (
                <SelectItem key={r} value={r}>
                  {CANCEL_REASON_LABEL[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {needsNote && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cancel-note">Descreva o motivo</Label>
            <Textarea
              id="cancel-note"
              rows={3}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="O que aconteceu."
            />
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Voltar
          </Button>
          {/* Rótulo diz o que o botão FAZ, não "OK". */}
          <Button
            type="button"
            variant="destructive"
            loading={pending}
            disabled={!canSubmit}
            onClick={submit}
          >
            Cancelar encontro
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
