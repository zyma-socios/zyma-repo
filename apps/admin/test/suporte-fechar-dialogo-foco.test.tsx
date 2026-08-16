import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SUPPORT_STATUS_LABEL } from "@repo/contracts";

/**
 * B64 — O DIÁLOGO DE FECHAR CHAMADO E O FOCO (SPEC-PRE-PENTEST, sprint 1,
 * critérios 4, 5 e 6).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ESTAVA QUEBRADO
 *
 * "Fechado" era a quarta opção do `Select` de estado, e escolhê-la abria o
 * `AlertDialog` de dentro do `onValueChange` — com um `setTimeout(…, 0)` para
 * escapar da disputa entre dois `FocusScope` do Radix (o do popover que desmonta
 * e o do diálogo que monta, no MESMO commit). O comentário do próprio código
 * admitia que era mitigação e nomeava o caso que continuava falhando: a PRIMEIRA
 * abertura depois de carregar a página. Modal que abre sem levar o teclado junto
 * é o foco parado no gatilho, ATRÁS do overlay (WCAG 2.4.3).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * EM QUE DIREÇÃO CADA TESTE DAQUI REPROVA — porque trava que afirma o defeito é
 * pior que trava nenhuma, e nesta base isso já aconteceu cinco vezes
 *
 *   • "PRIMEIRA abertura leva o foco para dentro": no código antigo o foco
 *     ficava no gatilho do Select, FORA do diálogo → vermelho. Verde só com o
 *     gatilho próprio;
 *   • "o seletor não oferece fechar": no código antigo `SUPPORT_QUEUE_PRIORITY`
 *     ia inteiro para a lista, com "Fechado" dentro → vermelho;
 *   • "trocar para um estado que não é fechar não abre diálogo": este passava
 *     ANTES e passa AGORA, de propósito — é o critério 6, que existe para
 *     impedir que a correção transforme toda mudança de estado em confirmação.
 *     Ele é a trava contra a cura exagerada, não contra o defeito.
 *
 * ⚠️ Nenhuma asserção aqui é sobre a FONTE. O `setTimeout` sumido se prova pelo
 * comportamento — o diálogo abre e o foco chega no mesmo turno, sem timer
 * pendente — porque regex casa dentro de comentário (lição do B345).
 */

const h = vi.hoisted(() => ({
  statusAplicados: [] as { ticketId: string; status: string }[],
  respostaDaAction: { ok: true } as { ok: boolean; error?: string },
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
  assignSupportTicket: async () => ({
    ok: true,
    data: { assignedAdminId: null, assignedAdminNome: null },
  }),
  changeSupportStatus: async (input: { ticketId: string; status: string }) => {
    h.statusAplicados.push(input);
    return h.respostaDaAction.ok
      ? { ok: true, data: { status: input.status } }
      : { ok: false, error: h.respostaDaAction.error ?? "falhou", code: "INTERNO" };
  },
}));

const { TicketActions } = await import(
  "@/app/(admin)/suporte/[ticketId]/_components/ticket-actions"
);

const ADMINS = [
  { id: "adm_1", nome: "Op" },
  { id: "adm_2", nome: "Yan" },
];

function montar(status: "ABERTO" | "EM_ANDAMENTO" | "RESPONDIDO" | "FECHADO" = "ABERTO") {
  return render(
    <TicketActions ticketId="tk_1" status={status} assignedAdminId={null} admins={ADMINS} />,
  );
}

/** O gatilho do seletor de ESTADO — o primeiro `combobox` da tela. */
function gatilhoEstado(): HTMLElement {
  const alvo = screen.getAllByRole("combobox")[0];
  if (!alvo) throw new Error("seletor de estado não encontrado");
  return alvo;
}

function botaoFechar(): HTMLElement {
  return screen.getByRole("button", { name: /fechar chamado/i });
}

beforeEach(() => {
  h.statusAplicados = [];
  h.respostaDaAction = { ok: true };
  h.refreshes = 0;
});
afterEach(cleanup);

/* ── Critério 5: o gatilho é próprio, e sai de dentro do Select ───────────── */

