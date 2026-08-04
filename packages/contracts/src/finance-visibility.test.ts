import { describe, expect, it } from "vitest";
import { can } from "./permissions";

/**
 * Visibilidade do financeiro por papel (Épico 18).
 *
 * O Épico 14 achou um vazamento em que o saldo consolidado da clínica ia no
 * payload RSC para TODOS os papéis, e o filtro era só visual na aba. A camada
 * de gestão deste épico (projeção, custo fixo, ponto de equilíbrio, resultado)
 * é ainda mais sensível: é a saúde financeira do negócio.
 *
 * A regra que a página aplica, e que estes testes fixam: **todo agregado da
 * clínica é calculado apenas sob `read_all`**. Profissional tem visão própria
 * (`read_own`); recepção lança e baixa, sem agregado nenhum.
 *
 * Isto testa a MATRIZ, que é a fonte do gate no servidor. O gate em si vive em
 * `app/(app)/financeiro/page.tsx`, dentro de `if (permissions.readAll)`.
 */
describe("financeiro: quem enxerga agregado da clínica", () => {
  it("só a gestão tem read_all (a chave de todo agregado)", () => {
    expect(can("ADMIN", "financeiro", "read_all")).toBe(true);
    expect(can("MEDICO", "financeiro", "read_all")).toBe(false);
    expect(can("SECRETARIA", "financeiro", "read_all")).toBe(false);
  });

  it("MEDICO enxerga só o próprio (read_own), nunca o consolidado", () => {
    expect(can("MEDICO", "financeiro", "read_own")).toBe(true);
    expect(can("MEDICO", "financeiro", "read_all")).toBe(false);
    // Não gerencia despesa nem configuração: custo fixo não é assunto dele.
    expect(can("MEDICO", "financeiro", "manage_expenses")).toBe(false);
    expect(can("MEDICO", "financeiro", "manage_settings")).toBe(false);
  });

  it("SECRETARIA lança recebimento e não vê agregado algum", () => {
    expect(can("SECRETARIA", "financeiro", "record_income")).toBe(true);
    expect(can("SECRETARIA", "financeiro", "read_all")).toBe(false);
    expect(can("SECRETARIA", "financeiro", "read_own")).toBe(false);
    expect(can("SECRETARIA", "financeiro", "manage_expenses")).toBe(false);
  });

  it("fundador médico (papel composto) enxerga como gestão", () => {
    expect(can("ADMIN,MEDICO", "financeiro", "read_all")).toBe(true);
  });

  /**
   * Guarda de regressão do formato: se alguém trocar o gate da página por uma
   * ação mais fraca (ex.: `read_own`), este teste continua verde — por isso o
   * gate real é revisado no relatório. O que ESTE teste garante é que a matriz
   * não afrouxe: `read_all` nunca pode chegar a MEDICO ou SECRETARIA.
   */
  it("nenhum papel não-gestor ganha read_all por engano", () => {
    for (const role of ["MEDICO", "SECRETARIA"] as const) {
      expect(can(role, "financeiro", "read_all")).toBe(false);
    }
  });

  /**
   * KPI "Caixa de hoje" do Início (Sprint 6). O card mostra um agregado da
   * clínica (entradas − saídas do dia), então segue a MESMA chave de todo
   * agregado: `financeiro:read_all`. A página gateia a QUERY por este predicado
   * — se for false, o valor nem sai do banco e o card não é renderizado (ausente,
   * não "0"). Este teste fixa a decisão de exibir; a prova de que a query é
   * condicional está na revisão do RSC (`app/(app)/page.tsx`).
   */
  describe("KPI 'Caixa de hoje' do Início", () => {
    const cashboxVisibleTo = (role: string) => can(role, "financeiro", "read_all");

    it("aparece para a gestão (ADMIN e fundador médico)", () => {
      expect(cashboxVisibleTo("ADMIN")).toBe(true);
      expect(cashboxVisibleTo("ADMIN,MEDICO")).toBe(true);
    });

    it("NÃO aparece para SECRETARIA nem MEDICO — sem vazar agregado", () => {
      expect(cashboxVisibleTo("SECRETARIA")).toBe(false);
      expect(cashboxVisibleTo("MEDICO")).toBe(false);
    });
  });
});
