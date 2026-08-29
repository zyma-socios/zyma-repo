import "server-only";
import { createHash } from "node:crypto";
import { DomainError, type SignaturePort } from "@repo/core";
import type { SignatureCredential, SignatureProfile } from "@repo/contracts";
import { withTenant } from "@repo/db";

/**
 * `SignatureAttempt` — a linha que torna a retentativa SEGURA (D52, feature 4.1).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 O QUE ESTE MÓDULO IMPEDE
 *
 * A Certillion documenta que repetir requisição já processada gera cobrança
 * adicional, e o OpenAPI dela não expõe chave de idempotência nem webhook: a
 * proteção é 100% do integrador (lacuna L7). Antes disto, `assinarPdf`
 * encadeava upload → assinar → baixar sem persistir nada no meio — e falhar no
 * DOWNLOAD fazia a retentativa refazer a ASSINATURA, que já tinha sido paga.
 *
 * ⛔ Na Certillion **não existe sandbox**: toda assinatura é ICP-Brasil real e
 * cobrada (R2 do kit). O PDF assinado não se reescreve (invariante 6), não se
 * apaga (invariante 4) e não tem backfill (D56). Cobrança dobrada aqui não tem
 * volta por nenhum caminho.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A RETOMADA, EM UMA FRASE
 *
 * A tentativa é endereçada por `(tenant, alvo, SHA-256 do PDF)`. Cada passo
 * grava o identificador que produziu ANTES de o passo seguinte começar, e
 * retomar lê a linha e pula o que já tem identificador:
 *
 *   tem `transactionId` → **só baixa** (a assinatura já foi cobrada)
 *   tem `documentHash`  → **só assina** (o upload já subiu)
 *   não tem nada        → sobe de novo
 *
 * ⚠️ Conteúdo diferente é OUTRA tentativa, e deve ser: o `sourceSha256` muda,
 * o unique não colide, e é outro documento sendo assinado.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ONDE MORA A GARANTIA
 *
 * O unique `(tenantId, targetKind, targetId, sourceSha256)` está no BANCO, não
 * aqui. Duas requisições concorrentes pelo mesmo alvo colidem lá e a segunda lê
 * a linha existente — confiar num `findFirst` + `create` daqui seria a mesma
 * corrida que, sob READ COMMITTED, produziu o índice parcial da
 * `SignatureSession` na migration 20260826120000.
 */

/** O alvo assinável. `targetId` é polimórfico; `kind` diz de qual tabela é. */
export interface AlvoDeAssinatura {
  kind: "DOCUMENT" | "PRONTUARIO";
  id: string;
}

/** A linha, no que a retomada precisa dela. */
export interface TentativaDeAssinatura {
  id: string;
  documentHash: string | null;
  transactionId: string | null;
  status: string;
  /**
   * Última escrita na linha.
   *
   * ⚠️ É o que a retomada usa como instante da assinatura quando `transactionId`
   * já estava gravado — o modelo da SPEC não tem coluna para o instante da
   * assinatura, e **isto é uma APROXIMAÇÃO PARA CIMA**, não uma medição: se
   * houve erro de download entre a assinatura e a retomada, este carimbo é o do
   * erro. Registrado como `Q6`. Não escrever, em lugar nenhum, que é o instante
   * exato da assinatura.
   */
  updatedAt: Date;
}

/**
 * Onde a tentativa é persistida.
 *
 * Interface e não chamada direta ao Prisma porque a RETOMADA é a lógica sob
 * teste, e ela precisa ser exercitável sem banco. ⚠️ Isto NÃO substitui o teste
 * de banco: o unique e a policy só se provam contra o Postgres, e estão em
 * `packages/db/test/signature-attempt.rls.test.ts` — dublê de policy é a minha
 * crença sobre ela escrita duas vezes.
 */
export interface RepositorioDeTentativas {
  /**
   * Abre (ou reabre) a tentativa daquele `(alvo × conteúdo)`.
   *
   * 🔴 É um UPSERT pela chave única: chamar N vezes com o mesmo
   * `sourceSha256` devolve SEMPRE a mesma linha, e a contagem para o alvo
   * continua 1. É esta propriedade que faz a retentativa não cobrar de novo.
   */
  abrir(input: {
    alvo: AlvoDeAssinatura;
    userId: string;
    sourceSha256: string;
    profile: SignatureProfile;
    adapter: string;
  }): Promise<TentativaDeAssinatura>;

