"use client";

import { useMemo, useState } from "react";
import { FileUp, UserRoundPlus } from "lucide-react";
import { Button } from "@repo/ui/button";
import { AiInsights, type Insight } from "../ai-insights";
import { PageBackdrop } from "../page-backdrop";
import { PageHeader } from "../page-header";
import { PatientsBoard, type BoardPatient, type BoardStage } from "./board";
import { CreateStageDialog, DeleteStageDialog, RenameStageDialog } from "./stage-dialogs";
import { ImportWizard } from "./import-wizard";
import { NewPatientDialog } from "./new-patient-dialog";

/** Composição client de /pacientes: header + board + dialogs. */
export function PatientsPageClient({
  stages,
  patients,
  canManage,
  showMineFilter,
  initialQuery,
  openNewPatient,
  insights,
}: {
  stages: BoardStage[];
  patients: BoardPatient[];
  canManage: boolean;
  showMineFilter: boolean;
  initialQuery: string;
  openNewPatient: boolean;
  insights: Insight[];
}) {
  const [newOpen, setNewOpen] = useState(openNewPatient);
  const [importOpen, setImportOpen] = useState(false);
  const [createStageOpen, setCreateStageOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<BoardStage | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BoardStage | null>(null);

  const ordered = useMemo(() => [...stages].sort((a, b) => a.order - b.order), [stages]);
  const defaultStageId = ordered[0]?.id ?? null;
  const deleteCount = deleteTarget
    ? patients.filter(
        (p) => (p.stageId ?? defaultStageId) === deleteTarget.id,
      ).length
    : 0;

  // Contadores do header contam só pacientes ATIVOS (arquivados saem do board).
  const active = patients.filter((p) => !p.archived);
  const total = active.length;
  const withReturn = active.filter((p) => p.nextReturnISO).length;
  const withDraft = active.filter((p) => p.draftReady).length;

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />
      <PageHeader
        title="Pacientes"
        description={
          total === 0
            ? "Comece cadastrando ou importando sua base."
            : `${total} paciente${total !== 1 ? "s" : ""} · ${withReturn} com consulta agendada · ${withDraft} com rascunho pendente`
        }
        actions={
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <Button
              variant="secondary"
              size="lg"
              className="w-full sm:w-auto"
              title="Importe uma planilha (CSV ou XLSX) para cadastrar vários pacientes de uma vez"
              onClick={() => setImportOpen(true)}
            >
              <FileUp aria-hidden className="size-5" strokeWidth={1.5} />
              Cadastrar vários
            </Button>
            <Button
              variant="tonal"
              size="lg"
              className="w-full sm:w-auto"
              onClick={() => setNewOpen(true)}
            >
              <UserRoundPlus aria-hidden className="size-5" strokeWidth={1.5} />
              Novo paciente
            </Button>
          </div>
        }
      />

      <AiInsights items={insights} />

      <PatientsBoard
        stages={ordered}
        patients={patients}
        canManage={canManage}
        showMineFilter={showMineFilter}
        initialQuery={initialQuery}
        onRequestRename={setRenameTarget}
        onRequestDelete={setDeleteTarget}
        onRequestCreateStage={() => setCreateStageOpen(true)}
        onRequestNewPatient={() => setNewOpen(true)}
      />

      <NewPatientDialog
        open={newOpen}
        onOpenChange={setNewOpen}
        defaultStageId={defaultStageId}
      />
      <ImportWizard open={importOpen} onOpenChange={setImportOpen} />
      <CreateStageDialog open={createStageOpen} onOpenChange={setCreateStageOpen} />
      <RenameStageDialog
        stage={renameTarget}
        onOpenChange={(o) => !o && setRenameTarget(null)}
      />
      <DeleteStageDialog
        stage={deleteTarget}
        allStages={ordered}
        patientCount={deleteCount}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
      />
    </div>
  );
}
