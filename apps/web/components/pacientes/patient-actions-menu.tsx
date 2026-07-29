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
  const [pending, startTransition] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);

  function toggleArchive() {
    startTransition(async () => {
      const res = await setPatientArchived({ patientId, archived: !archived });
      if (!res.ok) return void toast.error(res.error);
      toast.success(archived ? "Paciente desarquivado." : "Paciente arquivado.");
      router.refresh();
    });
  }

  function confirmDeletePatient() {
    startTransition(async () => {
      const res = await deletePatient({ patientId });
      if (!res.ok) {
        setConfirmDelete(false);
        return void toast.error(res.error);
      }
      toast.success("Paciente excluído.");
      router.push("/pacientes");
    });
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
              loading={pending}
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
