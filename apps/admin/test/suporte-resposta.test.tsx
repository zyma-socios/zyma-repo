import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * O CAMPO DE RESPOSTA MONTADO — `suporte/[ticketId]/_components/reply-form.tsx`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ESTE ARQUIVO EXISTE PARA TRAVAR: O B35
 *
 * "Erro de envio NÃO perde o texto digitado" é acceptance criterion da 3.3, e é
 * literalmente o bug do sprint 4 do web. A falha tem DUAS formas, e a segunda é
 * a que morde:
 *
 *   • erro de NEGÓCIO — a action resolveu `{ ok:false }`. Há `error` para ler;
 *   • falha de TRANSPORTE — a promessa REJEITA. Não existe `resultado` para
 *     ler, e sem o `catch` o `setEnviando(false)` nunca roda: a tela fica
 *     girando para sempre, com o campo travado em `disabled`.
 *
 * Um teste que só cobrisse o primeiro caso passaria com o bug inteiro no lugar.
 * Por isso os dois estão aqui, e os dois afirmam a MESMA coisa no fim: o texto
 * continua no campo e o botão destrava.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A ACTION É DUBLADA AQUI, e de propósito
 *
 * O que está sob teste é o COMPORTAMENTO DO FORMULÁRIO diante de cada desfecho
 * da action — inclusive o desfecho "a promessa rejeitou", que a action de
 * verdade não consegue produzir de dentro do processo. A action real já é
 * exercitada por `suporte-acoes.test.ts`.
 */

const h = vi.hoisted(() => ({
  /** O que `replyToTicket` faz nesta rodada. */
  comportamento: (async () => ({ ok: true, data: { status: "RESPONDIDO", avisoCriado: true } })) as
    | (() => Promise<unknown>)
    | (() => never),
  chamadas: [] as unknown[],
  refreshes: 0,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: () => {
      h.refreshes += 1;
    },
    push: () => {},
  }),
}));

vi.mock("@/lib/actions/support", () => ({
  replyToTicket: async (input: unknown) => {
    h.chamadas.push(input);
    return h.comportamento();
  },
}));

const { ReplyForm } = await import("@/app/(admin)/suporte/[ticketId]/_components/reply-form");

const TEXTO = "Corrigimos a emissão hoje de manhã; pode tentar de novo por favor.";

function montar(statusAtual: "ABERTO" | "FECHADO" = "ABERTO") {
  return render(<ReplyForm ticketId="tk_1" statusAtual={statusAtual} />);
}

function campo(): HTMLTextAreaElement {
  return screen.getByLabelText(/sua resposta|responder e reabrir/i) as HTMLTextAreaElement;
}

function botaoEnviar(): HTMLButtonElement {
  return screen.getByRole("button", { name: /enviar resposta|responder e reabrir/i });
}

beforeEach(() => {
  h.chamadas = [];
  h.refreshes = 0;
  h.comportamento = async () => ({
    ok: true,
    data: { status: "RESPONDIDO", avisoCriado: true },
  });
});

afterEach(cleanup);

describe("o caminho feliz", () => {
  it("envia o corpo e limpa o campo — só o SUCESSO limpa", async () => {
    montar();
    fireEvent.change(campo(), { target: { value: TEXTO } });
    fireEvent.click(botaoEnviar());

    await waitFor(() => expect(h.chamadas).toHaveLength(1));
    expect(h.chamadas[0]).toMatchObject({ ticketId: "tk_1", body: TEXTO, novoStatus: null });
    await waitFor(() => expect(campo().value).toBe(""));
    expect(h.refreshes).toBe(1);
  });

  it("com 'fechar ao enviar' marcado, manda o novoStatus junto", async () => {
    montar();
    fireEvent.change(campo(), { target: { value: TEXTO } });
    fireEvent.click(screen.getByLabelText(/fechar o chamado ao enviar/i));
    fireEvent.click(botaoEnviar());

    await waitFor(() => expect(h.chamadas).toHaveLength(1));
    expect(h.chamadas[0]).toMatchObject({ novoStatus: "FECHADO" });
  });

  it("campo vazio não envia — o botão está desabilitado", () => {
    montar();
    expect(botaoEnviar().disabled).toBe(true);
    fireEvent.click(botaoEnviar());
    expect(h.chamadas).toHaveLength(0);
  });

  it("só espaço em branco também não envia", () => {
    montar();
    fireEvent.change(campo(), { target: { value: "    " } });
    expect(botaoEnviar().disabled).toBe(true);
  });
});

