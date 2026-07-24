"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardList, FileText, Mic, TestTube } from "lucide-react";
import { toast } from "sonner";
import {
  ENCOUNTER_TYPE_ORDER,
  ENCOUNTER_TYPE_SPEC,
  type EncounterFieldKey,
  type EncounterType,
} from "@repo/contracts";
import { Avatar, AvatarFallback } from "@repo/ui/avatar";
import { initials } from "@repo/ui/initials";
import { Button } from "@repo/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import { Label } from "@repo/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { Textarea } from "@repo/ui/textarea";
import { createManualEncounter } from "@/lib/actions/scribe";
import { ConsentGate } from "./consent-gate";

/**
 * Passo 1 do encontro (Épico 29): QUE tipo de encontro, e para quem.
 *
 * Antes esta tela só sabia fazer uma coisa — consentimento de gravação e
 * seguir para o scribe. Agora ela bifurca, e a bifurcação é o ponto: consulta
 * grava e passa pelo consentimento; procedimento, exame e anotação livre são
 * digitados aqui mesmo e nunca tocam o gate de gravação, porque não há
 * gravação para consentir.
 */
const TYPE_ICON: Record<EncounterType, React.ElementType> = {
  CONSULTA: Mic,
  PROCEDIMENTO: ClipboardList,
  EXAME: TestTube,
  PERSONALIZADO: FileText,
};

export function NewEncounter({
  patients,
  initialPatientId,
  appointmentId,
  aiExhausted,
}: {
  patients: { id: string; name: string }[];
  initialPatientId: string | null;
  appointmentId: string | null;
  /** Franquia de IA no fim: muda o que a opção "Consulta" promete. */
  aiExhausted: boolean;
}) {
  const router = useRouter();
  const [type, setType] = useState<EncounterType>("CONSULTA");
  const [patientId, setPatientId] = useState(initialPatientId ?? "");
  const [fields, setFields] = useState<Partial<Record<EncounterFieldKey, string>>>({});
  const [pending, setPending] = useState(false);

  const spec = ENCOUNTER_TYPE_SPEC[type];
  const patient = patients.find((p) => p.id === patientId) ?? null;

  const missing = spec.fields
    .filter((f) => f.required && !fields[f.key]?.trim())
    .map((f) => f.label);
  const canSubmit = !!patientId && missing.length === 0;

  async function submitManual() {
    if (!canSubmit) return;
    setPending(true);
    const res = await createManualEncounter({
      patientId,
      appointmentId: appointmentId ?? undefined,
      type,
      fields,
    });
    setPending(false);
    if (!res.ok || !res.data) {
      toast.error(res.ok ? "Falha ao criar o encontro." : res.error);
      return;
    }
    // Vai direto para a revisão: o conteúdo já existe, falta aprovar.
    router.push(`/encontros/${res.data.sessionId}/revisao`);
  }

  const patientPicker = (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="encontro-patient">Paciente</Label>
      <Select
        value={patientId || undefined}
        onValueChange={setPatientId}
        disabled={!!initialPatientId}
      >
        <SelectTrigger id="encontro-patient">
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
  );

  const patientChip = patient && (
    <div className="flex items-center gap-2.5 rounded-md bg-surface-2 px-3 py-2.5">
      <Avatar className="size-9">
        <AvatarFallback className="text-xs">{initials(patient.name)}</AvatarFallback>
      </Avatar>
      <p className="text-sm font-semibold text-text">{patient.name}</p>
    </div>
  );

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      {/* ── Tipo do encontro ─────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="text-text">Tipo de encontro</CardTitle>
          <CardDescription>
            O tipo decide o que é registrado e que documento sai depois.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <fieldset>
            <legend className="sr-only">Escolha o tipo de encontro</legend>
            {/*
              Rádios nativos sob os rótulos: navegação por setas e o anúncio
              "2 de 4" do leitor de tela vêm de graça. Uma coluna no celular —
              quatro cartões lado a lado em 375px viram texto ilegível.
            */}
            <div className="grid gap-2 sm:grid-cols-2">
              {ENCOUNTER_TYPE_ORDER.map((value) => {
                const option = ENCOUNTER_TYPE_SPEC[value];
                const Icon = TYPE_ICON[value];
                const checked = value === type;
                return (
                  <label
                    key={value}
                    htmlFor={`tipo-${value}`}
                    className={[
                      "flex min-h-11 cursor-pointer gap-3 rounded-md border p-3 transition-colors",
                      "has-[:focus-visible]:outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                      checked
                        ? "border-primary bg-sec-container/30"
                        : "border-border bg-surface hover:border-primary/40",
                    ].join(" ")}
                  >
                    <input
                      id={`tipo-${value}`}
                      type="radio"
                      name="encontro-tipo"
                      value={value}
                      checked={checked}
                      onChange={() => {
                        setType(value);
                        // Campo de um tipo não vaza para o outro.
                        setFields({});
                      }}
                      className="sr-only"
                    />
                    <Icon
                      aria-hidden
                      className={[
                        "mt-0.5 size-4 shrink-0",
                        checked ? "text-primary" : "text-muted",
                      ].join(" ")}
                      strokeWidth={1.5}
                    />
                    <span className="min-w-0">
                      <span className="block text-label text-text">{option.label}</span>
                      <span className="mt-0.5 block text-small text-text-2">
                        {option.description}
                      </span>
                      {value === "CONSULTA" && aiExhausted && (
                        <span className="mt-1 block text-small text-warning">
                          Franquia de IA esgotada: só no modo manual.
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        </CardContent>
      </Card>

      {/*
        CONSULTA mantém o gate de consentimento intacto (é o fluxo do scribe,
        e o Épico 29 não encosta nele). Os demais tipos caem no formulário.
      */}
      {type === "CONSULTA" ? (
        <ConsentGate
          patientId={patientId}
          appointmentId={appointmentId}
          patientPicker={patientPicker}
          patientChip={patientChip}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-text">{spec.label}</CardTitle>
            <CardDescription>
              Isto entra no prontuário do paciente e você revisa antes de aprovar.
              Sem gravação e sem IA.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            {patientPicker}
            {patientChip}

            {spec.fields.map((field) => (
              <div key={field.key} className="flex flex-col gap-1.5">
                <Label htmlFor={`campo-${field.key}`}>
                  {field.label}
                  {!field.required && (
                    <span className="ml-1 font-normal text-muted">(opcional)</span>
                  )}
                </Label>
                <Textarea
                  id={`campo-${field.key}`}
                  rows={field.key === "queixaPrincipal" ? 2 : 5}
                  placeholder={field.placeholder}
                  value={fields[field.key] ?? ""}
                  onChange={(e) =>
                    setFields((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                />
              </div>
            ))}

            <Button
              type="button"
              className="w-full"
              disabled={!canSubmit}
              loading={pending}
              onClick={submitManual}
            >
              Registrar {spec.label.toLowerCase()}
            </Button>
            {/* Diz O QUE falta, em vez de só desabilitar o botão em silêncio. */}
            {!patientId ? (
              <p className="text-small text-text-2">Escolha o paciente para continuar.</p>
            ) : missing.length > 0 ? (
              <p className="text-small text-text-2">
                Preencha {missing.join(" e ").toLowerCase()} para continuar.
              </p>
            ) : null}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
