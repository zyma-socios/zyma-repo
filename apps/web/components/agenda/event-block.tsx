"use client";

import { useState } from "react";
import Link from "next/link";
import { useDraggable } from "@dnd-kit/core";
import { format } from "date-fns";
import { CalendarClock, Mic, Trash2, UserRound } from "lucide-react";
import {
  APPOINTMENT_STATUS_LABEL,
  APPT_TYPE_LABEL,
  type AppointmentStatus,
} from "@repo/contracts";
import { Avatar, AvatarFallback } from "@repo/ui/avatar";
import { initials } from "@repo/ui/initials";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/cn";
import { Popover, PopoverContent, PopoverTrigger } from "@repo/ui/popover";
import {
  HOUR_END,
  HOUR_PX,
  HOUR_START,
  minutesFromGridStart,
  type AgendaAppointment,
} from "./types";

/** Cor do bloco = STATUS, nunca tipo (handoff §2). Texto sempre junto da cor. */
const STATUS_BLOCK: Record<AppointmentStatus, string> = {
  AGENDADO: "border-l-muted bg-surface-2 text-text",
  CONFIRMADO:
    "border-l-primary bg-[color-mix(in_srgb,var(--primary)_12%,var(--surface))] text-text",
  CONCLUIDO:
    "border-l-mint bg-[color-mix(in_srgb,var(--mint)_14%,var(--surface))] text-text",
  CANCELADO: "border-l-border bg-surface-2 text-muted line-through opacity-70",
  FALTOU:
    "border-l-danger bg-[color-mix(in_srgb,var(--danger)_10%,var(--surface))] text-text",
};

export const STATUS_BADGE: Record<
  AppointmentStatus,
  "neutral" | "primary" | "success" | "warning" | "info" | "danger"
> = {
  AGENDADO: "neutral",
  CONFIRMADO: "primary",
  CONCLUIDO: "success",
  CANCELADO: "neutral",
  FALTOU: "danger",
};

export function eventAriaLabel(a: AgendaAppointment): string {
  return `${a.patientName}, ${format(new Date(a.startsAtISO), "HH:mm")}, ${APPT_TYPE_LABEL[a.type]}, ${APPOINTMENT_STATUS_LABEL[a.status]}`;
}

/**
 * Bloco de consulta na grade: posicionado por hora/duração, arrastável
 * (reagendar) e clicável (popover de detalhe com ações — handoff §5).
 */
export function EventBlock({
  appointment: a,
  col,
  cols,
  canStart,
  suppressClick,
  onEdit,
  onCancel,
}: {
  appointment: AgendaAppointment;
  col: number;
  cols: number;
  canStart: boolean;
  suppressClick: React.RefObject<boolean>;
  onEdit: (a: AgendaAppointment) => void;
  onCancel: (a: AgendaAppointment) => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const start = new Date(a.startsAtISO);
  // Clamp na faixa 07–20h: consultas fora do expediente ficam encostadas na
  // borda da grade (visíveis e clicáveis; o horário real está no bloco/popover).
  const bandMax = (HOUR_END - HOUR_START) * HOUR_PX;
  const rawTop = (minutesFromGridStart(start) * HOUR_PX) / 60;
  const height = Math.max(22, (a.durationMin * HOUR_PX) / 60);
  const top = Math.min(Math.max(rawTop, 0), bandMax - 24);
  const widthPct = 100 / cols;

  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: a.id,
    data: { appointment: a },
    disabled: a.status === "CANCELADO" || a.status === "CONCLUIDO",
  });

  const timeRange = `${format(start, "HH:mm")}–${format(
    new Date(start.getTime() + a.durationMin * 60_000),
    "HH:mm",
  )}`;

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        if (o && suppressClick.current) return; // clique fantasma pós-drag
        setOpen(o);
        if (!o) setConfirmingCancel(false);
      }}
    >
      <PopoverTrigger
        ref={setNodeRef}
        style={{
          top,
          height,
          left: `calc(${col * widthPct}% + 2px)`,
          width: `calc(${widthPct}% - 4px)`,
          transform: transform
            ? `translate(${transform.x}px, ${transform.y}px)`
            : undefined,
        }}
        {...attributes}
        {...listeners}
        aria-label={eventAriaLabel(a)}
        className={cn(
          "absolute z-10 touch-manipulation overflow-hidden rounded-md border-l-4 px-2 py-1 text-left shadow-sm",
          "transition-[box-shadow,filter] duration-150 hover:shadow-md hover:brightness-[1.03] dark:hover:brightness-110",
          "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
          STATUS_BLOCK[a.status],
          isDragging && "z-30 opacity-60 shadow-lg",
        )}
      >
        <p className="truncate text-xs font-semibold leading-tight">{a.patientName}</p>
        {height >= 40 && (
          <p className="truncate text-[0.6875rem] tabular-nums opacity-80">
            {timeRange} · {APPT_TYPE_LABEL[a.type]}
          </p>
        )}
      </PopoverTrigger>

      <PopoverContent align="start" className="w-72 p-0">
        <div className="border-b border-border px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <Badge variant={STATUS_BADGE[a.status]}>
              {APPOINTMENT_STATUS_LABEL[a.status]}
            </Badge>
            <span className="text-sm tabular-nums text-text-2">{timeRange}</span>
          </div>
          <div className="mt-2.5 flex items-center gap-2.5">
            <Avatar className="size-9">
              <AvatarFallback className="text-xs">{initials(a.patientName)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-text">{a.patientName}</p>
              <p className="truncate text-xs text-text-2">
                {APPT_TYPE_LABEL[a.type]} · {a.durationMin} min · {a.doctorName}
              </p>
            </div>
          </div>
          {a.notes && <p className="mt-2 text-xs text-text-2">{a.notes}</p>}
        </div>

        <div className="flex flex-col gap-1.5 p-3">
          {canStart && a.status !== "CANCELADO" && a.status !== "CONCLUIDO" && (
            <Button asChild size="md" className="w-full">
              <Link href={`/encontros/novo?appointment=${a.id}&patient=${a.patientId}`}>
                <Mic aria-hidden className="size-4" strokeWidth={1.5} />
                Iniciar consulta
              </Link>
            </Button>
          )}
          <div className="grid grid-cols-2 gap-1.5">
            <Button asChild variant="secondary" size="md">
              <Link href={`/pacientes/${a.patientId}`}>
                <UserRound aria-hidden className="size-4" strokeWidth={1.5} />
                Ver paciente
              </Link>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => {
                setOpen(false);
                onEdit(a);
              }}
            >
              <CalendarClock aria-hidden className="size-4" strokeWidth={1.5} />
              Reagendar
            </Button>
          </div>
          {a.status !== "CANCELADO" && (
            <Button
              type="button"
              variant={confirmingCancel ? "destructive" : "ghost"}
              size="md"
              className={cn(!confirmingCancel && "text-danger hover:bg-danger/10")}
              onClick={() => {
                if (!confirmingCancel) {
                  setConfirmingCancel(true);
                  return;
                }
                setOpen(false);
                onCancel(a);
              }}
            >
              <Trash2 aria-hidden className="size-4" strokeWidth={1.5} />
              {confirmingCancel ? "Confirmar cancelamento" : "Cancelar consulta"}
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
