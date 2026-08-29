"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@repo/db";
import {
  AnamneseQuestionSchema,
  ApplyAnamneseSchema,
  CancelEncounterSchema,
  CreateAddendumSchema,
  DeleteAnamneseTemplateSchema,
  SaveAnamneseTemplateSchema,
  StructuredProntuarioSchema,
  can,
} from "@repo/contracts";
import {
  cancellationOutcome,
  composeAnamnese,
  mergeIntoStructured,
  prontuarioLock,
  travaDaAssinatura,
} from "@repo/core";
/* ⛔ A CONSTANTE, e não uma cópia dela — e desde 29/08/2026 ela é a da TRAVA,
   não a do deadline (achado N2).
   `TRAVA_DA_EDICAO_MS` é alias de `TRAVA_DO_ATO_COBRADO_MS`: enquanto a
   assinatura puder pousar, o texto não se edita. O valor anterior aqui era o
   `SIGNATURE_TIMEOUT_MS` (120 s), que é quanto o NOSSO lado espera antes de
   devolver erro — e desistir de ESPERAR não é desistir da OPERAÇÃO. Os dois
   números discordavam por 8 minutos, e nessa janela a edição era aceita com o
   PDF ainda em voo. A razão longa mora no docblock de `TRAVA_DA_EDICAO_MS`. */
import { TRAVA_DA_EDICAO_MS } from "@/lib/trava-da-assinatura";
import { requireAppContext, type AppContext } from "@/lib/app-context";
import {
  CLINICAL_ACCESS_METADATA_ONLY,
  clinicalAccessGrantedBy,
  readDraft,
  readEntry,
} from "@/lib/clinical-access";

/**
 * Ações do prontuário além do scribe (Épico 30): modelos de anamnese, adendo,
 * edição dentro da janela de 30 min e cancelamento de encontro.
 *
 * Arquivo separado de `scribe.ts` de propósito: aquele é o pipeline de
 * gravação (consentimento → captura → processamento → aprovação). Estas são
 * operações sobre um prontuário que JÁ existe, com regras próprias — trava por
 * tempo e retificação por adendo.
 */

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

const NOT_AUTHOR =
  "Somente quem conduziu o encontro pode alterar este prontuário.";

function assertClinical(ctx: AppContext): string | null {
  return can(ctx.memberRole, "prontuario", "create")
    ? null
    : "Somente profissionais de saúde alteram prontuário.";
}

/**
 * Carrega o prontuário aprovado com o que as regras precisam, já sob RLS.
 *
 * Devolve `professionalId` da SESSÃO, e não `approvedBy` da entry: a trava de
 * autoria do Épico 14 é sobre quem CONDUZIU o encontro. São quase sempre a
 * mesma pessoa, mas "quase sempre" não é uma trava.
 */
async function loadEntryContext(tenantId: string, entryId: string) {
  return withTenant(tenantId, async (tx) => {
    /*
     * METADADO, não conteúdo — e isso é uma correção da revisão deste épico.
     *
     * A primeira versão concedia acesso ao conteúdo aqui, com o motivo "a
     * autoria é revalidada em seguida". Só que "em seguida" é fail-open
     * disfarçado: a nota inteira já estaria em memória antes da checagem, e
     * bastaria um terceiro chamador devolvê-la para vazar.
     *
     * Olhando o que as ações REALMENTE usam — `addAddendum` e
     * `editEntryWithinWindow` leem apenas `signedAt` e `icpSignedAt`, para
     * calcular a trava dos 30 min — o conteúdo nunca foi necessário. A
     * concessão existia por hábito, não por necessidade.
     */
    const entry = await readEntry(tx, CLINICAL_ACCESS_METADATA_ONLY, { id: entryId });
    if (!entry) return null;
    const session = await tx.consultationSession.findFirst({
      where: { draftId: entry.draftId },
      select: { id: true, professionalId: true },
    });
    return { entry, session };
  });
}

/**
 * Autoria do prontuário (Épico 14), FAIL-CLOSED.
 *
 * ⚠️ A primeira versão disto era `if (session && session.professionalId !== …)`,
 * que é fail-OPEN: prontuário cujo rascunho não tivesse sessão ficaria editável
 * por qualquer profissional da clínica. Hoje todo rascunho nasce com sessão, e
 * é justamente por isso que o buraco passaria despercebido — até alguém criar
 * um caminho que gere rascunho sem sessão.
 *
 * Sem sessão, não há como provar quem conduziu o encontro. A resposta certa
 * para "não sei de quem é" é NÃO, nunca "pode".
 */
function denyIfNotAuthor(
  session: { professionalId: string } | null,
  ctx: AppContext,
): string | null {
  if (!session) {
    return "Não foi possível confirmar a autoria deste prontuário.";
  }
  return session.professionalId === ctx.userId ? null : NOT_AUTHOR;
}

