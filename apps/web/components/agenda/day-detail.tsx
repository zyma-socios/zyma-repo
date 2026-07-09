"use client";

import Link from "next/link";
import { format, isSameDay } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarClock, Mic } from "lucide-react";
import { APPOINTMENT_STATUS_LABEL, APPT_TYPE_LABEL } from "@repo/contracts";
import { Avatar, AvatarFallback } from "@repo/ui/avatar";
import { initials } from "@repo/ui/initials";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { STATUS_BADGE } from "./event-block";
import type { AgendaAppointment } from "./types";

/** Painel do dia selecionado (handoff §1): lista + Iniciar consulta. */
export function DayDetail({
  date,
  appointments,
  canStart,
}: {
  date: Date;
  appointments: AgendaAppointment[];
  canStart: boolean;
}) {
  const list = appointments
    .filter((a) => isSameDay(new Date(a.startsAtISO), date))
    .sort((a, b) => a.startsAtISO.localeCompare(b.startsAtISO));

  return (
    <section
      aria-label={`Consultas de ${format(date, "EEEE, d 'de' MMMM", { locale: ptBR })}`}
      className="flex flex-col rounded-lg border border-border bg-surface"
    >
      <header className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-bold capitalize text-text">
          {format(date, "EEEE, d 'de' MMMM", { locale: ptBR })}
        </h2>
      </header>

      <div className="flex flex-col gap-2 p-3">
        {list.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <CalendarClock aria-hidden className="size-6 text-muted" strokeWidth={1.5} />
            <p className="text-sm text-text-2">Nada agendado.</p>
            {canStart && (
              <Button asChild variant="tonal" size="sm">
                <Link href="/consultas/nova">
                  <Mic aria-hidden className="size-4" strokeWidth={1.5} />
                  Iniciar consulta avulsa
                </Link>
              </Button>
            )}
          </div>
        )}

        {list.map((a) => {
          const start = new Date(a.startsAtISO);
          const active = a.status !== "CANCELADO" && a.status !== "CONCLUIDO";
          return (
            <article
              key={a.id}
              className="rounded-md border border-border p-3 transition-[border-color,box-shadow] duration-150 hover:border-primary/30 hover:shadow-sm"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-11 shrink-0 text-sm font-bold tabular-nums text-text">
                  {format(start, "HH:mm")}
                </span>
                <Avatar className="size-8">
                  <AvatarFallback className="text-xs">{initials(a.patientName)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/pacientes/${a.patientId}`}
                    className="block truncate text-sm font-semibold text-text underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                  >
                    {a.patientName}
                  </Link>
                  <p className="truncate text-xs text-text-2">
                    {APPT_TYPE_LABEL[a.type]} · {a.durationMin} min
                  </p>
                </div>
                <Badge variant={STATUS_BADGE[a.status]}>
                  {APPOINTMENT_STATUS_LABEL[a.status]}
                </Badge>
              </div>
              {canStart && active && (
                <Button asChild size="sm" className="mt-2.5 w-full">
                  <Link href={`/consultas/nova?appointment=${a.id}&patient=${a.patientId}`}>
                    <Mic aria-hidden className="size-4" strokeWidth={1.5} />
                    Iniciar consulta
                  </Link>
                </Button>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
