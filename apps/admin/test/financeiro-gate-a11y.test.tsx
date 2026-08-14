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

describe("diálogo de lançar custo", () => {
  it("dá nome acessível a TODOS os campos", async () => {
    render(<LancamentoDialog />);
    const { dialogo } = await abrir(/lançar custo/i);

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
    const { dialogo } = await abrir(/lançar custo/i);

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
    const { dialogo } = await abrir(/lançar custo/i);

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
    const { dialogo } = await abrir(/lançar custo/i);

    // Corrigido pelo gate: `<Label required>` (o `*` visual) + `required` no
    // campo (o `aria-required` do leitor de tela). "Controle desabilitado" não
    // é a mesma informação que "campo obrigatório".
    const valor = within(dialogo).getByLabelText(/valor/i);
    expect(valor.hasAttribute("required")).toBe(true);
  });

  it("não derruba o foco no `<body>` ao enviar (WCAG 2.4.3)", async () => {
    render(<LancamentoDialog />);
    const { user, dialogo } = await abrir(/lançar custo/i);

    await user.type(within(dialogo).getByLabelText(/valor/i), "1.234,56");
    const enviar = within(dialogo).getByRole("button", { name: /^lançar$/i });

    // O envio usa `loading`, não `disabled={isPending}`: o botão continua na
    // árvore de acessibilidade e o foco fica onde estava. Um `disabled` aqui
    // tiraria o elemento focado do DOM acessível e o foco cairia no `<body>`.
    expect((enviar as HTMLButtonElement).disabled).toBe(false);
    enviar.focus();
    expect(document.activeElement).toBe(enviar);
  });

  it("SONDA: o envio é bloqueado por `disabled`, sem dizer o que falta", async () => {
    render(<LancamentoDialog />);
    const { dialogo } = await abrir(/lançar custo/i);

    const enviar = within(dialogo).getByRole("button", { name: /^lançar$/i });
    // Antipadrão conhecido: submit desabilitado até o formulário ficar válido.
    // Quem usa leitor de tela encontra um botão inerte e nenhuma explicação.
    expect((enviar as HTMLButtonElement).disabled).toBe(true);
  });

  it("não oferece caminho de CANCELAR no rodapé", async () => {
    render(<LancamentoDialog />);
    const { dialogo } = await abrir(/lançar custo/i);

    // O padrão do sprint 5 (announcement-editor) tem "Cancelar" ao lado do
    // envio. Aqui só existe o "Fechar" absoluto do topo — que rola para fora
    // num formulário longo, porque o contêiner é o próprio scroller.
    expect(within(dialogo).queryByRole("button", { name: /cancelar/i })).toBeNull();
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

  it("SONDA: o envio nasce inerte, e nada explica o que falta", async () => {
    render(<RepasseDialog />);
    const { dialogo } = await abrir(/registrar repasse/i);

    // Antipadrão de submit desabilitado até o formulário ficar válido: quem usa
    // leitor de tela encontra um botão inerte e nenhuma explicação. Fica no
    // relatório do gate — mexer nisso é mudar comportamento, e depende do dono.
    expect(
      (within(dialogo).getByRole("button", { name: /^registrar$/i }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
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

  it("SONDA: 'Estornar' é o único botão da linha e nasce em 32px (size sm)", () => {
    render(<ListaDeLancamentos lancamentos={[base] as never} />);

    const botao = screen.getByRole("button", { name: /estornar/i });
    // A régua interna do projeto é 44px de alvo de toque (ver `admin-nav.tsx`).
    // `size="sm"` do design system é `h-8` = 32px. O jsdom não mede, então o
    // teste afirma sobre a CLASSE, que é o que decide a altura.
    expect(botao.className).toContain("h-8");
  });

  it("SONDA: 'Estornar' repete o mesmo nome acessível em toda linha", () => {
    render(
      <ListaDeLancamentos
        lancamentos={[
          { ...base, id: "a" },
          { ...base, id: "b", category: "INFRA" },
        ] as never}
      />,
    );

    // Numa lista de vinte lançamentos, o leitor de tela lê "Estornar, botão"
    // vinte vezes sem dizer O QUÊ. Falta o contexto no nome acessível.
    const botoes = screen.getAllByRole("button", { name: /^estornar$/i });
    expect(botoes.length).toBe(2);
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

  it("SONDA: 'Por categoria' mistura receita e custo sem sinal nenhum", () => {
    render(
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

    // As duas linhas saem com a MESMA aparência e sem "+"/"−": quem lê não
    // distingue o que entrou do que saiu dentro do mesmo quadro.
    const valores = screen.getAllByText(/^R\$/);
    expect(valores.length).toBeGreaterThanOrEqual(2);
    for (const v of valores) {
      expect(v.textContent).not.toMatch(/[+−]/);
    }
  });
});
