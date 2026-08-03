import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TicketThread, type ThreadMessageVM } from "./ticket-thread";
import { NewTicketDialog } from "./new-ticket-dialog";

/**
 * COMPORTAMENTO OFFLINE (SPEC 4.2, caso alternativo "E se o usuário estiver
 * offline: comportamento offline definido") — gate `testar-sistema:falhas`.
 *
 * ⚠️ ESTE ARQUIVO NASCE VERMELHO, DE PROPÓSITO.
 *
 * Ele é o teste de regressão de um BUG ABERTO encontrado por este gate, ainda
 * não corrigido: nem `TicketThread.enviar` nem `NewTicketDialog.enviar`
 * envolvem a chamada da server action em `try/catch`, então uma REJEIÇÃO
 * (offline, túnel da action fora) pula o `setEnviando(false)` e todo o
 * tratamento de erro. Quatro asserções abaixo falham hoje.
 *
 * Quem for consertar: o `await` de `replySupportTicket` / `createSupportTicket`
 * precisa de `try/catch/finally` — `finally` destrava o envio, `catch` mostra a
 * mesma frase de falha que o caminho de erro de negócio já usa. Quando isso
 * entrar, este arquivo fica verde inteiro e vira a rede que impede o retorno.
 * Nenhuma asserção aqui deve ser relaxada para "fazer o CI passar".
 *
 * A diferença entre este arquivo e o "erro de envio" que `ticket-thread.test.tsx`
 * e `support-page-client.test.tsx` já cobrem é a FORMA da falha, e ela muda tudo:
 *
 *   • erro de NEGÓCIO — a server action rodou no servidor e RESOLVEU com
 *     `{ ok: false, error }`. É o caminho feliz do infeliz: o componente lê o
 *     campo, mostra a frase, destrava o botão e preserva o texto. Já testado.
 *   • falha de TRANSPORTE — o navegador está offline, o túnel da server action
 *     caiu no meio, o deploy trocou o id da action. A chamada nem chega ao
 *     servidor: a promessa REJEITA com um `TypeError: Failed to fetch`. Não
 *     existe `resultado.ok` para ler, porque não existe `resultado`.
 *
 * O segundo caso é o que a SPEC nomeia, e é o que este arquivo sabota. A régua é
 * a dos outros estados de erro do produto: a pessoa precisa (a) saber que não
 * foi, (b) continuar com o texto que escreveu e (c) poder tentar de novo. Botão
 * preso em "carregando" para sempre falha nos três — e falha CALADO, que é a
 * categoria de bug que o B34 ensinou a caçar.
 */

const refresh = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push, replace: vi.fn() }),
}));

const replySupportTicket = vi.fn();
const createSupportTicket = vi.fn();
vi.mock("@/lib/actions/support", () => ({
  replySupportTicket: (input: unknown) => replySupportTicket(input),
  createSupportTicket: (input: unknown) => createSupportTicket(input),
}));

const h = vi.hoisted(() => ({ toastSuccess: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: h.toastSuccess, error: vi.fn() } }));
const toastSuccess = h.toastSuccess;

/** O que o navegador realmente lança quando a rede sumiu no meio da chamada. */
function quedaDeRede(): TypeError {
  return new TypeError("Failed to fetch");
}

const MENSAGENS: ThreadMessageVM[] = [
  {
    id: "m1",
    authorType: "USUARIO",
    autor: "Você",
    quando: "23 de julho · 09:10",
    body: "A agenda some depois de salvar.",
  },
];

const TEXTO_DA_PESSOA =
  "Continua acontecendo hoje de manhã, no computador da recepção também.";

/**
 * O `unhandledrejection` que a queda de transporte provoca não pode derrubar o
 * arquivo inteiro — o que está sob teste é a TELA depois da falha, não o ruído
 * dela. Sem isto o vitest reprova o arquivo antes de qualquer asserção.
 */
function silenciarRejeicaoNaoTratada() {
  const capturadas: unknown[] = [];
  const anterior = process.listeners("unhandledRejection");
  for (const l of anterior) process.off("unhandledRejection", l);
  const meu = (motivo: unknown) => capturadas.push(motivo);
  process.on("unhandledRejection", meu);
  return {
    capturadas,
    restaurar() {
      process.off("unhandledRejection", meu);
      for (const l of anterior) process.on("unhandledRejection", l);
    },
  };
}

beforeEach(() => {
  refresh.mockClear();
  push.mockClear();
  toastSuccess.mockClear();
  replySupportTicket.mockReset();
  createSupportTicket.mockReset();
});

/* ── Responder na thread com a rede fora ──────────────────────────────────── */

