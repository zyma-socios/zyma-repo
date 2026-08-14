import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { regraVigenteEm } from "@repo/contracts";
import {
  HistoricoDeRegras,
  type RegraNoHistorico,
} from "@/app/(admin)/financeiro/custos/_components/historico-de-regras";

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
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ E A PRIMEIRA VERSÃO DESTE ARQUIVO NÃO GUARDAVA A TELA (B292)
 *
 * Ela declarava uma `function Historico` local que **reimplementava o `<li>`**,
 * incluindo a linha onde o defeito morava. Reverter o conserto na página não
 * acendia teste nenhum — os seis passavam, porque exercitavam a réplica.
 *
 * Agora as DUAS peças são de produção: `regraVigenteEm` resolve a cadeia e
 * `HistoricoDeRegras` é o mesmo componente que a página renderiza. A montagem
 * abaixo é a mesma de `page.tsx`, e é só isso que o teste dobra.
 *
 * Validado por mutação: trocar o `r.id === vigente?.id` do componente por
 * comparação de `validFrom` reprova este arquivo.
 */

afterEach(cleanup);

const reg = (
  id: string,
  validFrom: string,
  unitCents: number,
  corrigeId: string | null = null,
  note: string | null = null,
): RegraNoHistorico => ({
  id,
  validFrom,
  corrigeId,
  note,
  faixas: [{ minQty: 1, maxQty: null, unitCents }],
});

/** A composição da página: resolve a vigente e entrega ao componente real. */
function renderHistorico(regras: RegraNoHistorico[], periodo = "2026-08") {
  return render(<HistoricoDeRegras regras={regras} vigente={regraVigenteEm(regras, periodo)} />);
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
    renderHistorico(comCorrecao);

    expect(screen.getAllByText("vigente")).toHaveLength(1);
  });

  it("e a vigente é a CORREÇÃO, não a que ela corrigiu", () => {
    renderHistorico(comCorrecao);

    expect(within(screen.getByTestId("linha-b")).getByText("vigente")).toBeDefined();
    expect(within(screen.getByTestId("linha-a")).queryByText("vigente")).toBeNull();
  });

  /**
   * A corrigida continua na lista. Sumir com ela apagaria o engano — e é o
   * engano que explica, meses depois, por que um relatório antigo dizia outra
   * coisa (D70).
   */
  it("a corrigida continua visível, marcada como corrigida", () => {
    renderHistorico(comCorrecao);

    expect(within(screen.getByTestId("linha-a")).getByText("corrigida")).toBeDefined();
    expect(within(screen.getByTestId("linha-a")).getByText(/0,85/)).toBeDefined();
    // E a correção NÃO é marcada como corrigida: ninguém a corrigiu ainda.
    expect(within(screen.getByTestId("linha-b")).queryByText("corrigida")).toBeNull();
  });

  it("a linha da correção se anuncia como correção, não como 'desde'", () => {
    renderHistorico(comCorrecao);

    expect(within(screen.getByTestId("linha-b")).getByText(/correção de/)).toBeDefined();
    expect(within(screen.getByTestId("linha-a")).getByText(/desde/)).toBeDefined();
  });

  /**
   * Correção da correção: a do meio fica marcada como corrigida E deixa de ser
   * vigente. Sem isso, a cadeia com três elos mostraria duas vigentes de novo.
   */
  it("com dois elos de correção, a ponta é a única vigente", () => {
    renderHistorico([
      reg("a", "2026-08", 85),
      reg("b", "2026-08", 86, "a"),
      reg("c", "2026-08", 88, "b"),
    ]);

    expect(screen.getAllByText("vigente")).toHaveLength(1);
    expect(within(screen.getByTestId("linha-c")).getByText("vigente")).toBeDefined();
    expect(screen.getAllByText("corrigida")).toHaveLength(2);
  });

  /**
   * O caso que a comparação por mês acertava POR ACASO — e que por isso não
   * revelava o defeito. Meses diferentes, uma vigente: continua certo.
   */
  it("meses diferentes continuam com uma vigente só", () => {
    renderHistorico([reg("a", "2026-01", 80), reg("b", "2026-08", 85)]);

    expect(screen.getAllByText("vigente")).toHaveLength(1);
    expect(within(screen.getByTestId("linha-b")).getByText("vigente")).toBeDefined();
  });

  /**
   * ⚠️ A TRAVA QUE SÓ EXISTE PORQUE O COMPONENTE É DE PRODUÇÃO.
   *
   * O mês exibido é quem decide a vigente, e a réplica anterior deixava isso
   * passar: com regra de janeiro e regra de agosto, olhar MARÇO tem de marcar a
   * de janeiro. É a mesma leitura que alimenta o relatório do mês.
   */
  it("o selo segue o mês exibido, não a regra mais recente da lista", () => {
    renderHistorico([reg("a", "2026-01", 80), reg("b", "2026-08", 85)], "2026-03");

    expect(within(screen.getByTestId("linha-a")).getByText("vigente")).toBeDefined();
    expect(within(screen.getByTestId("linha-b")).queryByText("vigente")).toBeNull();
  });

  /**
   * Regra multifaixa não imprime preço unitário — imprime a contagem. Citar a
   * primeira faixa seria a mesma mentira do B296, aqui na lista.
   */
  it("regra com mais de uma faixa mostra a contagem, não um preço", () => {
    renderHistorico([
      {
        id: "m",
        validFrom: "2026-08",
        corrigeId: null,
        note: null,
        faixas: [
          { minQty: 1, maxQty: 100, unitCents: 33 },
          { minQty: 101, maxQty: null, unitCents: 22 },
        ],
      },
    ]);

    expect(within(screen.getByTestId("linha-m")).getByText("2 faixas")).toBeDefined();
    expect(within(screen.getByTestId("linha-m")).queryByText(/0,33/)).toBeNull();
  });
});
