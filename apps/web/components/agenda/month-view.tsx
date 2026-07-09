"use client";

import { useMemo } from "react";
import {
  addDays,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import { cn } from "@repo/ui/cn";
import type { AgendaAppointment } from "./types";

/** Visão Mês: contagem/pontos por dia; clicar → view Dia (handoff §1). */
export function MonthView({
  anchor,
  appointments,
  onPickDay,
}: {
  anchor: Date;
  appointments: AgendaAppointment[];
  onPickDay: (d: Date) => void;
}) {
  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(anchor), { weekStartsOn: 1 });
    const list: Date[] = [];
    for (let d = start; d <= end; d = addDays(d, 1)) list.push(d);
    return list;
  }, [anchor]);

  const countFor = (day: Date) =>
    appointments.filter(
      (a) => a.status !== "CANCELADO" && isSameDay(new Date(a.startsAtISO), day),
    ).length;

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface">
      <div className="grid grid-cols-7 border-b border-border">
        {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d) => (
          <span
            key={d}
            className="py-2 text-center text-[0.6875rem] font-semibold uppercase text-muted"
          >
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day) => {
          const count = countFor(day);
          const inMonth = isSameMonth(day, anchor);
          return (
            <button
              key={day.toISOString()}
              type="button"
              onClick={() => onPickDay(day)}
              aria-label={`${format(day, "d 'de' MMMM", { locale: ptBR })}, ${
                count === 0 ? "sem consultas" : `${count} consulta${count > 1 ? "s" : ""}`
              }`}
              className={cn(
                "flex min-h-20 flex-col items-center gap-1 border-b border-l border-border/60 p-2 transition-colors first:border-l-0",
                "hover:bg-sec-container/25 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring",
                !inMonth && "bg-surface-2/40",
              )}
            >
              <span
                className={cn(
                  "flex size-7 items-center justify-center rounded-full text-sm tabular-nums",
                  isToday(day)
                    ? "bg-primary font-bold text-on-primary"
                    : inMonth
                      ? "text-text"
                      : "text-muted/60",
                )}
              >
                {format(day, "d")}
              </span>
              {count > 0 && (
                <span className="flex items-center gap-0.5" aria-hidden>
                  {Array.from({ length: Math.min(count, 3) }).map((_, i) => (
                    <span key={i} className="size-1.5 rounded-full bg-primary" />
                  ))}
                  {count > 3 && (
                    <span className="text-[0.625rem] font-semibold text-primary">
                      +{count - 3}
                    </span>
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
