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

/**
 * Emite receita/atestado/pedido em PDF (S3/dev) + Document + auditoria.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ `ok: true` SIGNIFICA "A LINHA EXISTE", E `url` PODE FALTAR
 *
 * Achado **R1** 🔴 do gate `testar-sistema:falhas` (4ª rodada). A transação
 * comitava e, no mesmo `try`, vinham `getDownloadUrl` e `revalidatePath` —
 * exceção em qualquer um dos dois caía no `catch` da emissão, que não sabia da
 * escrita. O médico lia *"Não foi possível gerar o documento agora. Tente de
 * novo"* sobre um documento **emitido, auditado e já conferível na rota pública
 * anônima**, clicava de novo, e saía a segunda receita válida com outro
 * protocolo — sobre o mesmo ato clínico, sem caminho de exclusão (invariante 4),
 * sem backfill (D56) e sem reescrita do PDF assinado (invariante 6).
 *
 * Por isso `url` é **opcional**: gerar o link é um passo POSTERIOR ao commit, e
 * um passo posterior ao commit não pode virar frase de falha. Quem consome
 * decide o que fazer sem ele — o painel abre a lista em vez de mandar o médico
 * a lugar nenhum.
 */
export async function issueDocument(
  input: unknown,
): Promise<ActionResult<{ documentId: string; url?: string }>> {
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

  /*
   * Os campos de diagnóstico deste fluxo. Ids opacos da allowlist do
   * `scrubContext`; o protocolo (a chave da rota pública anônima, D70/B430) não
   * entra aqui de propósito. Fica FORA do `try` porque as duas metades — antes
   * e depois do commit — registram com o mesmo conjunto.
   */
  const onde = { tenantId: ctx.tenantId, userId: ctx.userId, patientId, kind };

  let doc: { id: string };
  let storage: ReturnType<typeof buildStorage>;
  let key: string;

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

    storage = buildStorage();
    key = `documents/${ctx.tenantId}/${patientId}/${kind.toLowerCase()}-${Date.now()}.pdf`;

    doc = await oPdfNaoFicaSemALinha(storage, key, pdfBytes, onde, () =>
      withTenant(ctx.tenantId, async (tx) => {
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
      }),
    );
  } catch (e) {
    const falha = falhaDaEmissao(e);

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

  /*
   * ═════════════════════════════════════════════════════════════════════════
   * ☠️ FRONTEIRA DO COMMIT — A LINHA JÁ EXISTE.
   *
   * Daqui para baixo está FORA do `try` acima, e isso não é arrumação: é o que
   * torna impossível um passo posterior ao commit virar `{ ok: false }`. Não
   * existe convenção para alguém esquecer — o `catch` da emissão não alcança
   * este trecho.
   *
   * ⚠️ PASSO NOVO ENTRA DENTRO DE `passosDepoisDoCommit`, nunca solto aqui: lá
   * cada passo roda por `semDerrubar`, que registra a falha e segue. Um `await`
   * solto neste ponto rejeitaria a action inteira — o médico veria a tela de
   * erro do Next sobre um documento que existe, que é a mesma mentira por outra
   * porta.
   */
  const url = await passosDepoisDoCommit(storage, key, parsed.data.sessionId, onde);
  return { ok: true, data: { documentId: doc.id, url } };
}

