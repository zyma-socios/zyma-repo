import { describe, expect, it } from "vitest";
import { cashboxDisplay, noShowDisplay } from "@/lib/dashboard-kpi";

const brl = (c: number) => `R$ ${(c / 100).toFixed(2)}`;

describe("dashboard-kpi — resiliência dos KPIs do Início (sprint 6)", () => {
  describe("cashboxDisplay", () => {
    it("sem permissão (null) → card ausente", () => {
      expect(cashboxDisplay(null, brl)).toEqual({ hidden: true, value: "" });
    });

    it("query FALHOU ({ ok:false }) → card presente com '—' (não some)", () => {
      // O ponto do fix: falha da query NÃO derruba a página nem esconde o card
      // como se fosse "sem acesso" — mostra "—".
      expect(cashboxDisplay({ ok: false }, brl)).toEqual({ hidden: false, value: "—" });
    });

    it("valor ({ ok:true }) → card com o valor formatado", () => {
      expect(cashboxDisplay({ ok: true, cents: 12345 }, brl)).toEqual({
        hidden: false,
        value: "R$ 123.45",
      });
    });

    it("caixa negativo (saídas > entradas) aparece, não some", () => {
      expect(cashboxDisplay({ ok: true, cents: -5000 }, brl).value).toBe("R$ -50.00");
    });
  });

  describe("noShowDisplay", () => {
    it("query FALHOU (null) → '—'", () => {
      expect(noShowDisplay(null)).toBe("—");
    });

    it("zero faltas → 0 (contagem válida, não vira '—')", () => {
      expect(noShowDisplay(0)).toBe(0);
    });

    it("N faltas → N", () => {
      expect(noShowDisplay(3)).toBe(3);
    });
  });
});
