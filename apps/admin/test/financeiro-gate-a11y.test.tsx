import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Sondas de ACESSIBILIDADE da aba Financeiro (Sprint 9, feature 9.5).
 *
 * ⚠️ Este arquivo é do GATE `acessibilidade`, não da malha funcional — o
 * `financeiro-painel.test.tsx` cobre o conteúdo (ressalvas, totais, lista). Aqui
 * o objeto é outro: nome acessível de cada campo, ligação `aria-describedby`,
 * ordem de cabeçalho e o que o leitor de tela recebe.
 *
 * O que ele NÃO consegue afirmar, e por isso não afirma: LARGURA. O jsdom não
 * faz layout, o `ResizeObserver` da suíte é um stub inerte, e um teste que
 * dissesse "cabe em 375px" estaria inventando. Densidade e quebra de linha
 * ficaram como leitura de código no relatório do gate.
 */

/*
 * As server actions moram atrás de `server-only` + Prisma. O que este arquivo
 * exercita é o FORMULÁRIO, não a escrita — dublar a action é o que permite
 * montar o diálogo sem banco.
 */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));

vi.mock("@/lib/actions/finance", () => ({
  criarLancamentoAction: vi.fn(async () => ({ ok: true as const, data: undefined })),
  registrarRepasseAction: vi.fn(async () => ({ ok: true as const, data: undefined })),
  estornarLancamentoAction: vi.fn(async () => ({ ok: true as const, data: undefined })),
}));

const { LancamentoDialog } = await import(
  "@/app/(admin)/financeiro/_components/lancamento-dialog"
);
const { RepasseDialog } = await import("@/app/(admin)/financeiro/_components/repasse-dialog");
const { ListaDeLancamentos } = await import(
  "@/app/(admin)/financeiro/_components/lista-de-lancamentos"
);
const { RelatorioCard } = await import(
  "@/app/(admin)/financeiro/_components/relatorio-card"
);
const { montarRelatorio } = await import("@repo/contracts");

afterEach(cleanup);

/** Abre um diálogo pelo rótulo do gatilho e devolve o `dialog`. */
async function abrir(nomeDoGatilho: RegExp) {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: nomeDoGatilho }));
  return { user, dialogo: await screen.findByRole("dialog") };
}

