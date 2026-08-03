import { describe, expect, it } from "vitest";
import {
  can,
  isOwnerProtectedFrom,
  parseMemberRoles,
  removesLastAdmin,
} from "./permissions";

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

describe("isOwnerProtectedFrom", () => {
  const OWNER = "user_owner";
  const OTHER = "user_admin";

  it("protege o dono quando outro ADMIN age sobre ele", () => {
    expect(isOwnerProtectedFrom(OWNER, OWNER, OTHER)).toBe(true);
  });

  it("não protege quando o próprio dono age (ele mesmo decide seu papel)", () => {
    expect(isOwnerProtectedFrom(OWNER, OWNER, OWNER)).toBe(false);
  });

  it("não protege alvo que não é o dono", () => {
    expect(isOwnerProtectedFrom(OTHER, OWNER, OWNER)).toBe(false);
  });

  it("desligado quando a clínica não tem dono carimbado (nulo)", () => {
    expect(isOwnerProtectedFrom(OWNER, null, OTHER)).toBe(false);
    expect(isOwnerProtectedFrom(OWNER, undefined, OTHER)).toBe(false);
  });
});

describe("can", () => {
  it("MEDICO cria paciente (correção da matriz — decisão 20/07)", () => {
    expect(can("MEDICO", "patient", "create")).toBe(true);
  });

  it("SECRETARIA não acessa prontuário nem documentos", () => {
    expect(can("SECRETARIA", "prontuario", "read_metadata")).toBe(false);
    expect(can("SECRETARIA", "prontuario", "read_content")).toBe(false);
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
  });

  /**
   * Decisão 21/07 (Épico 14): a regra "gestor lê metadado, nunca conteúdo
   * clínico" era só um comentário na matriz — `can()` não distinguia, e o
   * ADMIN abria a revisão e via transcrição. Agora é aplicável por código.
   */
  it("ADMIN puro lê METADADO de prontuário, nunca o conteúdo", () => {
    expect(can("ADMIN", "prontuario", "read_metadata")).toBe(true);
    expect(can("ADMIN", "prontuario", "read_content")).toBe(false);
    // Atestado e receita são conteúdo clínico: gestão não baixa.
    expect(can("ADMIN", "document", "read")).toBe(false);
    // MEDICO lê os dois.
    expect(can("MEDICO", "prontuario", "read_metadata")).toBe(true);
    expect(can("MEDICO", "prontuario", "read_content")).toBe(true);
    expect(can("MEDICO", "document", "read")).toBe(true);
    // Fundador médico (papel composto) mantém o acesso clínico.
    expect(can("ADMIN,MEDICO", "prontuario", "read_content")).toBe(true);
    expect(can("ADMIN,MEDICO", "document", "read")).toBe(true);
  });

  it("MEDICO cancela a própria consulta (decisão 21/07)", () => {
    expect(can("MEDICO", "appointment", "delete")).toBe(true);
    expect(can("SECRETARIA", "appointment", "delete")).toBe(true);
    expect(can("ADMIN", "appointment", "delete")).toBe(true);
  });

  it("financeiro: SECRETARIA lança, MEDICO lê, ADMIN gerencia", () => {
    expect(can("SECRETARIA", "financeiro", "record_income")).toBe(true);
    expect(can("SECRETARIA", "financeiro", "manage_expenses")).toBe(false);
    expect(can("MEDICO", "financeiro", "read_own")).toBe(true);
    expect(can("MEDICO", "financeiro", "record_income")).toBe(false);
    expect(can("ADMIN", "financeiro", "manage_expenses")).toBe(true);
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

  /**
   * D45 (SPEC-WEB-SITE Sprint 4): visibilidade de chamado de suporte.
   *
   * Erra para o lado da privacidade — o médico não vê o que a secretária
   * perguntou, nem o contrário. A gestão vê tudo do tenant, porque um chamado
   * SOBRE a gestão não pode ser privado da gestão.
   */
  it("todo papel ABRE chamado e lê os PRÓPRIOS (support: create + read_own)", () => {
    for (const papel of ["ADMIN", "MEDICO", "SECRETARIA", "ADMIN,MEDICO"]) {
      expect(can(papel, "support", "create")).toBe(true);
      expect(can(papel, "support", "read_own")).toBe(true);
    }
  });

  it("só a gestão lê TODOS os chamados do tenant (support: read_all)", () => {
    expect(can("ADMIN", "support", "read_all")).toBe(true);
    expect(can("MEDICO", "support", "read_all")).toBe(false);
    expect(can("SECRETARIA", "support", "read_all")).toBe(false);
  });

  /**
   * O fundador médico ganha `read_all` pela UNIÃO de papéis do `can()`, não por
   * um caso especial. Se um dia alguém "otimizar" o can() para parar no primeiro
   * papel, ou tratar "ADMIN,MEDICO" como papel próprio, este teste cai.
   */
  it("ADMIN,MEDICO herda read_all pela união — sem caso especial", () => {
    expect(can("ADMIN,MEDICO", "support", "read_all")).toBe(true);
    // Ordem invertida e com espaço: o parser é o mesmo, o resultado também.
    expect(can("MEDICO, ADMIN", "support", "read_all")).toBe(true);
  });
});

/**
 * Épico 14, Bloco 3: a clínica nunca pode ficar sem gestão. O guard do Better
 * Auth só cobre o caso de UM único ADMIN e conta papéis sem `.trim()` — estes
 * testes fixam a nossa regra, que usa o mesmo parser do can().
 */
describe("removesLastAdmin", () => {
  it("bloqueia rebaixar o ÚLTIMO ADMIN", () => {
    expect(removesLastAdmin("ADMIN", "SECRETARIA", 1)).toBe(true);
    expect(removesLastAdmin("ADMIN,MEDICO", "MEDICO", 1)).toBe(true);
  });

  it("permite rebaixar quando existe outra pessoa na gestão", () => {
    expect(removesLastAdmin("ADMIN", "SECRETARIA", 2)).toBe(false);
    expect(removesLastAdmin("ADMIN,MEDICO", "MEDICO", 3)).toBe(false);
  });

  it("papel com ESPAÇO ainda conta como ADMIN (divergência do plugin)", () => {
    // O Better Auth faria split(",").includes("ADMIN") → " ADMIN" não casa e
    // ele deixaria passar. Aqui tem que barrar.
    expect(removesLastAdmin("MEDICO, ADMIN", "MEDICO", 1)).toBe(true);
    expect(can("MEDICO, ADMIN", "team", "create")).toBe(true);
  });

  it("não bloqueia quem não era ADMIN, nem quem continua ADMIN", () => {
    expect(removesLastAdmin("MEDICO", "SECRETARIA", 1)).toBe(false);
    expect(removesLastAdmin("ADMIN", "ADMIN,MEDICO", 1)).toBe(false);
  });
});
