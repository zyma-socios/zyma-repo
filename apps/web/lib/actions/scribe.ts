"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { withTenant, type Prisma } from "@repo/db";
import {
  ApproveSessionSchema,
  ChooseCaptureSchema,
  CreateManualEncounterSchema,
  DEFAULT_TEMPLATES,
  FinalizeRecordingSchema,
  RecordConsentSchema,
  SaveDraftEditsSchema,
  StartSessionSchema,
  scribeModeForCapture,
  type EncounterType,
  type SessionState,
} from "@repo/contracts";
import { AI_QUOTA_ERROR, can, hasDemoMarker } from "@repo/contracts";
import {
  encounterUsesAi,
  pickEncounterFields,
  validateEncounterFields,
} from "@repo/core";
import { requireAppContext, type AppContext } from "@/lib/app-context";
import { getAiQuota, registerAiRetry } from "@/lib/ai-quota";
import { buildQueue, buildScribeService, buildStorage } from "@/lib/scribe-services";
import { CONSENT_TERM_VERSION } from "@/lib/legal";
import {
  CLINICAL_ACCESS_METADATA_ONLY,
  readDraftBy,
  readEntry,
} from "@/lib/clinical-access";

/**
 * Server actions do scribe. RBAC no server via can() (matriz §3.1): conduzir
 * consulta exige prontuario.create — só MEDICO (ADMIN puro é gestor e fica
 * fora do conteúdo clínico). Toda transição de sessão/draft audita.
 */

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

function assertCanRecord(ctx: AppContext): string | null {
  return can(ctx.memberRole, "prontuario", "create")
    ? null
    : "Somente profissionais de saúde conduzem consultas.";
}

/**
 * Autoria da sessão (Épico 14, Bloco 2). `assertCanRecord` só responde "é
 * profissional de saúde?" e o RLS só garante a clínica — nenhum dos dois impede
 * o médico B de mexer na consulta do médico A.
 *
 * Importa além do óbvio: `approveDraft` grava `approvedBy`, e signature.ts só
 * deixa O APROVADOR assinar via ICP. Se B aprova a nota de A, a assinatura fica
 * travada no nome errado — em contexto médico-legal isso não se desfaz depois.
 * Mesma checagem que signature.ts já faz para documento e entry.
 */
const NOT_SESSION_AUTHOR =
  "Somente quem conduziu a consulta pode revisar este prontuário.";

function assertSessionAuthor(
  session: { professionalId: string },
  ctx: AppContext,
): void {
  if (session.professionalId !== ctx.userId) throw new Error(NOT_SESSION_AUTHOR);
}

/**
 * Trava de GRAVAÇÃO por tipo de encontro (Épico 29, achado da /security-review).
 *
 * Antes deste épico toda sessão nascia por `startConsultationWithConsent`, que
 * registra o `Consent` de gravação — logo "existe sessão" implicava "existe
 * consentimento". Com procedimento, exame e personalizado, isso deixou de ser
 * verdade: eles não gravam e por isso NÃO têm Consent.
 *
 * Server action é endpoint HTTP (o comentário do `finalizeRecording` já dizia
 * isso). Sem esta checagem, quem estivesse autenticado como o autor de um
 * exame podia chamar `chooseCapture`/`getAudioUploadUrl` na mão e subir áudio
 * do paciente numa sessão que nunca teve consentimento — exatamente o gate que
 * o produto promete na tela e registra na trilha de auditoria.
 *
 * A pergunta é a MESMA que decide a franquia de IA (`encounterUsesAi`), de
 * propósito: consentimento de gravação e débito de IA acompanham o mesmo fato.
 */
const NOT_RECORDABLE =
  "Este tipo de encontro não é gravado. Só a consulta usa gravação e IA.";

