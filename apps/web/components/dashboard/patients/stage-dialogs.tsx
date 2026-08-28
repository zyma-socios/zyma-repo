"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import { ACAO_SEM_CONFIRMACAO, ALTERACAO_SEM_CONFIRMACAO } from "@repo/contracts";
import { chamarAction } from "@/lib/chamar-action";
import { createStage, deleteStage, renameStage } from "@/lib/actions/patients";
import type { BoardStage } from "./board";

/* Dialogs de CRUD de colunas do kanban (só ADMIN chega aqui; o server revalida). */

export function CreateStageDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);

  /**
   * CRIAR COLUNA — **B446**, fatia 5.
   *
   * 🔴 **Classe de ESCRITA**: `patientStage.create` é incondicional e não há
   * checagem de nome repetido — a segunda coluna nasce com o mesmo nome e
   * `order + 1`. A frase genérica de escrita serve: o board fica ATRÁS deste
   * diálogo e o `router.refresh()` o traz, então *"confira nesta tela"* é
   * executável sem inventar destino.
   *
   * ☠️ **A GUARDA `if (loading) return` NÃO É REDUNDANTE — é o conserto de um
   * defeito medido.** O `Button` do DS neutraliza o `onClick` quando `loading`,
   * **mas este botão é `type="submit"`**: o clique submete o formulário assim
   * mesmo e a segunda chamada sai com a primeira em voo. É exatamente o achado
   * do `share-access` na fatia 4c (*"a trava anunciava sem barrar"*), e esta
   * fatia tem **seis** membros dele. Sem a guarda, a trava é pintura — e aqui
   * pintura significa duas colunas iguais.
   */
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    const res = await chamarAction(() => createStage({ name }), {
      semResposta: ALTERACAO_SEM_CONFIRMACAO,
      rotulo: "coluna-criar",
      executarGesto: () => router.refresh(),
    });
    setLoading(false);
    /* `null` quer dizer *quem clicou já foi avisado pelo helper*. O diálogo fica
       ABERTO: o nome digitado é trabalho de quem clicou e o desfecho é incerto. */
    if (!res) return;
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Coluna "${name}" criada.`);
    setName("");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nova coluna</DialogTitle>
          <DialogDescription>
            Crie um estágio do acompanhamento (ex.: “Pós-operatório”).
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="stage-name">Nome da coluna</Label>
            <Input
              id="stage-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              required
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={loading} disabled={name.trim().length === 0}>
              Criar coluna
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RenameStageDialog({
  stage,
  onOpenChange,
}: {
  stage: BoardStage | null;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => setName(stage?.name ?? ""), [stage]);

  /**
   * RENOMEAR COLUNA — **B446**, fatia 5.
   *
   * Classe de LEITURA: `patientStage.update { name }` com o mesmo nome não cria
   * linha nenhuma e deixa exatamente o mesmo estado. Repetir **converge**.
   *
   * ☠️ A guarda `if (loading) return` é o mesmo conserto do `CreateStageDialog`
   * logo acima — `type="submit"` atravessa a neutralização do `onClick` do DS.
   */
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!stage || loading) return;
    setLoading(true);
    const res = await chamarAction(() => renameStage({ stageId: stage.id, name }), {
      semResposta: ACAO_SEM_CONFIRMACAO,
      rotulo: "coluna-renomear",
    });
    setLoading(false);
    if (!res) return;
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Coluna renomeada.");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={!!stage} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Renomear coluna</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="stage-rename">Nome da coluna</Label>
            <Input
              id="stage-rename"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              required
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={loading} disabled={name.trim().length === 0}>
              Salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteStageDialog({
  stage,
  allStages,
  patientCount,
  onOpenChange,
}: {
  stage: BoardStage | null;
  allStages: BoardStage[];
  patientCount: number;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const targets = allStages.filter((s) => s.id !== stage?.id);
  const [target, setTarget] = useState<string>("");
  const [loading, setLoading] = useState(false);
  useEffect(() => setTarget(targets[0]?.id ?? ""), [stage]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * REMOVER COLUNA — **B446**, fatia 5.
   *
   * ⚠️ **Classe de LEITURA, e o verbo engana**: remover soa destrutivo. Lido na
   * action, repetir **converge** — na segunda vez o `patient.updateMany` move
   * zero pacientes (já foram) e o `delete` reclama de uma coluna que não existe
   * mais. Nada novo nasce, e os pacientes já estão no destino.
   *
   * ☠️ A guarda `if (loading) return` é o mesmo conserto dos dois diálogos acima.
   */
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!stage || !target || loading) return;
    setLoading(true);
    const res = await chamarAction(() => deleteStage({ stageId: stage.id, moveToStageId: target }), {
      semResposta: ACAO_SEM_CONFIRMACAO,
      rotulo: "coluna-remover",
    });
    setLoading(false);
    if (!res) return;
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Coluna "${stage.name}" removida.`);
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={!!stage} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remover coluna</DialogTitle>
          <DialogDescription>
            {patientCount > 0
              ? `"${stage?.name}" tem ${patientCount} paciente${patientCount > 1 ? "s" : ""}. Escolha para onde movê-lo${patientCount > 1 ? "s" : ""} antes de remover.`
              : `Remover a coluna "${stage?.name}"? Esta ação não pode ser desfeita.`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {patientCount > 0 && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="stage-target">Mover pacientes para</Label>
              <Select value={target} onValueChange={setTarget}>
                <SelectTrigger id="stage-target">
                  <SelectValue placeholder="Escolha a coluna" />
                </SelectTrigger>
                <SelectContent>
                  {targets.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="destructive" loading={loading}>
              Remover coluna
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
