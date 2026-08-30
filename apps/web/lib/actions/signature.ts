"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { Prisma, prisma, withTenant } from "@repo/db";
import {
  DEFAULT_TEMPLATES,
  ResumoDoLoteSchema,
  SIGNATURE_PROFILE_BY_KIND,
  SignDocumentSchema,
  SignProntuarioSchema,
  StartSignatureAuthSchema,
  can,
  mensagemSemCreditoNoPsc,
  type TemplateSection,
} from "@repo/contracts";
import {
  DomainError,
  SignatureAuthExpiredError,
  SignatureNoCreditsError,
  classificarFalhaDeAssinatura,
  type SignatureFailureCode as RaioDaFalhaDeAssinatura,
  type StoragePort,
} from "@repo/core";
import { SIGNATURE_TIMEOUT_MS, generatePKCE } from "@repo/core/adapters";
import {
  SignatureDeadlineError,
  assinarComRetomada,
  repositorioDeTentativas,
  type AlvoDeAssinatura,
} from "@/lib/signature-attempt";
import { captureIssue, log } from "@/lib/observability";
import { requireAppContext, type AppContext } from "@/lib/app-context";
import {
  CLINICAL_ACCESS_METADATA_ONLY,
  clinicalAccessFor,
  readDraft,
  readEntry,
} from "@/lib/clinical-access";
import { buildStorage } from "@/lib/scribe-services";
import {
  buildSignature,
  lerCredencialDaSessao,
  listarPscsDisponiveis,
  signatureProviders,
  signatureRedirectUri,
  type PscsDisponiveis,
} from "@/lib/signature";
import {
  TRAVA_DA_EDICAO_MS,
  liberarTravaDaAssinatura,
  tomarTravaDaAssinatura,
} from "@/lib/trava-da-assinatura";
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
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⬆️ SPRINT 4: O CÓDIGO GANHOU UM SEGUNDO VALOR, E ELE DESCREVE O **RAIO**
 *
 * `item_recusado` significa *"a falha é DAQUELE artefato e de mais nada"* — a
 * sessão está viva, o certificado está válido, e o próximo item do lote tem
 * chance real de passar. É o que a 4.3 lê para decidir seguir em vez de
 * abortar.
 *
 * ⛔ **Ausência de código NÃO é "pode continuar"** — é o contrário: raio
 * desconhecido se trata como global, e o lote para. Quem produz o código é
 * `classificarFalhaDeAssinatura` (`@repo/core`), pela CLASSE do erro, e o
 * porquê está no docblock dela.
 */
export type SignatureFailureCode = RaioDaFalhaDeAssinatura;

/*
 * ⛔ ALIAS DECLARADO, e NÃO `export type { … }` a partir do `@repo/core`.
 *
 * A segunda forma REPROVA O BUILD: num arquivo `"use server"` o Turbopack
 * enumera os exports para montar a tabela de server actions, e um re-export de
 * tipo entra nessa lista como valor —
 * *"Export SignatureFailureCode doesn't exist in target module"*, medido no
 * `pnpm build` de 29/08/2026. O `tsc` e a suíte inteira passam: só o build vê.
 * É a razão de o `build` ser o QUARTO comando do fechamento (B423/B448).
 */

/**
 * O que uma falha de assinatura acrescenta ao `ActionResult` — nada, ou o raio.
 *
 * ⚠️ Espalhamento condicional em vez de `code: classificar(...)`: o `undefined`
 * explícito viaja pela serialização da server action e chega ao cliente como
 * uma chave presente. `"code" in res` deixaria de separar as duas coisas.
 */
function raioDaFalha(error: unknown): { code?: SignatureFailureCode } {
  const code = classificarFalhaDeAssinatura(error);
  return code ? { code } : {};
}

/**
 * 🔴 O TETO DE ASSINATURAS POR MÉDICO — contra sessão roubada, não contra o
 * médico.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ELE CONTA, E POR QUE ISSO É A REGRA INTEIRA
 *
 * Conta **o ato COBRADO** (a chamada ao `/oauth/signature`), nunca a requisição
 * HTTP. A diferença é o produto funcionar ou disparar a própria trava: um lote
 * de 4 artefatos (4.3) faz **12 idas de rede** — upload, assinatura e download
 * por artefato — e consome **4** unidades daqui. Contar requisição reprovaria o
 * lote no terceiro documento.
 *
 * ⚠️ E a RETOMADA não consome: linha que já tem `transactionId` não chega ao
 * portão, porque a assinatura dela já foi paga uma vez. Sem isso, retentar o
 * download de um lote gastaria franquia sem cobrar assinatura nenhuma.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * DE ONDE SAI O NÚMERO (decidido na Q5)
 *
 * 20 em 5 min. A âncora é o teto de CONEXÃO ao lado (`max: 6`, mesma janela),
 * que já provou ser folgado para uso humano. 20 comporta o pior caso previsto
 * do produto — um lote de 4 **mais duas retentativas completas dele** — e ainda
 * sobra. Acima disso não é médico assinando: é laço.
 *
 * ⛔ Isto NÃO é o teto de assinaturas por PLANO. Aquele é a feature 5.1, está
 * bloqueado pela Q2 (decisão comercial do dono), e mora em
 * `lib/signature-quota.ts`. São duas coisas com propósitos opostos: este é
 * defesa contra abuso, aquele é franquia comercial.
 *
 * ⚠️ DÍVIDA CONHECIDA, já no `AGENTS.md`: `rateLimit` é em MEMÓRIA e a app roda
 * em serverless — entre instâncias, ele não vale. É freio de laço acidental e
 * de script ingênuo, não de atacante distribuído.
 */
