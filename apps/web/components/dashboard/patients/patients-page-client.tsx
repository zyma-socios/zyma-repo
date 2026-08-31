"use client";

import { useMemo, useState } from "react";
import { FileUp, UserRoundPlus } from "lucide-react";
import { Button } from "@repo/ui/button";
import { AiInsights, type Insight } from "../ai-insights";
import { PageBackdrop } from "../page-backdrop";
import { PageHeader } from "../page-header";
import { AskAboutButton } from "@/components/assistant/ask-about-button";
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
          <div className="flex w-full items-center gap-2 sm:w-auto">
            {/*
              ☠️ O ÍCONE FICA FORA DA GRADE, e esta linha já esteve errada.

              A primeira versão o punha DENTRO do `grid-cols-2` junto dos dois
              botões grandes — três filhos numa grade de duas colunas. Medido a
              375px no gate `conserta-design-ruim`: a fileira ia de **48px para
              104px**, porque o terceiro filho empurrava os dois botões para uma
              segunda fileira. É exatamente a linha nova que o `AC-6.1.5`
              proíbe, e o comentário anterior AFIRMAVA o contrário sem ter
              medido.

              Agora a grade continua com dois filhos e o ícone é irmão dela.
              Medido de novo: **48px, igual à referência sem o botão**, e sem
              transbordo horizontal.

              ⚠️ Ele SÓ aparece para quem tem `patientStage:manage`, e a decisão
              é do próprio botão (`podeVerSuperficie`), não desta tela. É o
              mesmo par que o `canManage` logo abaixo usa para liberar o arrasto
              do quadro, e é de propósito que a fonte seja uma só.
            */}
            <AskAboutButton
              superficie="pacientes.funil"
              pergunta="O que o funil de pacientes está mostrando?"
              rotulo="Pedir ajuda com o funil de pacientes"
            />
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 sm:flex sm:flex-none">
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