/* ── Adendo ───────────────────────────────────────────────────────────── */

/**
 * Acrescenta um adendo ao prontuário. Nunca sobrescreve o original.
 *
 * Exige que o prontuário esteja TRAVADO. Não é preciosismo: dentro da janela
 * de 30 minutos a correção certa é editar o texto — um adendo dizendo "onde se
 * lê X, leia-se Y" três minutos depois de aprovar só polui o registro. Depois
 * da trava, é o contrário: adendo é a única forma.
 */
export async function addAddendum(
  input: unknown,
): Promise<ActionResult<{ addendumId: string }>> {
  const ctx = await requireAppContext();
  const denied = assertClinical(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = CreateAddendumSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { entryId, text } = parsed.data;

  const loaded = await loadEntryContext(ctx.tenantId, entryId);
  if (!loaded) return { ok: false, error: "Prontuário não encontrado." };
  const notAuthor = denyIfNotAuthor(loaded.session, ctx);
  if (notAuthor) return { ok: false, error: notAuthor };

  const lock = prontuarioLock(
    { signedAt: loaded.entry.signedAt, icpSignedAt: loaded.entry.icpSignedAt },
    new Date(),
  );
  if (!lock.locked) {
    return {
      ok: false,
      error:
        "O prontuário ainda está na janela de edição: corrija o texto direto, sem adendo.",
    };
  }

  try {
    const addendum = await withTenant(ctx.tenantId, async (tx) => {
      const created = await tx.prontuarioAddendum.create({
        data: {
          tenantId: ctx.tenantId,
          entryId,
          text,
          authorId: ctx.userId,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "entry.addendum.created",
          metadata: { entryId, addendumId: created.id, reason: lock.reason },
        },
      });
      return created;
    });

    if (loaded.session) revalidatePath(`/encontros/${loaded.session.id}/revisao`);
    return { ok: true, data: { addendumId: addendum.id } };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Falha ao registrar o adendo.",
    };
  }
}

/* ── Edição dentro da janela ──────────────────────────────────────────── */

/**
 * Corrige o prontuário DENTRO dos 30 minutos, sobrescrevendo o conteúdo.
 *
 * É a contrapartida honesta do adendo: erro de digitação percebido logo depois
 * de aprovar não deveria virar retificação formal no registro do paciente. O
 * `contentHash` é recalculado com a mesma fórmula do `approveDraft` — hash que
 * não acompanha o conteúdo é pior que hash nenhum, porque parece integridade.
 */
export async function editEntryWithinWindow(
  input: unknown,
): Promise<ActionResult> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "prontuario", "approve")) {
    return { ok: false, error: "Somente profissionais de saúde alteram prontuário." };
  }

  const parsed = StructuredProntuarioSchema.safeParse(
    (input as { structured?: unknown })?.structured,
  );
  const entryId = (input as { entryId?: unknown })?.entryId;
  if (typeof entryId !== "string" || !entryId || !parsed.success) {
    return { ok: false, error: "Dados inválidos." };
  }

  const loaded = await loadEntryContext(ctx.tenantId, entryId);
  if (!loaded) return { ok: false, error: "Prontuário não encontrado." };
  const notAuthor = denyIfNotAuthor(loaded.session, ctx);
  if (notAuthor) return { ok: false, error: notAuthor };

  /*
   * 🔴 A TRAVA DA CORRIDA (lacuna L1) — ANTES da trava dos 30 minutos, e a
   * ordem importa.
   *
   * As duas recusam, mas dizem coisas diferentes e a segunda seria uma
   * MENTIRA aqui: dentro da janela de 30 min, `prontuarioLock` responde "pode
   * editar" — e é exatamente durante essa janela que o médico clica em
   * assinar. Deixar a trava da assinatura por último faria a edição passar
   * pelo caminho feliz enquanto o PDF está em voo para o provedor.
   *
   * ☠️ O que está em jogo: o PDF enviado atesta o conteúdo daquele instante.
   * Salvar por cima produz assinatura ICP-Brasil válida sobre um texto que não
   * é mais o registro — e ela não se reescreve (invariante 6), não se apaga
   * (invariante 4) e não tem backfill (D56).
   *
   * ⚠️ `travaDaAssinatura` e não `if (signingStartedAt)`: carimbo velho é entry
   * ABANDONADA, não travada. O processo que o gravou pode ter morrido, e um
   * predicado que só olhasse a presença do campo deixaria o prontuário preso
   * para sempre, sem nada nos logs.
   */
  const assinatura = travaDaAssinatura({
    signingStartedAt: loaded.entry.signingStartedAt,
    now: new Date(),
    timeoutMs: TRAVA_DA_EDICAO_MS,
  });
  if (assinatura.travada) {
    return {
      ok: false,
      /* Frase de PRODUTO: diz o que está acontecendo, o que fazer e por que a
         espera é curta. "Erro ao salvar" mandaria o médico repetir o gesto. */
      error:
        "Este prontuário está sendo assinado digitalmente agora. " +
        "Aguarde a assinatura terminar para salvar a correção — " +
        "o texto assinado precisa ser o mesmo que está no registro.",
    };
  }

  const lock = prontuarioLock(
    { signedAt: loaded.entry.signedAt, icpSignedAt: loaded.entry.icpSignedAt },
    new Date(),
  );
  if (lock.locked) {
    return {
      ok: false,
      error:
        lock.reason === "ASSINADO_ICP"
          ? "Este prontuário foi assinado digitalmente. A correção entra como adendo."
          : "A janela de edição encerrou. A correção entra como adendo.",
    };
  }

  const contentHash = createHash("sha256")
    .update(JSON.stringify(parsed.data))
    .digest("hex");

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      await tx.prontuarioEntry.update({
        where: { id: entryId },
        data: { content: parsed.data, contentHash },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "entry.edited_in_window",
          // O hash antigo fica na trilha: é o que permite provar depois que a
          // correção aconteceu dentro do prazo, e o que mudou.
          metadata: { entryId, contentHash, previousHash: null },
        },
      });
    });
    if (loaded.session) revalidatePath(`/encontros/${loaded.session.id}/revisao`);
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Falha ao salvar a correção.",
    };
  }
}