function assertRecordable(session: { type: EncounterType }): void {
  if (!encounterUsesAi(session.type)) throw new Error(NOT_RECORDABLE);
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function transitionSession(
  tenantId: string,
  userId: string,
  sessionId: string,
  to: SessionState,
  extra: Record<string, unknown> = {},
) {
  await withTenant(tenantId, async (tx) => {
    await tx.consultationSession.update({
      where: { id: sessionId },
      data: { state: to, ...extra },
    });
    await tx.auditLog.create({
      data: {
        tenantId,
        userId,
        action: "session.transitioned",
        metadata: { sessionId, to },
      },
    });
  });
}

/** Seed lazy dos modelos de nota da clínica (SOAP adaptado/clássico). */
export async function ensureTemplates(): Promise<void> {
  const ctx = await requireAppContext();
  await withTenant(ctx.tenantId, async (tx) => {
    const count = await tx.prontuarioTemplate.count();
    if (count > 0) return;
    await tx.prontuarioTemplate.createMany({
      data: DEFAULT_TEMPLATES.map((t) => ({
        tenantId: ctx.tenantId,
        name: t.name,
        sections: t.sections,
        isDefault: t.isDefault,
      })),
    });
  });
}

/* ── 1. Consentimento (gate) — cria a sessão JÁ consentida ────────────── */

export async function startConsultationWithConsent(
  input: unknown,
): Promise<ActionResult<{ sessionId: string }>> {
  const ctx = await requireAppContext();
  const denied = assertCanRecord(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = StartSessionSchema.extend({
    confirmed: RecordConsentSchema.shape.confirmed,
  }).safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const sessionId = await withTenant(ctx.tenantId, async (tx) => {
    const patient = await tx.patient.findUnique({
      where: { id: parsed.data.patientId },
      select: { id: true },
    });
    if (!patient) throw new Error("Paciente não encontrado.");

    const session = await tx.consultationSession.create({
      data: {
        tenantId: ctx.tenantId,
        patientId: parsed.data.patientId,
        appointmentId: parsed.data.appointmentId ?? null,
        professionalId: ctx.userId,
        // Este caminho é, por definição, o do scribe: é o único que passa pelo
        // consentimento de gravação. Os demais tipos entram por
        // `createManualEncounter`, que não aceita CONSULTA justamente para
        // ninguém criar consulta pulando este gate.
        type: "CONSULTA",
        state: "CONSENTIDA",
      },
    });
    await tx.consent.create({
      data: {
        tenantId: ctx.tenantId,
        patientId: parsed.data.patientId,
        termVersion: CONSENT_TERM_VERSION,
      },
    });
    await tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "consent.given",
        metadata: {
          sessionId: session.id,
          patientId: parsed.data.patientId,
          termVersion: CONSENT_TERM_VERSION,
          method: "verbal_registrado",
        },
      },
    });
    await tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "session.transitioned",
        metadata: { sessionId: session.id, to: "CONSENTIDA" },
      },
    });
    return session.id;
  });

  return { ok: true, data: { sessionId } };
}

/* ── 2. Escolha de captura ────────────────────────────────────────────── */

export async function chooseCapture(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanRecord(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = ChooseCaptureSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };
  const { sessionId, method } = parsed.data;

  // Franquia de IA — checagem POR ANTECIPAÇÃO (Épico 21, Bloco 1.1).
  // NÃO consome mais aqui: o débito virou atômico e mora no worker, no ponto
  // onde o custo é incorrido. Isto só evita deixar a pessoa gravar a consulta
  // inteira para descobrir no fim que a franquia acabou.
  // MANUAL nunca passa por aqui (startManualEntry). DITADO usa IA como os demais.
  const isAiCapture =
    method === "CELULAR" || method === "COMPUTADOR" || method === "DITADO";
  if (isAiCapture) {
    const quota = await getAiQuota(ctx.tenantId);
    if (quota.exhausted) return { ok: false, error: AI_QUOTA_ERROR };
  }

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const session = await tx.consultationSession.findUnique({
        where: { id: sessionId },
        select: { captureMethod: true, professionalId: true, type: true },
      });
      if (!session) throw new Error("Sessão não encontrada.");
      assertSessionAuthor(session, ctx);
      assertRecordable(session);
      await tx.consultationSession.update({
        where: { id: sessionId },
        data: { state: "CAPTURANDO", captureMethod: method },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "session.transitioned",
          metadata: { sessionId, to: "CAPTURANDO" },
        },
      });
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao iniciar a captura." };
  }
  revalidatePath(`/encontros/${sessionId}`);
  return { ok: true };
}