describe("diálogo de lançar", () => {
  it("dá nome acessível a TODOS os campos", async () => {
    render(<LancamentoDialog />);
    const { dialogo } = await abrir(/^lançar$/i);

    // Um campo sem nome é um campo que o leitor de tela anuncia como "editar
    // texto" e nada mais (WCAG 4.1.2).
    for (const campo of within(dialogo).getAllByRole("textbox")) {
      expect(campo.getAttribute("aria-label") ?? campo.id).toBeTruthy();
    }
    // O `*` do `<Label required>` entra no textContent do rótulo (mas NÃO no
    // nome acessível — ele é `aria-hidden`), daí o `\*?` no fim.
    expect(within(dialogo).getByLabelText(/^valor\s*\*?$/i)).toBeDefined();
    expect(within(dialogo).getByLabelText(/^motivo$/i)).toBeDefined();
    expect(within(dialogo).getByLabelText(/^fornecedor$/i)).toBeDefined();
    expect(within(dialogo).getByLabelText(/data do pagamento/i)).toBeDefined();
    expect(within(dialogo).getByRole("combobox", { name: /categoria/i })).toBeDefined();
  });

  it("liga cada ajuda ao campo por aria-describedby, e o alvo EXISTE", async () => {
    render(<LancamentoDialog />);
    const { dialogo } = await abrir(/^lançar$/i);

    for (const campo of within(dialogo).getAllByRole("textbox")) {
      const ids = (campo.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
      for (const id of ids) {
        // `aria-describedby` apontando para id inexistente é silêncio, não ajuda.
        expect(document.getElementById(id), `${campo.id} descreve ${id}`).not.toBeNull();
      }
    }
  });

  it("a caixa das duas datas tem nome acessível", async () => {
    render(<LancamentoDialog />);
    const { dialogo } = await abrir(/^lançar$/i);

    const caixa = within(dialogo).getByRole("checkbox");
    expect(caixa.textContent ?? "").toBeDefined();
    // O nome vem do <label> que a envolve — se a associação implícita falhar,
    // o leitor anuncia só "caixa de seleção, marcada".
    expect(
      within(dialogo).queryByRole("checkbox", { name: /consumido no mesmo mês/i }),
    ).not.toBeNull();
  });

  it("anuncia 'Valor' como obrigatório (WCAG 3.3.2)", async () => {
    render(<LancamentoDialog />);
    const { dialogo } = await abrir(/^lançar$/i);

    // Corrigido pelo gate: `<Label required>` (o `*` visual) + `required` no
    // campo (o `aria-required` do leitor de tela). "Controle desabilitado" não
    // é a mesma informação que "campo obrigatório".
    const valor = within(dialogo).getByLabelText(/valor/i);
    expect(valor.hasAttribute("required")).toBe(true);
  });

  it("não derruba o foco no `<body>` ao enviar (WCAG 2.4.3)", async () => {
    render(<LancamentoDialog />);
    const { user, dialogo } = await abrir(/^lançar$/i);

    await user.type(within(dialogo).getByLabelText(/valor/i), "1.234,56");
    const enviar = within(dialogo).getByRole("button", { name: /^lançar$/i });

    // O envio usa `loading`, não `disabled={isPending}`: o botão continua na
    // árvore de acessibilidade e o foco fica onde estava. Um `disabled` aqui
    // tiraria o elemento focado do DOM acessível e o foco cairia no `<body>`.
    expect((enviar as HTMLButtonElement).disabled).toBe(false);
    enviar.focus();
    expect(document.activeElement).toBe(enviar);
  });

  /**
   * ⚠️ ESTA SONDA DOCUMENTAVA O ANTIPADRÃO E AGORA TRANCA O CONSERTO.
   *
   * O envio nascia `disabled` até o formulário ficar válido — antipadrão nº 2
   * da `padroes-ui`: quem usa leitor de tela encontra um controle que não
   * responde e NENHUMA explicação do que falta. Agora o botão sempre envia, a
   * validação acontece no envio e o erro aparece por campo, com o foco indo até
   * o primeiro inválido. Nome mudou junto com o corpo (regra do B124).
   */
  it("o envio SEMPRE responde, e o erro diz o que falta (B164 fechado)", async () => {
    render(<LancamentoDialog />);
    const { user, dialogo } = await abrir(/^lançar$/i);

    const enviar = within(dialogo).getByRole("button", { name: /^lançar$/i });
    expect((enviar as HTMLButtonElement).disabled).toBe(false);

    await user.click(enviar);

    // Sem valor, o erro é do CAMPO — não um silêncio nem um alerta genérico.
    expect(await within(dialogo).findByText(/informe o valor/i)).toBeDefined();
    expect(within(dialogo).getByLabelText(/valor/i).getAttribute("aria-invalid")).toBe("true");
  });

  /**
   * O foco é a outra metade: num diálogo rolável de seis campos, a mensagem
   * sozinha não alcança quem apertou o botão do rodapé — ela nasce no topo,
   * fora da viewport, e a tela parece não ter reagido (B165).
   */
  it("e o foco VAI até o campo que recusou", async () => {
    render(<LancamentoDialog />);
    const { user, dialogo } = await abrir(/^lançar$/i);

    await user.click(within(dialogo).getByRole("button", { name: /^lançar$/i }));
    await within(dialogo).findByText(/informe o valor/i);

    await vi.waitFor(() => {
      expect(document.activeElement).toBe(within(dialogo).getByLabelText(/valor/i));
    });
  });

  /**
   * ⚠️ O "X" DO DIÁLOGO ROLA PARA FORA DA TELA, e é por isso que "Cancelar"
   * precisa existir. O fechar do `DialogContent` é `absolute top-3` DENTRO do
   * contêiner de rolagem, e elemento absoluto num scroller rola junto: neste
   * formulário — seis campos, sete quando a caixa das datas é desmarcada — quem
   * chega ao rodapé em 375px não o vê mais. Sobrava `Esc` (não existe em
   * celular) ou tocar no overlay (ninguém descobre) — B156.
   */
  it("oferece CANCELAR no rodapé, junto do envio (B156 fechado)", async () => {
    render(<LancamentoDialog />);
    const { dialogo } = await abrir(/^lançar$/i);

    expect(within(dialogo).getByRole("button", { name: /cancelar/i })).toBeDefined();
  });
});

describe("diálogo de registrar repasse", () => {
  it("dá nome acessível a todos os campos", async () => {
    render(<RepasseDialog />);
    const { dialogo } = await abrir(/registrar repasse/i);

    expect(within(dialogo).getByLabelText(/^sócio\s*\*?$/i)).toBeDefined();
    expect(within(dialogo).getByLabelText(/valor repassado/i)).toBeDefined();
    expect(within(dialogo).getByLabelText(/data do repasse/i)).toBeDefined();
    expect(within(dialogo).getByLabelText(/observação/i)).toBeDefined();
  });

  it("anuncia 'Sócio' e 'Valor repassado' como obrigatórios (WCAG 3.3.2)", async () => {
    render(<RepasseDialog />);
    const { dialogo } = await abrir(/registrar repasse/i);

    expect(within(dialogo).getByLabelText(/sócio/i).hasAttribute("required")).toBe(true);
    expect(within(dialogo).getByLabelText(/valor repassado/i).hasAttribute("required")).toBe(
      true,
    );
  });

  /**
   * ⚠️ SONDA VIRADA EM TRAVA. O envio nascia inerte até o formulário ficar
   * válido, e quem usa leitor de tela encontrava um botão que não responde sem
   * nenhuma explicação do que falta. Agora ele sempre envia e diz, por campo, o
   * que recusou — com o foco indo até lá (B164/B165 fechados).
   */
  it("o envio SEMPRE responde, e o erro diz o que falta (B164 fechado)", async () => {
    render(<RepasseDialog />);
    const { user, dialogo } = await abrir(/registrar repasse/i);

    const enviar = within(dialogo).getByRole("button", { name: /^registrar$/i });
    expect((enviar as HTMLButtonElement).disabled).toBe(false);

    await user.click(enviar);

    expect(await within(dialogo).findByText(/diga a quem foi o repasse/i)).toBeDefined();
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(within(dialogo).getByLabelText(/sócio/i));
    });
  });

  it("e oferece CANCELAR no rodapé (B156 fechado)", async () => {
    render(<RepasseDialog />);
    const { dialogo } = await abrir(/registrar repasse/i);

    expect(within(dialogo).getByRole("button", { name: /cancelar/i })).toBeDefined();
  });
});

