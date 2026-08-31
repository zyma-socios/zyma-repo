// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SignaturePort } from "@repo/core";
import {
  MODULOS_COM_ERRO_DE_ASSINATURA,
  varrerClassesDeErro,
} from "@/test/helpers/classes-de-erro";

/**
 * A ORQUESTRAÇÃO DA ASSINATURA, LIDA NA ACTION — feature 4.2 da
 * `SPEC-ICP-CERTILLION`.
 *
 * Carrega AC-4.2.2, AC-4.2.3, AC-4.2.4, AC-4.2.6, AC-4.2.7, AC-4.2.8 e
 * AC-4.2.9.
 *
 * 🔴 **B424 — CONFIRA POR ARQUIVO**: a tag `@spec` (com o número do criterion) não tem namespace e
 * colide com outras SPECs. As deste arquivo são todas da `SPEC-ICP-CERTILLION`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A SUPERFÍCIE É A ACTION EXPORTADA, E ISSO É A REGRA — NÃO UMA PREFERÊNCIA
 *
 * A `superficie_de_teste` da 4.2 diz, palavra por palavra: *"As actions
 * exportadas `signDocument` e `signProntuario`. Toda asserção observa nessa
 * fronteira, com o port da Certillion dublê — **nunca nas funções internas de
 * orquestração**."*
 *
 * A razão é a regra permanente do `AGENTS.md`: *a trava vai onde a DECISÃO é
 * tomada, nunca no consumidor* — e a decisão de travar a entry, de destravar no
 * `finally`, de consultar o portão do ato cobrado e de carimbar o AuditLog é da
 * ACTION. Provar `tomarTravaDaAssinatura` em isolado deixaria quem a CHAMA
 * livre para não a chamar, e a sabotagem que APAGA a chamada sobreviveria.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O DUBLÊ DO BANCO HONRA O `select` — E É ISSO QUE FAZ A PROJEÇÃO PESAR
 *
 * `prontuarioEntry.findUnique` devolve **apenas as chaves pedidas**. Sem isso,
 * a bancada entregaria `signingStartedAt` mesmo que o campo saísse da projeção
 * `CLINICAL_ACCESS_METADATA_ONLY` — e o item 3 do caso positivo da 4.2 (*"sem
 * isso a trava não enxerga nada"*) viraria um caso que passa por construção.
 * Com o `select` honrado, tirar o campo da projeção deixa a trava CEGA e os
 * casos daqui ficam VERMELHOS, que é o comportamento correto de uma trava.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O `rateLimit` É O REAL, NÃO UM DUBLÊ
 *
 * Desde 31/08/2026 (B10) ele roda sobre Upstash Redis em produção — mas esta
 * suíte não configura `UPSTASH_REDIS_REST_URL`/`TOKEN`, então cai no MESMO
 * fallback local em `Map` de módulo que sempre existiu (ver docblock de
 * `lib/rate-limit.ts`). `vi.resetModules()` em cada bancada dá um `Map` novo
 * — é o que torna o AC-4.2.9 mensurável sem inventar um contador paralelo, e
 * é também o que garante que um caso não envenene o seguinte.
 */

const TENANT = "org_1";
const MEDICO = "user_1";
const ENTRY = "entry_1";
const DOC = "doc_1";

/** O PDF que a bancada devolve do storage. É dele que sai o `sourceSha256`. */
const BYTES_DO_PDF = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55, 10, 1, 2, 3]);

/** O prefixo da URL presigned da bancada — o resto dela É a chave do objeto. */
const URL_DO_STORAGE = "https://storage.exemplo/";

/**
 * Os bytes que o PDF do prontuário tem PARA UM TEXTO — a única propriedade do
 * renderizador de que esta bancada depende.
 *
 * ⚠️ Não imita o layout de nada: só preserva o que importa aqui, que é
 * *textos diferentes produzem PDFs diferentes*. Quem prova que o renderizador
 * de verdade tem essa propriedade (e que o texto clínico realmente entra no
 * PDF) é `pdf-assinado-carrega-o-prontuario.test.ts`, pela action.
 */
const bytesDoPdfDoTexto = (contentHash: string | null): Uint8Array =>
  /* ☠️ O hash INTEIRO, nunca um prefixo dele. Até 29/08/2026 isto cortava em 12
     bytes, e a fixture fazia dois textos DIFERENTES produzirem o MESMO PDF —
     `hash-do-texto-0` e `hash-do-texto-1` colidiam nos 12 primeiros caracteres.
     Uma bancada em que textos distintos têm bytes iguais afirma exatamente o
     contrário da propriedade que este arquivo existe para medir, e ela mordeu:
     os casos do teto liam 1 cobrança onde esperavam 20. O renderizador de
     verdade desenha o `contentHash` completo no rodapé. */
  new Uint8Array([...BYTES_DO_PDF, ...Buffer.from(String(contentHash))]);

/**
 * ☠️ HONRA O `select` — e é isto que faz a projeção clínica PESAR.
 *
 * Um dublê que devolvesse a linha inteira entregaria `signingStartedAt` mesmo
 * que o campo saísse de `CLINICAL_ACCESS_METADATA_ONLY`, e o item 3 do caso
 * positivo da 4.2 (*"sem isso a trava não enxerga nada"*) viraria um caso que
 * passa por construção. Com a projeção honrada, tirar o campo de lá deixa a
 * trava cega e estes casos ficam VERMELHOS.
 */
function projetar(
  linha: Record<string, unknown>,
  select?: Record<string, boolean>,
): Record<string, unknown> {
  if (!select) return { ...linha };
  const saida: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(select)) if (v) saida[k] = linha[k];
  return saida;
}

/* ═══════════════════════════ O MUNDO ═══════════════════════════ */

interface Chamada {
  passo: "subir" | "assinar" | "baixar";
  /** O perfil ICP que a action mandou ao provedor. Só no passo que assina. */
  profile?: string;
}

interface Mundo {
  entry: {
    id: string;
    tenantId: string;
    draftId: string;
    approvedBy: string;
    signedAt: Date;
    /* `String?` no schema, e é assim aqui de propósito: entry anterior ao
       Épico 30 não tem hash, e é ela que o bloco de recusa protege. */
    contentHash: string | null;
    pdfKey: string | null;
    signedPdfKey: string | null;
    signatureId: string | null;
    icpSignedAt: Date | null;
    signingStartedAt: Date | null;
    content: Record<string, unknown>;
  };
  tentativas: Map<string, Record<string, unknown>>;
  audits: { action: string; metadata: Record<string, unknown> }[];
  chamadas: Chamada[];
  /**
   * ☠️ O STORAGE É UM MAPA DE VERDADE, ENDEREÇADO PELA CHAVE — e isso é a
   * diferença entre medir o endereçamento e afirmá-lo.
   *
   * Até 29/08/2026 o dublê descartava os bytes e a leitura devolvia sempre
   * `mundo.bytesDoPdf`, fosse qual fosse a chave pedida. Um storage que ignora
   * a chave é função pura do que se quer provar: com ele, *duas assinaturas
   * escrevem na mesma chave* e *duas assinaturas escrevem em chaves diferentes*
   * produzem exatamente o mesmo mundo, e o achado `Q03` do gate de
   * discriminação (a chave do PDF assinado voltar a ser endereçada pelo `id`)
   * passa verde por construção.
   */
  objetos: Map<string, Uint8Array>;
  /** TODA gravação, em ordem — é o que torna a SOBRESCRITA visível. */
  gravacoes: string[];
  /** Só as chamadas ao passo que CUSTA DINHEIRO. */
  cobrancas: () => number;
  /**
   * Os bytes do último PDF que o renderizador produziu.
   *
   * ☠️ LEIA, NÃO ESCREVA — e a distinção é a diferença entre medir o teto e
   * medir a bancada. `sourceSha256` é o hash destes bytes, e repetir a
   * assinatura com os mesmos bytes reaproveita a linha da 4.1 e **não cobra**,
   * que é o comportamento certo. Para exercer o teto é preciso um ATO COBRADO
   * por volta — ou seja, conteúdo diferente.
   *
   * ⚠️ E "conteúdo diferente" se produz mudando o **texto**
   * (`mundo.entry.contentHash`), nunca este campo. Enquanto o storage da
   * bancada ignorava a chave, escrever aqui funcionava por acidente: a leitura
   * devolvia estes bytes fosse qual fosse a chave pedida. Com o storage
   * endereçado de verdade, quem decide os bytes é o caminho do produto — o
   * texto muda, a chave muda, o PDF é regerado. Escrever aqui hoje não muda
   * nada, e é assim que tem de ser: a bancada não tem uma porta lateral para o
   * que o provedor recebe.
   */
  bytesDoPdf: Uint8Array;
  /**
   * O tipo do documento que a bancada devolve.
   *
   * ⚠️ Mutável porque `kind` é uma DIMENSÃO do domínio, não um detalhe da
   * fixture: ele decide o rótulo (coberto) e o PERFIL ICP que chega ao provedor
   * — e a segunda estava descoberta (M47/M48 do gate de discriminação).
   */
  documentKind: "RECEITA" | "ATESTADO" | "PEDIDO_EXAME";
  /**
   * ⚠️ MUTÁVEIS, e não só parâmetros de construção. O erro lançado aqui é
   * comparado por `instanceof` DENTRO da action, e `vi.resetModules()` produz
   * DUAS cópias de cada classe: um erro construído antes da bancada cai no ramo
   * default e o caso reprova código correto. É um furo declarado do repositório
   * e ele já mordeu aqui — a primeira versão destes casos falhou exatamente
   * assim. Com o hook mutável, o teste constrói o erro a partir do `nucleo` que
   * a PRÓPRIA bancada importou.
   */
  aoAssinar?: (n: number) => void | Promise<void>;
  aoBaixar?: (n: number) => void | Promise<void>;
  /**
   * 🔴 A NOSSA GRAVAÇÃO — o único ponto de falha DEPOIS de `assinarComRetomada`.
   *
   * ☠️ Ele não existia, e a ausência era um buraco de trava medido (achado
   * `P14` do gate `testar-sistema:discriminacao`, 4ª rodada): o comentário da
   * action chama de *"o contrato"* a ordem entre gravar e soltar a trava, e
   * **nenhum caso fazia a gravação falhar**. `aoAssinar`/`aoBaixar` injetam erro
   * DENTRO de `assinarComRetomada`; este injeta DEPOIS, que é a janela em que
   * existe assinatura paga sem registro na entry.
   */
  aoGravar?: (chave: string) => void | Promise<void>;
}

interface OpcoesDoPort {
  /** O que `requestSignature` faz. Sem isso, sucesso. */
  aoAssinar?: (n: number) => void | Promise<void>;
  aoBaixar?: (n: number) => void | Promise<void>;
  /** O que `putObject` faz — a NOSSA gravação, depois da cobrança. */
  aoGravar?: (chave: string) => void | Promise<void>;
  /**
   * Encurta o `SIGNATURE_TIMEOUT_MS` — o deadline do NOSSO lado.
   *
   * ☠️ COMPRIME O RELÓGIO, NÃO A RELAÇÃO. Em produção o deadline (120 s) é
   * MUITO menor que o teto das travas (10 min), e é dessa distância que nasce o
   * N2. Aqui ele vira alguns milissegundos e o teto continua o de produção — a
   * ordem entre os dois números é a mesma, só a escala muda. Esperar 120 s de
   * verdade seria medir o `setTimeout` do Node, não o comportamento.
   *
   * ⛔ Só `comDeadline` lê esta constante depois do conserto do N2: a trava da
   * EDIÇÃO passou a usar `TRAVA_DA_EDICAO_MS`. Encurtar aqui não mexe em teto
   * de trava nenhum — se mexesse, o caso mediria a própria bancada.
   */
  deadlineMs?: number;
  /** O `kind` do documento que a bancada devolve. */
  documentKind?: "RECEITA" | "ATESTADO" | "PEDIDO_EXAME";
  /**
   * Substitui o mapa `SIGNATURE_PROFILE_BY_KIND` do `@repo/contracts`.
   *
   * ☠️ POR QUE ISTO PRECISA EXISTIR, e a razão é o próprio defeito: hoje os
   * QUATRO artefatos mapeiam para `AD_RB` (a D51 — é o único perfil que a
   * Certillion precificou). Com todos os valores IGUAIS, trocar
   * `SIGNATURE_PROFILE_BY_KIND[kind]` por `SIGNATURE_PROFILE_BY_KIND.PRONTUARIO`
   * é IDENTIDADE, e nenhuma asserção sobre o VALOR pode discordar — foi assim
   * que as mutações M47/M48 sobreviveram a 51 rodadas do gate.
   *
   * ✅ A saída é a regra da fixture, a mesma da B402: **escolha um valor em que
   * o certo e o errado sejam DIFERENTES**. Com um mapa injetivo, assinar uma
   * RECEITA com o perfil do PRONTUÁRIO fica visível na hora.
   *
   * ⚠️ Isto não afirma nada sobre QUAIS perfis o produto usa — essa é outra
   * pergunta, e ela mora em `packages/contracts/src/signature.test.ts`. O que
   * se afirma aqui é a LIGAÇÃO: o perfil que chega ao provedor é o do artefato
   * que está sendo assinado.
   */
  perfilPorKind?: Record<string, string>;
  /**
   * Os `transaction_id` que o provedor devolve, em ordem de cobrança.
   *
   * ☠️ EXISTE PORQUE O IDENTIFICADOR DA ASSINATURA É UMA DIMENSÃO DO DOMÍNIO,
   * não um detalhe da fixture. O OpenAPI da Certillion declara `transaction_id`
   * como `type: string` livre (o exemplo é `"147169519"`); a chave do PDF
   * assinado passou a carregá-lo, e uma fixture com um formato só provaria a
   * propriedade num ponto do domínio — a regra permanente do `AGENTS.md`.
   *
   * Sem isto, o dublê devolve `tx-<n>`, como sempre.
   */
  transacoes?: readonly string[];
}