/** CAPTURANDO → CONSENTIDA: volta a escolher o método (saída do WaitingCard, B5). */
export async function reopenMethodChoice(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanRecord(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = z.object({ sessionId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };
  const { sessionId } = parsed.data;

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const s = await tx.consultationSession.findUnique({
        where: { id: sessionId },
        select: { state: true, professionalId: true, draftId: true },
      });
      if (!s) throw new Error("Sessão não encontrada.");
      assertSessionAuthor(s, ctx);
      // Só antes de existir rascunho: uma sessão que já processou não "volta".
      if (s.state !== "CAPTURANDO" || s.draftId) {
        throw new Error("Esta consulta não está mais na etapa de captura.");
      }
    });
    await transitionSession(ctx.tenantId, ctx.userId, sessionId, "CONSENTIDA", {
      captureMethod: null,
      pairingUsedAt: null, // libera novo pareamento por QR
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Não foi possível voltar." };
  }
  revalidatePath(`/encontros/${sessionId}`);
  return { ok: true };
}

/** Modo manual: cria o rascunho vazio direto em revisão (pula gravação). */
export async function startManualEntry(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanRecord(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = z.object({ sessionId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };
  const { sessionId } = parsed.data;

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const session = await tx.consultationSession.findUnique({ where: { id: sessionId } });
      if (!session) throw new Error("Sessão não encontrada.");
      assertSessionAuthor(session, ctx);

      const appointmentId = await resolveAppointmentId(tx, ctx, session);
      const draft = await tx.prontuarioDraft.create({
        data: {
          tenantId: ctx.tenantId,
          appointmentId,
          state: "AGUARDANDO_REVISAO", // manual: nasce pronto para digitar
          transcript: null,
          structured: {},
        },
      });
      await tx.consultationSession.update({
        where: { id: sessionId },
        data: { state: "PRONTA", captureMethod: "MANUAL", draftId: draft.id },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "session.transitioned",
          metadata: { sessionId, to: "PRONTA", via: "manual" },
        },
      });
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao abrir modo manual." };
  }
  redirect(`/encontros/${sessionId}/revisao`);
}

/* ── Encontro MANUAL: procedimento, exame, personalizado (Épico 29) ───── */

/**
 * Cria um encontro que NÃO grava nada e já nasce com o conteúdo escrito.
 *
 * Por que não reaproveitei `startConsultationWithConsent` + `startManualEntry`:
 * aquele par registra um `Consent` de versão `v1-gravacao-ambiente`, cujo texto
 * diz que o paciente concordou com a GRAVAÇÃO da consulta. Um procedimento
 * digitado à mão não tem gravação — registrar esse consentimento gravaria na
 * trilha de auditoria da clínica que o paciente concordou com algo que nunca
 * lhe foi proposto. Em contexto médico-legal isso não é excesso de zelo: a
 * trilha de consentimento vai inteira na exportação clínica.
 *
 * O conteúdo vai direto para os campos CANÔNICOS do prontuário (ver
 * `encounter.ts` em @repo/contracts), então procedimento e exame aparecem no
 * prontuário, na exportação e no Bundle FHIR sem nenhum código novo.
 *
 * O rascunho nasce em AGUARDANDO_REVISAO — o médico ainda revisa e aprova,
 * exatamente como no manual do scribe. Nada entra no prontuário sem aprovação.
 */
export async function createManualEncounter(
  input: unknown,
): Promise<ActionResult<{ sessionId: string }>> {
  const ctx = await requireAppContext();
  const denied = assertCanRecord(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = CreateManualEncounterSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { patientId, appointmentId, type, fields } = parsed.data;

  // Regra de negócio por tipo (exame sem resultados não é registro de exame).
  const check = validateEncounterFields(type, fields);
  if (!check.ok) {
    return { ok: false, error: `Preencha: ${check.missing.join(", ")}.` };
  }

  /*
   * Trava de segurança que o schema não dá: `fields` é um record, então o
   * corpo da requisição poderia trazer QUALQUER chave canônica — inclusive
   * `prescricoes` num formulário de exame, que a tela nunca mostrou.
   * `pickEncounterFields` fica só com o que o tipo declara.
   */
  const structured = pickEncounterFields(type, fields);

  try {
    const sessionId = await withTenant(ctx.tenantId, async (tx) => {
      const patient = await tx.patient.findUnique({
        where: { id: patientId },
        select: { id: true },
      });
      if (!patient) throw new Error("Paciente não encontrado.");

      const session = await tx.consultationSession.create({
        data: {
          tenantId: ctx.tenantId,
          patientId,
          appointmentId: appointmentId ?? null,
          professionalId: ctx.userId,
          type,
          state: "CONSENTIDA",
        },
      });

      const resolvedAppointmentId = await resolveAppointmentId(tx, ctx, session);
      const draft = await tx.prontuarioDraft.create({
        data: {
          tenantId: ctx.tenantId,
          appointmentId: resolvedAppointmentId,
          state: "AGUARDANDO_REVISAO",
          // Sem áudio e sem transcrição: não houve gravação.
          transcript: null,
          structured,
        },
      });
      await tx.consultationSession.update({
        where: { id: session.id },
        data: { state: "PRONTA", captureMethod: "MANUAL", draftId: draft.id },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "session.transitioned",
          metadata: { sessionId: session.id, to: "PRONTA", via: "manual", type },
        },
      });
      return session.id;
    });

    revalidatePath("/encontros");
    return { ok: true, data: { sessionId } };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Falha ao criar o encontro.",
    };
  }
}

