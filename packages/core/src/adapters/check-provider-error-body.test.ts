import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  EXCECOES,
  blocosDeThrow,
  varrerFonte,
  varrerPasta,
} from "../../../../scripts/check-provider-error-body.mjs";

/*
 * ⚠️ A lint usa caminho RELATIVO ao CWD (`packages/core/src/adapters`), porque
 * ela é feita para rodar da RAIZ, pelo `pnpm lint`. O vitest do `@repo/core`
 * roda de DENTRO do pacote — então aqui o caminho se resolve a partir deste
 * arquivo, e não do CWD. Sem isto o teste passaria a varrer uma pasta que não
 * existe e daria verde por ausência, que é o modo de falha mais caro deste
 * repositório.
 */
const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const PASTA_DOS_ADAPTERS = resolve(RAIZ, "packages/core/src/adapters");

/**
 * O TESTE DA PRÓPRIA TRAVA — e por que ele existe tarde demais.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * B390 — A LINT DECIDIA PELA QUEBRA DE LINHA, NÃO PELO CÓDIGO
 *
 * `scripts/check-provider-error-body.mjs` é a trava da **B373**: o corpo da
 * resposta HTTP do provedor não entra na exceção, porque a API do Google ECOA
 * o payload em 400 de schema e o payload do `gemini-llm` é ditado clínico —
 * que ia parar em `ProntuarioDraft.errorMessage`, do lado METADADO da fronteira
 * de autorização clínica.
 *
 * Até 20/08/2026 ela fazia `split("\n")` e testava a regex LINHA A LINHA.
 * Consequência, provada por execução no gate `verificar-seguranca:full`: o
 * MESMO código, com a MESMA AST e o MESMO comportamento, recebia veredito
 * OPOSTO conforme onde o Prettier tivesse posto a quebra. Uma linha →
 * reprovava. Três linhas → `exit 0`.
 *
 * ☠️ NÃO ERA TEÓRICO: `gemini-llm.ts:363` — o site que o docblock da própria
 * lint nomeia como razão de existir — JÁ é um `throw` multilinha. Bastava
 * acrescentar `${await res.text()}` ao template que já estava lá. Inventário do
 * dia: 16 `throw` multilinha em 9 adapters fora do alcance dela.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE ESTE ARQUIVO MORA NO `@repo/core` E NÃO AO LADO DO SCRIPT
 *
 * A regra da casa é *"a trava mora no PACOTE onde o comportamento mora"*. Aqui
 * o comportamento mora em `scripts/`, que **não é um pacote e não tem runner**.
 * O compromisso, declarado em vez de escondido: o teste mora no pacote que a
 * lint VARRE (`packages/core/src/adapters`), que é (a) a pasta que a pessoa
 * está editando quando isto importa e (b) uma suíte que o CI roda desde
 * 20/08/2026. Se um dia a raiz ganhar runner, este arquivo se muda.
 *
 * ☠️ E A LIÇÃO QUE ESTE ARQUIVO É: a lint não tinha teste dela mesma, e por
 * isso o furo da linha física **sobreviveu a duas rodadas do gate que existia
 * para achá-lo**. Terceira ocorrência da família guard-que-não-vê-o-que-foi-
 * feito-para-ver (B37 → B375 → B390). Trava sem trava é decoração.
 */

/**
 * As seis variantes que o gate plantou em `gemini-llm.ts`, uma por vez.
 * `Z` é o CONTROLE: o código como ele realmente está hoje.
 *
 * ⚠️ Elas não são invenção deste teste — são a tabela §2.5 do relatório
 * `docs/gates/assistente-ia-2-verificar-seguranca-full.md`, onde a lint ATUAL
 * dava 🔴 passa-liso em B, D e E.
 */
