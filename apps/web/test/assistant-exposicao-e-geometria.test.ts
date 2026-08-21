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

/** `bottom-36` → 36 × 0,25rem → 144px. A régua do Tailwind, sem adivinhar. */
function bottomEmPx(classe: string, fonte: string): number {
  const m = new RegExp(`(?:^|\\s|")${classe}-(\\d+)`).exec(fonte);
  if (!m) throw new Error(`classe \`${classe}-N\` não encontrada no FAB`);
  return Number(m[1]) * 4;
}

describe("geometria mobile: o painel não cobre a tab bar (AC-4.3.6)", () => {
  /**
   * A `MobileTabBar` do `app-shell.tsx` é `fixed bottom-0` com itens de `h-14`.
   * 14 × 0,25rem = 3,5rem = 56px.
   */
  const ALTURA_DA_TAB_BAR = 56;

  it("@spec:AC-4.3.6 o painel aberto termina ACIMA da tab bar", () => {
    /*
     * ═══════════════════════════════════════════════════════════════════════
     * ☠️ POR QUE A CONTA É LIDA DO FONTE, E NÃO DE UMA CONSTANTE AO LADO
     *
     * Uma constante paralela (`const PAINEL_BOTTOM = 144`) empata com o
     * componente hoje e diverge no dia em que alguém mexer na classe — e o
     * teste continuaria verde afirmando uma geometria que o produto não tem
     * mais. Aqui a expressão regular lê a CLASSE QUE O COMPONENTE ENVIA, e a
     * conta usa a régua do Tailwind (1 unidade = 0,25rem = 4px).
     *
     * ⚠️ Conferência VISUAL a 375px continua sendo do dono: o browser desta
     * máquina não renderiza página autenticada com `loading.tsx`, e a área
     * `(app)` tem. O que este caso garante é a relação numérica — que é
     * justamente a que se quebra sem ninguém perceber.
     * ═══════════════════════════════════════════════════════════════════════
     */
    const painel = bottomEmPx("bottom", FAB);
    expect(painel).toBe(144);
    expect(painel).toBeGreaterThan(ALTURA_DA_TAB_BAR);
  });

  it("@spec:AC-4.3.6 e o botão flutuante também fica acima dela", () => {
    // `bottom-20` = 80px. A barra ocupa 56px; o botão não pode encostar nela.
    expect(FAB).toContain("bottom-20");
    expect(80).toBeGreaterThan(ALTURA_DA_TAB_BAR);
  });

  it("@spec:AC-4.3.6 o painel fica acima do BOTÃO, e não em cima dele", () => {
    // 144 > 80 + 56 (a altura do próprio FAB, `size-14`): eles não se sobrepõem.
    expect(144).toBeGreaterThanOrEqual(80 + 56);
    expect(FAB).toContain("size-14");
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
