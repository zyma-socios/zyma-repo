import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * B88 — a confirmação em DUAS ETAPAS não confirmava nada.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O DEFEITO, MEDIDO E NÃO SUPOSTO
 *
 * As duas etapas renderizam o mesmo par de botões na mesma posição do
 * `DialogFooter`. O React reconcilia por POSIÇÃO e reaproveita o nó: o elemento
 * de "Revisar" e o de "Suspender agora" eram o MESMO objeto DOM, e ele mantinha
 * o foco depois da troca.
 *
 *   • teclado ... Enter em "Revisar" deixava o foco sobre um botão que passou a
 *     se chamar "Suspender agora"; tecla segurada suspendia sem a etapa 2 ter
 *     sido lida. Fechado pelo gate de acessibilidade (o foco vai para o corpo).
 *   • ponteiro .. os dois botões são alinhados à direita, então o cursor que
 *     clicou "Revisar" JÁ ESTÁ sobre "Suspender agora". Duplo-clique atravessava
 *     as duas etapas. Fechado pela caixa de confirmação (decisão do dono,
 *     10/08/2026): o botão nasce DESABILITADO, e clique herdado cai em botão
 *     inerte.
 *
 * A ação que este diálogo protege corta o acesso de uma clínica ao próprio
 * prontuário. É a mitigação inteira da tela — se ela pode ser atravessada num
 * gesto, ela não existe.
 */

const h = vi.hoisted(() => ({
  chamadas: [] as unknown[],
  resultado: { ok: true, data: { suspensionId: "s1", suspendedAtISO: "x", cobrancaPausada: true } } as unknown,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));

vi.mock("@/lib/actions/suspension", () => ({
  suspendTenantAction: async (input: unknown) => {
    h.chamadas.push(input);
    return h.resultado;
  },
  reactivateTenantAction: async () => ({ ok: true, data: {} }),
}));

const { SuspensionDialog } = await import(
  "../app/(admin)/clientes/[tenantId]/_components/suspension-dialog"
);

function abrir() {
  return render(
    <SuspensionDialog tenantId="t1" clinicName="Clínica São Lucas" suspensao={null} />,
  );
}

beforeEach(() => {
  h.chamadas = [];
});
afterEach(cleanup);

describe("B88 — a etapa 2 não pode ser atravessada", () => {
  it("o botão de confirmar nasce DESABILITADO na etapa 2", async () => {
    const user = userEvent.setup();
    abrir();
    await user.click(screen.getByRole("button", { name: /suspender clínica/i }));

    // Etapa 1: escolher o motivo habilita "Revisar".
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: /inadimplência/i }));
    await user.click(screen.getByRole("button", { name: /^revisar$/i }));

    const confirmar = await screen.findByRole("button", { name: /suspender agora/i });
    // `jest-dom` não está instalado nesta suíte — asserção nativa, de propósito.
    expect((confirmar as HTMLButtonElement).disabled).toBe(true);
    expect(h.chamadas).toHaveLength(0);
  });

  it("a caixa habilita — e SÓ ela", async () => {
    const user = userEvent.setup();
    abrir();
    await user.click(screen.getByRole("button", { name: /suspender clínica/i }));
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: /inadimplência/i }));
    await user.click(screen.getByRole("button", { name: /^revisar$/i }));

    await user.click(screen.getByRole("checkbox"));
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: /suspender agora/i }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );

    await user.click(screen.getByRole("button", { name: /suspender agora/i }));
    await waitFor(() => expect(h.chamadas).toHaveLength(1));
  });

  /**
   * A REGRESSÃO do ponteiro. Um duplo-clique no botão da etapa 1 dispara o
   * segundo `click` sobre o botão que ocupou o lugar — e antes do fix isso
   * suspendia. Com a caixa, o segundo clique acerta um botão desabilitado.
   */
  it("REGRESSÃO: duplo-clique em 'Revisar' NÃO suspende", async () => {
    const user = userEvent.setup();
    abrir();
    await user.click(screen.getByRole("button", { name: /suspender clínica/i }));
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: /inadimplência/i }));

    await user.dblClick(screen.getByRole("button", { name: /^revisar$/i }));

    expect(h.chamadas).toHaveLength(0);
    expect(
      (screen.getByRole("button", { name: /suspender agora/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  /**
   * Voltar e avançar de novo é uma decisão NOVA: um "sim" herdado da decisão
   * anterior é a mesma classe de defeito, um passo atrás.
   */
  it("voltar para a etapa 1 DESMARCA a caixa", async () => {
    const user = userEvent.setup();
    abrir();
    await user.click(screen.getByRole("button", { name: /suspender clínica/i }));
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: /inadimplência/i }));
    await user.click(screen.getByRole("button", { name: /^revisar$/i }));
    await user.click(screen.getByRole("checkbox"));
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: /suspender agora/i }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );

    await user.click(screen.getByRole("button", { name: /voltar/i }));
    await user.click(screen.getByRole("button", { name: /^revisar$/i }));

    // Radix publica o estado em `aria-checked` — é o que o leitor de tela lê.
    expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("false");
    expect(
      (screen.getByRole("button", { name: /suspender agora/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
