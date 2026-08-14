import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { regraVigenteEm } from "@repo/contracts";

/**
 * O HISTÓRICO DE REGRAS NA TELA (Sprint 12, D70).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESTE ARQUIVO NASCE DE UM DEFEITO QUE O DONO VIU NA PRIMEIRA TELA
 *
 * A tela marcava a linha vigente comparando `validFrom` — e assim que existiu
 * uma correção, DUAS linhas ganharam o selo "vigente": a errada e a que a
 * corrigiu dividem o mesmo mês, por construção da D70.
 *
 * A tela dizia que dois preços diferentes valiam ao mesmo tempo — exatamente a
 * ambiguidade que o modelo inteiro existe para não ter. E era invisível em
 * teste porque nenhum teste renderizava histórico COM correção: os que
 * existiam usavam meses diferentes, onde a comparação por mês acerta por
 * acaso.
 *
 * O que se prova aqui é a leitura da cadeia, não a aparência: uma vigente só,
 * a corrigida marcada e riscada, e o engano continuando visível.
 */

afterEach(cleanup);

interface Regra {
  id: string;
  validFrom: string;
  corrigeId: string | null;
  note: string | null;
  faixas: { minQty: number; maxQty: number | null; unitCents: number }[];
}

const reg = (
  id: string,
  validFrom: string,
  unitCents: number,
  corrigeId: string | null = null,
  note: string | null = null,
): Regra => ({
  id,
  validFrom,
  corrigeId,
  note,
  faixas: [{ minQty: 1, maxQty: null, unitCents }],
});

/**
 * A mesma leitura que a página faz — extraída para o teste poder exercê-la sem
 * um server component `async` que exige sessão.
 *
 * ⚠️ Isto NÃO é uma reimplementação: `regraVigenteEm` é a função de produção, e
 * o que se dobra aqui é só a montagem do `<li>`. Reimplementar a regra tornaria
 * o teste um espelho de si mesmo — a forma do B222.
 */
function Historico({ regras }: { regras: Regra[] }) {
  const vigente = regraVigenteEm(regras, "2026-08");
  return (
    <ul>
      {regras.map((r) => {
        const eVigente = r.id === vigente?.id;
        const foiCorrigida = regras.some((o) => o.corrigeId === r.id);
        return (
          <li key={r.id} data-testid={`linha-${r.id}`}>
            <span>
              {r.corrigeId ? "correção de" : "desde"} {r.validFrom}
            </span>
            {eVigente ? <span>vigente</span> : null}
            {foiCorrigida ? <span>corrigida</span> : null}
            <span>{(r.faixas[0]!.unitCents / 100).toFixed(2).replace(".", ",")}</span>
          </li>
        );
      })}
    </ul>
  );
}

describe("o histórico com correção", () => {
  const comCorrecao = [
    reg("a", "2026-08", 85, null, "primeiro valor"),
    reg("b", "2026-08", 86, "a", "estava errado"),
  ];

  /**
   * ⚠️ O DEFEITO EXATO QUE O DONO VIU: dois selos "vigente" na mesma lista.
   */
  it("apenas UMA linha é vigente, mesmo com duas no mesmo mês", () => {
    render(<Historico regras={comCorrecao} />);

    expect(screen.getAllByText("vigente")).toHaveLength(1);
  });

  it("e a vigente é a CORREÇÃO, não a que ela corrigiu", () => {
    render(<Historico regras={comCorrecao} />);

    expect(within(screen.getByTestId("linha-b")).getByText("vigente")).toBeDefined();
    expect(within(screen.getByTestId("linha-a")).queryByText("vigente")).toBeNull();
  });

  /**
   * A corrigida continua na lista. Sumir com ela apagaria o engano — e é o
   * engano que explica, meses depois, por que um relatório antigo dizia outra
   * coisa (D70).
   */
  it("a corrigida continua visível, marcada como corrigida", () => {
    render(<Historico regras={comCorrecao} />);

    expect(within(screen.getByTestId("linha-a")).getByText("corrigida")).toBeDefined();
    expect(within(screen.getByTestId("linha-a")).getByText("0,85")).toBeDefined();
    // E a correção NÃO é marcada como corrigida: ninguém a corrigiu ainda.
    expect(within(screen.getByTestId("linha-b")).queryByText("corrigida")).toBeNull();
  });

  it("a linha da correção se anuncia como correção, não como 'desde'", () => {
    render(<Historico regras={comCorrecao} />);

    expect(within(screen.getByTestId("linha-b")).getByText(/correção de/)).toBeDefined();
    expect(within(screen.getByTestId("linha-a")).getByText(/desde/)).toBeDefined();
  });

  /**
   * Correção da correção: a do meio fica marcada como corrigida E deixa de ser
   * vigente. Sem isso, a cadeia com três elos mostraria duas vigentes de novo.
   */
  it("com dois elos de correção, a ponta é a única vigente", () => {
    render(
      <Historico
        regras={[reg("a", "2026-08", 85), reg("b", "2026-08", 86, "a"), reg("c", "2026-08", 88, "b")]}
      />,
    );

    expect(screen.getAllByText("vigente")).toHaveLength(1);
    expect(within(screen.getByTestId("linha-c")).getByText("vigente")).toBeDefined();
    expect(screen.getAllByText("corrigida")).toHaveLength(2);
  });

  /**
   * O caso que a comparação por mês acertava POR ACASO — e que por isso não
   * revelava o defeito. Meses diferentes, uma vigente: continua certo.
   */
  it("meses diferentes continuam com uma vigente só", () => {
    render(<Historico regras={[reg("a", "2026-01", 80), reg("b", "2026-08", 85)]} />);

    expect(screen.getAllByText("vigente")).toHaveLength(1);
    expect(within(screen.getByTestId("linha-b")).getByText("vigente")).toBeDefined();
  });
});
