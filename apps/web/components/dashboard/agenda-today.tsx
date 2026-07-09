"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarClock, List, Mic, FileText } from "lucide-react";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/cn";
import { EmptyState } from "./empty-state";

/** Consulta do dia serializada para o client (datas em ISO). */
export interface TodayAppointment {
  id: string;
  patientId: string;
  patientName: string;
  startsAtISO: string;
  status: "AGENDADO" | "CONFIRMADO" | "CONCLUIDO" | "CANCELADO";
  /** Rascunho pronto para revisar (AGUARDANDO_REVISAO)? */
  draftReady: boolean;
}

const VIEW_KEY = "zyma.inicio-agenda-view";

/**
 * Painel "Consultas de hoje" com toggle Calendário (padrão) / Lista
 * (handoff §2.3). A escolha persiste em localStorage.
 */
export function AgendaToday({ appointments }: { appointments: TodayAppointment[] }) {
  const [view, setView] = useState<"calendar" | "list">("calendar");
  useEffect(() => {
    if (localStorage.getItem(VIEW_KEY) === "list") setView("list");
  }, []);

  function switchView(v: "calendar" | "list") {
    setView(v);
    localStorage.setItem(VIEW_KEY, v);
  }

  const active = appointments.filter((a) => a.status !== "CANCELADO");

  return (
    <section aria-labelledby="agenda-hoje-titulo" className="rounded-lg border border-border bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
        <h2 id="agenda-hoje-titulo" className="text-lg font-bold">
          Consultas de hoje
        </h2>
        {/* Segmented Calendário/Lista */}
        <div
          role="group"
          aria-label="Modo de exibição"
          className="inline-flex h-10 items-center gap-1 rounded-sm bg-surface-2 p-1"
        >
          <SegmentButton
            active={view === "calendar"}
            onClick={() => switchView("calendar")}
            icon={<CalendarClock aria-hidden className="size-4" strokeWidth={1.5} />}
          >
            Calendário
          </SegmentButton>
          <SegmentButton
            active={view === "list"}
            onClick={() => switchView("list")}
            icon={<List aria-hidden className="size-4" strokeWidth={1.5} />}
          >
            Lista
          </SegmentButton>
        </div>
      </header>

      <div className="p-5">
        {active.length === 0 ? (
          <EmptyState
            className="border-0 bg-transparent py-10"
            icon={<CalendarClock strokeWidth={1.5} />}
            title="Nada agendado"
            description="Que tal iniciar uma consulta avulsa?"
            action={
              <Button asChild size="md">
                <Link href="/consultas/nova">
                  <Mic aria-hidden className="size-4" strokeWidth={1.5} />
                  Iniciar consulta
                </Link>
              </Button>
            }
          />
        ) : view === "calendar" ? (
          <DayCalendar appointments={active} />
        ) : (
          <DayList appointments={active} />
        )}
      </div>
    </section>
  );
}

function SegmentButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-[6px] px-3 text-sm transition-colors duration-150",
        "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
        active ? "bg-surface font-semibold text-primary shadow-sm" : "text-text-2 hover:text-text",
      )}
    >
      {icon}
      {children}
    </button>
  );
}

/* ── Visão Calendário: faixas por hora com blocos ─────────────────────── */

function DayCalendar({ appointments }: { appointments: TodayAppointment[] }) {
  const hours = appointments.map((a) => new Date(a.startsAtISO).getHours());
  const from = Math.min(8, ...hours);
  const to = Math.max(18, ...hours);
  const rows = Array.from({ length: to - from + 1 }, (_, i) => from + i);

  return (
    <ol aria-label="Agenda do dia por hora" className="flex flex-col">
      {rows.map((hour) => {
        const slot = appointments.filter(
          (a) => new Date(a.startsAtISO).getHours() === hour,
        );
        return (
          <li key={hour} className="flex min-h-14 gap-3 border-t border-border py-2 first:border-t-0">
            <span className="w-12 shrink-0 pt-1.5 text-right text-xs tabular-nums text-muted">
              {String(hour).padStart(2, "0")}:00
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              {slot.map((a) => (
                <AppointmentBlock key={a.id} appointment={a} />
              ))}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function AppointmentBlock({ appointment: a }: { appointment: TodayAppointment }) {
  const time = new Date(a.startsAtISO).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const done = a.status === "CONCLUIDO";

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 rounded-md border-l-4 bg-surface-2 px-3 py-2",
        "transition-[transform,box-shadow,background-color] duration-150 hover:-translate-y-0.5 hover:bg-sec-container/30 hover:shadow-sm motion-reduce:hover:translate-y-0",
        done ? "border-l-mint" : "border-l-primary",
      )}
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-text">{a.patientName}</p>
        <p className="text-xs tabular-nums text-text-2">
          {time}
          {done && " · realizada"}
        </p>
      </div>
      {done && a.draftReady ? (
        <Button asChild variant="tonal" size="sm">
          <Link href="/consultas">
            <FileText aria-hidden className="size-4" strokeWidth={1.5} />
            Ver rascunho
          </Link>
        </Button>
      ) : done ? (
        <Badge variant="neutral">Documentada</Badge>
      ) : (
        <Button asChild size="sm">
          <Link href={`/consultas/nova?patient=${a.patientId}&appointment=${a.id}`}>
            <Mic aria-hidden className="size-4" strokeWidth={1.5} />
            Iniciar
          </Link>
        </Button>
      )}
    </div>
  );
}

/* ── Visão Lista ──────────────────────────────────────────────────────── */

function DayList({ appointments }: { appointments: TodayAppointment[] }) {
  return (
    <ol aria-label="Consultas de hoje em lista" className="flex flex-col divide-y divide-border">
      {appointments.map((a) => (
        <li key={a.id} className="py-1.5 first:pt-0 last:pb-0">
          <AppointmentBlock appointment={a} />
        </li>
      ))}
    </ol>
  );
}