describe("lista de lançamentos", () => {
  const base = {
    id: "l1",
    kind: "CUSTO" as const,
    category: "IA_RECARGA",
    amountCents: 50_000,
    currency: "BRL",
    description: "Recarga por alta demanda",
    supplier: "Anthropic",
    cashDate: new Date("2026-08-15T00:00:00.000Z"),
    competenceDate: new Date("2026-08-15T00:00:00.000Z"),
    voidedAt: null as Date | null,
    voidReason: null as string | null,
    source: "MANUAL" as const,
    stripeMode: null as string | null,
  };

  it("o sinal de entrada/saída não depende de cor", () => {
    render(
      <ListaDeLancamentos
        lancamentos={[
          { ...base, id: "a", kind: "RECEITA", category: "ASSINATURA" },
          { ...base, id: "b" },
        ] as never}
      />,
    );

    // "+" e "−" carregam o sinal no TEXTO — é o que sobrevive ao daltonismo e
    // ao print em preto e branco (WCAG 1.4.1).
    expect(screen.getByText(/\+ R\$/)).toBeDefined();
    expect(screen.getByText(/− R\$/)).toBeDefined();
  });

  it("o selo de modo de teste é TEXTO, não só cor", () => {
    render(
      <ListaDeLancamentos
        lancamentos={[
          { ...base, id: "a", kind: "RECEITA", source: "STRIPE", stripeMode: "test" },
        ] as never}
      />,
    );

    expect(screen.getByText(/modo de teste/i)).toBeDefined();
  });

  /**
   * ⚠️ SONDA VIRADA EM TRAVA — o alvo de toque (B153).
   *
   * `size="sm"` do design system é `h-8` = 32px, e a régua interna do projeto é
   * 44 (ver `admin-nav.tsx`: *"o piso de toque não cede à densidade — 24px é
   * piso de PONTEIRO (SC 2.5.8), outra coisa"*). A receita já existia aplicada
   * duas vezes no painel, e o financeiro repetia os call-sites sem ela.
   *
   * O jsdom não mede pixel, então o teste afirma sobre a CLASSE — que é o que
   * decide a altura.
   */
  it("'Estornar' respeita o piso de toque no celular (B153 fechado)", () => {
    render(<ListaDeLancamentos lancamentos={[base] as never} />);

    const botao = screen.getByRole("button", { name: /estornar/i });
    expect(botao.className).toContain("h-11");
    // E volta a 32px no desktop, onde o alvo é de ponteiro.
    expect(botao.className).toContain("sm:h-8");
  });

  /**
   * ⚠️ SONDA VIRADA EM TRAVA — o nome acessível (B167).
   *
   * Numa lista de vinte lançamentos, a lista de botões do leitor de tela era
   * vinte vezes "Estornar" sem dizer O QUÊ. O contexto existe no `<li>`, então
   * a 2.4.6 era defensável — mas quem navega pulando de botão em botão não
   * passa pelo contexto.
   */
  it("cada 'Estornar' diz O QUE vai estornar (B167 fechado)", () => {
    render(
      <ListaDeLancamentos
        lancamentos={[
          { ...base, id: "a" },
          { ...base, id: "b", category: "INFRA" },
        ] as never}
      />,
    );

    const botoes = screen.getAllByRole("button", { name: /^estornar:/i });
    expect(botoes.length).toBe(2);
    // E os dois nomes são DIFERENTES: é o ponto inteiro do achado.
    const nomes = botoes.map((b) => b.getAttribute("aria-label"));
    expect(new Set(nomes).size).toBe(2);
    // O nome carrega categoria, valor e data — o suficiente para escolher.
    expect(nomes[0]).toMatch(/R\$/);
  });
});

