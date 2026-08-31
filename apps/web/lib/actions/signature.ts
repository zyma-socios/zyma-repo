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
  mensagemDeTetoDoPlano,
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
  sha256Hex,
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
import { podeAssinar } from "@/lib/signature-quota";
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
 * ✅ DÍVIDA FECHADA EM 31/08/2026 (B10): `rateLimit` passou a rodar sobre
 * Upstash Redis (`apps/web/lib/rate-limit.ts`), compartilhado entre TODAS as
 * instâncias — o freio de laço agora vale entre lambdas, não só dentro de
 * uma. `kind: "write"`: se o Upstash cair, este portão RECUSA (fail-closed)
 * — é o mesmo motivo do S1 abaixo, ato cobrado não pode ficar sem teto por
 * uma dependência externa fora do ar.
 */
const TETO_DE_ASSINATURAS = { max: 20, windowMs: 5 * 60_000, kind: "write" } as const;

/**
 * O portão do ato cobrado, para UM médico.
 *
 * Devolvido como thunk porque quem o chama é a orquestração, uma linha acima
 * da única chamada que gasta crédito — e não a entrada da action.
 */
function portaoDeAssinatura(userId: string): () => Promise<boolean> {
  return () => rateLimit(`signature:sign:${userId}`, TETO_DE_ASSINATURAS);
}

/**
 * A FRANQUIA ESGOTADA NO INSTANTE DO ATO COBRADO (INV-1, conserto do S1 do gate
 * `verificar-seguranca:full` do sprint 5).
 *
 * `DomainError` de propósito: a mensagem é a frase de PRODUTO que nasce em
 * `@repo/contracts` (teto de plano manda AMPLIAR; teto global NÃO vende
 * upgrade) e `friendlySignatureError` a entrega verbatim ao médico — esse é o
 * contrato da classe. Não é exportada: quem decide a recusa é o portão abaixo,
 * e o painel continua decidindo pela `mensagem` de `podeAssinar(lote)`.
 */
class SignatureQuotaExceededError extends DomainError {
  constructor(mensagem: string) {
    super("signature.franquia_esgotada", mensagem);
  }
}

/**
 * O portão COMPLETO do ato cobrado: rate limit (4.2) E franquia (5.1), na mesma
 * guarda que a orquestração invoca uma linha acima da chamada que cobra.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 POR QUE A FRANQUIA É REAVALIADA AQUI (S1 do gate de segurança, decisão do
 * dono em 30/08/2026)
 *
 * `podeAssinar(lote)` no painel é UX — server action invocável por qualquer
 * cliente autenticado. Um médico que chame `signDocument` direto, com o teto
 * tomado, era cobrado assim mesmo: a INV-1 ("nenhuma assinatura é cobrada
 * acima do teto — nem do plano, nem do global") só valia para quem entrava
 * pela UI. Reavaliar `podeAssinar(1)` DENTRO do `antesDeCobrar` serializa a
 * contagem com o ato cobrado — e fecha, de quebra, a janela de concorrência
 * do disjuntor global (S3 do mesmo gate) para o tamanho de UM ato.
 *
 * ⚠️ COMPÕE com o rate limit, não o substitui (Q5: um é anti-abuso por minuto,
 * o outro é franquia por mês). E é POR ATO (`1`), não por lote: o painel já
 * recusou o lote que não cabe inteiro (INV-3); aqui é a última linha de
 * defesa, no menor delta possível.
 *
 * ⚠️ AS DUAS RECUSAS TÊM CLASSES DE FRASE DIFERENTES, e é por isso que a
 * franquia LANÇA em vez de devolver `false`: o `false` deste portão vira
 * `SignatureRateLimitedError` ("aguarde alguns minutos e assine de novo") na
 * orquestração — mentira para quem estourou o teto, porque repetir não muda o
 * teto. A recusa de franquia sobe com a frase de `@repo/contracts` que
 * `podeAssinar` já escolheu (plano → amplie; global → sem upgrade).
 */
