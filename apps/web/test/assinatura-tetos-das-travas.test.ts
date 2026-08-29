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
import {
  TRAVA_DO_ATO_COBRADO_MS,
  assinaturaAindaPodePousar,
} from "@/lib/signature-attempt";
import { TRAVA_DA_EDICAO_MS } from "@/lib/trava-da-assinatura";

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

describe("quem decide se a trava do artefato pode ser liberada", () => {
  /*
   * ═════════════════════════════════════════════════════════════════════════
   * ☠️ A VARREDURA É DERIVADA DOS EXPORTS, NUNCA ESCRITA À MÃO
   *
   * "Conjunto derivado de lista escrita à mão é lista de desejos fantasiada de
   * trava" (regra permanente). Aqui a varredura pergunta ao MÓDULO quais classes
   * de erro ele publica, e cobra que cada uma esteja classificada. Uma classe
   * nova nasce VERMELHA — que é o comportamento que faz esta lista continuar
   * verdadeira daqui a seis meses.
   */
  const CLASSIFICACAO: Record<string, boolean> = {
    /* A recusa acontece ANTES do passo cobrado: nada em voo, a trava sai. */
    "signature.rate_limited": false,
    /* O nosso relógio desistiu; a chamada segue viva e pode cobrar. */
    "signature.deadline": true,
    /* Já cobrou, e a prova não ficou em lugar nenhum. */
    "signature.prova_perdida": true,
  };

  async function varrerClassesDeErro() {
    const modulo = await import("@/lib/signature-attempt");
    const achadas: { nome: string; codigo: string; instancia: unknown }[] = [];
    for (const [nome, valor] of Object.entries(modulo)) {
      if (typeof valor !== "function") continue;
      if (!(valor.prototype instanceof Error)) continue;
      /* O argumento extra é ignorado pelos construtores sem parâmetro; o que
         interessa é o `code`, que toda classe de domínio fixa. */
      const instancia = new (valor as new (m?: string) => Error)("mensagem qualquer");
      const codigo = (instancia as { code?: unknown }).code;
      if (typeof codigo !== "string") continue;
      achadas.push({ nome, codigo, instancia });
    }
    return achadas;
  }

  it("ÂNCORA: a varredura enxerga as classes de erro do módulo", async () => {
    /*
     * ☠️ Sem ela, um discriminador que parasse de casar devolveria lista vazia e
     * o caso de baixo ficaria VERDE POR VÁCUO — aprovando um módulo que ninguém
     * olhou. Foi assim que catorze medições desta casa quase viraram veredito
     * falso.
     */
    const achadas = await varrerClassesDeErro();
    expect(achadas.length, "a varredura não achou classe nenhuma").toBeGreaterThanOrEqual(3);
  });

  it("🔴 TODA classe de erro do módulo está classificada — a nova nasce vermelha", async () => {
    const achadas = await varrerClassesDeErro();
    const semClassificacao = achadas
      .filter((c) => !(c.codigo in CLASSIFICACAO))
      .map((c) => `${c.nome} (${c.codigo})`);
    expect(
      semClassificacao,
      "classe de erro nova: declare se a assinatura ainda pode pousar depois dela",
    ).toEqual([]);
  });

  it("🔴 e o predicado concorda com a classificação, uma a uma @spec:AC-4.2.3", async () => {
    const achadas = await varrerClassesDeErro();
    for (const c of achadas) {
      expect(assinaturaAindaPodePousar(c.instancia), `${c.nome} (${c.codigo})`).toBe(
        CLASSIFICACAO[c.codigo],
      );
    }
  });

  it("ÂNCORA: erro que não é nosso NÃO segura a trava", () => {
    /*
     * A metade oposta: um predicado que devolvesse `true` sempre prenderia a
     * entry em toda falha — inclusive na queda de rede que não cobrou nada.
     */
    expect(assinaturaAindaPodePousar(new TypeError("fetch failed"))).toBe(false);
    expect(assinaturaAindaPodePousar(null)).toBe(false);
    expect(assinaturaAindaPodePousar({ code: 301 })).toBe(false);
    expect(assinaturaAindaPodePousar({ code: "signature.no_credits" })).toBe(false);
  });
});
