// @vitest-environment node
/**
 * OS TETOS DAS DUAS TRAVAS DE ARTEFATO — a relação entre eles, travada.
 *
 * Sprint 4 da `SPEC-ICP-CERTILLION`. Conserto do achado 🔴 **N2** do gate
 * `testar-sistema:falhas` (as duas travas discordavam por 8 minutos) e dos
 * sobreviventes **M06/M07** do gate `testar-sistema:discriminacao`.
 *
 * 🔴 **B424 — CONFIRA POR ARQUIVO**: a tag `@spec` (com o número do criterion)
 * não tem namespace e colide com outras SPECs. As deste arquivo são todas da
 * `SPEC-ICP-CERTILLION`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO É PURO, E POR QUE ISSO IMPORTA
 *
 * A relação entre os tetos morava numa única linha dentro de
 * `assinatura-concorrencia.db.test.ts`, atrás de `RUN_DB_TESTS=1` — e o gate de
 * discriminação mediu a consequência: **teste que não roda no CI não existe**.
 * A relação não precisa de Postgres para ser afirmada; precisa das constantes.
 * Aqui ela roda em todo PR.
 *
 * ⚠️ O que este arquivo NÃO afirma: que as ACTIONS usam estes tetos. Essa é a
 * decisão de `editEntryWithinWindow` e de `signProntuario`, e ela tem trava
 * própria em `assinatura-trava-da-corrida.test.ts`, medida pela fronteira das
 * actions. Provar o teto aqui e parar seria travar o formatador e deixar quem o
 * chama livre para chamar outra coisa (regra permanente do `AGENTS.md`).
 */
import { describe, expect, it } from "vitest";
import { SIGNATURE_TIMEOUT_MS } from "@repo/core/adapters";
import { TRAVA_DO_ATO_COBRADO_MS } from "@/lib/signature-attempt";
import { TRAVA_DA_EDICAO_MS } from "@/lib/trava-da-assinatura";
import {
  MODULOS_COM_ERRO_DE_ASSINATURA,
  varrerClassesDeErro,
} from "@/test/helpers/classes-de-erro";

/**
 * ☠️ O TETO DO TETO — literal, e literal É O PONTO.
 *
 * O sobrevivente **M07** do gate de discriminação inflou
 * `TRAVA_DO_ATO_COBRADO_MS` para o lado grande (`× 1000`) e **nada acendeu**: a
 * única trava que existia guardava uma direção (o piso), e o caso do carimbo
 * abandonado envelhecia a fixture **em função da própria constante que testa** —
 * acompanhava a mutação e nunca discordava. É a família *"o esperado recalculado
 * como o código calcula"* (semente da B442).
 *
 * ⚠️ Este número é JUÍZO DE PRODUTO, não medição, e a distinção fica escrita:
 * um artefato cujo processo morreu tem de voltar a ser assinável **dentro da
 * mesma consulta**. Passados 30 minutos o médico já está com outro paciente, e
 * "não consigo mais assinar" vira chamado de suporte sobre um estado que se
 * resolve sozinho. Subir daqui é decisão do dono, não refinamento de código —
 * e este caso é o lugar onde ela aparece.
 */
const TETO_MAXIMO_DE_UMA_TRAVA_MS = 30 * 60_000;

describe("o teto da trava do ato cobrado", () => {
  it("é MAIOR que o deadline do nosso lado @spec:AC-4.2.4", () => {
    /*
     * ⛔ A relação, e não o número. Se o carimbo vencesse antes de o nosso lado
     * desistir, outra aba roubaria a trava com a assinatura AINDA EM VOO — a F2
     * de volta, com atraso. Nenhum dos dois números foi medido (D78); a ordem
     * entre eles é obrigatória.
     *
     * ⚠️ Esta linha veio de `assinatura-concorrencia.db.test.ts`, onde ela
     * existia atrás de `RUN_DB_TESTS=1`. Foi MOVIDA, não copiada.
     */
    expect(TRAVA_DO_ATO_COBRADO_MS).toBeGreaterThan(SIGNATURE_TIMEOUT_MS);
  });

  it("🔴 é MENOR que o teto do teto — a outra direção, que faltava (M07) @spec:AC-4.2.4", () => {
    /*
     * O lado que sobreviveu à campanha de mutação. Sem ele, inflar a constante
     * deixa o artefato inassinável por dias com a suíte inteira verde — e o
     * sintoma no consultório é *"não consigo mais assinar"*, sem nada nos logs.
     */
    expect(TRAVA_DO_ATO_COBRADO_MS).toBeLessThanOrEqual(TETO_MAXIMO_DE_UMA_TRAVA_MS);
  });
});

