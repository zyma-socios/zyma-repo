import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FATIAS } from "./knowledge/index";
import {
  montarEnvelopeDeContexto,
  montarSystemPrompt,
  registroDoCargo,
} from "./system-prompt";

/** A voz da Zyma IA (feature 3.4 da SPEC-ASSISTENTE-IA, D125/D124/D127). */

const KNOWLEDGE = join(__dirname, "knowledge");
const voz = () => readFileSync(join(KNOWLEDGE, "voz.md"), "utf8").replace(/\r\n/g, "\n");
const recusas = () => readFileSync(join(KNOWLEDGE, "recusas.md"), "utf8").replace(/\r\n/g, "\n");

/** Os quatro rótulos, escritos UMA vez aqui e conferidos nos dois lados. */
const REGISTROS = [
  "Profissional de saúde",
  "Recepção",
  "Gestão",
  "Gestão e atendimento na mesma pessoa",
] as const;

afterEach(() => {
  vi.useRealTimers();
});

describe("voz da Zyma IA", () => {
  it("voz.md traz os cinco traços com exemplo BOM e RUIM lado a lado @spec:AC-3.4.1", () => {
    const texto = voz();
    const tracos = texto.match(/^## \d\./gm) ?? [];
    expect(tracos.length, "os cinco traços da D125 têm que estar todos").toBe(5);

    /* Um par por traço: o exemplo positivo pesa mais que a proibição, e é por
       isso que a régua exige o BOM ao lado do RUIM em vez de uma lista de
       "não faça". */
    const bons = texto.match(/^BOM: /gm) ?? [];
    const ruins = texto.match(/^RUIM: /gm) ?? [];
    expect(bons.length, "cada traço precisa de um exemplo BOM").toBeGreaterThanOrEqual(5);
    expect(ruins.length, "cada traço precisa de um exemplo RUIM ao lado").toBeGreaterThanOrEqual(5);
  });

  it("🔴 o prefixo é byte a byte idêntico entre cargos @spec:AC-3.4.2", () => {
    /*
     * ☠️ ESTE É O TESTE QUE SEGURA O CUSTO DO PRODUTO.
     *
     * Prefixo que varia por papel é cache nenhum (D107), e o sintoma é mudo: a
     * resposta continua certa, `cache_read_input_tokens` volta 0 e a conta
     * multiplica. Quem passar a receber o cargo em `montarSystemPrompt()` mata
     * este teste, que é exatamente o serviço dele.
     */
    const comum = { clinica: "Clínica Vida", agora: "21/08/2026 09:30" };
    const medico = {
      system: montarSystemPrompt(),
      envelope: montarEnvelopeDeContexto({ ...comum, memberRole: "MEDICO" }),
    };
    const secretaria = {
      system: montarSystemPrompt(),
      envelope: montarEnvelopeDeContexto({ ...comum, memberRole: "SECRETARIA" }),
    };

    expect(medico.system).toBe(secretaria.system);
    expect(Buffer.from(medico.system, "utf8").equals(Buffer.from(secretaria.system, "utf8"))).toBe(
      true,
    );

    /*
     * ☠️ A ARIDADE É A TRAVA DE VERDADE, e ela vem de uma mutação que
     * SOBREVIVEU: comparar duas chamadas seguidas não prova invariância nenhuma
     * quando a variação é rápida — `PREFIXO_CONGELADO + Date.now()` devolve a
     * mesma coisa duas vezes dentro do mesmo milissegundo, e o teste passava
     * verde com o cache já morto.
     *
     * Uma função que não recebe argumento não tem como variar POR PAPEL, que é
     * o defeito que a D107 teme. Quem acrescentar o parâmetro mata esta linha
     * antes de escrever a interpolação.
     */
    expect(
      montarSystemPrompt.length,
      "montarSystemPrompt passou a receber argumento. Se é o papel de quem " +
        "pergunta, pare: prefixo por papel é cache nenhum (D107), e o sintoma " +
        "é mudo — a resposta continua certa e a conta multiplica. O que varia " +
        "vai no envelope (D108).",
    ).toBe(0);

    // E o cargo chega mesmo: sem isto o teste acima passaria com envelope vazio.
    expect(medico.envelope).not.toBe(secretaria.envelope);
    expect(medico.envelope).toContain("Profissional de saúde");
    expect(secretaria.envelope).toContain("Recepção");
  });

  it("🔴 o prefixo não muda quando o RELÓGIO muda @spec:AC-3.4.2", () => {
    /*
     * A outra metade da mesma armadilha: interpolar `new Date()` no system
     * prompt é o jeito clássico de zerar o cache sem perceber. Com o relógio
     * dublado a prova é determinística, em vez de depender de os dois `it`
     * caírem em milissegundos diferentes.
     */
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-21T09:00:00Z"));
    const antes = montarSystemPrompt();
    vi.setSystemTime(new Date("2027-03-14T22:45:31Z"));
    const depois = montarSystemPrompt();
    expect(depois).toBe(antes);
  });

  it("os quatro registros estão no prefixo congelado @spec:AC-3.4.2", () => {
    const prompt = montarSystemPrompt();
    for (const registro of REGISTROS) {
      expect(prompt, `o registro "${registro}" sumiu do prefixo`).toContain(registro);
    }
  });

  it("cada registro tem ao menos duas frases-modelo próprias @spec:AC-3.4.3", () => {
    const fatia = FATIAS.find((f) => f.id === "registros-por-cargo");
    expect(fatia, "a fatia dos registros por cargo sumiu do pacote").toBeDefined();

    /* Cada seção de cargo, do rótulo até o próximo `##`, precisa de duas frases
       entre aspas. Uma frase só não modula nada: vira exemplo, não registro.
       ⚠️ A prova de que os registros são DISTINGUÍVEIS (trocar o rótulo entre
       dois deixa o texto errado) é leitura humana e roda no gate, de propósito
       — ver AC-3.4.3. */
    const secoes = fatia!.texto.split(/^## /m).slice(1);
    expect(secoes.length).toBe(4);
    for (const secao of secoes) {
      const titulo = secao.split("\n")[0];
      const frases = secao.match(/^"[^"]+"$/gm) ?? [];
      expect(frases.length, `o registro "${titulo}" tem menos de duas frases-modelo`).toBeGreaterThanOrEqual(2);
    }
  });

  it("a fatia de recusa tem as QUATRO famílias @spec:AC-3.4.5", () => {
    const texto = recusas();
    const familias = texto.match(/^## \d\./gm) ?? [];
    expect(
      familias.length,
      "faltando família de recusa. São quatro (D124 + D127): permissão, " +
        "fronteira clínica, fora de escopo do produto e fora de assunto. " +
        "A que faltar vira o buraco por onde a voz genérica volta.",
    ).toBe(4);

    // Escritas NA VOZ: primeira pessoa, e nenhuma delas em tom institucional.
    expect(texto).toMatch(/^"/m);
  });

  it("🔴 a regra de escopo da D127 está no prefixo, com a pergunta operacional @spec:AC-3.4.6", () => {
    const prompt = montarSystemPrompt();
    /*
     * ☠️ A PERGUNTA, NÃO A LISTA. Regra de escopo enunciada como lista de
     * proibições envelhece a cada assunto novo que alguém lembra; enunciada
     * como teste, cobre o que ninguém previu.
     */
    expect(prompt).toContain(
      "responder isto exige conhecer a Zyma ou algum dado desta clínica?",
    );
    expect(prompt).toContain("Você não é uma");
  });

  it("o cargo composto e o desconhecido caem no registro certo", () => {
    expect(registroDoCargo("ADMIN,MEDICO")).toBe("Gestão e atendimento na mesma pessoa");
    expect(registroDoCargo("MEDICO,ADMIN")).toBe("Gestão e atendimento na mesma pessoa");
    expect(registroDoCargo("ADMIN")).toBe("Gestão");
    expect(registroDoCargo("MEDICO")).toBe("Profissional de saúde");
    expect(registroDoCargo("SECRETARIA")).toBe("Recepção");
    /* Papel vazio ou desconhecido cai no registro de MENOR alcance, no mesmo
       espírito do `can()`, que ignora segmento desconhecido. */
    expect(registroDoCargo("")).toBe("Recepção");
    expect(registroDoCargo("FAXINEIRO")).toBe("Recepção");
  });

  it("o prefixo congelado carrega o pacote de conhecimento inteiro", () => {
    const prompt = montarSystemPrompt();
    for (const fatia of FATIAS) {
      expect(prompt, `a fatia ${fatia.id} não entrou no prefixo`).toContain(fatia.titulo);
    }
  });
});
