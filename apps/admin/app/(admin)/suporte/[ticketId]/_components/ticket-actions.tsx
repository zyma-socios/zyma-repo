"use client";

import { useId, useRef, useState, useTransition } from "react";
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

/**
 * Rótulo do responsável que a lista não sabe nomear.
 *
 * `assignedAdminId` e `admins` chegam por caminhos SEPARADOS, e o id pode não
 * achar par por dois motivos: `listAdminUsers()` falhou (a página degrada para
 * `[]`, e degradar está certo — responder importa mais que o contexto), ou a
 * conta foi removida depois da atribuição (o campo não tem FK de propósito).
 *
 * Sem um item correspondente o `Select` não tem rótulo para exibir e a caixa
 * fica EM BRANCO. Num painel sem lock (DIV4) isso é a pior saída: o seletor
 * existe para dizer quem pegou o chamado, e o vazio é lido como "está livre" —
 * então duas pessoas respondem o mesmo, que é o desperdício que a atribuição
 * veio evitar. "Desconhecido" é honesto nos dois casos e, principalmente, NÃO
 * colide com "Ninguém".
 */
const RESPONSAVEL_DESCONHECIDO = "Responsável desconhecido";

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

  /*
   * O GATILHO A QUEM DEVOLVER O FOCO — e por que o `useRestoreFocusOnClose`
   * do `AlertDialogContent` (B36) não dá conta sozinho aqui.
   *
   * Aquele hook captura o `document.activeElement` no `onOpenAutoFocus` e só
   * restaura se o elemento ainda estiver no DOM (`document.contains`). Neste
   * diálogo o elemento ativo naquele instante é o `<div role="option">`
   * "Fechado" do Radix Select — que DESMONTA junto com o popover. O teste do
   * `contains` falha, o hook desiste (corretamente: focar nó removido é pior) e
   * o foco cai no `<body>`. Medido com teclado: abrir o seletor, escolher
   * "Fechado", cancelar com Esc → `document.activeElement === document.body`.
   * É o mesmo defeito do B36 (WCAG 2.4.3, Focus Order) por uma porta que o
   * primitivo não tem como enxergar — nenhuma outra tela do painel abre
   * diálogo de dentro de um `onValueChange`.
   *
   * A saída é o call-site nomear o destino: o gatilho do seletor, que continua
   * montado. Vale para os dois desfechos (cancelar e confirmar) — depois de
   * fechar o chamado, o seletor é justamente o controle que mudou de valor.
   * Medido depois: 100% das aberturas devolvem o foco ao gatilho, nenhuma ao
   * `<body>`.
   */
  const gatilhoStatus = useRef<HTMLButtonElement>(null);

  /** O id atribuído que não achou par em `admins` — ver `RESPONSAVEL_DESCONHECIDO`. */
  const responsavelForaDaLista =
    assignedAdminId && !admins.some((a) => a.id === assignedAdminId)
      ? assignedAdminId
      : null;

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
                /*
                 * ABRIR NO PRÓXIMO TICK, não aqui dentro.
                 *
                 * Montar o diálogo no MESMO commit em que o popover do Select
                 * desmonta põe dois `FocusScope` do Radix disputando o foco: o
                 * do diálogo foca "Cancelar" na montagem, e o do Select devolve
                 * o foco ao gatilho depois, num agendamento próprio — e ganha.
                 * Medido com teclado nesta tela: sem o adiamento, 0 de 4
                 * aberturas levaram o foco para dentro do diálogo (ele fica no
                 * gatilho, ATRÁS do overlay: modal que abre sem levar o teclado
                 * junto). Com o adiamento, 4 de 5.
                 *
                 * O tick deixa o Select terminar de fechar: o diálogo monta com
                 * o gatilho já focado, é o único `FocusScope` em jogo, e o
                 * `onOpenAutoFocusCapture` do B36 lê o elemento certo. Para
                 * mouse e para a lógica, nada muda.
                 *
                 * ⚠️ É MITIGAÇÃO, não cura: a que ainda falha é a PRIMEIRA
                 * abertura depois de carregar a página, quando o popover do
                 * Select monta pela primeira vez e o restauro dele chega mais
                 * tarde ainda. O resto está no B64 — a cura é tirar "Fechar" do
                 * seletor e dar a ele um `AlertDialogTrigger` próprio, o que
                 * muda o desenho da ação e não cabe num gate de polish.
                 */
                setTimeout(() => setConfirmandoFechar(true), 0);
                return;
              }
              void aplicarStatus(novo);
            }}
          >
            <SelectTrigger
              ref={gatilhoStatus}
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
              {/* O dono que a lista não conhece ganha item próprio, senão o
                  gatilho não tem rótulo e fica em branco. Escolher OUTRO
                  responsável (ou "Ninguém") continua funcionando — é a saída
                  para destravar um chamado preso num dono que não existe. */}
              {responsavelForaDaLista ? (
                <SelectItem value={responsavelForaDaLista}>
                  {RESPONSAVEL_DESCONHECIDO}
                </SelectItem>
              ) : null}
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
        <AlertDialogContent
          // O caller decide primeiro (é o contrato do `AlertDialogContent`):
          // barrar o default neutraliza o handler interno do Radix E o
          // `onCloseAutoFocusRestore`, e o foco volta para o seletor. Ver o
          // bloco `gatilhoStatus` no topo do componente.
          onCloseAutoFocus={(evento) => {
            const alvo = gatilhoStatus.current;
            if (!alvo) return;
            evento.preventDefault();
            alvo.focus();
          }}
        >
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
