"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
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
  AlertDialogTrigger,
} from "@repo/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { CircleAlert, CircleCheck } from "lucide-react";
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
 * B64 — E POR ISSO FECHAR NÃO É UM ITEM DO SELETOR (sprint 1, SPEC-PRE-PENTEST)
 *
 * Até 17/08/2026 "Fechado" era a quarta opção do `Select`, e escolhê-la abria o
 * `AlertDialog` de dentro do `onValueChange`. Montar o diálogo no MESMO commit
 * em que o popover do Select desmonta põe dois `FocusScope` do Radix disputando
 * o foco, e o do Select ganha: o modal abria SEM levar o teclado junto, com o
 * foco parado no gatilho, ATRÁS do overlay. A mitigação era um temporizador de
 * zero milissegundo que adiava a abertura por um tick — e o comentário dela
 * dizia, com todas as letras, que a PRIMEIRA abertura depois de carregar a
 * página continuava falhando, porque naquela vez o popover monta pela primeira
 * vez e o restauro dele chega ainda mais tarde.
 *
 * ⚠️ O nome daquela função de agendamento não aparece mais neste arquivo, nem
 * como código nem como exemplo — de propósito. Quem auditar por busca de
 * literal acha zero, e zero é a resposta certa; escrevê-lo aqui, ainda que só
 * para contar a história, devolveria um falso positivo a quem confere. Quem
 * quiser a prova de comportamento tem a trava "o diálogo abre no MESMO turno do
 * clique" em
 * `test/suporte-fechar-dialogo-foco.test.tsx`, que é a única que reprova se o
 * adiamento voltar com qualquer nome.
 *
 * A cura é de DESENHO, não de temporização: fechar é uma AÇÃO, não um valor de
 * estado, e ação tem botão. Com um `AlertDialogTrigger` de verdade não há
 * popover desmontando junto, há um `FocusScope` só, e o Radix faz o que sempre
 * soube fazer — leva o foco para dentro na abertura e o devolve ao gatilho no
 * fechamento (com o `useRestoreFocusOnClose` do B36 por cima). Nada é adiado
 * para o próximo tick porque não há nada de que fugir.
 *
 * ⚠️ Consequência declarada: o seletor passa a listar TRÊS estados. "Fechado"
 * só aparece nele quando o chamado JÁ está fechado — senão o `Select` fica sem
 * item correspondente ao `value` e o gatilho aparece EM BRANCO, que é a mesma
 * armadilha do `RESPONSAVEL_DESCONHECIDO` logo abaixo.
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

/**
 * Os estados que o SELETOR oferece — todos menos "Fechado" (B64).
 *
 * "Fechado" volta à lista SÓ quando o chamado já está fechado, e não para poder
 * ser escolhido de novo: é para o `Select` ter um item casando com o `value` e
 * conseguir rotular o gatilho. Sem ele a caixa fica em branco, e caixa em branco
 * num painel de operação é lida como "sem estado".
 */
function estadosDoSeletor(atual: SupportStatus): readonly SupportStatus[] {
  const abertos = SUPPORT_QUEUE_PRIORITY.filter((s) => s !== "FECHADO");
  return atual === "FECHADO" ? [...abertos, "FECHADO"] : abertos;
}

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
  const [isPending, startTransition] = useTransition();

  /*
   * O DESTINO DO FOCO DEPOIS QUE O CHAMADO FECHA — e por que ele não é o
   * temporizador de antes com outro nome.
   *
   * O `AlertDialog` devolve o foco ao próprio gatilho quando fecha, e é o que
   * queremos em TODOS os desfechos menos um: no desfecho "fechou mesmo", o
   * `router.refresh()` traz `status = FECHADO` e o botão "Fechar chamado"
   * DESAPARECE da tela, porque fechar um chamado já fechado não é ação. Quem
   * navega por teclado ficaria com o foco num nó removido — e o navegador o joga
   * no `<body>` (WCAG 2.4.3, o mesmo alvo do B36).
   *
   * Então o call-site nomeia o sucessor: o gatilho do seletor de estado, que
   * está sempre montado e é justamente o controle cujo valor acabou de mudar.
   *
   * ⚠️ A diferença para a mitigação antiga é de natureza, não de tamanho:
   * aquilo adiava a ABERTURA para escapar de uma disputa de `FocusScope` (e
   * falhava na primeira vez); isto reage a um nó que a PRÓPRIA ação removeu, e
   * só nesse caso. Ele espera o estado novo chegar em vez de cronometrar.
   */
  const gatilhoStatus = useRef<HTMLButtonElement>(null);
  const [devolverFocoAoSeletor, setDevolverFocoAoSeletor] = useState(false);

  useEffect(() => {
    // Só depois de o estado novo chegar do servidor: antes disso o botão de
    // fechar ainda está lá, com o foco dele, e mexer seria roubar o foco de
    // quem não pediu.
    if (!devolverFocoAoSeletor || status !== "FECHADO") return;
    setDevolverFocoAoSeletor(false);
    gatilhoStatus.current?.focus();
  }, [devolverFocoAoSeletor, status]);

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
        // O chamado NÃO fechou: o botão continua na tela com o foco dele, e a
        // promessa de sucessor não vale mais. Deixá-la de pé faria o foco pular
        // para o seletor num fechamento futuro que ninguém pediu agora.
        setDevolverFocoAoSeletor(false);
        return;
      }
      startTransition(() => router.refresh());
    } catch {
      setErro(FALHA_DE_TRANSPORTE);
      setDevolverFocoAoSeletor(false);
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
              // Nenhum destes pede confirmação: os três são reversíveis de
              // graça. Fechar saiu daqui e virou botão — ver o cabeçalho (B64).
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
              {estadosDoSeletor(status).map((s) => (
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

        {/* Fechar é AÇÃO, e ação mora em botão — não em item de seletor (B64).
            Some quando o chamado já está fechado: não há o que confirmar, e um
            botão que não faz nada é convite a descobrir isso clicando. */}
        {status !== "FECHADO" ? (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                type="button"
                variant="secondary"
                size="md"
                // 44px no celular, 40px no desktop — o piso de toque do DS
                // (§4.1) na mesma linha de base dos dois seletores.
                className="h-11 w-full sm:h-10 sm:w-auto"
              >
                <CircleCheck aria-hidden className="size-4" strokeWidth={1.5} />
                Fechar chamado
              </Button>
            </AlertDialogTrigger>

            {/* Sem `onCloseAutoFocus` no call-site: com gatilho de verdade o
                Radix devolve o foco a ele sozinho, e o `useRestoreFocusOnClose`
                (B36) cobre o resto. O destino do desfecho "fechou mesmo" é
                tratado no efeito lá em cima, porque ali o gatilho some. */}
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
                <AlertDialogCancel className="h-11 sm:h-10">Cancelar</AlertDialogCancel>
                <AlertDialogAction
                  className="h-11 sm:h-10"
                  onClick={() => {
                    setDevolverFocoAoSeletor(true);
                    void aplicarStatus("FECHADO");
                  }}
                >
                  Fechar chamado
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : null}
      </div>

      {erro ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle>A mudança não foi aplicada</AlertTitle>
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