  registrarUpload(id: string, dados: { documentHash: string; bytesSent: number }): Promise<void>;
  /** Grava o `transactionId` — a prova de que a assinatura foi COBRADA. */
  registrarAssinatura(id: string, dados: { transactionId: string }): Promise<void>;
  registrarDownload(id: string, dados: { bytesReceived: number }): Promise<void>;
  /**
   * ⚠️ `manterAssinada` existe porque o download que falha NÃO desfaz a
   * assinatura: o crédito já foi gasto e a linha continua `ASSINADA`, com o
   * `transactionId` de pé, para a próxima tentativa só baixar. É o caso
   * alternativo *"a Certillion cobrou e a gravação no S3 falhou"*, e rebaixar o
   * status ali seria transformar dinheiro gasto em tentativa perdida.
   */
  registrarErro(
    id: string,
    dados: { errorCode: string; errorDetail: EnvelopeDeErro; manterAssinada: boolean },
  ): Promise<void>;
  /** Limpa o `documentHash` recusado (712/48 h) para refazer SÓ o upload. */
  esquecerUpload(id: string): Promise<void>;
}

/**
 * O ENVELOPE do erro — as quatro chaves que a SPEC autoriza em `errorDetail`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ ELE É CONSTRUÍDO, NUNCA COPIADO. E as quatro chaves são um TETO.
 *
 * `code` e `name` saem do NOSSO `DomainError`. `detail` e `http` são sempre
 * nulos hoje, e isso é decisão registrada — não esquecimento:
 *
 * A regra permanente do `AGENTS.md` proíbe embutir o corpo do erro do provedor
 * na mensagem **e no `cause`**, porque o corpo pode ecoar o payload enviado
 * (prontuário, fala do paciente, telefone) e o Sentry serializa a cadeia. O
 * adapter obedece: ele LOGA o envelope do fornecedor no servidor e **não o
 * entrega** a quem chama. Abrir um canal novo para trazê-lo até aqui — uma
 * propriedade no erro — reabriria exatamente a porta que a B373 e a B441
 * fecharam, por dentro.
 *
 * ⚠️ A consequência está declarada como `Q7`: a R13 pede o "JSON bruto" do
 * fornecedor e o que fica gravado é o NOSSO envelope. A conciliação é decisão
 * de produto, não de implementação.
 *
 * ☠️ E o que NUNCA entra, em nenhum ramo: `error.message` de erro que não é
 * `DomainError`. Ali cabe qualquer coisa — o `throw` do `buildSignature`
 * citando as envs da Certillion, um erro de conexão do Prisma com o host do
 * Neon, um `fetch failed`. Foi a PoC do achado A4 do gate de segurança que
 * mediu isso chegando ao navegador; gravá-lo no banco é a mesma fuga com outro
 * endereço.
 */
export interface EnvelopeDeErro {
  code: string | null;
  name: string | null;
  detail: string | null;
  http: number | null;
}

/** As quatro chaves, em ordem — a lista que a trava de AC-4.1.6 cobra. */
export const CHAVES_DO_ENVELOPE_DE_ERRO = ["code", "name", "detail", "http"] as const;

export function envelopeDoErro(error: unknown): EnvelopeDeErro {
  if (error instanceof DomainError) {
    return { code: error.code, name: error.name, detail: null, http: null };
  }
  /*
   * Erro que não é nosso não contribui com NADA além da constatação de que
   * não é nosso. Nem `name` (que num `Error` genérico é a palavra "Error" e
   * não informa), nem `message`.
   */
  return { code: null, name: null, detail: null, http: null };
}

/** O `errorCode` da linha — o código estável, nunca a frase. */
export function codigoDoErro(error: unknown): string {
  return error instanceof DomainError ? error.code : "erro_desconhecido";
}

/** SHA-256 em hex dos bytes que VÃO ser enviados. A âncora da idempotência. */
export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/* ── O repositório de verdade ─────────────────────────────────────────── */

/**
 * A implementação sobre o Prisma, escopada por tenant.
 *
 * ⚠️ Cada método abre a sua própria transação `withTenant`. É de propósito: os
 * passos são separados por chamadas de REDE ao fornecedor, que levam segundos —
 * segurar uma transação aberta por cima disso estouraria o teto de 5 s do
 * Prisma (a B379 já mediu esse modo de falha) e prenderia conexão do pool
 * enquanto se espera o PIN no celular do médico.
 */