/**
 * O objeto e a linha nascem como um PAR: se a linha não nascer, o objeto não
 * fica. Achado **R2** 🟡 do gate `testar-sistema:falhas` (4ª rodada).
 *
 * O `putObject` acontece antes da transação — precisa: a `pdfKey` vai na linha.
 * Quando a transação falhava, o PDF ficava no bucket **com nome completo do
 * paciente, posologia e CRM dentro**, e nenhuma linha o referenciava. Medido
 * pelo gate: `putObject: 1 · deleteObject: 0 · linha criada: 0`. É PHI que
 * inventário nenhum alcança — a rotina de exclusão que um produto de saúde vai
 * ter varre a tabela `Document`, e este objeto não está nela.
 *
 * ⚠️ Isto NÃO fere a invariante 4 (*"prontuário e documento nunca são
 * apagados"*): não existe documento. A linha não nasceu, e o que se apaga é o
 * resíduo de uma emissão que não aconteceu.
 *
 * ☠️ A FALHA DA LIMPEZA NÃO PODE MASCARAR A FALHA ORIGINAL. É o jeito clássico
 * de errar este conserto: o `deleteObject` lança, a exceção nova substitui a
 * antiga, e quem depura passa a caçar problema de bucket enquanto o banco é que
 * recusou. Por isso a limpeza tem `try` próprio e o `throw e` é do erro de
 * entrada.
 */
async function oPdfNaoFicaSemALinha<T>(
  storage: Pick<ReturnType<typeof buildStorage>, "putObject" | "deleteObject">,
  key: string,
  pdfBytes: Uint8Array,
  onde: Record<string, unknown>,
  gravarALinha: () => Promise<T>,
): Promise<T> {
  await storage.putObject({ key, contentType: "application/pdf" }, pdfBytes);
  try {
    return await gravarALinha();
  } catch (e) {
    try {
      await storage.deleteObject(key);
    } catch (falhaDaLimpeza) {
      void captureIssue(log.documentos, PDF_ORFAO, falhaDaLimpeza, {
        ...onde,
        stage: "limpar-pdf-orfao",
      });
    }
    throw e;
  }
}

/**
 * Os passos que rodam DEPOIS de a linha existir, e o que eles devolvem de bom.
 *
 * Não devolve falha porque não tem como devolver: o tipo de retorno não hospeda
 * `ok: false`, e cada passo roda por `semDerrubar`. O pior resultado possível é
 * a URL faltar — e faltar URL é um aborrecimento, não um documento inexistente.
 */
async function passosDepoisDoCommit(
  storage: Pick<ReturnType<typeof buildStorage>, "getDownloadUrl">,
  key: string,
  sessionId: string | undefined,
  onde: Record<string, unknown>,
): Promise<string | undefined> {
  let url: string | undefined;
  await semDerrubar("link-de-download", onde, async () => {
    url = (await storage.getDownloadUrl(key, 900)).url;
  });
  if (sessionId) {
    await semDerrubar("revalidar-revisao", onde, () => {
      revalidatePath(`/encontros/${sessionId}/revisao`);
    });
  }
  return url;
}

/**
 * Roda um passo pós-commit e ENGOLE a exceção — de propósito, e só aqui.
 *
 * ⚠️ Engolir exceção é quase sempre errado, e é por isso que a frase registrada
 * é fixa: *o documento foi emitido*. Ela é verdadeira no instante em que é
 * escrita, que é a pergunta que o B432 e o R1 ensinaram a fazer sobre toda
 * afirmação do produto. O que NÃO pode aparecer aqui é a linha da emissão que
 * falhou — a falha existe, mas não é a da emissão.
 */
async function semDerrubar(
  stage: string,
  onde: Record<string, unknown>,
  passo: () => void | Promise<void>,
): Promise<void> {
  try {
    await passo();
  } catch (e) {
    void captureIssue(log.documentos, DEPOIS_DA_EMISSAO, e, { ...onde, stage });
  }
}

/**
 * As duas linhas de registro do que acontece DEPOIS de a linha existir.
 *
 * ☠️ Nenhuma delas diz "falha ao emitir documento". O gate contou TRÊS
 * afirmações falsas no mesmo caminho — toast, log e alarme — e a do registro é
 * a que sai mais cara na hora errada: manda quem está depurando procurar uma
 * emissão que não aconteceu, enquanto o documento está no banco e o QR já
 * responde.
 */
const DEPOIS_DA_EMISSAO = "documento emitido; passo posterior à emissão falhou";
const PDF_ORFAO = "documento não emitido; a limpeza do PDF órfão também falhou";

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
