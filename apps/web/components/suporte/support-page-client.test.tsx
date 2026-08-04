import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  SUPPORT_FILTERS_VAZIO,
  SUPPORT_SEARCH_DEBOUNCE_MS,
  type SupportFilters,
} from "./support-filters";
import { SupportPageClient, type SupportTicketCard } from "./support-page-client";

/**
 * LISTAGEM DE /suporte sob teste de COMPONENTE (D47).
 *
 * O que só existe aqui e nunca apareceria num teste de server action:
 *
 *   • o CTA do estado vazio ABRE o formulário de verdade (B12);
 *   • a busca espera o debounce antes de navegar;
 *   • a lista não recalcula a regra de papel: ela RENDERIZA o que recebeu, e o
 *     rótulo vem do `escopo` que o servidor mandou (D45).
 *
 * O runner é jsdom: nada aqui toca banco, rede ou server action de verdade.
 */

const replace = vi.fn();
const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push, refresh: vi.fn() }),
}));

// Reveal é só animação (motion). Fora do caminho, o teste afirma sobre conteúdo
// e não sobre transição — e nenhum critério de aceite depende do fade.
vi.mock("@/components/dashboard/reveal", () => ({
  Reveal: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const createSupportTicket = vi.fn();
vi.mock("@/lib/actions/support", () => ({
  createSupportTicket: (input: unknown) => createSupportTicket(input),
  replySupportTicket: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function card(over: Partial<SupportTicketCard> = {}): SupportTicketCard {
  return {
    id: "tkt_1",
    subject: "A agenda some depois de salvar",
    category: "PROBLEMA",
    status: "ABERTO",
    mensagens: 2,
    abertoPorVoce: true,
    abertoPor: null,
    ultimaMensagemRelativa: "há 5 min",
    ultimaMensagemAbsoluta: "23 de julho · 21:30",
    ...over,
  };
}

function renderLista(
  props: Partial<Parameters<typeof SupportPageClient>[0]> = {},
  filtros: Partial<SupportFilters> = {},
) {
  return render(
    <SupportPageClient
      rows={[]}
      total={0}
      page={1}
      totalPages={1}
      escopo="proprio"
      podeAbrir
      filtros={{ ...SUPPORT_FILTERS_VAZIO, ...filtros }}
      {...props}
    />,
  );
}

beforeEach(() => {
  replace.mockClear();
  push.mockClear();
  createSupportTicket.mockReset();
});

/* ── B12: o botão do estado vazio precisa FAZER alguma coisa ──────────────── */

describe("estado vazio (a lição do B12)", () => {
  it("o CTA abre o formulário de abertura de chamado", async () => {
    renderLista();

    const cta = screen.getByRole("button", { name: /abrir o primeiro chamado/i });
    // O B12 foi exatamente isto: um CTA de estado vazio que era `Link` para a
    // própria rota. Ele parecia funcionar, navegava para onde já se estava e não
    // acontecia nada. Um <button> não tem como cair nessa.
    expect(cta.tagName).toBe("BUTTON");
    expect(
      screen.queryByRole("link", { name: /abrir o primeiro chamado/i }),
    ).not.toBeInTheDocument();

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(cta);

    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByRole("textbox", { name: /assunto/i })).toBeInTheDocument();
    expect(
      within(dialogo).getByRole("textbox", { name: /o que está acontecendo/i }),
    ).toBeInTheDocument();
    expect(
      within(dialogo).getByRole("button", { name: /abrir chamado/i }),
    ).toBeInTheDocument();
  });

  it("o formulário avisa para não escrever dado de paciente (espelho do site)", async () => {
    renderLista();
    fireEvent.click(screen.getByRole("button", { name: /abrir o primeiro chamado/i }));

    const dialogo = await screen.findByRole("dialog");
    expect(
      within(dialogo).getByText(/não escreva nome nem dado de paciente/i),
    ).toBeInTheDocument();
  });

  it("quem não pode abrir chamado não vê CTA nenhum (sem botão morto)", () => {
    renderLista({ podeAbrir: false });
    expect(
      screen.queryByRole("button", { name: /abrir o primeiro chamado/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /novo chamado/i })).not.toBeInTheDocument();
  });

  it("vazio POR FILTRO é outro estado: oferece limpar, não abrir chamado", () => {
    renderLista({}, { q: "nota fiscal" });
    expect(screen.getByText(/nenhum chamado com esses filtros/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /limpar filtros/i })).toHaveAttribute(
      "href",
      "/suporte",
    );
    expect(
      screen.queryByRole("button", { name: /abrir o primeiro chamado/i }),
    ).not.toBeInTheDocument();
  });
});

/* ── D45: a UI ROTULA o escopo, não o recalcula ───────────────────────────── */

describe("escopo (D45)", () => {
  it("escopo 'proprio' rotula 'Seus chamados'", () => {
    renderLista({ rows: [card()], total: 1, escopo: "proprio" });
    expect(screen.getByText(/seus chamados/i)).toBeInTheDocument();
    // Sem coluna de autor: no escopo próprio, "aberto por você" em toda linha
    // é ruído.
    expect(screen.queryByText(/aberto por/i)).not.toBeInTheDocument();
  });

  it("escopo 'clinica' rotula 'Chamados da clínica' e mostra quem abriu", () => {
    renderLista({
      rows: [
        card({ id: "a", abertoPorVoce: false, abertoPor: "Dra. Ana" }),
        card({ id: "b", abertoPorVoce: true, abertoPor: "Você mesmo" }),
      ],
      total: 2,
      escopo: "clinica",
    });
    expect(screen.getByText(/chamados da clínica/i)).toBeInTheDocument();
    expect(screen.getByText(/aberto por Dra\. Ana/i)).toBeInTheDocument();
    expect(screen.getByText(/aberto por você/i)).toBeInTheDocument();
  });

  it("renderiza EXATAMENTE as linhas recebidas — nada de filtrar no cliente", () => {
    // A garantia é estrutural: o componente não tem `.filter()`. Cinco linhas
    // entram, cinco itens saem. Se um dia alguém "esconder" uma aqui, o número
    // deixa de bater — e esconder no cliente é o furo que a D45 evita.
    const rows = Array.from({ length: 5 }, (_, i) =>
      card({ id: `t${i}`, subject: `Chamado ${i}` }),
    );
    renderLista({ rows, total: 5, escopo: "clinica" });
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });
});

/* ── XSS armazenado no ASSUNTO ────────────────────────────────────────────── */

/**
 * O CORPO já tem teste de escape em `ticket-thread.test.tsx`. O ASSUNTO não
 * tinha, e ele é o campo de texto livre com MAIS superfícies de saída no
 * produto: o card desta listagem, o cabeçalho da thread, o breadcrumb, e — no
 * sprint 3 da SPEC-ADMIN-OPERACAO — a fila do painel admin.
 *
 * Ele também é o campo com a maior chance de conter marcação sem má intenção:
 * "o botão <salvar> sumiu" é um assunto de chamado perfeitamente normal.
 *
 * A defesa é a mesma do corpo e pela mesma razão: escapar na SAÍDA, não
 * sanitizar na entrada. Interpolação em JSX escapa; `dangerouslySetInnerHTML`
 * não. Este teste é o que fica vermelho no dia em que alguém trocar um pelo
 * outro para "renderizar negrito no assunto".
 */
describe("XSS armazenado no assunto do chamado", () => {
  const PAYLOAD = '<img src=x onerror="window.__xss=1">';

  it("o assunto vira TEXTO no card, não elemento no DOM", () => {
    const { container } = renderLista({
      rows: [card({ subject: PAYLOAD })],
      total: 1,
    });

    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[onerror]")).toBeNull();
    // E continua LEGÍVEL: escapar não pode virar sumir com o texto da pessoa.
    expect(screen.getByText(PAYLOAD)).toBeInTheDocument();
  });

  it("marcação no assunto não vira estrutura na lista (um card continua um card)", () => {
    renderLista({
      rows: [
        card({ id: "a", subject: '</a><li><a href="https://mau.test">clique</a>' }),
        card({ id: "b", subject: "Chamado normal" }),
      ],
      total: 2,
    });

    // Dois itens, dois links DENTRO DA LISTA — o assunto do primeiro não
    // injetou nem um nem outro. (A toolbar tem links próprios; a asserção é
    // sobre a lista de chamados, que é onde o assunto é renderizado.)
    const lista = screen.getByRole("list", { name: /chamados/i });
    expect(within(lista).getAllByRole("listitem")).toHaveLength(2);
    const links = within(lista).getAllByRole("link");
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link.getAttribute("href")).toMatch(/^\/suporte\/(a|b)$/);
    }
  });
});

/* ── Baseline de listagem: busca com debounce ─────────────────────────────── */

describe("busca textual", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("só navega DEPOIS do debounce, e sem perder o filtro de status", () => {
    vi.useFakeTimers();
    renderLista({ rows: [card()], total: 1 }, { status: "ABERTO" });

    fireEvent.change(screen.getByLabelText(/buscar por assunto/i), {
      target: { value: "agenda" },
    });

    act(() => {
      vi.advanceTimersByTime(SUPPORT_SEARCH_DEBOUNCE_MS - 1);
    });
    // Uma navegação por tecla faria seis queries para escrever "agenda".
    expect(replace).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/suporte?q=agenda&status=ABERTO", {
      scroll: false,
    });
  });

  it("digitação contínua reinicia a espera — uma navegação, não uma por letra", () => {
    vi.useFakeTimers();
    renderLista();
    const campo = screen.getByLabelText(/buscar por assunto/i);

    for (const valor of ["a", "ag", "age", "agen"]) {
      fireEvent.change(campo, { target: { value: valor } });
      act(() => {
        vi.advanceTimersByTime(100);
      });
    }
    expect(replace).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(SUPPORT_SEARCH_DEBOUNCE_MS);
    });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/suporte?q=agen", { scroll: false });
  });

  it("montar a tela com um termo já na URL não dispara navegação nenhuma", () => {
    vi.useFakeTimers();
    renderLista({}, { q: "agenda" });
    act(() => {
      vi.advanceTimersByTime(SUPPORT_SEARCH_DEBOUNCE_MS * 3);
    });
    // Sem a guarda de "já aplicado", o efeito se auto-alimentaria: navega,
    // recebe os mesmos filtros, navega de novo.
    expect(replace).not.toHaveBeenCalled();
  });
});

