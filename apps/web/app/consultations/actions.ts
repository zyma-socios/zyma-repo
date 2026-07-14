"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Prisma, withTenant } from "@repo/db";
import { RecordAuditSchema, type RecordAuditInput } from "@repo/contracts";
import {
  ASRError,
  LLMError,
  ProntuarioService,
  type ASRPort,
  type LLMPort,
} from "@repo/core";
import { requireTenant, tenantRepositories } from "@/lib/tenant";
import { enqueueScribeJob } from "@/lib/scribe";
import { CONSENT_TERM_VERSION } from "@/lib/legal";
import { CaptureMode } from "@/lib/capture-mode";
import { fromFormValues, readFormValues } from "@/lib/prontuario-form";

/** Audit dentro de uma tx (atômico) — valida a action contra o enum do contrato. */
function auditData(tenantId: string, input: RecordAuditInput) {
  const parsed = RecordAuditSchema.parse(input);
  return {
    tenantId,
    action: parsed.action,
    ...(parsed.userId ? { userId: parsed.userId } : {}),
    ...(parsed.metadata
      ? { metadata: parsed.metadata as Prisma.InputJsonValue }
      : {}),
  };
}

/** Aprovação não transcreve nem estrutura — stubs que lançam se algo os chamar. */
const neverASR: ASRPort = {
  async transcribe() {
    throw new ASRError("Fluxo de revisão não transcreve.");
  },
};
const neverLLM: LLMPort = {
  async structure() {
    throw new LLMError("Fluxo de revisão não estrutura.");
  },
};

/** Registra o consentimento de gravação do paciente (LGPD, CLAUDE.md §5). */
export async function registerConsent(patientId: string): Promise<void> {
  const { tenantId, userId } = await requireTenant();
  await withTenant(tenantId, async (tx) => {
    await tx.consent.create({
      data: { tenantId, patientId, termVersion: CONSENT_TERM_VERSION },
    });
    await tx.auditLog.create({
      data: auditData(tenantId, {
        action: "consent.given",
        userId,
        metadata: { patientId, termVersion: CONSENT_TERM_VERSION },
      }),
    });
  });
  revalidatePath("/consultations/new");
}

interface StartInput {
  patientId?: string;
  appointmentId?: string;
  mode: CaptureMode;
}

/** Validação manual (web não tem zod): mode ∈ CaptureMode e patientId||appointmentId. */
function parseStart(formData: FormData): StartInput {
  const patientId = formData.get("patientId");
  const appointmentId = formData.get("appointmentId");
  const mode = formData.get("mode");
  const isMode = (v: unknown): v is CaptureMode =>
    v === CaptureMode.AMBIENTE || v === CaptureMode.DITADO || v === CaptureMode.MANUAL;
  if (!isMode(mode)) throw new Error("Modo de captura inválido.");
  const pid = typeof patientId === "string" && patientId ? patientId : undefined;
  const aid =
    typeof appointmentId === "string" && appointmentId ? appointmentId : undefined;
  if (!pid && !aid) {
    throw new Error("Informe patientId (walk-in) ou appointmentId (agendado).");
  }
  return { ...(pid ? { patientId: pid } : {}), ...(aid ? { appointmentId: aid } : {}), mode };
}

/**
 * Inicia a consulta no modo escolhido. Gating de consentimento é reforçado no
 * servidor ANTES do early-return de draft existente (não confiar só na UI):
 * AMBIENTE exige Consent registrado, mesmo quando o appointment já tem draft.
 * O modo vai por ?mode= na URL (schema sem coluna captureMode) + AuditLog.
 * Manual entra direto em revisão com rascunho vazio.
 */
