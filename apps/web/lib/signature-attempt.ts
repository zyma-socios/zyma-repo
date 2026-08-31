import "server-only";
import { createHash } from "node:crypto";
import { DomainError, SignatureInFlightError, type SignaturePort } from "@repo/core";
import type { SignatureCredential, SignatureProfile } from "@repo/contracts";
import { withTenant } from "@repo/db";
import { log } from "@/lib/observability";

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
 * ⚠️ ONDE MORA A GARANTIA — e ela são DUAS coisas, não uma
 *
 * O unique `(tenantId, targetKind, targetId, sourceSha256)` está no BANCO, não
 * aqui, e é ele que dá à tentativa um endereço estável: um (alvo × conteúdo)
 * tem UMA linha, e é dela que a retomada lê o que já foi pago. Confiar num
 * `findFirst` + `create` daqui seria a mesma corrida que, sob READ COMMITTED,
 * produziu o índice parcial da `SignatureSession` na migration 20260826120000.
 *
 * ⛔ **O UNIQUE SOZINHO NÃO IMPEDE A SEGUNDA COBRANÇA, e este docblock já disse
 * que impedia.** Ele barra a segunda LINHA. Duas requisições SIMULTÂNEAS fazem
 * `upsert` na mesma chave — upsert não colide, ele atualiza —, as duas leem
 * `transactionId` nulo no mesmo instante e as duas seguem para o passo cobrado.
 * Medido contra o Postgres em 29/08/2026: **1 linha, 2 assinaturas reais**
 * (achado F2 do gate `testar-sistema:falhas`, S1 do `verificar-seguranca:full`).
 *
 * ✅ Quem fecha a corrida é `signingStartedAt` — a **trava do ato cobrado**,
 * tomada em `assinarComRetomada` e portanto herdada por TODO chamador, atual ou
 * futuro. A retentativa SEQUENCIAL continua sendo fechada pelo `transactionId`.
 * São defeitos diferentes com consertos diferentes, e é por isso que existem os
 * dois.
 */

/**
 * O TETO DA TRAVA DO ATO COBRADO — quanto tempo um carimbo vale.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ NÃO É O `SIGNATURE_TIMEOUT_MS`, e igualá-los reabriria a F2
 *
 * O `SIGNATURE_TIMEOUT_MS` (120 s) é quanto o NOSSO lado espera antes de
 * desistir de uma assinatura. Este número é outra coisa: quanto tempo um
 * carimbo abandonado bloqueia o artefato. A assimetria decide o valor:
 *
 *   curto demais → o carimbo vence com a assinatura AINDA EM VOO, outra aba o
 *                  rouba e cobra de novo. É a F2 de volta, com um atraso.
 *   longo demais → um artefato cujo processo morreu fica inassinável por mais
 *                  tempo. Custo: cliques e espera.
 *
 * Um lado custa assinatura ICP-Brasil real e irreversível; o outro custa
 * paciência. Por isso o número é **generoso**, e não apertado.
 *
 * ⚠️ E ele quase nunca é usado: o processo VIVO libera a trava no `finally`. A
 * expiração só entra em cena quando o processo morreu sem liberar (deploy,
 * lambda derrubada) — é rede de segurança, não caminho normal.
 *
 * ⛔ Não escrever, em lugar nenhum, que 10 min foi MEDIDO. Não foi: é a mesma
 * situação do `SIGNATURE_TIMEOUT_MS` (D78, certificado de teste em voo). O que
 * está medido é a RELAÇÃO — ele tem de ser maior que o deadline do nosso lado,
 * e há trava afirmando isso.
 */
export const TRAVA_DO_ATO_COBRADO_MS = 10 * 60_000;

/** O alvo assinável. `targetId` é polimórfico; `kind` diz de qual tabela é. */
export interface AlvoDeAssinatura {
  kind: "DOCUMENT" | "PRONTUARIO";
  id: string;
}

