import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * A GRAVAÇÃO DA DATA DIGITADA, NO FUSO DE SÃO PAULO (D77 — sprint 2 da
 * SPEC-PRE-PENTEST, a metade que faltava dos critérios 1 e 2).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE, E O QUE ELE COBRE QUE O OUTRO NÃO COBRE
 *
 * A D77 virou DUAS metades no mesmo passo: a JANELA que classifica o mês
 * (`intervaloDoPeriodo`) e a GRAVAÇÃO da data que a pessoa digita (`isoDoDia`
 * do diálogo). Elas eram coerentes em UTC — erradas na mesma direção, fechando
 * por coincidência —, e a SPEC avisa que *"o teste tem de reprovar com só
 * metade feita"*.
 *
 * ⚠️ OS TESTES DE ACTION (`financeiro-acoes.test.ts`) SÓ COBREM A JANELA. Eles
 * semeiam o banco com `inicioDoDiaNoFusoDoNegocio(...)` direto, então nunca
 * passam pelo diálogo — desfazer a gravação e deixar a janela nova NÃO os
 * derruba. Medido: revertendo só a janela, 2 daqueles testes reprovam;
 * revertendo só a gravação, nenhum. Este arquivo fecha esse lado.
 *
 * O que se afirma aqui é UMA coisa, e ela é o contrato entre a tela e o banco:
 * o dia que a pessoa escolhe no calendário chega à action como a meia-noite
 * DAQUELE dia em São Paulo — `T03:00:00.000Z`, não `T00:00:00.000Z`.
 */

const enviados: { competenceDate?: string; cashDate?: string }[] = [];

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

vi.mock("@/lib/actions/finance", () => ({
  criarLancamentoAction: async (input: { competenceDate?: string; cashDate?: string }) => {
    enviados.push(input);
    return { ok: true, data: { entryId: "led_1" } };
  },
}));

const { LancamentoDialog } = await import(
  "@/app/(admin)/financeiro/_components/lancamento-dialog"
);

afterEach(() => {
  cleanup();
  enviados.length = 0;
});

/** Abre o diálogo e preenche o mínimo que o formulário exige. */
async function lancarNoDia(dia: string) {
  const user = userEvent.setup();
  render(<LancamentoDialog />);
  await user.click(screen.getByRole("button", { name: /^Lançar$/ }));

  const valor = await screen.findByLabelText(/valor/i);
  await user.clear(valor);
  await user.type(valor, "1234,56");

  // O campo de caixa é o único obrigatório de data quando "mesma data" está
  // ligado (o padrão) — a competência acompanha.
  const caixa = screen.getByLabelText(/data do pagamento \(caixa\)/i);
  await user.clear(caixa);
  await user.type(caixa, dia);

  await user.click(screen.getByRole("button", { name: /^Lançar/, hidden: false }));
  return user;
}

describe("D77 — o dia digitado vira a meia-noite dele em São Paulo", () => {
  /**
   * ☠️ O CASO QUE A JANELA NOVA QUEBRARIA SE A GRAVAÇÃO NÃO TIVESSE MUDADO.
   *
   * Com a gravação antiga (`T00:00:00.000Z`) e a janela nova (São Paulo,
   * `[08-01T03:00Z, …)`), um lançamento digitado como 1º de agosto seria
   * gravado às 00:00Z — ANTES do começo de agosto em São Paulo — e cairia em
   * JULHO. Todo lançamento do dia 1º andaria um mês para trás.
   */
  it("dia 1º de agosto chega à action como `2026-08-01T03:00:00.000Z`", async () => {
    await lancarNoDia("2026-08-01");

    expect(enviados).toHaveLength(1);
    expect(enviados[0]?.cashDate).toBe("2026-08-01T03:00:00.000Z");
    expect(enviados[0]?.competenceDate).toBe("2026-08-01T03:00:00.000Z");
  });

  it("o ÚLTIMO dia do mês também — a borda de cima", async () => {
    await lancarNoDia("2026-08-31");

    expect(enviados).toHaveLength(1);
    expect(enviados[0]?.cashDate).toBe("2026-08-31T03:00:00.000Z");
  });

  /**
   * ⚠️ A TRAVA CONTRA O OFFSET ESCRITO À MÃO, que é o que a D77 rejeitou.
   *
   * Em janeiro de 2018 São Paulo estava em UTC−2 (horário de verão, abolido em
   * 2019). Um offset fixo de `-03:00` daria `03:00Z`; o banco de fusos do
   * runtime dá `02:00Z`. A data é velha de propósito — é a única forma de
   * distinguir "usa a regra do país" de "soma três horas".
   */
  it("data sob o horário de verão antigo usa o offset REAL (−02:00), não −03:00", async () => {
    await lancarNoDia("2018-01-15");

    expect(enviados).toHaveLength(1);
    expect(enviados[0]?.cashDate).toBe("2018-01-15T02:00:00.000Z");
  });
});