async function bancada(opts: OpcoesDoPort = {}) {
  vi.resetModules();

  const mundo: Mundo = {
    entry: {
      id: ENTRY,
      tenantId: TENANT,
      draftId: "draft_1",
      approvedBy: MEDICO,
      /* ☠️ RELATIVO, NUNCA ABSOLUTO — esta fixture já foi uma bomba-relógio.
         `editEntryWithinWindow` compara este instante com o relógio numa janela
         de 30 min. Cravado em `new Date("2026-08-29T11:50:00.000Z")`, o arquivo
         passou a manhã inteira verde e virou 5 vermelhos às 12:20Z — para todo
         mundo, em qualquer máquina, permanentemente. Dois dos casos mortos
         carregavam as tags dos criteria 4.2.2 e 4.2.3, e um deles era a âncora
         anti-vácuo do arquivo: o teste que prova que os outros medem alguma
         coisa morreu junto, então o arquivo rodava sem âncora e ninguém via.
         ⚠️ As tags acima estão escritas SEM o prefixo de propósito: o
         `check-spec-tags` (lint da raiz) casa a grafia em qualquer linha, e um
         comentário que as citasse por extenso reprovaria o lint — foi o que
         aconteceu entre 4135e18 e este commit.
         ⚠️ Nenhuma trava pega isso: o `check-fuso` procura aritmética de fuso à
         mão, não instante absoluto confrontado com `new Date()`. */
      signedAt: new Date(Date.now() - 60_000),
      contentHash: "hash-do-json-do-prontuario",
      /* ⚠️ `null`, e não uma chave escrita à mão: desde o conserto do
         N4-residual a chave do PDF carrega o `contentHash` do texto, e uma
         chave literal aqui seria a fixture repetindo o formato da produção — a
         primeira a envelhecer quando ele mudar. `null` é o estado real de uma
         entry que nunca foi assinada, e é a própria action que estampa a chave
         certa no primeiro render. */
      pdfKey: null,
      signedPdfKey: null,
      signatureId: null,
      icpSignedAt: null,
      signingStartedAt: null,
      content: { queixaPrincipal: "dor" },
    },
    tentativas: new Map(),
    audits: [],
    chamadas: [],
    /* O PDF de origem do DOCUMENTO já existe no storage — ele é gerado na
       emissão (sprint 3), e a assinatura só busca os bytes prontos. */
    objetos: new Map([["documents/org_1/pac_1/doc_1.pdf", BYTES_DO_PDF]]),
    gravacoes: [],
    cobrancas: () => mundo.chamadas.filter((c) => c.passo === "assinar").length,
    bytesDoPdf: BYTES_DO_PDF,
    documentKind: opts.documentKind ?? "RECEITA",
    aoAssinar: opts.aoAssinar,
    aoBaixar: opts.aoBaixar,
    aoGravar: opts.aoGravar,
  };

  /* ── O port dublê ────────────────────────────────────────────────── */
  const port: SignaturePort = {
    createAuthLink: async () => ({ url: "" }),
    completeAuth: async () => ({ credential: {} as never }),
    async uploadDocument() {
      mundo.chamadas.push({ passo: "subir" });
      return { documentHash: "dh-1" };
    },
    async requestSignature(req) {
      /* 🔴 O `profile` é GRAVADO, e não descartado: ele é a única consequência
         de `kind` que chega ao provedor, e era a dimensão descoberta. */
      mundo.chamadas.push({ passo: "assinar", profile: req.profile });
      await mundo.aoAssinar?.(mundo.cobrancas());
      const n = mundo.cobrancas();
      return {
        transactionId: opts.transacoes?.[n - 1] ?? `tx-${n}`,
        signedAt: new Date(),
      };
    },
    async downloadDocument(req) {
      mundo.chamadas.push({ passo: "baixar" });
      await mundo.aoBaixar?.(mundo.chamadas.filter((c) => c.passo === "baixar").length);
      /*
       * ☠️ OS BYTES ASSINADOS CARREGAM A TRANSAÇÃO QUE OS PRODUZIU — e isso não
       * é enfeite: é o que torna uma SOBRESCRITA visível. Com bytes constantes,
       * a segunda assinatura apagando a primeira produz um storage idêntico ao
       * de duas assinaturas convivendo, e nenhuma asserção sobre conteúdo pode
       * discordar (achado `Q03`). O PDF assinado de verdade também é específico
       * da assinatura: dois `transaction_id` nunca devolvem os mesmos bytes.
       */
      return {
        signedPdf: new Uint8Array([37, 80, 68, 70, ...Buffer.from(req.transactionId)]),
      };
    },
  };

  /* ── O banco ─────────────────────────────────────────────────────── */
  const chaveDaTentativa = (d: Record<string, unknown>) =>
    `${d.tenantId}|${d.targetKind}|${d.targetId}|${d.sourceSha256}`;

  /**
   * O `@updatedAt` da linha de tentativa, ESTRITAMENTE crescente.
   *
   * ⚠️ Relativo ao relógio do caso e nunca um instante de parede absoluto (a
   * bomba-relógio da B456), e monotônico de propósito: `new Date()` empata na
   * resolução de milissegundo, e empate faria "a mais recente" virar a ordem
   * de inserção do `Map` — a ordenação deixaria de ser mensurável.
   */
  let carimbos = 0;
  const proximoCarimbo = () => new Date(Date.now() - 60_000 + ++carimbos);

  const tx = {
    prontuarioEntry: {
      /*
       * ☠️ HONRA O `select`. É o que torna a projeção `CLINICAL_ACCESS_METADATA_ONLY`
       * load-bearing: tirar `signingStartedAt` de lá deixa a trava cega, e
       * estes casos ficam vermelhos.
       */
      findUnique: async ({ select }: { select?: Record<string, boolean> }) =>
        projetar(mundo.entry as unknown as Record<string, unknown>, select),
      /* `readEntry` entra por `findFirst` (recebe um `where`, não um id). Os
         dois existem aqui porque a projeção é a mesma e o caminho é o que
         muda. */
      findFirst: async ({ select }: { select?: Record<string, boolean> }) =>
        projetar(mundo.entry as unknown as Record<string, unknown>, select),
      update: async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(mundo.entry, data);
        return { ...mundo.entry };
      },
      /*
       * A trava da corrida é um `UPDATE` condicional, e o dublê aplica a
       * MESMA condição: livre = sem carimbo, ou carimbo <= limite. Um dublê que
       * gravasse sempre faria o caso "a segunda aba é recusada" passar por
       * construção.
       *
       * ☠️ E ELE PRECISA HONRAR AS **DUAS** CLÁUSULAS — o achado 🔵 do gate de
       * discriminação. Até 29/08/2026 este dublê ignorava `where.signingStartedAt`
       * (o destrave CONDICIONAL AO DONO, que É o conserto do F3): apagava o
       * carimbo de quem quer que fosse, exatamente como o código DEFEITUOSO.
       * Um dublê que reproduz o defeito não pode discordar dele — o irmão
       * abaixo, o de `signatureAttempt`, já a honrava, e a assimetria era o
       * sintoma.
       *
       * ☠️ E ELE PRECISA HONRAR O `contentHash` PELO MESMO MOTIVO (conserto do
       * N4-residual). A gravação do `icpSignedAt` passou a ser condicional ao
       * texto que a assinatura atesta; um dublê que ignorasse essa cláusula
       * gravaria sempre, e o caso *"a assinatura paga não pousa sobre um texto
       * que mudou"* passaria por CONSTRUÇÃO — a asserção estaria sobre o dublê,
       * não sobre o produto.
       */
      updateMany: async ({
        where,
        data,
      }: {
        where: {
          id: string;
          contentHash?: string;
          signingStartedAt?: Date;
          OR?: { signingStartedAt: null | { lte: Date } }[];
        };
        data: Record<string, unknown>;
      }) => {
        if (where.id !== mundo.entry.id) return { count: 0 };
        const atual = mundo.entry.signingStartedAt;
        if (where.OR) {
          const limite = where.OR.find((o) => o.signingStartedAt !== null)?.signingStartedAt as
            | { lte: Date }
            | undefined;
          const livre = atual === null || (!!limite && atual.getTime() <= limite.lte.getTime());
          if (!livre) return { count: 0 };
        }
        if (where.signingStartedAt !== undefined) {
          /* Destrave CONDICIONAL AO DONO (F3): carimbo alheio não é tocado. */
          if (atual === null || atual.getTime() !== where.signingStartedAt.getTime()) {
            return { count: 0 };
          }
        }
        /* A assinatura só pousa sobre o texto que ela atesta (N4-residual). */
        if (where.contentHash !== undefined && where.contentHash !== mundo.entry.contentHash) {
          return { count: 0 };
        }
        /* Aplica TODO o `data`, e não só o carimbo: o pouso do `icpSignedAt`
           entra por aqui desde o N4-residual, e um dublê que gravasse só um
           campo faria a entry nunca constar assinada. */
        Object.assign(mundo.entry, data);
        return { count: 1 };
      },
    },
    signatureAttempt: {
      /*
       * A contagem da FRANQUIA (5.1): desde o conserto do S1, o `antesDeCobrar`
       * das actions reavalia `podeAssinar(1)` no servidor, e a conferência do
       * tenant conta atos cobrados por aqui. O consumo do dublê é o de verdade
       * (linhas com `transactionId`) e fica LONGE de qualquer teto — fuga de
       * dev (sem Stripe) + hard cap default 200 — então o portão RODA sem
       * nunca barrar esta bancada, que mede outra coisa.
       */
      count: async () =>
        [...mundo.tentativas.values()].filter((l) => l.transactionId !== null).length,
      upsert: async ({
        create,
        update,
        select,
      }: {
        create: Record<string, unknown>;
        update: Record<string, unknown>;
        select: Record<string, boolean>;
      }) => {
        const chave = chaveDaTentativa(create);
        const existente = mundo.tentativas.get(chave);
        const linha =
          existente ??
          ({
            ...create,
            id: `att_${mundo.tentativas.size + 1}`,
            documentHash: null,
            transactionId: null,
            status: "INICIADA",
            updatedAt: proximoCarimbo(),
          } as Record<string, unknown>);
        Object.assign(linha, update, { updatedAt: proximoCarimbo() });
        mundo.tentativas.set(chave, linha);
        const saida: Record<string, unknown> = {};
        for (const k of Object.keys(select)) saida[k] = linha[k];
        return saida;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Record<string, unknown>;
      }) => {
        for (const l of mundo.tentativas.values()) {
          if (l.id === where.id) {
            /* `@updatedAt` do Prisma: toda escrita move o carimbo. Sem isto o
               `orderBy` da busca ordenaria empates e "a linha mais recente"
               seria a que o `Map` devolvesse primeiro — um dublê que não
               ordena não pode discordar de um código que não ordena. */
            Object.assign(l, data, { updatedAt: proximoCarimbo() });
            return { ...l };
          }
        }
        throw new Error(`tentativa ${where.id} não existe`);
      },
      /*
       * 🔴 *"Existe assinatura JÁ PAGA esperando para pousar sobre este alvo —
       * e QUAL é ela?"* — a pergunta que deixa a RETOMADA passar pela trava da
       * entry (conserto do N4) e que dá à trilha do órfão o identificador da
       * assinatura paga (conserto do N7/B474).
       *
       * ☠️ O dublê aplica o MESMO predicado do banco, e TODAS as cláusulas
       * pesam: um que ignorasse `transactionId: { not: null }` diria "sim" para
       * uma tentativa que nunca cobrou e abriria a porta que a trava fecha; um
       * que ignorasse `targetId` responderia sobre o artefato do vizinho; e um
       * que ignorasse `sourceSha256` devolveria a linha de OUTRO conteúdo — que
       * é exatamente o `transactionId` adivinhado que a B474 proíbe na trilha.
       *
       * ☠️ E ELE HONRA O `select`: devolver a linha inteira faria a projeção
       * deixar de pesar, e o código que lê `transactionId` continuaria
       * funcionando mesmo que o campo saísse da consulta.
       */
      findFirst: async ({
        where,
        orderBy,
        select,
      }: {
        where: {
          tenantId: string;
          targetKind: string;
          targetId: string;
          transactionId?: { not: null };
          sourceSha256?: string;
        };
        orderBy?: { updatedAt: "asc" | "desc" };
        select?: Record<string, boolean>;
      }) => {
        const candidatas = [...mundo.tentativas.values()].filter((l) => {
          if (l.tenantId !== where.tenantId) return false;
          if (l.targetKind !== where.targetKind) return false;
          if (l.targetId !== where.targetId) return false;
          if (where.transactionId !== undefined && l.transactionId === null) return false;
          if (where.sourceSha256 !== undefined && l.sourceSha256 !== where.sourceSha256) {
            return false;
          }
          return true;
        });
        if (orderBy?.updatedAt) {
          const sinal = orderBy.updatedAt === "desc" ? -1 : 1;
          candidatas.sort(
            (a, x) =>
              sinal *
              ((a.updatedAt as Date).getTime() - (x.updatedAt as Date).getTime()),
          );
        }
        const linha = candidatas[0];
        if (!linha) return null;
        const saida: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(select ?? { id: true })) {
          if (v) saida[k] = linha[k];
        }
        return saida;
      },
      /*
       * 🔴 A TRAVA DO ATO COBRADO — o mesmo `UPDATE` condicional da entry, na
       * linha da tentativa. O dublê aplica a MESMA condição (livre = sem
       * carimbo, ou carimbo <= limite) e a MESMA cláusula de dono no destrave:
       * um dublê que gravasse sempre faria "a segunda execução é recusada"
       * passar por construção, e um que nunca gravasse prenderia todo caso
       * feliz deste arquivo.
       */
      updateMany: async ({
        where,
        data,
      }: {
        where: {
          id: string;
          signingStartedAt?: Date;
          OR?: { signingStartedAt: null | { lte: Date } }[];
        };
        data: { signingStartedAt: Date | null };
      }) => {
        for (const l of mundo.tentativas.values()) {
          if (l.id !== where.id) continue;
          const atual = (l.signingStartedAt as Date | null | undefined) ?? null;
          if (where.OR) {
            const limite = where.OR.find((o) => o.signingStartedAt !== null)
              ?.signingStartedAt as { lte: Date } | undefined;
            const livre =
              atual === null || (!!limite && atual.getTime() <= limite.lte.getTime());
            if (!livre) return { count: 0 };
          }
          if (where.signingStartedAt !== undefined) {
            /* Destrave CONDICIONAL AO DONO: carimbo alheio não é tocado. */
            if (atual === null || atual.getTime() !== where.signingStartedAt.getTime()) {
              return { count: 0 };
            }
          }
          l.signingStartedAt = data.signingStartedAt;
          return { count: 1 };
        }
        return { count: 0 };
      },
    },
    signatureSession: {
      findFirst: async () => ({
        id: "sess_1",
        userId: MEDICO,
        provider: "BIRDID",
        status: "ATIVA",
        expiresAt: new Date(Date.now() + 3_600_000),
        credential: { accessToken: "tok", expiresAt: new Date().toISOString() },
      }),
      update: async () => ({}),
    },
    consultationSession: {
      findFirst: async () => ({ id: "enc_1", professionalId: MEDICO }),
    },
    prontuarioDraft: {
      findUnique: async ({ select }: { select?: Record<string, boolean> }) => {
        const linha: Record<string, unknown> = {
          id: "draft_1",
          tenantId: TENANT,
          appointmentId: "ap_1",
          state: "APROVADO",
          templateId: null,
          errorMessage: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        if (!select) return linha;
        const saida: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(select)) if (v) saida[k] = linha[k];
        return saida;
      },
    },
    appointment: { findUnique: async () => ({ patientId: "pac_1" }) },
    prontuarioTemplate: { findUnique: async () => null },
    patient: { findUnique: async () => ({ id: "pac_1", name: "Maria Silva" }) },
    document: {
      findUnique: async () => ({
        id: DOC,
        tenantId: TENANT,
        patientId: "pac_1",
        kind: mundo.documentKind,
        createdBy: MEDICO,
        pdfKey: "documents/org_1/pac_1/doc_1.pdf",
        signedPdfKey: null,
        signatureStatus: "NAO_ASSINADO",
        draftId: null,
      }),
      update: async () => ({}),
    },
    auditLog: {
      create: async ({ data }: { data: { action: string; metadata: Record<string, unknown> } }) => {
        mundo.audits.push({ action: data.action, metadata: data.metadata });
        return {};
      },
    },
  };

  vi.doMock("@repo/db", () => ({
    withTenant: async (_t: string, fn: (c: unknown) => unknown) => fn(tx),
    prisma: {
      user: { findUnique: async () => ({ name: "Dra. Ana", crm: "CRM/SP 1" }) },
      /* A view global da franquia (`signature_monthly_consumption`, S1):
         instalação sem consumo — o disjuntor fica folgado e o portão passa. */
      $queryRaw: async () => [{ assinaturas: 0n }],
    },
    Prisma: { DbNull: Symbol("DbNull") },
  }));

  vi.doMock("@/lib/app-context", () => ({
    requireAppContext: async () => ({
      tenantId: TENANT,
      userId: MEDICO,
      memberRole: "MEDICO",
      userName: "Dra. Ana",
      clinicName: "Clínica Zyma",
    }),
  }));

  const realSignature =
    await vi.importActual<typeof import("@/lib/signature")>("@/lib/signature");
  vi.doMock("@/lib/signature", () => ({
    ...realSignature,
    /* 🔴 O ÚNICO ponto substituído: o port. `signatureProviders` e
       `lerCredencialDaSessao` continuam vindo do módulo real, porque é deles
       que `adapterEmUso` e a leitura da credencial dependem — trocá-los faria
       a bancada provar a minha crença em vez do código. */
    buildSignature: () => port,
  }));

  vi.doMock("@/lib/scribe-services", () => ({
    buildStorage: () => ({
      /* A URL CARREGA A CHAVE — é o elo que faz a leitura devolver o objeto
         pedido, e não "o último PDF que alguém gerou". */
      getDownloadUrl: async (key: string) => ({
        url: `${URL_DO_STORAGE}${encodeURIComponent(key)}`,
      }),
      putObject: async ({ key }: { key: string }, corpo: Uint8Array) => {
        /* O gancho ANTES da escrita: um `putObject` que falha não deixa
           objeto — que é o que acontece de verdade. */
        await mundo.aoGravar?.(key);
        mundo.gravacoes.push(key);
        mundo.objetos.set(key, corpo.slice());
      },
    }),
  }));

  vi.doMock("next/cache", () => ({ revalidatePath: () => {} }));

  if (opts.perfilPorKind) {
    /* Spread do módulo REAL: os schemas Zod, as copys e o resto continuam os de
       produção. O porquê longo está em `perfilPorKind`. */
    const contratosReais =
      await vi.importActual<typeof import("@repo/contracts")>("@repo/contracts");
    vi.doMock("@repo/contracts", () => ({
      ...contratosReais,
      SIGNATURE_PROFILE_BY_KIND: opts.perfilPorKind,
    }));
  }

  if (opts.deadlineMs !== undefined) {
    /* Spread do módulo REAL: `generatePKCE` e o resto continuam os de
       produção. Trocar o módulo inteiro faria a bancada provar a minha
       crença sobre ele em vez do código. */
    const adaptersReais =
      await vi.importActual<typeof import("@repo/core/adapters")>("@repo/core/adapters");
    vi.doMock("@repo/core/adapters", () => ({
      ...adaptersReais,
      SIGNATURE_TIMEOUT_MS: opts.deadlineMs,
    }));
  }

  vi.doMock("@/lib/pdf", () => ({
    /*
     * ☠️ O DUBLÊ DO RENDERIZADOR REAGE AO TEXTO — antes ele devolvia uma
     * CONSTANTE, e uma constante apaga a propriedade inteira desta bancada.
     *
     * O renderizador de verdade desenha o `contentHash` no rodapé de toda
     * página, então dois textos diferentes produzem PDFs diferentes e, por
     * consequência, `sourceSha256` diferentes — que é o que faz a assinatura de
     * uma versão do prontuário NÃO ser reaproveitável para outra. Um dublê
     * constante afirma o oposto: que todo texto tem o mesmo PDF. Com ele, o
     * caso do N4-residual passaria por construção, medindo a bancada.
     *
     * ⚠️ Ele também atualiza `mundo.bytesDoPdf`, que é o que a URL presigned
     * serve — é o elo render → storage → provedor, e sem ele o dublê da leitura
     * continuaria servindo os bytes antigos depois de uma regeração.
     */
    renderProntuarioPdf: async ({ contentHash }: { contentHash: string | null }) => {
      mundo.bytesDoPdf = bytesDoPdfDoTexto(contentHash);
      return mundo.bytesDoPdf;
    },
  }));

  /* A action baixa os bytes do PDF pela URL presigned antes de assinar — e o
     que volta é o objeto DAQUELA chave. Chave que ninguém gravou responde 404,
     como o S3: fingir que todo objeto existe esconderia leitura de chave
     errada. */
  vi.stubGlobal("fetch", async (url: string) => {
    const chave = decodeURIComponent(String(url).slice(URL_DO_STORAGE.length));
    const bytes = mundo.objetos.get(chave);
    if (!bytes) {
      return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    }
    return { ok: true, arrayBuffer: async () => bytes.slice().buffer };
  });

  const acoes = await import("@/lib/actions/signature");
  const prontuario = await import("@/lib/actions/prontuario");
  const { sha256Hex } = await import("@/lib/signature-attempt");
  /* 🔴 O `@repo/core` DESTE grafo. As classes de erro construídas a partir dele
     são as MESMAS que a action compara por `instanceof`. */
  const nucleo = await import("@repo/core");

  return {
    mundo,
    acoes,
    prontuario,
    nucleo,
    /* A função pura de hash, do grafo desta bancada — quem compara "os bytes
       que foram assinados" com "os bytes que o texto de agora produziria"
       precisa dela sem passar pelo `shaDoPdf`, que é o que a bancada SERVIU. */
    sha256Hex,
    /* GETTER, e não valor congelado no início: desde que o dublê do
       renderizador reage ao texto, "os bytes que foram ao provedor" mudam
       durante o caso. Um valor fixo aqui compararia o hash da trilha com bytes
       que ninguém enviou. */
    get shaDoPdf() {
      return sha256Hex(mundo.bytesDoPdf);
    },
  };
}