const VARIANTES = {
  /** A · uma linha, corpo direto — a forma literal da B373. */
  A: [
    "if (!res.ok) {",
    "  throw new LLMError(`Gemini HTTP ${res.status}: ${await res.text()}`);",
    "}",
  ].join("\n"),

  /** B · o MESMO código de A, com a quebra que o Prettier põe sozinho. */
  B: [
    "if (!res.ok) {",
    "  throw new LLMError(",
    "    `Gemini HTTP ${res.status}: ${await res.text()}`,",
    "  );",
    "}",
  ].join("\n"),

  /** C · `detail` — o corpo já lido numa variável, uma linha. */
  C: [
    "const detail = await res.text();",
    "if (!res.ok) {",
    "  throw new LLMError(`Gemini HTTP ${res.status}: ${detail}`);",
    "}",
  ].join("\n"),

  /** D · o mesmo `detail`, com o throw quebrado. */
  D: [
    "const detail = await res.text();",
    "if (!res.ok) {",
    "  throw new LLMError(",
    "    `Gemini HTTP ${res.status}: ${detail}`,",
    "  );",
    "}",
  ].join("\n"),

  /** E · o corpo entrando POR DENTRO da dica de status, multilinha. */
  E: [
    "if (!res.ok) {",
    "  throw new LLMError(",
    '    `Gemini HTTP ${res.status}.${dicaDeStatusDeProvedor("gemini", res.status)}` +',
    "      `${await res.text()}`,",
    "  );",
    "}",
  ].join("\n"),

  /** E1 · a MESMA E, numa linha só. */
  E1: [
    "if (!res.ok) {",
    '  throw new LLMError(`Gemini HTTP ${res.status}.${dicaDeStatusDeProvedor("gemini", res.status)}${await res.text()}`);',
    "}",
  ].join("\n"),

  /** Z · CONTROLE — o código como está hoje, que NÃO pode acusar. */
  Z: [
    "if (!res.ok) {",
    "  throw new LLMError(",
    '    `Gemini HTTP ${res.status}.${dicaDeStatusDeProvedor("gemini", res.status)}`,',
    "  );",
    "}",
  ].join("\n"),
} as const;

