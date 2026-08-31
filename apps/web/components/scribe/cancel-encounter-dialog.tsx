"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import {
  CANCELAMENTO_SEM_CONFIRMACAO,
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
import { chamarAction } from "@/lib/chamar-action";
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

  /**
   * ☠️ HANDLER CUJO CAMINHO FELIZ NAVEGA — a subclasse nomeada no docblock do
   * `connect()` (`signature-panel.tsx`). **B446**, fatia 4a.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * O QUE MUDOU: a chamada passa pelo `chamarAction`, que **nunca rejeita**.
   * Server action falha também ANTES de chegar ao servidor (rede caiu, deploy
   * trocou no meio, resposta não desserializa), e aí não existe `{ ok: false }`
   * que chegue — existe uma promessa descartada, um botão preso e o médico sem
   * nada na tela.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * 🔴 A TRAVA CAI EM TODOS OS DESFECHOS, INCLUSIVE NO SUCESSO — e aqui a
   * resposta é a OPOSTA à do `connect()`.
   *
   * A pergunta da subclasse é *o componente sobrevive à navegação?*. Duas
   * medições (28/08/2026, `next@16.2.12`, lidas do pacote instalado):
   *
   *   • `router.push` é `startTransition(() => dispatchNavigateAction(…))`
   *     (`app-router-instance.js:343-354`) — retorna na hora e **não desmonta
   *     nada**. A tela antiga fica montada e interativa enquanto a transição
   *     pende.
   *   • O caminho feliz daqui chama `onOpenChange(false)` ANTES de navegar, e o
   *     `DialogContent` do Radix desmonta — o **botão sai do documento**, medido
   *     na grade. Mas o COMPONENTE fica, com o `pending` dele.
   *
   * ⛔ Por isso o `setPending(false)` fica onde está, antes do desvio: com a
   * trava presa, quem reabrir o diálogo durante a transição encontra um botão
   * morto em "Carregando…". No `connect()` a trava permanece porque
   * `window.location.href` entrega a página ao navegador e um segundo clique
   * começaria uma segunda autorização no PSC; aqui não há artefato a duplicar —
   * `cancellationOutcome` recusa `alreadyCanceled`, então repetir CONVERGE.
   * **Uniformizar os dois por simetria quebraria um dos dois lados.**
   */
  async function submit() {
    if (!canSubmit) return;
    setPending(true);
    const res = await chamarAction(
      () => cancelEncounter({ sessionId, reason, note: note.trim() || undefined }),
      {
        /* LEITURA apesar do verbo: repetir converge, não cria segundo
           cancelamento. Sem gesto — não há o que conferir numa tela que está
           indo embora, e a própria recusa da segunda tentativa é a resposta. */
        semResposta: CANCELAMENTO_SEM_CONFIRMACAO,
        rotulo: "cancelar-encontro",
      },
    );
    setPending(false);
    if (!res || !res.ok) {
      /* `null` quer dizer *o médico já foi avisado pelo helper* — um segundo
         toast aqui seria a mesma janela contada duas vezes. */
      if (res) toast.error(res.error);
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
