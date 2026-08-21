import { describe, expect, it } from "vitest";
import {
  ANO_MINIMO,
  MEDICAO_DE_RACIOCINIO_COMECOU_EM,
  descreverEscopo,
  emReais,
  explicarSemPreco,
  resolverPeriodo,
  somarPor,
  type LinhaLida,
} from "../src/ai-usage-report";

/**
 * A REDE QUE FALTAVA NO `ai-usage:report`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ELE ATRAVESSOU TRÊS GATES SEM UM ÚNICO TESTE
 *
 * E acumulou quatro defeitos (B380–B383) que **não faziam o relatório mostrar um
 * número errado**. Faziam coisa pior: faziam o leitor ler **"R$ 0,00"** onde a
 * resposta honesta era **"não sei"**. Zero com cara de resposta encerra a
 * investigação — ninguém vai atrás de um gasto que o relatório disse não existir.
 *
 * O motivo de não haver teste era estrutural, não desleixo: o script criava o
 * `PrismaClient` e chamava `process.exit` no escopo do módulo, então importá-lo
 * era executá-lo. O núcleo foi extraído para `src/ai-usage-report.ts` — que, de
 * quebra, é a primeira vez que esta lógica entra no `check-types`, porque
 * `scripts/` está FORA do `include` do `tsconfig.json` deste pacote.
 *
 * ⚠️ Nenhum caso aqui toca banco: são todos de DECISÃO. É de propósito — os
 * quatro defeitos eram de decisão, e teste atrás de `RUN_DB_TESTS=1` seria
 * cobertura que quase ninguém roda.
 */

/** 20/08/2026 12:00Z — mês corrente `2026-08` no fuso do negócio. */
const AGORA = new Date("2026-08-20T12:00:00.000Z");

function linha(over: Partial<LinhaLida> = {}): LinhaLida {
  return {
    kind: "scribe",
    provider: "gemini",
    model: "gemini-3.5-flash-lite",
    inputTokens: 323,
    outputTokens: 115,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    thinkingTokens: 0,
    costMicros: 1994,
    priceRuleId: "price-1",
    createdAt: new Date("2026-08-20T18:00:00.000Z"),
    ...over,
  };
}

describe("resolverPeriodo — B380: o argumento VAZIO escapava das duas guardas", () => {
  /*
   * ☠️ O CORAÇÃO DA B380, e a razão de estes casos existirem separados: `""` é
   * **falsy** E **não-nullish** ao mesmo tempo. O código antigo tinha duas
   * guardas, `if (argumento && …)` e `argumento ?? …`, e a string vazia furava
   * as DUAS em sentidos opostos — a validação era pulada porque ela é falsy, e o
   * padrão não era aplicado porque ela não é nullish. `period` virava `""`, a
   * consulta ia ao banco com `period: ""`, e o cabeçalho ainda imprimia
   * "(mês corrente)".
   */
  it("string vazia é RECUSADA — não vira mês corrente", () => {
    const r = resolverPeriodo("", AGORA);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erro).toMatch(/vazio/i);
  });

  it("a recusa ENSINA o caminho certo: omitir o argumento", () => {
    /*
     * Sem esta asserção, alguém "consertaria" a B380 caindo no mês corrente — o
     * que esconderia a variável que não expandiu em vez de denunciá-la. A
     * mensagem é parte do conserto, não enfeite.
     */
    const r = resolverPeriodo("", AGORA);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erro).toMatch(/OMITA o argumento/);
    expect(r.erro).toMatch(/\$MES/);
  });

  it("só espaços também é VAZIO — e recusado por essa razão, não por formato", () => {
    /*
     * ⚠️ A primeira versão deste caso só afirmava `ok === false`, e passava
     * VERDE mesmo com a guarda de vazio removida — porque `"   "` também
     * reprova no formato, ou seja, passava pela razão errada. Quem descobriu foi
     * a mutação, não a leitura. Afirmar a MENSAGEM é o que amarra a causa.
     */
    const r = resolverPeriodo("   ", AGORA);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erro).toMatch(/vazio/i);
  });

  it("argumento AUSENTE (undefined) continua caindo no mês corrente, e diz isso", () => {
    const r = resolverPeriodo(undefined, AGORA);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.period).toBe("2026-08");
    expect(r.origem).toBe("mes-corrente");
  });

  it("período válido passa e se declara vindo do ARGUMENTO", () => {
    const r = resolverPeriodo("2026-07", AGORA);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.period).toBe("2026-07");
    expect(r.origem).toBe("argumento");
  });
});

