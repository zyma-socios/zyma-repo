"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@repo/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { CircleAlert } from "lucide-react";
import {
  SUPPORT_QUEUE_PRIORITY,
  SUPPORT_STATUS_LABEL,
  type SupportStatus,
} from "@repo/contracts";
import { assignSupportTicket, changeSupportStatus } from "@/lib/actions/support";

/**
 * As duas ações do cabeçalho do chamado: MUDAR O ESTADO e ATRIBUIR (Feature
 * 3.3, caso positivo 2).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * FECHAR PEDE CONFIRMAÇÃO; O RESTO NÃO
 *
 * Fechar é o único estado que ENCERRA a conversa do ponto de vista da fila —
 * some do "aguardando" e deixa de puxar o olho de quem varre. Fechar por engano
 * é a forma mais provável de um chamado sumir sem resposta, que é exatamente o
 * defeito que este sprint veio corrigir. Os outros três estados são reversíveis
 * de graça e uma confirmação neles só ensinaria a clicar em "confirmar" sem ler.
 *
 * O caso alternativo da SPEC é explícito: "E se o admin fechar sem responder:
 * permitido, com confirmação na UI."
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A ATRIBUIÇÃO NÃO PROMETE EXCLUSIVIDADE (DIV4)
 *
 * Não há lock: dois admins podem responder o mesmo chamado, e as duas mensagens
 * entram na thread em ordem. O seletor MOSTRA quem pegou — que é o que evita o
 * trabalho duplicado sem custo de coordenação — e a copy não diz "reservado".
 * Prometer exclusividade sem ter é pior que não ter.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * FALHA DE TRANSPORTE (B35) TAMBÉM AQUI
 *
 * Os dois handlers têm `try/catch` em volta do `await` da action, não só o
 * tratamento do `{ ok:false }`. Sem ele, uma rede caindo deixaria o seletor
 * travado em `aria-busy` para sempre, e o estado na tela discordaria do banco
 * sem nada dizendo por quê.
 */
const SEM_RESPONSAVEL = "ninguem";

/** Ver `announcement-filters.tsx`: opacidade no CONTEÚDO, nunca na caixa. */
const GATILHO_PENDENTE = "aria-busy:[&>span]:opacity-70 aria-busy:[&>svg]:opacity-70";

const FALHA_DE_TRANSPORTE =
  "Não foi possível aplicar a mudança. Tente de novo em instantes.";

export function TicketActions({
  ticketId,
  status,
  assignedAdminId,
  admins,
}: {
  ticketId: string;
  status: SupportStatus;
  assignedAdminId: string | null;
  admins: { id: string; nome: string }[];
}) {
  const router = useRouter();
  const statusId = useId();
  const responsavelId = useId();
  const [erro, setErro] = useState<string | null>(null);
  const [confirmandoFechar, setConfirmandoFechar] = useState(false);
  const [isPending, startTransition] = useTransition();

  async function aplicarStatus(novo: SupportStatus) {
    setErro(null);
    try {
      const resultado = await changeSupportStatus({ ticketId, status: novo });
      if (!resultado.ok) {
        setErro(resultado.error);
        return;
      }
      startTransition(() => router.refresh());
    } catch {
      setErro(FALHA_DE_TRANSPORTE);
    }
  }

  async function aplicarResponsavel(valor: string) {
    setErro(null);
    try {
      const resultado = await assignSupportTicket({
        ticketId,
        adminUserId: valor === SEM_RESPONSAVEL ? null : valor,
      });
      if (!resultado.ok) {
        setErro(resultado.error);
        return;
      }
      startTransition(() => router.refresh());
    } catch {
      setErro(FALHA_DE_TRANSPORTE);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="flex flex-col gap-1.5">
          <label id={statusId} className="text-small font-medium text-text-2">
            Estado do chamado
          </label>
          <Select
            value={status}
            onValueChange={(v) => {
              const novo = v as SupportStatus;
              if (novo === status) return;
              // Fechar passa pelo diálogo; o resto aplica direto.
              if (novo === "FECHADO") {
                setConfirmandoFechar(true);
                return;
              }
              void aplicarStatus(novo);
            }}
          >
            <SelectTrigger
              aria-labelledby={statusId}
              aria-busy={isPending}
              className={`w-full sm:w-52 ${GATILHO_PENDENTE}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SUPPORT_QUEUE_PRIORITY.map((s) => (
                <SelectItem key={s} value={s}>
                  {SUPPORT_STATUS_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label id={responsavelId} className="text-small font-medium text-text-2">
            Responsável
          </label>
          <Select
            value={assignedAdminId ?? SEM_RESPONSAVEL}
            onValueChange={(v) => void aplicarResponsavel(v)}
          >
            <SelectTrigger
              aria-labelledby={responsavelId}
              aria-busy={isPending}
              className={`w-full sm:w-56 ${GATILHO_PENDENTE}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {/* "Ninguém" e não "—": num painel sem lock, saber que o chamado
                  está SEM dono é a informação que evita duas pessoas
                  respondendo o mesmo. */}
              <SelectItem value={SEM_RESPONSAVEL}>Ninguém</SelectItem>
              {admins.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {erro ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle>A mudança não foi aplicada</AlertTitle>
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      ) : null}

      <AlertDialog open={confirmandoFechar} onOpenChange={setConfirmandoFechar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Fechar este chamado?</AlertDialogTitle>
            <AlertDialogDescription>
              Ele sai da fila e deixa de aparecer como aguardando. A conversa
              continua visível para a clínica, e se ela responder o chamado
              REABRE e volta para cá — fechar não encerra o assunto à força.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmandoFechar(false);
                void aplicarStatus("FECHADO");
              }}
            >
              Fechar chamado
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