const TETO_DE_ASSINATURAS = { max: 20, windowMs: 5 * 60_000 } as const;

/**
 * O portão do ato cobrado, para UM médico.
 *
 * Devolvido como thunk porque quem o chama é a orquestração, uma linha acima
 * da única chamada que gasta crédito — e não a entrada da action.
 */
function portaoDeAssinatura(userId: string): () => boolean {
  return () => rateLimit(`signature:sign:${userId}`, TETO_DE_ASSINATURAS);
}

/**
 * 212/218 — a conta do médico no PSC ficou sem franquia.
 *
 * ☠️ POR QUE ISTO ALERTA O DONO, e não só o médico. O código 212 **bloqueia
 * trabalho clínico**: o médico não emite receita assinada até resolver com o
 * PSC dele. A frase na tela dele resolve o caso individual; o alerta é o que
 * faz o dono do produto saber que existe um médico parado — sem ele, a
 * primeira notícia é o chamado de suporte, e o suporte é sobre uma conta que
 * não é nossa (D58).
 *
 * ⚠️ O canal é o `captureIssue` — o mesmo que este app já usa para o que "não
 * gera reclamação imediata e por isso só se descobre tarde". ⛔ Nenhum dado do
 * paciente entra: só o id do médico, o PSC e o código.
 *
 * 🙋 **Decisão minha, e ela é reversível**: alerta por Sentry, não por e-mail.
 * E-mail exigiria template e destinatário decididos pelo dono, e o canal de
 * alerta que EXISTE neste app é este.
 */
async function alertarDonoSemCredito(
  error: unknown,
  ctx: AppContext,
  provider: string | null | undefined,
): Promise<void> {
  if (!(error instanceof SignatureNoCreditsError)) return;
  await captureIssue(
    log.assinatura,
    "assinatura bloqueada: conta do médico no PSC sem crédito",
    error,
    { userId: ctx.userId, tenantId: ctx.tenantId, provider: provider ?? null },
  );
}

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

/* ── O resumo do lote (feature 4.3) ───────────────────────────────────── */

export interface ResumoDoLote {
  /** Assinados E guardados — o PDF assinado está no nosso storage. */
  assinados: number;
  /** Tentados e não concluídos. Retentar é o gesto, e ele não recobra. */
  falharam: number;
  /** Selecionados que nem chegaram a ser tentados (o lote abortou antes). */
  naoTentados: number;
}

/**
 * O RESUMO DO LOTE, LIDO DO QUE `SignatureAttempt` REGISTROU (AC-4.3.3).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 POR QUE O NÚMERO NÃO PODE VIR DE UM CONTADOR DO CLIENTE
 *
 * A tela vai escrever *"4 de 4 assinados"*. Um contador incrementado no laço
 * do navegador conta **as vezes que a action respondeu `ok`**, e isso não é a
 * mesma coisa que assinatura registrada: `withTenant` é transação INTERATIVA
 * (o COMMIT sai depois do callback), a resposta pode se perder na volta, e uma
 * aba aberta em paralelo muda o mundo por baixo.
 *
 * ☠️ É a lição da **B432/D68**, e ela custou SEIS gates: o rodapé do PDF
 * afirmava *"Documento assinado digitalmente conforme ICP-Brasil"* na EMISSÃO,
 * quando todo documento nasce `NAO_ASSINADO`. Todos conferiram se a frase
 * EXISTIA; nenhum, se ela era VERDADEIRA. **A pergunta que falta em todo gate:
 * isto é verdade no instante em que é escrito?**
 *
 * ⚠️ E vale em dobro aqui, porque o número informa a decisão seguinte do
 * médico: ler "4 de 4" sobre 3 assinaturas o faz entregar a receita que não
 * saiu; ler "3 de 4" sobre 4 o faz assinar de novo — e repetir CRIA cobrança.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * OS TRÊS BALDES, E POR QUE `ASSINADA` NÃO CONTA COMO ASSINADO
 *
 *   `BAIXADA`  → assinado E guardado. É o único que conta como assinado.
 *   `ASSINADA` → **cobrado e não guardado**: a assinatura saiu, o download ou
 *                a gravação falhou. Para o médico o artefato NÃO está assinado
 *                no sistema, então conta como falha — e é honesto, porque
 *                retentar resolve e não recobra (a 4.1 retoma pelo
 *                `transactionId`).
 *   sem linha  → nem tentado. É o resto do lote quando ele abortou no meio, e
 *                misturá-lo com falha faria o resumo acusar erro em documento
 *                que ninguém tocou.
 */