describe("os dois tetos respondem à MESMA pergunta e não podem discordar (N2)", () => {
  /*
   * ═════════════════════════════════════════════════════════════════════════
   * 🔴 A PROPRIEDADE: enquanto a assinatura puder pousar, o texto não se edita.
   *
   * As duas travas perguntam *"ainda há assinatura que pode pousar sobre este
   * artefato?"* — uma para recusar a segunda COBRANÇA, outra para recusar a
   * EDIÇÃO. Com tetos diferentes elas respondiam diferente durante 8 minutos, e
   * nessa janela a edição era aceita com o PDF em voo.
   *
   * ⚠️ A propriedade NÃO é "os dois números são iguais". Igualdade é uma das
   * formas de satisfazê-la; um teto de edição MAIOR também satisfaz (o texto
   * ficaria travado um pouco além, sem janela). O que não pode existir é teto de
   * edição MENOR — é isso que abre a janela, e é isso que as duas direções
   * abaixo guardam.
   */

  it("🔴 o teto da EDIÇÃO nunca é menor que o da COBRANÇA — é a janela do N2 @spec:AC-4.2.2", () => {
    expect(TRAVA_DA_EDICAO_MS).toBeGreaterThanOrEqual(TRAVA_DO_ATO_COBRADO_MS);
  });

  it("e ele também respeita o teto do teto — travar a edição para sempre é o defeito oposto @spec:AC-4.2.3", () => {
    /*
     * A metade oposta, obrigatória: um teto de edição gigante satisfaria a
     * asserção de cima e prenderia o prontuário do médico por dias. Entry presa
     * é prontuário que não se corrige mais, e o sintoma não tem log.
     */
    expect(TRAVA_DA_EDICAO_MS).toBeLessThanOrEqual(TETO_MAXIMO_DE_UMA_TRAVA_MS);
  });

  it("ÂNCORA: o deadline do nosso lado continua sendo OUTRA coisa, mais curta", () => {
    /*
     * ☠️ Sem esta âncora, "os dois tetos concordam" passaria por um conserto que
     * nivelasse TUDO por baixo — os dois tetos em 120 s —, e aí a trava da
     * cobrança venceria com a assinatura em voo, que é a F2.
     *
     * Desistir de ESPERAR não é desistir da OPERAÇÃO: são três números, dois
     * iguais e um menor, e a confusão entre eles é exatamente o N2.
     */
    expect(SIGNATURE_TIMEOUT_MS).toBeLessThan(TRAVA_DA_EDICAO_MS);
  });
});

describe("o DOMÍNIO das classes de erro que a trava da entry atravessa (N4b)", () => {
  /*
   * ═════════════════════════════════════════════════════════════════════════
   * ☠️ A DERIVAÇÃO ESTAVA CERTA E O DOMÍNIO ESTAVA ERRADO
   *
   * Aqui morava uma trava de inventário que perguntava a **um** módulo
   * (`@/lib/signature-attempt`) quais classes de erro ele publica e cobrava a
   * classificação de cada uma. A forma era a certa — *"conjunto derivado, nunca
   * lista escrita à mão"* —, e mesmo assim ela guardava **3 de 23**: o `catch`
   * de `signProntuario` recebe o erro do caminho INTEIRO, e o adapter da
   * Certillion lança as 20 classes do `@repo/core`, 7 delas alcançáveis DEPOIS
   * da cobrança. Medido pelo gate `testar-sistema:falhas` (3ª rodada, N4b).
   *
   * ⛔ A CLASSIFICAÇÃO EM SI MORREU JUNTO, e não foi ampliada: classificar erro
   * por erro era o eixo errado (N4). Quem decide o destrave hoje é o FATO — *a
   * cobrança já voltou?* —, e a propriedade é varrida sobre este domínio, pela
   * ACTION, em `assinatura-trava-da-corrida.test.ts`. O que ficou aqui é a
   * ÂNCORA desse domínio: barato, roda em todo PR, e reprova no dia em que a
   * varredura encolher — que é a única forma de o sweep de lá virar vácuo sem
   * ninguém ver.
   */

  it("ÂNCORA: a varredura enxerga classes de erro nos DOIS módulos", async () => {
    /*
     * ☠️ Sem ela, um filtro que parasse de casar devolveria lista vazia e o
     * sweep da action ficaria VERDE POR VÁCUO — aprovando um domínio que
     * ninguém olhou. Por módulo e não no total: 20 classes do `@repo/core` e
     * zero do nosso lado somariam 20 e passariam por um total.
     */
    for (const modulo of MODULOS_COM_ERRO_DE_ASSINATURA) {
      const achadas = await varrerClassesDeErro([modulo]);
      expect(achadas.length, `nenhuma classe achada em ${modulo}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("🔴 o domínio é o dos DOIS módulos, não o de um — era esse o N4b @spec:AC-4.2.3", async () => {
    const soDoNossoLado = await varrerClassesDeErro(["@/lib/signature-attempt"]);
    const dominioInteiro = await varrerClassesDeErro();
    /*
     * O número que o gate mediu: 3 contra 23. A asserção é sobre a RELAÇÃO
     * (o domínio inteiro é estritamente maior), não sobre os literais — travar
     * "23" faria a classe nova de amanhã reprovar por existir, que é o oposto
     * do que uma trava de inventário serve para fazer.
     */
    expect(dominioInteiro.length).toBeGreaterThan(soDoNossoLado.length);
    expect(dominioInteiro.length).toBeGreaterThanOrEqual(20);
  });

  it("ÂNCORA: toda classe do domínio tem `code` estável — é por ele que a linha é reconciliada", async () => {
    /*
     * A metade oposta da varredura: se ela passasse a devolver objetos sem
     * `code` (ou com `code` que muda a cada construção), o sweep da action
     * lançaria erros que o `registrarErro` grava como `erro_desconhecido` e
     * ninguém notaria.
     */
    const achadas = await varrerClassesDeErro();
    for (const c of achadas) {
      expect(typeof c.codigo, `${c.nome} (${c.modulo})`).toBe("string");
      expect(c.codigo.length, `${c.nome} (${c.modulo})`).toBeGreaterThan(0);
    }
  });
});
