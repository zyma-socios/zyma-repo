import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * O DIÁLOGO DE INFORMAR SALDO (Sprint 13).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE SE PROVA AQUI É QUE O FORMULÁRIO NÃO DEIXA PASSAR O ERRO CARO
 *
 * O erro caro deste campo é a DATA. Sem `DELETE` no GRANT, uma observação
 * datada de 2027 vira "a mais recente" e nenhuma observação real a substitui
 * até 2027 chegar — o engano fica irreversível pela tela.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ E QUE A AJUDA DOS CAMPOS EXISTE PARA QUEM NÃO ENXERGA
 *
 * O gate de acessibilidade mediu: três dos quatro campos tinham a ajuda num
 * `<p>` solto, visível e MUDA — `aria-describedby` só era definido no caso de
 * erro. O texto que se perdia era o que carrega a decisão do campo ("o dia a
 * que o saldo se refere, não o dia em que você está digitando"), que é a
 * distinção sobre a qual a tela inteira é construída.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const enviados: unknown[] = [];
vi.mock("@/lib/actions/finance", () => ({
  informarSaldoAction: async (i: unknown) => {
    enviados.push(i);
    return { ok: true, data: { balanceId: "s1" } };
  },
}));

const { SaldoDialog } = await import("@/app/(admin)/financeiro/_components/saldo-dialog");

afterEach(() => {
  cleanup();
  enviados.length = 0;
});

/** Monta o diálogo e o abre — a montagem fica aqui para cada teste ter o seu. */
async function abrir(metaAtual?: number) {
  render(<SaldoDialog metaAtual={metaAtual} />);
  const u = userEvent.setup();
  await u.click(screen.getByRole("button", { name: /informar saldo/i }));
  return { u, dialogo: await screen.findByRole("dialog") };
}

describe("acessibilidade do formulário", () => {
  /**
   * ⚠️ REFERÊNCIA PENDENTE É PIOR QUE AUSENTE: um `aria-describedby` apontando
   * para um id que não existe faz o leitor de tela anunciar o campo como
   * descrito e não ler nada. Por isso a asserção confere que o alvo EXISTE, e
   * não só que o atributo está lá.
   */
  it("os quatro campos são rotulados E descritos, com o alvo existindo", async () => {
    const { dialogo } = await abrir();

    const campos = Array.from(dialogo.querySelectorAll("input"));
    expect(campos).toHaveLength(4);

    for (const campo of campos) {
      expect(dialogo.querySelector(`label[for="${campo.id}"]`)).not.toBeNull();
      const descrito = campo.getAttribute("aria-describedby");
      expect(descrito, `campo ${campo.id} sem aria-describedby`).not.toBeNull();
      expect(
        dialogo.querySelector(`#${descrito}`),
        `aria-describedby de ${campo.id} aponta para id inexistente`,
      ).not.toBeNull();
    }
  });

  /**
   * O `Alert` tem `role="alert"` e o leitor fala — mas a mensagem entra no topo
   * de um diálogo rolável e quem apertou "Informar" está no rodapé: vê o botão
   * não fazer nada. O foco vai até o problema.
   */
  it("envio vazio leva o foco ao primeiro campo com problema, e não envia", async () => {
    const { u, dialogo } = await abrir();

    await u.click(within(dialogo).getByRole("button", { name: /^informar$/i }));

    await vi.waitFor(() => {
      const invalido = dialogo.querySelector("[aria-invalid='true']");
      expect(invalido).not.toBeNull();
      expect(document.activeElement).toBe(invalido);
    });
    expect(enviados).toHaveLength(0);

    /* E o erro substitui a ajuda no MESMO ponto de descrição. */
    const invalido = dialogo.querySelector("[aria-invalid='true']")!;
    const alvo = dialogo.querySelector(`#${invalido.getAttribute("aria-describedby")}`);
    expect(alvo?.textContent).toMatch(/informe quanto há em caixa/i);
  });
});

describe("a data, que é o erro caro", () => {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );

  /**
   * ⚠️ O `max` NATIVO NÃO BASTA — o formulário é `noValidate` e o campo degrada
   * para texto livre em Firefox e Safari iOS (a mesma causa do B278b). Ele é a
   * primeira camada; a segunda é a checagem no envio, e a terceira é o servidor.
   */
  it("o campo declara `max` em hoje", async () => {
    const { dialogo } = await abrir();

    const data = dialogo.querySelector("input[type='date']");
    expect(data?.getAttribute("max")).toBe(hoje);
  });

  it("data no futuro é barrada ANTES da viagem — e diz por quê", async () => {
    const { u, dialogo } = await abrir();

    await u.type(within(dialogo).getByLabelText(/quanto há em caixa/i), "40.000,00");
    const data = dialogo.querySelector("input[type='date']") as HTMLInputElement;
    await u.clear(data);
    await u.type(data, "2027-01-01");
    await u.click(within(dialogo).getByRole("button", { name: /^informar$/i }));

    await vi.waitFor(() => {
      expect(within(dialogo).getByText(/não pode ser depois de hoje/i)).toBeDefined();
    });
    expect(enviados).toHaveLength(0);
  });

  it("o caminho feliz envia o dia escolhido, e não o de hoje", async () => {
    const { u, dialogo } = await abrir();

    await u.type(within(dialogo).getByLabelText(/quanto há em caixa/i), "40.000,00");
    const data = dialogo.querySelector("input[type='date']") as HTMLInputElement;
    await u.clear(data);
    await u.type(data, "2026-08-02");
    await u.click(within(dialogo).getByRole("button", { name: /^informar$/i }));

    await vi.waitFor(() => expect(enviados).toHaveLength(1));
    const enviado = enviados[0] as { amountCents: number; observedAt: string; metaMeses: number };
    expect(enviado.amountCents).toBe(4_000_000);
    /* A data do EXTRATO viaja, e não o instante da digitação. */
    expect(enviado.observedAt.slice(0, 10)).toBe("2026-08-02");
  });
});

describe("a meta", () => {
  it("nasce na que já vale — redigitar é onde o erro de digitação nasce", async () => {
    const { dialogo } = await abrir(12);

    expect((within(dialogo).getByLabelText(/meta de folga/i) as HTMLInputElement).value).toBe("12");
  });

  it("meta fora da faixa é recusada na tela, com a faixa na mensagem", async () => {
    const { u, dialogo } = await abrir();

    await u.type(within(dialogo).getByLabelText(/quanto há em caixa/i), "40.000,00");
    const meta = within(dialogo).getByLabelText(/meta de folga/i);
    await u.clear(meta);
    await u.type(meta, "120");
    await u.click(within(dialogo).getByRole("button", { name: /^informar$/i }));

    await vi.waitFor(() => {
      expect(within(dialogo).getByText(/de 1 a 36/i)).toBeDefined();
    });
    expect(enviados).toHaveLength(0);
  });
});