/** Espera até a condição valer, sem `setTimeout` fixo (que mede o relógio). */
async function ate(condicao: () => boolean, rotulo: string): Promise<void> {
  for (let i = 0; i < 400; i++) {
    if (condicao()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error(`a bancada nunca chegou em: ${rotulo}`);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/* ═══════════════════════════ OS CASOS ═══════════════════════════ */

describe("a assinatura trava a edição do prontuário enquanto está em curso", () => {
  it("ÂNCORA: com o prontuário PARADO, a correção na janela é aceita", async () => {
    /*
     * ☠️ Sem esta âncora, todo caso de recusa abaixo passaria por VÁCUO: uma
     * bancada em que `editEntryWithinWindow` recusasse por QUALQUER outro
     * motivo — papel, autoria, schema, janela de 30 min — provaria a trava da
     * corrida sem nunca tê-la exercido.
     */
    const b = await bancada();
    const r = await b.prontuario.editEntryWithinWindow({
      entryId: ENTRY,
      structured: { queixaPrincipal: "dor torácica" },
    });
    expect(r.ok, r.ok ? "" : r.error).toBe(true);
  });

  it("com a assinatura EM VOO, a edição é recusada @spec:AC-4.2.2", async () => {
    /*
     * O "adapter lento" do criterion: `requestSignature` fica pendurado, que é
     * exatamente o que acontece de verdade — ele espera o PIN no celular do
     * médico.
     */
    let liberar = () => {};
    const preso = new Promise<void>((r) => {
      liberar = r;
    });
    const b = await bancada({ aoAssinar: () => preso });

    const emVoo = b.acoes.signProntuario({ entryId: ENTRY });
    await ate(() => b.mundo.cobrancas() > 0, "a assinatura chegar ao passo que cobra");

    const r = await b.prontuario.editEntryWithinWindow({
      entryId: ENTRY,
      structured: { queixaPrincipal: "outra coisa" },
    });

    expect(r.ok).toBe(false);
    /* ⚠️ Não casa a frase inteira — copy é de produto e muda (B421/D158). O que
       tem de ser verdade é que o médico saiba QUE está sendo assinado e que a
       recusa não o mande repetir o salvamento às cegas. */
    if (!r.ok) expect(r.error.toLowerCase()).toContain("assinad");

    /* E o texto NÃO foi gravado — a recusa é real, não cosmética. */
    expect(b.mundo.entry.content).toEqual({ queixaPrincipal: "dor" });

    liberar();
    await emVoo;
  });

  it("terminada a assinatura, a edição volta a ser possível @spec:AC-4.2.2", async () => {
    /*
     * A metade oposta, e ela é obrigatória: uma trava que NUNCA solta passaria
     * no caso de cima e transformaria todo prontuário assinado em registro
     * imutável cedo demais. Aqui a assinatura falha (para o prontuário não
     * cair na trava dos 30 min por `icpSignedAt`) e a edição volta.
     */
    const b = await bancada({
      aoAssinar: () => {
        throw new Error("o PSC recusou");
      },
    });
    await b.acoes.signProntuario({ entryId: ENTRY });

    const r = await b.prontuario.editEntryWithinWindow({
      entryId: ENTRY,
      structured: { queixaPrincipal: "corrigido" },
    });
    expect(r.ok, r.ok ? "" : r.error).toBe(true);
  });

  it("uma SEGUNDA assinatura concorrente é recusada, e com raio de ARTEFATO @spec:AC-4.2.2", async () => {
    let liberar = () => {};
    const preso = new Promise<void>((r) => {
      liberar = r;
    });
    const b = await bancada({ aoAssinar: () => preso });

    const primeira = b.acoes.signProntuario({ entryId: ENTRY });
    await ate(() => b.mundo.cobrancas() > 0, "a primeira chegar ao passo que cobra");

    const segunda = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(segunda.ok).toBe(false);
    /* ⚠️ `item_recusado` e não ausência de código: a sessão está viva, e o
       lote da 4.3 SEGUE para os documentos (caso alternativo da 4.3). */
    if (!segunda.ok) expect(segunda.code).toBe("item_recusado");

    /* E ela não cobrou: uma segunda assinatura seria uma segunda cobrança. */
    expect(b.mundo.cobrancas()).toBe(1);

    liberar();
    await primeira;
  });
});

describe("quem decide o destrave da entry é a COBRANÇA, não a classe do erro (N4)", () => {
  /*
   * ═════════════════════════════════════════════════════════════════════════
   * ☠️ ESTE BLOCO JÁ AFIRMOU O DEFEITO — E PASSAVA
   *
   * Até 29/08/2026 ele se chamava *"a entry nunca fica presa"* e varria TRÊS
   * classes de falha escolhidas à mão, cobrando de todas a mesma coisa: que a
   * entry fosse DESTRAVADA. A terceira era *"exceção depois de a assinatura ter
   * voltado (o download)"*, e para ela a exigência era o defeito 🔴 **N4**:
   * naquele desfecho a assinatura já foi PAGA (`cobranças=1`, `transactionId`
   * na linha), o médico corrigia o texto e a retomada pousava uma assinatura
   * ICP-Brasil atestando a versão anterior. Sem segunda cobrança, e
   * irreversível — o PDF não se reescreve (invariante 6), não se apaga
   * (invariante 4) e não tem backfill (D56).
   *
   * ⚠️ Os dois casos daquela classe passavam, e passavam CORRETAMENTE sobre o
   * código de então: eles codificavam o defeito como comportamento esperado. É
   * a família *trava invertida* — mudá-los PARECE afrouxar teste, e é o
   * contrário: a exigência ficou mais forte em 2 posições de 23 classes, e mais
   * fraca em zero.
   *
   * ═════════════════════════════════════════════════════════════════════════
   * 🔴 A PROPRIEDADE, NAS DUAS METADES — e o eixo é a COBRANÇA
   *
   *   ANTES de a cobrança voltar  → a entry DESTRAVA (entry presa é prontuário
   *      que o médico não consegue mais corrigir, e o sintoma não tem log).
   *   DEPOIS de a cobrança voltar → a entry NÃO destrava (existe assinatura
   *      paga que ainda pode pousar; soltar aqui é o N4).
   *
   * ⚠️ E o DOMÍNIO é o das classes de erro que o `catch` pode receber, varrido
   * dos exports dos DOIS módulos — não três origens escolhidas por mim. O gate
   * mediu a diferença: a varredura antiga enxergava 3 classes e o `@repo/core`
   * publica 20, todas invisíveis, 7 alcançáveis já cobrado (N4b).
   */

  /** As duas posições, e o que separa uma da outra é UM fato: `requestSignature` voltou. */
  const POSICOES = [
    {
      nome: "ANTES da cobrança (o passo que cobra falha)",
      cobrou: false,
      /* `aoAssinar` roda DENTRO de `requestSignature`, antes do `return`: o
         provedor não devolveu `transactionId`, então nada foi pago. */
      opcoes: (erro: Error): OpcoesDoPort => ({
        aoAssinar: () => {
          throw erro;
        },
      }),
    },
    {
      nome: "DEPOIS de a cobrança voltar (o download falha)",
      cobrou: true,
      /* `aoBaixar` roda depois de `requestSignature` ter retornado: o crédito
         do médico já foi gasto e o `transactionId` está na linha. */
      opcoes: (erro: Error): OpcoesDoPort => ({
        aoBaixar: () => {
          throw erro;
        },
      }),
    },
  ] as const;

  /** Erros que NÃO são classes do domínio — a metade que nenhum inventário vê. */
  const CRUS = [
    { nome: "TypeError cru de rede", novo: () => new TypeError("fetch failed") },
    { nome: "Error sem código nenhum", novo: () => new Error("o S3 recusou a gravação") },
  ];

  async function dominioDeErros(): Promise<{ nome: string; erro: Error }[]> {
    const classes = await varrerClassesDeErro();
    return [
      ...classes.map((c) => ({ nome: `${c.nome} (${c.codigo})`, erro: c.instancia })),
      ...CRUS.map((c) => ({ nome: c.nome, erro: c.novo() })),
    ];
  }

  it("ÂNCORA: o domínio varrido não está vazio e cobre os dois módulos", async () => {
    /*
     * ☠️ Sem ela, uma varredura que parasse de casar devolveria lista vazia e
     * os dois casos abaixo passariam por VÁCUO — um `for` sobre nada é verde.
     */
    const dominio = await dominioDeErros();
    /*
     * ⚠️ RELAÇÃO, e não limiar (mesma correção do irmão em
     * `assinatura-tetos-das-travas.test.ts`): `>= 20` tinha contador
     * regressivo, porque o `@repo/core` sozinho já devolve 18 e duas classes
     * novas lá fariam uma derivação de UM módulo passar. A exigência que não
     * envelhece é que o domínio varrido seja maior que o de qualquer módulo
     * isolado — falsa exatamente quando a derivação encolhe.
     *
     * ☠️ E OS DOIS LADOS COMPARAM A MESMA COISA — a VARREDURA, sem os erros
     * crus. Até 29/08/2026 o lado esquerdo era `dominioDeErros()`, que carrega
     * os 2 crus que o direito não tem: uma **margem embutida de exatamente 2**,
     * e com ela a derivação encolhida ao `@repo/core` sozinho PASSAVA aqui
     * (18+2 > 18) enquanto o irmão a reprovava. Terceira vez que uma margem de
     * 2 aparece nesta trava, sempre por um caminho novo — é a "semente" da
     * B442 disfarçada de folga: comparação com margem é uma asserção que já
     * sabe a resposta.
     */
    const classes = await varrerClassesDeErro();
    for (const modulo of MODULOS_COM_ERRO_DE_ASSINATURA) {
      const soDesteModulo = await varrerClassesDeErro([modulo]);
      expect(
        classes.length,
        `o domínio varrido não é maior que o de ${modulo} sozinho`,
      ).toBeGreaterThan(soDesteModulo.length);
    }
    expect(MODULOS_COM_ERRO_DE_ASSINATURA.length).toBeGreaterThan(1);
    /* E os crus continuam no domínio que os casos exercitam — a comparação
       acima os tirou dos DOIS lados, não do teste. */
    expect(dominio.length).toBe(classes.length + CRUS.length);

    /*
     * 🔴 O PREDICADO DA VARREDURA, E NÃO A LISTA DE MÓDULOS — achado `Q13` do
     * gate `testar-sistema:discriminacao` (5ª rodada).
     *
     * ☠️ O limiar `>= 20` que a rodada anterior mandou tirar guardava, por
     * acidente, uma coisa que a relação acima NÃO guarda: a forma do predicado.
     * Com a lista de módulos intacta, uma linha que estreite a varredura por
     * NOME (`if (!codigo.startsWith("signature")) continue;`) derruba o domínio
     * de 21 classes para 11 — somem `storage.failed`, `payment.failed`,
     * `queue.failed` e outras sete que o `catch` de `signProntuario` recebe de
     * verdade (o `putObject` do S3 lança `storage.failed` no meio do caminho da
     * assinatura). Medido: a relação passa (11 > 8), a âncora por módulo passa,
     * e os 2127 casos do `apps/web` ficam verdes. **É o N4b de novo, pela porta
     * do predicado.**
     *
     * A propriedade que separa: *o domínio varrido cobre mais de uma FAMÍLIA de
     * erro* — falsa exatamente quando a derivação é estreitada por nome, e
     * verdadeira para qualquer varredura honesta, hoje com 10 famílias.
     */
    const familias = new Set(classes.map((c) => c.codigo.split(".")[0]));
    expect(
      familias.size,
      `a varredura só enxerga a família ${[...familias][0]}: o domínio foi estreitado`,
    ).toBeGreaterThan(1);
  });

  for (const posicao of POSICOES) {
    it(`ÂNCORA: ${posicao.nome} — a trava chegou a ser TOMADA e a cobrança é a esperada`, async () => {
      /*
       * ☠️ Duas âncoras num caso, e as duas são obrigatórias:
       *
       * 1. o carimbo EXISTIU em algum instante — senão uma bancada em que a
       *    trava nunca fosse tomada leria `signingStartedAt === null` no fim e
       *    afirmaria "destravou" sobre um fluxo que nunca travou;
       * 2. a POSIÇÃO é a que eu digo que é — `cobranças` conta as chamadas ao
       *    passo caro, e sem isto o caso "depois da cobrança" poderia estar
       *    medindo uma falha barata (foi assim que a sonda do gate quase
       *    escreveu um 🔴 sobre um fluxo que nem chegou a cobrar).
       */
      const b = await bancada(posicao.opcoes(new Error("falha da âncora")));
      const vista: (Date | null)[] = [];
      const original = b.mundo.entry;
      const espiao = setInterval(() => vista.push(original.signingStartedAt), 1);
      await b.acoes.signProntuario({ entryId: ENTRY });
      clearInterval(espiao);

      expect(vista.some((v) => v !== null) || b.mundo.tentativas.size > 0).toBe(true);
      expect(b.mundo.cobrancas()).toBe(1);
      const linha = [...b.mundo.tentativas.values()][0] as { transactionId: string | null };
      /* A prova de que a cobrança VOLTOU não é a chamada: é o identificador
         gravado na linha. Só ele distingue as duas posições. */
      expect(linha.transactionId !== null, "transactionId na linha").toBe(posicao.cobrou);
    });

    it(`🔴 ${posicao.nome}: a entry ${posicao.cobrou ? "NÃO destrava" : "destrava"} — TODA classe do domínio @spec:AC-4.2.3`, async () => {
      const dominio = await dominioDeErros();
      for (const { nome, erro } of dominio) {
        const b = await bancada(posicao.opcoes(erro));
        const r = await b.acoes.signProntuario({ entryId: ENTRY });
        expect(r.ok, `${nome}: a action devia ter falhado`).toBe(false);
        /*
         * 🔴 A propriedade, no carimbo. `posicao.cobrou` é o ÚNICO valor que
         * muda a expectativa — nada aqui olha o código do erro, e é esse o
         * conserto: o eixo é a cobrança, não a classe.
         */
        expect(
          b.mundo.entry.signingStartedAt === null,
          `${nome}: carimbo=${String(b.mundo.entry.signingStartedAt)}`,
        ).toBe(!posicao.cobrou);
      }
    });

    it(`🔴 ${posicao.nome}: e a edição ${posicao.cobrou ? "continua recusada" : "volta a ser aceita"} — TODA classe do domínio @spec:AC-4.2.3`, async () => {
      /*
       * ⚠️ Ler a COLUNA não basta: se a projeção deixasse de trazer o campo, ou
       * se a trava passasse a olhar outra coisa, a coluna continuaria como está
       * e o caso acima aprovaria uma trava cega. O que importa para o médico é
       * conseguir (ou não) salvar — e é isso que este caso mede, pela action.
       */
      const dominio = await dominioDeErros();
      for (const { nome, erro } of dominio) {
        const b = await bancada(posicao.opcoes(erro));
        await b.acoes.signProntuario({ entryId: ENTRY });
        const r = await b.prontuario.editEntryWithinWindow({
          entryId: ENTRY,
          structured: { queixaPrincipal: "corrigido depois da falha" },
        });
        expect(r.ok, `${nome}: ${r.ok ? "" : r.error}`).toBe(!posicao.cobrou);
        if (posicao.cobrou) {
          /* E a recusa é REAL, não cosmética: o texto não foi gravado. */
          expect(b.mundo.entry.content, nome).toEqual({ queixaPrincipal: "dor" });
        }
      }
    });
  }

  it("🔴 a assinatura paga NÃO pousa atestando um texto que mudou depois dela (N4) @spec:AC-4.2.3", async () => {
    /*
     * ═══════════════════════════════════════════════════════════════════════
     * A SEQUÊNCIA INTEIRA, que é onde o custo aparece — o `[R4b]` do gate.
     *
     * As duas asserções de cima falam do MECANISMO (carimbo, recusa). Esta fala
     * do DESFECHO, e é o desfecho que é irreversível: um prontuário que consta
     * assinado por ICP-Brasil enquanto o PDF assinado atesta o texto anterior.
     * Ela continua verdadeira qualquer que seja a FORMA do conserto — inclusive
     * uma que não use carimbo nenhum —, e é por isso que ela existe além das
     * outras duas (regra permanente: a trava prova a propriedade, não a forma).
     */
    let falhas = 0;
    const b = await bancada({
      aoBaixar: () => {
        if (falhas++ === 0) throw new Error("o S3 recusou a gravação");
      },
    });
    const conteudoAssinado = { ...b.mundo.entry.content };

    /* 1. O download falha DEPOIS da cobrança. */
    const primeira = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(primeira.ok).toBe(false);
    expect(b.mundo.cobrancas(), "a âncora do custo: o passo caro ACONTECEU").toBe(1);

    /* 2. O médico lê "não assinado" na tela e corrige a nota. */
    const correcao = await b.prontuario.editEntryWithinWindow({
      entryId: ENTRY,
      structured: { queixaPrincipal: "texto CORRIGIDO pelo médico" },
    });
    expect(correcao.ok).toBe(false);

    /* 3. Ele assina de novo — e a retomada POUSA, sem cobrar segunda vez. */
    const segunda = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(segunda.ok, segunda.ok ? "" : segunda.error).toBe(true);
    expect(b.mundo.cobrancas(), "retomar não cobra de novo").toBe(1);
    expect(b.mundo.entry.icpSignedAt).not.toBeNull();

    /*
     * 🔴 O DESFECHO: o texto do registro é o MESMO que foi assinado. Era aqui
     * que o N4 aparecia — `texto no registro AGORA` ≠ `texto que a assinatura
     * ATESTA`, com o prontuário constando assinado.
     */
    expect(b.mundo.entry.content).toEqual(conteudoAssinado);
  });

  it("🔴 passados os 10 minutos, a assinatura paga NÃO pousa sobre o texto corrigido (N4-residual) @spec:AC-4.2.3", async () => {
    /*
     * ═══════════════════════════════════════════════════════════════════════
     * ☠️ A MESMA PROPRIEDADE DO CASO ACIMA, NA DIMENSÃO QUE FALTAVA: O TEMPO.
     *
     * O caso de cima roda com o relógio parado em t≈0, onde o carimbo da entry
     * ainda está de pé. O gate `testar-sistema:falhas` (4ª rodada) mediu a faixa
     * que sobrava: **de 601 s a 1799 s** — depois de o carimbo expirar e antes
     * de a janela de edição dos 30 min fechar — a sequência inteira completava,
     * *com uma cobrança só*, e a assinatura paga pousava atestando o texto
     * anterior. Eram dois relógios respondendo à mesma pergunta: o carimbo tinha
     * teto, a assinatura paga não tinha nenhum.
     *
     * ⚠️ ESTE CASO NÃO FALA DE RELÓGIO NENHUM, e é de propósito: o conserto não
     * é um teto novo (seria o terceiro da família N2 → N4 → este). A propriedade
     * é de identidade — *a assinatura só pousa sobre o texto que ela atesta* —, e
     * ela continua verdadeira em qualquer idade do carimbo. Envelhecer 24 h
     * literais aqui serve só para ABRIR a janela que o defeito precisava.
     */
    let falhas = 0;
    const b = await bancada({
      aoBaixar: () => {
        if (falhas++ === 0) throw new Error("o S3 recusou a gravação");
      },
    });
    const textoOriginal = { ...b.mundo.entry.content };
    /* O texto que a PRIMEIRA assinatura (a que vai ficar órfã) atesta. Lido
       antes da correção do médico, que é o que o torna irrecuperável depois. */
    const textoQueAPrimeiraAssinaturaAtesta = b.mundo.entry.contentHash;

    /* 1. O download falha DEPOIS da cobrança. */
    const primeira = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(primeira.ok).toBe(false);
    expect(b.mundo.cobrancas(), "âncora do custo: o passo caro ACONTECEU").toBe(1);

    /*
     * 2. O carimbo VENCE — o processo morreu e ninguém vai limpá-lo. Idade
     *    LITERAL e relativa a `Date.now()`: derivá-la do teto sob teste faria a
     *    fixture acompanhar qualquer mutação dele e nunca discordar (M07/B442).
     */
    b.mundo.entry.signingStartedAt = new Date(Date.now() - 24 * 60 * 60_000);

    /* 3. ÂNCORA: agora a edição É aceita — sem ela, este caso passaria pelo
          motivo errado (uma edição recusada nunca produziria a divergência). */
    const correcao = await b.prontuario.editEntryWithinWindow({
      entryId: ENTRY,
      structured: { queixaPrincipal: "texto CORRIGIDO pelo médico" },
    });
    expect(correcao.ok, correcao.ok ? "" : correcao.error).toBe(true);
    expect(b.mundo.entry.content).not.toEqual(textoOriginal);

    /* 4. E ele manda assinar de novo. */
    const segunda = await b.acoes.signProntuario({ entryId: ENTRY });

    /*
     * 🔴 O DESFECHO, e ele é sobre o par (registro, assinatura) — nunca sobre a
     * forma do conserto. Duas saídas são aceitáveis e as duas satisfazem a
     * propriedade: ou a assinatura não pousa, ou ela pousa atestando o texto de
     * agora. O que NÃO pode existir é a terceira: prontuário constando assinado
     * enquanto o que foi assinado é outro texto.
     */
    if (b.mundo.entry.icpSignedAt !== null) {
      const linhas = [...b.mundo.tentativas.values()] as { sourceSha256: string }[];
      /* ⚠️ Derivado do TEXTO que está na entry agora — nunca de `b.shaDoPdf`,
         que é o hash do que a bancada SERVIU. Se a action tivesse reaproveitado
         o PDF velho, os dois seriam iguais e a asserção estaria sobre o objeto
         errado, concordando com o defeito. */
      const shaDoTextoDeAgora = b.sha256Hex(
        bytesDoPdfDoTexto(b.mundo.entry.contentHash as string),
      );
      expect(
        linhas.some((l) => l.sourceSha256 === shaDoTextoDeAgora),
        "a entry consta assinada, e nenhuma assinatura atesta o texto que está nela",
      ).toBe(true);
    } else {
      /* Não pousou: então o médico precisa saber, e a recusa é explícita. */
      expect(segunda.ok).toBe(false);
    }

    /* E a correção do médico continua no registro, em qualquer dos desfechos —
       assinatura recusada não pode desfazer o que ele escreveu. */
    expect(b.mundo.entry.content).toEqual({ queixaPrincipal: "texto CORRIGIDO pelo médico" });

    /*
     * 🔴 E A PRIMEIRA ASSINATURA, QUE FOI PAGA, APARECE NA TRILHA.
     *
     * ☠️ Esta é a METADE QUE O CONSERTO CRIOU, e ela não pode ficar muda. Antes,
     * a assinatura da versão anterior era REAPROVEITADA — errada, mas de graça.
     * Agora ela fica encalhada: ninguém a retoma, porque o texto novo tem outro
     * SHA e abre outra linha. Trocamos uma assinatura errada por uma assinatura
     * PERDIDA, e dinheiro perdido em silêncio é a metade que a D75 já custou uma
     * vez. Sem esta asserção, alguém "simplifica" o registro e o custo some.
     */
    const orfa = b.mundo.audits.find((a) => a.action === "prontuario.signature_orphaned");
    expect(orfa, "a assinatura paga da versão anterior não foi registrada").toBeDefined();
    expect(orfa?.metadata.motivo).toBe("texto_mudou_antes_de_assinar");
    /*
     * 🔴 E A LINHA DIZ A VERDADE, não só existe (achado N7 / B474).
     *
     * ☠️ Até 29/08/2026 esta trava conferia `toBeDefined()` e o `motivo` — a
     * classe da B432/D68: cobrar que o campo EXISTA e nunca que ele seja
     * VERDADEIRO. Aqui `textoAtestado` saía com o hash do texto de AGORA, o
     * mesmo de `textoAgora`, e nenhum dos dois era o texto que a assinatura
     * paga cobre. Uma trilha que responde errado é pior que uma ausente.
     */
    expect(
      orfa?.metadata.textoAtestado,
      "a trilha nomeia um texto que não é o que a assinatura paga atesta",
    ).toBe(textoQueAPrimeiraAssinaturaAtesta);
    expect(orfa?.metadata.textoAgora).toBe(b.mundo.entry.contentHash);
    /* Os dois lados da divergência são NECESSARIAMENTE diferentes: iguais
       significariam que não houve divergência, e a linha não deveria existir. */
    expect(orfa?.metadata.textoAgora).not.toBe(orfa?.metadata.textoAtestado);
    /*
     * ⚠️ E O CUSTO, MEDIDO E DECLARADO: a reassinatura do texto corrigido COBRA
     * DE NOVO. É outro documento, e a linha da 4.1 é ancorada no SHA dos bytes.
     * O total de 2 é a consequência honesta de o médico ter editado depois de
     * uma assinatura paga — antes do conserto era 1, e o que a economia comprava
     * era uma assinatura ICP-Brasil atestando o texto errado. Está aqui para que
     * ninguém "otimize" de volta sem ver o que a otimização custa.
     */
    expect(b.mundo.cobrancas(), "o texto novo é outro documento").toBe(2);
  });

  it("🔴 o texto mudar ENTRE a geração do PDF e o pouso impede o pouso (N4-residual) @spec:AC-4.2.3", async () => {
    /*
     * ═══════════════════════════════════════════════════════════════════════
     * ☠️ A JANELA ATÔMICA — e é ela, e só ela, que a gravação condicional fecha.
     *
     * O caso anterior mede a sequência do médico (falha → carimbo vence →
     * corrige → reassina), e ali quem protege é a chave do PDF ser endereçada
     * pelo texto: a reassinatura gera um PDF NOVO. Sobra a janela de DENTRO de
     * uma execução: o PDF já foi gerado e enviado, a assinatura está em voo, e o
     * texto muda antes de o `icpSignedAt` ser gravado.
     *
     * Ela é alcançável de verdade: o carimbo da entry tem teto (10 min) e a
     * assinatura em voo não tem nenhum — passado o teto, `editEntryWithinWindow`
     * volta a aceitar enquanto o PDF já está com o provedor. Eram dois relógios
     * respondendo à mesma pergunta, e a resposta certa não usa relógio: no
     * instante de gravar, o texto que a assinatura atesta ainda tem de ser o
     * texto do registro.
     *
     * ⚠️ Sem este caso, remover a condição da gravação passa VERDE — medido:
     * `where: { id }` no lugar de `where: { id, contentHash }` deixava os 40
     * casos deste arquivo verdes.
     */
    const holder: { b?: Awaited<ReturnType<typeof bancada>> } = {};
    const b = await bancada({
      /* `aoBaixar` roda DEPOIS de a cobrança voltar e ANTES de a action gravar
         na entry — é exatamente a janela, e não uma aproximação dela. */
      aoBaixar: async () => {
        const bb = holder.b!;
        /* O carimbo vence enquanto a assinatura está em voo (idade literal,
           relativa a `Date.now()`). É o que reabre a edição. */
        bb.mundo.entry.signingStartedAt = new Date(Date.now() - 24 * 60 * 60_000);
        const correcao = await bb.prontuario.editEntryWithinWindow({
          entryId: ENTRY,
          structured: { queixaPrincipal: "texto CORRIGIDO com a assinatura em voo" },
        });
        /* ÂNCORA dentro do gancho: se a edição fosse recusada aqui, o caso
           passaria pelo motivo errado — a janela nem teria sido aberta. */
        expect(correcao.ok, correcao.ok ? "" : correcao.error).toBe(true);
      },
    });
    holder.b = b;

    const r = await b.acoes.signProntuario({ entryId: ENTRY });

    /* Âncora do custo: a cobrança ACONTECEU — é uma assinatura paga que está
       sendo recusada, e é isso que dá peso à recusa. */
    expect(b.mundo.cobrancas(), "âncora do custo").toBe(1);

    /* 🔴 A propriedade: o prontuário NÃO consta assinado. */
    expect(b.mundo.entry.icpSignedAt, "pousou sobre um texto que mudou").toBeNull();
    expect(b.mundo.entry.signedPdfKey).toBeNull();
    /* E o médico é avisado — recusa silenciosa aqui é pior que erro. */
    expect(r.ok).toBe(false);

    /* A correção dele continua no registro: a assinatura recusada não desfaz o
       que ele escreveu. */
    expect(b.mundo.entry.content).toEqual({
      queixaPrincipal: "texto CORRIGIDO com a assinatura em voo",
    });

    /*
     * 🔴 E A ASSINATURA PAGA APARECE NA TRILHA. Ela existe, foi cobrada da
     * franquia do médico e não vale para o registro — silenciá-la seria fingir
     * que não aconteceu, que é a metade que a D75 já custou uma vez.
     */
    const orfa = b.mundo.audits.find((a) => a.action === "prontuario.signature_orphaned");
    expect(orfa, "a assinatura paga que não pousou não foi registrada").toBeDefined();
    /* Os dois lados da divergência, que é o que permite reconstruir o episódio
       sem adivinhar qual texto foi assinado. */
    expect(orfa?.metadata.textoAtestado).toBe("hash-do-json-do-prontuario");
    expect(orfa?.metadata.textoAgora).not.toBe(orfa?.metadata.textoAtestado);
  });

  it("🔴 a retomada PURA que falha de novo NÃO destrava a entry (P10) @spec:AC-4.2.3", async () => {
    /*
     * ☠️ O TERCEIRO INSTANTE DECLARADO PELO CÓDIGO, e o único que nenhuma trava
     * olhava — achado `P10` do gate `testar-sistema:discriminacao` (4ª rodada).
     *
     * O docblock de `aoCobrar` enumera DOIS pontos em que o fato "existe
     * assinatura paga sem registro na entry" sobe: o passo que cobra voltou
     * AGORA, e **a linha já tinha `transactionId` (a retomada pura nasce
     * cobrada)**. O segundo era mudo para a suíte inteira: deixá-lo sem avisar
     * mantinha os 2116 casos do `apps/web` idênticos.
     *
     * ⚠️ E o passo 2 é o que torna o caso real. Na retomada que entra pelo ramo
     * `!trava.tomada` o destrave já é no-op — o `finally` é condicional ao
     * carimbo desta execução (conserto do F3). É DEPOIS de o carimbo vencer,
     * quando a execução nova estampa carimbo PRÓPRIO, que a janela abre.
     */
    const b = await bancada({
      aoBaixar: () => {
        throw new Error("o S3 recusou a gravação");
      },
    });

    /* 1. A cobra e o download falha. */
    await b.acoes.signProntuario({ entryId: ENTRY });
    expect(b.mundo.cobrancas(), "âncora do custo").toBe(1);
    expect(b.mundo.entry.signingStartedAt, "a entry ficou travada").not.toBeNull();

    /* 2. O carimbo vence (idade literal, mesma razão do caso acima). */
    b.mundo.entry.signingStartedAt = new Date(Date.now() - 24 * 60 * 60_000);

    /* 3. B toma trava PRÓPRIA, é retomada pura, e o download falha de novo. */
    const segunda = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(segunda.ok).toBe(false);
    /* ☠️ A âncora que faz deste caso o da RETOMADA PURA e não outro: B não
       cobrou. Sem ela, uma bancada em que B abrisse linha nova mediria o
       caminho já coberto pelo sweep das 23 classes. */
    expect(b.mundo.cobrancas(), "retomada pura NÃO cobra").toBe(1);

    /* 🔴 A propriedade: a assinatura paga da linha ainda pode pousar, logo a
       entry NÃO foi liberada. */
    expect(b.mundo.entry.signingStartedAt, "a entry foi destravada com assinatura paga de pé")
      .not.toBeNull();
  });

  it("🔴 …e a edição continua recusada depois dessa retomada pura (P10) @spec:AC-4.2.3", async () => {
    /* A metade que o médico sente. Ler a coluna não basta: se a projeção
       deixasse de trazer o campo, a coluna continuaria certa e a trava estaria
       cega — é a mesma razão do par de casos do sweep. */
    const b = await bancada({
      aoBaixar: () => {
        throw new Error("o S3 recusou a gravação");
      },
    });
    await b.acoes.signProntuario({ entryId: ENTRY });
    b.mundo.entry.signingStartedAt = new Date(Date.now() - 24 * 60 * 60_000);
    await b.acoes.signProntuario({ entryId: ENTRY });
    expect(b.mundo.cobrancas(), "retomada pura NÃO cobra").toBe(1);

    const r = await b.prontuario.editEntryWithinWindow({
      entryId: ENTRY,
      structured: { queixaPrincipal: "corrigido depois da retomada" },
    });
    expect(r.ok, r.ok ? "" : r.error).toBe(false);
    /* E a recusa é REAL, não cosmética. */
    expect(b.mundo.entry.content).toEqual({ queixaPrincipal: "dor" });
  });

  it("🔴 a NOSSA gravação falhar depois da cobrança NÃO destrava a entry (P14) @spec:AC-4.2.3", async () => {
    /*
     * ☠️ A JANELA QUE O PRÓPRIO COMENTÁRIO DA ACTION CHAMA DE *"O CONTRATO"* —
     * e que nenhum caso exercia (achado `P14`).
     *
     * `aoAssinar`/`aoBaixar` injetam erro DENTRO de `assinarComRetomada`; entre
     * o retorno dele e a gravação na entry existe um trecho em que a assinatura
     * está PAGA e não está registrada em lugar nenhum — o `putObject` do PDF
     * assinado, o `update` e o `auditLog`. Soltar a trava aí é o N4 de novo, por
     * uma porta que o sweep das classes de erro não alcança: aqui não há
     * fornecedor nenhum falhando.
     */
    const b = await bancada({
      aoGravar: (chave) => {
        /* Só a gravação do ASSINADO: a do PDF de origem acontece ANTES da
           cobrança e falhar ali mediria a outra metade da propriedade. */
        if (chave.startsWith("signed/")) throw new Error("o S3 recusou a gravação");
      },
    });

    const r = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(r.ok).toBe(false);
    /* Âncora da POSIÇÃO: a cobrança aconteceu e o download voltou — a falha é
       depois dos dois, que é o que distingue este caso do sweep. */
    expect(b.mundo.cobrancas(), "âncora do custo").toBe(1);
    expect(
      b.mundo.chamadas.filter((c) => c.passo === "baixar").length,
      "âncora da posição: o download VOLTOU",
    ).toBe(1);

    expect(b.mundo.entry.icpSignedAt, "nada foi gravado na entry").toBeNull();
    expect(b.mundo.entry.signingStartedAt, "a entry foi destravada com assinatura paga de pé")
      .not.toBeNull();

    const edicao = await b.prontuario.editEntryWithinWindow({
      entryId: ENTRY,
      structured: { queixaPrincipal: "corrigido depois da falha de gravação" },
    });
    expect(edicao.ok).toBe(false);
  });

  it("🔴 o caminho FELIZ solta a trava — entry presa é o defeito oposto (P13) @spec:AC-4.2.3", async () => {
    /*
     * ☠️ NENHUM CASO OLHAVA A TRAVA DEPOIS DE UMA ASSINATURA BEM-SUCEDIDA
     * (achado `P13`). O caso que parecia cobrir — *"terminada a assinatura, a
     * edição volta a ser possível"* — faz a assinatura FALHAR de propósito, para
     * o prontuário não cair na trava dos 30 min do `icpSignedAt`. Ele nunca
     * observa o caminho feliz.
     *
     * A consequência de não olhar: um carimbo pendurado numa entry já assinada
     * é o que a PRÓXIMA execução lê em `!trava.tomada` — e a trava dos 30 min
     * esconde o sintoma, porque quem recusa a edição a partir dali é o ICP.
     */
    let liberar = () => {};
    const preso = new Promise<void>((r) => {
      liberar = r;
    });
    const b = await bancada({ aoAssinar: () => preso });

    const emVoo = b.acoes.signProntuario({ entryId: ENTRY });
    await ate(() => b.mundo.cobrancas() > 0, "a assinatura chegar ao passo que cobra");
    /* ÂNCORA: o carimbo EXISTIU. Sem ela, uma bancada em que a trava nunca fosse
       tomada leria `null` no fim e afirmaria "soltou" sobre um fluxo que nunca
       travou. */
    expect(b.mundo.entry.signingStartedAt, "a trava chegou a ser tomada").not.toBeNull();

    liberar();
    const r = await emVoo;

    expect(r.ok, r.ok ? "" : r.error).toBe(true);
    expect(b.mundo.entry.icpSignedAt, "a assinatura pousou").not.toBeNull();
    /* 🔴 A propriedade: terminou bem, soltou. */
    expect(b.mundo.entry.signingStartedAt, "carimbo pendurado depois do sucesso").toBeNull();
  });

  it("🔴 a recusa da segunda aba vem da trava da ENTRY, e ela nomeia o prontuário (P15) @spec:AC-4.2.2", async () => {
    /*
     * ☠️ QUAL TRAVA RECUSA IMPORTA, e é o que o achado `P15` mostrou: removendo
     * `transactionId: { not: null }` de `temAssinaturaPagaPendente`, a pergunta
     * passa a responder *"sim"* para QUALQUER tentativa aberta — inclusive uma
     * que nunca pagou — e a recusa da entry deixa de acontecer. O dinheiro
     * continua protegido pela trava do ato cobrado (defesa em profundidade), mas
     * a suíte inteira fica idêntica.
     *
     * ⚠️ A ASSERÇÃO É SOBRE O SUJEITO DA FRASE, e não sobre a frase: existem
     * duas quase idênticas, a da entry (*"Este PRONTUÁRIO já está sendo
     * assinado…"*) e a do ato cobrado (*"Este ITEM já está sendo assinado…"*).
     * O trecho COMUM passa sob a mutação — foi o erro de instrumento que o gate
     * declarou. O que discrimina é quem é recusado, e é isso que o médico lê.
     * Copy pode mudar; o sujeito é a propriedade.
     */
    let liberar = () => {};
    const preso = new Promise<void>((r) => {
      liberar = r;
    });
    const b = await bancada({ aoAssinar: () => preso });

    const primeira = b.acoes.signProntuario({ entryId: ENTRY });
    await ate(() => b.mundo.cobrancas() > 0, "a primeira chegar ao passo que cobra");

    /* ÂNCORA da posição: a cobrança ainda NÃO voltou — `transactionId` é nulo na
       linha, então quem tem de recusar é a trava da entry. Sem ela, o caso
       poderia estar medindo uma retomada. */
    const linha = [...b.mundo.tentativas.values()][0] as { transactionId: string | null };
    expect(linha.transactionId, "a cobrança ainda não voltou").toBeNull();

    const segunda = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(segunda.ok).toBe(false);
    if (!segunda.ok) {
      expect(segunda.error.toLowerCase()).toContain("prontuário");
      expect(segunda.code).toBe("item_recusado");
    }

    liberar();
    await primeira;
  });
});

describe("o carimbo velho não prende o prontuário para sempre", () => {
  it("carimbo VENCIDO é roubado, a assinatura segue e o estouro vai ao AuditLog @spec:AC-4.2.4", async () => {
    /*
     * ☠️ O cenário que a trava existe para NÃO criar: o processo que gravou o
     * carimbo morreu (deploy, lambda derrubada) e ninguém vai limpá-lo. Um
     * predicado que só olhasse a presença do campo deixaria o prontuário preso
     * para sempre — é a mesma classe do predicado do saneamento da sessão, que
     * errou duas vezes em direções opostas no sprint 2.
     */
    const { TRAVA_DA_EDICAO_MS } = await import("@/lib/trava-da-assinatura");
    const b = await bancada();
    /*
     * ☠️ IDADE LITERAL, NUNCA DERIVADA DA CONSTANTE SOB TESTE.
     *
     * A forma antiga era `Date.now() - TETO - 1_000`: ela envelhece EM FUNÇÃO
     * do teto, acompanha qualquer mutação dele e por isso nunca discorda — é a
     * doença do sobrevivente **M07** e a semente da B442. Com 24 h literais, um
     * teto inflado deixa este caso VERMELHO, que é o ponto.
     *
     * ⚠️ E 24 h só é seguro porque o teto tem trava de teto própria
     * (`assinatura-tetos-das-travas.test.ts`, ≤ 30 min). As duas se sustentam:
     * sem aquela, este literal seria um palpite.
     *
     * ⚠️ RELATIVO a `Date.now()`, nunca instante de parede absoluto — fixture
     * com data fixa comparada ao relógio é bomba-relógio, e este arquivo já
     * pagou por uma (ver o comentário de `signedAt`).
     */
    b.mundo.entry.signingStartedAt = new Date(Date.now() - 24 * 60 * 60_000);

    const r = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(r.ok, r.ok ? "" : r.error).toBe(true);

    /* O estouro é REGISTRADO — é o que transforma "sumiu" em "expirou". */
    const estouro = b.mundo.audits.find((a) => a.action === "prontuario.signing_timeout");
    expect(estouro, "o estouro do teto não foi registrado").toBeDefined();
    /* 🔴 O teto ANUNCIADO é o que a trava aplicou. Até o N2 a trilha dizia
       120 s sobre um carimbo que só vencia aos 600 s — registro que aponta
       para o lugar errado é pior que registro nenhum. */
    expect(estouro?.metadata.timeoutMs).toBe(TRAVA_DA_EDICAO_MS);
  });

  it("carimbo DENTRO do teto NÃO é roubado — e nada é registrado como estouro @spec:AC-4.2.4", async () => {
    /*
     * A metade oposta, e sem ela o caso de cima aprovaria um código que
     * roubasse SEMPRE — o que apagaria a trava da corrida inteira.
     */
    const b = await bancada();
    b.mundo.entry.signingStartedAt = new Date(Date.now() - 1_000);

    const r = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(r.ok).toBe(false);
    expect(b.mundo.cobrancas()).toBe(0);
    expect(b.mundo.audits.some((a) => a.action === "prontuario.signing_timeout")).toBe(false);
  });

  it("🔴 carimbo de 2 minutos NÃO é roubado — o teto da entry é o da cobrança (N2) @spec:AC-4.2.4", async () => {
    /*
     * ☠️ A IDADE QUE SEPARA, e ela é LITERAL.
     *
     * 121 s é logo depois do `SIGNATURE_TIMEOUT_MS` (120 s), que era o teto
     * desta trava até 29/08/2026. Com o teto antigo, uma segunda aba ROUBAVA a
     * trava aqui — e a trava da COBRANÇA, com teto de 10 min, recusava a
     * cobrança dela ao mesmo tempo. As duas afirmações do mesmo sistema eram
     * incompatíveis por 8 minutos, e nessa janela o médico editava o texto com
     * o PDF em voo.
     *
     * ⚠️ Literal e não `SIGNATURE_TIMEOUT_MS + 1_000`: derivar do número que se
     * quer provar é a doença do M07 — a fixture acompanharia a mutação.
     */
    const b = await bancada();
    b.mundo.entry.signingStartedAt = new Date(Date.now() - 121_000);

    const r = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(r.ok, "🔴 a trava da entry venceu com a assinatura ainda em voo").toBe(false);
    expect(b.mundo.cobrancas(), "🔴 SEGUNDA COBRANÇA sobre o mesmo prontuário").toBe(0);
  });
});

describe("enquanto a assinatura puder pousar, o texto NÃO se edita (N2)", () => {
  /*
   * ═════════════════════════════════════════════════════════════════════════
   * 🔴 O ACHADO N2, E O QUE ELE CUSTA
   *
   * `comDeadline` é um `Promise.race`: ele rejeita a ESPERA, e não cancela
   * nada — não há `AbortController` em ponto nenhum do caminho, e o dono
   * RECUSOU pôr um (se o POST chegou ao fornecedor, a cobrança aconteceu, e
   * abortar apagaria o nosso rastro dela — a ambiguidade que a D76 existe para
   * evitar).
   *
   * Medido pelo gate `testar-sistema:falhas`: aos 120 s o médico recebia erro,
   * o `finally` destravava a entry, a `assinarComRetomada` seguia viva, cobrava
   * e pousava — sobre um texto que o médico já tinha corrigido, porque a
   * própria frase do erro manda CONFERIR nesta tela.
   *
   * A propriedade que estes casos guardam é a decisão do dono, palavra por
   * palavra: **enquanto a assinatura puder pousar, o texto não se edita.**
   *
   * ⚠️ Eles observam pela fronteira das ACTIONS, nunca pela coluna: ler
   * `signingStartedAt` diretamente aprovaria uma trava CEGA (projeção que
   * deixasse de trazer o campo mantém a coluna certa e a trava sem enxergar).
   * O que o médico sofre é o salvamento passar — e é isso que se mede.
   */

  const IDADES_EM_QUE_A_ASSINATURA_AINDA_PODE_POUSAR = [
    /* ☠️ Literais, e a razão está no caso `121_000` acima: idade derivada da
       constante sob teste acompanha a mutação e nunca discorda (M07). */
    1_000, 119_000, 120_000, 121_000, 300_000, 599_000,
  ];

  it("ÂNCORA: sem carimbo nenhum, a correção na janela é aceita", async () => {
    /* Sem ela, todo o bloco passaria por vácuo — uma bancada que recusasse a
       edição por qualquer outro motivo (papel, autoria, janela de 30 min)
       provaria a trava sem nunca tê-la exercido. */
    const b = await bancada();
    const r = await b.prontuario.editEntryWithinWindow({
      entryId: ENTRY,
      structured: { queixaPrincipal: "dor torácica" },
    });
    expect(r.ok, r.ok ? "" : r.error).toBe(true);
  });

  it("🔴 a edição é recusada em TODA idade em que a cobrança ainda seria recusada @spec:AC-4.2.2", async () => {
    /*
     * ☠️ O DOMÍNIO É A FAIXA INTEIRA, não um ponto dela. Uma idade só provaria
     * que existe ALGUM instante travado; a SPEC cobra que não exista instante
     * NENHUM em que as duas travas discordem. `120_000` e `121_000` são as duas
     * bordas do defeito antigo, e `599_000` é a última idade antes do teto.
     */
    const b = await bancada();
    for (const idade of IDADES_EM_QUE_A_ASSINATURA_AINDA_PODE_POUSAR) {
      b.mundo.entry.signingStartedAt = new Date(Date.now() - idade);
      const r = await b.prontuario.editEntryWithinWindow({
        entryId: ENTRY,
        structured: { queixaPrincipal: `editado com ${idade} ms de carimbo` },
      });
      expect(r.ok, `🔴 a edição passou com carimbo de ${idade} ms`).toBe(false);
      /* E o texto NÃO foi gravado: a recusa é real, não cosmética. */
      expect(b.mundo.entry.content).toEqual({ queixaPrincipal: "dor" });
    }
  });

  it("e volta a ser aceita quando o carimbo passa do teto — entry presa é o defeito oposto @spec:AC-4.2.3", async () => {
    /*
     * A metade oposta, obrigatória: uma trava que nunca solta transforma todo
     * prontuário com carimbo abandonado em registro que o médico não corrige
     * mais, e o sintoma não tem log. 24 h literais, pela mesma razão do caso do
     * roubo.
     */
    const b = await bancada();
    b.mundo.entry.signingStartedAt = new Date(Date.now() - 24 * 60 * 60_000);
    const r = await b.prontuario.editEntryWithinWindow({
      entryId: ENTRY,
      structured: { queixaPrincipal: "corrigido depois do carimbo abandonado" },
    });
    expect(r.ok, r.ok ? "" : r.error).toBe(true);
  });

  it("🔴 estourado o DEADLINE, a edição continua recusada — a assinatura ainda pode pousar @spec:AC-4.2.2", async () => {
    /*
     * 🔴 O CAMINHO EXATO DO N2, ponta a ponta pelas actions.
     *
     * `requestSignature` fica pendurado (é o que acontece de verdade: o médico
     * demora no PIN, o PSC demora, a rede engasga). O nosso deadline estoura, a
     * action devolve erro — e a orquestração CONTINUA VIVA lá dentro.
     */
    let liberar = () => {};
    const preso = new Promise<void>((r) => {
      liberar = r;
    });
    const b = await bancada({ deadlineMs: 30, aoAssinar: () => preso });

    /* ÂNCORA: ANTES do deadline a edição já era recusada. Sem ela, um caso em
       que a entry nunca esteve protegida "provaria" o conserto por vácuo. */
    const emVoo = b.acoes.signProntuario({ entryId: ENTRY });
    await ate(() => b.mundo.cobrancas() > 0, "a assinatura chegar ao passo que cobra");
    const antes = await b.prontuario.editEntryWithinWindow({
      entryId: ENTRY,
      structured: { queixaPrincipal: "antes do deadline" },
    });
    expect(antes.ok, "a bancada não protegia a entry nem antes do deadline").toBe(false);

    /* O deadline estoura e a action responde ao médico. */
    const r = await emVoo;
    expect(r.ok).toBe(false);
    /*
     * ⚠️ E o que torna o estado PERIGOSO, medido: a tela não sabe de nada. A
     * continuação depois do `await comDeadline(...)` nunca roda, então
     * `icpSignedAt` e `signedPdfKey` ficam nulos — o médico lê "não assinado"
     * e o gesto seguinte, induzido pela própria frase do erro ("confira nesta
     * tela"), é corrigir a nota.
     *
     * ⛔ Nada é afirmado sobre o `code`: `signature.deadline` é classificado
     * como raio GLOBAL de propósito (ele ABORTA o lote), e o teste disso mora
     * em `packages/core/src/assinatura/falha.test.ts` — pacote dono.
     */
    expect(b.mundo.entry.icpSignedAt).toBeNull();
    expect(b.mundo.entry.signedPdfKey).toBeNull();

    /* 🔴 A PROPRIEDADE: com a assinatura ainda em voo, o texto não se edita. */
    const depois = await b.prontuario.editEntryWithinWindow({
      entryId: ENTRY,
      structured: { queixaPrincipal: "o médico corrigiu depois do erro" },
    });
    expect(
      depois.ok,
      "🔴 a EDIÇÃO passou a ser aceita com a assinatura ICP ainda em voo",
    ).toBe(false);
    expect(b.mundo.entry.content).toEqual({ queixaPrincipal: "dor" });

    liberar();
    await emVoo.catch(() => undefined);
  });

  it("🔴 o destrave de quem DESISTIU não apaga o carimbo de quem o substituiu (F3) @spec:AC-4.2.3", async () => {
    /*
     * ☠️ O COMPOSTO, e cada peça dele é correta sozinha.
     *
     * A carimba e demora. O carimbo de A envelhece além do teto. B chega e
     * ROUBA a trava — comportamento certo, entry abandonada. A desiste, e o
     * `finally` dele apaga o carimbo… de B. O resultado é a entry sem carimbo
     * com a assinatura de B em voo, e um terceiro processo livre para entrar.
     *
     * ⚠️ Este caso só discrimina porque o dublê do banco honra a cláusula
     * `where.signingStartedAt`. Até 29/08/2026 ele a IGNORAVA — reproduzindo o
     * código defeituoso —, e por isso nada aqui podia discordar.
     */
    let liberarA = () => {};
    const presoA = new Promise<void>((r) => {
      liberarA = r;
    });
    let liberarB = () => {};
    const presoB = new Promise<void>((r) => {
      liberarB = r;
    });
    let volta = 0;
    const b = await bancada({
      aoAssinar: async () => {
        if (volta++ === 0) {
          /* ⚠️ A tem de FALHAR, não concluir. Se ela concluísse, a entry
             ficaria `signedPdfKey` preenchida e a edição seria recusada pela
             trava dos 30 min (`prontuarioLock`) — o caso ficaria verde sem
             nunca tocar a trava da corrida. Medido: com A concluindo, a
             sabotagem do destrave incondicional SOBREVIVIA. */
          await presoA;
          throw new Error("A desistiu depois de o carimbo dela envelhecer");
        }
        return presoB;
      },
    });

    const a = b.acoes.signProntuario({ entryId: ENTRY });
    await ate(() => b.mundo.cobrancas() > 0, "A chegar ao passo que cobra");

    /* O carimbo de A envelhece além do teto (o processo dele "morreu"). */
    b.mundo.entry.signingStartedAt = new Date(Date.now() - 24 * 60 * 60_000);
    /* ⚠️ Conteúdo DIFERENTE para B: com o mesmo texto, a idempotência da 4.1
       devolveria a linha de A e B nem disputaria a trava da cobrança — o caso
       mediria outra coisa. É o TEXTO que muda, que é o caminho pelo qual os
       bytes mudam de verdade: chave nova, PDF regerado, outro `sourceSha256`. */
    b.mundo.entry.contentHash = "hash-do-texto-que-B-assina";

    const segunda = b.acoes.signProntuario({ entryId: ENTRY });
    await ate(() => b.mundo.cobrancas() > 1, "B roubar a trava e chegar ao passo que cobra");
    const carimboDeB = b.mundo.entry.signingStartedAt;
    expect(carimboDeB, "B não chegou a tomar a trava: o caso não mediu nada").not.toBeNull();

    /* A desiste. O `finally` dele roda com o carimbo DELE. */
    liberarA();
    await a;

    /* 🔴 A PROPRIEDADE, medida pela action: com B em voo, a edição continua
       recusada — o carimbo de B sobreviveu ao destrave de A. */
    const r = await b.prontuario.editEntryWithinWindow({
      entryId: ENTRY,
      structured: { queixaPrincipal: "editado enquanto B assina" },
    });
    expect(r.ok, "🔴 o destrave de A apagou o carimbo de B").toBe(false);

    liberarB();
    await segunda;
  });
});

describe("o perfil ICP que chega ao provedor é o do ARTEFATO (M47/M48)", () => {
  /*
   * ═════════════════════════════════════════════════════════════════════════
   * ☠️ TRAVA CEGA, E NÃO VÁCUO — a distinção decide o conserto
   *
   * O gate de discriminação mediu que as duas actions EXECUTAM (12 e 24 mortes
   * nas âncoras). O que não existia era asserção sobre o perfil: trocar
   * `SIGNATURE_PROFILE_BY_KIND[doc.kind]` por `SIGNATURE_PROFILE_BY_KIND
   * .PRONTUARIO` fazia `RECEITA`, `ATESTADO` e `PEDIDO_EXAME` serem assinados
   * com o perfil do prontuário e **nada acendia**.
   *
   * ⛔ E não é teste frouxo: é assinatura ICP-Brasil com o perfil ERRADO, sobre
   * um PDF que não se reescreve (invariante 6) nem se apaga (invariante 4). O
   * perfil decide o que a assinatura atesta — a diferença entre `AD_RB` e
   * `AD_RT` é o carimbo do tempo, e é ela que a guarda de 20 anos cobra (gap
   * G1).
   *
   * ⚠️ Hoje os quatro artefatos mapeiam para `AD_RB` (D51), então uma asserção
   * sobre o VALOR não pode discordar da mutação. A bancada injeta um mapa
   * INJETIVO — a razão longa está no docblock de `perfilPorKind`.
   */
  const PERFIL_INJETIVO = {
    RECEITA: "AD_RB",
    ATESTADO: "AD_RV",
    PEDIDO_EXAME: "AD_RC",
    PRONTUARIO: "AD_RA",
  } as const;

  it("ÂNCORA: o mapa de PRODUÇÃO hoje não separa os kinds — por isso a bancada injeta outro", async () => {
    /*
     * ☠️ Sem esta âncora, o mapa injetivo pareceria capricho de quem escreveu o
     * teste, e a primeira pessoa a "simplificar" trocaria por
     * `SIGNATURE_PROFILE_BY_KIND` e devolveria a trava à cegueira — com a suíte
     * verde, porque o caso continuaria passando.
     *
     * ⚠️ Ela também é o alarme do dia em que a D51 mudar: quando o prontuário
     * virar `AD_RT`, este caso fica VERMELHO e alguém relê o bloco inteiro.
     */
    const { SIGNATURE_PROFILE_BY_KIND } = await import("@repo/contracts");
    const distintos = new Set(Object.values(SIGNATURE_PROFILE_BY_KIND));
    expect(distintos.size, "a D51 mudou: releia este bloco").toBe(1);
    /* E o mapa da bancada separa TODOS — senão ela não discrimina nada. */
    expect(new Set(Object.values(PERFIL_INJETIVO)).size).toBe(4);
  });

  for (const kind of ["RECEITA", "ATESTADO", "PEDIDO_EXAME"] as const) {
    it(`🔴 um ${kind} é assinado com o perfil DELE, não com o do prontuário @spec:AC-4.2.6`, async () => {
      const b = await bancada({ documentKind: kind, perfilPorKind: PERFIL_INJETIVO });
      const r = await b.acoes.signDocument({ documentId: DOC });
      expect(r.ok, r.ok ? "" : r.error).toBe(true);

      const assinatura = b.mundo.chamadas.find((c) => c.passo === "assinar");
      /* ÂNCORA ANTI-VÁCUO: sem ela, um fluxo que nem chegasse a assinar deixaria
         `profile` indefinido e a comparação passaria por ausência. */
      expect(assinatura, "não chegou ao passo que cobra: nada foi medido").toBeDefined();
      expect(assinatura?.profile, `🔴 ${kind} foi ao provedor com o perfil errado`).toBe(
        PERFIL_INJETIVO[kind],
      );
    });
  }

  it("🔴 e o PRONTUÁRIO é assinado com o dele, não com o de um documento @spec:AC-4.2.6", async () => {
    /* A metade oposta (M48): a mutação inversa, no `signProntuario`. Sem ela,
       um código que devolvesse SEMPRE o perfil do documento passaria nos três
       casos de cima. */
    const b = await bancada({ perfilPorKind: PERFIL_INJETIVO });
    const r = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(r.ok, r.ok ? "" : r.error).toBe(true);

    const assinatura = b.mundo.chamadas.find((c) => c.passo === "assinar");
    expect(assinatura, "não chegou ao passo que cobra: nada foi medido").toBeDefined();
    expect(assinatura?.profile).toBe(PERFIL_INJETIVO.PRONTUARIO);
  });
});

describe("o AuditLog guarda o hash do que foi EFETIVAMENTE assinado", () => {
  it("prontuário: o `contentHash` da trilha é o SHA-256 dos bytes enviados @spec:AC-4.2.6", async () => {
    const b = await bancada();
    const r = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(r.ok, r.ok ? "" : r.error).toBe(true);

    const trilha = b.mundo.audits.find((a) => a.action === "prontuario.signed");
    expect(trilha, "a assinatura não foi registrada").toBeDefined();

    /*
     * 🔴 O hash é comparado com o SHA-256 calculado NA BANCADA a partir dos
     * mesmos bytes — fonte independente do código sob teste. Fixture escrita a
     * partir da crença do código concorda com o defeito (regra permanente), e
     * aqui a crença errada seria justamente gravar o hash do JSON.
     */
    expect(trilha?.metadata.contentHash).toBe(b.shaDoPdf);

    /* ⚠️ E NÃO é o `contentHash` da entry: são artefatos diferentes. O que a
       assinatura atesta é o PDF, não o JSON do prontuário. */
    expect(trilha?.metadata.contentHash).not.toBe(b.mundo.entry.contentHash);
  });

  it("documento: mesma propriedade, mesmo hash de origem @spec:AC-4.2.6", async () => {
    /*
     * ☠️ Os DOIS caminhos, e não um. É a lição B433/B434/B435 e a do achado M56
     * do gate de discriminação: cobrir `signProntuario` e deixar `signDocument`
     * de fora já deixou uma sabotagem passar com a suíte inteira verde.
     */
    const b = await bancada();
    const r = await b.acoes.signDocument({ documentId: DOC });
    expect(r.ok, r.ok ? "" : r.error).toBe(true);

    const trilha = b.mundo.audits.find((a) => a.action === "document.signed");
    expect(trilha?.metadata.contentHash).toBe(b.shaDoPdf);
  });
});

describe("retentar não cobra de novo", () => {
  it("depois de o download falhar, a retentativa NÃO chama o passo que cobra @spec:AC-4.2.7", async () => {
    /*
     * 🔴 A propriedade é a CONTAGEM no port, não o valor de retorno: um
     * conserto que devolvesse o PDF certo cobrando duas vezes passaria em
     * qualquer asserção de retorno e custaria uma assinatura ICP real.
     */
    let falhas = 0;
    const b = await bancada({
      aoBaixar: () => {
        /* Só a PRIMEIRA volta falha; a segunda precisa conseguir baixar, senão
           o caso mediria "não cobrou porque nem chegou lá". */
        if (falhas++ === 0) throw new Error("o S3 recusou a gravação");
      },
    });

    const primeira = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(primeira.ok).toBe(false);
    expect(b.mundo.cobrancas()).toBe(1);

    const segunda = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(segunda.ok, segunda.ok ? "" : segunda.error).toBe(true);

    /* Duas tentativas, UMA cobrança. */
    expect(b.mundo.cobrancas()).toBe(1);
    /* E dois downloads: a segunda volta fez trabalho, não passou reto. */
    expect(b.mundo.chamadas.filter((c) => c.passo === "baixar").length).toBe(2);
  });
});

describe("sem crédito no PSC: o médico é orientado e o dono é avisado", () => {
  it("o médico lê a frase que aponta para o PROVEDOR dele, não para o nosso suporte @spec:AC-4.2.8", async () => {
    const b = await bancada();
    /*
     * ☠️ O ERRO NASCE DO `nucleo` QUE A BANCADA IMPORTOU, e não de um import
     * feito antes dela. `vi.resetModules()` produz DUAS cópias de cada classe, e
     * `instanceof` entre grafos diferentes é sempre falso — a primeira versão
     * deste caso reprovou código CORRETO por isso, com a frase genérica no
     * lugar da copy da 2.3. É um furo declarado do repositório, e ele mordeu
     * aqui.
     */
    b.mundo.aoAssinar = () => {
      throw new b.nucleo.SignatureNoCreditsError();
    };
    const { mensagemSemCreditoNoPsc } = await import("@repo/contracts");

    const r = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(r.ok).toBe(false);
    if (r.ok) return;

    /*
     * ⚠️ A frase é comparada com a CONSTANTE do `@repo/contracts`, não com um
     * literal digitado aqui. Copy é de produto e muda; o que não pode mudar é
     * a action deixar de usar a copy da 2.3 e passar a inventar a própria.
     */
    expect(r.error).toBe(mensagemSemCreditoNoPsc("BIRDID"));
    /* E ela NÃO manda falar com a Zyma: a conta é do médico (D58). */
    expect(r.error.toLowerCase()).not.toContain("suporte da zyma");
  });

  it("o dono é alertado — a conta parada bloqueia trabalho clínico @spec:AC-4.2.8", async () => {
    /*
     * ☠️ O alerta é medido no CANAL, não na existência de uma chamada minha: o
     * `captureIssue` deste app escreve no logger antes de tocar o Sentry, e é
     * esse o rastro que existe em dev. Espionar `console.error` seria frágil;
     * espionar o logger do subsistema é onde a decisão passa.
     */
    const b = await bancada();
    /* Ver o caso acima: o erro tem de vir do grafo da bancada. */
    b.mundo.aoAssinar = () => {
      throw new b.nucleo.SignatureNoCreditsError();
    };
    const obs = await import("@/lib/observability");
    const espiao = vi.spyOn(obs.log.assinatura, "error").mockImplementation(() => {});

    try {
      await b.acoes.signProntuario({ entryId: ENTRY });

      const alertas = espiao.mock.calls.filter((c) =>
        String(c[0]).includes("sem crédito"),
      );
      expect(alertas.length, "o dono não foi alertado").toBeGreaterThan(0);

      /* ⛔ E o alerta não carrega dado do paciente — só ids e o PSC. */
      const campos = JSON.stringify(alertas[0]?.[2] ?? {});
      expect(campos).not.toContain("Maria Silva");
      expect(campos).toContain("BIRDID");
    } finally {
      espiao.mockRestore();
    }
  });

  it("ÂNCORA: sem o 212, NÃO há alerta ao dono @spec:AC-4.2.8", async () => {
    /* Um alerta disparado em toda falha seria ruído, e um espião que casasse
       qualquer chamada aprovaria isso. */
    const b = await bancada({
      aoAssinar: () => {
        throw new TypeError("fetch failed");
      },
    });
    const obs = await import("@/lib/observability");
    const espiao = vi.spyOn(obs.log.assinatura, "error").mockImplementation(() => {});
    try {
      await b.acoes.signProntuario({ entryId: ENTRY });
      expect(
        espiao.mock.calls.filter((c) => String(c[0]).includes("sem crédito")).length,
      ).toBe(0);
    } finally {
      espiao.mockRestore();
    }
  });
});

describe("o teto de assinaturas por médico conta o ATO COBRADO", () => {
  it("20 assinaturas passam; a 21ª é recusada com mensagem clara @spec:AC-4.2.9", async () => {
    const b = await bancada();

    /* Cada volta assina um alvo DIFERENTE — senão a idempotência da 4.1
       reaproveitaria a linha e as voltas 2..20 não cobrariam nada, e o caso
       mediria o teto sem nunca o alcançar. */
    for (let i = 0; i < 20; i++) {
      b.mundo.entry.signedPdfKey = null;
      b.mundo.entry.icpSignedAt = null;
      /* 🔴 TEXTO diferente a cada volta = PDF regerado = `sourceSha256`
         diferente = ato cobrado. Com o MESMO texto, a idempotência da 4.1
         reaproveitaria a linha e as voltas 2..20 não cobrariam nada — o caso
         mediria o teto sem nunca o alcançar. Foi assim que a primeira versão
         dele leu 1 onde esperava 20, e de novo quando o storage da bancada
         passou a honrar a chave. */
      b.mundo.entry.contentHash = `hash-do-texto-${i}`;
      const r = await b.acoes.signProntuario({ entryId: ENTRY });
      expect(r.ok, `volta ${i + 1}: ${r.ok ? "" : r.error}`).toBe(true);
    }
    expect(b.mundo.cobrancas()).toBe(20);

    b.mundo.entry.signedPdfKey = null;
    b.mundo.entry.icpSignedAt = null;
    /* ⚠️ Conteúdo NOVO também na 21ª. Repetir o texto da 20ª faria a retomada
       da 4.1 devolver sucesso sem cobrar — e o caso leria "passou" achando que
       o teto falhou, quando o que falhou seria a bancada. */
    b.mundo.entry.contentHash = "hash-do-texto-da-vigesima-primeira";
    const vinteEUm = await b.acoes.signProntuario({ entryId: ENTRY });

    expect(vinteEUm.ok).toBe(false);
    if (!vinteEUm.ok) {
      /* A frase diz o que houve e o que fazer — não é "erro inesperado". */
      expect(vinteEUm.error.toLowerCase()).toContain("aguarde");
    }
    /* 🔴 E o 21º NÃO chegou a cobrar: o portão fica ANTES do passo que gasta. */
    expect(b.mundo.cobrancas()).toBe(20);
  });

  it("um LOTE de 4 artefatos cabe folgado no teto — 12 idas de rede, 4 atos @spec:AC-4.2.9", async () => {
    /*
     * ⚠️ O criterion cobra isto explicitamente: *"o teto tem de comportar um
     * lote de 4 artefatos E a retentativa dele, sem o produto disparar a
     * própria trava"*. Contar requisição HTTP em vez de ato cobrado reprovaria
     * o lote no terceiro documento.
     */
    const b = await bancada();
    for (let i = 0; i < 4; i++) {
      b.mundo.entry.signedPdfKey = null;
      b.mundo.entry.icpSignedAt = null;
      b.mundo.entry.contentHash = `hash-do-texto-do-lote-${i}`;
      const r = await b.acoes.signProntuario({ entryId: ENTRY });
      expect(r.ok, r.ok ? "" : r.error).toBe(true);
    }

    /* 4 atos cobrados, 12 idas de rede. */
    expect(b.mundo.cobrancas()).toBe(4);
    expect(b.mundo.chamadas.length).toBe(12);

    /* E ainda cabe a retentativa inteira do lote — 8 atos, longe dos 20. */
    for (let i = 0; i < 4; i++) {
      b.mundo.entry.signedPdfKey = null;
      b.mundo.entry.icpSignedAt = null;
      b.mundo.entry.contentHash = `hash-do-texto-da-retentativa-${i}`;
      const r = await b.acoes.signProntuario({ entryId: ENTRY });
      expect(r.ok, r.ok ? "" : r.error).toBe(true);
    }
    expect(b.mundo.cobrancas()).toBe(8);
  });

  it("a RETOMADA não consome o teto — a assinatura dela já foi paga @spec:AC-4.2.9", async () => {
    /*
     * ☠️ Sem isto, o médico bateria no NOSSO limite tentando recuperar o que já
     * pagou: 20 retentativas de download queimariam a janela inteira sem
     * cobrar assinatura nenhuma.
     */
    let falhas = 0;
    const b = await bancada({
      aoBaixar: () => {
        if (falhas++ === 0) throw new Error("o S3 recusou");
      },
    });
    await b.acoes.signProntuario({ entryId: ENTRY });

    /* 19 retomadas seguidas do MESMO conteúdo: se consumissem o teto, a
       última seria recusada. */
    for (let i = 0; i < 19; i++) {
      b.mundo.entry.signedPdfKey = null;
      b.mundo.entry.icpSignedAt = null;
      const r = await b.acoes.signProntuario({ entryId: ENTRY });
      expect(r.ok, `retomada ${i + 1}: ${r.ok ? "" : r.error}`).toBe(true);
    }
    expect(b.mundo.cobrancas()).toBe(1);
  });
});

/* ═══════ A TRILHA DO ÓRFÃO E O ENDEREÇO DOS ARTEFATOS PAGOS ═══════ */

/**
 * ☠️ AS DUAS ORIGENS DO ÓRFÃO, E ESTE ARQUIVO PRECISA DAS DUAS.
 *
 * O achado N7 (B474) existia em UMA delas e não na outra — e foi o contraste
 * que provou que era defeito, não desenho. Uma trava montada sobre a origem
 * certa aprovaria a errada para sempre: é a regra permanente do `AGENTS.md`
 * sobre varrer TODO o domínio da propriedade, aqui com um domínio de dois.
 *
 * ⚠️ Nas duas, a divergência é produzida mudando o `contentHash` DIRETO, nunca
 * envelhecendo carimbo. Forjar o relógio para reabrir a edição torna o destrave
 * um no-op (o `finally` é condicional ao carimbo desta execução, conserto do
 * F3), e aí o caso mede a fixture em vez do produto.
 */
const TEXTO_CORRIGIDO = {
  hash: "hash-do-texto-que-o-medico-corrigiu",
  content: { queixaPrincipal: "texto CORRIGIDO pelo médico" },
};

const ORIGENS_DO_ORFAO = [
  {
    motivo: "texto_mudou_antes_de_assinar",
    /* A execução anterior pagou e morreu no download; o médico corrige o texto e
       manda assinar de novo. O código chama este de "o caminho MAIS COMUM". */
    montar: async () => {
      let falhas = 0;
      const b = await bancada({
        aoBaixar: () => {
          if (falhas++ === 0) throw new Error("o S3 recusou a gravação");
        },
      });
      const textoAtestado = b.mundo.entry.contentHash;
      const primeira = await b.acoes.signProntuario({ entryId: ENTRY });
      expect(primeira.ok, "a primeira assinatura devia ter falhado no download").toBe(false);
      b.mundo.entry.contentHash = TEXTO_CORRIGIDO.hash;
      b.mundo.entry.content = { ...TEXTO_CORRIGIDO.content };
      await b.acoes.signProntuario({ entryId: ENTRY });
      return { b, textoAtestado };
    },
  },
  {
    motivo: "texto_mudou_antes_de_pousar",
    /* A janela de DENTRO de uma execução: o PDF já está com o provedor e o texto
       muda antes de o `icpSignedAt` ser gravado. */
    montar: async () => {
      const holder: { b?: Awaited<ReturnType<typeof bancada>> } = {};
      const b = await bancada({
        aoBaixar: () => {
          const bb = holder.b!;
          bb.mundo.entry.contentHash = TEXTO_CORRIGIDO.hash;
          bb.mundo.entry.content = { ...TEXTO_CORRIGIDO.content };
        },
      });
      holder.b = b;
      const textoAtestado = b.mundo.entry.contentHash;
      const r = await b.acoes.signProntuario({ entryId: ENTRY });
      expect(r.ok, "o pouso devia ter sido recusado").toBe(false);
      return { b, textoAtestado };
    },
  },
] as const;

describe("a trilha da assinatura órfã diz a VERDADE sobre qual texto foi pago", () => {
  for (const origem of ORIGENS_DO_ORFAO) {
    it(`🔴 ${origem.motivo}: a linha nomeia o texto que a assinatura PAGA cobre @spec:AC-4.2.3`, async () => {
      /*
       * ═══════════════════════════════════════════════════════════════════════
       * 🔴 A PROPRIEDADE (achado N7 / B474), e ela não fala de campo nenhum:
       *
       *   *o `textoAtestado` é o hash do texto que a assinatura PAGA realmente
       *   cobre, e os dois lados da divergência são necessariamente diferentes.*
       *
       * ☠️ A trava anterior conferia `toBeDefined()` e o `motivo` — cobrava que
       * o campo EXISTISSE, nunca que ele dissesse a verdade. É a classe da
       * B432/D68: seis gates aprovaram um rodapé que afirmava estar assinado
       * porque todos conferiram se a frase existia. Medido nesta origem:
       * `textoAtestado` e `textoAgora` saíam com o MESMO valor (`62eb1d41…`), e
       * o texto que a assinatura paga cobre (`300e40c2…`) não aparecia em campo
       * nenhum.
       */
      const { b, textoAtestado } = await origem.montar();

      /* ÂNCORA DO CUSTO: existe assinatura PAGA. Sem ela o caso mediria uma
         trilha sobre um episódio que não gastou nada, e a palavra "órfã"
         perderia o sentido. */
      expect(b.mundo.cobrancas(), "âncora do custo: nada foi cobrado").toBeGreaterThan(0);

      const orfas = b.mundo.audits.filter(
        (a) => a.action === "prontuario.signature_orphaned",
      );
      expect(orfas.length, "a assinatura paga não foi registrada na trilha").toBe(1);
      const linha = orfas[0]!.metadata;
      expect(linha.motivo).toBe(origem.motivo);

      /* 🔴 O texto atestado é o que a assinatura paga cobre — não o de agora. */
      expect(linha.textoAtestado, "a trilha nomeia o texto errado").toBe(textoAtestado);
      expect(linha.textoAgora, "o lado 'agora' não é o texto do registro").toBe(
        b.mundo.entry.contentHash,
      );
      /* 🔴 E os dois lados são NECESSARIAMENTE diferentes: iguais significariam
         que não houve divergência, e então a linha não deveria existir. */
      expect(linha.textoAgora).not.toBe(linha.textoAtestado);

      /*
       * 🔴 E A LINHA NOMEIA A ASSINATURA PAGA — o identificador que permite
       * reconciliar contra a fatura do provedor. Ele é o da tentativa que cobre
       * EXATAMENTE os bytes atestados: a correspondência é conferida aqui, e
       * não aceita como palavra do código.
       */
      const tentativa = [...b.mundo.tentativas.values()].find(
        (t) => t.sourceSha256 === linha.sourceSha256,
      ) as { transactionId: string | null } | undefined;
      expect(tentativa, "o SHA da trilha não corresponde a tentativa nenhuma").toBeDefined();
      expect(linha.signatureId, "a linha não nomeia a assinatura paga").not.toBeNull();
      expect(linha.signatureId).toBe(tentativa?.transactionId);
    });
  }

  it("🔴 sem os bytes atestados, a linha NÃO inventa um identificador @spec:AC-4.2.3", async () => {
    /*
     * ═════════════════════════════════════════════════════════════════════════
     * 🔴 A LIÇÃO DA B474 NA FORMA MAIS PURA: *identificador adivinhado é pior
     * que identificador ausente*, porque parece resposta.
     *
     * QUAL assinatura paga é a órfã se decide pelo SHA dos bytes que ela
     * cobre — o unique da 4.1 é `(tenant, kind, targetId, sourceSha256)`.
     * Quando esses bytes não podem ser lidos (o storage fora do ar, uma chave em
     * formato antigo), a resposta honesta é `null`: a linha continua declarando
     * que existe assinatura paga sem registro, e **não nomeia nenhuma**. Cair
     * numa busca larga — "a linha paga mais recente deste artefato" — devolveria
     * o `transactionId` de OUTRO episódio, e a trilha voltaria a mentir com
     * outra cara.
     *
     * ⚠️ E a linha é escrita assim mesmo. A falha em IDENTIFICAR não pode
     * apagar a declaração: os dois hashes, que são o coração do registro, não
     * dependem do storage.
     */
    let falhas = 0;
    const b = await bancada({
      aoBaixar: () => {
        if (falhas++ === 0) throw new Error("o S3 recusou a gravação");
      },
    });
    const textoAtestado = b.mundo.entry.contentHash;
    const primeira = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(primeira.ok).toBe(false);
    expect(b.mundo.cobrancas(), "âncora do custo: a primeira foi paga").toBe(1);

    /* O storage perde o objeto atestado — é o que o `try/catch` de
       `reconstruirOAtestado` existe para tratar, e nada mais no caso muda. */
    const chaveAtestada = b.mundo.entry.pdfKey!;
    expect(chaveAtestada, "âncora: não há chave atestada para tornar ilegível").toBeTruthy();
    b.mundo.objetos.delete(chaveAtestada);

    b.mundo.entry.contentHash = TEXTO_CORRIGIDO.hash;
    b.mundo.entry.content = { ...TEXTO_CORRIGIDO.content };
    await b.acoes.signProntuario({ entryId: ENTRY });

    const orfa = b.mundo.audits.find((a) => a.action === "prontuario.signature_orphaned");
    expect(orfa, "a falha ao IDENTIFICAR apagou a declaração inteira").toBeDefined();
    /* O hash do texto atestado NÃO depende dos bytes: ele vem da chave. */
    expect(orfa?.metadata.textoAtestado).toBe(textoAtestado);
    expect(orfa?.metadata.textoAgora).not.toBe(orfa?.metadata.textoAtestado);
    /* 🔴 E o que dependia dos bytes sai NULO — nunca um palpite. */
    expect(orfa?.metadata.sourceSha256).toBeNull();
    expect(
      orfa?.metadata.signatureId,
      "a trilha inventou um identificador que não conferiu",
    ).toBeNull();
    expect(orfa?.metadata.tentativaId).toBeNull();
  });

  it("🔴 reimprimir o PDF de um texto velho SEM cobrança não registra órfão (S4/Q09)", async () => {
    /*
     * ☠️ A METADE NEGATIVA DO DOMÍNIO, e ela faltava inteira: as travas acima
     * afirmam que o órfão EXISTE quando deve; nenhuma afirmava que ele NÃO
     * existe quando ninguém pagou. Sem esta, apagar a pergunta que separa órfão
     * de ruído (`assinaturaPagaPendente`) passa verde — medido pelo gate
     * `testar-sistema:discriminacao` (achado `Q09`).
     *
     * O docblock da própria função diz o que se perde: *"órfão de mentira na
     * trilha gasta a atenção que o órfão de verdade vai precisar"*. Reimprimir
     * um PDF porque o texto mudou é ROTINA — só é órfão quando alguém pagou por
     * aquela versão.
     */
    const CHAVE_VELHA =
      "documents/org_1/prontuario/entry_1-hash-de-uma-versao-anterior.pdf";
    const b = await bancada();
    /* Uma entry que já teve PDF gerado para outra versão do texto — e nenhuma
       assinatura paga em lugar nenhum. */
    b.mundo.entry.pdfKey = CHAVE_VELHA;

    const r = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(r.ok, r.ok ? "" : r.error).toBe(true);

    /* ÂNCORA: a reimpressão ACONTECEU. Sem ela, um caminho que nem chegasse a
       comparar as chaves passaria por vácuo. */
    expect(b.mundo.entry.pdfKey, "o PDF velho foi reaproveitado: nada divergiu").not.toBe(
      CHAVE_VELHA,
    );
    expect(b.mundo.cobrancas(), "âncora: a assinatura desta versão aconteceu").toBe(1);

    /* 🔴 A propriedade: trilha de órfão só existe quando alguém pagou. */
    expect(
      b.mundo.audits.filter((a) => a.action === "prontuario.signature_orphaned"),
      "registrou órfão sobre uma reimpressão que não custou nada",
    ).toEqual([]);
  });

  it("🔴 depois do órfão a entry é LIBERADA — o episódio está encerrado (S3/Q06)", async () => {
    /*
     * ☠️ O custo do N2, na janela do órfão. A assinatura paga acabou de ser
     * RECUSADA — ela não pode mais pousar, e nenhuma execução futura a retoma
     * (os bytes do texto novo têm outro SHA, logo outra linha). Segurar a entry
     * aqui a manteria 10 minutos afirmando "há assinatura em voo" sobre um
     * episódio encerrado, com o médico lendo "confira o texto e assine
     * novamente" sem poder fazer nem uma coisa nem outra.
     *
     * Medido pelo gate: inverter `umaAssinaturaPagaPodePousar = false` dentro do
     * bloco do órfão sobrevivia aos 2127 casos (achado `Q06`).
     */
    const holder: { b?: Awaited<ReturnType<typeof bancada>> } = {};
    const b = await bancada({
      aoBaixar: () => {
        const bb = holder.b!;
        bb.mundo.entry.contentHash = TEXTO_CORRIGIDO.hash;
        bb.mundo.entry.content = { ...TEXTO_CORRIGIDO.content };
      },
    });
    holder.b = b;

    const r = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(r.ok).toBe(false);
    /* ÂNCORA DO CUSTO: é uma assinatura PAGA que está sendo recusada — é isso
       que dá peso à pergunta "e agora a entry solta?". */
    expect(b.mundo.cobrancas(), "âncora do custo").toBe(1);
    expect(
      b.mundo.audits.some((a) => a.action === "prontuario.signature_orphaned"),
      "âncora: o caso não passou pelo caminho do órfão",
    ).toBe(true);

    /* 🔴 A propriedade, na coluna… */
    expect(b.mundo.entry.signingStartedAt, "a entry ficou presa depois do órfão").toBeNull();
    /* …e no que importa para o médico: ele consegue mexer no prontuário. Ler só
       a coluna aprovaria uma trava que passasse a olhar outra coisa. */
    const edicao = await b.prontuario.editEntryWithinWindow({
      entryId: ENTRY,
      structured: { queixaPrincipal: "corrigido depois do órfão" },
    });
    expect(edicao.ok, edicao.ok ? "" : edicao.error).toBe(true);
  });
});

describe("duas assinaturas pagas distintas nunca escrevem na mesma chave", () => {
  it("🔴 a assinatura órfã e a da versão nova não ocupam a MESMA chave (S1/Q03)", async () => {
    /*
     * ═══════════════════════════════════════════════════════════════════════
     * 🔴 A PROPRIEDADE (achado N8 / B475): *duas assinaturas pagas distintas
     * nunca escrevem na mesma chave.*
     *
     * ☠️ O comentário da action prometia que o artefato órfão ficava *"sem risco
     * de ser sobrescrito"* — verdade para uma versão DIFERENTE do texto, falso
     * para a MESMA versão assinada duas vezes. O gate mediu a segunda assinatura
     * apagando a primeira (`%PDF tx-1` → `%PDF tx-3`), e o registro do órfão
     * seguia apontando para bytes que não existiam mais: a palavra "recuperável"
     * da D75 virando falsa em silêncio, sobre uma assinatura ICP-Brasil real,
     * paga e irreversível.
     *
     * ⚠️ A asserção final é sobre os BYTES, não sobre a chave. Chaves diferentes
     * são o mecanismo de hoje; o que tem de ser verdade é que o artefato pago
     * continue lá, íntegro (invariantes 4 e 6).
     */
    let mudou = false;
    const holder: { b?: Awaited<ReturnType<typeof bancada>> } = {};
    const b = await bancada({
      aoBaixar: () => {
        if (mudou) return;
        mudou = true;
        const bb = holder.b!;
        bb.mundo.entry.contentHash = TEXTO_CORRIGIDO.hash;
        bb.mundo.entry.content = { ...TEXTO_CORRIGIDO.content };
      },
    });
    holder.b = b;

    /* 1. O texto muda com a assinatura em voo → órfã registrada, com o artefato
          pago no storage. */
    const primeira = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(primeira.ok).toBe(false);
    const orfa = b.mundo.audits.find((a) => a.action === "prontuario.signature_orphaned");
    const chaveDaOrfa = orfa?.metadata.signedPdfKey as string | undefined;
    expect(chaveDaOrfa, "a trilha do órfão não diz onde estão os bytes pagos").toBeTruthy();
    const bytesDaOrfa = b.mundo.objetos.get(chaveDaOrfa!);
    expect(bytesDaOrfa, "o artefato pago não chegou ao storage").toBeDefined();

    /* 2. O médico assina o texto corrigido, e essa assinatura POUSA. */
    const segunda = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(segunda.ok, segunda.ok ? "" : segunda.error).toBe(true);
    /* ÂNCORA: são DUAS assinaturas pagas distintas, não uma retomada. */
    expect(b.mundo.cobrancas(), "âncora: a segunda assinatura não foi cobrada").toBe(2);
    expect(b.mundo.entry.signedPdfKey).toBeTruthy();

    /* 🔴 O artefato pago da primeira continua lá, com os bytes DELE. */
    expect(
      b.mundo.objetos.get(chaveDaOrfa!),
      "a assinatura seguinte sobrescreveu o artefato pago do órfão",
    ).toEqual(bytesDaOrfa);
    /* E a assinatura nova tem artefato próprio, que não é o do órfão. */
    expect(b.mundo.entry.signedPdfKey).not.toBe(chaveDaOrfa);
    expect(b.mundo.objetos.get(b.mundo.entry.signedPdfKey!)).not.toEqual(bytesDaOrfa);
  });

  /**
   * ☠️ A LINHA ATESTADA QUE NINGUÉM PAGOU — o N7-c, que sobreviveu a DUAS
   * campanhas de mutação como "declarado" até a r6 provar que a razão
   * estrutural era falsa.
   *
   * A premissa dizia: *"pelo caminho do produto, a linha dos bytes atestados é
   * sempre também a mais recente"* — e esquecia que **a cobrança não anda junto
   * do render**: o `pdfKey` persiste ANTES de `assinarComRetomada`. Execução
   * que morre entre os dois (a Certillion fora do ar no `requestSignature`)
   * deixa a linha dos bytes atestados aberta e NÃO PAGA. A busca larga então
   * nomearia a transação de OUTRO episódio, onde a exata devolve `null`
   * honesto.
   *
   * A PROPRIEDADE (a mesma do `signatureId`, agora sobre o domínio inteiro):
   * **sem linha PAGA correspondente aos bytes atestados, identificador NENHUM
   * se afirma.** É a família da B432/D68 — a trilha existe para reconstruir o
   * episódio, e nomear a transação do vizinho é pior que campo nulo.
   *
   * ⚠️ O cenário só usa falhas de infra REAIS (rede no download, provedor
   * antes da cobrança) — sem relógio forjado, sem estado inalcançável.
   */
  it("🔴 linha atestada NÃO PAGA: a busca exata devolve nulo, nunca o episódio vizinho @spec:AC-4.2.3", async () => {
    const b = await bancada({
      aoBaixar: (n) => {
        if (n === 1) throw new Error("a rede caiu no download");
      },
      aoAssinar: (n) => {
        if (n === 2) throw new Error("a Certillion caiu antes de cobrar");
      },
    });

    /* ex.1 — T1 é PAGO (tx-1) e morre no download. */
    const r1 = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(r1.ok).toBe(false);
    const pagas = [...b.mundo.tentativas.values()].filter((t) => t.transactionId != null);
    expect(pagas.length, "âncora: T1 não foi pago").toBe(1);
    expect(pagas[0]!.transactionId).toBe("tx-1");

    /* ex.2 — o texto vira T2; o provedor cai DEPOIS do render e ANTES da cobrança. */
    b.mundo.entry.contentHash = "hash-T2";
    b.mundo.entry.content = { queixaPrincipal: "texto T2" };
    const r2 = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(r2.ok).toBe(false);
    const chaveDeT2 = b.mundo.entry.pdfKey;
    expect(chaveDeT2, "âncora: o pdfKey não andou para T2").toContain("hash-T2");
    const linhaDeT2 = [...b.mundo.tentativas.values()].find((t) => t.transactionId == null);
    expect(linhaDeT2, "âncora: a linha de T2 não abriu — o cenário não montou").toBeDefined();
    const shaDeT2 = linhaDeT2!.sourceSha256;

    /* ex.3 — o texto vira T3; o órfão narra os bytes de T2 (que NINGUÉM pagou). */
    b.mundo.entry.contentHash = "hash-T3";
    b.mundo.entry.content = { queixaPrincipal: "texto T3" };
    await b.acoes.signProntuario({ entryId: ENTRY });

    const orfas = b.mundo.audits.filter((a) => a.action === "prontuario.signature_orphaned");
    expect(orfas.length, "âncora: o registro de ex.3 não aconteceu").toBeGreaterThanOrEqual(2);
    const ultima = orfas[orfas.length - 1]!.metadata;
    expect(ultima.pdfKey, "âncora: o registro não é sobre os bytes de T2").toBe(chaveDeT2);
    expect(ultima.sourceSha256, "âncora: o SHA do registro não é o de T2").toBe(shaDeT2);
    /* A PROPRIEDADE: sem linha PAGA para estes bytes, identificador NENHUM. */
    expect(ultima.signatureId, "a trilha nomeou a transação de OUTRO episódio").toBeNull();
    expect(ultima.tentativaId).toBeNull();
  });

  it("🔴 o MESMO texto assinado por transações diferentes nunca compartilha endereço", async () => {
    /*
     * ☠️ A METADE QUE O CASO ACIMA NÃO ALCANÇA, e ela é a razão do conserto.
     * Lá os dois artefatos são de textos DIFERENTES — uma chave endereçada só
     * pelo texto já os separaria. O que a B475 mediu foi a colisão de duas
     * assinaturas pagas do MESMO texto, e é ela que este caso varre.
     *
     * ⚠️ O DOMÍNIO É O DOS IDENTIFICADORES DO PROVEDOR, e isso é deliberado: o
     * OpenAPI da Certillion declara `transaction_id` como `type: string` livre
     * (o exemplo é `"147169519"`, mas o contrato não promete formato nenhum).
     * Uma fixture com um identificador só provaria a propriedade num ponto do
     * domínio — a regra permanente do `AGENTS.md` — e é exatamente nos valores
     * que precisam de escape que uma sanitização não-injetiva volta a colidir.
     */
    const IDENTIFICADORES = [
      /* A forma do exemplo oficial da Certillion. */
      "147169519",
      /* A forma que o adapter mock produz. */
      "mock-tx-2f1a4c6e-9b70-4d55-8a12-0e3f7c5d9b41",
      /* Separadores que a chave precisa escapar para não virar outra estrutura. */
      "TX/2026/08/29#7",
      /* Não-ASCII: o contrato do fornecedor não o proíbe. */
      "transação-de-assinatura-áéô",
      /* Um par que só difere no que uma sanitização ingênua apagaria — se `/` e
         `#` virassem `_`, este e o de cima colidiriam, e colisão de chave É o
         defeito que esta trava existe para pegar. */
      "TX_2026_08_29_7",
    ];

    const chaves = new Map<string, string>();
    for (const id of IDENTIFICADORES) {
      const b = await bancada({ transacoes: [id] });
      const r = await b.acoes.signProntuario({ entryId: ENTRY });
      expect(r.ok, `${id}: ${r.ok ? "" : r.error}`).toBe(true);
      const chave = b.mundo.entry.signedPdfKey;
      expect(chave, `${id}: nada foi gravado`).toBeTruthy();
      /* ÂNCORA: os bytes DAQUELA assinatura estão mesmo nessa chave — sem ela,
         uma chave qualquer (inclusive uma constante) satisfaria a distinção. */
      expect(
        b.mundo.objetos.get(chave!),
        `${id}: a chave não guarda os bytes desta assinatura`,
      ).toEqual(new Uint8Array([37, 80, 68, 70, ...Buffer.from(id)]));
      chaves.set(id, chave!);
    }

    /*
     * 🔴 A PROPRIEDADE: o MESMO prontuário, o MESMO texto, assinaturas pagas
     * DISTINTAS — e nenhum par compartilha endereço.
     */
    expect(
      new Set(chaves.values()).size,
      `chaves colidiram:\n${[...chaves.values()].join("\n")}`,
    ).toBe(IDENTIFICADORES.length);
  });

  it("🔴 o texto que VOLTA a uma versão já paga retoma, não cobra de novo @spec:AC-4.2.7", async () => {
    /*
     * ═════════════════════════════════════════════════════════════════════════
     * ☠️ ESTE É O GERADOR DA B475, E ELE MORREU COM O CONSERTO DO N6.
     *
     * O caminho medido pelo gate era `T1 → T2 → T1`: o texto voltava a uma
     * versão já assinada, o PDF dela era RE-RENDERIZADO, e — com o render
     * carimbando o relógio — os bytes saíam diferentes. Bytes diferentes é
     * outro `sourceSha256`, que é outra linha de tentativa, que é **outra
     * cobrança**: `tx-1` e `tx-3` para o MESMO texto, colidindo na chave
     * endereçada só pelo texto. Era assim que uma assinatura paga apagava
     * a outra.
     *
     * Com o render determinístico, a cadeia quebra no primeiro elo: mesmo texto
     * ⇒ mesmos bytes ⇒ mesma linha ⇒ **retomada**, que não cobra.
     *
     * ⚠️ O QUE ESTE CASO GUARDA, E O QUE ELE NÃO GUARDA — importa dizer os dois.
     * Ele guarda os elos de DEPOIS: a chave do PDF endereçada pelo texto, o
     * reaproveitamento da linha paga pelo SHA, e a retomada que não cobra. Ele
     * **não** guarda o primeiro elo, o determinismo do renderizador, porque o
     * dublê daqui é função pura do texto — afirmá-lo aqui seria a bancada
     * concordando consigo mesma, que foi exatamente como o N6 atravessou. Quem
     * guarda o determinismo é `pdf-assinado-carrega-o-prontuario.test.ts`, com o
     * renderizador DE VERDADE e dois renders separados por 1,1 s reais.
     */
    let falhas = 0;
    const b = await bancada({
      aoBaixar: () => {
        if (falhas++ < 2) throw new Error("o S3 recusou a gravação");
      },
    });
    const T1 = b.mundo.entry.contentHash;

    /* 1. T1 é assinado e PAGO; o download morre. */
    await b.acoes.signProntuario({ entryId: ENTRY });
    expect(b.mundo.cobrancas(), "âncora: T1 foi pago").toBe(1);
    const chaveDoPdfDeT1 = b.mundo.entry.pdfKey;

    /* 2. O médico corrige para T2 e manda assinar: outro documento, outra
          cobrança — e o download morre de novo. */
    b.mundo.entry.contentHash = TEXTO_CORRIGIDO.hash;
    b.mundo.entry.content = { ...TEXTO_CORRIGIDO.content };
    await b.acoes.signProntuario({ entryId: ENTRY });
    expect(b.mundo.cobrancas(), "âncora: T2 é outro documento e cobra").toBe(2);
    expect(b.mundo.entry.pdfKey, "âncora: a chave do PDF acompanhou o texto").not.toBe(
      chaveDoPdfDeT1,
    );

    /* 3. E ele VOLTA para T1 — o caminho que gerava a terceira cobrança. */
    b.mundo.entry.contentHash = T1;
    b.mundo.entry.content = { queixaPrincipal: "dor" };
    const volta = await b.acoes.signProntuario({ entryId: ENTRY });

    /* ÂNCORA: o PDF de T1 foi mesmo RE-RENDERIZADO (a chave guardada era a de
       T2), que é a única situação em que o não-determinismo mordia. */
    expect(b.mundo.entry.pdfKey, "T1 não foi re-renderizado: o caso não mediu nada").toBe(
      chaveDoPdfDeT1,
    );

    /* 🔴 A PROPRIEDADE: voltar a um texto já pago NÃO gasta outra assinatura. */
    expect(volta.ok, volta.ok ? "" : volta.error).toBe(true);
    expect(b.mundo.cobrancas(), "o texto que voltou cobrou uma assinatura NOVA").toBe(2);
    /* E quem pousou foi a assinatura que T1 já tinha pago. */
    expect(b.mundo.entry.signatureId).toBe("tx-1");
    /* Uma linha de tentativa por CONTEÚDO — nunca uma por tentativa. */
    expect(b.mundo.tentativas.size, "o texto que voltou abriu linha nova").toBe(2);
  });

  it("🔴 prontuário sem `contentHash` não é assinado NEM cobrado (S2/Q05)", async () => {
    /*
     * ☠️ O bloco que recusa isto — 20 linhas de docblock que se chamam "A PEÇA
     * QUE FALTAVA NO N4-RESIDUAL" — podia ser APAGADO inteiro sem a suíte de
     * 2127 casos piscar (achado `Q05`).
     *
     * O dano é o pior do sprint: uma entry anterior ao Épico 30 (a coluna é
     * `String?` por causa dela) receberia uma assinatura ICP-Brasil real, paga e
     * irreversível que **ninguém consegue amarrar a uma versão do registro** —
     * nas palavras do próprio código, "a doença inteira".
     */
    const b = await bancada();
    b.mundo.entry.contentHash = null;

    const r = await b.acoes.signProntuario({ entryId: ENTRY });

    expect(r.ok).toBe(false);
    /* 🔴 E, sobretudo, NÃO COBROU: a recusa vem antes de qualquer coisa cara. */
    expect(b.mundo.cobrancas(), "cobrou uma assinatura ICP-Brasil real").toBe(0);
    expect(b.mundo.entry.icpSignedAt).toBeNull();
    expect(b.mundo.entry.signedPdfKey).toBeNull();

    /*
     * ÂNCORA: a MESMA bancada, com o hash de volta, assina e cobra. Sem ela, o
     * caso passaria por qualquer outra recusa — papel, autoria, sessão morta —
     * e afirmaria estar provando o bloco do `contentHash`.
     */
    const controle = await bancada();
    const ok = await controle.acoes.signProntuario({ entryId: ENTRY });
    expect(ok.ok, ok.ok ? "" : ok.error).toBe(true);
    expect(controle.mundo.cobrancas()).toBe(1);
  });
});