describe("check-provider-error-body — a trava da B373 (B390: por BLOCO, não por linha)", () => {
  describe("as seis variantes do gate", () => {
    for (const nome of ["A", "B", "C", "D", "E", "E1"] as const) {
      it(`variante ${nome} — corpo do provedor na exceção: REPROVA`, () => {
        expect(varrerFonte(VARIANTES[nome]).length).toBeGreaterThan(0);
      });
    }

    it("variante Z (controle) — o código como está hoje NÃO acusa", () => {
      /*
       * Sem este caso, a trava poderia ser "consertada" para reprovar tudo, e
       * uma lint que acusa sempre é uma lint que ninguém lê. Falso positivo é
       * modo de falha, não excesso de zelo.
       */
      expect(varrerFonte(VARIANTES.Z)).toEqual([]);
    });
  });

  /*
   * ☠️ ESTES DOIS CASOS SÃO A B390. Eles não perguntam "acusa?" — perguntam
   * "acusa IGUAL?". É a única forma que morre quando alguém volta a varrer por
   * linha física, porque nessa volta A continua reprovando e só B/D/E caem.
   */
  describe("o veredito não pode depender de onde o Prettier quebrou a linha", () => {
    it("A e B são o MESMO código e recebem o MESMO veredito", () => {
      const a = varrerFonte(VARIANTES.A);
      const b = varrerFonte(VARIANTES.B);
      expect(a.length).toBeGreaterThan(0);
      expect(b.length).toBe(a.length);
    });

    it("E e E1 são o MESMO código e recebem o MESMO veredito", () => {
      const e = varrerFonte(VARIANTES.E);
      const e1 = varrerFonte(VARIANTES.E1);
      expect(e.length).toBeGreaterThan(0);
      expect(e1.length).toBe(e.length);
    });
  });

  describe("a segunda porta: o `cause` (o Sentry serializa a cadeia)", () => {
    it("corpo do provedor pendurado no `cause` REPROVA, mesmo multilinha", () => {
      const src = [
        "if (!res.ok) {",
        "  throw new SignatureError(",
        "    `Falha ao autenticar (HTTP ${res.status}).`,",
        "    { cause: await safeText(res) },",
        "  );",
        "}",
      ].join("\n");
      const achados = varrerFonte(src);
      expect(achados.length).toBeGreaterThan(0);
      expect(achados.some((a) => a.nome.includes("cause"))).toBe(true);
    });

    it("`cause` com erro LOCAL é a forma CERTA e NÃO acusa", () => {
      /*
       * A distinção que o padrão precisa preservar: `{ cause: error }` é o que
       * o `anthropic-assistant.ts` e o `deepgram-asr.ts` fazem de propósito —
       * erro local, sem corpo de provedor dentro. Uma trava que reprovasse isto
       * empurraria o time a apagar `cause` legítimo, que é PERDER diagnóstico.
       */
      const src = [
        "try { await x(); } catch (error) {",
        '  throw new LLMError("Falha ao estruturar a transcrição.", { cause: error });',
        "}",
      ].join("\n");
      expect(varrerFonte(src)).toEqual([]);
    });
  });

  describe("o extrator de blocos", () => {
    it("acha o throw multilinha e reporta a linha do `throw`, não a do fechamento", () => {
      const src = ["const a = 1;", "const b = 2;", "throw new LLMError(", '  "x",', ");"].join("\n");
      const blocos = blocosDeThrow(src);
      expect(blocos).toHaveLength(1);
      expect(blocos[0]?.linha).toBe(3);
    });

    it("não se perde com parêntese DENTRO de string ou de template", () => {
      /*
       * O parser é de chaves, não de JavaScript. Este caso trava o mínimo que
       * ele precisa acertar para não fechar o bloco cedo demais e virar
       * cego — que seria um falso NEGATIVO silencioso, o pior dos dois.
       */
      const src = [
        "throw new LLMError(",
        '  `Gemini HTTP ${res.status} (o provedor recusou) ${await res.text()}`,',
        ");",
      ].join("\n");
      expect(varrerFonte(src).length).toBeGreaterThan(0);
    });

    it("um arquivo sem `throw` nenhum devolve zero blocos", () => {
      expect(blocosDeThrow("export const x = 1;\n")).toEqual([]);
    });
  });

  describe("a árvore real", () => {
    it("os adapters de hoje passam — nenhum falso positivo em produção", () => {
      const { achados } = varrerPasta(PASTA_DOS_ADAPTERS);
      expect(achados).toEqual([]);
    });

    it("o `bry-signature.ts` está em EXCECOES com o motivo ESCRITO, e a exceção esconde 4 achados REAIS", () => {
      /*
       * ⚠️ ESTE CASO É A DÍVIDA DA B374 COM NOME. Ele afirma duas coisas que
       * precisam continuar verdadeiras juntas:
       *
       *  (1) a exceção existe e diz POR QUE (silêncio vira esquecimento);
       *  (2) ela esconde detecção REAL, não ausência — se alguém consertar os 4
       *      sites, ou o arquivo sair pela SPEC-ICP-CERTILLION, este caso fica
       *      vermelho e MANDA tirar a exceção. É assim que a dívida morre junto
       *      com o arquivo em vez de sobreviver a ele.
       */
      const motivo = EXCECOES.get("bry-signature.ts");
      expect(motivo).toBeTruthy();
      expect(motivo).toMatch(/B374/);

      const achados = varrerFonte(
        readFileSync(resolve(PASTA_DOS_ADAPTERS, "bry-signature.ts"), "utf8"),
      );
      expect(achados).toHaveLength(4);
      expect(achados.every((a) => a.nome.includes("cause"))).toBe(true);
    });
  });
});
