import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { diaNoFusoDoNegocio, inicioDoDiaNoFusoDoNegocio } from "@repo/contracts";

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
const saldosEnviados: { observedAt?: string }[] = [];
const repassesEnviados: { paidAt?: string }[] = [];

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

vi.mock("@/lib/actions/finance", () => ({
  criarLancamentoAction: async (input: { competenceDate?: string; cashDate?: string }) => {
    enviados.push(input);
    return { ok: true, data: { entryId: "led_1" } };
  },
  informarSaldoAction: async (input: { observedAt?: string }) => {
    saldosEnviados.push(input);
    return { ok: true, data: { balanceId: "s1" } };
  },
  registrarRepasseAction: async (input: { paidAt?: string }) => {
    repassesEnviados.push(input);
    return { ok: true, data: { payoutId: "p1" } };
  },
}));

const { LancamentoDialog } = await import(
  "@/app/(admin)/financeiro/_components/lancamento-dialog"
);
const { SaldoDialog } = await import("@/app/(admin)/financeiro/_components/saldo-dialog");
const { RepasseDialog } = await import("@/app/(admin)/financeiro/_components/repasse-dialog");

afterEach(() => {
  cleanup();
  enviados.length = 0;
  saldosEnviados.length = 0;
  repassesEnviados.length = 0;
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

/* ── B355: o saldo que o próprio formulário recusava ──────────────────────── */

/**
 * ☠️ B355 — DAS 00:00 ÀS 09:00 DE SÃO PAULO, INFORMAR O SALDO DE HOJE ERA
 * IMPOSSÍVEL. Nove horas por dia, com a mensagem culpando quem digitou.
 *
 * `saldo-dialog` gravava `` `${data}T12:00:00.000Z` `` — meio-dia em UTC, um
 * número escolhido à mão. O campo nasce preenchido com hoje EM SÃO PAULO, e
 * `informarSaldoAction` recusa `observedAt > Date.now()` (extrato datado no
 * futuro vira "o mais recente" para sempre, porque o GRANT não tem `DELETE`).
 *
 * Às 06h de São Paulo = 09:00Z: campo traz hoje → grava 12:00Z → `12:00Z >
 * 09:00Z` → *"A data do saldo está no futuro"*.
 *
 * ⚠️ Este teste não passa pelo componente: ele afirma a ARITMÉTICA da regra,
 * que é onde o defeito morava, e roda em qualquer fuso de máquina. O que ele
 * trava é a relação — a gravação nunca pode produzir um instante maior que
 * "agora" para o dia corrente.
 */
describe("B355 — a gravação do saldo nunca cai no futuro", () => {
  /** O mesmo `Intl` que o componente usa para preencher o campo. */
  const hojeEmSaoPaulo = (agora: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);

  /**
   * ☠️ ESTE É O QUE DISCRIMINA — e ele nasceu de uma mutação que passou.
   *
   * A primeira versão deste bloco afirmava só a ARITMÉTICA
   * (`inicioDoDiaNoFusoDoNegocio` nunca produz futuro). Reintroduzindo o
   * `` `${data}T12:00:00.000Z` `` no componente, ela continuou VERDE — porque
   * não passava pelo componente. Quem pegou foi a trava `check-fuso.mjs`, e
   * prova por busca de literal detecta a grafia, não o comportamento (B343).
   *
   * Este caso entra pelo formulário e afirma o que chega à action. Com o
   * defeito de volta, ele reprova.
   *
   * ⚠️ A data é PASSADA de propósito: o formulário barra data futura no cliente
   * (linha `data > hojeEmSaoPaulo()`), então uma data de amanhã nunca chegaria
   * à action e o teste mediria a validação em vez da gravação.
   */
  it("o diálogo envia a meia-noite de São Paulo, não meio-dia em UTC", async () => {
    const user = userEvent.setup();
    render(<SaldoDialog />);
    await user.click(screen.getByRole("button", { name: /informar saldo/i }));

    const valor = await screen.findByLabelText(/quanto há em caixa/i);
    await user.clear(valor);
    await user.type(valor, "40.000,00");

    const dataCampo = screen.getByLabelText(/data do extrato/i);
    await user.clear(dataCampo);
    await user.type(dataCampo, "2026-08-10");

    await user.click(screen.getByRole("button", { name: /^Informar$/ }));

    expect(saldosEnviados).toHaveLength(1);
    expect(saldosEnviados[0]?.observedAt).toBe("2026-08-10T03:00:00.000Z");
  });

  it("em NENHUMA hora do dia o saldo de hoje é recusado como futuro", () => {
    // Varre as 24 horas do dia em UTC — inclusive a faixa 03:00Z–12:00Z, que é
    // 00:00–09:00 em São Paulo e era exatamente onde o defeito vivia.
    for (let horaUtc = 0; horaUtc < 24; horaUtc += 1) {
      const agora = new Date(Date.UTC(2026, 7, 17, horaUtc, 30, 0));
      const diaNoCampo = hojeEmSaoPaulo(agora);
      const gravado = inicioDoDiaNoFusoDoNegocio(diaNoCampo);

      expect(
        gravado.getTime() <= agora.getTime(),
        `às ${horaUtc}:30Z o saldo de ${diaNoCampo} seria recusado como futuro`,
      ).toBe(true);
    }
  });

  it("e a data do saldo continua sendo o DIA escolhido, não um deslocamento", () => {
    // A correção não pode ter trocado um defeito por outro: o instante gravado
    // tem de pertencer ao dia que a pessoa escolheu, lido em São Paulo.
    for (const dia of ["2026-08-01", "2026-08-17", "2026-12-31"]) {
      expect(diaNoFusoDoNegocio(inicioDoDiaNoFusoDoNegocio(dia))).toBe(dia);
    }
  });
});

/* ── N2: o repasse, que estava migrado SEM GUARDA ─────────────────────────── */

/**
 * ☠️ ACHADO N2 DO `evaluator` (2ª rodada): revertendo só o `paidAt` do
 * `repasse-dialog`, a suíte inteira do admin ficava VERDE — 1197 testes.
 *
 * ⚠️ E eu havia declarado no gate que este era o ÚNICO ponto sem guarda. Eram
 * três (`repasse-dialog`, `coupon-editor`, `saoPauloMonthStartUtc`). Declarar
 * uma lacuna pela metade é pior que não declarar: parece que alguém contou.
 */
describe("N2 — o repasse grava a meia-noite de São Paulo", () => {
  it("a data digitada chega à action como `T03:00:00.000Z`", async () => {
    const user = userEvent.setup();
    render(<RepasseDialog />);
    // O gatilho é "Repasse" e o submit é "Registrar" — decisão de copy do
    // próprio componente, registrada no docblock dele.
    await user.click(screen.getByRole("button", { name: /^Repasse$/ }));

    await user.type(await screen.findByLabelText(/sócio/i), "Eduardo");

    const valor = screen.getByLabelText(/valor/i);
    await user.clear(valor);
    await user.type(valor, "3.000,00");

    const data = screen.getByLabelText(/data do repasse/i);
    await user.clear(data);
    await user.type(data, "2026-08-10");

    await user.click(screen.getByRole("button", { name: /^Registrar$/ }));

    expect(repassesEnviados).toHaveLength(1);
    expect(repassesEnviados[0]?.paidAt).toBe("2026-08-10T03:00:00.000Z");
  });
});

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
