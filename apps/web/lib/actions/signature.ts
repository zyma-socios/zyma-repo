"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { prisma, withTenant } from "@repo/db";
import {
  DEFAULT_TEMPLATES,
  SIGNATURE_PROFILE_BY_KIND,
  SignDocumentSchema,
  SignProntuarioSchema,
  StartSignatureAuthSchema,
  can,
  type StructuredProntuario,
  type TemplateSection,
} from "@repo/contracts";
import {
  DomainError,
  SignatureAuthExpiredError,
  type StoragePort,
} from "@repo/core";
import { generatePKCE } from "@repo/core/adapters";
import { requireAppContext, type AppContext } from "@/lib/app-context";
import {
  CLINICAL_ACCESS_METADATA_ONLY,
  clinicalAccessFor,
  readDraft,
  readEntry,
} from "@/lib/clinical-access";
import { buildStorage } from "@/lib/scribe-services";
import { assinarPdf, buildSignature, lerCredencialDaSessao } from "@/lib/signature";
import { safeInternalPath } from "@/lib/redirect";
import { renderProntuarioPdf } from "@/lib/pdf";

/**
 * Assinatura digital ICP-Brasil (Épico 5). Regras de produto:
 * - só MEDICO assina (matriz signature.create), com CRM preenchido;
 * - documento: só o EMISSOR assina; prontuário: só quem APROVOU;
 * - assinar é pós-aprovação e opcional; o PDF original nunca é sobrescrito
 *   (signedPdfKey novo) — documento imutável.
 */

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

function assertCanSign(ctx: AppContext): string | null {
  return can(ctx.memberRole, "signature", "create")
    ? null
    : "Somente profissionais de saúde assinam digitalmente.";
}

async function requireCrm(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { crm: true },
  });
  return user?.crm ?? null;
}