describe("resolverPeriodo — B381: validava a FORMA, não a FAIXA", () => {
  /*
   * `/^\d{4}-\d{2}$/` aprova qualquer coisa com quatro dígitos, hífen e dois
   * dígitos. `2026-13` e `9999-99` iam ao banco, voltavam vazios e imprimiam
   * R$ 0,00 com **exit 0** — indistinguível de um mês sem gasto.
   */
  it.each(["2026-13", "2026-00", "2026-99"])("mês fora de 01–12 é recusado: %s", (p) => {
    const r = resolverPeriodo(p, AGORA);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erro).toMatch(/Mês inválido/);
  });

  it("9999-99 — o caso literal do gate — é recusado", () => {
    expect(resolverPeriodo("9999-99", AGORA).ok).toBe(false);
  });

  it("ano absurdamente no futuro é recusado, mesmo com mês válido", () => {
    const r = resolverPeriodo("9999-01", AGORA);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erro).toMatch(/Ano fora da faixa/);
  });

  it("ano anterior ao produto é recusado", () => {
    expect(resolverPeriodo(`${ANO_MINIMO - 1}-06`, AGORA).ok).toBe(false);
  });

  it("as BORDAS válidas passam — janeiro, dezembro e o ano que vem", () => {
    /*
     * O par que impede o conserto de virar rígido demais: uma faixa que recusa
     * dezembro ou o ano seguinte quebraria uso legítimo, e o vermelho apareceria
     * só na virada do ano.
     */
    expect(resolverPeriodo("2026-01", AGORA).ok).toBe(true);
    expect(resolverPeriodo("2026-12", AGORA).ok).toBe(true);
    expect(resolverPeriodo("2027-03", AGORA).ok).toBe(true);
    expect(resolverPeriodo(`${ANO_MINIMO}-01`, AGORA).ok).toBe(true);
  });

  it("o formato continua sendo cobrado — texto livre não vira período", () => {
    for (const ruim of ["agosto", "2026/08", "26-08", "2026-8"]) {
      expect(resolverPeriodo(ruim, AGORA).ok).toBe(false);
    }
  });
});

describe("descreverEscopo — B382: a leitura sob RLS é PARCIAL e precisa dizer", () => {
  it("sob RLS, declara que é parcial e que o tamanho da falta é DESCONHECIDO", () => {
    /*
     * ⚠️ A frase antiga dizia só "linhas de tenant NULO ficam de fora", e o
     * buraco realista é outro: CHURN — a clínica saiu, a linha de consumo ficou,
     * e a varredura itera sobre as `Organization` que existem AGORA. Medido:
     * 97,7% do gasto invisível ao `zyma_app` no mesmo período.
     */
    const texto = descreverEscopo({
      usuario: "zyma_app",
      bypassrls: false,
      organizacoesVarridas: 3,
    }).join("\n");

    expect(texto).toMatch(/3 clínica\(s\) varrida\(s\)/);
    expect(texto).toMatch(/PARCIAL/);
    expect(texto).toMatch(/DESCONHECIDO/);
    expect(texto).toMatch(/churn/i);
    expect(texto).toMatch(/DIRECT_URL/);
  });

  it("NÃO inventa um número para o que não consegue contar", () => {
    /*
     * ☠️ Este caso trava a parte desconfortável da decisão: sob RLS nem um
     * `count` alcança as linhas invisíveis. Um "N linhas fora" cravado aqui seria
     * trocar um zero enganoso por um número enganoso — que é exatamente a classe
     * de defeito que a B380–B383 fecharam.
     */
    const texto = descreverEscopo({
      usuario: "zyma_app",
      bypassrls: false,
      organizacoesVarridas: 3,
    }).join("\n");
    expect(texto).not.toMatch(/\d+ linha\(s\) fora/);
  });

  it("com BYPASSRLS a leitura é total, e o texto muda", () => {
    const texto = descreverEscopo({
      usuario: "neondb_owner",
      bypassrls: true,
      organizacoesVarridas: 0,
    }).join("\n");
    expect(texto).toMatch(/base inteira/);
    expect(texto).not.toMatch(/PARCIAL/);
  });
});

describe("explicarSemPreco — B383: parou de AFIRMAR a causa que não conhece", () => {
  it("não afirma que faltava cadastro — diz que não sabe qual das duas causas foi", () => {
    /*
     * O texto antigo cravava "não havia preço cadastrado no instante em que
     * ocorreram". `priceRuleId = null` tem DUAS origens que a coluna não
     * distingue: não havia preço, ou a leitura do preço falhou. Uma é cadastro
     * faltando; a outra é defeito. Escolher uma e apresentá-la como fato é o
     * mesmo pecado dos outros três bugs, na versão prosa.
     */
    const texto = explicarSemPreco(4);
    expect(texto).toMatch(/4 chamada\(s\)/);
    expect(texto).toMatch(/NÃO SABE/);
    expect(texto).toMatch(/falhou/);
    expect(texto).not.toMatch(/não havia preço cadastrado no instante/);
  });

  it("continua dizendo o que SABE: custo 0 aqui não é \"de graça\"", () => {
    const texto = explicarSemPreco(1);
    expect(texto).toMatch(/de graça/);
    expect(texto).toMatch(/TOKENS estão gravados/);
  });
});

