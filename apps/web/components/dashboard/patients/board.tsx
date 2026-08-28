"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  ArrowLeftRight,
  ArrowLeft,
  ArrowRight,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  UserRound,
  UserRoundPlus,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@repo/ui/avatar";
import { initials } from "@repo/ui/initials";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/cn";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@repo/ui/dropdown-menu";
import { ACAO_SEM_CONFIRMACAO } from "@repo/contracts";
import { chamarAction } from "@/lib/chamar-action";
import { movePatientStage, reorderStages } from "@/lib/actions/patients";
import { EmptyState } from "../empty-state";

export interface BoardStage {
  id: string;
  name: string;
  order: number;
}

export interface BoardPatient {
  id: string;
  name: string;
  phone: string | null;
  cpf: string | null;
  stageId: string | null;
  createdAtISO: string;
  lastAppointmentISO: string | null;
  nextReturnISO: string | null;
  draftReady: boolean;
  isMine: boolean;
  archived: boolean;
}

type Filter = "todos" | "meus" | "retorno" | "rascunho" | "arquivados";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "todos", label: "Todos" },
  { key: "meus", label: "Meus pacientes" },
  { key: "retorno", label: "Com consulta" },
  { key: "rascunho", label: "Rascunho pendente" },
  { key: "arquivados", label: "Arquivados" },
];

