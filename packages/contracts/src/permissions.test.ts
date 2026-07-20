import { describe, expect, it } from "vitest";
import { can, parseMemberRoles } from "./permissions";

describe("parseMemberRoles", () => {
  it("parseia papel simples e composto (CSV com espaços)", () => {
    expect(parseMemberRoles("MEDICO")).toEqual(["MEDICO"]);
    expect(parseMemberRoles("ADMIN,MEDICO")).toEqual(["ADMIN", "MEDICO"]);
    expect(parseMemberRoles("ADMIN, MEDICO")).toEqual(["ADMIN", "MEDICO"]);
  });

  it("ignora segmentos desconhecidos (menor privilégio)", () => {
    expect(parseMemberRoles("owner,MEDICO")).toEqual(["MEDICO"]);
    expect(parseMemberRoles("")).toEqual([]);
  });
});

describe("can", () => {
  it("MEDICO cria paciente (correção da matriz — decisão 20/07)", () => {
    expect(can("MEDICO", "patient", "create")).toBe(true);
  });

  it("SECRETARIA não acessa prontuário nem documentos", () => {
    expect(can("SECRETARIA", "prontuario", "read")).toBe(false);
    expect(can("SECRETARIA", "prontuario", "create")).toBe(false);
    expect(can("SECRETARIA", "document", "read")).toBe(false);
  });

  it("papel composto une permissões (ADMIN,MEDICO)", () => {
    expect(can("ADMIN,MEDICO", "prontuario", "approve")).toBe(true); // via MEDICO
    expect(can("ADMIN,MEDICO", "team", "create")).toBe(true); // via ADMIN
    expect(can("ADMIN,MEDICO", "billing", "manage")).toBe(true);
    expect(can("ADMIN,MEDICO", "patient", "delete")).toBe(true);
  });

  it("ADMIN puro não conduz consulta nem emite/assina documento", () => {
    expect(can("ADMIN", "prontuario", "create")).toBe(false);
    expect(can("ADMIN", "prontuario", "approve")).toBe(false);
    expect(can("ADMIN", "document", "create")).toBe(false);
    expect(can("ADMIN", "signature", "create")).toBe(false);
    expect(can("ADMIN", "share", "create")).toBe(false);
    // ...mas lê metadados de prontuário e baixa documentos.
    expect(can("ADMIN", "prontuario", "read")).toBe(true);
    expect(can("ADMIN", "document", "read")).toBe(true);
  });

  it("financeiro: SECRETARIA lança, MEDICO lê, ADMIN gerencia", () => {
    expect(can("SECRETARIA", "financeiro", "record")).toBe(true);
    expect(can("SECRETARIA", "financeiro", "manage")).toBe(false);
    expect(can("MEDICO", "financeiro", "read")).toBe(true);
    expect(can("MEDICO", "financeiro", "record")).toBe(false);
    expect(can("ADMIN", "financeiro", "manage")).toBe(true);
  });

  it("financeiro v2: ADMIN tudo, MEDICO só o próprio, SECRETARIA só recebimentos", () => {
    // Gestão: todas as ações do ledger.
    expect(can("ADMIN", "financeiro", "read_all")).toBe(true);
    expect(can("ADMIN", "financeiro", "read_own")).toBe(true);
    expect(can("ADMIN", "financeiro", "record_income")).toBe(true);
    expect(can("ADMIN", "financeiro", "manage_expenses")).toBe(true);
    expect(can("ADMIN", "financeiro", "manage_settings")).toBe(true);
    // Profissional: vê as próprias receitas + repasse próprio, nada mais.
    expect(can("MEDICO", "financeiro", "read_own")).toBe(true);
    expect(can("MEDICO", "financeiro", "read_all")).toBe(false);
    expect(can("MEDICO", "financeiro", "record_income")).toBe(false);
    expect(can("MEDICO", "financeiro", "manage_expenses")).toBe(false);
    expect(can("MEDICO", "financeiro", "manage_settings")).toBe(false);
    // Recepção: lança recebimentos, sem agregados nem despesas.
    expect(can("SECRETARIA", "financeiro", "record_income")).toBe(true);
    expect(can("SECRETARIA", "financeiro", "read_all")).toBe(false);
    expect(can("SECRETARIA", "financeiro", "read_own")).toBe(false);
    expect(can("SECRETARIA", "financeiro", "manage_expenses")).toBe(false);
    expect(can("SECRETARIA", "financeiro", "manage_settings")).toBe(false);
    // Papel composto une (gestão + profissional).
    expect(can("ADMIN,MEDICO", "financeiro", "manage_expenses")).toBe(true);
    expect(can("ADMIN,MEDICO", "financeiro", "read_own")).toBe(true);
  });

  it("papel vazio ou desconhecido nega tudo", () => {
    expect(can("", "patient", "read")).toBe(false);
    expect(can("owner", "patient", "read")).toBe(false);
  });

  it("colunas do kanban (patientStage) são só do ADMIN", () => {
    expect(can("ADMIN", "patientStage", "manage")).toBe(true);
    expect(can("MEDICO", "patientStage", "manage")).toBe(false);
    expect(can("SECRETARIA", "patientStage", "manage")).toBe(false);
  });
});