export function repositorioDeTentativas(tenantId: string): RepositorioDeTentativas {
  return {
    async abrir({ alvo, userId, sourceSha256, profile, adapter }) {
      const linha = await withTenant(tenantId, (tx) =>
        tx.signatureAttempt.upsert({
          where: {
            tenantId_targetKind_targetId_sourceSha256: {
              tenantId,
              targetKind: alvo.kind,
              targetId: alvo.id,
              sourceSha256,
            },
          },
          /*
           * ⛔ O `update` NÃO toca `documentHash` nem `transactionId` — é
           * justamente o que a retomada vai ler. Reabrir a tentativa não pode
           * apagar a memória do que já foi pago.
           */
          update: { userId, profile, adapter },
          create: {
            tenantId,
            userId,
            targetKind: alvo.kind,
            targetId: alvo.id,
            sourceSha256,
            profile,
            adapter,
          },
          select: {
            id: true,
            documentHash: true,
            transactionId: true,
            status: true,
            updatedAt: true,
          },
        }),
      );
      return linha;
    },

    async registrarUpload(id, { documentHash, bytesSent }) {
      await withTenant(tenantId, (tx) =>
        tx.signatureAttempt.update({ where: { id }, data: { documentHash, bytesSent } }),
      );
    },

    async registrarAssinatura(id, { transactionId }) {
      await withTenant(tenantId, (tx) =>
        tx.signatureAttempt.update({
          where: { id },
          data: { transactionId, status: "ASSINADA", errorCode: null },
        }),
      );
    },

    async registrarDownload(id, { bytesReceived }) {
      await withTenant(tenantId, (tx) =>
        tx.signatureAttempt.update({
          where: { id },
          data: { status: "BAIXADA", bytesReceived, errorCode: null },
        }),
      );
    },

    async registrarErro(id, { errorCode, errorDetail, manterAssinada }) {
      await withTenant(tenantId, (tx) =>
        tx.signatureAttempt.update({
          where: { id },
          data: {
            errorCode,
            /* O `Prisma.InputJsonValue` exige assinatura de índice; a interface
               é fechada de propósito (é ela que a trava de AC-4.1.6 lê). O
               espalhamento converte sem afrouxar o tipo de quem CONSTRÓI. */
            errorDetail: { ...errorDetail },
            /* Ver o docblock de `registrarErro`: crédito gasto não vira
               tentativa perdida. */
            ...(manterAssinada ? {} : { status: "ERRO" }),
          },
        }),
      );
    },

    async esquecerUpload(id) {
      await withTenant(tenantId, (tx) =>
        tx.signatureAttempt.update({ where: { id }, data: { documentHash: null } }),
      );
    },
  };
}

/* ── A orquestração com retomada ──────────────────────────────────────── */

export interface AssinarComRetomadaInput {
  port: SignaturePort;
  repositorio: RepositorioDeTentativas;
  alvo: AlvoDeAssinatura;
  userId: string;
  pdf: Uint8Array;
  credential: SignatureCredential;
  profile: SignatureProfile;
  adapter: string;
  alias?: string;
  /**
   * O portão do ATO COBRADO — chamado IMEDIATAMENTE antes de `requestSignature`
   * e em nenhum outro lugar.
   *
   * 🔴 A posição é a regra, não um detalhe: o que se limita é a ASSINATURA
   * (o ato que gasta crédito do médico), não a requisição HTTP. Um lote de 4
   * artefatos faz 12 idas de rede e consome 4 unidades — se o portão estivesse
   * na entrada da action, o próprio produto dispararia a própria trava.
   *
   * ⚠️ E a RETOMADA não consome: linha que já tem `transactionId` nem chega
   * aqui, porque a assinatura dela já foi paga uma vez.
   *
   * Devolver `false` recusa antes de gastar.
   */
  antesDeCobrar?: () => boolean;
}

export interface AssinaturaConcluida {
  signedPdf: Uint8Array;
  signatureId: string;
  signedAt: Date;
  /** O hash do que foi EFETIVAMENTE assinado — vai para o AuditLog (AC-4.2.6). */
  sourceSha256: string;
  /** `true` quando a assinatura NÃO foi cobrada nesta chamada. */
  retomada: boolean;
}