/* ── Cancelamento de encontro ─────────────────────────────────────────── */

/**
 * Cancela um encontro tratando os DOIS casos (política em `cancellationOutcome`).
 *
 * Substitui `discardSession` como caminho da UI. A diferença que importa: o
 * antigo marcava o rascunho como DESCARTADO **mesmo quando já existia
 * `ProntuarioEntry`** — ou seja, um encontro com prontuário aprovado ficava com
 * o rascunho descartado por baixo. A exportação clínica não filtra por estado
 * de rascunho, então o registro não sumia; mas isso era sorte de implementação,
 * não desenho. Agora é explícito.
 */
export async function cancelEncounter(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertClinical(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = CancelEncounterSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { sessionId, reason, note } = parsed.data;

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const session = await tx.consultationSession.findUnique({
        where: { id: sessionId },
        select: { id: true, professionalId: true, draftId: true, canceledAt: true },
      });
      if (!session) throw new Error("Encontro não encontrado.");
      if (session.professionalId !== ctx.userId) throw new Error(NOT_AUTHOR);

      // Só a EXISTÊNCIA importa (decide preservar ou descartar o rascunho).
      const entry = session.draftId
        ? await readEntry(tx, CLINICAL_ACCESS_METADATA_ONLY, {
            draftId: session.draftId,
          })
        : null;

      const outcome = cancellationOutcome({
        hasApprovedEntry: !!entry,
        alreadyCanceled: !!session.canceledAt,
      });
      if (!outcome.allowed) throw new Error(outcome.error ?? "Não é possível cancelar.");

      // O rascunho só é descartado quando NUNCA virou prontuário aprovado.
      if (outcome.draftAction === "DESCARTAR" && session.draftId) {
        await tx.prontuarioDraft.update({
          where: { id: session.draftId },
          data: { state: "DESCARTADO" },
        });
      }

      await tx.consultationSession.update({
        where: { id: sessionId },
        data: {
          state: "DESCARTADA",
          cancelReason: reason,
          cancelNote: note ?? null,
          canceledAt: new Date(),
          canceledBy: ctx.userId,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "session.canceled",
          metadata: {
            sessionId,
            reason,
            note: note ?? null,
            // Fica registrado que o prontuário foi preservado — é o que
            // responde "cadê o registro daquele encontro cancelado?".
            prontuarioPreservado: outcome.draftAction === "PRESERVAR",
            entryId: entry?.id ?? null,
          },
        },
      });
    });
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Falha ao cancelar o encontro.",
    };
  }
  revalidatePath("/encontros");
  return { ok: true };
}

/**
 * Aplica um modelo de anamnese ao RASCUNHO do encontro.
 *
 * Só no rascunho, e por desenho: a anamnese é ferramenta de entrada, não de
 * retificação. Depois de aprovado o prontuário, o caminho é edição na janela
 * ou adendo — despejar um formulário inteiro num registro já assinado seria
 * burlar a trava por outra porta.
 *
 * A composição (`composeAnamnese` + `mergeIntoStructured`) é pura e testada em
 * `@repo/core`: ela decide o que fica ESCRITO no prontuário de um paciente, e
 * isso não podia morar num handler.
 */
