"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  addDays,
  addMonths,
  addWeeks,
  endOfWeek,
  format,
  isSameMonth,
  startOfWeek,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarPlus, ChevronLeft, ChevronRight, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/cn";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import {
  rescheduleAppointment,
  cancelAppointment,
} from "@/lib/actions/appointments";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { AskAboutButton } from "@/components/assistant/ask-about-button";
import { Reveal } from "@/components/dashboard/reveal";
import { AppointmentDialog, type DialogSeed } from "./appointment-dialog";
import { ConnectCalendarDialog } from "./connect-calendar";
import { DayDetail } from "./day-detail";
import { MonthView } from "./month-view";
import { TimeGrid } from "./time-grid";
import type { AgendaAppointment, AgendaDoctor } from "./types";

type View = "dia" | "semana" | "mes";
const VIEW_KEY = "zyma.agenda-view";

export function AgendaClient({
  appointments: initialAppointments,
  patients,
  doctors,
  currentUserId,
  canStart,
  feedToken,
}: {
  appointments: AgendaAppointment[];
  patients: { id: string; name: string }[];
  doctors: AgendaDoctor[];
  currentUserId: string;
  canStart: boolean;
  feedToken: string;
}) {
  const router = useRouter();
  const [appointments, setAppointments] = useState(initialAppointments);
  const [view, setView] = useState<View>("semana");
  const [anchor, setAnchor] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  /*
   * ☠️ DATA CIVIL DA CLÍNICA, NÃO `toISOString()` (B9, e a B402 um andar acima).
   * `toISOString()` devolve o dia em UTC: às 21h de São Paulo já é o dia
   * SEGUINTE lá, e o botão pediria à assistente a agenda de amanhã enquanto a
   * tela mostra a de hoje. Erra só à noite, que é quando ninguém testa.
   */
  const dataDoDiaSelecionado = format(selectedDate, "yyyy-MM-dd");
  const [doctorFilter, setDoctorFilter] = useState("todos");
  const [dialogSeed, setDialogSeed] = useState<DialogSeed | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [origin, setOrigin] = useState("");
  const suppressClick = useRef(false);

  useEffect(() => setAppointments(initialAppointments), [initialAppointments]);

  // View persistida; <1024px o padrão vira Dia (handoff §9).
  useEffect(() => {
    const saved = localStorage.getItem(VIEW_KEY) as View | null;
    if (saved === "dia" || saved === "semana" || saved === "mes")
      setView(saved);
    else if (window.innerWidth < 1024) setView("dia");
    setOrigin(window.location.origin);
  }, []);

  function switchView(v: View) {
    setView(v);
    localStorage.setItem(VIEW_KEY, v);
  }

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 8 },
    }),
    useSensor(KeyboardSensor),
  );

  const visible = useMemo(
    () =>
      doctorFilter === "todos"
        ? appointments
        : appointments.filter((a) => a.doctorId === doctorFilter),
    [appointments, doctorFilter],
  );

  const weekDays = useMemo(() => {
    const start = startOfWeek(anchor, { weekStartsOn: 1 });
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [anchor]);

  const periodLabel = useMemo(() => {
    if (view === "dia")
      return format(anchor, "EEEE, d 'de' MMMM yyyy", { locale: ptBR });
    if (view === "mes") return format(anchor, "MMMM yyyy", { locale: ptBR });
    const start = startOfWeek(anchor, { weekStartsOn: 1 });
    const end = endOfWeek(anchor, { weekStartsOn: 1 });
    const sameMonth = isSameMonth(start, end);
    return sameMonth
      ? `${format(start, "d")} – ${format(end, "d 'de' MMMM yyyy", { locale: ptBR })}`
      : `${format(start, "d MMM", { locale: ptBR })} – ${format(end, "d MMM yyyy", { locale: ptBR })}`;
  }, [anchor, view]);

  function navigate(dir: -1 | 1) {
    setAnchor((a) =>
      view === "dia"
        ? addDays(a, dir)
        : view === "semana"
          ? addWeeks(a, dir)
          : addMonths(a, dir),
    );
  }

  function goToday() {
    const now = new Date();
    setAnchor(now);
    setSelectedDate(now);
  }

  /* ── Drag para reagendar: optimistic + rollback (handoff §8) ─────────── */

  async function onDragEnd(e: DragEndEvent) {
    setTimeout(() => (suppressClick.current = false), 0);
    const appt = e.active.data.current?.appointment as
      | AgendaAppointment
      | undefined;
    const start = e.over?.data.current?.start as Date | undefined;
    if (!appt || !start) return;
    if (new Date(appt.startsAtISO).getTime() === start.getTime()) return;

    const before = appointments;
    setAppointments((list) =>
      list.map((a) =>
        a.id === appt.id ? { ...a, startsAtISO: start.toISOString() } : a,
      ),
    );
    const res = await rescheduleAppointment({
      appointmentId: appt.id,
      startsAt: start,
    });
    if (!res.ok) {
      setAppointments(before);
      toast.error(res.error);
      return;
    }
    if (start.getTime() < Date.now()) {
      toast.warning(
        `${appt.patientName} movido para um horário que já passou. Fica como registro retroativo.`,
      );
    } else {
      toast.success(
        `${appt.patientName} reagendado para ${format(start, "EEEE d, HH:mm", { locale: ptBR })}.`,
      );
    }
    router.refresh();
  }

  async function onCancel(appt: AgendaAppointment) {
    const before = appointments;
    setAppointments((list) =>
      list.map((a) =>
        a.id === appt.id ? { ...a, status: "CANCELADO" as const } : a,
      ),
    );
    const res = await cancelAppointment({ appointmentId: appt.id });
    if (!res.ok) {
      setAppointments(before);
      toast.error(res.error);
      return;
    }
    toast.success(`Consulta de ${appt.patientName} cancelada.`);
    router.refresh();
  }

  const gridCommon = {
    appointments: visible,
    selectedDate,
    canStart,
    suppressClick,
    onSelectDate: setSelectedDate,
    onSlotClick: (start: Date) => setDialogSeed({ appointment: null, start }),
    onEdit: (a: AgendaAppointment) => setDialogSeed({ appointment: a }),
    onCancel,
  };

  /*
   * Anúncios do arrastar em PT-BR (Épico 25, WCAG 3.1.2).
   *
   * Sem a prop `accessibility`, o dnd-kit injeta as strings padrão DELE, em
   * inglês, numa região aria-live de um documento `lang="pt-BR"` — o leitor
   * de tela lê "Draggable item was picked up" com fonética portuguesa, que na
   * prática é ininteligível. O kanban de pacientes já fazia certo; a agenda
   * ficou para trás.
   */
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Consulta ${String(active.id)} selecionada. Use as setas para escolher o novo horário.`,
    onDragOver: ({ over }) => (over ? `Sobre o horário ${String(over.id)}.` : undefined),
    onDragEnd: ({ over }) =>
      over ? `Consulta movida para ${String(over.id)}.` : "Movimento cancelado.",
    onDragCancel: () => "Movimento cancelado.",
  };
  const screenReaderInstructions = {
    draggable:
      "Para reagendar pelo teclado: pressione espaço ou Enter para pegar a consulta, use as setas para escolher o horário e pressione espaço ou Enter de novo para soltar. Esc cancela.",
  };

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />

      {/*
        Header (Épico 20, Bloco 4). Antes o <h1> e SETE controles dividiam um
        único `flex-wrap justify-center`: abaixo de 400px o título ficava
        centralizado no meio dos botões e os controles empilhavam em quatro
        linhas. Agora são três faixas com papéis distintos —
        (1) título + ações, (2) navegação de período, (3) visualização e
        filtro — e o h1 volta a ser um título, não mais um item de barra.
      */}
      <Reveal>
        <div className="flex flex-col gap-3">
          {/* Faixa 1: título e as duas ações da página. */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PageHeader title="Agenda" />
            <div className="flex items-center gap-2">
              {/*
                ⚠️ O botão do assistente entra na faixa que JÁ EXISTE, junto das
                duas ações da página, e por isso não acrescenta linha nenhuma
                (AC-6.1.5). A faixa 1 foi desenhada no Épico 20 exatamente para
                caber título + ações abaixo de 400px.

                ⚠️ `items-center` acrescentado: os dois `Button` têm altura
                própria e o ícone de 32px ficaria alinhado pelo topo sem isto.
              */}
              <AskAboutButton
                superficie="agenda.dia"
                params={{ data: dataDoDiaSelecionado }}
                pergunta="Como está a agenda deste dia?"
                rotulo="Pedir ajuda com a agenda do dia"
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() => setConnectOpen(true)}
                className="text-xs sm:text-base"
              >
                <Link2 aria-hidden className="sm:size-4" strokeWidth={1.5} />
                <span className="hidden sm:block">Conectar Calendário</span>
                <span className="sm:hidden">Conectar</span>
              </Button>
              <Button
                type="button"
                variant="tonal"
                onClick={() =>
                  setDialogSeed({
                    appointment: null,
                    start: defaultNewStart(selectedDate),
                  })
                }
                className="text-xs sm:text-base"
              >
                <CalendarPlus
                  aria-hidden
                  className="sm:size-5"
                  strokeWidth={1.5}
                />
                <span className="hidden sm:block">Novo agendamento</span>
                <span className="sm:hidden">Agendar</span>
              </Button>
            </div>
          </div>

          {/* Faixa 2: navegação de período. */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Período anterior"
                onClick={() => navigate(-1)}
                className="inline-flex size-11 items-center justify-center rounded-sm text-text-2 transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <ChevronLeft aria-hidden className="size-5" strokeWidth={1.5} />
              </button>
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={goToday}
              >
                Hoje
              </Button>
              <button
                type="button"
                aria-label="Próximo período"
                onClick={() => navigate(1)}
                className="inline-flex size-11 items-center justify-center rounded-sm text-text-2 transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <ChevronRight
                  aria-hidden
                  className="size-5"
                  strokeWidth={1.5}
                />
              </button>
            </div>

            <p
              aria-live="polite"
              className="min-w-40 text-sm font-semibold capitalize text-text-2"
            >
              {periodLabel}
            </p>
          </div>

          {/* Faixa 3: visualização e filtro por profissional. */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Saiu o `ml-auto`: ele existia para empurrar o segmentado para a
                direita na barra única, e com `justify-center` no celular era
                justamente o que jogava tudo fora do eixo. */}
            <div
              role="group"
              aria-label="Visualização"
              className="inline-flex h-10 w-full items-center justify-around rounded-sm bg-surface-2 p-1 sm:w-auto sm:justify-start sm:gap-1"
            >
              {(["dia", "semana", "mes"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => switchView(v)}
                  className={cn(
                    "inline-flex h-8 items-center rounded-[6px] px-3 text-sm capitalize transition-colors duration-150",
                    "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                    view === v
                      ? "bg-surface font-semibold text-primary shadow-sm"
                      : "text-text-2 hover:text-text",
                  )}
                >
                  {v === "mes" ? "Mês" : v}
                </button>
              ))}
            </div>

            {doctors.length > 1 && (
              <Select value={doctorFilter} onValueChange={setDoctorFilter}>
                <SelectTrigger
                  aria-label="Filtrar por profissional"
                  // Largura total no celular: `w-44` fixo sobrava metade da
                  // linha e o nome do profissional truncava sem precisar.
                  className="h-11 w-full text-sm sm:w-44"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos os profissionais</SelectItem>
                  {doctors.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </div>
      </Reveal>

      {/* Corpo: grade + detalhe do dia (direita ≥1280, abaixo antes) */}
      <Reveal index={1}>
        <DndContext
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragStart={() => (suppressClick.current = true)}
          onDragEnd={onDragEnd}
          onDragCancel={() =>
            setTimeout(() => (suppressClick.current = false), 0)
          }
          accessibility={{ announcements, screenReaderInstructions }}
        >
          <div
            className={cn(
              "grid gap-4",
              view !== "mes" && "xl:grid-cols-[1fr_21rem]",
            )}
          >
            {view === "semana" && <TimeGrid days={weekDays} {...gridCommon} />}
            {view === "dia" && <TimeGrid days={[anchor]} {...gridCommon} />}
            {view === "mes" && (
              <MonthView
                anchor={anchor}
                appointments={visible}
                onPickDay={(d) => {
                  setAnchor(d);
                  setSelectedDate(d);
                  switchView("dia");
                }}
              />
            )}
            {view !== "mes" && (
              <DayDetail
                date={selectedDate}
                appointments={visible}
                canStart={canStart}
              />
            )}
          </div>
        </DndContext>
      </Reveal>

      <AppointmentDialog
        seed={dialogSeed}
        onOpenChange={(o) => !o && setDialogSeed(null)}
        patients={patients}
        doctors={doctors}
        defaultDoctorId={
          doctors.some((d) => d.id === currentUserId)
            ? currentUserId
            : (doctors[0]?.id ?? currentUserId)
        }
      />
      <ConnectCalendarDialog
        open={connectOpen}
        onOpenChange={setConnectOpen}
        initialToken={feedToken}
        origin={origin}
      />
    </div>
  );
}

/** "Novo agendamento" pelo botão: próximo horário redondo do dia selecionado. */
function defaultNewStart(day: Date): Date {
  const d = new Date(day);
  const now = new Date();
  d.setHours(Math.min(19, Math.max(8, now.getHours() + 1)), 0, 0, 0);
  return d;
}