export function PatientsBoard({
  stages,
  patients: initialPatients,
  canManage,
  showMineFilter,
  initialQuery,
  onRequestRename,
  onRequestDelete,
  onRequestCreateStage,
  onRequestNewPatient,
}: {
  stages: BoardStage[];
  patients: BoardPatient[];
  canManage: boolean;
  /** Só faz sentido com 2+ membros na clínica (médico + secretária, etc.). */
  showMineFilter: boolean;
  initialQuery: string;
  onRequestRename: (stage: BoardStage) => void;
  onRequestDelete: (stage: BoardStage) => void;
  onRequestCreateStage: () => void;
  onRequestNewPatient: () => void;
}) {
  const router = useRouter();
  const [patients, setPatients] = useState(initialPatients);
  const [filter, setFilter] = useState<Filter>("todos");
  const [query, setQuery] = useState(initialQuery);
  const [dragging, setDragging] = useState<BoardPatient | null>(null);
  // Suprime o clique de navegação que dispara logo após soltar um drag.
  const dragHappenedRef = useRef(false);

  // Server refresh (revalidatePath) → re-sincroniza o estado otimista.
  useEffect(() => setPatients(initialPatients), [initialPatients]);
  useEffect(() => setQuery(initialQuery), [initialQuery]);

  // Mouse: arrasta após 4px. Touch: long-press (250ms) — assim o swipe
  // horizontal rola o board no mobile em vez de iniciar um drag.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  const ordered = useMemo(() => [...stages].sort((a, b) => a.order - b.order), [stages]);
  const defaultStageId = ordered[0]?.id ?? null;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    return patients.filter((p) => {
      // Arquivados só aparecem no filtro "Arquivados"; os demais os escondem.
      if (filter === "arquivados") {
        if (!p.archived) return false;
      } else if (p.archived) {
        return false;
      }
      if (filter === "meus" && !p.isMine) return false;
      if (filter === "retorno" && !p.nextReturnISO) return false;
      if (filter === "rascunho" && !p.draftReady) return false;
      if (!q) return true;
      const byName = p.name.toLowerCase().includes(q);
      const byCpf = qDigits.length >= 3 && (p.cpf ?? "").includes(qDigits);
      return byName || byCpf;
    });
  }, [patients, filter, query]);

  const byStage = useMemo(() => {
    const map = new Map<string, BoardPatient[]>();
    for (const s of ordered) map.set(s.id, []);
    for (const p of visible) {
      const key = p.stageId && map.has(p.stageId) ? p.stageId : defaultStageId;
      if (key) map.get(key)!.push(p);
    }
    return map;
  }, [visible, ordered, defaultStageId]);

  const stageName = (id: string | null) =>
    ordered.find((s) => s.id === id)?.name ?? "—";

  /**
   * ☠️ MOVER O PACIENTE DE COLUNA — **B446**, fatia 5. O membro em que o defeito
   * não era *"falta resposta"*: era **a tela AFIRMANDO o que não sabe**.
   *
   * A pintura otimista põe o cartão na coluna nova ANTES da resposta e o ramo
   * `!res.ok` a desfaz. Com a promessa REJEITANDO, o `await` estourava e o
   * `setPatients(before)` **nunca rodava**: o cartão ficava na coluna errada,
   * sem toast nenhum, e quem clicou concluía que o paciente tinha mudado de
   * estágio. É o modo de falha mais caro da família porque não parece falha.
   *
   * 🔴 **A DECISÃO: a pintura VOLTA também na janela sem resposta** — e ela é
   * contra o reflexo da classe de leitura, que só avisa e manda tentar de novo.
   * O precedente é medido nesta casa: a `CONSENTIMENTO_SEM_CONFIRMACAO` escolheu
   * exatamente isto e escreveu o porquê — *"o valor de repouso é o único para o
   * qual existe evidência"*. Manter a pintura seria afirmar um desfecho que
   * ninguém observou; o valor antigo, ao menos, foi observado. E com o cartão de
   * volta na origem, repetir o gesto é possível e converge.
   *
   * Classe de LEITURA: `patient.update { stageId }` para o mesmo valor não cria
   * linha nenhuma. Sem trava — nunca houve, e repetir não custa nada.
   */
  async function moveTo(patient: BoardPatient, stageId: string) {
    if ((patient.stageId ?? defaultStageId) === stageId) return;
    const before = patients;
    setPatients((ps) => ps.map((p) => (p.id === patient.id ? { ...p, stageId } : p)));
    const res = await chamarAction(() => movePatientStage({ patientId: patient.id, stageId }), {
      semResposta: ACAO_SEM_CONFIRMACAO,
      rotulo: "paciente-mover-coluna",
    });
    if (!res || !res.ok) {
      setPatients(before);
      if (res) toast.error(res.error);
      return;
    }
    toast.success(`${patient.name} movido para "${stageName(stageId)}".`);
    router.refresh();
  }

  /**
   * REORDENAR AS COLUNAS — **B446**, fatia 5.
   *
   * Classe de LEITURA: `reorderStages` grava `order` por id a partir da lista
   * enviada. Repetir o mesmo gesto com o mesmo estado local reescreve os mesmos
   * números e **converge**.
   *
   * ⚠️ **O `router.refresh()` saiu do caminho da janela sem resposta, e é
   * deliberado.** Antes ele rodava sempre — inclusive depois de uma recusa. Numa
   * chamada que não respondeu, recarregar é o gesto que a classe de LEITURA
   * **não aceita por tipo**: ele diria a quem clicou que há o que conferir na
   * tela quando a instrução certa é simplesmente tentar de novo.
   */
  async function shiftStage(stage: BoardStage, dir: -1 | 1) {
    const ids = ordered.map((s) => s.id);
    const i = ids.indexOf(stage.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    const res = await chamarAction(() => reorderStages({ orderedIds: ids }), {
      semResposta: ACAO_SEM_CONFIRMACAO,
      rotulo: "colunas-reordenar",
    });
    if (!res) return;
    if (!res.ok) toast.error(res.error);
    router.refresh();
  }

  function onDragStart(e: DragStartEvent) {
    dragHappenedRef.current = true;
    setDragging((e.active.data.current?.patient as BoardPatient) ?? null);
  }

  function onDragEnd(e: DragEndEvent) {
    const patient = e.active.data.current?.patient as BoardPatient | undefined;
    setDragging(null);
    // O click sintético dispara depois do pointerup; libera o guard em seguida.
    setTimeout(() => (dragHappenedRef.current = false), 0);
    if (patient && e.over && typeof e.over.id === "string") {
      void moveTo(patient, e.over.id);
    }
  }

  // Anúncios do drag em PT-BR (aria-live do dnd-kit).
  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      `${(active.data.current?.patient as BoardPatient | undefined)?.name ?? "Card"} selecionado. Use as setas para mover entre colunas.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${(active.data.current?.patient as BoardPatient | undefined)?.name ?? "Card"} sobre a coluna ${stageName(String(over.id))}.`
        : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `${(active.data.current?.patient as BoardPatient | undefined)?.name ?? "Card"} solto na coluna ${stageName(String(over.id))}.`
        : "Movimento cancelado.",
    onDragCancel: () => "Movimento cancelado.",
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Chips de filtro + busca */}
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Filtros" className="flex flex-wrap gap-2">
          {FILTERS.filter((f) => f.key !== "meus" || showMineFilter).map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                "min-h-11 rounded-full px-4 py-2 text-sm font-medium transition-[background-color,color,border-color,transform] duration-150 active:scale-95 motion-reduce:active:scale-100",
                "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                filter === f.key
                  ? "bg-primary text-on-primary"
                  : "border border-border bg-surface text-text-2 hover:-translate-y-0.5 hover:border-primary/40 hover:text-text motion-reduce:hover:translate-y-0",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Buscar por nome ou CPF"
          placeholder="Buscar por nome ou CPF…"
          className="ml-auto h-11 w-full rounded-sm border border-input-border bg-input-bg px-3 text-sm text-text placeholder:text-muted focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring sm:w-64"
        />
      </div>

      {patients.length === 0 ? (
        <EmptyState
          icon={<UserRound strokeWidth={1.5} />}
          title="Nenhum paciente ainda"
          description="Cadastre o primeiro paciente ou importe sua planilha para começar."
          action={
            // Botão, não <Link>: já estamos em /pacientes, então a nav soft não
            // remontava o client component e o dialog nunca abria (B12). O
            // ?novo=1 externo (Início) continua abrindo por remontar a rota.
            <Button variant="tonal" size="md" onClick={onRequestNewPatient}>
              <UserRoundPlus aria-hidden className="size-4" strokeWidth={1.5} />
              Novo paciente
            </Button>
          }
        />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragCancel={() => setDragging(null)}
          accessibility={{
            announcements,
            screenReaderInstructions: {
              draggable:
                "Pressione espaço ou Enter para pegar o paciente, mova com as setas entre as colunas e pressione espaço ou Enter para soltar. Esc cancela.",
            },
          }}
        >
          <div
            className="flex items-start gap-4 overflow-x-auto pb-4"
            aria-label="Quadro de pacientes por estágio"
          >
            {ordered.map((stage) => (
              <StageColumn
                key={stage.id}
                stage={stage}
                patients={byStage.get(stage.id) ?? []}
                canManage={canManage}
                isFirst={stage.id === ordered[0]?.id}
                isLast={stage.id === ordered[ordered.length - 1]?.id}
                allStages={ordered}
                onMoveTo={moveTo}
                onRename={() => onRequestRename(stage)}
                onDelete={() => onRequestDelete(stage)}
                onShift={(dir) => shiftStage(stage, dir)}
                suppressClick={dragHappenedRef}
              />
            ))}
            {canManage && (
              <button
                type="button"
                onClick={onRequestCreateStage}
                className="flex h-24 w-64 shrink-0 items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border text-sm font-medium text-muted transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <Plus aria-hidden className="size-4" strokeWidth={2} />
                Coluna
              </button>
            )}
          </div>
          <DragOverlay dropAnimation={null}>
            {dragging ? <PatientCardContent patient={dragging} overlay /> : null}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}

/* ── Coluna ───────────────────────────────────────────────────────────── */

function StageColumn({
  stage,
  patients,
  canManage,
  isFirst,
  isLast,
  allStages,
  onMoveTo,
  onRename,
  onDelete,
  onShift,
  suppressClick,
}: {
  stage: BoardStage;
  patients: BoardPatient[];
  canManage: boolean;
  isFirst: boolean;
  isLast: boolean;
  allStages: BoardStage[];
  onMoveTo: (p: BoardPatient, stageId: string) => void;
  onRename: () => void;
  onDelete: () => void;
  onShift: (dir: -1 | 1) => void;
  suppressClick: React.RefObject<boolean>;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });

  return (
    <section
      aria-label={`Coluna ${stage.name}, ${patients.length} pacientes`}
      className="flex w-72 shrink-0 flex-col rounded-lg bg-surface-2/60"
    >
      <header className="flex h-11 items-center gap-2 px-3">
        <h3 className="truncate text-body font-semibold">{stage.name}</h3>
        <span className="rounded-full bg-surface px-2 py-0.5 text-xs tabular-nums text-text-2">
          {patients.length}
        </span>
        {canManage && (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`Opções da coluna ${stage.name}`}
              className="relative toque-44 ml-auto inline-flex size-8 items-center justify-center rounded-sm text-muted hover:bg-surface hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              <MoreHorizontal aria-hidden className="size-4" strokeWidth={1.5} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onRename}>
                <Pencil aria-hidden />
                Renomear
              </DropdownMenuItem>
              <DropdownMenuItem disabled={isFirst} onSelect={() => onShift(-1)}>
                <ArrowLeft aria-hidden />
                Mover para a esquerda
              </DropdownMenuItem>
              <DropdownMenuItem disabled={isLast} onSelect={() => onShift(1)}>
                <ArrowRight aria-hidden />
                Mover para a direita
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={allStages.length <= 1}
                className="text-danger focus:text-danger [&_svg]:text-danger"
                onSelect={onDelete}
              >
                <Trash2 aria-hidden />
                Remover
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>

      <div
        ref={setNodeRef}
        className={cn(
          "flex min-h-24 flex-col gap-2 rounded-b-lg p-2 transition-colors duration-150",
          isOver && "bg-sec-container/40 ring-2 ring-inset ring-primary/40",
        )}
      >
        {patients.map((p) => (
          <PatientCard
            key={p.id}
            patient={p}
            allStages={allStages}
            onMoveTo={onMoveTo}
            suppressClick={suppressClick}
          />
        ))}
        {patients.length === 0 && (
          <p className="py-4 text-center text-xs text-muted">Sem pacientes aqui.</p>
        )}
      </div>
    </section>
  );
}

/* ── Card do paciente ─────────────────────────────────────────────────── */

function PatientCard({
  patient,
  allStages,
  onMoveTo,
  suppressClick,
}: {
  patient: BoardPatient;
  allStages: BoardStage[];
  onMoveTo: (p: BoardPatient, stageId: string) => void;
  suppressClick: React.RefObject<boolean>;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: patient.id,
    data: { patient },
  });

  /*
   * ⚠️ O `role` do dnd-kit NÃO vai para o cartão (Épico 25, WCAG 4.1.2).
   *
   * `attributes` traz `role="button"`. Pela regra ARIA de filhos
   * presentacionais, os descendentes de um `role="button"` podem ser
   * achatados — e o VoiceOver no iOS achata mesmo. O cartão contém DOIS
   * controles reais: o link que abre o prontuário e o menu "Mover para", que
   * é justamente a alternativa acessível ao arrastar.
   *
   * O resultado era cruel: quem usa leitor de tela no celular ouvia "Paciente
   * Maria Silva. Arraste para mudar de coluna, botão" e não encontrava nem o
   * link nem o menu. O único caminho oferecido — arrastar — é exatamente o que
   * um leitor de tela de toque não faz.
   *
   * `tabIndex`, `aria-roledescription` e `aria-describedby` PRECISAM
   * sobreviver: é o `aria-describedby` que carrega as instruções de teclado do
   * dnd-kit. Só o `role` sai.
   */
  const atributosSemRole = { ...attributes, role: undefined };

  return (
    <div
      ref={setNodeRef}
      style={
        transform
          ? { transform: `translate(${transform.x}px, ${transform.y}px)` }
          : undefined
      }
      className={cn("touch-manipulation", isDragging && "opacity-40")}
      {...atributosSemRole}
      {...listeners}
      aria-label={`Paciente ${patient.name}. Arraste para mudar de coluna.`}
    >
      <PatientCardContent patient={patient} suppressClick={suppressClick}>
        {/* Alternativa acessível ao drag: menu "Mover para". */}
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Mover ${patient.name} para outra coluna`}
            onKeyDown={(e) => e.stopPropagation()}
            className="relative toque-44 inline-flex size-8 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <ArrowLeftRight aria-hidden className="size-4" strokeWidth={1.5} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Mover para</DropdownMenuLabel>
            {allStages.map((s) => (
              <DropdownMenuItem
                key={s.id}
                disabled={s.id === patient.stageId}
                onSelect={() => onMoveTo(patient, s.id)}
              >
                {s.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </PatientCardContent>
    </div>
  );
}

function PatientCardContent({
  patient,
  overlay = false,
  suppressClick,
  children,
}: {
  patient: BoardPatient;
  overlay?: boolean;
  suppressClick?: React.RefObject<boolean>;
  children?: React.ReactNode;
}) {
  const meta = patient.nextReturnISO
    ? `Retorno ${format(new Date(patient.nextReturnISO), "d MMM", { locale: ptBR })}`
    : patient.lastAppointmentISO
      ? `Última consulta ${format(new Date(patient.lastAppointmentISO), "d MMM", { locale: ptBR })}`
      : `Cadastro ${format(new Date(patient.createdAtISO), "d MMM", { locale: ptBR })}`;

  return (
    <div
      className={cn(
        "rounded-md border border-border bg-surface p-3",
        overlay ? "rotate-2 shadow-lg" : "transition-shadow hover:shadow-sm",
      )}
    >
      <div className="flex items-start gap-2.5">
        <Avatar className="size-8">
          <AvatarFallback className="text-xs">{initials(patient.name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <Link
            href={`/pacientes/${patient.id}`}
            // Sem stopPropagation no pointer: o drag pode começar em qualquer
            // ponto do card. Após um drag, o click sintético é suprimido.
            onClick={(e) => {
              if (suppressClick?.current) e.preventDefault();
            }}
            onKeyDown={(e) => e.stopPropagation()}
            className="block truncate text-body font-semibold text-text underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            {patient.name}
          </Link>
          <p className="truncate text-xs text-text-2">{meta}</p>
        </div>
        {children}
      </div>
      {(patient.draftReady || patient.nextReturnISO) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {patient.draftReady && <Badge variant="success">Rascunho pronto</Badge>}
          {patient.nextReturnISO && <Badge variant="info">Consulta agendada</Badge>}
        </div>
      )}
    </div>
  );
}
