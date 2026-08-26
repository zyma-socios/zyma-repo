"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { Prisma, prisma, withTenant } from "@repo/db";
import {
  DEFAULT_TEMPLATES,
  SIGNATURE_PROFILE_BY_KIND,
  SignDocumentSchema,
  SignProntuarioSchema,
  StartSignatureAuthSchema,
  can,
  mensagemSemCreditoNoPsc,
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
import {
  assinarPdf,
  buildSignature,
  lerCredencialDaSessao,
  listarPscsDisponiveis,
  signatureProviders,
  signatureRedirectUri,
  type PscsDisponiveis,
} from "@/lib/signature";
import { rateLimit } from "@/lib/rate-limit";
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
  | { ok: false; error: string; code?: SignatureFailureCode };

/**
 * POR QUE A FALHA CARREGA UM CÓDIGO, e não só a frase.
 *
 * ☠️ Achado C1 do gate `testar-sistema:features`, 3ª rodada — e é a MESMA
 * lição que a D158 pagou caro neste repositório: **casar frase não é casar
 * classe**.
 *
 * O conserto do B4 (recarregar o painel quando a sessão morre) decidia por
 * regex sobre `error`. Só que existem DUAS frases para "a sessão não serve":
 * *"A sessão do certificado expirou…"* e *"Conecte seu certificado digital
 * antes de assinar."* — e a segunda é o caminho literal do caso alternativo
 * da 2.2. O regex não casava com ela: o gate mediu `refresh = 0×`, o painel
 * seguiu anunciando "Conectado até", e o número saiu **idêntico ao de antes
 * do conserto**.
 *
 * ⚠️ E o texto é de PRODUTO: ele muda quando a copy melhorar, e vai mudar. Um
 * comportamento que depende dele quebra em silêncio no dia da reescrita.
 *
 * `sessao_morta` cobre as duas frases porque descreve o ESTADO, não o texto.
 */
export type SignatureFailureCode = "sessao_morta";


function assertCanSign(ctx: AppContext): string | null {
  return can(ctx.memberRole, "signature", "create")
    ? null
    : "Somente profissionais de saúde assinam digitalmente.";
}

/**
 * Qual adapter está produzindo assinatura AGORA — `certillion` ou `mock`.
 *
 * Fica gravado na linha do documento porque a env muda e a linha não: sem
 * isso, um documento assinado pelo mock no beta passaria a parecer válido no
 * instante em que `SIGNATURE_ADAPTER=certillion` entrasse no ar (lacuna L3),
 * e quem descobriria seria o farmacêutico.
 *
 * ⚠️ Lê `signatureProviders.certillion`, não a env crua: `certillion` sem as
 * duas credenciais NÃO assina de verdade, e chamar isso de certillion na
 * linha seria gravar uma mentira durável.
 *
 * ☠️ HONESTIDADE SOBRE A COBERTURA, medida em 25/08/2026: trocar isto pela env
 * crua é hoje um **mutante EQUIVALENTE** — nenhum teste o mata, e não é falha
 * dos testes. Nos dois caminhos de assinatura o `buildSignature()` roda ANTES
 * (linhas 383 e 569, contra 406 e 587), e ele LANÇA com `certillion` sem
 * credencial. A combinação que separaria as duas leituras — gravar linha com
 * env=certillion e credencial ausente — é inalcançável.
 *
 * A escolha continua sendo esta, e por uma razão que não é a cobertura: ela
 * sobrevive a um refactor que mude a ORDEM. Ler a env crua depende de uma
 * garantia que mora em outro lugar do arquivo; ler `signatureProviders`
 * carrega a garantia junto.
 */
function adapterEmUso(): "certillion" | "mock" {
  return signatureProviders.certillion ? "certillion" : "mock";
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

/**
 * Traduz o erro de domínio para a frase que o médico lê.
 *
 * `provider` é o PSC da sessão dele, quando conhecido — é o que permite à
 * mensagem de 212/218 nomear o provedor CERTO em vez de falar genericamente.
 */
function friendlySignatureError(error: unknown, provider?: string | null): string {
  if (error instanceof DomainError) {
    switch (error.code) {
      case "signature.auth_expired":
        return "A sessão do certificado expirou. Conecte o certificado novamente.";
      case "signature.no_credits":
        /*
         * A copy FINAL da feature 2.3, e ela aponta para o PSC do médico —
         * nunca para o nosso suporte (D58, confirmada pelo dono em
         * 25/08/2026: a franquia é do médico). O texto vive em
         * `@repo/contracts` porque a 2.3 o testa como FORMATADOR, sem
         * precisar do fluxo de assinatura, que só existe na 4.2.
         */
        return mensagemSemCreditoNoPsc(provider);
      case "signature.rejected":
        return "A assinatura foi negada no aplicativo do certificado (PIN/push).";
      case "signature.timeout":
        return "A autorização no aplicativo do certificado não chegou a tempo. Tente de novo.";
      case "signature.certificate_invalid":
        return "O certificado digital não pode ser usado (inválido, revogado ou expirado).";
      case "signature.document_rejected":
        return "O serviço de assinatura recusou este documento. Gere o documento novamente.";
      default:
        /* `DomainError` é NOSSO e a mensagem dele é escrita para o médico ler
           — esse é o contrato da classe. Só ela passa verbatim. */
        return error.message;
    }
  }
  /*
   * 🔴 TUDO O QUE NÃO É `DomainError` VIRA FRASE GENÉRICA, e isto é conserto
   * de um achado do gate `verificar-seguranca:full` (A4).
   *
   * Antes: `error instanceof Error ? error.message : …`. A PoC do auditor
   * entregou ao NAVEGADOR o nome das envs da Certillion e
   * `ep-falling-mouse-ac8j4kxb…neon.tech:5432` — porque um `Error` cru aqui é
   * qualquer coisa: o `throw` do `buildSignature` citando as envs que faltam,
   * um erro de conexão do Prisma com o host do banco, um `fetch failed`.
   *
   * ⚠️ E não é só vazamento: nenhuma dessas frases diz ao médico o que fazer.
   * A mensagem genérica é MELHOR produto, além de mais segura.
   * O diagnóstico continua existindo — no `console.error` de quem chamou, que
   * é servidor e não vai para a tela.
   */
  return "Não foi possível concluir a assinatura agora. Tente de novo; se repetir, fale com o suporte da Zyma.";
}

/* ── Sessão do certificado ("modo plantão") ───────────────────────────── */

export interface SignatureSessionState {
  connected: boolean;
  provider: string | null;
  expiresAtISO: string | null;
  hasCrm: boolean;
  /**
   * Duração que o PSC CONCEDEU, em segundos. Não é a que o médico pediu —
   * ver R6 e a coluna `grantedSec`. Nulo em sessão anterior ao sprint 2.
   */
  grantedSec: number | null;
  /** A duração pedida, só para explicar um `grantedSec` menor. */
  lifetimeSec: number | null;
  /** Provedores oferecidos no seletor, e se vieram do catálogo ao vivo. */
  pscs: PscsDisponiveis;
  /**
   * 🔴 `true` quando a assinatura NÃO tem validade jurídica — o adapter é o
   * mock. É o que liga o aviso nas três superfícies (painel, badge da lista
   * de documentos e download).
   */
  modoTeste: boolean;
}

export async function getSignatureState(): Promise<SignatureSessionState> {
  const ctx = await requireAppContext();
  const [session, crm, pscs] = await Promise.all([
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
    listarPscsDisponiveis(),
  ]);
  return {
    connected: !!session,
    provider: session?.provider ?? null,
    expiresAtISO: session?.expiresAt?.toISOString() ?? null,
    hasCrm: !!crm,
    grantedSec: session?.grantedSec ?? null,
    lifetimeSec: session?.lifetimeSec ?? null,
    pscs,
    /* `signatureProviders.certillion` só é `true` com o adapter certillion E
       as duas credenciais presentes — qualquer outra combinação assina com
       tarja, e a pessoa precisa saber disso ANTES de entregar o papel. */
    modoTeste: !signatureProviders.certillion,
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

  /*
   * Freio de laço (achado A5 do gate `verificar-seguranca:full`).
   *
   * ☠️ O que ele protege NÃO é o nosso servidor: cada chamada aqui bate no
   * `/authorize` do PSC, e o fornecedor tem rate limit POR CPF (regra R7,
   * ~80/min). Um laço nesta action queima a cota do médico no provedor dele —
   * e quem para de conseguir assinar é ele, num limite que não é nosso e que
   * o nosso suporte não zera.
   *
   * 6 em 5 min é folgado para uso humano (conectar certificado é ação de
   * uma vez por plantão) e ainda deixa espaço para quem erra o PSC duas vezes
   * seguidas.
   *
   * ⚠️ DÍVIDA CONHECIDA, e ela já está no `AGENTS.md`: o `rateLimit` é em
   * MEMÓRIA e a app roda em serverless — entre instâncias, ele não vale. É
   * freio de laço acidental e de script ingênuo, não de atacante distribuído.
   * Escrever isto aqui para a próxima sessão não o confundir com garantia.
   */
  if (!rateLimit(`signature:auth:${ctx.userId}`, { max: 6, windowMs: 5 * 60_000 })) {
    return {
      ok: false,
      error:
        "Muitas tentativas de conexão seguidas. Aguarde alguns minutos — " +
        "seu provedor limita quantas autorizações aceita por vez.",
    };
  }

  const state = randomBytes(24).toString("base64url");
  const returnTo = safeInternalPath(parsed.data.from) ?? "/encontros";

  /*
   * O par PKCE nasce aqui e as duas metades seguem caminhos diferentes: o
   * DESAFIO vai ao PSC agora, no `/authorize`; o VERIFIER fica no banco e só
   * é apresentado no `/token`, uma viagem de navegador depois. É por isso que
   * ele precisa de coluna — foi a ausência dela que manteve, durante o sprint
   * 1, um guarda recusando `SIGNATURE_ADAPTER=certillion` neste ponto.
   *
   * ⚠️ Um par por FLUXO: chamar `generatePKCE()` duas vezes aqui geraria um
   * desafio que não casa com o verifier guardado, e o sintoma (`invalid_grant`)
   * só apareceria depois de o médico ter autenticado no celular.
   */
  const pkce = generatePKCE();

  try {
    const { url } = await buildSignature().createAuthLink({
      pscName: parsed.data.pscName,
      redirectUri: signatureRedirectUri(),
      state,
      codeChallenge: pkce.codeChallenge,
      /* O que o médico ESCOLHEU (feature 2.2). O PSC pode conceder menos, e
         quem manda é o `expires_in` que ele devolver (R6) — por isso este
         valor é gravado como `lifetimeSec` e nunca é o que a tela mostra. */
      lifetimeSec: parsed.data.lifetimeSec,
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
          /* Uso único, apagado no mesmo update que anula o `state`. Fica em
             claro, como a `credential` ao lado: a tabela é protegida por RLS
             e o valor vive minutos. Cifrar só ele, deixando o access token
             em claro na linha vizinha, seria cerimônia sem ganho. */
          codeVerifier: pkce.codeVerifier,
          lifetimeSec: parsed.data.lifetimeSec,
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
          /* Duração PEDIDA. A concedida ainda não existe — ela chega no
             callback e é gravada lá, no `signature.connected`. ⛔ O verifier
             NUNCA entra aqui: trilha de auditoria não guarda segredo. */
          metadata: { provider: parsed.data.pscName, lifetimeSec: parsed.data.lifetimeSec },
        },
      });
    });

    return { ok: true, data: { url } };
  } catch (error) {
    console.error("[signature] falha ao iniciar conexão:", error);
    return { ok: false, error: friendlySignatureError(error, parsed.data.pscName) };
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
    return {
      ok: false,
      error: "Conecte seu certificado digital antes de assinar.",
      code: "sessao_morta",
    };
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
          /* 🔴 Gravado no MOMENTO da assinatura, e é por isso que ele resolve
             a lacuna L3: a env pode mudar amanhã, a linha não. Um documento
             assinado pelo mock durante o beta continua marcado como mock
             depois de o fornecedor real entrar (AC-2.2.3). */
          signatureAdapter: adapterEmUso(),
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
          /*
           * ⚠️ `expiresAt` no PASSADO junto com o status, e não só o status
           * (achado C6): o predicado do saneamento é sobre "ainda dá para
           * usar", e uma `EXPIRADA` com janela no FUTURO — que é o que este
           * caminho produzia — passava por ele guardando token e CPF.
           * ⚠️ E o segredo sai AQUI, na mesma escrita: esperar o cron do dia
           * seguinte é retenção sem motivo, já que a sessão morreu agora.
           */
          data: {
            status: "EXPIRADA",
            expiresAt: new Date(),
            /*
             * ☠️ `Prisma.DbNull` e NÃO `undefined` — achado A19, e é a TERCEIRA
             * variante do mesmo sentinela neste sprint.
             *
             * Numa coluna `Json?` o Prisma tem três coisas parecidas e uma só
             * apaga: `Prisma.DbNull` GRAVA NULL (escrita) · `{ equals:
             * Prisma.DbNull }` COMPARA com NULL (leitura) · `undefined`
             * significa **"não toque neste campo"**.
             *
             * Eu escrevi `undefined` aqui achando que apagava, e o comentário
             * ao lado jurava que apagava. O token do PSC e o CPF do médico
             * ficavam na linha, e o `tsc` aceita as três caladas — é a única
             * das três que não dá erro nem aviso.
             */
            credential: Prisma.DbNull,
            codeVerifier: null,
          },
        }),
      ).catch(() => undefined);
    }
    await withTenant(ctx.tenantId, (tx) =>
      tx.document.update({
        where: { id: doc.id },
        data: { signatureStatus: "ERRO" },
      }),
    ).catch(() => undefined);
    return {
      ok: false,
      error: friendlySignatureError(error, session?.provider),
      /* Ver `SignatureFailureCode`: quem decide "a sessão morreu" é o CÓDIGO,
         nunca a frase — a frase é de produto e muda. */
      ...(error instanceof SignatureAuthExpiredError
        ? { code: "sessao_morta" as const }
        : {}),
    };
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
    return {
      ok: false,
      error: "Conecte seu certificado digital antes de assinar.",
      code: "sessao_morta",
    };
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
        data: {
          signedPdfKey: signedKey,
          signatureId,
          icpSignedAt: signedAt,
          /* Mesma razão do campo homônimo em `Document` (lacuna L3). */
          signatureAdapter: adapterEmUso(),
        },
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
          /*
           * ⚠️ `expiresAt` no PASSADO junto com o status, e não só o status
           * (achado C6): o predicado do saneamento é sobre "ainda dá para
           * usar", e uma `EXPIRADA` com janela no FUTURO — que é o que este
           * caminho produzia — passava por ele guardando token e CPF.
           * ⚠️ E o segredo sai AQUI, na mesma escrita: esperar o cron do dia
           * seguinte é retenção sem motivo, já que a sessão morreu agora.
           */
          data: {
            status: "EXPIRADA",
            expiresAt: new Date(),
            /*
             * ☠️ `Prisma.DbNull` e NÃO `undefined` — achado A19, e é a TERCEIRA
             * variante do mesmo sentinela neste sprint.
             *
             * Numa coluna `Json?` o Prisma tem três coisas parecidas e uma só
             * apaga: `Prisma.DbNull` GRAVA NULL (escrita) · `{ equals:
             * Prisma.DbNull }` COMPARA com NULL (leitura) · `undefined`
             * significa **"não toque neste campo"**.
             *
             * Eu escrevi `undefined` aqui achando que apagava, e o comentário
             * ao lado jurava que apagava. O token do PSC e o CPF do médico
             * ficavam na linha, e o `tsc` aceita as três caladas — é a única
             * das três que não dá erro nem aviso.
             */
            credential: Prisma.DbNull,
            codeVerifier: null,
          },
        }),
      ).catch(() => undefined);
    }
    return {
      ok: false,
      error: friendlySignatureError(error, session?.provider),
      /* Ver `SignatureFailureCode`: quem decide "a sessão morreu" é o CÓDIGO,
         nunca a frase — a frase é de produto e muda. */
      ...(error instanceof SignatureAuthExpiredError
        ? { code: "sessao_morta" as const }
        : {}),
    };
  }

  revalidatePath("/encontros");
  return { ok: true };
}
