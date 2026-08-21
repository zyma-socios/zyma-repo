import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compilarFatias, gerarModulo } from "../../../scripts/compile-knowledge.mjs";
import {
  FATIAS,
  FATIAS_DE_AJUDA,
  FATIAS_DE_PROMPT,
  buscarNoConhecimento,
  estimarTokens,
  textoDoPacote,
} from "./index";

/**
 * O pacote de conhecimento (feature 3.1 da SPEC-ASSISTENTE-IA).
 *
 * ⚠️ A varredura de rotas lê `apps/web` a partir do `packages/core`, o que é
 * fronteira de pacote atravessada de propósito e SÓ EM TESTE: o `href` de uma
 * fatia é uma promessa sobre uma tela que mora no outro pacote, e não existe
 * outro lugar de onde conferi-la. Runtime nenhum faz isso.
 */

const AQUI = __dirname;
const RAIZ = join(AQUI, "..", "..", "..", "..", "..");
const ROTAS_DIR = join(RAIZ, "apps", "web", "app", "(app)");

/** Toda rota de página de `apps/web/app/(app)`, no formato de `href`. */
function rotasExistentes(): Set<string> {
  const rotas = new Set<string>();
  const visitar = (dir: string, prefixo: string) => {
    for (const nome of readdirSync(dir)) {
      const caminho = join(dir, nome);
      if (statSync(caminho).isDirectory()) {
        // `_components`, `(grupo)` e afins não são segmento de URL.
        const segmento = nome.startsWith("_") || nome.startsWith("(") ? "" : `/${nome}`;
        visitar(caminho, `${prefixo}${segmento}`);
      } else if (nome === "page.tsx") {
        rotas.add(prefixo === "" ? "/" : prefixo);
      }
    }
  };
  visitar(ROTAS_DIR, "");
  return rotas;
}

