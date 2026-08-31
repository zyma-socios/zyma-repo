"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Lock, PenLine } from "lucide-react";
import { toast } from "sonner";
import { ALTERACAO_SEM_CONFIRMACAO } from "@repo/contracts";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import { Label } from "@repo/ui/label";
import { Textarea } from "@repo/ui/textarea";
import { chamarAction } from "@/lib/chamar-action";
import { addAddendum } from "@/lib/actions/prontuario";
import { InfoHint } from "@/components/dashboard/info-hint";

export interface AddendumRow {
  id: string;
  text: string;
  createdAtISO: string;
  authorName: string | null;
}

/**
 * Adendos do prontuário (Épico 30).
 *
 * A tela precisa dizer três coisas que o usuário não adivinha: que o texto
 * original NÃO muda, que o adendo é permanente, e por que a edição direta
 * sumiu. Um campo de texto solto com "Salvar" não diz nenhuma delas — e este
 * é um registro médico-legal.
 */
export function AddendumPanel({
  entryId,
  addenda,
  lockReason,
  canWrite,
}: {
  entryId: string;
  addenda: AddendumRow[];
  /** Por que travou: muda a explicação, não só o texto do botão. */
  lockReason: "PRAZO_EXPIRADO" | "ASSINADO_ICP";
  /** Autor do encontro (trava do Épico 14). Quem não é, só lê. */
  canWrite: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);

  /**
   * ☠️ ADENDO É APPEND, E O ARTEFATO DUPLICADO NÃO TEM VOLTA. **B446**, fatia 4b.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * O QUE MUDOU: a chamada passa pelo `chamarAction`, que **nunca rejeita**. Sem
   * ele, a promessa rejeitada deixava o médico sem toast nenhum e com o botão
   * preso — e este é o call-site em que a conclusão errada custa mais caro.
   *
   * 🔴 **CLASSE DE ESCRITA, sem atenuante nenhum.** `addAddendum` faz
   * `prontuarioAddendum.create` **incondicional** (não há checagem de "já
   * existe") mais uma linha de `AuditLog`. Repetir escreve o **segundo adendo**
   * num registro que este próprio painel anuncia como permanente — *"não pode
   * ser editado nem apagado depois de registrado"* — e que a CFM manda guardar.
   * Por isso a frase não afirma falha e não manda repetir: manda CONFERIR.
   *
   * ✅ **E aqui a instrução é executável de verdade**, ao contrário do furo
   * declarado da anamnese: a lista de adendos logo acima é renderizada direto da
   * prop `addenda`, que vem do servidor. O `router.refresh()` traz a lista nova,
   * e um adendo que tenha sido gravado APARECE nela antes do segundo clique.
   *
   * ⚠️ O formulário fica **ABERTO** na rejeição, de propósito: o texto digitado é
   * trabalho do médico e o desfecho é incerto. Fechá-lo custaria o texto sem
   * ganho nenhum — é a mesma escolha do `generate()` em `documents-panel.tsx`.
   */
  async function submit() {
    const trimmed = text.trim();
    if (trimmed.length < 10) return;
    setPending(true);
    const res = await chamarAction(() => addAddendum({ entryId, text: trimmed }), {
      semResposta: ALTERACAO_SEM_CONFIRMACAO,
      rotulo: "registrar-adendo",
      executarGesto: () => router.refresh(),
    });
    setPending(false);
    /* `null` quer dizer *o médico já foi avisado pelo helper*. */
    if (!res) return;
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Adendo registrado.");
    setText("");
    setOpen(false);
    router.refresh();
  }

  return (
    <Card className="flex flex-col gap-4 p-4">
      <div>
        <h2 className="flex items-center gap-1.5 text-h3 text-text">
          <Lock aria-hidden className="size-4 text-muted" strokeWidth={1.5} />
          Prontuário fechado
          <InfoHint label="Por que o prontuário fechou">
            O registro clínico é imutável depois de fechado. Correção posterior
            entra como adendo: o texto original permanece exatamente como foi
            aprovado, e a correção fica registrada com data e autor. É o que o
            Conselho Federal de Medicina prevê para retificação — o original
            nunca é apagado nem reescrito.
          </InfoHint>
        </h2>
        <p className="mt-1 text-small text-text-2">
          {lockReason === "ASSINADO_ICP"
            ? "Este prontuário foi assinado digitalmente. A partir daqui, correção só por adendo."
            : "A janela de 30 minutos para correção direta encerrou. A partir daqui, correção só por adendo."}
        </p>
      </div>

      {addenda.length > 0 && (
        <ol className="flex flex-col gap-3">
          {addenda.map((a) => (
            <li
              key={a.id}
              className="rounded-md border border-border bg-surface-2 p-3"
            >
              <p className="text-overline uppercase text-muted">
                {format(new Date(a.createdAtISO), "d 'de' MMMM 'de' yyyy · HH:mm", {
                  locale: ptBR,
                })}
                {a.authorName ? ` · ${a.authorName}` : ""}
              </p>
              {/* `whitespace-pre-wrap`: o médico escreve em parágrafos e a
                  quebra de linha dele é parte do registro. */}
              <p className="mt-1 whitespace-pre-wrap text-small text-text">{a.text}</p>
            </li>
          ))}
        </ol>
      )}

      {!canWrite ? (
        <p className="text-small text-muted">
          Somente quem conduziu o encontro pode adicionar adendo.
        </p>
      ) : open ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor="adendo-texto">Adendo</Label>
          <Textarea
            id="adendo-texto"
            rows={5}
            autoFocus
            placeholder="Ex.: onde se lê 10mg, leia-se 100mg. Erro de digitação identificado na conferência."
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <p className="text-small text-text-2">
            O adendo é permanente e não pode ser editado nem apagado depois de
            registrado. Para corrigir um adendo, escreve-se outro.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              loading={pending}
              disabled={text.trim().length < 10}
              onClick={submit}
            >
              Registrar adendo
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setOpen(false);
                setText("");
              }}
            >
              Cancelar
            </Button>
          </div>
          {text.trim().length > 0 && text.trim().length < 10 && (
            <p className="text-small text-text-2">
              Descreva a correção com pelo menos uma frase.
            </p>
          )}
        </div>
      ) : (
        <Button
          type="button"
          variant="secondary"
          size="md"
          className="self-start"
          onClick={() => setOpen(true)}
        >
          <PenLine aria-hidden className="size-4" strokeWidth={1.5} />
          Adicionar adendo
        </Button>
      )}
    </Card>
  );
}