function portaoDeCobranca(ctx: AppContext): () => Promise<boolean> {
  const rate = portaoDeAssinatura(ctx.userId);
  return async () => {
    if (!(await rate())) return false;
    const franquia = await podeAssinar(1);
    if (!franquia.ok) {
      /* O fallback nunca roda (`ok: false` sempre carrega mensagem — contrato
         de `decidirFranquiaDeAssinatura`); existe porque o tipo da fronteira a
         declara opcional, e a classe certa do fallback é a do teto de plano. */
      throw new SignatureQuotaExceededError(franquia.mensagem ?? mensagemDeTetoDoPlano(1, 0));
    }
    return true;
  };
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

/* ── As chaves dos artefatos do prontuário ────────────────────────────── */

/**
 * A chave do PDF DE ORIGEM — endereçada pelo TEXTO.
 *
 * O porquê longo (por que não `<entryId>.pdf`) está no ponto de uso, junto do
 * reaproveitamento. Aqui mora só o FORMATO, e ele mora num lugar só porque tem
 * um inverso logo abaixo: quem muda o formato tem de mudar os dois, e a trava
 * de ida-e-volta reprova quem mudar um só.
 */
function chaveDoPdfDoProntuario(
  tenantId: string,
  entryId: string,
  hashDoTexto: string,
): string {
  return `documents/${tenantId}/prontuario/${entryId}-${hashDoTexto}.pdf`;
}

/**
 * O INVERSO EXATO da chave acima — de volta ao hash do texto que aquele PDF
 * desenha. `null` quando a chave não é deste formato.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ISTO PRECISA EXISTIR (achado N7 / B474)
 *
 * Quando o médico corrige o texto depois de uma assinatura paga, a trilha do
 * órfão precisa dizer QUAL texto aquela assinatura atesta — e esse hash não
 * está mais em lugar nenhum do banco: a entry já guarda o texto novo, e a linha
 * de `SignatureAttempt` guarda o SHA dos BYTES do PDF, não o `contentHash` do
 * texto. O único lugar onde ele sobreviveu é a chave da execução anterior.
 *
 * ⚠️ O QUE ISSO CUSTA, declarado: a trilha passa a depender do FORMATO da
 * chave. É o preço, e a alternativa era pior — gravar `hashDoTexto` na linha de
 * tentativa exigiria uma terceira migration num sprint que já tem duas fora de
 * produção, e não alcançaria nenhuma linha já escrita. O custo está contido
 * porque construção e leitura são um PAR: um formato novo quebra a ida-e-volta
 * antes de quebrar a trilha.
 *
 * ⚠️ Chave em formato ANTIGO (`…/<entryId>.pdf`, anterior ao conserto do
 * N4-residual) devolve `null` — e `null` na trilha é honesto: significa *"não
 * dá para saber qual texto"*, que é a verdade. Adivinhar seria a B474.
 */
function hashDoTextoNaChaveDoPdf(
  chave: string,
  tenantId: string,
  entryId: string,
): string | null {
  const prefixo = `documents/${tenantId}/prontuario/${entryId}-`;
  const sufixo = ".pdf";
  if (!chave.startsWith(prefixo) || !chave.endsWith(sufixo)) return null;
  const hash = chave.slice(prefixo.length, chave.length - sufixo.length);
  /* Vazio não é hash, e `/` significaria que a chave tem outra estrutura. */
  return hash.length > 0 && !hash.includes("/") ? hash : null;
}

/**
 * A chave do PDF ASSINADO — endereçada pelo texto E pela ASSINATURA (B475/N8).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 A PROPRIEDADE: DUAS ASSINATURAS PAGAS DISTINTAS NUNCA ESCREVEM NA MESMA
 * CHAVE.
 *
 * Antes a chave era `<entryId>-<hashDoTexto>.pdf` — endereçada só pelo texto —,
 * e o comentário ao lado afirmava que o artefato pago ficava *"sem risco de ser
 * sobrescrito"*. Isso era verdade para versões DIFERENTES do texto e falso para
 * a MESMA versão assinada duas vezes: o gate mediu a segunda assinatura apagando
 * a primeira (`tx-1` → `tx-3`). O PDF assinado não se reescreve (invariante 6) e
 * não se apaga (invariante 4); uma chave que colide viola as duas de uma vez.
 *
 * ⚠️ `encodeURIComponent` e não uma sanitização qualquer: o `transaction_id` é
 * `type: string` livre no OpenAPI da Certillion (o exemplo é `"147169519"`, mas
 * o contrato não promete isso), e trocar caracteres por `_` é uma função NÃO
 * injetiva — dois identificadores distintos poderiam voltar a colidir, que é
 * exatamente o defeito que esta chave existe para fechar. A codificação é
 * bijetiva e, para a forma documentada, é a IDENTIDADE: a chave continua
 * legível.
 *
 * ⚠️ A retomada da MESMA assinatura reescreve a MESMA chave com os MESMOS
 * bytes, e isso é desejado: duas abas que retomam a mesma transação (o caso
 * `[C2]`) convergem para um artefato só. O que a chave separa são assinaturas
 * DISTINTAS, não gravações repetidas da mesma.
 */
function chaveDoProntuarioAssinado(
  tenantId: string,
  entryId: string,
  hashDoTexto: string,
  transactionId: string,
): string {
  return `signed/${tenantId}/prontuario/${entryId}-${hashDoTexto}-${encodeURIComponent(transactionId)}.pdf`;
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
   * ✅ DÍVIDA FECHADA EM 31/08/2026 (B10): `rateLimit` roda sobre Upstash
   * Redis — o freio agora vale entre instâncias, não só dentro de uma.
   *
   * `kind: "read"`/fail-open — decisão do DONO em 31/08/2026, sobre o
   * julgamento original (que era fail-closed; ver histórico do git).
   *
   * ⚠️ CONSEQUÊNCIA CONHECIDA E ACEITA: esta rota não gasta crédito de
   * assinatura, só inicia o handshake OAuth com o PSC — e o que este freio
   * protege é externo ao nosso controle: a cota de `/authorize` do PSC por
   * CPF (R7, ~80/min). Com fail-open, uma queda do Upstash deixa passar sem
   * teto durante a instabilidade, arriscando queimar a cota do PSC do lado
   * do médico (limite que o nosso suporte não zera). Risco aceito em troca
   * de não travar a conexão do certificado durante uma queda do Redis.
   */
  if (
    !(await rateLimit(`signature:auth:${ctx.userId}`, {
      max: 6,
      windowMs: 5 * 60_000,
      kind: "read",
    }))
  ) {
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
      antesDeCobrar: portaoDeCobranca(ctx),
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
    const podeApenasRetomar =
      (await repositorio.assinaturaPagaPendente(alvo, { escopo: "qualquer-conteudo" })) !==
      null;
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
   *   • `signatureId`/`tentativaId`/`sourceSha256` — QUAL assinatura paga é
   *     esta, para reconciliar contra a fatura do provedor;
   *   • `pdfKey`/`signedPdfKey` — onde estão os bytes atestados e, quando ela
   *     chegou a existir, os bytes assinados;
   *   • `motivo` — distingue as duas origens, que têm consequências diferentes.
   *
   * ═════════════════════════════════════════════════════════════════════════
   * ☠️ O QUE ESTAVA ERRADO AQUI, E POR QUE ERA PIOR QUE O SILÊNCIO (B474/N7)
   *
   * `textoAtestado` era `hashDoTexto` nas DUAS origens. Na
   * `texto_mudou_antes_de_pousar` isso é verdade — foi esta execução que
   * assinou, e ela assinou o texto que estava aqui. Na
   * `texto_mudou_antes_de_assinar`, que o código chama de *"o caminho MAIS
   * COMUM do órfão"*, é falso: quem pagou foi uma execução ANTERIOR, sobre o
   * texto ANTERIOR. Os dois lados da divergência saíam com o mesmo valor
   * (medido: `62eb1d41…` nos dois), e nenhum era o texto que a assinatura paga
   * cobre (`300e40c2…`). Uma trilha que responde errado é pior que uma trilha
   * ausente, porque parece resposta e ninguém volta a perguntar.
   *
   * ⛔ A PROPRIEDADE, e ela não fala de campo nenhum: *o `textoAtestado` é o
   * hash do texto que a assinatura PAGA realmente cobre, e os dois lados da
   * divergência são necessariamente diferentes*. Se saírem iguais, não houve
   * divergência — e a linha não é escrita, porque um registro que se contradiz
   * é a mesma doença com outra cara.
   *
   * ⚠️ A PERGUNTA VEM PRIMEIRO. Sem `assinaturaPagaPendente`, este registro
   * viraria ruído: reimprimir um PDF porque o texto mudou é rotina, e só é
   * órfão quando alguém pagou por aquela versão. Órfão de mentira na trilha
   * gasta a atenção que o órfão de verdade vai precisar.
   */
  type OrigemDoOrfao =
    | {
        /* A execução ANTERIOR pagou e morreu; esta vai reimprimir o texto novo.
           Nada aqui é de primeira mão — tudo é reconstruído. */
        motivo: "texto_mudou_antes_de_assinar";
        /* A chave do PDF daquela execução: o único lugar onde o hash do texto
           que ela atesta ainda existe, e onde estão os bytes que foram pagos. */
        pdfKeyAtestado: string;
      }
    | {
        /* Foi ESTA execução que assinou: sabemos tudo de primeira mão, e é o
           contraste que provou que a origem de cima era defeito, não desenho. */
        motivo: "texto_mudou_antes_de_pousar";
        textoAtestado: string;
        sourceSha256: string;
        signatureId: string;
        signedPdfKey: string;
      };

  /**
   * O que a assinatura da execução ANTERIOR atesta — reconstruído, e cada peça
   * com a sua fonte declarada.
   */
  const reconstruirOAtestado = async (pdfKeyAtestado: string) => {
    /* O hash do TEXTO sai da chave. Ver `hashDoTextoNaChaveDoPdf` para o que
       isso custa e por que a alternativa era pior. */
    const textoAtestado = hashDoTextoNaChaveDoPdf(pdfKeyAtestado, ctx.tenantId, entry.id);
    /*
     * 🔴 E o SHA dos BYTES sai dos próprios bytes — é ele que diz QUAL das
     * linhas pagas é esta, porque o unique da 4.1 é `(tenant, kind, targetId,
     * sourceSha256)`. Adivinhar pela linha "mais recente" nomearia o
     * `transactionId` de outro episódio, que é a B474 de novo por outro
     * caminho.
     *
     * ⚠️ Uma ida ao storage num caminho RARO e de erro. Se ela falhar, o que se
     * perde é o identificador — não a linha: os dois hashes, que são o coração
     * do registro, não dependem dela.
     */
    let sourceSha256: string | null = null;
    try {
      sourceSha256 = sha256Hex(await fetchObjectBytes(buildStorage(), pdfKeyAtestado));
    } catch {
      /* Sem os bytes não dá para dizer qual transação pagou por eles. Fica
         `null`, que é a verdade — nunca um palpite. */
    }
    return { textoAtestado, sourceSha256, pdfKey: pdfKeyAtestado, signedPdfKey: null };
  };

  const registrarAssinaturaOrfa = async (origem: OrigemDoOrfao): Promise<void> => {
    try {
      if (
        (await repositorio.assinaturaPagaPendente(alvo, {
          escopo: "qualquer-conteudo",
        })) === null
      ) {
        return;
      }
      const atestado =
        origem.motivo === "texto_mudou_antes_de_pousar"
          ? {
              textoAtestado: origem.textoAtestado,
              sourceSha256: origem.sourceSha256,
              pdfKey: entry.pdfKey,
              signedPdfKey: origem.signedPdfKey,
            }
          : await reconstruirOAtestado(origem.pdfKeyAtestado);

      /* ⛔ Pelo leitor do `clinical-access`, nunca por um `findFirst` novo — o
         guard do build reprova (invariante 3), e ele está certo: uma segunda
         porta para o mesmo dado é como a classe do B37 nasce. `contentHash` é
         METADADO, então `CLINICAL_ACCESS_METADATA_ONLY` basta e não pede papel
         nenhum para escrever a trilha. */
      const textoAgora =
        (
          await withTenant(ctx.tenantId, (tx) =>
            readEntry(tx, CLINICAL_ACCESS_METADATA_ONLY, { id: entry.id }),
          )
        )?.contentHash ?? null;

      if (atestado.textoAtestado !== null && atestado.textoAtestado === textoAgora) {
        /*
         * 🔴 OS DOIS LADOS SAÍRAM IGUAIS — então não houve divergência, e uma
         * linha dizendo "o texto mudou" com dois hashes idênticos seria a B474
         * escrita de novo. Não se escreve; o episódio vira log.
         *
         * ⚠️ E a assinatura paga NÃO se perde por isso: quem prova a cobrança é
         * a linha de `SignatureAttempt`, com o `transactionId`. Esta linha é a
         * NARRATIVA do episódio, não o registro financeiro dele.
         */
        log.assinatura.error("órfão sem divergência: os dois hashes são o mesmo", undefined, {
          entryId: entry.id,
          motivo: origem.motivo,
        });
        return;
      }

      /*
       * QUAL assinatura paga é esta — pela âncora dos BYTES, nunca pela ordem.
       *
       * ⚠️ DECLARADO, para ninguém "simplificar" isto achando que é o mesmo:
       * nenhum caso de teste distingue esta busca exata de uma busca larga
       * ("a paga mais recente deste artefato"), e a razão é estrutural — pelo
       * caminho do produto, a linha que cobre os bytes atestados é sempre
       * também a mais recentemente tocada, porque `entry.pdfKey` e o `abrir` da
       * tentativa andam juntos. As duas concordam em todo cenário alcançável
       * hoje, e por isso mutar uma na outra sobrevive à suíte.
       *
       * ⛔ A busca larga fica errada no dia em que essa coincidência quebrar, e
       * o custo é a B474 de novo: nomear na trilha o `transactionId` de OUTRO
       * episódio. O que ESTÁ guardado por caso é o irmão desta propriedade, que
       * é o que importa — *sem os bytes, nenhum identificador é inventado*.
       */
      const paga =
        atestado.sourceSha256 === null
          ? null
          : await repositorio.assinaturaPagaPendente(alvo, {
              escopo: "estes-bytes",
              sourceSha256: atestado.sourceSha256,
            });

      await withTenant(ctx.tenantId, (tx) =>
        tx.auditLog.create({
          data: {
            tenantId: ctx.tenantId,
            userId: ctx.userId,
            action: "prontuario.signature_orphaned",
            metadata: {
              entryId: entry.id,
              motivo: origem.motivo,
              provider: session.provider,
              textoAtestado: atestado.textoAtestado,
              textoAgora,
              pdfKey: atestado.pdfKey,
              signedPdfKey: atestado.signedPdfKey,
              /* ⚠️ `sourceSha256` e não `contentHash`: ao lado de dois hashes de
                 TEXTO, um terceiro campo chamado `contentHash` nomeando o SHA
                 dos BYTES é a confusão que produziu a B474. O nome diz o que é. */
              sourceSha256: atestado.sourceSha256,
              /* O identificador do provedor — o mesmo `transactionId` da linha
                 de `SignatureAttempt`, com o nome que o resto da trilha usa. */
              signatureId: paga?.transactionId ?? null,
              tentativaId: paga?.id ?? null,
              statusDaTentativa: paga?.status ?? null,
            },
          },
        }),
      );
      log.assinatura.error("assinatura paga sem registro na entry", undefined, {
        entryId: entry.id,
        motivo: origem.motivo,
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
    const pdfKeyDoTexto = chaveDoPdfDoProntuario(ctx.tenantId, entry.id, hashDoTexto);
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
      if (entry.pdfKey) {
        await registrarAssinaturaOrfa({
          motivo: "texto_mudou_antes_de_assinar",
          pdfKeyAtestado: entry.pdfKey,
        });
      }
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
        antesDeCobrar: portaoDeCobranca(ctx),
        /* O passo cobrado voltou — ver a declaração da variável. */
        aoCobrar: podePousarAPartirDeAgora,
      }),
      /* A nossa espera acabou, a operação não — mesma consequência. */
      podePousarAPartirDeAgora,
    );

    /* Endereçada pelo texto E pela ASSINATURA — o porquê está em
       `chaveDoProntuarioAssinado`. Endereçá-la só pelo texto (como era até o
       achado N8) fazia duas assinaturas pagas do MESMO texto colidirem, e a
       segunda apagava a primeira. */
    const signedKey = chaveDoProntuarioAssinado(
      ctx.tenantId,
      entry.id,
      hashDoTexto,
      signatureId,
    );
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
       *     pelo texto que ele atesta E pela assinatura que o produziu, então
       *     ele não se confunde com a assinatura da versão corrente nem com
       *     outra assinatura da MESMA versão (conserto do N8: até 29/08/2026
       *     esta linha afirmava a segunda metade e ela era falsa);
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
      await registrarAssinaturaOrfa({
        motivo: "texto_mudou_antes_de_pousar",
        /* Esta execução assinou o texto que estava aqui quando o PDF foi
           gerado: `hashDoTexto` é, nesta origem, o texto ATESTADO de verdade. */
        textoAtestado: hashDoTexto,
        /* O SHA dos bytes assinados — a mesma âncora do `prontuario.signed`. */
        sourceSha256,
        signatureId,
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
