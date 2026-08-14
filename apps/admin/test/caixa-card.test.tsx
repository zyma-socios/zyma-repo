import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SALDO_VELHO_DIAS, montarCapitalDeGiro } from "@repo/contracts";
import { CapitalDeGiroCard } from "@/app/(admin)/financeiro/_components/capital-de-giro";

/**
 * O CARD DO CAPITAL DE GIRO (Sprint 13).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ AS DUAS PEÇAS SÃO DE PRODUÇÃO, E ISSO É O DESENHO
 *
 * `montarCapitalDeGiro` é a função que a action usa, e `CapitalDeGiroCard` é o
 * componente que a página renderiza. Nada aqui é réplica.
 *
 * A lição custou o sprint 12 inteiro: a trava da regressão que o dono viu no
 * navegador guardava uma CÓPIA do `<li>`, então reverter o conserto na página
 * não acendia teste nenhum (B292). E na mesma sessão descobriu-se que a
 * obrigação central da D70 — os avisos da tela — não tinha trava alguma, porque
 * as duas pontas estavam cobertas e o fio não.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE SE PROVA AQUI É QUE NENHUMA AUSÊNCIA VIRA ZERO
 *
 * "R$ 0,00 em caixa" diz que a empresa quebrou. "0 meses de folga" diz que ela
 * fecha amanhã. Nenhuma das duas é o que aconteceu quando o que houve foi
 * ninguém ter digitado o saldo — e as duas autorizam decisões erradas em
 * direções opostas.
 */

afterEach(cleanup);

const AGORA = new Date("2026-08-14T12:00:00Z");
const saldo = (amountCents: number, observedAt: string, metaMeses = 6) => ({
  amountCents,
  observedAt: new Date(observedAt),
  metaMeses,
});

/** A mesma composição da action: monta e renderiza. */
function renderCard(
  s: Parameters<typeof montarCapitalDeGiro>[0],
  custoPorMes: number[],
  agora = AGORA,
) {
  return render(
    <CapitalDeGiroCard
      dados={montarCapitalDeGiro(s, custoPorMes, agora)}
      acao={<button type="button">Informar saldo</button>}
    />,
  );
}

describe("as três leituras", () => {
  it("com saldo e custo, as três aparecem", () => {
    renderCard(saldo(4_000_000, "2026-08-01T00:00:00Z"), [500_000, 500_000, 500_000]);

    expect(screen.getByText("R$ 40.000,00")).toBeDefined();
    expect(screen.getByText("8,0 meses")).toBeDefined();
    // meta 6 × 5.000 = 30.000; sobram 10.000 além dela.
    expect(screen.getByText("R$ 10.000,00")).toBeDefined();
    expect(screen.getByText(/sobram além da meta/i)).toBeDefined();
  });

  /**
   * ⚠️ "FALTAM" E "SOBRAM" EM TEXTO. O valor absoluto é o mesmo nos dois casos,
   * e só a palavra distingue "preciso guardar mais 10 mil" de "posso tirar 10
   * mil" — leituras opostas que levam a ações opostas (a lição do B273).
   */
  it("falta e sobra se distinguem por PALAVRA, não por sinal", () => {
    const { unmount } = renderCard(saldo(1_000_000, "2026-08-01T00:00:00Z"), [500_000]);
    expect(screen.getByText(/faltam para a meta/i)).toBeDefined();
    expect(screen.queryByText(/sobram além da meta/i)).toBeNull();
    unmount();

    renderCard(saldo(9_000_000, "2026-08-01T00:00:00Z"), [500_000]);
    expect(screen.getByText(/sobram além da meta/i)).toBeDefined();
    expect(screen.queryByText(/faltam para a meta/i)).toBeNull();
  });

  it("exatamente na meta não diz nem falta nem sobra", () => {
    renderCard(saldo(3_000_000, "2026-08-01T00:00:00Z"), [500_000]);

    expect(screen.getByText(/exatamente na meta/i)).toBeDefined();
  });
});