describe("resposta na thread quando o transporte cai", () => {
  function renderComRedeFora() {
    replySupportTicket.mockRejectedValue(quedaDeRede());
    const ruido = silenciarRejeicaoNaoTratada();
    render(
      <TicketThread
        ticketId="tkt_1"
        status="RESPONDIDO"
        mensagens={MENSAGENS}
        podeResponder
      />,
    );
    const campo = screen.getByLabelText(/sua resposta/i) as HTMLTextAreaElement;
    fireEvent.change(campo, { target: { value: TEXTO_DA_PESSOA } });
    const botao = screen.getByRole("button", { name: /enviar resposta/i });
    fireEvent.click(botao);
    return { campo, botao, ruido };
  }

  it("avisa que não foi enviado, em vez de falhar calado", async () => {
    const { ruido } = renderComRedeFora();
    try {
      await waitFor(() => {
        expect(screen.getByRole("alert")).toBeInTheDocument();
      });
    } finally {
      ruido.restaurar();
    }
  });

  /**
   * `loading` do design system vira `aria-busy` + `aria-disabled` e um
   * "Carregando…" em `role="status"`. Preso em true, o botão fica girando para
   * sempre e o leitor de tela anuncia trabalho que não existe mais.
   */
  it("destrava o envio para a pessoa tentar de novo", async () => {
    const { botao, campo, ruido } = renderComRedeFora();
    try {
      await waitFor(() => {
        expect(botao).not.toHaveAttribute("aria-busy", "true");
      });
      // O campo é `disabled={enviando}`: preso, a pessoa não consegue nem
      // corrigir o texto antes de tentar de novo.
      expect(campo).not.toBeDisabled();
    } finally {
      ruido.restaurar();
    }
  });

  it("não perde o que a pessoa escreveu", async () => {
    const { campo, ruido } = renderComRedeFora();
    try {
      await waitFor(() => {
        expect(campo).toHaveValue(TEXTO_DA_PESSOA);
      });
    } finally {
      ruido.restaurar();
    }
  });
});

/* ── Abrir chamado com a rede fora ────────────────────────────────────────── */

describe("abertura de chamado quando o transporte cai", () => {
  async function enviarComRedeFora() {
    createSupportTicket.mockRejectedValue(quedaDeRede());
    const ruido = silenciarRejeicaoNaoTratada();
    const onOpenChange = vi.fn();
    render(<NewTicketDialog open onOpenChange={onOpenChange} />);
    const dialogo = await screen.findByRole("dialog");

    // O clique não abre o Select do Radix em jsdom; o teclado abre — e teclado
    // é o caminho que a acessibilidade exige que funcione de qualquer forma.
    fireEvent.keyDown(
      within(dialogo).getByRole("combobox", { name: /tipo do chamado/i }),
      { key: "Enter" },
    );
    fireEvent.click(await screen.findByRole("option", { name: /^problema$/i }));

    const assunto = within(dialogo).getByRole("textbox", { name: /assunto/i });
    const corpo = within(dialogo).getByRole("textbox", {
      name: /o que está acontecendo/i,
    });
    fireEvent.change(assunto, { target: { value: "A agenda some ao salvar" } });
    fireEvent.change(corpo, { target: { value: TEXTO_DA_PESSOA } });

    const enviar = within(dialogo).getByRole("button", { name: /abrir chamado/i });
    fireEvent.click(enviar);
    return { assunto, corpo, enviar, dialogo, onOpenChange, ruido };
  }

  it("avisa a pessoa, em vez de deixar o diálogo parado", async () => {
    const { dialogo, ruido } = await enviarComRedeFora();
    try {
      await waitFor(() => {
        expect(within(dialogo).getByRole("alert")).toBeInTheDocument();
      });
    } finally {
      ruido.restaurar();
    }
  });

  /**
   * O botão preso em `loading` não é só cosmético: `fechar()` também sai cedo
   * enquanto `enviando` for true. Um diálogo que não envia E não fecha é uma
   * tela sem saída, com o texto da pessoa dentro.
   */
  it("não prende a pessoa dentro do diálogo (envio destravado, saída possível)", async () => {
    const { enviar, ruido } = await enviarComRedeFora();
    try {
      await waitFor(() => {
        expect(enviar).not.toHaveAttribute("aria-busy", "true");
      });
    } finally {
      ruido.restaurar();
    }
  });

  it("não anuncia sucesso nem navega para um chamado que não existe", async () => {
    const { onOpenChange, ruido } = await enviarComRedeFora();
    try {
      await waitFor(() => {
        expect(createSupportTicket).toHaveBeenCalled();
      });
      expect(toastSuccess).not.toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
      expect(onOpenChange).not.toHaveBeenCalledWith(false);
    } finally {
      ruido.restaurar();
    }
  });

  it("não perde assunto nem descrição", async () => {
    const { assunto, corpo, ruido } = await enviarComRedeFora();
    try {
      await waitFor(() => {
        expect(assunto).toHaveValue("A agenda some ao salvar");
      });
      expect(corpo).toHaveValue(TEXTO_DA_PESSOA);
    } finally {
      ruido.restaurar();
    }
  });
});