export async function startConsultation(formData: FormData): Promise<void> {
  const { tenantId, userId } = await requireTenant();
  const input = parseStart(formData);

  const target = await withTenant(tenantId, async (tx) => {
    // 1) Resolver patient/appointment (agendado ou walk-in).
    let apptId: string | null = null;
    let patientId: string;
    let existingDraftId: string | null = null;

    if (input.appointmentId) {
      const appt = await tx.appointment.findUnique({
        where: { id: input.appointmentId },
        select: { id: true, patientId: true, draft: { select: { id: true } } },
      });
      if (!appt) throw new Error("Agendamento não encontrado no tenant.");
      apptId = appt.id;
      patientId = appt.patientId;
      existingDraftId = appt.draft?.id ?? null;
    } else {
      // Walk-in: confirmar que o paciente existe NESTE tenant (RLS) antes de
      // criar Appointment/Draft. A FK Appointment→Patient é checada como dono
      // da tabela e NÃO passa pelo RLS — um patientId forjado de outra clínica
      // seria aceito no insert, poluindo este tenant com linhas cross-tenant.
      const patient = await tx.patient.findUnique({
        where: { id: input.patientId! },
        select: { id: true },
      });
      if (!patient) throw new Error("Paciente não encontrado no tenant.");
      patientId = patient.id;
    }

    // 2) Gate de consentimento ANTES do early-return de draft existente.
    if (input.mode === "AMBIENTE") {
      const consent = await tx.consent.findFirst({ where: { patientId } });
      if (!consent) throw new Error("SEM_CONSENTIMENTO_AMBIENTE");
    }

    // 3) Draft já existe → segue para ele (sem duplicar).
    if (existingDraftId) return { draftId: existingDraftId };

    // 4) Confirma o agendado ou cria o walk-in (ids por cuid; sem updatedAt manual).
    if (apptId) {
      await tx.appointment.update({
        where: { id: apptId },
        data: { status: "CONFIRMADO" },
      });
    } else {
      const appt = await tx.appointment.create({
        data: {
          tenantId,
          patientId,
          doctorId: userId,
          startsAt: new Date(),
          status: "CONFIRMADO",
        },
      });
      apptId = appt.id;
    }

    // 5) Draft: MANUAL nasce pronto para revisão com structured vazio ({} parseia).
    const draft = await tx.prontuarioDraft.create({
      data: {
        tenantId,
        appointmentId: apptId,
        state: input.mode === "MANUAL" ? "AGUARDANDO_REVISAO" : "GRAVANDO",
        ...(input.mode === "MANUAL" ? { structured: {} } : {}),
      },
    });

    await tx.auditLog.create({
      data: auditData(tenantId, {
        action: "consultation.started",
        userId,
        metadata: { draftId: draft.id, patientId, mode: input.mode, appointmentId: apptId },
      }),
    });

    return { draftId: draft.id };
  });

  if (input.mode === "MANUAL") redirect(`/consultations/${target.draftId}/review`);
  redirect(`/consultations/${target.draftId}/record?mode=${input.mode}`);
}

/**
 * Salva o transcript capturado e enfileira a estruturação (worker P3). Guard de
 * estado: só GRAVANDO (caminho normal) ou TRANSCREVENDO (retry de um enqueue que
 * falhou pós-commit) — replay NUNCA regride AGUARDANDO_REVISAO/APROVADO.
 */
export async function saveTranscriptAndStructure(
  draftId: string,
  transcript: string,
  mode: "AMBIENTE" | "DITADO",
): Promise<void> {
  const { tenantId, userId } = await requireTenant();

  await withTenant(tenantId, async (tx) => {
    const draft = await tx.prontuarioDraft.findUnique({
      where: { id: draftId },
      select: { state: true },
    });
    if (!draft) throw new Error("Rascunho não encontrado no tenant.");
    if (draft.state !== "GRAVANDO" && draft.state !== "TRANSCREVENDO") {
      throw new Error(`Transição inválida: ${draft.state} → TRANSCREVENDO`);
    }
    await tx.prontuarioDraft.update({
      where: { id: draftId },
      data: { transcript, state: "TRANSCREVENDO" },
    });
    // Rastro do dado sensível áudio→texto (LGPD, §5.7).
    await tx.auditLog.create({
      data: auditData(tenantId, {
        action: "transcript.saved",
        userId,
        metadata: { draftId, length: transcript.length, mode },
      }),
    });
  });

  // Depois do commit (o worker exige TRANSCREVENDO persistido). Fila real ou in-process.
  await enqueueScribeJob({ draftId, tenantId, mode });
  redirect(`/consultations/${draftId}/review`);
}

/** Salva as edições do médico no rascunho (prontuário aprovado é imutável). */
export async function saveDraftEdits(
  draftId: string,
  formData: FormData,
): Promise<void> {
  const { tenantId, userId } = await requireTenant();
  const structured = fromFormValues(readFormValues(formData));

  // Update + audit na MESMA tx withTenant (atômico/RLS) — a alteração de dado
  // clínico e seu rastro LGPD (§5.7) não podem divergir. Espelha o padrão de
  // saveTranscriptAndStructure (antes: repo + audit.record eram 2 transações).
  await withTenant(tenantId, async (tx) => {
    const draft = await tx.prontuarioDraft.findUnique({
      where: { id: draftId },
      select: { state: true },
    });
    if (!draft) throw new Error("Rascunho não encontrado no tenant.");
    if (draft.state === "APROVADO") throw new Error("Prontuário aprovado é imutável.");

    await tx.prontuarioDraft.update({
      where: { id: draftId },
      data: { structured: structured as unknown as Prisma.InputJsonValue },
    });
    await tx.auditLog.create({
      data: auditData(tenantId, {
        action: "draft.edited",
        userId,
        metadata: { draftId },
      }),
    });
  });

  revalidatePath(`/consultations/${draftId}/review`);
}

/**
 * Aprova o rascunho → ProntuarioEntry IMUTÁVEL via service do Yan (valida a
 * transição e audita draft.transitioned + entry.created). O médico revisa e
 * aprova (CFM: a IA auxilia, não decide).
 */
export async function approveDraft(
  draftId: string,
  formData: FormData,
): Promise<void> {
  const { userId } = await requireTenant();
  const content = fromFormValues(readFormValues(formData));

  const { prontuario, audit } = await tenantRepositories();
  const service = new ProntuarioService({
    repo: prontuario,
    audit,
    asr: neverASR,
    llm: neverLLM,
  });
  await service.approveDraft({ draftId, content }, { userId });

  redirect(`/consultations/${draftId}/review?approved=1`);
}