/* ── Pareamento QR (desktop ↔ celular) ────────────────────────────────── */

export async function createPairingToken(
  input: unknown,
): Promise<ActionResult<{ token: string; expiresAt: string }>> {
  const ctx = await requireAppContext();
  const denied = assertCanRecord(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = z.object({ sessionId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };

  const token = randomBytes(16).toString("base64url");
  const expiresAt = new Date(Date.now() + 10 * 60_000); // 10 min

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      // Buscar antes de atualizar: sem isto, qualquer médico da clínica gerava
      // um QR para a consulta de outro (o update era cego).
      const session = await tx.consultationSession.findUnique({
        where: { id: parsed.data.sessionId },
        select: { professionalId: true },
      });
      if (!session) throw new Error("Sessão não encontrada.");
      assertSessionAuthor(session, ctx);
      await tx.consultationSession.update({
        where: { id: parsed.data.sessionId },
        data: {
          pairingTokenHash: sha256(token),
          pairingExpiresAt: expiresAt,
          pairingUsedAt: null,
        },
      });
    });
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Falha ao gerar o pareamento.",
    };
  }

  return { ok: true, data: { token, expiresAt: expiresAt.toISOString() } };
}

/** Celular abriu o QR: valida token (uso único + expiração). */
export async function claimPairing(
  sessionId: string,
  token: string,
): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanRecord(ctx);
  if (denied) return { ok: false, error: denied };

  // Captura via celular é captura com IA: mesma franquia do chooseCapture.
  const quota = await getAiQuota(ctx.tenantId);

  const result = await withTenant(ctx.tenantId, async (tx) => {
    const session = await tx.consultationSession.findUnique({ where: { id: sessionId } });
    if (
      !session ||
      !session.pairingTokenHash ||
      session.pairingTokenHash !== sha256(token) ||
      !session.pairingExpiresAt ||
      session.pairingExpiresAt < new Date() ||
      session.pairingUsedAt
    ) {
      return "invalid" as const;
    }
    // Só checagem por antecipação — o débito é do worker (Bloco 1.1).
    if (quota.exhausted) return "quota" as const;
    await tx.consultationSession.update({
      where: { id: sessionId },
      data: { pairingUsedAt: new Date(), captureMethod: "CELULAR", state: "CAPTURANDO" },
    });
    return "ok" as const;
  });

  if (result === "ok") return { ok: true };
  if (result === "quota") return { ok: false, error: AI_QUOTA_ERROR };
  return { ok: false, error: "Pareamento inválido ou expirado. Gere um novo QR no computador." };
}

/* ── 3. Gravação → pipeline ───────────────────────────────────────────── */