describe("B35 — o erro NÃO perde o que foi digitado", () => {
  it("erro de NEGÓCIO: mostra a frase, mantém o texto e destrava o botão", async () => {
    h.comportamento = async () => ({
      ok: false,
      code: "internal",
      error: "Não foi possível enviar a resposta agora. Tente de novo.",
    });
    montar();
    fireEvent.change(campo(), { target: { value: TEXTO } });
    fireEvent.click(botaoEnviar());

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByRole("alert").textContent).toMatch(/não foi possível enviar/i);
    // A promessa deste componente é literal.
    expect(campo().value).toBe(TEXTO);
    await waitFor(() => expect(botaoEnviar().disabled).toBe(false));
    expect(campo().disabled).toBe(false);
  });

  it("falha de TRANSPORTE: a promessa REJEITA e a tela não fica girando", async () => {
    /*
     * Este é o caso que o `catch` existe para cobrir. Sem ele:
     * `setEnviando(false)` nunca roda, o botão fica em `loading` para sempre e o
     * textarea fica `disabled` — falha calada na tela que existe para quando
     * algo falhou.
     */
    h.comportamento = () => {
      throw new Error("Failed to fetch");
    };
    montar();
    fireEvent.change(campo(), { target: { value: TEXTO } });
    fireEvent.click(botaoEnviar());

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(campo().value).toBe(TEXTO);
    expect(campo().disabled).toBe(false);
    await waitFor(() => expect(botaoEnviar().disabled).toBe(false));
    // E nada foi recarregado: não houve resposta para refletir.
    expect(h.refreshes).toBe(0);
  });

  it("a frase da falha de transporte é a MESMA do erro de negócio", async () => {
    // Para quem escreveu, "a rede caiu" e "o banco caiu" são o mesmo
    // acontecimento: não foi, e o texto continua aqui. Duas frases divergiriam
    // na primeira revisão de copy.
    const { SUPPORT_FALHA_RESPOSTA } = await import("@repo/contracts");
    h.comportamento = () => {
      throw new Error("NetworkError");
    };
    montar();
    fireEvent.change(campo(), { target: { value: TEXTO } });
    fireEvent.click(botaoEnviar());

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByRole("alert").textContent).toBe(SUPPORT_FALHA_RESPOSTA);
  });

  it("depois de falhar, dá para tentar de novo COM o mesmo texto", async () => {
    h.comportamento = () => {
      throw new Error("offline");
    };
    montar();
    fireEvent.change(campo(), { target: { value: TEXTO } });
    fireEvent.click(botaoEnviar());
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());

    h.comportamento = async () => ({
      ok: true,
      data: { status: "RESPONDIDO", avisoCriado: true },
    });
    fireEvent.click(botaoEnviar());
    await waitFor(() => expect(h.chamadas).toHaveLength(2));
    expect(h.chamadas[1]).toMatchObject({ body: TEXTO });
  });
});

describe("o teto de 5.000 caracteres e o aviso de PHI", () => {
  it("o textarea carrega o maxLength do contrato", async () => {
    const { SUPPORT_BODY_MAX } = await import("@repo/contracts");
    montar();
    expect(campo().maxLength).toBe(SUPPORT_BODY_MAX);
  });

  it("o contador avisa quando o limite chega", async () => {
    const { SUPPORT_BODY_MAX } = await import("@repo/contracts");
    montar();
    fireEvent.change(campo(), { target: { value: "a".repeat(SUPPORT_BODY_MAX) } });
    expect(screen.getByText(/limite de 5\.000 caracteres atingido/i)).toBeTruthy();
  });

  it("o aviso de não citar dado de paciente está ligado ao campo", () => {
    // Vale para os DOIS lados do balcão: a resposta cai na mesma tabela e
    // atravessa o mesmo e-mail de aviso.
    montar();
    const descritos = campo().getAttribute("aria-describedby") ?? "";
    const aviso = screen.getByText(/não cite nome, cpf ou dado de paciente/i);
    expect(descritos.split(" ")).toContain(aviso.id);
  });
});

describe("chamado FECHADO", () => {
  it("o rótulo e o botão dizem que responder REABRE", () => {
    montar("FECHADO");
    expect(screen.getByLabelText(/responder e reabrir/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /responder e reabrir/i })).toBeTruthy();
  });
});