/** Recusa do nosso lado, antes de gastar crédito. Frase escrita para o médico. */
export class SignatureRateLimitedError extends DomainError {
  constructor(message: string) {
    super("signature.rate_limited", message);
  }
}

/**
 * A assinatura estourou o `SIGNATURE_TIMEOUT_MS` do NOSSO lado.
 *
 * ☠️ CLASSE PRÓPRIA, e não `SignatureTimeoutError`. O erro do core é o código
 * **301 do fornecedor** — ele diz *"o médico não respondeu ao PIN"*, e a frase
 * dele manda **tentar de novo**, o que é correto ali: 301 não cobrou.
 *
 * 🔴 Aqui é o contrário e a diferença é dinheiro. Quando o nosso relógio
 * desiste, **não sabemos** se a assinatura aconteceu: a chamada pode estar em
 * voo, e o `transactionId` pode chegar a ser gravado depois de já termos
 * respondido. Mandar tentar de novo é o defeito da B432 com o preço da R2 — na
 * Certillion não existe sandbox, toda assinatura é real e cobrada.
 *
 * ⚠️ A classe da frase se decide pela CONSEQUÊNCIA DE REPETIR, nunca pelo verbo
 * (regra permanente): repetir aqui pode CRIAR assinatura, então a frase não
 * afirma falha e manda **conferir** — com a tela recarregando junto, porque
 * mandar conferir sem recarregar é conselho vazio.
 */
export class SignatureDeadlineError extends DomainError {
  constructor() {
    super(
      "signature.deadline",
      "A assinatura passou do tempo de espera e não confirmou. " +
        "Antes de assinar de novo, confira nesta tela se o prontuário já consta como assinado — " +
        "a assinatura pode ter sido concluída do lado do provedor.",
    );
  }
}

/**
 * Assina UM artefato, retomando do passo que já tem identificador gravado.
 *
 * ⚠️ Substitui o `assinarPdf` de `lib/signature.ts`, que encadeava os três
 * passos sem persistir nada no meio — a dívida que aquele docblock nomeava e
 * datava para morrer aqui.
 *
 * @throws O erro de domínio do adapter, DEPOIS de gravar o envelope na linha.
 */
export async function assinarComRetomada(
  input: AssinarComRetomadaInput,
): Promise<AssinaturaConcluida> {
  const sourceSha256 = sha256Hex(input.pdf);
  const tentativa = await input.repositorio.abrir({
    alvo: input.alvo,
    userId: input.userId,
    sourceSha256,
    profile: input.profile,
    adapter: input.adapter,
  });

  /* Depois deste ponto, a assinatura pode já ter sido cobrada — e o `catch`
     precisa saber disso para não rebaixar o status da linha. */
  let cobrada = tentativa.transactionId !== null;
  const marcarCobrada = () => {
    cobrada = true;
  };

  try {
    let documentHash = tentativa.documentHash;
    /* De onde veio o hash decide o significado de um 712 — ver `tentarAssinar`. */
    let hashVeioDaLinha = documentHash !== null;
    let transactionId = tentativa.transactionId;
    let signedAt = tentativa.updatedAt;

    if (!transactionId) {
      /* ── Passo 4: upload ───────────────────────────────────────────── */
      if (!documentHash) {
        documentHash = await subir(input, tentativa.id);
        hashVeioDaLinha = false;
      }

      /* ── Passo 5: a assinatura. É AQUI QUE COBRA. ──────────────────── */
      let assinada = await tentarAssinar(
        input,
        tentativa.id,
        documentHash,
        hashVeioDaLinha,
        marcarCobrada,
      );
      if (assinada === "refazer-upload") {
        /*
         * Documento expirado no servidor deles (~48 h): o `documentHash`
         * guardado não vale mais. Limpa, refaz SÓ o upload e assina.
         * ⚠️ UMA vez, e o mecanismo que garante isso é o `false` abaixo —
         * sobre upload FRESCO um 712 é recusa do documento de verdade, e ela
         * sobe para quem chamou. Não é um laço com contador; é o próprio
         * significado do erro que muda.
         */
        documentHash = await subir(input, tentativa.id);
        assinada = await tentarAssinar(input, tentativa.id, documentHash, false, marcarCobrada);
        /* Inalcançável por construção — `hashVeioDaLinha` é `false` acima. */
        if (assinada === "refazer-upload") {
          throw new Error("retomada: refazer-upload sobre upload fresco");
        }
      }
      transactionId = assinada.transactionId;
      signedAt = assinada.signedAt;
    }

    /* ── Passo 6: download ───────────────────────────────────────────── */
    const { signedPdf } = await input.port.downloadDocument({ transactionId });
    await input.repositorio.registrarDownload(tentativa.id, {
      bytesReceived: signedPdf.byteLength,
    });

    return {
      signedPdf,
      signatureId: transactionId,
      signedAt,
      sourceSha256,
      retomada: tentativa.transactionId !== null,
    };
  } catch (error) {
    await input.repositorio
      .registrarErro(tentativa.id, {
        errorCode: codigoDoErro(error),
        errorDetail: envelopeDoErro(error),
        /* 🔴 Crédito gasto não vira tentativa perdida: com a assinatura já
           cobrada, a linha CONTINUA `ASSINADA` e a próxima tentativa só baixa. */
        manterAssinada: cobrada,
      })
      /* Falhar ao registrar o erro não pode substituir o erro original — quem
         chamou perderia a causa e ganharia uma falha de escrita. */
      .catch(() => undefined);
    throw error;
  }
}