describe("relatório", () => {
  const lanc = (over: Record<string, unknown> = {}) => ({
    kind: "CUSTO" as const,
    category: "IA_RECARGA",
    amountCents: 50_000,
    currency: "BRL",
    competenceDate: new Date("2026-08-15T00:00:00.000Z"),
    cashDate: new Date("2026-08-15T00:00:00.000Z"),
    voidedAt: null,
    ...over,
  });

  it("o resultado diz 'sobrou'/'faltou' em TEXTO", () => {
    render(
      <RelatorioCard
        titulo="Caixa (DFC)"
        pergunta="Sobrou dinheiro este mês?"
        explicacao="x"
        relatorio={montarRelatorio([lanc()] as never, "2026-08", "caixa")}
      />,
    );

    expect(screen.getByText(/faltou/i)).toBeDefined();
  });

  /**
   * ⚠️ ESTA SONDA VIROU VÁCUO ANTES DE VIRAR TRAVA — E O VÁCUO É A LIÇÃO.
   *
   * Ela nasceu afirmando que "Por categoria" misturava receita e custo sem
   * sinal, e conferia isso com `getAllByText(/^R\$/)`. Quando o conserto pôs o
   * `+`/`−` nas linhas, o texto virou `"+ R$ 1.200,00"` — e o seletor, ancorado
   * em `^R$`, DEIXOU DE ALCANÇAR justamente as linhas que ele existia para
   * vigiar. Sobraram três valores de outra parte do card, todos sem sinal, e o
   * teste seguiu verde afirmando o contrário do que o código passou a fazer.
   *
   * Um teste que fica verde tanto com o defeito quanto com o conserto não vale
   * nada — e este ficava verde de novo se alguém apagasse o `+`/`−` amanhã.
   * Achado pelo evaluator (B182). A trava abaixo olha as linhas de categoria
   * pelo que elas SÃO (os `<dd>` do quadro), não por um prefixo de texto que o
   * conserto podia mover.
   */
  it("'Por categoria' diz o SINAL de cada linha, e a receita não se disfarça de custo", () => {
    const { container } = render(
      <RelatorioCard
        titulo="Resultado (DRE)"
        pergunta="O negócio deu lucro este mês?"
        explicacao="x"
        relatorio={
          montarRelatorio(
            [
              lanc({ kind: "RECEITA", category: "ASSINATURA", amountCents: 120_000 }),
              lanc(),
            ] as never,
            "2026-08",
            "competencia",
          ) as never
        }
      />,
    );

    /*
     * O quadro por categoria é o `<dl>` que vem depois do título "Por
     * categoria" — ancorar no HEADING é o que sobrevive a mudança de texto,
     * porque o heading é conteúdo com significado, e não formatação.
     */
    const titulo = screen.getByText(/por categoria/i);
    const quadro = titulo.parentElement!.querySelector("dl");
    expect(quadro).not.toBeNull();

    const valores = Array.from(quadro!.querySelectorAll("dd")).map((d) => d.textContent ?? "");
    expect(valores).toHaveLength(2);
    // TODA linha carrega sinal — nenhuma fica ambígua.
    for (const v of valores) expect(v).toMatch(/^[+−]\s/);
    // E os dois sinais são DIFERENTES: é o ponto do quadro.
    expect(valores.some((v) => v.startsWith("+"))).toBe(true);
    expect(valores.some((v) => v.startsWith("−"))).toBe(true);

    expect(container).toBeDefined();
  });
});
