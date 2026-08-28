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
 *  2. **Duas situações diferentes não podem produzir a MESMA FRASE — e o canal
 *     não conta.** O que o médico lê quando o PDF abre e o que ele lê quando o
 *     PDF não abre têm de ser distinguíveis pelo TEXTO.
 *  3. **No caso "gravado sem URL" o texto diz o que fazer.** A única informação
 *     acionável que sobra ali é ONDE achar o documento; sem ela, o médico fica
 *     sabendo que algo aconteceu e não sabendo o que fazer a respeito.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE AS PROPRIEDADES 2 E 3 ESTÃO ESCRITAS ASSIM — achado **P2** 🟡 do
 * gate `testar-sistema:discriminacao` (4ª rodada)
 *
 * A versão anterior deste arquivo declarava a propriedade 2 e aferia o par
 * `` `${canal}:${texto}` ``. Como `success:` e `warning:` já são distintos, **o
 * prefixo do canal carregava a diferença sozinho** e a asserção era verdadeira
 * por construção. Medido: a mutação que apaga a instrução —
 *
 *     toast.warning(`Documento gerado (${rotulo}).`);   // some "baixe pela lista"
 *
 * — deixou **1154 casos verdes**. As duas frases ficavam idênticas e o teste
 * chamado "o que ele lê é DIFERENTE" continuava passando.
 *
 * 🟡 E o canal não é texto: quem ouve por leitor de tela, quem lê a notificação
 * fora da aba e quem não distingue verde de âmbar recebem **só a frase**. Cor
 * não é informação (WCAG 1.4.1) — e aqui a cor era a informação inteira.
 *
 * Então a aferição passou a ser sobre `t.texto` **sem o prefixo do canal**, e
 * sobre **todos os pares** de desfecho que `generate()` produz, não sobre um.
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

/** O rótulo do desfecho que o achado R1 criou. É o alvo das propriedades 2 e 3. */
const SEM_URL = "gravado, e o link não saiu";

/**
 * O DOMÍNIO: todo desfecho que `generate()` produz.
 *
 * ⚠️ Enumerado a partir dos ramos da função, não da dupla conveniente: são os
 * três pontos de saída de `generate()` — `!res.ok`, `res.data?.url` e o
 * `toast.warning` final. Desfecho novo = linha nova aqui, e todos os pares
 * passam a ser conferidos sozinhos.
 */
const DESFECHOS: { rotulo: string; resposta: unknown }[] = [
  {
    rotulo: "o PDF abriu",
    resposta: { ok: true, data: { documentId: "doc_1", url: "https://x/y.pdf" } },
  },
  { rotulo: SEM_URL, resposta: { ok: true, data: { documentId: "doc_1" } } },
  {
    rotulo: "a emissão recusou",
    resposta: {
      ok: false,
      error: "Somente quem conduziu o encontro pode emitir este documento.",
    },
  },
];

/**
 * O que o médico LÊ em cada desfecho — só o texto, sem o canal.
 *
 * ☠️ O `.map` copia na hora: `gerarReceita` devolve o MESMO array de `h.toasts`,
 * e a próxima chamada o esvazia. Guardar a referência faria o segundo desfecho
 * apagar o primeiro e a comparação passar por vácuo.
 */
async function lerTodosOsDesfechos(): Promise<Map<string, string[]>> {
  const lidos = new Map<string, string[]>();
  for (const { rotulo, resposta } of DESFECHOS) {
    const { toasts } = await gerarReceita(resposta);
    expect(toasts.length, `[${rotulo}] o médico não leu nada`).toBeGreaterThan(0);
    lidos.set(
      rotulo,
      toasts.map((t) => t.texto),
    );
  }
  expect(lidos.size, "algum desfecho não foi lido — a varredura mediria menos").toBe(
    DESFECHOS.length,
  );
  return lidos;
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

  it("🔴 o TEXTO distingue os três desfechos — o canal não carrega a diferença", async () => {
    /*
     * ⚠️ Nenhuma frase é comparada com literal: o que se exige é que os
     * desfechos sejam DISTINGUÍVEIS pelo que o médico lê. Reescrever a copy não
     * quebra isto; dizer a mesma coisa em dois desfechos, sim.
     *
     * O domínio é o CONJUNTO de desfechos que `generate()` produz, e a asserção
     * varre TODOS OS PARES — não a dupla que eu escolhesse.
     */
    const lidos = await lerTodosOsDesfechos();

    for (let i = 0; i < DESFECHOS.length; i += 1) {
      for (let j = i + 1; j < DESFECHOS.length; j += 1) {
        const a = DESFECHOS[i]!.rotulo;
        const b = DESFECHOS[j]!.rotulo;
        expect(
          lidos.get(a)!.filter((texto) => lidos.get(b)!.includes(texto)),
          `"${a}" e "${b}" põem o MESMO texto na tela — só a cor os separa`,
        ).toEqual([]);
      }
    }
  });

  it("🔴 e o caso sem URL DIZ O QUE FAZER — a instrução é o que não pode sumir", async () => {
    /*
     * ☠️ A metade que a comparação de pares NÃO prova, e é a que tem valor
     * clínico: distinguir "Documento gerado." de "Documento gerado!" satisfaz o
     * caso acima e não ajuda ninguém. O que o médico precisa no desfecho sem
     * URL é ONDE achar o documento — informação que os outros desfechos não têm
     * porque não precisam ter.
     *
     * A régua é o EXCEDENTE: palavras que só aparecem no texto do caso sem URL.
     * Ela não cita a copy, então reescrever a instrução não quebra o caso; apagá-la
     * quebra. Medido no HEAD: 11 palavras de excedente ("não foi possível abrir o
     * arquivo agora baixe pela lista de documentos"); com a mutação que apaga a
     * instrução, 0.
     *
     * ⚠️ **O furo, declarado**: a régua mede QUANTIDADE de informação nova, não
     * qualidade. Uma instrução de até 3 palavras, ou 4 palavras sem sentido,
     * passariam. O que ela fecha é o desaparecimento — que é o defeito medido.
     */
    const lidos = await lerTodosOsDesfechos();
    const palavras = (textos: string[]) =>
      new Set(textos.join(" ").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);

    const noCasoSemUrl = palavras(lidos.get(SEM_URL)!);
    const nosOutros = new Set(
      DESFECHOS.filter((d) => d.rotulo !== SEM_URL).flatMap((d) => [
        ...palavras(lidos.get(d.rotulo)!),
      ]),
    );
    const excedente = [...noCasoSemUrl].filter((p) => !nosOutros.has(p));

    expect(
      excedente.length,
      `o texto do caso sem URL não diz nada que os outros já não digam — excedente: ${JSON.stringify(excedente)}`,
    ).toBeGreaterThanOrEqual(4);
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