export async function lerResumoDoLote(input: unknown): Promise<ActionResult<ResumoDoLote>> {
  const ctx = await requireAppContext();
  const denied = assertCanSign(ctx);
  if (denied) return { ok: false, error: denied };

  const parsed = ResumoDoLoteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };

  const linhas = await withTenant(ctx.tenantId, (tx) =>
    tx.signatureAttempt.findMany({
      where: {
        /* ⚠️ `userId` além do tenant: a franquia é do MÉDICO (D58), e o resumo
           do lote dele não conta o que a colega assinou no mesmo minuto. */
        userId: ctx.userId,
        OR: parsed.data.alvos.map((a) => ({ targetKind: a.kind, targetId: a.id })),
      },
      select: { targetKind: true, targetId: true, status: true, createdAt: true },
      /* A tentativa MAIS RECENTE por alvo é a que vale: conteúdo corrigido abre
         linha nova, e a antiga fala de um PDF que não existe mais. */
      orderBy: { createdAt: "desc" },
    }),
  );

  const maisRecente = new Map<string, string>();
  for (const l of linhas) {
    const chave = `${l.targetKind}|${l.targetId}`;
    if (!maisRecente.has(chave)) maisRecente.set(chave, l.status);
  }

  let assinados = 0;
  let falharam = 0;
  let naoTentados = 0;
  for (const alvo of parsed.data.alvos) {
    const status = maisRecente.get(`${alvo.kind}|${alvo.id}`);
    if (status === "BAIXADA") assinados += 1;
    else if (status === undefined) naoTentados += 1;
    else falharam += 1;
  }

  return { ok: true, data: { assinados, falharam, naoTentados } };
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
    /*
     * 🔴 `assinarComRetomada` e não mais `assinarPdf` — é a dívida que o
     * docblock daquele nomeava e datava para morrer aqui (feature 4.1). Os três
     * passos continuam separados (R2), mas agora cada identificador é
     * persistido ANTES do passo seguinte: falhar no download deixou de custar
     * uma assinatura nova.
     */
    const alvo: AlvoDeAssinatura = { kind: "DOCUMENT", id: doc.id };
    const { signedPdf, signatureId, signedAt, sourceSha256 } = await assinarComRetomada({
      port: buildSignature(),
      repositorio: repositorioDeTentativas(ctx.tenantId),
      alvo,
      userId: ctx.userId,
      pdf,
      credential,
      profile: SIGNATURE_PROFILE_BY_KIND[doc.kind],
      adapter: adapterEmUso(),
      alias: doc.kind.toLowerCase(),
      antesDeCobrar: portaoDeAssinatura(ctx.userId),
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
          metadata: {
            documentId: doc.id,
            signatureId,
            provider: session.provider,
            /*
             * 🔴 O HASH DO QUE FOI EFETIVAMENTE ASSINADO (AC-4.2.6) — os bytes
             * que foram ao provedor, e não um hash recalculado depois. É a
             * única prova de QUAL versão o PDF atesta.
             *
             * ⚠️ Vem de `assinarComRetomada`, que o calculou ANTES do upload e
             * o usou como âncora da idempotência. Recalcular aqui a partir do
             * arquivo leria o mesmo objeto por um segundo caminho — e um
             * segundo caminho é onde a divergência mora.
             */
            contentHash: sourceSha256,
          },
        },
      });
    });
  } catch (error) {
    log.assinatura.error("falha ao assinar documento", error, { documentId: doc.id });
    await alertarDonoSemCredito(error, ctx, session.provider);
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
      /* Ver `SignatureFailureCode`: quem decide o RAIO da falha é o CÓDIGO,
         nunca a frase — a frase é de produto e muda. */
      ...raioDaFalha(error),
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

/**
 * O DEADLINE do nosso lado — `SIGNATURE_TIMEOUT_MS`.
 *
 * ⛔ O número é TETO DE SEGURANÇA CHUTADO (120 s), não medição: está no
 * `CHECKLIST-LANCAMENTO`, item A6, e a D78 registra que o certificado de teste
 * que permitiria medir foi pedido ao fornecedor e o pedido está EM VOO. Não
 * escrever, em lugar nenhum, que este número foi medido.
 *
 * ⚠️ `unref()` para o timer não segurar o processo — é o mesmo recurso que o
 * deadline do `/psc-info` usa em `lib/signature.ts`.
 *
 * 🔴 `aoEstourar` é o SEGUNDO fato que uma trava de artefato precisa (o
 * primeiro é `aoCobrar`, de `assinarComRetomada`): estourar aqui rejeita a
 * ESPERA, não a OPERAÇÃO — a chamada segue viva no fornecedor e ainda pode
 * cobrar e pousar. Quem recebe este aviso sabe que o desfecho é indeterminado
 * sem ter de perguntar "que erro foi?" a nenhuma lista.
 */
function comDeadline<T>(promessa: Promise<T>, aoEstourar?: () => void): Promise<T> {
  return Promise.race([
    promessa,
    new Promise<never>((_, rejeitar) => {
      setTimeout(() => {
        aoEstourar?.();
        rejeitar(new SignatureDeadlineError());
      }, SIGNATURE_TIMEOUT_MS).unref?.();
    }),
  ]);
}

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
  /*
   * 🔴 SEM CONTEÚDO NÃO SE ASSINA — e a recusa é explícita, não uma exceção
   * lá adiante.
   *
   * `content: null` na fronteira significa UMA coisa: este papel não pode ler
   * (ver `ClinicalEntry`). Até o achado N5 este caso descia junto com o resto e
   * o `as StructuredProntuario` o entregava ao renderizador — que lê
   * `input.content[campo]` e teria estourado em runtime, DEPOIS de o carimbo da
   * corrida já estar de pé. Recusar aqui é de graça e diz o que houve.
   */
  if (!entry.content) {
    return { ok: false, error: "Seu papel não permite ler o prontuário para assiná-lo." };
  }
  /*
   * 🔴 O HASH DO TEXTO É O QUE AMARRA A ASSINATURA AO REGISTRO — sem ele não se
   * assina, e a recusa é AQUI, antes de qualquer coisa cara.
   *
   * ☠️ ESTA É A PEÇA QUE FALTAVA NO N4-RESIDUAL, e vale a pena dizer por quê.
   * A assinatura ICP-Brasil atesta BYTES, não intenção: o que ela prova é que
   * um PDF específico existia. Ligar essa prova ao prontuário exige saber QUAL
   * texto aquele PDF desenha — e o `contentHash` é exatamente isso, gravado por
   * quem escreve o conteúdo (`approveDraft` e `editEntryWithinWindow`, os dois
   * com a mesma fórmula) e impresso no rodapé de toda página do PDF. Daqui para
   * baixo, `hashDoTexto` é a identidade do texto que esta assinatura vai
   * atestar, e é ele que decide a chave do PDF e a gravação lá embaixo.
   *
   * ⚠️ Entry sem `contentHash` é anterior ao Épico 30 e não tem como provar
   * nada: a coluna é `String?` por causa dela. Assinar mesmo assim produziria
   * uma assinatura ICP-Brasil real, paga e irreversível que ninguém consegue
   * amarrar a uma versão do registro — que é a doença inteira. Recusar custa
   * zero e é reversível: um backfill do hash devolve a entry ao caminho normal.
   */
  const hashDoTexto = entry.contentHash;
  if (!hashDoTexto) {
    return {
      ok: false,
      error:
        "Este prontuário é anterior ao registro de integridade e não pode ser assinado " +
        "digitalmente. Fale com o suporte antes de tentar de novo.",
    };
  }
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

  /*
   * 🔴 A TRAVA DA CORRIDA (L1), TOMADA ANTES DE QUALQUER COISA CARA.
   *
   * A SPEC pede o carimbo "antes do upload"; ele é tomado antes até da GERAÇÃO
   * do PDF, que é onde o conteúdo é lido. A janela fechada é maior e o custo é
   * zero — a única diferença é que uma segunda aba recebe a recusa alguns
   * milissegundos mais cedo.
   */
  const agora = new Date();
  const alvo: AlvoDeAssinatura = { kind: "PRONTUARIO", id: entry.id };
  const repositorio = repositorioDeTentativas(ctx.tenantId);
  const trava = await tomarTravaDaAssinatura(
    ctx.tenantId,
    entry.id,
    /* O carimbo que a leitura de `readEntry` já trouxe — é o que faz o
       `roubada` existir sem uma segunda leitura da entry (invariante 3). */
    entry.signingStartedAt ?? null,
    agora,
  );
  if (!trava.tomada) {
    /*
     * 🔴 A RECUSA VALE ENQUANTO NADA FOI PAGO (achado N4).
     *
     * A razão desta recusa está escrita logo abaixo — duas assinaturas seriam
     * duas cobranças. Quando a cobrança JÁ aconteceu, a razão evapora: a
     * execução nova não pode cobrar, só retomar. E desde o conserto do N4 o
     * carimbo desta entry FICA de pé depois da cobrança, então sem esta
     * pergunta o único caminho de recuperação — retentar o download — ficaria
     * fechado por 10 minutos, com a tela dizendo "está sendo assinado agora"
     * sobre um processo morto. É o produto disparando a própria trava, e o
     * AC-4.2.9 proíbe isso em tantas palavras.
     *
     * ⚠️ Quem passa por aqui segue SEM carimbo próprio: o `finally` é
     * condicional ao carimbo desta execução (`agora`), então ele não apaga o
     * carimbo alheio (conserto do F3). A entry continua recusando edição pelo
     * carimbo que já estava lá.
     */
    const podeApenasRetomar = await repositorio.temAssinaturaPagaPendente(alvo);
    if (!podeApenasRetomar) {
      return {
        ok: false,
        /* Recusa e não fila: duas assinaturas do mesmo prontuário seriam duas
           cobranças, e o médico não pediu duas. */
        error:
          "Este prontuário já está sendo assinado agora (talvez em outra aba). " +
          "Aguarde alguns instantes e confira nesta tela se ele já consta como assinado.",
        /* ⚠️ Raio do ARTEFATO: a sessão está viva e os documentos da consulta
           continuam assináveis. É o caso alternativo da 4.3 — o lote SEGUE. */
        code: "item_recusado" as const,
      };
    }
  }
  if (trava.roubada) {
    /*
     * AC-4.2.4 — a assinatura anterior travou e não voltou. Registrar é o que
     * transforma "sumiu" em "estourou o teto": sem esta linha, o médico veria
     * uma assinatura que não aconteceu e nada explicaria por quê.
     */
    await withTenant(ctx.tenantId, (tx) =>
      tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "prontuario.signing_timeout",
          /* ⚠️ O teto que ESTA trava aplica, e não o do deadline: quem lê a
             trilha precisa do número que decidiu o roubo. Eram diferentes até
             29/08/2026, e a linha anunciava 120 s sobre um carimbo que a trava
             só considerava vencido aos 600 s (achado N2). */
          metadata: { entryId: entry.id, timeoutMs: TRAVA_DA_EDICAO_MS },
        },
      }),
    ).catch(() => undefined);
  }

  /*
   * 🔴 A ASSINATURA AINDA PODE POUSAR — e enquanto puder, a entry NÃO é
   * destravada (achado N2, decisão do dono de 29/08/2026; eixo corrigido pelo
   * achado N4 em 29/08/2026).
   *
   * ═════════════════════════════════════════════════════════════════════════
   * ☠️ A PROPRIEDADE, E ELA NÃO É SOBRE ERRO NENHUM
   *
   * *A entry só é liberada quando NENHUMA assinatura paga pode mais pousar
   * sobre ela.* Nesta action isso tem exatamente três instantes, e todos os
   * três são FATOS que acontecem aqui — nunca deduções sobre a classe de uma
   * exceção:
   *
   *   `aoCobrar`   → `requestSignature` voltou (ou a linha já tinha
   *                  `transactionId`): existe uma assinatura PAGA sem registro
   *                  na entry. A partir daqui, QUALQUER saída segura a trava —
   *                  a exceção crua do download, o 301 do fornecedor, e a falha
   *                  da NOSSA gravação logo abaixo.
   *   `aoEstourar` → a nossa espera acabou; a operação não. A chamada segue
   *                  viva no fornecedor e pode cobrar depois.
   *   a gravação   → `icpSignedAt` e `signedPdfKey` na entry: a assinatura
   *                  POUSOU e está registrada. Nada mais pode pousar, e daqui
   *                  em diante quem recusa a edição é o ICP, não este carimbo.
   *
   * ⛔ NÃO volte a decidir isto pela CLASSE DO ERRO. Foi assim duas vezes: o
   * `finally` destravava incondicionalmente (N2), depois passou a destravar por
   * uma lista de dois códigos (N4) — e o `catch` abaixo recebe as 20 classes do
   * `@repo/core` mais os erros crus, todas alcançáveis DEPOIS da cobrança.
   * Lista de códigos é partição de conjunto ABERTO; acrescentar códigos a ela é
   * a terceira volta no mesmo defeito.
   *
   * ⚠️ Quem destrava a entry no desfecho indeterminado é a EXPIRAÇÃO do
   * carimbo, pelo predicado de `tomarTravaDaAssinatura` — o mesmo instante em
   * que a trava da cobrança também vence, porque o teto é um só. Entry presa
   * para sempre continua impossível.
   */
  let umaAssinaturaPagaPodePousar = false;
  const podePousarAPartirDeAgora = () => {
    umaAssinaturaPagaPodePousar = true;
  };

  /**
   * 🔴 UMA ASSINATURA PAGA QUE NÃO VAI POUSAR — escrita na trilha, nunca
   * apagada da existência.
   *
   * ☠️ POR QUE ISTO EXISTE. O conserto do N4-residual recusa pousar uma
   * assinatura sobre um texto que mudou depois dela. Isso está certo — mas
   * troca um dano por outro: a assinatura existe, foi COBRADA da franquia do
   * médico (D58), e agora não vale para o registro. Silenciar seria fingir que
   * ela não aconteceu, e é a mesma escolha que a D75 já fez uma vez: órfão
   * RECUPERÁVEL se declara, dado perdido se chora depois.
   *
   * O que a linha guarda, e por que cada campo:
   *   • `textoAtestado` × `textoAgora` — os dois lados da divergência, que é o
   *     motivo da recusa e a única forma de reconstruir o episódio;
   *   • `pdfKey`/`signedPdfKey` — as chaves são endereçadas pelo hash do texto,
   *     então o artefato pago continua no storage, íntegro e sem risco de ser
   *     sobrescrito pela assinatura da versão seguinte;
   *   • `motivo` — distingue as duas origens, que têm consequências diferentes.
   *
   * ⚠️ A PERGUNTA VEM PRIMEIRO. Sem `temAssinaturaPagaPendente`, este registro
   * viraria ruído: reimprimir um PDF porque o texto mudou é rotina, e só é
   * órfão quando alguém pagou por aquela versão. Órfão de mentira na trilha
   * gasta a atenção que o órfão de verdade vai precisar.
   */
  const registrarAssinaturaOrfa = async (
    motivo: "texto_mudou_antes_de_assinar" | "texto_mudou_antes_de_pousar",
    extra: Record<string, string | null> = {},
  ): Promise<void> => {
    try {
      if (!(await repositorio.temAssinaturaPagaPendente(alvo))) return;
      /* ⛔ Pelo leitor do `clinical-access`, nunca por um `findFirst` novo — o
         guard do build reprova (invariante 3), e ele está certo: uma segunda
         porta para o mesmo dado é como a classe do B37 nasce. `contentHash` é
         METADADO, então `CLINICAL_ACCESS_METADATA_ONLY` basta e não pede papel
         nenhum para escrever a trilha. */
      const textoAgora = await withTenant(ctx.tenantId, (tx) =>
        readEntry(tx, CLINICAL_ACCESS_METADATA_ONLY, { id: entry.id }),
      );
      await withTenant(ctx.tenantId, (tx) =>
        tx.auditLog.create({
          data: {
            tenantId: ctx.tenantId,
            userId: ctx.userId,
            action: "prontuario.signature_orphaned",
            metadata: {
              entryId: entry.id,
              motivo,
              provider: session.provider,
              textoAtestado: hashDoTexto,
              textoAgora: textoAgora?.contentHash ?? null,
              pdfKey: entry.pdfKey,
              ...extra,
            },
          },
        }),
      );
      log.assinatura.error("assinatura paga sem registro na entry", undefined, {
        entryId: entry.id,
        motivo,
      });
    } catch {
      /* A trilha é importante e NÃO é o produto: uma falha ao registrá-la não
         pode derrubar a assinatura que está indo bem. */
    }
  };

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

    /*
     * 🔴 A CHAVE DO PDF É ENDEREÇADA PELO TEXTO — e é isto que torna a
     * idempotência honesta (achado N4-residual).
     *
     * ☠️ Antes a chave era `…/<entryId>.pdf` e o campo era GRUDENTO: gerado uma
     * vez, nunca regerado, nunca limpo por nada em `apps/web`. Então, depois de
     * uma assinatura que morreu no meio, o médico corrigia o texto e mandava
     * assinar de novo — e esta função reaproveitava o PDF ANTIGO. A assinatura
     * nova, paga, atestava a versão anterior do prontuário, sem que nada
     * financeiro sinalizasse. Um PDF por entry não consegue representar duas
     * versões do texto da entry; é o mesmo erro de um cache sem chave.
     *
     * Com o hash na chave, "o PDF guardado ainda serve?" deixa de ser uma
     * suposição e vira uma comparação: se a chave esperada não é a que está
     * gravada, o texto mudou e o PDF é regerado. O reaproveitamento continua
     * valendo — e continua não cobrando de novo, porque a linha da 4.1 é
     * ancorada no SHA dos bytes — sempre que o texto for o mesmo, que é
     * exatamente o caso da retomada.
     *
     * ⚠️ O objeto velho fica no storage sem ninguém apontando para ele. É
     * deliberado: ele é o PDF de uma versão do registro que existiu e foi
     * aprovada, e apagar artefato clínico para economizar bytes não é uma troca
     * que este produto faça (invariante 4).
     */
    const pdfKeyDoTexto = `documents/${ctx.tenantId}/prontuario/${entry.id}-${hashDoTexto}.pdf`;
    let pdfKey = entry.pdfKey === pdfKeyDoTexto ? entry.pdfKey : null;
    if (!pdfKey) {
      /*
       * 🔴 O PDF GUARDADO ERA DE OUTRA VERSÃO DO TEXTO — e se ELA chegou a ser
       * paga, existe uma assinatura órfã que não pode ser fingida como
       * inexistente (mesma família da D75).
       *
       * ⚠️ Este é o caminho MAIS COMUM do órfão, e não o `pousou === 0` lá
       * embaixo: a execução anterior morreu depois de cobrar, o médico corrigiu
       * o texto, e a assinatura daquela versão fica encalhada — ninguém a
       * retoma, porque os bytes novos têm outro SHA e abrem outra linha. Antes
       * do conserto ela ERA retomada, e pousava sobre o texto corrigido: era
       * exatamente o N4-residual. Trocamos uma assinatura errada por uma
       * assinatura perdida, e a segunda tem de aparecer na trilha.
       *
       * ⚠️ Seguimos assinando mesmo assim. Recusar deixaria o prontuário sem
       * assinatura nenhuma por causa de dinheiro já gasto, e a correção do
       * médico já está no registro — o certo é assinar o texto que vale.
       */
      if (entry.pdfKey) await registrarAssinaturaOrfa("texto_mudou_antes_de_assinar");
      const pdfBytes = await renderProntuarioPdf({
        clinicName: ctx.clinicName,
        patientName: patient?.name ?? "Paciente",
        /* ☠️ SEM `as` (achado N5). O cast afirmava uma forma que o dado não
           tinha — a fronteira devolvia `{ content: <o prontuário> }` — e era ele
           que fazia o `check-types` sair 0 sobre um PDF vazio indo à assinatura
           ICP-Brasil real. Hoje `ClinicalEntry.content` É o prontuário, tipado,
           e esta linha é conferida pelo compilador. Não recoloque o cast: se ele
           voltar a ser necessário, é a fronteira que mudou de forma. */
        content: entry.content,
        sections,
        contentHash: entry.contentHash,
        authorName: user?.name ?? ctx.userName,
        authorCrm: crm,
        approvedAt: entry.signedAt,
      });
      pdfKey = pdfKeyDoTexto;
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
    const { signedPdf, signatureId, signedAt, sourceSha256 } = await comDeadline(
      assinarComRetomada({
        port: buildSignature(),
        repositorio,
        alvo,
        userId: ctx.userId,
        pdf,
        credential,
        profile: SIGNATURE_PROFILE_BY_KIND.PRONTUARIO,
        adapter: adapterEmUso(),
        alias: "prontuario",
        antesDeCobrar: portaoDeAssinatura(ctx.userId),
        /* O passo cobrado voltou — ver a declaração da variável. */
        aoCobrar: podePousarAPartirDeAgora,
      }),
      /* A nossa espera acabou, a operação não — mesma consequência. */
      podePousarAPartirDeAgora,
    );

    /* Endereçada pelo texto, como a do PDF de origem e pelo mesmo motivo: a
       assinatura de uma versão do prontuário não pode ocupar o lugar da
       assinatura de outra. */
    const signedKey = `signed/${ctx.tenantId}/prontuario/${entry.id}-${hashDoTexto}.pdf`;
    await storage.putObject({ key: signedKey, contentType: "application/pdf" }, signedPdf);

    /*
     * ═════════════════════════════════════════════════════════════════════════
     * 🔴 A ASSINATURA SÓ POUSA SOBRE O TEXTO QUE ELA ATESTA — e quem decide isso
     * é o TEXTO, não um relógio (conserto do N4-residual, decisão do dono de
     * 29/08/2026).
     *
     * ☠️ O QUE ESTAVA ERRADO, e por que a resposta não podia ser mais um teto.
     *
     * Havia dois relógios respondendo à mesma pergunta: o carimbo da entry
     * expirava aos 600 s, e a assinatura paga não expirava nunca. Entre 601 s e
     * 1799 s (o teto dos 30 min da janela de edição) a sequência inteira
     * completava — o médico corrigia o texto, mandava assinar de novo, e a
     * assinatura pousava atestando a versão anterior, com UMA cobrança só e
     * nada financeiro para sinalizar. Esticar o carimbo até 1800 s só moveria a
     * borda: seria o terceiro relógio da mesma família (N2 → N4 → este).
     *
     * A propriedade não fala de tempo. Ela fala de identidade: *o texto que
     * este PDF atesta ainda é o texto do registro?* A condição abaixo pergunta
     * isso e nada mais, e é atômica com a gravação — entre ler e gravar não
     * cabe uma edição, porque ler e gravar são o mesmo `UPDATE`.
     *
     * ⚠️ `contentHash` e NÃO `icpSignedAt: null`: o pouso continua idempotente.
     * Duas abas retomando a MESMA assinatura (o caso `[C2]` do gate) gravam os
     * mesmos valores e as duas terminam com `ok: true`, que é o comportamento
     * que a 4.1 existe para dar. Exigir `icpSignedAt: null` transformaria a
     * segunda aba num falso órfão.
     */
    const { count: pousou } = await withTenant(ctx.tenantId, (tx) =>
      tx.prontuarioEntry.updateMany({
        where: { id: entry.id, contentHash: hashDoTexto },
        data: {
          signedPdfKey: signedKey,
          signatureId,
          icpSignedAt: signedAt,
          /* Mesma razão do campo homônimo em `Document` (lacuna L3). */
          signatureAdapter: adapterEmUso(),
        },
      }),
    );

    if (pousou === 0) {
      /*
       * 🔴 A ASSINATURA EXISTE, FOI COBRADA, E NÃO PODE SER FINGIDA COMO
       * INEXISTENTE (mesma família da D75: órfão RECUPERÁVEL × dado perdido).
       *
       * O que aconteceu: o texto do prontuário mudou entre a geração deste PDF
       * e agora. A assinatura é válida — ela atesta um documento que de fato
       * existiu e foi aprovado —, mas atesta a versão ANTERIOR, e o registro
       * hoje diz outra coisa. Carimbar a entry com ela seria produzir
       * exatamente o defeito que este bloco existe para impedir.
       *
       * O que fica, e é por isso que o órfão é recuperável:
       *   • o PDF assinado está no storage, em `signedKey` — chave endereçada
       *     pelo hash do texto que ele atesta, então ele nunca se confunde com
       *     a assinatura da versão corrente e nada o sobrescreve;
       *   • a linha de `SignatureAttempt` continua com o `transactionId`, então
       *     a cobrança está provada e NUNCA será feita de novo por estes bytes;
       *   • esta linha de trilha diz os dois hashes — o que a assinatura atesta
       *     e o que o registro tem agora —, que é o que permite a alguém
       *     reconstruir o episódio sem adivinhar.
       *
       * ⚠️ A correção do médico está a salvo: ela já está gravada na entry. O
       * que ele perde é a assinatura daquela versão, e ele precisa assinar de
       * novo o texto novo — que É outro documento e por isso cobra de novo.
       * ⛔ Não transforme isto em retentativa automática: reassinar sozinho
       * gastaria a franquia do médico (D58) por uma decisão que é dele.
       */
      await registrarAssinaturaOrfa("texto_mudou_antes_de_pousar", {
        signatureId,
        /* O SHA dos bytes assinados — a mesma âncora do `prontuario.signed`. */
        contentHash: sourceSha256,
        signedPdfKey: signedKey,
      });
      /*
       * 🔴 E O FATO ACABA AQUI. Esta assinatura paga NÃO pode mais pousar —
       * acabamos de recusá-la, e nenhuma execução futura a retoma (os bytes do
       * texto novo têm outro SHA, logo outra linha de tentativa). Segurar a
       * entry seria mantê-la travada por 10 minutos afirmando "há assinatura em
       * voo" sobre um episódio encerrado, que é o custo que o N2 cobrou.
       */
      umaAssinaturaPagaPodePousar = false;
      return {
        ok: false,
        error:
          "O prontuário foi corrigido enquanto esta assinatura estava sendo emitida, " +
          "então ela não foi aplicada — ela vale para o texto anterior. " +
          "Confira o texto e assine novamente.",
      };
    }

    await withTenant(ctx.tenantId, async (tx) => {
      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "prontuario.signed",
          metadata: {
            entryId: entry.id,
            signatureId,
            provider: session.provider,
            /*
             * 🔴 O HASH DO QUE FOI EFETIVAMENTE ASSINADO (AC-4.2.6) — o SHA-256
             * dos bytes que foram ao provedor, calculado ANTES do upload e
             * usado como âncora da idempotência. NÃO é o `entry.contentHash`,
             * que é o hash do JSON do prontuário: são artefatos diferentes, e
             * o que a assinatura atesta é o PDF.
             */
            contentHash: sourceSha256,
          },
        },
      });
    });
    /*
     * 🔴 A ASSINATURA PAGA POUSOU E ESTÁ REGISTRADA — e só AQUI o fato deixa de
     * valer. Entre o `aoCobrar` lá em cima e esta linha existe uma assinatura
     * paga sem registro na entry, e é essa a janela do N4: a gravação acima
     * pode falhar (o `putObject` do PDF assinado, o `update`, o `auditLog`) e
     * nesses desfechos a trava CONTINUA de pé, porque a assinatura paga
     * continua podendo pousar.
     *
     * ⚠️ A ordem entre esta linha e o bloco acima é o contrato: soltar antes de
     * gravar é exatamente o defeito que o N4 mediu.
     */
    umaAssinaturaPagaPodePousar = false;
  } catch (error) {
    log.assinatura.error("falha ao assinar prontuário", error, { entryId: entry.id });
    await alertarDonoSemCredito(error, ctx, session.provider);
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
      /* Ver `SignatureFailureCode`: quem decide o RAIO da falha é o CÓDIGO,
         nunca a frase — a frase é de produto e muda. */
      ...raioDaFalha(error),
    };
  } finally {
    /*
     * 🔴 SUCESSO, ERRO E ESTOURO DO TETO — os três destravam. É o item 6 do
     * caso positivo da 4.2, e `finally` é o que garante que TODA saída passe
     * por aqui: um `await` no ramo de sucesso e outro no `catch` seriam duas
     * cópias da mesma obrigação, e a terceira saída — o `throw` que ninguém
     * previu — não teria nenhuma.
     *
     * ⚠️ `agora` é o carimbo QUE ESTA EXECUÇÃO GRAVOU, e passá-lo é o conserto
     * do F3: sem ele, o destrave apaga o carimbo de quem tiver a trava agora,
     * inclusive o de quem nos substituiu. O `finally` continua incondicional;
     * o que ficou condicional é o ALVO da escrita.
     *
     * 🔴 E há UMA exceção, que não é um quarto caminho de saída: enquanto uma
     * assinatura PAGA ainda puder pousar sobre esta entry. Ali a operação não
     * terminou — a nossa espera terminou, ou a nossa gravação falhou —, e
     * liberar a entry seria afirmar "não há assinatura em voo" enquanto a trava
     * da COBRANÇA afirma o contrário. Duas afirmações do mesmo sistema,
     * incompatíveis.
     *
     * ⛔ A condição lê um FATO acumulado no corpo (ver a declaração), nunca o
     * `error` — o `catch` acima nem toca nela. Perguntar ao erro é o eixo
     * errado, e foi o N4.
     */
    if (!umaAssinaturaPagaPodePousar) {
      await liberarTravaDaAssinatura(ctx.tenantId, entry.id, agora);
    }
  }

  revalidatePath("/encontros");
  return { ok: true };
}