/** Baixa os bytes de um objeto do storage via URL presigned (server-side). */
async function fetchObjectBytes(storage: StoragePort, key: string): Promise<Uint8Array> {
  const { url } = await storage.getDownloadUrl(key, 300);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Falha ao baixar o PDF (HTTP ${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
}

function friendlySignatureError(error: unknown): string {
  if (error instanceof DomainError) {
    switch (error.code) {
      case "signature.auth_expired":
        return "A sessão do certificado expirou. Conecte o certificado novamente.";
      case "signature.no_credits":
        /*
         * ⚠️ ESTE TEXTO É PROVISÓRIO, e o que ele NÃO diz mais é o ponto.
         * Antes mandava "Fale com o suporte" — e isso contraria a D58: o
         * certificado é do médico e a franquia também, então o caminho é o
         * PSC dele, não o nosso atendimento. Sem esse aviso, o primeiro erro
         * de crédito vira chamado nosso.
         * ⛔ A copy FINAL é da feature 2.3 e está bloqueada por uma resposta
         * que o fornecedor ainda não deu por escrito: quem paga a franquia do
         * PSC. Se a resposta for "nós", a D58 é reescrita e este texto muda
         * inteiro — por isso aqui vai o mínimo verdadeiro, não a versão final.
         */
        return "Sua conta no provedor do certificado está sem crédito de assinatura.";
      case "signature.rejected":
        return "A assinatura foi negada no aplicativo do certificado (PIN/push).";
      case "signature.timeout":
        return "A autorização no aplicativo do certificado não chegou a tempo. Tente de novo.";
      case "signature.certificate_invalid":
        return "O certificado digital não pode ser usado (inválido, revogado ou expirado).";
      case "signature.document_rejected":
        return "O serviço de assinatura recusou este documento. Gere o documento novamente.";
      default:
        return error.message;
    }
  }
  return error instanceof Error ? error.message : "Falha ao assinar.";
}

/* ── Sessão do certificado ("modo plantão") ───────────────────────────── */

export interface SignatureSessionState {
  connected: boolean;
  provider: string | null;
  expiresAtISO: string | null;
  hasCrm: boolean;
}

export async function getSignatureState(): Promise<SignatureSessionState> {
  const ctx = await requireAppContext();
  const [session, crm] = await Promise.all([
    withTenant(ctx.tenantId, (tx) =>
      tx.signatureSession.findFirst({
        where: {
          userId: ctx.userId,
          status: "ATIVA",
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: "desc" },
      }),
    ),
    requireCrm(ctx.userId),
  ]);
  return {
    connected: !!session,
    provider: session?.provider ?? null,
    expiresAtISO: session?.expiresAt?.toISOString() ?? null,
    hasCrm: !!crm,
  };
}

/*
 * `updateMyCrm` MUDOU para lib/actions/profile.ts (Épico 20, Bloco 2). Ela
 * morava aqui porque o único lugar que editava CRM era o diálogo de conexão
 * do certificado; agora o CRM tem um lar de verdade em /ajustes/perfil, e o
 * diálogo apenas reaproveita a mesma action. O gate de papel é o mesmo
 * (`signature.create`).
 */

export async function startSignatureAuth(
  input: unknown,
): Promise<ActionResult<{ url: string }>> {
  const ctx = await requireAppContext();
  const denied = assertCanSign(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = StartSignatureAuthSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };

  const crm = await requireCrm(ctx.userId);
  if (!crm) {
    return {
      ok: false,
      error: "Cadastre seu CRM antes de conectar o certificado (campo no diálogo).",
    };
  }

  const state = randomBytes(24).toString("base64url");
  const returnTo = safeInternalPath(parsed.data.from) ?? "/encontros";

  /*
   * 🔴 FRONTEIRA ENTRE O SPRINT 1 E O 2, e ela é um guarda, não um TODO.
   * O PKCE exige guardar o `code_verifier` até o callback, e a coluna
   * `SignatureSession.codeVerifier` é da feature 2.1 — não existe ainda.
   * Com o mock isso não importa (ele ignora o verifier). Com a Certillion,
   * deixar seguir queimaria autorização real num fluxo que NÃO tem como
   * completar: o `/token` devolveria `invalid_grant` depois de o médico já
   * ter autenticado no PSC. Falhar aqui é mais barato e diz onde consertar.
   */
  if (process.env.SIGNATURE_ADAPTER === "certillion") {
    return {
      ok: false,
      error:
        "A conexão com a Certillion depende da persistência do code_verifier (feature 2.1). " +
        "Use SIGNATURE_ADAPTER=mock até o sprint 2.",
    };
  }

  try {
    const { url } = await buildSignature().createAuthLink({
      pscName: parsed.data.pscName,
      redirectUri: `${appUrl()}/api/assinatura/callback`,
      state,
      /* O par PKCE nasce aqui e o desafio vai ao PSC. O verifier ainda não
         tem onde morar — ver o guarda acima. */
      codeChallenge: generatePKCE().codeChallenge,
      /* 4 h. A ESCOLHA da duração pelo médico é a feature 2.2; até lá, o
         valor do meio de SIGNATURE_SESSION_OPTIONS. O PSC pode conceder
         menos, e quem manda é o `expires_in` que ele devolver (R6). */
      lifetimeSec: 14400,
    });

    await withTenant(ctx.tenantId, async (tx) => {
      // Sessões pendentes anteriores morrem — 1 fluxo de autorização por vez.
      await tx.signatureSession.deleteMany({
        where: { userId: ctx.userId, status: "PENDENTE" },
      });
      await tx.signatureSession.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          provider: parsed.data.pscName,
          status: "PENDENTE",
          state,
          returnTo,
          // Janela curta para CONCLUIR a autorização (não é a vida da sessão).
          expiresAt: new Date(Date.now() + 15 * 60_000),
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "signature.auth_started",
          metadata: { provider: parsed.data.pscName },
        },
      });
    });

    return { ok: true, data: { url } };
  } catch (error) {
    console.error("[signature] falha ao iniciar conexão:", error);
    return { ok: false, error: friendlySignatureError(error) };
  }
}

/* ── Assinatura de Document ───────────────────────────────────────────── */

