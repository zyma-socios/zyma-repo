"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EarOff, Mic, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@repo/ui/avatar";
import { initials } from "@repo/ui/initials";
import { Button } from "@repo/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import { Checkbox } from "@repo/ui/checkbox";
import { Label } from "@repo/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { startConsultationWithConsent } from "@/lib/actions/scribe";

/**
 * Passo 1 do scribe: escolher o paciente (se não veio da agenda) e registrar
 * o CONSENTIMENTO — gate obrigatório antes de qualquer gravação.
 */
export function NewConsultation({
  patients,
  initialPatientId,
  appointmentId,
}: {
  patients: { id: string; name: string }[];
  initialPatientId: string | null;
  appointmentId: string | null;
}) {
  const router = useRouter();
  const [patientId, setPatientId] = useState(initialPatientId ?? "");
  const [consented, setConsented] = useState(false);
  const [pending, setPending] = useState(false);

  const patient = patients.find((p) => p.id === patientId) ?? null;

  async function begin() {
    if (!patientId || !consented) return;
    setPending(true);
    const res = await startConsultationWithConsent({
      patientId,
      appointmentId: appointmentId ?? undefined,
      confirmed: true,
    });
    setPending(false);
    if (!res.ok || !res.data) {
      toast.error(res.ok ? "Falha ao iniciar." : res.error);
      return;
    }
    router.push(`/consultas/${res.data.sessionId}`);
  }

  return (
    <div className="mx-auto w-full max-w-xl">
      <Card className="overflow-hidden">
        <CardHeader className="bg-sec-container/30">
          <CardTitle className="text-text">Antes de começar</CardTitle>
          <CardDescription>
            O consentimento do paciente é o gate da gravação — registrado com
            data, hora e finalidade.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5 pt-5">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="scribe-patient">Paciente</Label>
            <Select
              value={patientId || undefined}
              onValueChange={setPatientId}
              disabled={!!initialPatientId}
            >
              <SelectTrigger id="scribe-patient">
                <SelectValue placeholder="Escolha o paciente" />
              </SelectTrigger>
              <SelectContent>
                {patients.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {patient && (
            <div className="flex items-center gap-2.5 rounded-md bg-surface-2 px-3 py-2.5">
              <Avatar className="size-9">
                <AvatarFallback className="text-xs">{initials(patient.name)}</AvatarFallback>
              </Avatar>
              <p className="text-sm font-semibold text-text">{patient.name}</p>
            </div>
          )}

          <ul className="flex flex-col gap-2.5 text-sm text-text-2">
            <li className="flex gap-2.5">
              <Mic aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" strokeWidth={1.5} />
              A conversa da consulta será transcrita para rascunhar o prontuário
              — que você revisa e assina.
            </li>
            <li className="flex gap-2.5">
              <EarOff aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" strokeWidth={1.5} />
              <span>
                <strong className="text-text">O áudio não é guardado</strong> — é
                descartado automaticamente assim que a transcrição termina.
              </span>
            </li>
            <li className="flex gap-2.5">
              <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" strokeWidth={1.5} />
              <span>
                O registro do consentimento (LGPD) fica na trilha de auditoria da
                clínica. Detalhes na{" "}
                <a
                  href="/privacidade"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-sm font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  política de privacidade
                </a>
                .
              </span>
            </li>
          </ul>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-input-border bg-input-bg p-3">
            <Checkbox
              checked={consented}
              onCheckedChange={(c) => setConsented(c === true)}
              aria-describedby="consent-desc"
              className="mt-0.5"
            />
            <span id="consent-desc" className="text-sm leading-relaxed text-text">
              Informei o paciente e ele <strong>consentiu verbalmente</strong> com
              a gravação desta consulta para fins de registro em prontuário.
            </span>
          </label>

          <Button
            type="button"
            className="w-full"
            disabled={!patientId || !consented}
            loading={pending}
            onClick={begin}
          >
            Confirmar consentimento e continuar
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
