"use client";

import { useEffect, useMemo, useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import { format, isSameDay, isToday } from "date-fns";
import { ptBR } from "date-fns/locale";
import { cn } from "@repo/ui/cn";
import { EventBlock } from "./event-block";
import {
  HOUR_END,
  HOUR_PX,
  HOUR_START,
  layoutOverlaps,
  minutesFromGridStart,
  type AgendaAppointment,
} from "./types";

/**
 * Grade de tempo (Dia = 1 coluna, Semana = 7): coluna de horas + colunas de
 * dia; slots de 30min clicáveis (novo agendamento) e droppables (reagendar);
 * linha do "agora" no dia atual (handoff §1/§8).
 */
export function TimeGrid({
  days,
  appointments,
  selectedDate,
  canStart,
  suppressClick,
  onSelectDate,
  onSlotClick,
  onEdit,
  onCancel,
}: {
  days: Date[];
  appointments: AgendaAppointment[];
  selectedDate: Date;
  canStart: boolean;
  suppressClick: React.RefObject<boolean>;
  onSelectDate: (d: Date) => void;
  onSlotClick: (start: Date) => void;
  onEdit: (a: AgendaAppointment) => void;
  onCancel: (a: AgendaAppointment) => void;
}) {
  const hours = Array.from({ length: HOUR_END - HOUR_START }, (_, i) => HOUR_START + i);

  const byDay = useMemo(() => {
    return days.map((day) => {
      const list = appointments.filter((a) => isSameDay(new Date(a.startsAtISO), day));
      return { day, list, layout: layoutOverlaps(list) };
    });
  }, [days, appointments]);

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface">
      {/* Header dos dias */}
      <div
        className="grid border-b border-border"
        style={{ gridTemplateColumns: `3rem repeat(${days.length}, minmax(0,1fr))` }}
      >
        <div aria-hidden />
        {days.map((day) => {
          const today = isToday(day);
          const selected = isSameDay(day, selectedDate);
          return (
            <button
              key={day.toISOString()}
              type="button"
              onClick={() => onSelectDate(day)}
              aria-label={format(day, "EEEE, d 'de' MMMM", { locale: ptBR })}
              aria-pressed={selected}
              className={cn(
                "flex min-h-11 flex-col items-center justify-center gap-0.5 border-l border-border py-1.5 transition-colors first:border-l-0",
                "hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring",
                selected && "bg-sec-container/30",
              )}
            >
              <span className="text-[0.6875rem] font-semibold uppercase text-muted">
                {format(day, "EEEEEE", { locale: ptBR })}
              </span>
              <span
                className={cn(
                  "flex size-7 items-center justify-center rounded-full text-sm font-bold tabular-nums",
                  today ? "bg-primary text-on-primary" : "text-text",
                )}
              >
                {format(day, "d")}
              </span>
            </button>
          );
        })}
      </div>

      {/* Corpo com scroll vertical */}
      <div className="max-h-[34rem] overflow-y-auto">
        <div
          className="grid"
          style={{ gridTemplateColumns: `3rem repeat(${days.length}, minmax(0,1fr))` }}
        >
          {/* Coluna de horas */}
          <div aria-hidden className="relative">
            {hours.map((h) => (
              <div
                key={h}
                style={{ height: HOUR_PX }}
                className="border-b border-border/60 pr-1.5 pt-0.5 text-right text-[0.6875rem] tabular-nums text-muted"
              >
                {String(h).padStart(2, "0")}:00
              </div>
            ))}
          </div>

          {/* Colunas dos dias */}
          {byDay.map(({ day, list, layout }) => (
            <div key={day.toISOString()} className="relative border-l border-border">
              {hours.map((h) =>
                [0, 30].map((min) => (
                  <TimeSlot
                    key={`${h}:${min}`}
                    day={day}
                    hour={h}
                    minute={min}
                    onClick={onSlotClick}
                  />
                )),
              )}
              {list.map((a) => {
                const pos = layout.get(a.id) ?? { col: 0, cols: 1 };
                return (
                  <EventBlock
                    key={a.id}
                    appointment={a}
                    col={pos.col}
                    cols={pos.cols}
                    canStart={canStart}
                    suppressClick={suppressClick}
                    onEdit={onEdit}
                    onCancel={onCancel}
                  />
                );
              })}
              {isToday(day) && <NowLine />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function TimeSlot({
  day,
  hour,
  minute,
  onClick,
}: {
  day: Date;
  hour: number;
  minute: number;
  onClick: (start: Date) => void;
}) {
  const start = useMemo(() => {
    const d = new Date(day);
    d.setHours(hour, minute, 0, 0);
    return d;
  }, [day, hour, minute]);

  const { setNodeRef, isOver } = useDroppable({
    id: `slot|${start.toISOString()}`,
    data: { start },
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      tabIndex={-1}
      aria-label={`${format(start, "EEEE d, HH:mm", { locale: ptBR })} — vazio, criar agendamento`}
      onClick={() => onClick(start)}
      style={{ height: HOUR_PX / 2 }}
      className={cn(
        "block w-full transition-colors",
        minute === 0 ? "border-b border-dashed border-border/40" : "border-b border-border/60",
        "hover:bg-sec-container/25 focus-visible:outline-none focus-visible:bg-sec-container/25",
        isOver && "bg-sec-container/50",
      )}
    />
  );
}

/** Linha do "agora" — só no dia atual; reposiciona a cada minuto. */
function NowLine() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const minutes = minutesFromGridStart(now);
  if (minutes < 0 || minutes > (HOUR_END - HOUR_START) * 60) return null;

  return (
    <div
      aria-hidden
      style={{ top: (minutes * HOUR_PX) / 60 }}
      className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
    >
      <span className="size-2 -translate-x-1 rounded-full bg-danger" />
      <span className="h-px flex-1 bg-danger" />
    </div>
  );
}
