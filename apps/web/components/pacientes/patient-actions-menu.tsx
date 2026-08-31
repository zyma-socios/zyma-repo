"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, MoreVertical, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@repo/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@repo/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { ACAO_SEM_CONFIRMACAO, EXCLUSAO_SEM_CONFIRMACAO } from "@repo/contracts";
import { chamarAction } from "@/lib/chamar-action";
import { deletePatient, setPatientArchived } from "@/lib/actions/patients";

/**
 * Ações de gestão do paciente (B24) — só ADMIN (patient:delete). Arquivar tira o
 * paciente do board mas mantém o prontuário (retenção CFM); "Excluir" só aparece
 * quando NADA está vinculado a ele, e o servidor reconfere antes de apagar. O
 * menu fica na ficha; o board oferece o filtro "Arquivados" para restaurar.
 */
export function PatientActionsMenu({
  patientId,
  patientName,
  archived,
  canDelete,
}: {
  patientId: string;
  patientName: string;
  archived: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);
  /**
   * ☠️ A TRAVA DA EXCLUSÃO É ESTADO EXPLÍCITO, E NÃO O `isPending` DA TRANSIÇÃO
   * — **B446**, fatia 5. A troca foi obrigada por uma MEDIÇÃO, não por gosto.
   *
   * O botão usava `loading={pending}` do `useTransition`. Medido pela grade
   * (jsdom, `react@19.2.7`): **a transição só sai do estado pendente quando o
   * callback assíncrono produz uma atualização de estado.** No caminho da
   * janela sem resposta o handler apenas avisa e retorna — nenhum `set*` roda —,
   * e o `aria-busy` ficava `"true"` para sempre. Ou seja: o conserto da B446
   * teria trocado *"o clique não responde"* por *"o clique responde e o botão
   * fica preso"*, que é a outra metade exata do mesmo bug.
   *
   * ✅ Com estado próprio a decisão passa a ser DECLARADA em cada caminho, e é
   * ela que a grade inverte: destrava na recusa e na janela sem resposta,
   * **permanece** no sucesso.
   */
  const [excluindo, setExcluindo] = useState(false);

  /**
   * ARQUIVAR / DESARQUIVAR — **B446**, fatia 5.
   *
   * Classe de LEITURA. `setPatientArchived` faz `update { archived }` para o
   * valor PEDIDO (não é um toggle no servidor): a segunda chamada manda o mesmo
   * `!archived` e reescreve o mesmo valor. Repetir **converge**, e arquivar é
   * reversível por desenho — a invariante 4 manda arquivar em vez de excluir.
   *
   * ⚠️ **A rejeição aqui não prendia botão nenhum**: o gesto é um
   * `DropdownMenuItem`, o menu se fecha sozinho e o `useTransition` sai do
   * pendente. Ela derrubava a RAIZ — rejeição não tratada em componente de
   * cliente apaga a árvore, não o componente. Sem trava a ganhar, o que o helper
   * traz aqui é a resposta e o rastro.
   */
  function toggleArchive() {
    startTransition(async () => {
      const res = await chamarAction(() => setPatientArchived({ patientId, archived: !archived }), {
        semResposta: ACAO_SEM_CONFIRMACAO,
        rotulo: "paciente-arquivar",
      });
      if (!res) return;
      if (!res.ok) return void toast.error(res.error);
      toast.success(archived ? "Paciente desarquivado." : "Paciente arquivado.");
      router.refresh();
    });
  }

  /**
   * ☠️ EXCLUIR EM DEFINITIVO — o clique mais destrutivo da fatia 5.
   *
   * 🔴 **Classe de LEITURA, e a régua é a CONSEQUÊNCIA DE REPETIR, não o verbo.**
   * Lido na action: a segunda chamada faz `findUnique`, não acha a linha e
   * devolve *"Paciente não encontrado."* **antes** de qualquer `delete`. Não
   * existe segunda exclusão e nada é criado. ⚠️ **Converger não é ser
   * reversível** — a exclusão que aconteceu não volta —, mas é a primeira
   * pergunta que decide a classe, e é por isso que mandar tentar de novo é
   * seguro aqui.
   *
   * A frase é a `EXCLUSAO_SEM_CONFIRMACAO` e não a genérica de leitura: a
   * genérica promete *"não cria um segundo registro clínico"*, que é verdade e
   * está ao lado do que quem acabou de mandar excluir precisa saber. Ver o
   * docblock dela.
   *
   * 🔴 **A TRAVA PERMANECE NO CAMINHO FELIZ — e ela é DECLARADA aqui, não
   * herdada.** Este é o único membro desta fatia cujo caminho feliz NAVEGA, e o
   * `router.push` **não desmonta** (medido na fatia 4a, `next@16.2.12`): a UI
   * antiga fica montada e clicável enquanto a rota troca. Destravar devolveria o
   * clique de excluir com a navegação em voo, então o sucesso simplesmente não
   * chama `setExcluindo(false)`.
   *
   * ☠️ **A primeira versão deste conserto errava, e o erro é instrutivo**: ela
   * mantinha o `isPending` do `useTransition` e eu escrevi no docblock que "a
   * trava permanece porque a transição não sai do pendente enquanto a rota
   * troca". Isso era uma explicação INVENTADA para um observável real — a grade
   * mostrou que o pendente também não saía no caminho da **janela sem resposta**,
   * onde não há rota trocando nenhuma. A causa é outra: **a transição só termina
   * quando o callback assíncrono produz uma atualização de estado**, e ali o
   * handler só avisava e retornava. O conserto teria trocado *"o clique não
   * responde"* por *"o botão fica preso para sempre"*. Ver o docblock do
   * `excluindo`, acima.
   */
  async function confirmDeletePatient() {
    if (excluindo) return;
    setExcluindo(true);
    const res = await chamarAction(() => deletePatient({ patientId }), {
      semResposta: EXCLUSAO_SEM_CONFIRMACAO,
      rotulo: "paciente-excluir",
    });

    if (res?.ok) {
      /* 🔴 A TRAVA PERMANECE — e é o único caminho desta fatia em que ela
         permanece. `router.push` NÃO desmonta (medido na fatia 4a,
         `next@16.2.12`): a UI antiga fica montada e clicável enquanto a rota
         troca, e destravar aqui devolveria o clique de excluir. */
      toast.success("Paciente excluído.");
      router.push("/pacientes");
      return;
    }

    /* Destrava nos dois desfechos em que quem clicou continua nesta tela. */
    setExcluindo(false);
    /* `null` quer dizer *quem clicou já foi avisado pelo helper*. O diálogo FICA
       aberto: o desfecho é incerto e fechá-lo esconderia o único lugar de onde se
       pode tentar de novo — e a frase manda tentar de novo, porque converge. */
    if (!res) return;
    setConfirmDelete(false);
    toast.error(res.error);
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Ações do paciente">
            <MoreVertical strokeWidth={1.5} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={toggleArchive}>
            {archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
            {archived ? "Desarquivar paciente" : "Arquivar paciente"}
          </DropdownMenuItem>
          {canDelete && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-danger focus:text-danger [&_svg]:text-danger"
                onSelect={() => setConfirmDelete(true)}
              >
                <Trash2 aria-hidden />
                Excluir paciente
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir {patientName}?</DialogTitle>
            <DialogDescription>
              Este paciente não tem nenhum registro vinculado, então pode ser
              excluído em definitivo. A ação não pode ser desfeita — na dúvida,
              arquive em vez de excluir.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setConfirmDelete(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              loading={excluindo}
              onClick={confirmDeletePatient}
            >
              Excluir em definitivo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
