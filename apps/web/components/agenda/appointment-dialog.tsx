"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { History, UserRoundPlus } from "lucide-react";
import { toast } from "sonner";
import { APPT_TYPE_LABEL, DURATIONS_MIN, type ApptType } from "@repo/contracts";
import { Button } from "@repo/ui/button";
import { Checkbox } from "@repo/ui/checkbox";
import { cn } from "@repo/ui/cn";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Combobox } from "@repo/ui/combobox";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { Textarea } from "@repo/ui/textarea";
import { createAppointment, updateAppointment } from "@/lib/actions/appointments";
import type { AgendaAppointment, AgendaDoctor } from "./types";

export interface DialogSeed {
  /** Consulta em edição (Reagendar/editar) — null para criar. */
  appointment: AgendaAppointment | null;
  /** Pré-preenchimento ao clicar num slot vazio. */
  start?: Date;
}

interface PatientOption {
  id: string;
  name: string;
}

/**
 * Novo/editar agendamento (handoff §4). Título e ações com cor explícita
 * via tokens — nunca herdam do host.
 */
export function AppointmentDialog({
  seed,
  onOpenChange,
  patients,
  doctors,
  defaultDoctorId,
}: {
  seed: DialogSeed | null;
  onOpenChange: (o: boolean) => void;
  patients: PatientOption[];
  doctors: AgendaDoctor[];
  defaultDoctorId: string;
}) {
  const router = useRouter();
  const editing = seed?.appointment ?? null;
  const [pending, setPending] = useState(false);
  const [patientId, setPatientId] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [duration, setDuration] = useState("30");
  const [doctorId, setDoctorId] = useState(defaultDoctorId);
  const [type, setType] = useState<ApptType>("ROTINA");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [markDone, setMarkDone] = useState(true);

  // Opções do Combobox (busca por digitação): id→value, nome→label. Memoizado
  // porque `patients` pode ter centenas de itens (B16).
  const patientOptions = useMemo(
    () => patients.map((p) => ({ value: p.id, label: p.name })),
    [patients],
  );
  const doctorOptions = useMemo(
    () => doctors.map((d) => ({ value: d.id, label: d.name })),
    [doctors],
  );

  // Aviso de registro retroativo: o horário escolhido já passou (handoff/feedback).
  const isPast =
    !!date && !!time && new Date(`${date}T${time}:00`).getTime() < Date.now() - 60_000;

  useEffect(() => {
    if (!seed) return;
    const base = editing ? new Date(editing.startsAtISO) : (seed.start ?? new Date());
    setPatientId(editing?.patientId ?? "");
    setDate(format(base, "yyyy-MM-dd"));
    setTime(format(base, "HH:mm"));
    setDuration(String(editing?.durationMin ?? 30));
    setDoctorId(editing?.doctorId ?? defaultDoctorId);
    setType(editing?.type ?? "ROTINA");
    setNotes(editing?.notes ?? "");
    setError(null);
  }, [seed, editing, defaultDoctorId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!patientId) {
      setError("Escolha o paciente.");
      return;
    }
    setPending(true);
    const startsAt = new Date(`${date}T${time}:00`);
    const payload = {
      patientId,
      doctorId,
      startsAt,
      durationMin: Number(duration),
      type,
      notes: notes || undefined,
    };
    const res = editing
      ? await updateAppointment({ ...payload, appointmentId: editing.id })
      : await createAppointment({
          ...payload,
          // Registro retroativo: nasce "Realizada" se o usuário mantiver a opção.
          ...(isPast && markDone ? { status: "CONCLUIDO" as const } : {}),
        });
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(editing ? "Agendamento atualizado." : "Consulta agendada.");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={!!seed} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          {/* Cor explícita (bug recorrente do handoff §10). */}
          <DialogTitle className="text-text">
            {editing ? "Editar agendamento" : "Novo agendamento"}
          </DialogTitle>
          <DialogDescription>
            {editing
              ? "Ajuste horário, duração ou detalhes da consulta."
              : "Agende uma consulta para um paciente da clínica."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="flex flex-col gap-4">
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="appt-patient">Paciente</Label>
            <Combobox
              id="appt-patient"
              options={patientOptions}
              value={patientId}
              onValueChange={setPatientId}
              placeholder="Escolha o paciente"
              searchPlaceholder="Buscar paciente…"
              emptyText="Nenhum paciente encontrado."
            />
            <Link
              href="/pacientes?novo=1"
              className="inline-flex items-center gap-1 self-start rounded-sm text-xs font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              <UserRoundPlus aria-hidden className="size-3.5" strokeWidth={2} />
              Cadastrar novo paciente
            </Link>
          </div>

          {isPast && (
            <div
              role="status"
              className="flex flex-col gap-2 rounded-md border border-warning/40 bg-surface-warning px-3 py-2.5"
            >
              <p className="flex items-start gap-2 text-sm text-text">
                <History
                  aria-hidden
                  className="mt-0.5 size-4 shrink-0 text-warning"
                  strokeWidth={1.5}
                />
                Este horário já passou: a consulta entra como registro
                retroativo, não como agendamento futuro.
              </p>
              {!editing && (
                <label className="flex cursor-pointer items-center gap-2 pl-6 text-sm text-text-2">
                  <Checkbox
                    checked={markDone}
                    onCheckedChange={(c) => setMarkDone(c === true)}
                  />
                  Já marcar como <strong className="text-text">Realizada</strong>
                </label>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="appt-date">Data</Label>
              <Input
                id="appt-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="appt-time">Horário</Label>
              <Input
                id="appt-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="appt-duration">Duração</Label>
              <Select value={duration} onValueChange={setDuration}>
                <SelectTrigger id="appt-duration">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DURATIONS_MIN.map((d) => (
                    <SelectItem key={d} value={String(d)}>
                      {d} min
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {doctors.length > 1 && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="appt-doctor">Profissional</Label>
              <Combobox
                id="appt-doctor"
                options={doctorOptions}
                value={doctorId}
                onValueChange={setDoctorId}
                placeholder="Escolha o profissional"
                searchPlaceholder="Buscar profissional…"
                emptyText="Nenhum profissional encontrado."
              />
            </div>
          )}

          <fieldset className="flex flex-col gap-1.5">
            <legend className="text-[0.8125rem] font-semibold leading-snug text-text-2">
              Tipo
            </legend>
            <div className="flex flex-wrap gap-2 pt-1.5" role="group" aria-label="Tipo de consulta">
              {(Object.keys(APPT_TYPE_LABEL) as ApptType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={type === t}
                  onClick={() => setType(t)}
                  className={cn(
                    "min-h-11 rounded-full px-4 py-2 text-sm font-medium transition-[background-color,color,border-color,transform] duration-150 active:scale-95 motion-reduce:active:scale-100",
                    "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                    type === t
                      ? "bg-primary text-on-primary"
                      : "border border-border bg-surface text-text-2 hover:border-primary/40 hover:text-text",
                  )}
                >
                  {APPT_TYPE_LABEL[t]}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="appt-notes">
              Observações <span className="font-normal text-muted">(opcional)</span>
            </Label>
            <Textarea
              id="appt-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
              placeholder="Ex.: paciente pediu encaixe, trazer exames…"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              className="text-text-2"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" loading={pending} className="text-on-primary">
              {editing ? "Salvar" : "Agendar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
