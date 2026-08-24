import { describe, expect, it } from "vitest";
import { READ_TOOLS, SupportCategorySchema, WRITE_TOOL_DEFINITIONS } from "@repo/contracts";
import { toAnthropicTool } from "./anthropic-assistant";
import { validateToolCall } from "../assistant/tool-call";

/**
 * O TETO DE COMPLEXIDADE DE SCHEMA DA ANTHROPIC — D157 / B421.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O DEFEITO, MEDIDO CONTRA A API EM 24/08/2026
 *
 * Com `strict: true` nas 17 ferramentas do papel `ADMIN`, a Anthropic recusa a
 * requisição INTEIRA:
 *
 *     HTTP 400 · invalid_request_error · "Schema is too complex."
 *
 * A medição, contra `claude-haiku-4-5`, uma chamada por linha:
 *
 *   | conjunto                        | com strict |
 *   |---------------------------------|------------|
 *   | 0 ferramentas                   | ✅         |
 *   | 10 (só leitura)                 | ✅         |
 *   | 14                              | ✅         |
 *   | 15 · 16 · 17                    | ⛔ 400     |
 *   | 17, sem strict                  | ✅         |
 *   | 17, strict só na leitura        | ✅         |
 *   | 17 com strict no sonnet-4-5     | ⛔ 400     |
 *
 * ⚠️ **NÃO É CONTAGEM**: quinze passam se forem outras quinze. É orçamento de
 * COMPLEXIDADE agregada — tirar só `agendar_consulta` OU só `cadastrar_paciente`
 * (os dois maiores) faz as outras 16 passarem. E não é limite do Haiku: o
 * `claude-sonnet-4-5` recusa o mesmo payload.
 *
 * ⛔ **O EFEITO SERIA TOTAL PARA GESTÃO.** `buildRegistry` entrega 17
 * ferramentas a `ADMIN` e a `ADMIN,MEDICO`: toda mensagem desses papéis viraria
 * 400 no modelo pago. `MEDICO` (12) e `SECRETARIA` (10) passariam — um rollout
 * por clínica acertaria umas e quebraria outras conforme o cargo de quem
 * perguntasse.
 *
 * ☠️ **POR QUE A SUÍTE NÃO VIU**: os testes do adapter usam `fetch` espião. É a
 * regra do `AGENTS.md` em pessoa — *"dublê confirma a forma que você escreveu;
 * só o colaborador REAL confirma a forma que ele entrega"*. As sete ferramentas
 * de escrita entraram em `4f0b99f`, 22/08 às 16:47, **quatro horas depois** da
 * última rodada paga. De lá até aqui tudo rodou em Gemini ou stub.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O QUE ESTE ARQUIVO PROVA, E O QUE ELE **NÃO** PROVA
 *
 * Ele prova que a REGRA da D157 está aplicada — strict na leitura, ausente na
 * escrita — e guarda o orçamento com um **proxy declarado**: a contagem de
 * schemas estritos.
 *
 * ⛔ Ele **NÃO** prova que a API aceita o payload. Não tem como: o teto é do
 * provedor, e o proxy é uma contagem calibrada por uma medição de um dia. Quem
 * responde essa pergunta é a chamada real, no gate — e é por isso que o gate do
 * sprint 8 tem uma. Um teste que afirmasse "cabe na API" seria exatamente o
 * dublê-que-confirma-a-própria-crença que criou o defeito.
 */

const TODAS = [...READ_TOOLS, ...WRITE_TOOL_DEFINITIONS];

/**
 * O maior número de schemas ESTRITOS que a API aceitou na medição de 24/08/2026.
 *
 * ⚠️ Proxy, e declarado como tal: o teto real é de complexidade, não de
 * contagem. Serve porque a direção é monótona no que importa — acrescentar
 * schema estrito só aproxima do teto — e porque falha para o lado seguro.
 */
const ESTRITOS_QUE_COUBERAM = 14;

/**
 * Um argumento VALIDO para `abrir_chamado_de_suporte`, tirado do schema real.
 *
 * ⚠️ O `corpo` tem 10+ caracteres de proposito: e o minimo do schema (D143), e
 * um fixture com 3 passaria a impressao de que a regra e outra.
 */
const ABRIR_CHAMADO_VALIDO = {
  categoria: SupportCategorySchema.options[0]!,
  assunto: "A agenda nao abre no celular",
  corpo: "Desde ontem a agenda nao carrega no celular da recepcao.",
};