export async function getAudioUploadUrl(
  input: unknown,
): Promise<ActionResult<{ url: string; key: string }>> {
  const ctx = await requireAppContext();
  const denied = assertCanRecord(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = z
    .object({
      // sessionId entra CRU na chave do storage — restringir ao charset de cuid
      // impede path traversal ("../outro-tenant/...") na montagem da chave (5.3).
      sessionId: z.string().regex(/^[A-Za-z0-9_-]+$/, "Sessão inválida."),
      mimeType: z.string().default("audio/webm"),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };

  // E a sessão precisa existir nesta clínica, com o usuário como autor.
  const session = await withTenant(ctx.tenantId, (tx) =>
    tx.consultationSession.findUnique({
      where: { id: parsed.data.sessionId },
      select: { professionalId: true, type: true },
    }),
  );
  if (!session) return { ok: false, error: "Sessão não encontrada." };
  if (session.professionalId !== ctx.userId) {
    return { ok: false, error: NOT_SESSION_AUTHOR };
  }
  // Sem esta linha, dava para pedir URL de upload de áudio para um exame —
  // que nunca passou pelo consentimento de gravação (ver `assertRecordable`).
  if (!encounterUsesAi(session.type)) {
    return { ok: false, error: NOT_RECORDABLE };
  }

  const key = `tmp-audio/${ctx.tenantId}/${parsed.data.sessionId}/${Date.now()}.webm`;
  const { url } = await buildStorage().getUploadUrl({
    key,
    contentType: parsed.data.mimeType,
  });
  return { ok: true, data: { url, key } };
}

export async function finalizeRecording(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanRecord(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = FinalizeRecordingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };
  const { sessionId, audioKey } = parsed.data;

  /*
   * Checagem POR ANTECIPAÇÃO (Épico 21, Bloco 1.1). Esta era a porta que não
   * tinha gate nenhum: server action é endpoint HTTP, então dava para chamar
   * daqui e pular `chooseCapture` inteiro.
   *
   * Ela NÃO autoriza — quem autoriza é o débito atômico no worker. Serve para
   * falhar cedo e bom, antes de enfileirar um job que seria recusado lá na
   * frente depois de o usuário já ter esperado o upload.
   */
  const quota = await getAiQuota(ctx.tenantId);
  if (quota.exhausted) return { ok: false, error: AI_QUOTA_ERROR };

  try {
    const { draftId, captureMethod } = await withTenant(ctx.tenantId, async (tx) => {
      const session = await tx.consultationSession.findUnique({ where: { id: sessionId } });
      if (!session) throw new Error("Sessão não encontrada.");
      assertSessionAuthor(session, ctx);
      // O `draftId` abaixo já barra o encontro manual (ele nasce com rascunho),
      // mas a trava explícita é a que diz o PORQUÊ e não depende de um efeito
      // colateral continuar verdadeiro no próximo refactor.
      assertRecordable(session);
      if (session.draftId) throw new Error("Esta consulta já tem um rascunho.");

      const appointmentId = await resolveAppointmentId(tx, ctx, session);
      const draft = await tx.prontuarioDraft.create({
        data: { tenantId: ctx.tenantId, appointmentId, audioKey, state: "GRAVANDO" },
      });
      await tx.consultationSession.update({
        where: { id: sessionId },
        data: { state: "PROCESSANDO", draftId: draft.id },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "draft.created",
          metadata: { sessionId, draftId: draft.id },
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "session.transitioned",
          metadata: { sessionId, to: "PROCESSANDO" },
        },
      });
      return { draftId: draft.id, captureMethod: session.captureMethod };
    });

    // B27: o modo do LLM vem do método de captura (DITADO → prompt de ditado).
    const mode = scribeModeForCapture(captureMethod);
    await buildQueue().enqueueScribeJob({
      tenantId: ctx.tenantId,
      sessionId,
      draftId,
      audioKey,
      ...(mode ? { mode } : {}),
    });
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Falha ao enviar a gravação.",
    };
  }
  return { ok: true };
}