describe("as ausências, que são o ponto da tela", () => {
  /**
   * ⚠️ A TRAVA MAIS IMPORTANTE DESTE ARQUIVO.
   *
   * Sem saldo informado, o card mostra traço e a frase que diz o que fazer —
   * nunca "R$ 0,00". Zero seria uma afirmação sobre o estado da empresa que
   * ninguém fez.
   */
  it("sem saldo: traço e instrução, NUNCA R$ 0,00", () => {
    renderCard(null, [500_000, 500_000]);

    expect(screen.queryByText("R$ 0,00")).toBeNull();
    expect(screen.getByText(/informe o saldo para calcular/i)).toBeDefined();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  /**
   * O custo médio É medido, e continua exibido mesmo sem saldo. Sumir com ele
   * esconderia que o divisor está pronto e só falta o saldo — que é exatamente
   * a informação que faz a pessoa saber o que fazer em seguida.
   */
  it("sem saldo, o divisor medido continua visível", () => {
    renderCard(null, [500_000, 500_000]);

    expect(screen.getByText(/divisor: r\$ 5\.000,00 por mês/i)).toBeDefined();
    expect(screen.getByText(/2 meses fechados/i)).toBeDefined();
  });

  /**
   * ⚠️ AS DUAS AUSÊNCIAS DE FOLGA TÊM CAUSAS DIFERENTES, e cada uma pede uma
   * ação diferente de quem lê: sem saldo, digite o saldo; sem custo, lance as
   * despesas. Uma frase só para as duas mandaria metade das pessoas para o
   * lugar errado.
   */
  it("a folga ausente diz QUAL das duas pontas falta", () => {
    const { unmount } = renderCard(null, [500_000]);
    expect(screen.getByText(/precisa do saldo/i)).toBeDefined();
    unmount();

    renderCard(saldo(4_000_000, "2026-08-01T00:00:00Z"), []);
    expect(screen.getByText(/nenhum mês fechado com custo lançado/i)).toBeDefined();
    expect(screen.queryByText(/precisa do saldo/i)).toBeNull();
  });

  /**
   * ⚠️ SEM DIVISOR, A FOLGA NÃO É INFINITA. Saldo dividido por zero produziria
   * "Infinity meses de folga" — a leitura mais perigosa que esta tela poderia
   * emitir, porque autoriza tirar tudo.
   */
  it("com saldo e sem custo, a folga é traço — não um número enorme", () => {
    renderCard(saldo(4_000_000, "2026-08-01T00:00:00Z"), []);

    expect(screen.getByText("R$ 40.000,00")).toBeDefined();
    expect(screen.queryByText(/infinity|∞/i)).toBeNull();
    expect(screen.getByText(/assim que houver um mês fechado/i)).toBeDefined();
  });
});

describe("o saldo envelhece, e a tela diz", () => {
  /**
   * ⚠️ A DATA DA OBSERVAÇÃO É PARTE DO NÚMERO. Sem ela, em três meses alguém
   * decide um repasse com o saldo de agosto — e o card não teria dito nada de
   * errado.
   */
  it("a data da observação aparece sempre", () => {
    renderCard(saldo(4_000_000, "2026-08-02T00:00:00Z"), [500_000]);

    expect(screen.getByText(/observado em 02\/08/i)).toBeDefined();
  });

  it("saldo fresco não é marcado como desatualizado", () => {
    renderCard(saldo(4_000_000, "2026-08-10T00:00:00Z"), [500_000]);

    expect(screen.queryByText(/desatualizado/i)).toBeNull();
    expect(screen.queryByText(/confira o extrato/i)).toBeNull();
  });

  /**
   * Passados 45 dias o número CONTINUA exibido — sumir com ele seria pior,
   * porque a pessoa perderia a única referência que tem. O que muda é o card
   * parar de apresentá-lo como fato corrente.
   */
  it("passados 45 dias, o selo e o alerta aparecem — e o número fica", () => {
    const velho = new Date(AGORA.getTime() - SALDO_VELHO_DIAS * 24 * 60 * 60 * 1000);
    renderCard(saldo(4_000_000, velho.toISOString()), [500_000]);

    expect(screen.getByText(/desatualizado/i)).toBeDefined();
    expect(screen.getByText(/este saldo tem 45 dias/i)).toBeDefined();
    expect(screen.getByText("R$ 40.000,00")).toBeDefined();
  });

  it("um dia antes do limite ainda é fresco", () => {
    const quase = new Date(AGORA.getTime() - (SALDO_VELHO_DIAS - 1) * 24 * 60 * 60 * 1000);
    renderCard(saldo(4_000_000, quase.toISOString()), [500_000]);

    expect(screen.queryByText(/desatualizado/i)).toBeNull();
  });
});

describe("a base da média, que é restrição inegociável do sprint", () => {
  /**
   * ⚠️ A RECARGA DE IA DISTORCE A MÉDIA, e a defesa acordada não é consertar a
   * aritmética (isso exigiria um rateio que o contador não deu) — é declarar a
   * base. "Média de 2 meses" é informação; "média mensal" sozinho seria
   * pretensão.
   */
  it("a tela diz sobre quantos meses a média foi tirada", () => {
    renderCard(saldo(1_000_000, "2026-08-01T00:00:00Z"), [0, 0, 300_000, 0, 500_000, 0]);

    // dois meses com custo, dos seis oferecidos
    expect(screen.getByText(/média de 2 meses fechados/i)).toBeDefined();
    expect(screen.queryByText(/média de 6 meses/i)).toBeNull();
  });

  it("com um mês só, o texto vai para o singular", () => {
    renderCard(saldo(1_000_000, "2026-08-01T00:00:00Z"), [400_000]);

    expect(screen.getByText(/média de 1 mês fechado/i)).toBeDefined();
  });

  it("a folga declara o mesmo número de meses da base", () => {
    renderCard(saldo(1_000_000, "2026-08-01T00:00:00Z"), [0, 300_000, 500_000]);

    expect(screen.getByText(/no ritmo dos últimos 2 meses/i)).toBeDefined();
  });
});