async function subir(
  input: AssinarComRetomadaInput,
  tentativaId: string,
): Promise<string> {
  const { documentHash } = await input.port.uploadDocument({
    pdf: input.pdf,
    alias: input.alias,
  });
  /* 🔴 Persistido ANTES de o passo seguinte começar. É o que faz a retomada
     existir: sem esta escrita, uma falha na assinatura obrigaria a subir de
     novo — e o upload não cobra, mas o documento expira em ~48 h e a memória
     dele é a única coisa que evita a viagem. */
  await input.repositorio.registrarUpload(tentativaId, {
    documentHash,
    bytesSent: input.pdf.byteLength,
  });
  return documentHash;
}

async function tentarAssinar(
  input: AssinarComRetomadaInput,
  tentativaId: string,
  documentHash: string,
  hashVeioDaLinha: boolean,
  marcarCobrada: () => void,
): Promise<{ transactionId: string; signedAt: Date } | "refazer-upload"> {
  /*
   * 🔴 O PORTÃO DO ATO COBRADO, e o lugar dele é a regra. Uma linha acima da
   * única chamada que gasta crédito do médico, e em nenhum outro ponto do
   * fluxo — nem na entrada da action (onde contaria requisição HTTP, não
   * assinatura), nem depois (onde já não adiantaria).
   */
  if (input.antesDeCobrar && !input.antesDeCobrar()) {
    throw new SignatureRateLimitedError(
      "Muitas assinaturas seguidas. Aguarde alguns minutos e assine de novo — " +
        "o limite existe para uma sessão roubada não queimar sua franquia.",
    );
  }

  let resultado;
  try {
    resultado = await input.port.requestSignature({
      credential: input.credential,
      documentHash,
      profile: input.profile,
      alias: input.alias,
    });
  } catch (error) {
    /*
     * ⚠️ Recusa do DOCUMENTO sobre um hash que veio da LINHA (e não deste run)
     * é o caso do documento expirado no servidor deles, ~48 h. Não cobrou:
     * 711/712/713 acontecem antes de assinar. Limpa a memória do upload e
     * devolve o sinal para refazer só ele.
     *
     * ⛔ Sobre hash FRESCO o mesmo erro é recusa de verdade e sobe — é o que
     * mantém a 4.3 com um caso "segue o lote" que significa alguma coisa.
     */
    if (
      hashVeioDaLinha &&
      error instanceof DomainError &&
      error.code === "signature.document_rejected"
    ) {
      await input.repositorio.esquecerUpload(tentativaId);
      return "refazer-upload";
    }
    throw error;
  }

  /* 🔴 A PARTIR DAQUI A ASSINATURA FOI COBRADA. A gravação do `transactionId`
     vem imediatamente, antes de qualquer outra coisa. */
  marcarCobrada();
  await input.repositorio.registrarAssinatura(tentativaId, {
    transactionId: resultado.transactionId,
  });
  return { transactionId: resultado.transactionId, signedAt: resultado.signedAt };
}