/**
 * A linha PAGA que ainda não pousou — os IDENTIFICADORES, nunca só a existência.
 *
 * ☠️ Ela nasceu porque `temAssinaturaPagaPendente` devolvia um booleano e a
 * trilha do órfão, que é o único registro de uma assinatura ICP-Brasil paga que
 * não vale para o prontuário, não tinha de onde tirar o `transactionId` (B474).
 * Perguntar "existe?" e escrever a resposta sem poder nomeá-la produz um
 * registro que PARECE resposta.
 */
export interface AssinaturaPagaPendente {
  /** A linha de `SignatureAttempt`. */
  id: string;
  /** A prova da cobrança — o identificador opaco do provedor. */
  transactionId: string;
  /** O SHA-256 dos bytes que foram pagos. A âncora de tudo. */
  sourceSha256: string;
  status: string;
}

/**
 * QUAL assinatura paga se procura — e o escopo se DECLARA.
 *
 * ☠️ União discriminada e não um filtro opcional, pela regra permanente do
 * `AGENTS.md`: `{ sourceSha256?: string }` degrada em silêncio para "qualquer
 * uma" quando o valor vem vazio, e aqui "qualquer uma" significa nomear na
 * trilha um `transactionId` que pode ser de OUTRO episódio. Um identificador
 * adivinhado é pior que ausente — é exatamente a doença da B474.
 *
 *   `qualquer-conteudo` → *"existe alguma paga pendente para este artefato?"*.
 *     É a pergunta da RETOMADA (achado N4): ela decide se a execução nova pode
 *     passar pela trava da entry. ⚠️ Com várias, a linha devolvida é a mais
 *     recente — use para DECIDIR, nunca para IDENTIFICAR.
 *   `estes-bytes` → *"qual paga cobre ESTES bytes?"*. Exata: o unique
 *     `(tenant, kind, targetId, sourceSha256)` garante no máximo uma.
 */
