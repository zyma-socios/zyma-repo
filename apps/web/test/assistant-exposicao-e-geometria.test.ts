import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { deveMostrarAssistente } from "@/lib/assistant/exposicao";
import { FRASE_DA_FERRAMENTA } from "@/components/assistant/tool-step";
import { READ_TOOLS } from "@repo/contracts";

/**
 * TRÊS TRAVAS DA 4.3 que não são de comportamento de tela (AC-4.3.2, AC-4.3.6),
 * mais a que impede o mapa de frases de envelhecer.
 */

const aqui = dirname(fileURLToPath(import.meta.url));
const FAB = readFileSync(
  join(aqui, "..", "components", "dashboard", "assistant-fab.tsx"),
  "utf8",
);

/**
 * O FAB SEM COMENTÁRIOS — e isto não é higiene, é correção.
 *
 * ☠️ Os comentários deste componente CITAM as classes de propósito (`size-11`,
 * `bottom-20`, `env(safe-area-inset-bottom)`), porque explicam o defeito que
 * cada uma conserta. Uma varredura sobre o fonte cru conta a menção junto com o
 * uso: o caso dos 44px achou **quatro** `size-11` onde há dois botões, e uma
 * asserção de ausência acharia `size-9` num comentário que diz "era 36px".
 *
 * É o mesmo tropeço do teste do `markdown.tsx`, que casou com o próprio
 * docblock dizendo que não existe `dangerouslySetInnerHTML` ali.
 */
const FAB_SEM_COMENTARIOS = FAB.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