export async function signDocument(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanSign(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = SignDocumentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };
  const { documentId } = parsed.data;

  const crm = await requireCrm(ctx.userId);
  if (!crm) return { ok: false, error: "Cadastre seu CRM antes de assinar." };

  const [doc, session] = await Promise.all([
    withTenant(ctx.tenantId, (tx) =>
      tx.document.findUnique({ where: { id: documentId } }),
    ),
    withTenant(ctx.tenantId, (tx) =>
      tx.signatureSession.findFirst({
        where: { userId: ctx.userId, status: "ATIVA", expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
      }),
    ),
  ]);
  if (!doc) return { ok: false, error: "Documento não encontrado." };
  if (doc.createdBy !== ctx.userId) {
    return { ok: false, error: "Somente quem emitiu o documento pode assiná-lo." };
  }
  if (doc.signatureStatus === "ASSINADO") {
    return { ok: false, error: "Este documento já está assinado." };
  }
  if (!session?.credential) {
    return { ok: false, error: "Conecte seu certificado digital antes de assinar." };
  }
  const credential = lerCredencialDaSessao(session.credential);
  if (!credential) {
    /* Formato antigo (ou corrompido). Acontece na janela entre o deploy e a
       migration, que aqui é manual — ver `lerCredencialDaSessao`. */
    return { ok: false, error: "Reconecte seu certificado digital para assinar." };
  }

  /*
   * O nome do médico deixou de ser lido aqui: ele ia para o `visual` do
   * `signPdf`, e o carimbo saiu do momento da assinatura (D54). Quem passa a
   * precisar do nome é a GERAÇÃO do PDF, na feature 3.1 — junto do CRM e da
   * UF, que também vão no rodapé.
   */
  try {
    const storage = buildStorage();
    const pdf = await fetchObjectBytes(storage, doc.pdfKey);
    /*
     * O carimbo visual saiu daqui (D54): rodapé, protocolo e QR passam a ser
     * desenhados na GERAÇÃO do PDF, antes do upload — a feature 3.1. Desenhar
     * depois da assinatura a invalidaria (regra R10).
     */
    const { signedPdf, signatureId, signedAt } = await assinarPdf({
      port: buildSignature(),
      pdf,
      credential,
      profile: SIGNATURE_PROFILE_BY_KIND[doc.kind],
      alias: doc.kind.toLowerCase(),
    });

    const signedKey = `signed/${ctx.tenantId}/${doc.patientId}/${doc.id}.pdf`;
    await storage.putObject({ key: signedKey, contentType: "application/pdf" }, signedPdf);

    await withTenant(ctx.tenantId, async (tx) => {
      await tx.document.update({
        where: { id: doc.id },
        data: {
          signatureStatus: "ASSINADO",
          signedPdfKey: signedKey,
          signatureId,
          signedAt,
          signedBy: ctx.userId,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "document.signed",
          metadata: { documentId: doc.id, signatureId, provider: session.provider },
        },
      });
    });
  } catch (error) {
    console.error("[signature] falha ao assinar documento:", error);
    if (error instanceof SignatureAuthExpiredError) {
      await withTenant(ctx.tenantId, (tx) =>
        tx.signatureSession.update({
          where: { id: session.id },
          data: { status: "EXPIRADA" },
        }),
      ).catch(() => undefined);
    }
    await withTenant(ctx.tenantId, (tx) =>
      tx.document.update({
        where: { id: doc.id },
        data: { signatureStatus: "ERRO" },
      }),
    ).catch(() => undefined);
    return { ok: false, error: friendlySignatureError(error) };
  }

  revalidatePath("/documentos");
  if (doc.draftId) {
    const s = await withTenant(ctx.tenantId, (tx) =>
      tx.consultationSession.findFirst({ where: { draftId: doc.draftId! }, select: { id: true } }),
    );
    if (s) revalidatePath(`/encontros/${s.id}/revisao`);
  }
  return { ok: true };
}

/* ── Assinatura do PDF do prontuário ──────────────────────────────────── */

export async function signProntuario(input: unknown): Promise<ActionResult> {
  const ctx = await requireAppContext();
  const denied = assertCanSign(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = SignProntuarioSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };
  const { entryId } = parsed.data;

  const crm = await requireCrm(ctx.userId);
  if (!crm) return { ok: false, error: "Cadastre seu CRM antes de assinar." };

  const [entry, session] = await Promise.all([
    /*
     * Assinar exige o CONTEÚDO: o PDF que vai ser assinado é a nota. Quem
     * autoriza é o papel — `clinicalAccessFor` resolve por `read_content`, e a
     * autoria é revalidada logo abaixo. Se o papel não puder ler, `content`
     * vem nulo e a assinatura falha, que é o comportamento certo.
     */
    withTenant(ctx.tenantId, (tx) =>
      readEntry(tx, clinicalAccessFor(ctx), { id: entryId }),
    ),
    withTenant(ctx.tenantId, (tx) =>
      tx.signatureSession.findFirst({
        where: { userId: ctx.userId, status: "ATIVA", expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
      }),
    ),
  ]);
  if (!entry) return { ok: false, error: "Prontuário não encontrado." };
  if (entry.approvedBy !== ctx.userId) {
    return { ok: false, error: "Somente quem aprovou o prontuário pode assiná-lo." };
  }
  if (entry.signedPdfKey) {
    return { ok: false, error: "Este prontuário já está assinado." };
  }
  if (!session?.credential) {
    return { ok: false, error: "Conecte seu certificado digital antes de assinar." };
  }
  const credential = lerCredencialDaSessao(session.credential);
  if (!credential) {
    /* Formato antigo (ou corrompido). Acontece na janela entre o deploy e a
       migration, que aqui é manual — ver `lerCredencialDaSessao`. */
    return { ok: false, error: "Reconecte seu certificado digital para assinar." };
  }

  try {
    const storage = buildStorage();
    const user = await prisma.user.findUnique({
      where: { id: ctx.userId },
      select: { name: true },
    });

    // Contexto para o PDF: paciente + template da sessão de origem.
    // Só o modelo de nota e o agendamento — metadado, para montar o PDF.
    const draft = await withTenant(ctx.tenantId, (tx) =>
      readDraft(tx, CLINICAL_ACCESS_METADATA_ONLY, entry.draftId),
    );
    const [appointment, template] = await Promise.all([
      draft?.appointmentId
        ? withTenant(ctx.tenantId, (tx) =>
            tx.appointment.findUnique({
              where: { id: draft.appointmentId },
              select: { patientId: true },
            }),
          )
        : Promise.resolve(null),
      draft?.templateId
        ? withTenant(ctx.tenantId, (tx) =>
            tx.prontuarioTemplate.findUnique({ where: { id: draft.templateId! } }),
          )
        : Promise.resolve(null),
    ]);
    const patient = appointment
      ? await withTenant(ctx.tenantId, (tx) =>
          tx.patient.findUnique({
            where: { id: appointment.patientId },
            select: { id: true, name: true },
          }),
        )
      : null;

    const sections =
      (template?.sections as TemplateSection[] | undefined) ??
      DEFAULT_TEMPLATES[0]!.sections;

    // Gera o PDF do prontuário 1× (idempotente) — depois assina por cima.
    let pdfKey = entry.pdfKey;
    if (!pdfKey) {
      const pdfBytes = await renderProntuarioPdf({
        clinicName: ctx.clinicName,
        patientName: patient?.name ?? "Paciente",
        content: entry.content as StructuredProntuario,
        sections,
        contentHash: entry.contentHash,
        authorName: user?.name ?? ctx.userName,
        authorCrm: crm,
        approvedAt: entry.signedAt,
      });
      pdfKey = `documents/${ctx.tenantId}/prontuario/${entry.id}.pdf`;
      await storage.putObject({ key: pdfKey, contentType: "application/pdf" }, pdfBytes);
      await withTenant(ctx.tenantId, (tx) =>
        tx.prontuarioEntry.update({ where: { id: entry.id }, data: { pdfKey } }),
      );
    }

    const pdf = await fetchObjectBytes(storage, pdfKey);
    /*
     * 🔴 O PERFIL MUDOU, E A MUDANÇA É DELIBERADA (D51). Este ponto pedia
     * `ADRT` — carimbo do tempo, pela guarda de 20 anos — mas AD_RT é o único
     * perfil que a Certillion ainda NÃO precificou, e bloquear o go-live
     * esperando o preço custa mais do que o carimbo entrega hoje. O mapa
     * devolve AD_RB, e trocar de volta é mudar UMA linha em
     * SIGNATURE_PROFILE_BY_KIND.
     *
     * ⚠️ A consequência está registrada como gap G1 e não pode ser esquecida:
     * na v1 a data da assinatura do prontuário é o relógio do NOSSO servidor,
     * auto-declarada. Aceitável para lançar; não é estado final para 20 anos.
     */
    const { signedPdf, signatureId, signedAt } = await assinarPdf({
      port: buildSignature(),
      pdf,
      credential,
      profile: SIGNATURE_PROFILE_BY_KIND.PRONTUARIO,
      alias: "prontuario",
    });

    const signedKey = `signed/${ctx.tenantId}/prontuario/${entry.id}.pdf`;
    await storage.putObject({ key: signedKey, contentType: "application/pdf" }, signedPdf);

    await withTenant(ctx.tenantId, async (tx) => {
      await tx.prontuarioEntry.update({
        where: { id: entry.id },
        data: { signedPdfKey: signedKey, signatureId, icpSignedAt: signedAt },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "prontuario.signed",
          metadata: { entryId: entry.id, signatureId, provider: session.provider },
        },
      });
    });
  } catch (error) {
    console.error("[signature] falha ao assinar prontuário:", error);
    if (error instanceof SignatureAuthExpiredError) {
      await withTenant(ctx.tenantId, (tx) =>
        tx.signatureSession.update({
          where: { id: session.id },
          data: { status: "EXPIRADA" },
        }),
      ).catch(() => undefined);
    }
    return { ok: false, error: friendlySignatureError(error) };
  }

  revalidatePath("/encontros");
  return { ok: true };
}
