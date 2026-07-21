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
});