export type BuscaDeAssinaturaPaga =
  | { escopo: "qualquer-conteudo" }
  | { escopo: "estes-bytes"; sourceSha256: string };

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

  /**
   * EXISTE ASSINATURA JÁ PAGA ESPERANDO PARA POUSAR SOBRE ESTE ALVO?
   *
   * ═════════════════════════════════════════════════════════════════════════
   * 🔴 PARA QUE ISTO EXISTE (achado N4, e é o outro lado do conserto)
   *
   * A trava da ENTRY recusa uma segunda assinatura para impedir uma segunda
   * COBRANÇA. Quando já existe `transactionId` gravado, essa razão não existe
   * mais: a execução nova só pode RETOMAR, e retomar não cobra — a mesma regra
   * que `assinarComRetomada` já aplica à trava do ato cobrado (*"a retomada
   * pura não disputa a trava"*).
   *
   * Sem esta pergunta, manter a entry travada depois da cobrança (que é o
   * conserto do N4) tornaria o próprio caminho de recuperação inalcançável por
   * 10 minutos — o produto disparando a própria trava, que é o que o AC-4.2.9
   * proíbe em tantas palavras, e o AC-4.2.7 mediria "não cobrou porque nem
   * chegou lá".
   *
   * ⚠️ Pergunta pelo ALVO e não por `(alvo × conteúdo)`: quem chama ainda não
   * tem os bytes do PDF, e a pergunta é sobre o artefato.
   *
   * ⛔ Não afirma que a assinatura POUSOU — para isso quem responde é a entry
   * (`signedPdfKey`), lida antes disto na action.
   *
   * ⚠️ DEVOLVE A LINHA, e não um booleano (conserto da B474): quem escreve a
   * trilha do órfão precisa NOMEAR a assinatura paga, e não só saber que ela
   * existe. Quem só decide compara com `null`.
   */
  assinaturaPagaPendente(
    alvo: AlvoDeAssinatura,
    busca: BuscaDeAssinaturaPaga,
  ): Promise<AssinaturaPagaPendente | null>;

  /**
   * TOMA a trava do ato cobrado — atômico, num `UPDATE` condicional.
   *
   * ☠️ **Nunca "ler e depois escrever".** Ler o carimbo, decidir que está livre
   * e então gravar são três momentos, e sob READ COMMITTED cabem duas
   * requisições inteiras entre o primeiro e o terceiro: as duas leem livre, as
   * duas gravam, as duas cobram. É exatamente o defeito que esta trava fecha.
   *
   * ⚠️ O predicado admite DOIS estados livres — carimbo nulo, ou carimbo
   * vencido (`<= limite`). Sem o segundo, um processo que morresse no meio
   * deixaria o artefato inassinável para sempre, sem nada nos logs.
   *
   * @returns O carimbo TOMADO — é ele que o destrave vai exigir de volta —, ou
   *   `null` quando outra execução está com a trava.
   */
  tomarTravaDaCobranca(
    id: string,
    dados: { agora: Date; limite: Date },
  ): Promise<Date | null>;

  /**
   * LIBERA a trava — e só a PRÓPRIA.
   *
   * ⛔ A cláusula `signingStartedAt = carimbo` é o conserto do achado F3: um
   * destrave incondicional apaga o carimbo de QUEM SUBSTITUIU o processo lento.
   * A sequência que o produz é toda ela normal — A carimba, A demora além do
   * teto, B rouba a trava legitimamente, A termina e limpa o campo — e o
   * resultado é a trava de B evaporando com a assinatura dele em voo.
   */
  liberarTravaDaCobranca(id: string, dados: { carimbo: Date }): Promise<void>;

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
    dados: {
      errorCode: string;
      errorDetail: EnvelopeDeErro;
      manterAssinada: boolean;
      /**
       * 🔴 A PROVA DA COBRANÇA, GRAVADA PELO CAMINHO DO ERRO — conserto do
       * achado F4.
       *
       * A escrita canônica do `transactionId` é `registrarAssinatura`, e ela é
       * a primeira coisa que acontece depois de o provedor cobrar. **Quando ela
       * falha, o identificador não sobrevive em lugar nenhum**: a linha fica
       * com `transactionId` nulo e `errorCode: "erro_desconhecido"`, e a
       * retentativa assina de novo. Medido em 29/08/2026 —
       * `cobrou=1 · transactionId_na_linha=null · [S3-RETRY] assinar=1`.
       *
       * Preenchido, este campo faz o caminho do erro ser uma SEGUNDA tentativa
       * de persistir a prova, por uma chamada independente. Quem o recebe grava
       * o identificador E o status `ASSINADA` — a linha volta a ser o que a 4.1
       * promete: "tem `transactionId` → a próxima só baixa".
       *
       * ⚠️ Não é garantia total, e a residual está declarada no `catch` de
       * `assinarComRetomada`: se o banco estiver fora do ar, esta escrita também
       * falha. O que sobra então é o log — e a impossibilidade de a retentativa
       * cobrar, porque ela também não conseguiria abrir a linha.
       */
      transactionId?: string | null;
    },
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

    async assinaturaPagaPendente(alvo, busca) {
      const linha = await withTenant(tenantId, (tx) =>
        tx.signatureAttempt.findFirst({
          where: {
            tenantId,
            targetKind: alvo.kind,
            targetId: alvo.id,
            /* `transactionId` gravado É a prova de que o crédito foi gasto —
               a mesma coluna que faz `assinarComRetomada` pular o passo caro. */
            transactionId: { not: null },
            /* ⚠️ O espalhamento condicional é CONSEQUÊNCIA de uma escolha que o
               chamador já declarou na união, nunca um filtro que possa vir
               vazio por descuido — é o que separa isto do "filtro opcional
               falha aberto" do `AGENTS.md`. */
            ...(busca.escopo === "estes-bytes"
              ? { sourceSha256: busca.sourceSha256 }
              : {}),
          },
          /* Ordem EXPLÍCITA: sem ela, "a linha paga" de um alvo com mais de uma
             seria a que o Postgres devolvesse primeiro — e um `transactionId`
             arbitrário na trilha é a B474 outra vez, por outro caminho. */
          orderBy: { updatedAt: "desc" },
          select: { id: true, transactionId: true, sourceSha256: true, status: true },
        }),
      );
      /* O `not: null` do `where` não estreita o tipo; o `tsc` continua vendo
         `string | null`. Estreitar aqui é de graça e evita um `as`. */
      if (linha === null || linha.transactionId === null) return null;
      return {
        id: linha.id,
        transactionId: linha.transactionId,
        sourceSha256: linha.sourceSha256,
        status: linha.status,
      };
    },

    async tomarTravaDaCobranca(id, { agora, limite }) {
      const { count } = await withTenant(tenantId, (tx) =>
        tx.signatureAttempt.updateMany({
          where: {
            id,
            OR: [{ signingStartedAt: null }, { signingStartedAt: { lte: limite } }],
          },
          data: { signingStartedAt: agora },
        }),
      );
      return count === 1 ? agora : null;
    },

    async liberarTravaDaCobranca(id, { carimbo }) {
      await withTenant(tenantId, (tx) =>
        tx.signatureAttempt.updateMany({
          /* CONDICIONAL AO DONO (F3). `updateMany` e não `update` de propósito:
             não encontrar a linha é o desfecho ESPERADO quando a trava já foi
             roubada, e `update` lançaria por isso. */
          where: { id, signingStartedAt: carimbo },
          data: { signingStartedAt: null },
        }),
      );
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

    async registrarErro(id, { errorCode, errorDetail, manterAssinada, transactionId }) {
      await withTenant(tenantId, (tx) =>
        tx.signatureAttempt.update({
          where: { id },
          data: {
            errorCode,
            /* O `Prisma.InputJsonValue` exige assinatura de índice; a interface
               é fechada de propósito (é ela que a trava de AC-4.1.6 lê). O
               espalhamento converte sem afrouxar o tipo de quem CONSTRÓI. */
            errorDetail: { ...errorDetail },
            /* 🔴 A SEGUNDA TENTATIVA DE PERSISTIR A PROVA (F4). Com o
               identificador em mãos, a linha volta ao estado que a 4.1 promete
               — e o status vai junto, porque `transactionId` sem `ASSINADA`
               seria uma linha que se contradiz. */
            ...(transactionId
              ? { transactionId, status: "ASSINADA" }
              : /* Ver o docblock de `registrarErro`: crédito gasto não vira
                   tentativa perdida. */
                manterAssinada
                ? {}
                : { status: "ERRO" }),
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
   * Devolver `false` recusa antes de gastar (a recusa sobe como rate limit).
   *
   * 🔴 ASSÍNCRONO desde o conserto do S1 (gate `verificar-seguranca:full` do
   * sprint 5): o portão passou a ser o AND de duas guardas — o rate limit
   * (anti-abuso, 4.2) E a franquia da 5.1 (`podeAssinar(1)`, INV-1), reavaliada
   * NO SERVIDOR no instante do ato cobrado. A segunda guarda LANÇA o próprio
   * erro de domínio em vez de devolver `false`, porque a frase da recusa é
   * outra classe (amplie o plano / teto da credencial — repetir não muda o
   * teto) e o `false` daqui vira "aguarde alguns minutos", que seria mentira.
   */
  antesDeCobrar?: () => boolean | Promise<boolean>;
  /**
   * O FATO SOBE: uma assinatura PAGA passou a existir para este artefato.
   *
   * ═════════════════════════════════════════════════════════════════════════
   * 🔴 PARA QUE ISTO EXISTE (achado N4) — E POR QUE É A TERCEIRA VOLTA
   *
   * Quem tem uma trava de ARTEFATO ao lado (a da `ProntuarioEntry`) precisa
   * saber se pode soltá-la, e a pergunta certa é *"o passo cobrado já
   * voltou?"*. Ela foi respondida errado duas vezes, cada uma mirando a FORMA
   * do defeito anterior em vez da propriedade:
   *
   *   1ª — o `finally` da action destravava **incondicionalmente**. Com a
   *        assinatura em voo, o médico corrigia o texto e ela pousava sobre
   *        uma versão que não existe mais (N2).
   *   2ª — passou a destravar pela **classe do erro**, por uma lista de dois
   *        códigos. Lista de códigos é partição de um conjunto ABERTO: o
   *        `catch` da action recebe as 20 classes do `@repo/core`, e QUALQUER
   *        exceção depois de `requestSignature` voltar deixa uma assinatura
   *        paga que ainda pode pousar — nenhuma delas na lista (N4).
   *
   * A propriedade nunca foi *"que erro foi?"*. É *"a cobrança já voltou?"*, e
   * esta execução é a única que sabe a resposta — `EstadoDaCobranca.cobrada`.
   * Em vez de o chamador deduzir o fato por um proxy dele, o fato sobe.
   *
   * ⚠️ DOIS instantes tornam isto verdade, não um: a linha que JÁ tinha
   * `transactionId` nasce cobrada (retomada pura, paga numa execução
   * anterior), e `tentarAssinar` cobra no meio do caminho. Quem garante que os
   * dois avisam é o `set cobrada` de `criarEstadoDaCobranca` — não duas
   * chamadas escritas à mão, que é como o próximo call-site nasceria mudo.
   *
   * ⛔ Chamado UMA vez por execução, no instante em que o fato vira verdade —
   * e ele NUNCA volta atrás: uma assinatura paga não deixa de existir porque a
   * nossa chamada terminou mal.
   */
  aoCobrar?: () => void;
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
 * A ASSINATURA FOI COBRADA E A PROVA NÃO FICOU EM LUGAR NENHUM.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 O ESTADO MAIS CARO DO SISTEMA, e ele precisa de nome próprio
 *
 * `requestSignature` retornou — logo o crédito do médico foi gasto e existe uma
 * assinatura ICP-Brasil real do outro lado. Nem a escrita canônica do
 * `transactionId` nem a segunda tentativa, pelo caminho do erro, conseguiram
 * gravá-lo. A linha não sabe que cobrou.
 *
 * ⛔ **A frase NÃO manda tentar de novo**, e a regra que decide isso é
 * permanente: *a classe da frase de erro se decide pela CONSEQUÊNCIA DE
 * REPETIR*. Aqui repetir pode CRIAR uma segunda assinatura — e na Certillion
 * não existe sandbox (R2), o PDF assinado não se reescreve (invariante 6), não
 * se apaga (invariante 4) e não tem backfill (D56).
 *
 * ⚠️ O `transactionId` é registrado no log do servidor antes de esta exceção
 * subir. É o único fio para reconciliar contra a fatura, e ele não é PHI: é um
 * identificador opaco do provedor.
 */
export class SignatureProofLostError extends DomainError {
  constructor() {
    super(
      "signature.prova_perdida",
      "A assinatura foi concluída pelo provedor, mas não conseguimos registrar a confirmação. " +
        "Não assine de novo: confira nesta tela se o item já consta como assinado e, " +
        "se não constar, fale com o suporte da Zyma informando o horário desta tentativa.",
    );
  }
}

/**
 * ⚰️ AQUI MORAVAM `CODIGOS_COM_ASSINATURA_QUE_PODE_POUSAR` E
 * `assinaturaAindaPodePousar` — removidos em 29/08/2026 pelo achado 🔴 N4.
 *
 * Eles decidiam se a trava da entry podia ser solta perguntando *"que erro
 * foi?"* a uma lista de dois códigos. A pergunta certa é *"o passo cobrado já
 * voltou?"*, e a resposta já existia tipada logo abaixo (`EstadoDaCobranca`).
 *
 * ⛔ NÃO RESSUSCITE A LISTA, nem acrescentando códigos a ela: uma lista de
 * códigos é a partição de um conjunto ABERTO, e o conjunto aqui é o de todo
 * erro que o caminho inteiro pode lançar depois da cobrança — 20 classes só no
 * `@repo/core`, mais os erros crus. Quem decide agora é o FATO, que sobe por
 * `AssinarComRetomadaInput.aoCobrar` e é lido em `signProntuario`.
 */

/**
 * O que a execução ATUAL sabe sobre a cobrança — mutável de propósito.
 *
 * ⚠️ É um objeto e não três variáveis soltas porque `tentarAssinar` precisa
 * ESCREVER nele, e três callbacks para três campos fariam a ordem entre eles
 * virar contrato implícito. Aqui a ordem está no corpo de quem escreve.
 */
interface EstadoDaCobranca {
  /** A assinatura já foi paga — nesta execução ou numa anterior. */
  cobrada: boolean;
  /** O identificador que o provedor devolveu NESTA execução. */
  transactionId: string | null;
  /** O identificador está persistido na linha. */
  provaGravada: boolean;
}

/**
 * O estado da cobrança que AVISA quando `cobrada` vira verdade.
 *
 * ☠️ O `set` existe para que o aviso não dependa de quem escreve (achado N4).
 * Hoje há dois pontos que tornam `cobrada` verdadeiro — a retomada pura, na
 * abertura, e `tentarAssinar`, depois de `requestSignature` voltar — e o
 * terceiro que alguém acrescentar amanhã não vai lembrar de chamar o aviso à
 * mão. Com o `set`, ele avisa sem saber que avisa; sem ele, o call-site novo
 * nasce mudo e a trava da entry volta a soltar sobre assinatura paga.
 *
 * ⚠️ Avisa UMA vez e só na subida (`false → true`). Uma assinatura paga não
 * deixa de existir porque a nossa execução terminou mal.
 */
function criarEstadoDaCobranca(
  jaCobrada: boolean,
  aoCobrar: (() => void) | undefined,
): EstadoDaCobranca {
  let cobrada = false;
  const estado: EstadoDaCobranca = {
    get cobrada() {
      return cobrada;
    },
    set cobrada(valor: boolean) {
      const subiu = valor && !cobrada;
      cobrada = valor;
      if (subiu) aoCobrar?.();
    },
    transactionId: null,
    provaGravada: jaCobrada,
  };
  estado.cobrada = jaCobrada;
  return estado;
}

/**
 * Assina UM artefato, retomando do passo que já tem identificador gravado.
 *
 * ⚠️ Substitui o `assinarPdf` de `lib/signature.ts`, que encadeava os três
 * passos sem persistir nada no meio — a dívida que aquele docblock nomeava e
 * datava para morrer aqui.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 A TRAVA DA CONCORRÊNCIA MORA AQUI DENTRO, E O LUGAR É A REGRA
 *
 * Ela não está em `signDocument` nem em `signProntuario`: está no ponto por
 * onde TODA assinatura passa. A diferença é de CLASSE, não de estilo — o
 * defeito medido (F2) era `signDocument` sem trava enquanto `signProntuario`
 * tinha a sua, e consertar o call-site deixaria o próximo chamador nascer
 * livre exatamente como este nasceu. Com a trava aqui, `signDocument` ficou
 * protegido **sem ser tocado**, e é esse o teste de que o conserto é de classe
 * (regra permanente, lastro B433/B434/B435).
 *
 * ⚠️ E ela NÃO substitui a trava da corrida do prontuário
 * (`ProntuarioEntry.signingStartedAt`): aquela protege outro sujeito — a ENTRY,
 * cuja EDIÇÃO precisa ser recusada enquanto o PDF está em voo. Esta protege a
 * TENTATIVA, cujo passo COBRADO precisa acontecer uma vez só. Sujeitos
 * diferentes, invariantes diferentes; as duas ficam.
 *
 * @throws {SignatureInFlightError} Quando outra execução está com a trava —
 *   antes de tocar a linha, para não sobrescrever o estado de quem a tem.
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

  /*
   * 🔴 A TRAVA DO ATO COBRADO — tomada ANTES do `try`, de propósito.
   *
   * Dentro do `try`, uma recusa cairia no `catch` e escreveria `errorCode` e
   * `errorDetail` na linha que a OUTRA execução está usando neste segundo —
   * carimbando de erro uma tentativa que está indo bem. A recusa é sobre nós,
   * não sobre ela: sai daqui sem tocar em nada.
   *
   * ⚠️ A RETOMADA PURA NÃO DISPUTA A TRAVA. Linha que já tem `transactionId` só
   * precisa baixar, e baixar não cobra — exigir a trava aqui faria a retentativa
   * de um download falhar por causa de um carimbo abandonado, que é o oposto do
   * que a 4.1 existe para garantir.
   */
  let carimboDaTrava: Date | null = null;
  if (tentativa.transactionId === null) {
    const agora = new Date();
    carimboDaTrava = await input.repositorio.tomarTravaDaCobranca(tentativa.id, {
      agora,
      limite: new Date(agora.getTime() - TRAVA_DO_ATO_COBRADO_MS),
    });
    if (carimboDaTrava === null) throw new SignatureInFlightError();
  }

  /* Depois deste ponto, a assinatura pode já ter sido cobrada — e DOIS
     interessados precisam saber disso: o `catch`, para não rebaixar o status da
     linha, e QUEM CHAMOU (`aoCobrar`), que tem uma trava de artefato para
     decidir soltar ou não. O segundo é o conserto do N4. */
  const estado = criarEstadoDaCobranca(tentativa.transactionId !== null, input.aoCobrar);
  /*
   * 🔴 Fica `true` só no ramo em que a cobrança aconteceu E a prova dela não
   * ficou em lugar nenhum. É o único caso em que a trava NÃO é liberada: um
   * carimbo de pé é a última coisa que segura uma segunda cobrança sobre uma
   * assinatura que já existe. A residual está escrita no `catch`.
   */
  let provaPerdida = false;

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
        estado,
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
        assinada = await tentarAssinar(input, tentativa.id, documentHash, false, estado);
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
    /*
     * 🔴 A PROVA DA COBRANÇA ESTÁ FUGINDO (achado F4).
     *
     * O provedor cobrou (`estado.cobrada` com um `transactionId` desta
     * execução) e a escrita canônica dele não aconteceu. Sem esse
     * identificador, a linha fica indistinguível de qualquer outro erro e a
     * retentativa **assina de novo** — medido: `cobrou=1 ·
     * transactionId_na_linha=null · errorCode=erro_desconhecido · [S3-RETRY]
     * assinar=1`.
     */
    const provaEmFuga =
      estado.cobrada && estado.transactionId !== null && !estado.provaGravada;

    if (provaEmFuga) {
      /* Antes de qualquer outra coisa, o identificador vai para o log — é o
         único fio para reconciliar contra a fatura se todas as escritas
         falharem. ⛔ Nada de paciente aqui: id opaco do provedor, alvo e
         tentativa. */
      log.assinatura.error(
        "cobrou e a confirmação não foi gravada: reconciliar pelo transactionId",
        error,
        {
          transactionId: estado.transactionId,
          tentativaId: tentativa.id,
          targetKind: input.alvo.kind,
          targetId: input.alvo.id,
        },
      );
    }

    let provaSalvaNaSegunda = false;
    await input.repositorio
      .registrarErro(tentativa.id, {
        /* ⚠️ Código PRÓPRIO quando a cobrança aconteceu sem confirmação: o
           evento mais caro do sistema não pode se chamar `erro_desconhecido`
           como qualquer outro. É o que torna a linha reconciliável. */
        errorCode: provaEmFuga ? "signature.confirmacao_nao_gravada" : codigoDoErro(error),
        errorDetail: envelopeDoErro(error),
        /* 🔴 Crédito gasto não vira tentativa perdida: com a assinatura já
           cobrada, a linha CONTINUA `ASSINADA` e a próxima tentativa só baixa. */
        manterAssinada: estado.cobrada,
        /* A SEGUNDA tentativa de persistir a prova, por uma chamada
           independente da que falhou. */
        transactionId: provaEmFuga ? estado.transactionId : null,
      })
      .then(() => {
        provaSalvaNaSegunda = true;
      })
      /* Falhar ao registrar o erro não pode substituir o erro original — quem
         chamou perderia a causa e ganharia uma falha de escrita. */
      .catch(() => undefined);

    if (provaEmFuga && !provaSalvaNaSegunda) {
      /*
       * ⚠️ A RESIDUAL, declarada em vez de escondida: com o banco fora do ar
       * não há onde gravar, e o `transactionId` só existe no log. O que impede
       * a segunda cobrança neste estado NÃO é uma trava nossa — é que a
       * retentativa também não conseguiria abrir a linha. Quando o banco
       * voltar, o carimbo da trava (que este ramo deliberadamente NÃO libera)
       * segura o artefato até vencer.
       *
       * ⛔ O erro cru do banco não sobe: ele levaria o médico à frase genérica
       * de "tente de novo", que é a classe ERRADA — repetir aqui pode criar
       * uma segunda assinatura.
       */
      provaPerdida = true;
      throw new SignatureProofLostError();
    }
    throw error;
  } finally {
    /*
     * 🔴 DESTRAVE CONDICIONAL AO DONO (achado F3, aplicado a esta trava desde
     * o nascimento). Se o nosso carimbo já foi roubado por quem nos
     * substituiu, `liberarTravaDaCobranca` não encontra nada e não mexe na
     * trava alheia.
     *
     * ⛔ E não libera quando a cobrança aconteceu sem prova: ali o carimbo é a
     * única coisa que separa o artefato de uma segunda assinatura real.
     */
    if (carimboDaTrava && !provaPerdida) {
      await input.repositorio
        .liberarTravaDaCobranca(tentativa.id, { carimbo: carimboDaTrava })
        /* Falhar ao destravar não pode substituir o erro que estava subindo. */
        .catch(() => undefined);
    }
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
  estado: EstadoDaCobranca,
): Promise<{ transactionId: string; signedAt: Date } | "refazer-upload"> {
  /*
   * 🔴 O PORTÃO DO ATO COBRADO, e o lugar dele é a regra. Uma linha acima da
   * única chamada que gasta crédito do médico, e em nenhum outro ponto do
   * fluxo — nem na entrada da action (onde contaria requisição HTTP, não
   * assinatura), nem depois (onde já não adiantaria).
   *
   * ⚠️ `await` porque o portão consulta o banco (a franquia da 5.1, INV-1) —
   * é a serialização "contagem colada ao ato cobrado" que fecha o S1. Um
   * portão que lança (a recusa de franquia) sobe daqui como qualquer erro
   * pré-cobrança: `estado.cobrada` continua falso e a linha vira `ERRO`.
   */
  if (input.antesDeCobrar && !(await input.antesDeCobrar())) {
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
     vem imediatamente, antes de qualquer outra coisa — e o identificador fica
     no `estado` ANTES da escrita, para o `catch` poder salvá-lo se ela falhar
     (F4: sem isto, o `tx-…` que o provedor cobrou existe só nesta variável e
     morre com a exceção). */
  estado.cobrada = true;
  estado.transactionId = resultado.transactionId;
  await input.repositorio.registrarAssinatura(tentativaId, {
    transactionId: resultado.transactionId,
  });
  estado.provaGravada = true;
  return { transactionId: resultado.transactionId, signedAt: resultado.signedAt };
}
