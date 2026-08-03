import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SUPPORT_BODY_MAX } from "@repo/contracts";

import { TicketThread, type ThreadMessageVM } from "./ticket-thread";

/**
 * THREAD DE UM CHAMADO sob teste de COMPONENTE (D47).
 *
 * Os quatro comportamentos que a SPEC lista como casos alternativos e que só
 * existem aqui — nenhum deles apareceria num teste de server action:
 *
 *   1. XSS armazenado: o corpo é ESCAPADO na renderização;
 *   2. chamado FECHADO continua legível, com resposta bloqueada e reabertura;
 *   3. erro de envio NÃO perde o texto digitado;
 *   4. o teto de 5.000 caracteres tem contador e bloqueio no cliente.
 */

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace: vi.fn(), push: vi.fn() }),
}));

const replySupportTicket = vi.fn();
vi.mock("@/lib/actions/support", () => ({
  replySupportTicket: (input: unknown) => replySupportTicket(input),
  createSupportTicket: vi.fn(),
}));

const MENSAGENS: ThreadMessageVM[] = [
  {
    id: "m1",
    authorType: "USUARIO",
    autor: "Você",
    quando: "23 de julho · 09:10",
    body: "A agenda some depois de salvar.",
  },
  {
    id: "m2",
    authorType: "ADMIN",
    autor: "Suporte Zyma",
    quando: "23 de julho · 14:02",
    body: "Recebemos. Consegue dizer a data e a hora do agendamento?",
  },
];

function renderThread(over: Partial<Parameters<typeof TicketThread>[0]> = {}) {
  return render(
    <TicketThread
      ticketId="tkt_1"
      status="RESPONDIDO"
      mensagens={MENSAGENS}
      podeResponder
      {...over}
    />,
  );
}

beforeEach(() => {
  refresh.mockClear();
  replySupportTicket.mockReset();
  replySupportTicket.mockResolvedValue({
    ok: true,
    data: { status: "EM_ANDAMENTO", reaberto: false },
  });
});

/* ── 1. XSS armazenado ────────────────────────────────────────────────────── */

describe("XSS armazenado: a defesa é na renderização", () => {
  const CARGA = '<img src=x onerror="alert(1)"> <script>alert(2)</script>';

  it("o corpo vira TEXTO na tela, não elemento no DOM", () => {
    const { container } = renderThread({
      mensagens: [{ ...MENSAGENS[0]!, body: CARGA }],
    });

    // O texto está lá, inteiro: sanitizar na entrada teria mutilado justamente
    // o chamado de quem quer reportar um problema com HTML.
    expect(screen.getByText(CARGA)).toBeInTheDocument();
    // E nada disso virou nó de verdade.
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(container.innerHTML).not.toContain("<img src=x");
  });

  it("preserva as quebras de linha sem interpretar marcação", () => {
    renderThread({
      mensagens: [{ ...MENSAGENS[0]!, body: "linha 1\nlinha 2" }],
    });
    const paragrafo = screen.getByText(/linha 1/);
    expect(paragrafo).toHaveClass("whitespace-pre-wrap");
    expect(paragrafo.textContent).toBe("linha 1\nlinha 2");
  });
});

/* ── 2. Chamado FECHADO ───────────────────────────────────────────────────── */

describe("chamado FECHADO", () => {
  it("continua legível, mas sem campo de resposta", () => {
    renderThread({ status: "FECHADO" });

    expect(screen.getByText(/a agenda some depois de salvar/i)).toBeInTheDocument();
    expect(screen.getByText(/este chamado está fechado/i)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /enviar resposta/i }),
    ).not.toBeInTheDocument();
  });

  it("'Reabrir e responder' revela o campo e envia com reabrir: true", async () => {
    renderThread({ status: "FECHADO" });

    fireEvent.click(screen.getByRole("button", { name: /reabrir e responder/i }));
    const campo = screen.getByRole("textbox", { name: /reabrir com esta mensagem/i });
    fireEvent.change(campo, { target: { value: "Voltou a acontecer hoje." } });
    fireEvent.click(screen.getByRole("button", { name: /reabrir e enviar/i }));

    await waitFor(() => expect(replySupportTicket).toHaveBeenCalledTimes(1));
    expect(replySupportTicket).toHaveBeenCalledWith({
      ticketId: "tkt_1",
      body: "Voltou a acontecer hoje.",
      // A reabertura é EXPLÍCITA. Reabrir sozinho seria pior do que barrar: a
      // pessoa acha que deu a última palavra e o chamado ressuscita na fila.
      reabrir: true,
    });
  });

  it("fechado enquanto a pessoa escrevia: oferece reabrir COM o texto intacto", async () => {
    replySupportTicket.mockResolvedValue({
      ok: false,
      error: "Este chamado está fechado. Reabra para enviar a sua resposta.",
      code: "FECHADO",
    });
    renderThread({ status: "ABERTO" });

    const campo = screen.getByRole("textbox", { name: /sua resposta/i });
    fireEvent.change(campo, { target: { value: "Segue o print do erro." } });
    fireEvent.click(screen.getByRole("button", { name: /enviar resposta/i }));

    expect(
      await screen.findByRole("button", { name: /reabrir e enviar/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /reabrir com esta mensagem/i })).toHaveValue(
      "Segue o print do erro.",
    );
  });
});

