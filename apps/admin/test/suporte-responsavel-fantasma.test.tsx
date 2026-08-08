import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminSupportTicketRow } from "@repo/contracts";

/**
 * O SELETOR DE RESPONSÁVEL QUANDO O DONO DO CHAMADO NÃO ESTÁ NA LISTA —
 * `suporte/[ticketId]/_components/ticket-actions.tsx` (Sprint 3, Feature 3.3).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * COMO O ESTADO NASCE, E POR QUE ELE NÃO É HIPOTÉTICO
 *
 * `TicketActions` recebe `assignedAdminId` (do chamado) e `admins` (a lista do
 * seletor) por CAMINHOS SEPARADOS: a página os busca em duas chamadas paralelas
 * e não cruza uma com a outra. Há dois jeitos de o id não achar par na lista:
 *
 *   1. `listAdminUsers()` falha. A página trata com
 *      `adminsResult.ok ? adminsResult.data : []` — degradar em vez de derrubar
 *      a tela está CERTO (responder é mais importante que o contexto), mas
 *      deixa a lista vazia com o chamado ainda atribuído;
 *   2. a conta de admin foi removida depois da atribuição. `assignedAdminId`
 *      não tem FK de propósito (o domínio de auth do backoffice é isolado do da
 *      clínica), então nada limpa o campo.
 *
 * O `Select` do design system casa `value` com o `SelectItem` de mesmo valor
 * para decidir o rótulo. Sem par, ele não tem o que mostrar — e a caixa fica em
 * BRANCO, que num painel sem lock (DIV4) é a pior saída possível: o seletor
 * existe justamente para dizer quem pegou o chamado, e o vazio é lido como
 * "ninguém pegou". Duas pessoas respondem o mesmo chamado, que é o desperdício
 * que a atribuição existe para evitar.
 *
 * A fila mente de um jeito DIFERENTE no mesmo estado: `support-table.tsx` faz
 * `row.assignedAdminNome ?? "Ninguém"` e afirma, com todas as letras, que o
 * chamado está livre.
 *
 * Nenhum dos dois é "atribuição perdida" — o dado no banco está lá e correto.
 * É a TELA que não sabe dizer o que sabe.
 */

const h = vi.hoisted(() => ({
  atribuicoes: [] as unknown[],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));

vi.mock("@/lib/actions/support", () => ({
  assignSupportTicket: async (input: unknown) => {
    h.atribuicoes.push(input);
    return { ok: true, data: { assignedAdminId: null, assignedAdminNome: null } };
  },
  changeSupportStatus: async () => ({ ok: true, data: { status: "ABERTO" } }),
}));

const { TicketActions } = await import(
  "@/app/(admin)/suporte/[ticketId]/_components/ticket-actions"
);
const { SupportTable } = await import("@/app/(admin)/suporte/_components/support-table");

const ADMINS = [
  { id: "adm_1", nome: "Op" },
  { id: "adm_2", nome: "Yan" },
];

function montar(over: {
  assignedAdminId?: string | null;
  admins?: { id: string; nome: string }[];
} = {}) {
  return render(
    <TicketActions
      ticketId="tk_1"
      status="ABERTO"
      assignedAdminId={over.assignedAdminId ?? null}
      admins={over.admins ?? ADMINS}
    />,
  );
}

/** O gatilho do seletor de responsável — o que a pessoa lê sem abrir a lista. */
function gatilhoResponsavel(): HTMLElement {
  const gatilhos = screen.getAllByRole("combobox");
  const alvo = gatilhos.at(-1);
  if (!alvo) throw new Error("seletor de responsável não encontrado");
  return alvo;
}

beforeEach(() => {
  h.atribuicoes = [];
});
afterEach(cleanup);

describe("seletor de responsável — a linha de base que já funciona", () => {
  it("sem responsável, diz 'Ninguém'", () => {
    montar({ assignedAdminId: null });
    expect(gatilhoResponsavel().textContent).toMatch(/ninguém/i);
  });

  it("com responsável na lista, diz o nome dele", () => {
    montar({ assignedAdminId: "adm_2" });
    expect(gatilhoResponsavel().textContent).toMatch(/yan/i);
  });
});

describe("SABOTAGEM — o chamado está atribuído e a lista não tem o dono", () => {
  it("conta de admin removida: NÃO pode passar por 'Ninguém'", () => {
    /*
     * O chamado ESTÁ atribuído. Seja qual for o rótulo escolhido, ele não pode
     * ser o mesmo de "livre" — é essa colisão que faz um segundo admin pegar um
     * chamado que já tem dono.
     */
    montar({ assignedAdminId: "adm_removido_ontem" });
    const texto = gatilhoResponsavel().textContent ?? "";
    expect(texto.trim()).not.toBe("");
    expect(texto).not.toMatch(/^ninguém$/i);
  });

  it("`listAdminUsers` falhou (lista vazia): o responsável não vira branco", () => {
    // A página degrada para `admins: []` quando a action falha. O chamado
    // continua atribuído, e a tela precisa continuar dizendo isso.
    montar({ assignedAdminId: "adm_1", admins: [] });
    expect((gatilhoResponsavel().textContent ?? "").trim()).not.toBe("");
  });

  it("o estado é RECUPERÁVEL: dá para soltar o chamado mesmo com dono fantasma", () => {
    // A saída de emergência tem que existir — senão o chamado fica preso num
    // dono que não existe mais, sem nenhuma forma de destravar pela tela.
    montar({ assignedAdminId: "adm_removido_ontem" });
    expect(gatilhoResponsavel().hasAttribute("disabled")).toBe(false);
  });
});

/* ── A MESMA mentira na fila, que é onde a decisão de pegar o chamado acontece ── */

const AGORA = new Date("2026-08-07T12:00:00.000Z");

function linha(over: Partial<AdminSupportTicketRow> = {}): AdminSupportTicketRow {
  return {
    id: "tk_1",
    tenantId: "org_1",
    clinicaNome: "Clínica Aurora",
    category: "PROBLEMA",
    subject: "Erro ao emitir receita",
    status: "ABERTO",
    lastMessageAtISO: new Date("2026-08-07T10:00:00.000Z").toISOString(),
    createdAtISO: new Date("2026-08-07T10:00:00.000Z").toISOString(),
    assignedAdminId: null,
    assignedAdminNome: null,
    statusAssinatura: "ACTIVE",
    mensagens: 1,
    ...over,
  };
}

describe("fila — a coluna Responsável não pode confundir 'sem dono' com 'dono sumido'", () => {
  it("sem responsável de verdade continua sendo 'Ninguém'", () => {
    render(<SupportTable rows={[linha()]} agora={AGORA} />);
    expect(screen.getByText(/^ninguém$/i)).toBeTruthy();
  });

  it("atribuído a uma conta removida NÃO aparece como 'Ninguém'", () => {
    render(
      <SupportTable
        rows={[linha({ assignedAdminId: "adm_removido_ontem", assignedAdminNome: null })]}
        agora={AGORA}
      />,
    );
    expect(screen.queryByText(/^ninguém$/i)).toBeNull();
  });

  it("clínica órfã (organization removida) não derruba a linha", () => {
    // O chamado é histórico e sobrevive à clínica; a fila precisa renderizar.
    render(
      <SupportTable
        rows={[linha({ clinicaNome: null, statusAssinatura: null })]}
        agora={AGORA}
      />,
    );
    expect(screen.getByText(/clínica removida/i)).toBeTruthy();
    expect(screen.getByText(/erro ao emitir receita/i)).toBeTruthy();
  });
});
