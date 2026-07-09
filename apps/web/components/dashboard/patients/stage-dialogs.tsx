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

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const res = await createStage({ name });
    setLoading(false);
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

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!stage) return;
    setLoading(true);
    const res = await renameStage({ stageId: stage.id, name });
    setLoading(false);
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

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!stage || !target) return;
    setLoading(true);
    const res = await deleteStage({ stageId: stage.id, moveToStageId: target });
    setLoading(false);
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