/* ── 3. Erro não perde o texto ────────────────────────────────────────────── */

describe("envio da resposta", () => {
  it("falha do servidor mostra o erro e MANTÉM o texto", async () => {
    replySupportTicket.mockResolvedValue({
      ok: false,
      error: "Não foi possível enviar a sua resposta. O texto continua aqui — tente de novo.",
      code: "FALHA",
    });
    renderThread();

    const campo = screen.getByRole("textbox", { name: /sua resposta/i });
    fireEvent.change(campo, { target: { value: "A data foi 22/07 às 14h." } });
    fireEvent.click(screen.getByRole("button", { name: /enviar resposta/i }));

    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(/não foi possível enviar/i);
    expect(campo).toHaveValue("A data foi 22/07 às 14h.");
    // O erro é ANUNCIADO e também descreve o campo — quem usa leitor de tela
    // aperta enviar com o foco dentro do textarea e precisa receber a notícia.
    expect(campo.getAttribute("aria-describedby")).toContain(alerta.id);
    expect(campo).toHaveAttribute("aria-invalid", "true");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("sucesso limpa o campo e recarrega a thread", async () => {
    renderThread();
    const campo = screen.getByRole("textbox", { name: /sua resposta/i });
    fireEvent.change(campo, { target: { value: "Obrigada!" } });
    fireEvent.click(screen.getByRole("button", { name: /enviar resposta/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(campo).toHaveValue("");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("resposta vazia nem chega ao servidor", () => {
    renderThread();
    fireEvent.click(screen.getByRole("button", { name: /enviar resposta/i }));

    expect(replySupportTicket).not.toHaveBeenCalled();
    expect(screen.getByText(/escreva a sua resposta/i)).toBeInTheDocument();
  });
});

/* ── 4. Teto de 5.000 caracteres ──────────────────────────────────────────── */

describe("teto de caracteres", () => {
  it("o campo bloqueia no teto do contrato — não num número copiado à mão", () => {
    renderThread();
    expect(screen.getByRole("textbox", { name: /sua resposta/i })).toHaveAttribute(
      "maxlength",
      String(SUPPORT_BODY_MAX),
    );
  });

  it("o contador acompanha e avisa ao chegar no limite", () => {
    renderThread();
    const campo = screen.getByRole("textbox", { name: /sua resposta/i });

    fireEvent.change(campo, { target: { value: "abc" } });
    // O teto continua vindo do CONTRATO; o que muda é a grafia: "5.000" e não
    // "5000" (pt-BR). Número de quatro dígitos sem separador é lido como
    // código, não como quantidade.
    expect(
      screen.getByText(`3 de ${SUPPORT_BODY_MAX.toLocaleString("pt-BR")} caracteres`),
    ).toBeInTheDocument();
    // Antes do limite não há aviso nenhum: alarme constante não é informação.
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    fireEvent.change(campo, { target: { value: "x".repeat(SUPPORT_BODY_MAX) } });
    // Sem este aviso, o texto simplesmente para de entrar e ninguém sabe por quê.
    expect(screen.getByRole("status")).toHaveTextContent(/chegou ao limite/i);
  });

  it("o contador e o aviso descrevem o campo (aria-describedby), sem virar região viva", () => {
    renderThread();
    const campo = screen.getByRole("textbox", { name: /sua resposta/i });
    const descritores = (campo.getAttribute("aria-describedby") ?? "").split(" ");

    // Uma live region a cada tecla faria o leitor soletrar a contagem inteira
    // enquanto a pessoa escreve.
    expect(descritores).toHaveLength(2);
    for (const id of descritores) {
      expect(document.getElementById(id)).toBeTruthy();
      expect(document.getElementById(id)).not.toHaveAttribute("aria-live");
    }
    expect(screen.getByText(/não escreva nome nem dado de paciente/i)).toBeInTheDocument();
  });
});

/* ── Semântica e papéis ───────────────────────────────────────────────────── */

describe("semântica da conversa", () => {
  it("as mensagens são uma lista em ordem cronológica, com autor e data", () => {
    renderThread();
    const lista = screen.getByRole("list", { name: /mensagens do chamado/i });
    const itens = within(lista).getAllByRole("listitem");

    expect(itens).toHaveLength(2);
    expect(itens[0]).toHaveTextContent("Você");
    expect(itens[0]).toHaveTextContent("23 de julho · 09:10");
    expect(itens[1]).toHaveTextContent("Suporte Zyma");
  });

  it("quem não pode responder lê a thread e não recebe formulário morto", () => {
    renderThread({ podeResponder: false });
    expect(screen.getByText(/a agenda some depois de salvar/i)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText(/não permite responder chamados/i)).toBeInTheDocument();
  });
});