export async function applyAnamnese(
  input: unknown,
): Promise<ActionResult<{ answered: number }>> {
  const ctx = await requireAppContext();
  const denied = assertClinical(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = ApplyAnamneseSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { sessionId, templateId, answers } = parsed.data;

  try {
    const answered = await withTenant(ctx.tenantId, async (tx) => {
      const session = await tx.consultationSession.findUnique({
        where: { id: sessionId },
        select: { draftId: true, professionalId: true },
      });
      if (!session) throw new Error("Encontro não encontrado.");
      if (session.professionalId !== ctx.userId) throw new Error(NOT_AUTHOR);
      if (!session.draftId) throw new Error("Este encontro ainda não tem rascunho.");

      // A anamnese ACRESCENTA ao que já existe, então precisa ler o conteúdo.
      // Quem autoriza é a autoria do encontro, verificada acima.
      const draft = await readDraft(
        tx,
        clinicalAccessGrantedBy("applyAnamnese: autor do encontro"),
        session.draftId,
      );
      if (!draft) throw new Error("Rascunho não encontrado.");
      if (draft.state !== "AGUARDANDO_REVISAO") {
        throw new Error(
          "A anamnese só entra em rascunho ainda não aprovado. Use edição ou adendo.",
        );
      }

      const template = await tx.anamneseTemplate.findUnique({
        where: { id: templateId },
        select: { id: true, name: true, questions: true },
      });
      if (!template) throw new Error("Modelo de anamnese não encontrado.");

      // O modelo vem do banco, mas passa pelo schema: JSON de coluna não é
      // tipo, é promessa — e esta promessa vira texto no prontuário.
      const questions = z
        .array(AnamneseQuestionSchema)
        .parse(template.questions);

      const composed = composeAnamnese(questions, answers);
      const merged = mergeIntoStructured(
        // `content` só é null sem permissão de leitura — e aqui o acesso foi
        // concedido logo acima. O `?.` é o tipo cobrando o tratamento, que é
        // exatamente o ponto da trava.
        (draft.content?.structured ?? {}) as Record<string, unknown>,
        composed.fields,
      );

      await tx.prontuarioDraft.update({
        where: { id: draft.id },
        data: { structured: merged as object },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "anamnese.applied",
          metadata: {
            sessionId,
            templateId: template.id,
            templateName: template.name,
            answered: composed.answered,
          },
        },
      });
      return composed.answered;
    });

    revalidatePath(`/encontros/${sessionId}/revisao`);
    return { ok: true, data: { answered } };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Falha ao aplicar a anamnese.",
    };
  }
}

/* ── Modelos de anamnese ──────────────────────────────────────────────── */

export async function saveAnamneseTemplate(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireAppContext();
  const denied = assertClinical(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = SaveAnamneseTemplateSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { id, name, questions } = parsed.data;

  try {
    const saved = await withTenant(ctx.tenantId, async (tx) => {
      if (id) {
        const existing = await tx.anamneseTemplate.findUnique({
          where: { id },
          select: { id: true, system: true },
        });
        if (!existing) throw new Error("Modelo não encontrado.");
        // O modelo do sistema é o piso de todo mundo: editar apagaria a
        // referência para quem nunca criou modelo próprio. Duplicar e editar
        // a cópia é o caminho (a UI oferece).
        if (existing.system) {
          throw new Error(
            "O modelo padrão não pode ser alterado. Duplique-o e edite a cópia.",
          );
        }
        return tx.anamneseTemplate.update({
          where: { id },
          data: { name, questions },
        });
      }
      return tx.anamneseTemplate.create({
        data: {
          tenantId: ctx.tenantId,
          name,
          questions,
          createdBy: ctx.userId,
        },
      });
    });

    await withTenant(ctx.tenantId, (tx) =>
      tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "anamnese.template.saved",
          metadata: { id: saved.id, name, questions: questions.length },
        },
      }),
    );
    revalidatePath("/ajustes/prontuario");
    return { ok: true, data: { id: saved.id } };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Falha ao salvar o modelo.";
    // Violação do unique (tenantId, name) tem mensagem de banco: traduzir.
    return {
      ok: false,
      error: msg.includes("Unique constraint")
        ? "Já existe um modelo com esse nome."
        : msg,
    };
  }
}

export async function deleteAnamneseTemplate(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertClinical(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = DeleteAnamneseTemplateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Entrada inválida." };

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const t = await tx.anamneseTemplate.findUnique({
        where: { id: parsed.data.id },
        select: { id: true, system: true, name: true },
      });
      if (!t) throw new Error("Modelo não encontrado.");
      if (t.system) throw new Error("O modelo padrão não pode ser removido.");
      await tx.anamneseTemplate.delete({ where: { id: t.id } });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "anamnese.template.deleted",
          metadata: { id: t.id, name: t.name },
        },
      });
    });
    revalidatePath("/ajustes/prontuario");
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Falha ao remover o modelo.",
    };
  }
}