/* ── Filtros e paginação continuam sendo LINKS (funcionam sem JS) ─────────── */

describe("filtros e paginação em links de verdade", () => {
  it("as pílulas de status são links com o filtro na URL, e marcam a atual", () => {
    renderLista({ rows: [card()], total: 1 }, { status: "FECHADO" });

    const grupo = screen.getByRole("group", { name: /filtrar por status/i });
    expect(within(grupo).getByRole("link", { name: "Todos" })).toHaveAttribute(
      "href",
      "/suporte",
    );
    const atual = within(grupo).getByRole("link", { name: "Fechado" });
    expect(atual).toHaveAttribute("href", "/suporte?status=FECHADO");
    expect(atual).toHaveAttribute("aria-current", "true");
  });

  it("a paginação preserva busca e status, e anuncia o total do filtro", () => {
    renderLista(
      { rows: [card()], total: 42, page: 2, totalPages: 3 },
      { q: "agenda", status: "ABERTO", page: 2 },
    );

    const nav = screen.getByRole("navigation", { name: /paginação de chamados/i });
    expect(
      within(nav).getByRole("link", { name: /próxima página/i }),
    ).toHaveAttribute("href", "/suporte?q=agenda&status=ABERTO&p=3");
    expect(within(nav).getByText(/42 chamados no filtro/i)).toBeInTheDocument();
  });
});