describe("B64 — fechar é uma ação com botão, não um valor do seletor", () => {
  it("o seletor de estado NÃO oferece 'Fechado' num chamado aberto", async () => {
    const user = userEvent.setup();
    montar("ABERTO");

    await user.click(gatilhoEstado());

    // Os três reversíveis estão lá...
    for (const s of ["ABERTO", "EM_ANDAMENTO", "RESPONDIDO"] as const) {
      expect(screen.getByRole("option", { name: SUPPORT_STATUS_LABEL[s] })).toBeTruthy();
    }
    // ...e o quarto não é opção de lista nenhuma.
    expect(screen.queryByRole("option", { name: SUPPORT_STATUS_LABEL.FECHADO })).toBeNull();
  });

  /**
   * ☠️ O `setTimeout(…, 0)` PROVADO PELO COMPORTAMENTO, não por `grep` (B343).
   *
   * `fireEvent.click` é síncrono e o React libera atualizações de evento
   * discreto antes de devolver o controle — então, sem NENHUM `await` e sem
   * adiantar timer nenhum, o diálogo já tem de estar no DOM.
   *
   * É exatamente isto que o código antigo não conseguia fazer: lá a abertura
   * era agendada para o tick seguinte, e neste ponto da linha do tempo não
   * haveria diálogo nenhum. Um `setTimeout` que voltasse a existir — com este
   * nome ou com outro — reprova aqui.
   */
  it("o diálogo abre no MESMO turno do clique: nenhum tick entre gatilho e diálogo", () => {
    montar("ABERTO");

    fireEvent.click(botaoFechar());

    expect(screen.queryByRole("alertdialog")).not.toBeNull();
  });

  it("existe um botão próprio de fechar, e ele é o gatilho do diálogo", async () => {
    const user = userEvent.setup();
    montar("ABERTO");

    const gatilho = botaoFechar();
    expect(gatilho.getAttribute("aria-haspopup")).toBe("dialog");

    await user.click(gatilho);
    expect(screen.getByRole("alertdialog", { name: /fechar este chamado\?/i })).toBeTruthy();
  });

  /**
   * O chamado JÁ fechado é o caso que a lista curta quebraria em silêncio: sem
   * um item casando com o `value`, o `Select` do DS não tem rótulo e o gatilho
   * fica EM BRANCO — a mesma armadilha do responsável fantasma
   * (`suporte-responsavel-fantasma.test.tsx`), num painel onde caixa vazia é
   * lida como "sem estado".
   */
  it("chamado já FECHADO: o seletor continua rotulado, e o botão de fechar some", () => {
    montar("FECHADO");

    expect(gatilhoEstado().textContent).toMatch(/fechado/i);
    expect(screen.queryByRole("button", { name: /fechar chamado/i })).toBeNull();
  });
});

/* ── Critério 4: o foco na PRIMEIRA abertura depois de carregar a página ──── */

describe("B64 — o foco na PRIMEIRA abertura depois de carregar a página", () => {
  /**
   * ☠️ ESTE É O CASO QUE A MITIGAÇÃO ANTIGA NÃO COBRIA, e por isso ele é o
   * primeiro: a tela acabou de montar, nada foi aberto ainda, e o diálogo abre
   * pela primeira vez. Não há segunda tentativa nem aquecimento.
   */
  it("abre pela PRIMEIRA vez e o foco está DENTRO do diálogo", async () => {
    const user = userEvent.setup();
    montar("ABERTO");

    await user.click(botaoFechar());

    const dialogo = screen.getByRole("alertdialog");
    await waitFor(() => {
      expect(dialogo.contains(document.activeElement)).toBe(true);
    });
    // E não no `<body>`, que é onde o defeito depositava o teclado.
    expect(document.activeElement).not.toBe(document.body);
  });

  it("aberto por TECLADO, na primeira vez, também leva o foco para dentro", async () => {
    const user = userEvent.setup();
    montar("ABERTO");

    botaoFechar().focus();
    await user.keyboard("{Enter}");

    const dialogo = screen.getByRole("alertdialog");
    await waitFor(() => {
      expect(dialogo.contains(document.activeElement)).toBe(true);
    });
  });

  /** Cancelar devolve o teclado a quem abriu — o gatilho continua montado. */
  it("cancelar devolve o foco ao botão que abriu, não ao `<body>`", async () => {
    const user = userEvent.setup();
    montar("ABERTO");

    await user.click(botaoFechar());
    await user.click(screen.getByRole("button", { name: /cancelar/i }));

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(botaoFechar());
    });
    // Cancelar não aplica nada — a garantia de que o diálogo é confirmação de
    // verdade, e não decoração em cima de uma ação já disparada.
    expect(h.statusAplicados).toHaveLength(0);
  });

  it("confirmar aplica FECHADO uma vez só", async () => {
    const user = userEvent.setup();
    montar("ABERTO");

    await user.click(botaoFechar());
    await user.click(screen.getByRole("button", { name: /^fechar chamado$/i }));

    await waitFor(() => {
      expect(h.statusAplicados).toEqual([{ ticketId: "tk_1", status: "FECHADO" }]);
    });
  });

  /**
   * O desfecho "fechou mesmo" é o único em que o gatilho SOME (o botão não
   * existe em chamado fechado). O foco tem de achar sucessor — senão o teclado
   * cai no `<body>`, que é o mesmo defeito por outra porta.
   *
   * A remontagem com `status="FECHADO"` é o que o `router.refresh()` produz na
   * tela de verdade; aqui ela é explícita porque o dublê do router não
   * re-renderiza o server component.
   */
  it("depois de fechar, o foco vai para o seletor de estado — nunca para o `<body>`", async () => {
    const user = userEvent.setup();
    const tela = montar("ABERTO");

    await user.click(botaoFechar());
    await user.click(screen.getByRole("button", { name: /^fechar chamado$/i }));
    await waitFor(() => {
      expect(h.statusAplicados).toHaveLength(1);
    });

    tela.rerender(
      <TicketActions ticketId="tk_1" status="FECHADO" assignedAdminId={null} admins={ADMINS} />,
    );

    await waitFor(() => {
      expect(document.activeElement).toBe(gatilhoEstado());
    });
  });
});

