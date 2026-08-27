// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { StructuredProntuario } from "@repo/contracts";

/**
 * O PAINEL DIANTE DE "GRAVADO, MAS SEM URL" — a metade cara do achado **R1**
 * do gate `testar-sistema:falhas` (4ª rodada).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A TRAVA VAI ONDE A DECISÃO É TOMADA
 *
 * `issueDocument` passou a distinguir duas coisas que antes se confundiam:
 * **a emissão falhou** (`ok: false`) e **a emissão aconteceu, mas o link de
 * download não saiu agora** (`ok: true`, `data.url` ausente). A action é a
 * metade servidor do conserto; a decisão do que o médico VÊ é do painel, e
 * uma trava só na action deixaria o segundo caso mandando o médico para lugar
 * nenhum sem ninguém perceber.
 *
 * As duas propriedades, e nenhuma delas casa a COPY do produto:
 *
 *  1. **Não se manda ninguém a um destino que não existe.** Com `url` ausente,
 *     `window.open` não é chamado. (Antes: `window.open(undefined)`, que no
 *     navegador abre uma aba em branco e no jsdom vai para `about:blank`.)
 *  2. **Duas situações diferentes não podem produzir a MESMA frase.** O que o
 *     médico lê quando o PDF abre e o que ele lê quando o PDF não abre têm de
 *     ser distinguíveis — senão a única informação acionável que sobra some.
 *
 * ⚠️ Sem tag `@spec:` pela mesma razão do `emissao-atomica.test.ts`: a SPEC não
 * tem acceptance criterion para a janela pós-commit, e tag apontando para um
 * criterion que fala de outra coisa é cobertura falsa (B424).
 */

const h = vi.hoisted(() => ({
  /** Quantas vezes a lista foi mandada recarregar. */
  refreshes: 0,
  /** O que o médico leu, por canal. */
  toasts: [] as { canal: string; texto: string }[],
  /** Para onde o painel mandou o médico. */
  aberturas: [] as unknown[],
  /** O que a action devolve neste caso. */
  resposta: {} as unknown,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: () => {
      h.refreshes += 1;
    },
    push: () => {},
  }),
}));

/* Os quatro canais do `sonner`. Registrar o CANAL importa: é ele que separa
   "deu certo" de "deu certo pela metade" para quem só vê a cor do aviso. */
vi.mock("sonner", () => ({
  toast: {
    success: (texto: string) => h.toasts.push({ canal: "success", texto }),
    error: (texto: string) => h.toasts.push({ canal: "error", texto }),
    warning: (texto: string) => h.toasts.push({ canal: "warning", texto }),
    info: (texto: string) => h.toasts.push({ canal: "info", texto }),
  },
}));

vi.mock("@/lib/actions/documents", () => ({
  issueDocument: async () => h.resposta,
  getDocumentUrl: async () => ({ ok: true, data: { url: "https://x/y.pdf" } }),
}));

const PRONTUARIO = {
  prescricoes: ["Dipirona 500mg de 6/6h"],
  hipotesesDiagnosticas: [],
} as unknown as StructuredProntuario;

/** Renderiza o painel e clica em Gerar receita → Gerar PDF. */
async function gerarReceita(resposta: unknown) {
  /* O `afterEach` global só roda entre CASOS; um caso que compara duas
     situações renderiza duas vezes, e sem isto `getByRole` acha dois botões. */
  cleanup();
  h.refreshes = 0;
  h.toasts.length = 0;
  h.aberturas.length = 0;
  h.resposta = resposta;

  const { DocumentsPanel } = await import("@/components/scribe/documents-panel");
  render(
    <DocumentsPanel
      sessionId="ses_1"
      patientId="pac_1"
      entryId="ent_1"
      structured={PRONTUARIO}
      documents={[]}
      enabled
      encounterType="CONSULTA"
    />,
  );

  fireEvent.click(screen.getByRole("button", { name: /gerar receita/i }));
  fireEvent.click(await screen.findByRole("button", { name: /^gerar pdf$/i }));
  await waitFor(() => expect(h.toasts.length).toBeGreaterThan(0));
  return { toasts: h.toasts, refreshes: h.refreshes, aberturas: h.aberturas };
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  /*
   * `window.open` do jsdom não abre nada e reclama no console. Substituí-lo é
   * o que permite PERGUNTAR se ele foi chamado — e com o quê.
   */
  window.open = ((...args: unknown[]) => {
    h.aberturas.push(args[0]);
    return null;
  }) as typeof window.open;
});