/* ═══════════════════════════════════════════════════════════════════════════
 * AC-4.3.2 — a precedência das duas envs
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("precedência das envs do assistente (AC-4.3.2, D122)", () => {
  it("@spec:AC-4.3.2 ☠️ DISABLED=1 + FAB=1 → nada renderiza", () => {
    /*
     * O critério inteiro. Se o rollout vencesse, o botão apareceria, a pessoa
     * perguntaria, e a rota devolveria 503 — porque lá o kill-switch é o
     * PRIMEIRO gate. Prometer e recusar é pior que não prometer.
     */
    expect(deveMostrarAssistente({ ASSISTANT_DISABLED: "1", ASSISTANT_FAB: "1" })).toBe(false);
  });

  it("@spec:AC-4.3.2 DISABLED=1 sozinho também esconde", () => {
    expect(deveMostrarAssistente({ ASSISTANT_DISABLED: "1" })).toBe(false);
  });

  it("@spec:AC-4.3.2 FAB=1 sozinho MOSTRA — a guarda anti-vácuo", () => {
    /*
     * Sem este caso, "nada renderiza" seria satisfeito por uma função que
     * devolve `false` sempre — e o assistente nunca apareceria para ninguém,
     * com todos os outros testes verdes.
     */
    expect(deveMostrarAssistente({ ASSISTANT_FAB: "1" })).toBe(true);
  });

  it("@spec:AC-4.3.2 sem env nenhuma, não aparece (o padrão é escondido)", () => {
    expect(deveMostrarAssistente({})).toBe(false);
  });

  it("@spec:AC-4.3.2 valor que não é exatamente '1' não liga nada", () => {
    // `true`, `yes`, `on` NÃO ligam: uma env de rollout que aceita variações
    // vira uma env ligada por engano em produção.
    expect(deveMostrarAssistente({ ASSISTANT_FAB: "true" })).toBe(false);
    expect(deveMostrarAssistente({ ASSISTANT_FAB: "1", ASSISTANT_DISABLED: "0" })).toBe(true);
    /* ⚠️ E `""` NÃO desliga o kill-switch por acidente: `""` não é `"1"`, então
       o assistente segue exposto se o FAB estiver ligado. É o comportamento
       certo — a trava invertida do AGENTS.md é o contrário disto. */
    expect(deveMostrarAssistente({ ASSISTANT_FAB: "1", ASSISTANT_DISABLED: "" })).toBe(true);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * AC-4.3.6 — a 375px o painel não cobre a tab bar
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * O `bottom` de um elemento fixo, em px, lido do `calc(Nrem + env(...))`.
 *
 * ☠️ ESTA FUNÇÃO SUBSTITUI UMA QUE MEDIA MENOS, e a diferença é o defeito que o
 * gate `conserta-design-ruim` de 22/08/2026 achou.
 *
 * A anterior lia `bottom-20` e devolvia 80px, e a comparação era contra uma
 * `ALTURA_DA_TAB_BAR = 56` derivada do `h-14` dos itens. Só que o container da
 * barra também tem `pb-[env(safe-area-inset-bottom)]` — três linhas acima, no
 * mesmo arquivo. Num iPhone com home indicator o inset é 34px, a barra ocupa
 * **90px**, e o botão em 80px ficava POR CIMA dela.
 *
 * O teste passava porque comparava 80 > 56: números certos, barra errada.
 *
 * Agora a régua é outra: os dois lados carregam o MESMO inset, então ele se
 * cancela na comparação — e o que cada caso confere é (a) que o inset está lá e
 * (b) a parte constante. Um `bottom-20` de volta reprova por (a), que é
 * justamente o que faltava.
 */
function basesEmPx(fonte: string): number[] {
  const calc = /bottom-\[calc\(([0-9.]+)rem\+env\(safe-area-inset-bottom\)\)\]/g;
  return [...fonte.matchAll(calc)].map((m) => Number(m[1]) * 16);
}

describe("geometria mobile: o painel não cobre a tab bar (AC-4.3.6)", () => {
  /**
   * A `MobileTabBar` do `app-shell.tsx` é `fixed inset-x-0 bottom-0` com itens
   * de `h-14` (56px) **e** `pb-[env(safe-area-inset-bottom)]` no container.
   *
   * ☠️ ERA SÓ 56 AQUI, E ESSE ERA O BURACO. A altura real é `56 + inset`, e num
   * iPhone com home indicator o inset é 34px — 90px de barra contra um botão em
   * 80px. Este número não pode ser a altura inteira, porque o inset é do
   * aparelho e não se conhece em teste; é a PARTE CONSTANTE dela.
   */
  const PARTE_CONSTANTE_DA_TAB_BAR = 56;

  /*
   * ═══════════════════════════════════════════════════════════════════════════
   * ☠️ POR QUE A CONTA É LIDA DO FONTE, E NÃO DE UMA CONSTANTE AO LADO
   *
   * Uma constante paralela (`const PAINEL_BOTTOM = 144`) empata com o componente
   * hoje e diverge no dia em que alguém mexer na classe — e o teste continuaria
   * verde afirmando uma geometria que o produto não tem mais.
   *
   * ⚠️ Conferência VISUAL a 375px continua sendo do dono: o browser desta
   * máquina não renderiza página autenticada com `loading.tsx`, e a área `(app)`
   * tem. O que estes casos garantem é a relação numérica — que é justamente a
   * que se quebra sem ninguém perceber, e que se quebrou.
   * ═══════════════════════════════════════════════════════════════════════════
   */

  it("@spec:AC-4.3.6 ☠️ os DOIS elementos fixos somam a safe area, como a tab bar", () => {
    /*
     * A asserção que faltava, e é ela que teria pego o defeito. Um `bottom-20`
     * de volta no botão não casa com a expressão e a lista vem com um item só.
     */
    const bases = basesEmPx(FAB_SEM_COMENTARIOS);
    expect(
      bases,
      "painel e botão precisam dos DOIS `calc(Nrem+env(safe-area-inset-bottom))`",
    ).toHaveLength(2);
  });

  it("@spec:AC-4.3.6 o painel aberto termina ACIMA da tab bar", () => {
    const [painel] = basesEmPx(FAB_SEM_COMENTARIOS);
    expect(painel).toBe(144);
    /* O inset está nos dois lados da comparação e se cancela. */
    expect(painel).toBeGreaterThan(PARTE_CONSTANTE_DA_TAB_BAR);
  });

  it("@spec:AC-4.3.6 e o botão flutuante também fica acima dela", () => {
    const [, botao] = basesEmPx(FAB_SEM_COMENTARIOS);
    expect(botao).toBe(80);
    expect(botao).toBeGreaterThan(PARTE_CONSTANTE_DA_TAB_BAR);
  });

  it("@spec:AC-4.3.6 o painel fica acima do BOTÃO, e não em cima dele", () => {
    const [painel, botao] = basesEmPx(FAB_SEM_COMENTARIOS);
    // 144 ≥ 80 + 56 (a altura do próprio FAB, `size-14`): não se sobrepõem.
    expect(painel).toBeGreaterThanOrEqual(botao! + 56);
    expect(FAB).toContain("size-14");
  });

  it("@spec:AC-4.3.6 os alvos de toque do painel têm 44px", () => {
    /*
     * `size-11` = 44px, o que o `size: icon` do `Button` do design system já
     * define e o que o `Close` do `dialog.tsx` usa. Eram 36px (fechar) e 40px
     * (enviar) — as classes vieram do DS com o tamanho trocado.
     */
    expect(FAB_SEM_COMENTARIOS).not.toMatch(/(?:^|\s|")size-9(?:\s|")/);
    expect(FAB_SEM_COMENTARIOS).not.toMatch(/(?:^|\s|")size-10(?:\s|")/);
    expect(FAB_SEM_COMENTARIOS.match(/size-11/g) ?? [], "fechar e enviar").toHaveLength(2);
  });

  it("@spec:AC-4.3.6 a altura máxima é relativa à viewport (`dvh`), não fixa", () => {
    /*
     * `dvh` e não `vh`: no mobile a barra do navegador entra e sai, e `vh` mede
     * a viewport GRANDE — um painel dimensionado em `vh` fica maior que a tela
     * disponível justamente quando a barra aparece, e aí ele cobre a tab bar.
     */
    expect(FAB).toContain("max-h-[60dvh]");
    expect(FAB).not.toContain("max-h-[60vh]");
  });

  it("no desktop a régua é outra, e a tab bar nem existe", () => {
    // `lg:bottom-24` / `lg:bottom-6`: sem barra inferior, o painel desce.
    expect(FAB).toContain("lg:bottom-24");
    expect(FAB).toContain("lg:bottom-6");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * O mapa de frases não pode envelhecer
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("toda ferramenta de leitura tem frase em português", () => {
  it("☠️ o mapa cobre o catálogo INTEIRO — ferramenta nova sem frase reprova", () => {
    /*
     * A trava que não envelhece. Sem ela, a décima-primeira ferramenta
     * apareceria na tela com o nome técnico (`resumo_financeiro`) no meio da
     * conversa — e nome técnico na cara do usuário é justamente um dos tiques
     * que a D125 proíbe na voz ("prompt", "token", "endpoint").
     *
     * ⚠️ Deriva do catálogo REAL em vez de listar os dez à mão: uma lista à mão
     * aqui teria de ser atualizada junto, e aí ela é o que envelhece.
     */
    const semFrase = READ_TOOLS.filter((t) => !FRASE_DA_FERRAMENTA[t.name]);
    expect(semFrase.map((t) => t.name)).toEqual([]);
  });

  it("nenhuma frase vaza o nome técnico da ferramenta", () => {
    for (const [nome, frase] of Object.entries(FRASE_DA_FERRAMENTA)) {
      expect(frase, `a frase de ${nome} contém o nome técnico`).not.toContain("_");
    }
  });

  it("☠️ e o catálogo não está vazio — a guarda anti-vácuo", () => {
    // `filter(...).toEqual([])` sobre uma lista vazia passa sem olhar nada.
    expect(READ_TOOLS.length).toBeGreaterThanOrEqual(10);
  });
});

/* ── Sprint 6 ─────────────────────────────────────────────────────────── */

const BOTAO_PEDIR_AJUDA = readFileSync(
  join(aqui, "..", "components", "assistant", "ask-about-button.tsx"),
  "utf8",
);
const CARTAO_DE_METRICA = readFileSync(
  join(aqui, "..", "components", "dashboard", "metric-card.tsx"),
  "utf8",
);

/**
 * DENSIDADE DO BOTÃO "PEDIR AJUDA COM ISTO" (AC-6.1.5).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O QUE ESTES CASOS PROVAM, E O QUE ELES **NÃO** PROVAM
 *
 * Eles provam a RELAÇÃO: o botão ocupa a mesma caixa que o ícone decorativo
 * ocupava, e o cabeçalho do cartão continua com uma fileira de dois itens. É
 * essa relação que se quebra sem ninguém perceber — trocar por um botão com
 * texto empurra o número para a segunda linha num cartão de `min-w-44`.
 *
 * ⛔ ELES NÃO SÃO A MEDIÇÃO A 375px que o critério pede, e afirmar o contrário
 * seria repetir o erro da 1ª rodada do sprint 5: relatório de gate afirmando
 * uma medição que não foi feita. O jsdom não faz layout, não tem `env()` e não
 * decide o que é do navegador. A medição de verdade é do gate
 * `conserta-design-ruim`, e se ela não acontecer no aparelho o resultado se
 * registra como NÃO VERIFICADO.
 */
describe("o botão não acrescenta linha ao cartão (AC-6.1.5)", () => {
  it("@spec:AC-6.1.5 ☠️ ele ocupa a MESMA caixa de 32px que o ícone ocupava", () => {
    /*
     * `size-8` = 32px, idêntico ao `span` decorativo do `MetricCard`. Um botão
     * maior alarga o cabeçalho; um menor perde o alvo de toque. A asserção casa
     * os dois arquivos de propósito: mudar um sem o outro reprova.
     */
    expect(BOTAO_PEDIR_AJUDA).toMatch(/className="[^"]*\bsize-8\b/);
    expect(CARTAO_DE_METRICA).toMatch(/className="[^"]*\bsize-8\b/);
  });

  it("@spec:AC-6.1.5 ☠️ a ação SUBSTITUI o ícone, não se soma a ele", () => {
    /*
     * Dois quadrados no cabeçalho de um cartão de `min-w-44` é onde a densidade
     * quebra. O `??` é o que garante a substituição; um `&&` ao lado do ícone
     * passaria despercebido numa leitura casual e só apareceria a 375px.
     */
    expect(CARTAO_DE_METRICA).toMatch(/\{acao\s*\?\?/);
  });

  it("@spec:AC-6.1.5 o alvo de TOQUE tem 44px sem alargar a caixa", () => {
    /*
     * ⚠️ 32px de caixa cumpriria a densidade e reprovaria o alvo mínimo de
     * toque. O `::after` estendido resolve os dois: a área clicável cresce, o
     * cabeçalho não. `-inset-1.5` = 6px por lado sobre 32 = 44px.
     *
     * ⚠️ Este número é o mesmo `44` que o `AC-4.3.6` já cobra dos botões do
     * painel. Encolher o inset desfaz o alvo sem mudar NADA visível, que é
     * exatamente por que existe um caso para ele.
     */
    expect(BOTAO_PEDIR_AJUDA).toMatch(/after:-inset-1\.5/);
    const CAIXA = 32;
    const FOLGA_POR_LADO = 6;
    expect(CAIXA + FOLGA_POR_LADO * 2).toBe(44);
  });

  it("@spec:AC-6.1.4 o rótulo acessível é obrigatório, sem valor padrão", () => {
    /*
     * ☠️ UM DEFAULT SERIA ACEITO EM SILÊNCIO NOS QUATRO LUGARES, e o critério
     * dos rótulos diferentes nasceria violado. `rotulo: string` sem `?` e sem
     * `=` é o que faz o `check-types` cobrar em cada chamada.
     */
    expect(BOTAO_PEDIR_AJUDA).toMatch(/\n\s*rotulo: string;/);
    expect(BOTAO_PEDIR_AJUDA).not.toMatch(/rotulo\s*=\s*["']/);
  });
});

/**
 * A REGRA DE DENSIDADE QUE SAIU DA MEDIÇÃO (AC-6.1.5).
 *
 * ☠️ ELA EXISTE PORQUE A PRIMEIRA VERSÃO REPROVOU NO APARELHO, não no código.
 * Medido a 375px, no `MetricGrid columns={5}` do financeiro (que é
 * `grid-cols-2` no celular, 165,5px de cartão):
 *
 *   rótulo + hint, sem ação ......... 2 linhas · cabeçalho 42px
 *   rótulo + hint + ação ............ 3 linhas · cabeçalho 63px  ⛔
 *   rótulo + ação, hint no número ... 2 linhas · cabeçalho 42px  ✅
 *
 * ⚠️ Estes casos NÃO refazem a medição — jsdom não faz layout. Eles guardam a
 * ESTRUTURA que a medição escolheu, que é o que um refactor desfaz sem querer.
 */
describe("hint e ação não dividem o cabeçalho do cartão (AC-6.1.5)", () => {
  it("@spec:AC-6.1.5 ☠️ com ação, o hint SAI do rótulo e desce para o número", () => {
    /*
     * As duas metades da mesma regra, e é preciso afirmar as DUAS: só a
     * primeira deixaria o hint sumir da tela; só a segunda o duplicaria.
     */
    expect(CARTAO_DE_METRICA).toMatch(/\{!acao && hint\}/);
    expect(CARTAO_DE_METRICA).toMatch(/\{acao && hint \?/);
  });

  it("@spec:AC-6.1.5 sem ação, nada muda — a guarda anti-regressão dos outros cartões", () => {
    /*
     * `MetricCard` é usado em telas que não têm botão nenhum (ficha do
     * paciente, os outros quatro do financeiro). A regra só pode valer quando
     * `acao` existe: um `hint` que descesse sempre mudaria essas telas sem que
     * ninguém tivesse pedido.
     *
     * ⚠️ A asserção mira o `{label}` seguido de `{hint}`, que é a forma ANTIGA
     * e incondicional. A primeira versão dela procurava `{hint}` antes de um
     * `</span>` e casava também com o hint LEGÍTIMO ao lado do número — quer
     * dizer, reprovava o conserto. Asserção larga demais mede outra coisa.
     */
    expect(CARTAO_DE_METRICA).not.toMatch(/\{label\}\s*\n\s*\{hint\}/);
  });
});