/* ── Critério 6: o resto do seletor continua direto, sem confirmação ──────── */

describe("B64 — mudar para um estado que NÃO é fechar continua sem diálogo", () => {
  it("escolher 'Em andamento' aplica na hora, sem confirmação", async () => {
    const user = userEvent.setup();
    montar("ABERTO");

    await user.click(gatilhoEstado());
    await user.click(
      screen.getByRole("option", { name: SUPPORT_STATUS_LABEL.EM_ANDAMENTO }),
    );

    await waitFor(() => {
      expect(h.statusAplicados).toEqual([{ ticketId: "tk_1", status: "EM_ANDAMENTO" }]);
    });
    // ⚠️ A trava contra a cura exagerada: confirmação em estado reversível só
    // ensina a clicar em "confirmar" sem ler.
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("escolher 'Respondido' idem", async () => {
    const user = userEvent.setup();
    montar("ABERTO");

    await user.click(gatilhoEstado());
    await user.click(screen.getByRole("option", { name: SUPPORT_STATUS_LABEL.RESPONDIDO }));

    await waitFor(() => {
      expect(h.statusAplicados).toEqual([{ ticketId: "tk_1", status: "RESPONDIDO" }]);
    });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("escolher o estado que já está não chama a action", async () => {
    const user = userEvent.setup();
    montar("EM_ANDAMENTO");

    await user.click(gatilhoEstado());
    await user.click(screen.getByRole("option", { name: SUPPORT_STATUS_LABEL.EM_ANDAMENTO }));

    expect(h.statusAplicados).toHaveLength(0);
  });
});

/* ── Sondas do gate `acessibilidade` sobre a superfície nova ──────────────── */

/**
 * ⚠️ ESTE BLOCO NÃO PROVA QUE A TELA É ACESSÍVEL — ele interroga o DOM.
 *
 * O painel vive atrás de `requireAdminContext()` com 2FA e não há sessão nesta
 * máquina, então leitor de tela real, foco visível RENDERIZADO e zoom a 200%
 * ficam fora (a mesma fronteira declarada em `custos-gate-a11y.test.tsx`). O que
 * dá para provar sem navegador está aqui: nome acessível, papel anunciado,
 * descrição com alvo existente e para onde o foco vai.
 */
describe("acessibilidade da superfície nova (B64)", () => {
  it("o botão tem nome acessível próprio, e o ícone não entra nele", () => {
    montar("ABERTO");

    const gatilho = botaoFechar();
    expect(gatilho.textContent?.trim()).toBe("Fechar chamado");
    // O ícone é decorativo: se ele entrasse no nome, o leitor de tela leria
    // ruído antes do verbo.
    const icone = gatilho.querySelector("svg");
    expect(icone?.getAttribute("aria-hidden")).toBe("true");
  });

  it("o diálogo tem NOME e DESCRIÇÃO acessíveis, e o alvo do `aria-describedby` existe", async () => {
    const user = userEvent.setup();
    montar("ABERTO");

    await user.click(botaoFechar());
    const dialogo = screen.getByRole("alertdialog", { name: /fechar este chamado\?/i });

    const idDaDescricao = dialogo.getAttribute("aria-describedby");
    expect(idDaDescricao).toBeTruthy();
    // `aria-describedby` apontando para nada é pior que ausente: some sem aviso.
    const descricao = idDaDescricao ? document.getElementById(idDaDescricao) : null;
    expect(descricao?.textContent).toMatch(/sai da fila/i);
  });

  it("Esc fecha e devolve o teclado ao gatilho", async () => {
    const user = userEvent.setup();
    montar("ABERTO");

    await user.click(botaoFechar());
    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(botaoFechar());
    });
    // Esc é cancelamento: nada pode ter sido aplicado.
    expect(h.statusAplicados).toHaveLength(0);
  });

  it("os dois seletores continuam rotulados depois da mudança", () => {
    montar("ABERTO");

    const [estado, responsavel] = screen.getAllByRole("combobox");
    expect(estado?.getAttribute("aria-labelledby")).toBeTruthy();
    expect(responsavel?.getAttribute("aria-labelledby")).toBeTruthy();
  });
});

/* ── A falha de transporte (B35) continua valendo no caminho novo ─────────── */

describe("B64 — o erro do fechamento aparece na tela", () => {
  it("action recusando mostra o alerta, e o botão de fechar continua lá", async () => {
    const user = userEvent.setup();
    h.respostaDaAction = { ok: false, error: "Não foi possível mudar o estado." };
    montar("ABERTO");

    await user.click(botaoFechar());
    await user.click(screen.getByRole("button", { name: /^fechar chamado$/i }));

    expect(await screen.findByText(/não foi possível mudar o estado/i)).toBeTruthy();
    // O chamado não fechou: a ação precisa continuar ao alcance.
    expect(botaoFechar()).toBeTruthy();
  });
});
