"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma, withTenant } from "@repo/db";
import {
  DocumentKindSchema,
  DOCUMENT_KIND_LABEL,
  ENCOUNTER_TYPE_LABEL,
  can,
} from "@repo/contracts";
import { canIssueDocument } from "@repo/core";
import { requireAppContext } from "@/lib/app-context";
import { buildStorage } from "@/lib/scribe-services";
import { renderDocumentPdf } from "@/lib/pdf";
import {
  derivePatientInitials,
  generateVerificationProtocol,
} from "@/lib/pdf-medical";

type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

const IssueDocumentSchema = z.object({
  patientId: z.string().min(1),
  entryId: z.string().min(1).optional(),
  sessionId: z.string().min(1).optional(),
  kind: DocumentKindSchema,
  body: z.string().trim().min(3, "Escreva o conteúdo do documento.").max(4000),
});

/** Emite receita/atestado/pedido em PDF (S3/dev) + Document + auditoria. */
export async function issueDocument(
  input: unknown,
): Promise<ActionResult<{ documentId: string; url: string }>> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "document", "create")) {
    return { ok: false, error: "Somente profissionais de saúde emitem documentos." };
  }

  const parsed = IssueDocumentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const { patientId, entryId, kind, body } = parsed.data;

  /*
   * Gate por TIPO DE ENCONTRO (Épico 29).
   *
   * A tela já só oferece o que o tipo permite — mas esconder botão não é
   * controle de acesso, e foi exatamente esse o padrão dos dois achados
   * críticos do Épico 14. Sem esta checagem, um POST montado na mão emitiria
   * receita a partir de um exame.
   *
   * Junto vai a trava de AUTORIA: quem emite documento a partir de um encontro
   * tem que ser quem o conduziu. `signature.ts` já exigia isso para assinar; a
   * emissão ficava de fora.
   */
  if (parsed.data.sessionId) {
    const session = await withTenant(ctx.tenantId, (tx) =>
      tx.consultationSession.findUnique({
        where: { id: parsed.data.sessionId },
        select: { type: true, professionalId: true, patientId: true },
      }),
    );
    if (!session) return { ok: false, error: "Encontro não encontrado." };
    if (session.professionalId !== ctx.userId) {
      return {
        ok: false,
        error: "Somente quem conduziu o encontro pode emitir este documento.",
      };
    }
    if (session.patientId !== patientId) {
      // O paciente vem do cliente; o do encontro é a fonte de verdade.
      return { ok: false, error: "Paciente não confere com o encontro." };
    }
    if (!canIssueDocument(session.type, kind)) {
      return {
        ok: false,
        error: `Encontro do tipo ${ENCOUNTER_TYPE_LABEL[session.type]} não emite ${DOCUMENT_KIND_LABEL[kind].toLowerCase()}.`,
      };
    }
  }

  try {
    const [patient, doctor] = await Promise.all([
      withTenant(ctx.tenantId, (tx) =>
        tx.patient.findUnique({ where: { id: patientId }, select: { name: true } }),
      ),
      prisma.user.findUnique({
        where: { id: ctx.userId },
        select: { name: true, crm: true, crmUf: true },
      }),
    ]);
    if (!patient) return { ok: false, error: "Paciente não encontrado." };

    /*
     * O protocolo nasce AQUI, antes do PDF — sprint 3 da SPEC-ICP-CERTILLION.
     *
     * 🔴 A ordem não é estilo: o rodapé e o QR entram no PDF de ORIGEM porque
     * depois de assinado ele é imutável (invariante 6). Não existe passo
     * posterior que possa acrescentá-los, e pela D56 não há backfill.
     *
     * O mesmo valor vai para dentro do PDF e para a coluna — se divergirem, o
     * QR impresso aponta para um 404 permanente.
     */
    const verificationProtocol = generateVerificationProtocol();
    const patientInitials = derivePatientInitials(patient.name);

    const pdfBytes = await renderDocumentPdf({
      kind,
      clinicName: ctx.clinicName,
      doctorName: doctor?.name ?? ctx.userName,
      doctorCrm: doctor?.crm,
      doctorCrmUf: doctor?.crmUf,
      patientName: patient.name,
      body,
      issuedAt: new Date(),
      verificationProtocol,
    });

    const storage = buildStorage();
    const key = `documents/${ctx.tenantId}/${patientId}/${kind.toLowerCase()}-${Date.now()}.pdf`;
    await storage.putObject({ key, contentType: "application/pdf" }, pdfBytes);

    const doc = await withTenant(ctx.tenantId, async (tx) => {
      const created = await tx.document.create({
        data: {
          tenantId: ctx.tenantId,
          patientId,
          entryId: entryId ?? null,
          kind,
          title: `${DOCUMENT_KIND_LABEL[kind]} de ${patient.name}`,
          pdfKey: key,
          createdBy: ctx.userId,
          verificationProtocol,
          patientInitials,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "document.issued",
          metadata: { documentId: created.id, kind, patientId },
        },
      });
      return created;
    });

    const { url } = await storage.getDownloadUrl(key, 900);
    if (parsed.data.sessionId) revalidatePath(`/encontros/${parsed.data.sessionId}/revisao`);
    return { ok: true, data: { documentId: doc.id, url } };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Falha ao gerar o documento.",
    };
  }
}

/** Signed URL curta para baixar um documento já emitido (MEDICO/ADMIN). */
export async function getDocumentUrl(
  documentId: string,
): Promise<ActionResult<{ url: string }>> {
  const ctx = await requireAppContext();
  if (!can(ctx.memberRole, "document", "read")) {
    return { ok: false, error: "Somente profissionais de saúde emitem documentos." };
  }
  const doc = await withTenant(ctx.tenantId, (tx) =>
    tx.document.findUnique({ where: { id: documentId } }),
  );
  if (!doc) return { ok: false, error: "Documento não encontrado." };
  // Épico 5: com assinatura ICP, o download é a versão assinada.
  const { url } = await buildStorage().getDownloadUrl(doc.signedPdfKey ?? doc.pdfKey, 900);
  // Acesso a documento clínico SEM trilha é achado de auditoria LGPD (5.4):
  // registrar quem baixou, o quê e quando.
  await withTenant(ctx.tenantId, (tx) =>
    tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "document.downloaded",
        metadata: { documentId, patientId: doc.patientId, kind: doc.kind },
      },
    }),
  );
  return { ok: true, data: { url } };
}