describe("somarPor — B396: o agregado misturava duas populações sem dizer", () => {
  const ANTES = new Date("2026-08-19T10:00:00.000Z");
  const DEPOIS = new Date("2026-08-20T18:00:00.000Z");

  it("conta quantas linhas do grupo são ANTERIORES à medição de raciocínio", () => {
    const somas = somarPor(
      [
        linha({ createdAt: ANTES }),
        linha({ createdAt: ANTES }),
        linha({ createdAt: DEPOIS, thinkingTokens: 111 }),
      ],
      (l) => l.kind,
    );
    expect(somas).toHaveLength(1);
    expect(somas[0]?.chamadas).toBe(3);
    expect(somas[0]?.anterioresAMedicaoDeRaciocinio).toBe(2);
  });

  it("período todo posterior à migration não acusa nada — o 0 ali é \"não pensou\"", () => {
    const somas = somarPor([linha({ createdAt: DEPOIS })], (l) => l.kind);
    expect(somas[0]?.anterioresAMedicaoDeRaciocinio).toBe(0);
  });

  it("a fronteira é a migration `20260820140000`, não a meia-noite do dia", () => {
    /*
     * ⚠️ O detalhe que um "arredondar para o dia" perderia: a coluna nasceu às
     * 14:00Z de 20/08. Linha das 10:00Z DAQUELE MESMO DIA é anterior à medição, e
     * o 0 dela também significa "não medido".
     */
    const somas = somarPor(
      [
        linha({ createdAt: new Date("2026-08-20T10:00:00.000Z") }),
        linha({ createdAt: new Date("2026-08-20T16:00:00.000Z") }),
      ],
      (l) => l.kind,
    );
    expect(somas[0]?.anterioresAMedicaoDeRaciocinio).toBe(1);
    expect(MEDICAO_DE_RACIOCINIO_COMECOU_EM.toISOString()).toBe("2026-08-20T14:00:00.000Z");
  });

  it("agrupa e ordena do mais caro para o mais barato", () => {
    const somas = somarPor(
      [
        linha({ kind: "scribe", costMicros: 100 }),
        linha({ kind: "assistant", costMicros: 900 }),
        linha({ kind: "scribe", costMicros: 50 }),
      ],
      (l) => l.kind,
    );
    expect(somas.map((s) => s.rotulo)).toEqual(["assistant", "scribe"]);
    expect(somas[0]?.costMicros).toBe(900);
    expect(somas[1]?.costMicros).toBe(150);
    expect(somas[1]?.chamadas).toBe(2);
  });

  it("conta as chamadas sem regra de preço por grupo", () => {
    const somas = somarPor(
      [linha({ priceRuleId: null }), linha({ priceRuleId: "price-1" })],
      (l) => l.kind,
    );
    expect(somas[0]?.semPreco).toBe(1);
  });
});

describe("emReais — quatro casas, porque duas apagariam o mês inteiro", () => {
  it("mostra o custo real medido no sprint 2 sem virar R$ 0,00", () => {
    /*
     * 1994 micros é a linha REAL do entregável de 20/08 (R$ 0,001994). Com duas
     * casas ela imprimiria R$ 0,00 — a cegueira exata que esta SPEC existe para
     * fechar. ⚠️ Com quatro casas sai `R$ 0,0020`, ARREDONDADO e não truncado: a
     * primeira versão deste caso esperava `0,0019` por crença, e o teste é que
     * estava errado, não o código. Fica escrito para ninguém "consertar" o
     * formatador de volta.
     */
    const texto = emReais(1994);
    /*
     * ⚠️ `toLocaleString("pt-BR", { style: "currency" })` separa o símbolo com
     * ESPAÇO NÃO-QUEBRÁVEL (U+00A0), não com espaço comum. Comparar contra
     * `"R$ 0,0020"` digitado à mão reprova com a mensagem mais enlouquecedora
     * que existe — *expected 'R$ 0,0020' to be 'R$ 0,0020'* —, duas strings
     * visualmente idênticas. Normalizar aqui é o que evita alguém "consertar" o
     * formatador para calar um vermelho que nunca foi do código.
     */
    expect(texto.replace(/\u00a0/g, " ")).toBe("R$ 0,0020");
    expect(texto).not.toBe("R$ 0,00");
  });

  it("zero continua sendo zero, e legível", () => {
    expect(emReais(0)).toMatch(/0,0000/);
  });
});
