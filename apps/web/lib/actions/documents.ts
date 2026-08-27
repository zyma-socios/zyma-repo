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
import { DomainError, canIssueDocument } from "@repo/core";
import { requireAppContext } from "@/lib/app-context";
import { captureIssue, log } from "@/lib/observability";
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
    const falha = falhaDaEmissao(e);
    const onde = { tenantId: ctx.tenantId, userId: ctx.userId, patientId, kind };

    if (falha.alarme) {
      /*
       * 🔴 O DIAGNÓSTICO NÃO SE PERDE, e é essa a metade que costuma sumir
       * junto: o erro original vai inteiro para o log do servidor, com `stack` e
       * `cause`. Para o Sentry — que é um TERCEIRO — vai a versão reduzida por
       * allowlist do `safeErrorForTransport` (achado V2 do gate
       * `verificar-seguranca:full`): classe, código e quadros do stack, nunca a
       * mensagem, porque é nela que o Prisma ecoa o bloco `data` do `create` —
       * e ali vai `title: "Receita de <nome do paciente>"`.
       *
       * Os campos abaixo são ids opacos da allowlist do `scrubContext`, e o
       * protocolo (a chave da rota pública anônima, D70/B430) não entra aqui de
       * propósito.
       */
      void captureIssue(log.documentos, "falha ao emitir documento", e, onde);
    } else {
      /*
       * Recusa não é alarme: é o médico colando texto de outro lugar. Mas some
       * sem registro, e "ninguém consegue emitir receita" começa como uma
       * contagem que cresce.
       */
      log.documentos.warn(falha.registro, {
        ...onde,
        errorCode: e instanceof DomainError ? e.code : undefined,
      });
    }
    return { ok: false, error: falha.mensagem };
  }
}

/** O que o médico lê quando a emissão falha, e nada além disso. */
const FALHA_GENERICA =
  "Não foi possível gerar o documento agora. Tente de novo; se repetir, fale com o suporte da Zyma.";

/**
 * Ambiente sem storage: NÃO é "tente de novo" (B10) — nada que o médico faça
 * resolve. E não nomeia variável de ambiente nenhuma: a mensagem de
 * `StorageConfigError` cita `AWS_ACCESS_KEY_ID`/`S3_BUCKET_AUDIO`, que é
 * exatamente o vocabulário que este caminho existe para tirar da tela.
 *
 * ⚠️ Ela também não AFIRMA que o suporte já foi avisado. O alarme depende de
 * haver DSN configurada (`captureIssue` sai cedo sem ela) — e frase de produto
 * que afirma o que só é verdade em alguns ambientes é a estrutura do B432.
 */
const EMISSAO_INDISPONIVEL =
  "A emissão de documentos está indisponível nesta clínica. Não adianta tentar de novo agora — fale com o suporte da Zyma.";

/**
 * Decide, a partir da falha: **o que o médico lê** e **se a falha acende alarme**.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A RÉGUA É POR CÓDIGO, NUNCA POR CLASSE DE CONVENIÊNCIA — B421/D158.
 *
 * Achado **V3** do gate `verificar-seguranca:full` (4ª rodada). Antes o `catch`
 * perguntava `e instanceof DomainError` e, no `true`, devolvia `e.message` ao
 * toast sem acender nada. Só que `StorageError`, `StorageConfigError` e
 * `QueueError` **também são `DomainError`**. Medido pelo gate, com o adapter S3
 * apontado para endpoint morto:
 *
 *     S3 fora do ar ⇒ toast + ZERO evento no Sentry, `cause` descartada.
 *
 * ⚠️ E o pior cenário era o mais cego: produção mal configurada ⇒ toda emissão
 * falha ⇒ nenhum alarme, porque o médico não abre chamado sobre um botão que
 * pediu para tentar de novo.
 *
 * `DomainError` é uma classe grande demais para carregar a promessa "a mensagem
 * foi escrita para o médico ler": ela hospeda infraestrutura junto. O `code`,
 * não — ele é o contrato estável, e é por ele que `friendlySignatureError`
 * (`lib/actions/signature.ts`) já decide.
 *
 * ✅ Nega por padrão: o que não estiver nomeado aqui vira frase genérica **e**
 * acende alarme. Errar para o lado de alarmar é barato; o inverso não.
 *
 * ⚠️ Quem NÃO acende alarme é obrigado pelo compilador a trazer o próprio
 * `registro` — a linha do log do servidor. Não é estilo: a linha antiga
 * (*"o documento tem conteúdo que não se imprime"*) era herdada por todo mundo
 * que caísse no ramo, e passou a AFIRMAR isso sobre falhas de storage. Mentira
 * no registro é a mesma classe do B432, e sai cara na hora errada — manda quem
 * está depurando caçar um caractere inválido enquanto o S3 está fora do ar.
 */
type FalhaDaEmissao =
  | { mensagem: string; alarme: true }
  | { mensagem: string; alarme: false; registro: string };

function falhaDaEmissao(e: unknown): FalhaDaEmissao {
  if (e instanceof DomainError) {
    switch (e.code) {
      /*
       * A ÚNICA falha deste fluxo que o médico resolve sozinho, e a mensagem é
       * acionável de propósito: nomeia o campo e o caractere
       * (`TextoNaoImprimivelError`, `lib/pdf-medical.ts`). Traduzi-la por cima
       * trocaria a única frase útil do fluxo por uma genérica.
       */
      case "pdf.texto_nao_imprimivel":
        return {
          mensagem: e.message,
          alarme: false,
          registro: "emissão recusada: o texto tem caractere que não se imprime",
        };
      case "storage.unconfigured":
        return { mensagem: EMISSAO_INDISPONIVEL, alarme: true };
    }
  }
  return { mensagem: FALHA_GENERICA, alarme: true };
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