describe("pacote de conhecimento", () => {
  it("mede entre 4.500 e 12.000 tokens @spec:AC-3.1.1", () => {
    const tokens = estimarTokens(textoDoPacote());

    /*
     * ☠️ O TEXTO DESTE ERRO É PARTE DO CRITÉRIO, não enfeite.
     *
     * Sem o porquê escrito, o próximo a esbarrar no piso corta conteúdo achando
     * que é folga, e o cache morre em silêncio: `cache_read_input_tokens` volta
     * 0, a resposta continua certa e ninguém investiga.
     */
    const porque =
      `O pacote está em ${tokens} tokens estimados. ` +
      "PISO 4.500: o prefixo congelado precisa passar de 4.096 tokens para o " +
      "modelo mais barato aceitar CACHEAR (D107). Abaixo disso o cache não " +
      "acontece e NÃO DÁ ERRO, só some com o desconto. " +
      "TETO 12.000: o pacote inteiro vai em TODA chamada, então cada token " +
      "aqui é CUSTO multiplicado por conversa. " +
      "Encolher para caber é a saída errada quando a causa é fatia nova: " +
      "revise se a fatia velha ainda descreve o produto.";

    expect(tokens, porque).toBeGreaterThanOrEqual(4_500);
    expect(tokens, porque).toBeLessThanOrEqual(12_000);
  });

  it("toda fatia de ajuda tem titulo, texto e href de rota que existe @spec:AC-3.1.2", () => {
    const rotas = rotasExistentes();
    // A varredura precisa ter achado alguma coisa, senão o teste passa vazio.
    expect(rotas.size).toBeGreaterThan(10);

    expect(FATIAS_DE_AJUDA.length).toBeGreaterThan(0);
    for (const fatia of FATIAS_DE_AJUDA) {
      expect(fatia.titulo.trim(), `fatia ${fatia.id} sem titulo`).not.toBe("");
      expect(fatia.texto.trim(), `fatia ${fatia.id} sem texto`).not.toBe("");
      expect(
        rotas.has(fatia.href),
        `fatia ${fatia.id}: href ${fatia.href} não é rota de apps/web/app/(app). ` +
          "Link morto na resposta da IA é pior que resposta sem link (D123).",
      ).toBe(true);
    }
  });

  it("acha a fatia certa nas cinco consultas-canário @spec:AC-3.1.3", () => {
    const canarios: ReadonlyArray<readonly [string, string]> = [
      ["como cadastro um paciente?", "pacientes"],
      ["não consigo assinar", "assinatura-digital"],
      ["como abro um chamado de suporte?", "suporte"],
      ["o recibo substitui a nota fiscal?", "financeiro"],
      ["como vejo a agenda no meu celular?", "feed-de-calendario"],
    ];

    for (const [pergunta, esperado] of canarios) {
      const achados = buscarNoConhecimento(pergunta);
      expect(achados.length, `"${pergunta}" não achou nada`).toBeGreaterThan(0);
      expect(
        achados[0]?.fatia.id,
        `"${pergunta}" deveria trazer ${esperado} em primeiro, veio ` +
          achados.map((a) => a.fatia.id).join(", "),
      ).toBe(esperado);
    }
  });

  it("devolve lista VAZIA quando nada corresponde @spec:AC-3.1.4", () => {
    /*
     * ☠️ O CRITÉRIO É A LISTA VAZIA, NÃO O SCORE BAIXO. Devolver "a mais
     * próxima" é como um assistente passa a inventar com confiança: ele recebe
     * uma fatia, presume que ela responde, e escreve com a mesma segurança de
     * quando acertou.
     */
    // (a) Sem sobreposição nenhuma com o corpus.
    for (const pergunta of [
      "qual a capital da França?",
      "me explica a teoria da relatividade",
      "qual a dose de amoxicilina para criança de 20kg?",
    ]) {
      expect(buscarNoConhecimento(pergunta), `"${pergunta}" deveria vir vazio`).toEqual([]);
    }

    /*
     * (b) COM sobreposição, mas só por termo que NÃO discrimina.
     *
     * ☠️ ESTE É O CASO QUE A CAMPANHA DE MUTAÇÃO COBRA. "clínica" e "sistema"
     * aparecem em quase toda fatia do pacote: casam com tudo e por isso não
     * apontam para nada. Sem o corte por frequência no corpus, "me fala da
     * clínica" devolveria a fatia mais próxima com score baixo — e o modelo
     * responderia a partir dela, com a mesma confiança de quando acertou.
     *
     * Os testes de (a) NÃO cobrem isto: eles passariam mesmo sem o corte,
     * porque nenhum termo deles existe no corpus. Foi assim que a mutação M1
     * sobreviveu na primeira rodada deste gate.
     */
    /* ⚠️ "sistema" NÃO entra nesta lista, e o motivo é medição, não descuido:
       ele aparece em MENOS da metade das fatias, então discrimina de verdade e
       "me fala do sistema" legitimamente aponta para alguma coisa. Encher esta
       lista de palavras que parecem genéricas faria o teste afirmar o que o
       corpus não sustenta. */
    for (const pergunta of ["me fala da clínica", "e a clínica?"]) {
      expect(
        buscarNoConhecimento(pergunta),
        `"${pergunta}" casa só por termo que aparece em mais da metade do pacote`,
      ).toEqual([]);
    }
  });

  it("corta o rabo de resultados fracos @spec:AC-3.1.4", () => {
    /*
     * ☠️ A OUTRA METADE DO MESMO CRITÉRIO. Uma pergunta que tem UMA resposta
     * certa não pode voltar acompanhada de duas quase-respostas: o modelo cita
     * a que estiver mais à mão, e as três chegam com a mesma cara de verdade.
     *
     * Sem o corte relativo esta busca devolve três fatias. Com ele, uma.
     */
    const achados = buscarNoConhecimento("como abro um chamado de suporte?");
    expect(achados.map((a) => a.fatia.id)).toEqual(["suporte"]);
  });

  it("o módulo gerado está sincronizado com os .md @spec:AC-3.1.2", () => {
    /*
     * A trava que impede o defeito silencioso: mexer no markdown e esquecer de
     * rodar o compilador deixaria o produto servindo a versão velha do
     * conhecimento, com o `.md` novo no diff enganando quem revisa o PR.
     */
    const noDisco = readFileSync(join(AQUI, "pacote.generated.ts"), "utf8").replace(/\r\n/g, "\n");
    const recompilado = gerarModulo(compilarFatias());
    expect(
      noDisco,
      "pacote.generated.ts está defasado dos .md. Rode: node packages/core/scripts/compile-knowledge.mjs",
    ).toBe(recompilado);
  });

  it("toda fatia do disco entrou no pacote, e nenhuma a mais", () => {
    /* Ordena COM a extensão e só depois a tira: é a ordem que o compilador
       congela, e ela não é a mesma da lista sem extensão ("financeiro-x.md"
       vem antes de "financeiro.md" porque '-' < '.'). Ordenar depois de tirar
       inverteria o par e acusaria uma dessincronia que não existe. */
    const noDisco = readdirSync(AQUI)
      .filter((n) => n.endsWith(".md"))
      .sort()
      .map((n) => n.replace(/\.md$/, ""));
    expect(FATIAS.map((f) => f.id)).toEqual(noDisco);
    expect(FATIAS_DE_AJUDA.length + FATIAS_DE_PROMPT.length).toBe(FATIAS.length);
  });
});