describe("D157 — strict só nas ferramentas de leitura", () => {
  it("🔴 toda ferramenta de LEITURA vai com strict @spec:AC-1.3.2", () => {
    for (const t of READ_TOOLS) {
      const a = toAnthropicTool(t) as { name: string; strict?: boolean };
      expect(a.strict, `${a.name} deveria ir com strict`).toBe(true);
    }
  });

  /**
   * ☠️ A CHAVE TEM DE ESTAR **AUSENTE**, não `false`.
   *
   * `strict: false` é uma afirmação sobre o modo; ausência é o default. A
   * distinção importou uma vez nesta base (o `vi.stubEnv(nome, "")` que não
   * apaga a variável, no "Não repetir"), e importa aqui porque um dia alguém
   * vai ler o payload cru procurando entender o que foi enviado.
   */
  it("🔴 nenhuma ferramenta de ESCRITA leva a chave `strict` @spec:AC-1.3.2", () => {
    for (const t of WRITE_TOOL_DEFINITIONS) {
      const a = toAnthropicTool(t) as unknown as Record<string, unknown>;
      expect(Object.keys(a), `${t.name} não deveria declarar strict`).not.toContain("strict");
    }
  });

  /**
   * ☠️ O ORÇAMENTO. Se o catálogo de LEITURA crescer, este mesmo teto volta a
   * morder — agora sem ter de onde tirar strict, porque é nas de leitura que ele
   * precisa ficar. Este caso é o aviso antecipado.
   *
   * ⚠️ Vermelho aqui NÃO significa "o build quebrou": significa que alguém
   * precisa REMEDIR contra a API antes de seguir, porque o número acima é de
   * 24/08/2026 e o teto é do provedor.
   */
  it("⚠️ os schemas estritos cabem no orçamento medido (proxy declarado)", () => {
    const estritos = TODAS.map(toAnthropicTool).filter(
      (a) => (a as { strict?: boolean }).strict === true,
    );
    expect(
      estritos.length,
      `${estritos.length} schemas estritos; a API aceitou ${ESTRITOS_QUE_COUBERAM} em 24/08/2026 — remeça antes de subir`,
    ).toBeLessThanOrEqual(ESTRITOS_QUE_COUBERAM);
  });

  /**
   * ☠️ A GUARDA ANTI-VÁCUO. Sem ela, os três casos acima seriam satisfeitos por
   * um catálogo VAZIO — e "nenhuma ferramenta tem strict" passaria por
   * conformidade. `toBeLessThanOrEqual` sobre zero é a asserção mais fácil de
   * satisfazer por acidente que existe.
   */
  it("☠️ e o catálogo não está vazio — senão os casos acima não dizem nada", () => {
    expect(READ_TOOLS.length).toBeGreaterThan(0);
    expect(WRITE_TOOL_DEFINITIONS.length).toBeGreaterThan(0);
    expect(TODAS.length).toBe(READ_TOOLS.length + WRITE_TOOL_DEFINITIONS.length);
  });
});

/**
 * ☠️ A COMPENSACAO DA D157, EXERCITADA — nao afirmada.
 *
 * A decisao de tirar `strict` das ferramentas de escrita se apoia numa frase:
 * *"o argumento e REVALIDADO contra o Zod do catalogo em `validateToolCall`"*.
 * Frase de docblock e afirmacao sobre comportamento, e esta base ja pagou
 * quatro vezes por tratar comentario como prova.
 *
 * Se esta suposicao for falsa, a D157 esta errada e o modelo passa a poder
 * mandar argumento arbitrario para uma ferramenta de ESCRITA. Entao ela e
 * exercitada aqui, contra as ferramentas reais.
 */
describe("D157 — o que substitui o strict nas de escrita", () => {
  it("🔴 argumento fora do schema de ESCRITA vira erro de ferramenta, nao chamada valida", () => {
    for (const t of WRITE_TOOL_DEFINITIONS) {
      const chamada = validateToolCall(
        { id: "toolu_x", name: t.name, args: { campo_que_nao_existe: "🙈" } },
        [...WRITE_TOOL_DEFINITIONS],
      );
      expect(chamada.error, `${t.name} aceitou lixo`).toBeDefined();
      expect(chamada.error?.code, `${t.name}`).toBe("invalid_args");
    }
  });

  /**
   * ☠️ A GUARDA ANTI-VACUO: se `validateToolCall` recusasse TUDO, o caso acima
   * passaria sem provar nada. Um argumento VALIDO tem de atravessar.
   */
  it("☠️ e argumento valido atravessa — senao o caso acima nao diz nada", () => {
    const chamada = validateToolCall(
      { id: "toolu_y", name: "abrir_chamado_de_suporte", args: ABRIR_CHAMADO_VALIDO },
      [...WRITE_TOOL_DEFINITIONS],
    );
    // ⚠️ `null`, não `undefined` — a forma do sucesso vem do `.d.ts` do port,
    // não da minha suposição sobre ela.
    expect(chamada.error).toBeNull();
    expect(chamada.name).toBe("abrir_chamado_de_suporte");
    expect(chamada.args).toEqual(ABRIR_CHAMADO_VALIDO);
  });

  /**
   * ⛔ E a segunda parede, que nao e sobre forma e sim sobre PERMISSAO: a
   * ferramenta precisa estar na lista OFERECIDA. O payload ja foi filtrado por
   * `can()` (D102), e aceitar uma que nao foi oferecida seria deixar o modelo
   * escolher a propria permissao.
   */
  it("⛔ ferramenta de escrita NAO oferecida e recusada mesmo existindo no catalogo", () => {
    const chamada = validateToolCall(
      { id: "toolu_z", name: "cancelar_consulta", args: {} },
      [...READ_TOOLS],
    );
    expect(chamada.error?.code).toBe("unknown_tool");
  });
});
