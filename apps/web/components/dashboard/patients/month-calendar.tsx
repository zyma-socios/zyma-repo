"use client";

import { useMemo, useRef, useState } from "react";
import {
  addDays,
  addMonths,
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
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@repo/ui/cn";

/*
 * Calendário mensal da ficha (handoff §4): dia com consulta = bg primary;
 * retorno futuro = borda tracejada warning; hoje = anel mint. Grid navegável
 * por teclado (setas, Home/End, PageUp/Down) com aria-label por dia.
 */
export function MonthCalendar({
  appointmentISO,
  returnISO,
}: {
  /** Dias com consulta realizada/passada (ISO). */
  appointmentISO: string[];
  /** Dias de retorno futuro agendado (ISO). */
  returnISO: string[];
}) {
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [focused, setFocused] = useState(() => new Date());
  const gridRef = useRef<HTMLDivElement>(null);

  const appointmentDays = useMemo(
    () => appointmentISO.map((d) => new Date(d)),
    [appointmentISO],
  );
  const returnDays = useMemo(() => returnISO.map((d) => new Date(d)), [returnISO]);

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(month), { weekStartsOn: 0 });
    const end = endOfWeek(endOfMonth(month), { weekStartsOn: 0 });
    const list: Date[] = [];
    for (let d = start; d <= end; d = addDays(d, 1)) list.push(d);
    return list;
  }, [month]);

  function focusDay(next: Date) {
    setFocused(next);
    if (!isSameMonth(next, month)) setMonth(startOfMonth(next));
    // Foca após o re-render do grid.
    requestAnimationFrame(() => {
      gridRef.current
        ?.querySelector<HTMLButtonElement>(`[data-day="${format(next, "yyyy-MM-dd")}"]`)
        ?.focus();
    });
  }

  function onKeyDown(e: React.KeyboardEvent, day: Date) {
    const moves: Record<string, () => Date> = {
      ArrowLeft: () => addDays(day, -1),
      ArrowRight: () => addDays(day, 1),
      ArrowUp: () => addDays(day, -7),
      ArrowDown: () => addDays(day, 7),
      Home: () => startOfWeek(day, { weekStartsOn: 0 }),
      End: () => endOfWeek(day, { weekStartsOn: 0 }),
      PageUp: () => addMonths(day, -1),
      PageDown: () => addMonths(day, 1),
    };
    const move = moves[e.key];
    if (move) {
      e.preventDefault();
      focusDay(move());
    }
  }

  function dayInfo(day: Date) {
    const consults = appointmentDays.filter((d) => isSameDay(d, day)).length;
    const isReturn = returnDays.some((d) => isSameDay(d, day));
    let label = format(day, "d 'de' MMMM", { locale: ptBR });
    if (consults > 0) label += `, ${consults} consulta${consults > 1 ? "s" : ""}`;
    if (isReturn) label += ", consulta agendada";
    if (isToday(day)) label += ", hoje";
    return { consults, isReturn, label };
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          aria-label="Mês anterior"
          onClick={() => setMonth((m) => addMonths(m, -1))}
          className="inline-flex size-11 items-center justify-center rounded-sm text-text-2 hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          <ChevronLeft aria-hidden className="size-5" strokeWidth={1.5} />
        </button>
        <p aria-live="polite" className="text-sm font-semibold capitalize">
          {format(month, "MMMM yyyy", { locale: ptBR })}
        </p>
        <button
          type="button"
          aria-label="Próximo mês"
          onClick={() => setMonth((m) => addMonths(m, 1))}
          className="inline-flex size-11 items-center justify-center rounded-sm text-text-2 hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          <ChevronRight aria-hidden className="size-5" strokeWidth={1.5} />
        </button>
      </div>

      <div role="grid" aria-label="Dias de consulta" ref={gridRef}>
        <div role="row" className="grid grid-cols-7 text-center">
          {["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => (
            <span
              key={i}
              role="columnheader"
              aria-hidden
              className="py-1 text-xs font-semibold text-muted"
            >
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day) => {
            const { consults, isReturn, label } = dayInfo(day);
            const inMonth = isSameMonth(day, month);
            const isFocused = isSameDay(day, focused);
            return (
              <button
                key={day.toISOString()}
                type="button"
                role="gridcell"
                data-day={format(day, "yyyy-MM-dd")}
                tabIndex={isFocused ? 0 : -1}
                aria-label={label}
                onKeyDown={(e) => onKeyDown(e, day)}
                onFocus={() => setFocused(day)}
                className={cn(
                  "relative mx-auto my-0.5 flex size-9 items-center justify-center rounded-full text-sm tabular-nums transition-colors",
                  "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                  !inMonth && "text-muted/50",
                  inMonth && consults === 0 && !isReturn && "text-text-2 hover:bg-surface-2",
                  consults > 0 && "bg-primary font-semibold text-on-primary",
                  isReturn && consults === 0 && "border-2 border-dashed border-warning font-semibold text-warning",
                  isToday(day) && "ring-2 ring-mint ring-offset-2 ring-offset-surface",
                )}
              >
                {format(day, "d")}
                {/* Marcador não-cromático para dias com consulta. */}
                {consults > 0 && (
                  <span
                    aria-hidden
                    className="absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-on-primary"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <ul aria-hidden className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-2">
        <li className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-primary" /> Consulta
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full border-2 border-dashed border-warning" />{" "}
          Retorno agendado
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full ring-2 ring-mint" /> Hoje
        </li>
      </ul>
    </div>
  );
}