/** FALHOU → tenta de novo (com transcript preservado, re-estrutura inline). */
export async function retryProcessing(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanRecord(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = z.object({ sessionId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };
  const { sessionId } = parsed.data;

  const session = await withTenant(ctx.tenantId, (tx) =>
    tx.consultationSession.findUnique({ where: { id: sessionId } }),
  );
  if (!session?.draftId) return { ok: false, error: "Sessão sem rascunho." };
  if (session.professionalId !== ctx.userId) {
    return { ok: false, error: NOT_SESSION_AUTHOR };
  }

  /*
   * REGRA DO REPROCESSAMENTO (Épico 21, Bloco 1.1 — decisão registrada).
   *
   * `retryDraft` chama o LLM de novo: é custo real, e até aqui era ilimitado
   * e gratuito (loop de retry = LLM de graça).
   *
   * A regra escolhida: **falha do sistema não consome franquia do cliente,
   * mas o reprocessamento é limitado a UM por rascunho.** Cobrar de novo por
   * uma falha nossa é errado; deixar tentar infinitas vezes é conta aberta.
   * Uma retentativa cobre o caso real (falha transitória de ASR/LLM); daí em
   * diante o caminho é o modo manual ou gravar de novo, que é o que a
   * mensagem de erro já oferece.
   *
   * O registro vai para o ledger com `kind` próprio — entra na atribuição de
   * custo do futuro admin (Bloco 5) sem mexer no contador da franquia.
   */
  const retry = await registerAiRetry(ctx.tenantId, session.draftId);
  if (!retry.allowed) {
    return {
      ok: false,
      error:
        "Este rascunho já foi reprocessado uma vez. Use o modo manual ou grave novamente.",
    };
  }

  /*
   * ⚠️ O `draftId` desce para a medição (feature 2.3), e o resultado é uma
   * SEGUNDA linha de `AiCallUsage` para este mesmo rascunho — de propósito.
   *
   * Isto NÃO é duplicação: foi uma segunda chamada ao provedor, com fatura
   * própria. A franquia acima (`registerAiRetry`) mede o que o CLIENTE pode e é
   * idempotente por rascunho; `AiCallUsage` mede o que a ZYMA PAGOU e conta uma
   * por chamada. Quem "consertar" a segunda linha apaga metade do custo de todo
   * reprocessamento do produto — a trava está em
   * `apps/web/test/ai-usage-franquia-lado-a-lado.test.ts`.
   */
  const service = buildScribeService(ctx.tenantId, session.draftId);
  try {
    await service.retryDraft(session.draftId);
    await transitionSession(ctx.tenantId, ctx.userId, sessionId, "PRONTA");
  } catch (error) {
    // Antes QUALQUER erro aqui virava "o áudio já foi descartado", escondendo a
    // causa real (ex.: o LLM falhar de novo — 429/rede) e confundindo o
    // diagnóstico. Registra o erro de verdade e devolve mensagem honesta.
    console.error("[scribe] reprocessamento falhou:", error);
    return {
      ok: false,
      error:
        "Não foi possível reprocessar agora. Tente de novo em instantes ou use o modo manual.",
    };
  }
  revalidatePath(`/encontros/${sessionId}`);
  return { ok: true };
}

export async function discardSession(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanRecord(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = z.object({ sessionId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };
  const { sessionId } = parsed.data;

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const session = await tx.consultationSession.findUnique({ where: { id: sessionId } });
      if (!session) throw new Error("Sessão não encontrada.");
      assertSessionAuthor(session, ctx);

      /*
       * TRAVA DO ÉPICO 30: descartar NUNCA toca encontro com prontuário
       * aprovado.
       *
       * Este caminho é o "descartar" da tela de gravação, onde por construção
       * ainda não existe `ProntuarioEntry` (sessão aprovada redireciona para a
       * revisão). Mas server action é endpoint HTTP: sem esta checagem, ele é
       * uma segunda porta que contorna a política de `cancelEncounter` e marca
       * como DESCARTADO o rascunho de um registro clínico já assinado.
       *
       * Quem quer cancelar um encontro com prontuário usa `cancelEncounter`,
       * que exige motivo e preserva o registro.
       */
      if (session.draftId) {
        // Só a EXISTÊNCIA da nota importa aqui.
        const entry = await readEntry(tx, CLINICAL_ACCESS_METADATA_ONLY, {
          draftId: session.draftId,
        });
        if (entry) {
          throw new Error(
            "Este encontro já tem prontuário aprovado e não pode ser descartado. Use Cancelar encontro.",
          );
        }
        await tx.prontuarioDraft.update({
          where: { id: session.draftId },
          data: { state: "DESCARTADO" },
        });
      }
      await tx.consultationSession.update({
        where: { id: sessionId },
        data: { state: "DESCARTADA" },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "session.transitioned",
          metadata: { sessionId, to: "DESCARTADA" },
        },
      });
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao descartar." };
  }
  redirect("/");
}

/* ── 4. Revisão / aprovação ───────────────────────────────────────────── */

export async function saveDraftEdits(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanRecord(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = SaveDraftEditsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { sessionId, structured, editedFields, templateId } = parsed.data;

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const session = await tx.consultationSession.findUnique({ where: { id: sessionId } });
      if (!session?.draftId) throw new Error("Sessão sem rascunho.");
      assertSessionAuthor(session, ctx);
      await tx.prontuarioDraft.update({
        where: { id: session.draftId },
        data: {
          structured,
          editedFields,
          ...(templateId ? { templateId } : {}),
        },
      });
      if (templateId && templateId !== session.templateId) {
        await tx.consultationSession.update({
          where: { id: sessionId },
          data: { templateId },
        });
      }
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Falha ao salvar." };
  }
  revalidatePath(`/encontros/${sessionId}/revisao`);
  return { ok: true };
}

export async function approveSession(
  input: unknown,
): Promise<ActionResult<{ entryId: string }>> {
  const ctx = await requireAppContext();
  // Aprovar é `prontuario:approve` na matriz, não `create` (que é o que o
  // assertCanRecord verifica) — a ação certa para a operação certa.
  if (!can(ctx.memberRole, "prontuario", "approve")) {
    return { ok: false, error: "Somente profissionais de saúde aprovam prontuários." };
  }

  const parsed = ApproveSessionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { sessionId, structured, editedFields } = parsed.data;
  // Conteúdo de demonstração (sem IA real) nunca vira registro imutável assinado
  // (B8): o placeholder crava [DEMONSTRAÇÃO] em todo campo, e aqui recusamos.
  if (hasDemoMarker(structured)) {
    return {
      ok: false,
      error:
        "Este rascunho foi gerado em modo demonstração (sem IA real) e não pode ser aprovado.",
    };
  }

  const session = await withTenant(ctx.tenantId, (tx) =>
    tx.consultationSession.findUnique({ where: { id: sessionId } }),
  );
  if (!session?.draftId) return { ok: false, error: "Sessão sem rascunho." };
  // Autoria: aprovar grava approvedBy, e só o aprovador assina via ICP depois.
  if (session.professionalId !== ctx.userId) {
    return { ok: false, error: NOT_SESSION_AUTHOR };
  }

  try {
    // Persiste as edições finais + flags "editado" antes do snapshot.
    await withTenant(ctx.tenantId, (tx) =>
      tx.prontuarioDraft.update({
        where: { id: session.draftId! },
        data: { structured, editedFields },
      }),
    );
    const service = buildScribeService(ctx.tenantId);
    const { entry } = await service.approveDraft(
      { draftId: session.draftId, content: structured },
      { userId: ctx.userId },
    );
    await transitionSession(ctx.tenantId, ctx.userId, sessionId, "APROVADA");
    revalidatePath(`/encontros/${sessionId}/revisao`);
    revalidatePath("/");
    return { ok: true, data: { entryId: entry.id } };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Falha ao aprovar o prontuário.",
    };
  }
}

/* ── util: sessão avulsa vira Appointment realizada agora ─────────────── */

async function resolveAppointmentId(
  tx: Prisma.TransactionClient,
  ctx: AppContext,
  session: { id: string; appointmentId: string | null; patientId: string; professionalId: string },
): Promise<string> {
  if (session.appointmentId) {
    // Só verifica se JÁ EXISTE rascunho para este agendamento — metadado.
    const existing = await readDraftBy(tx, CLINICAL_ACCESS_METADATA_ONLY, {
      appointmentId: session.appointmentId,
    });
    // Consulta agendada sem rascunho anterior: usa a própria.
    if (!existing) {
      await tx.appointment.update({
        where: { id: session.appointmentId },
        data: { status: "CONCLUIDO" },
      });
      return session.appointmentId;
    }
  }
  // Avulsa (ou agendada que já tem rascunho): registra um atendimento agora.
  const appt = await tx.appointment.create({
    data: {
      tenantId: ctx.tenantId,
      patientId: session.patientId,
      doctorId: session.professionalId,
      startsAt: new Date(),
      durationMin: 30,
      type: "ROTINA",
      status: "CONCLUIDO",
    },
  });
  return appt.id;
}