/* ── Abertura de chamado: o texto sobrevive ao erro ───────────────────────── */

/**
 * Escolhe o tipo no `Select` do design system (Radix). O clique não abre a
 * lista em jsdom — não há layout nem ponteiro de verdade —, mas o teclado abre,
 * e teclado é o caminho que a acessibilidade exige que funcione de qualquer
 * forma.
 */
async function escolherTipo(dialogo: HTMLElement, rotulo: RegExp) {
  fireEvent.keyDown(within(dialogo).getByRole("combobox", { name: /tipo do chamado/i }), {
    key: "Enter",
  });
  fireEvent.click(await screen.findByRole("option", { name: rotulo }));
}

describe("abertura de chamado", () => {
  it("erro do servidor não apaga o que a pessoa escreveu", async () => {
    createSupportTicket.mockResolvedValue({
      ok: false,
      error: "Não foi possível abrir o chamado. Tente de novo em instantes.",
      code: "FALHA",
    });
    renderLista();

    fireEvent.click(screen.getByRole("button", { name: /abrir o primeiro chamado/i }));
    const dialogo = await screen.findByRole("dialog");

    const assunto = within(dialogo).getByRole("textbox", { name: /assunto/i });
    const corpo = within(dialogo).getByRole("textbox", {
      name: /o que está acontecendo/i,
    });
    await escolherTipo(dialogo, /^problema$/i);
    fireEvent.change(assunto, { target: { value: "A agenda some" } });
    fireEvent.change(corpo, {
      target: { value: "Salvo o agendamento e ele desaparece da lista." },
    });

    fireEvent.click(within(dialogo).getByRole("button", { name: /abrir chamado/i }));

    expect(createSupportTicket).toHaveBeenCalledWith({
      category: "PROBLEMA",
      subject: "A agenda some",
      body: "Salvo o agendamento e ele desaparece da lista.",
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/não foi possível abrir/i);
    // O diálogo continua aberto COM o texto: reescrever tudo depois de uma falha
    // de rede é o jeito mais rápido de fazer alguém desistir de pedir ajuda.
    expect(assunto).toHaveValue("A agenda some");
    expect(corpo).toHaveValue("Salvo o agendamento e ele desaparece da lista.");
  });

  it("sem categoria escolhida, o erro é no campo — e nada é enviado", async () => {
    renderLista();

    fireEvent.click(screen.getByRole("button", { name: /abrir o primeiro chamado/i }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.change(within(dialogo).getByRole("textbox", { name: /assunto/i }), {
      target: { value: "Assunto qualquer" },
    });
    fireEvent.change(
      within(dialogo).getByRole("textbox", { name: /o que está acontecendo/i }),
      { target: { value: "Descrição com mais de dez caracteres." } },
    );
    fireEvent.click(within(dialogo).getByRole("button", { name: /abrir chamado/i }));

    expect(await within(dialogo).findByText(/escolha o tipo do chamado/i)).toBeInTheDocument();
    expect(createSupportTicket).not.toHaveBeenCalled();
  });
});

/* ── Acessibilidade do formulário (gate `acessibilidade` da 4.2) ──────────── */

/**
 * Estes três testes existem porque os três defeitos foram MEDIDOS no navegador,
 * não deduzidos: o foco ficava no botão "Abrir chamado" depois de um envio
 * inválido, o `aria-required` não existia apesar do asterisco na tela, e
 * cancelar o diálogo jogava o foco no `<body>`.
 *
 * Nenhum deles aparece olhando a tela — todos aparecem usando teclado ou leitor
 * de tela, que é exatamente por que voltariam sem um teste segurando.
 */
describe("acessibilidade do diálogo de novo chamado", () => {
  async function abrirDialogo() {
    const cta = screen.getByRole("button", { name: /abrir o primeiro chamado/i });
    cta.focus();
    fireEvent.click(cta);
    return { cta, dialogo: await screen.findByRole("dialog") };
  }

  it("envio inválido leva o foco ao primeiro campo com erro e ANUNCIA os erros", async () => {
    renderLista();
    const { dialogo } = await abrirDialogo();

    const enviar = within(dialogo).getByRole("button", { name: /abrir chamado/i });
    enviar.focus();
    fireEvent.click(enviar);

    // `aria-describedby` só é lido quando o foco ENTRA no campo: sem mover o
    // foco, quem usa leitor de tela aperta enviar e não recebe notícia nenhuma.
    await waitFor(() =>
      expect(within(dialogo).getByRole("combobox", { name: /tipo do chamado/i })).toHaveFocus(),
    );

    // E os três erros são regiões de alerta, não parágrafos mudos.
    const alertas = within(dialogo)
      .getAllByRole("alert")
      .map((e) => e.textContent ?? "");
    expect(alertas).toHaveLength(3);
    expect(alertas.join(" | ")).toMatch(/escolha o tipo do chamado/i);
    expect(alertas.join(" | ")).toMatch(/assunto/i);
  });

  it("os campos obrigatórios se anunciam como obrigatórios, não só com asterisco", async () => {
    renderLista();
    const { dialogo } = await abrirDialogo();

    // O asterisco do `Label required` é `aria-hidden` de propósito — quem
    // entrega a informação para o leitor de tela é o `aria-required`.
    expect(
      within(dialogo).getByRole("combobox", { name: /tipo do chamado/i }),
    ).toHaveAttribute("aria-required", "true");
    expect(within(dialogo).getByRole("textbox", { name: /assunto/i })).toBeRequired();
    expect(
      within(dialogo).getByRole("textbox", { name: /o que está acontecendo/i }),
    ).toBeRequired();
  });

  it("fechar devolve o foco ao botão que abriu — e não ao topo do documento", async () => {
    renderLista();
    const { cta, dialogo } = await abrirDialogo();

    fireEvent.click(within(dialogo).getByRole("button", { name: /cancelar/i }));

    // O `DialogContent` é aberto por ESTADO, sem `DialogTrigger`. Antes do B36 o
    // Radix cancelava a própria restauração e o foco caía no `<body>`, com a
    // lista inteira para tabular de novo. Agora o retorno é do PRIMITIVO — esta
    // tela não guarda mais o gatilho na mão, e o foco volta ao botão mesmo
    // assim. É a prova do fix no fluxo real de /suporte.
    await waitFor(() => expect(cta).toHaveFocus());
  });
});

/* ── Baseline de listagem: mudança de resultado é ANUNCIADA (WCAG 4.1.3) ──── */

describe("resultado da busca anunciado", () => {
  it("a contagem vive numa região polida, inclusive quando não há paginação", () => {
    renderLista({ rows: [card()], total: 1, page: 1, totalPages: 1 });

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent(/1 chamado no resultado/i);
  });

  it("filtro sem resultado também é anunciado — silêncio não é resposta", () => {
    renderLista({ rows: [], total: 0 }, { q: "nota fiscal" });
    expect(screen.getByRole("status")).toHaveTextContent(/nenhum resultado/i);
  });
});