describe("o painel quando o documento foi gravado mas o link não saiu", () => {
  it("🔴 não manda o médico para um destino que não existe", async () => {
    const { aberturas } = await gerarReceita({ ok: true, data: { documentId: "doc_1" } });
    expect(
      aberturas,
      `o painel abriu ${JSON.stringify(aberturas)} — não há URL para abrir`,
    ).toEqual([]);
  });

  it("🔴 e a lista é recarregada, senão o médico clica de novo", async () => {
    /*
     * A causa do estrago caro do R1: sem recarregar, o documento emitido não
     * aparece na lista, e o médico repete o ato. A trava é sobre o gesto de
     * recarregar, não sobre o texto.
     */
    const { refreshes } = await gerarReceita({ ok: true, data: { documentId: "doc_1" } });
    expect(refreshes, "o painel não recarregou a lista").toBeGreaterThan(0);
  });

  it("🔴 o que ele lê é DIFERENTE do caso em que o PDF abriu", async () => {
    /*
     * ⚠️ Nenhuma frase é comparada com literal: o que se exige é que as duas
     * situações sejam DISTINGUÍVEIS. Reescrever a copy não quebra isto; dizer
     * a mesma coisa nos dois casos, sim.
     */
    const semUrl = await gerarReceita({ ok: true, data: { documentId: "doc_1" } });
    const dizeres = (r: { toasts: { canal: string; texto: string }[] }) =>
      r.toasts.map((t) => `${t.canal}:${t.texto}`);
    const naoAbriu = dizeres(semUrl);

    const comUrl = await gerarReceita({
      ok: true,
      data: { documentId: "doc_1", url: "https://x/y.pdf" },
    });
    const abriu = dizeres(comUrl);

    expect(naoAbriu.length, "o médico não leu nada quando o PDF não abriu").toBeGreaterThan(0);
    expect(abriu.length, "o médico não leu nada no caminho feliz").toBeGreaterThan(0);
    expect(
      naoAbriu.filter((d) => abriu.includes(d)),
      "as duas situações produzem exatamente o mesmo aviso",
    ).toEqual([]);
  });

  it("🔒 e nenhuma das duas é um aviso de ERRO — o documento existe", async () => {
    /*
     * A afirmação falsa que o R1 contou no toast. `ok: true` só é devolvido
     * DEPOIS do commit: dizer "falhou" ali é mentira, e é a classe do B432.
     */
    for (const data of [{ documentId: "doc_1" }, { documentId: "doc_1", url: "https://x/y.pdf" }]) {
      const { toasts } = await gerarReceita({ ok: true, data });
      expect(
        toasts.filter((t) => t.canal === "error"),
        `avisou ERRO sobre um documento que foi emitido: ${JSON.stringify(toasts)}`,
      ).toEqual([]);
    }
  });

  it("🔒 e a falha de verdade continua chegando ao médico", async () => {
    /*
     * O espelho. Sem ele, "não mostra erro" seria satisfeito por um painel que
     * engole toda falha — o outro jeito de errar, e o pior deles aqui.
     */
    const { toasts, aberturas } = await gerarReceita({
      ok: false,
      error: "Somente quem conduziu o encontro pode emitir este documento.",
    });
    expect(toasts.some((t) => t.canal === "error")).toBe(true);
    expect(toasts.some((t) => t.texto.includes("conduziu o encontro"))).toBe(true);
    expect(aberturas).toEqual([]);
  });
});
