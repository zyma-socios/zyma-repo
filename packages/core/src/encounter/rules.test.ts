import { describe, expect, it } from "vitest";
import { ENCOUNTER_TYPE_ORDER, type EncounterType } from "@repo/contracts";
import {
  canIssueDocument,
  documentsForEncounter,
  encounterNeedsRecordingConsent,
  encounterUsesAi,
  pickEncounterFields,
  validateEncounterFields,
} from "./rules";

describe("encounterUsesAi — franquia e consentimento", () => {
  it("só CONSULTA usa IA", () => {
    expect(encounterUsesAi("CONSULTA")).toBe(true);
    for (const type of ["PROCEDIMENTO", "EXAME", "PERSONALIZADO"] as const) {
      expect(encounterUsesAi(type)).toBe(false);
    }
  });

  it("procedimento, exame e personalizado NÃO debitam franquia de IA", () => {
    /*
     * O item do DoD. O débito real acontece no worker do scribe, que só roda
     * para captura de áudio — mas a garantia não pode depender de "o worker
     * não é chamado": basta alguém criar um caminho novo que chame o worker
     * para um exame. Esta é a pergunta única que os dois lados consultam.
     */
    const cobrados = ENCOUNTER_TYPE_ORDER.filter(encounterUsesAi);
    expect(cobrados).toEqual(["CONSULTA"]);
  });

  it("consentimento de gravação acompanha o uso de IA, sempre", () => {
    // Se um dia divergirem, é porque alguém criou um tipo que grava sem pedir
    // consentimento — ou que pede consentimento de gravação sem gravar nada.
    for (const type of ENCOUNTER_TYPE_ORDER) {
      expect(encounterNeedsRecordingConsent(type)).toBe(encounterUsesAi(type));
    }
  });
});

describe("documentos por tipo", () => {
  it("consulta mantém os três documentos de hoje", () => {
    expect(documentsForEncounter("CONSULTA").sort()).toEqual([
      "ATESTADO",
      "PEDIDO_EXAME",
      "RECEITA",
    ]);
  });

  it("procedimento só emite atestado", () => {
    expect(documentsForEncounter("PROCEDIMENTO")).toEqual(["ATESTADO"]);
    expect(canIssueDocument("PROCEDIMENTO", "ATESTADO")).toBe(true);
    expect(canIssueDocument("PROCEDIMENTO", "RECEITA")).toBe(false);
    expect(canIssueDocument("PROCEDIMENTO", "PEDIDO_EXAME")).toBe(false);
  });

  it("exame não emite documento nenhum", () => {
    // Decisão de produto de 23/07: laudo é documento médico-legal e o texto
    // não passou pelo jurídico. O registro fica no prontuário.
    expect(documentsForEncounter("EXAME")).toEqual([]);
    for (const kind of ["RECEITA", "ATESTADO", "PEDIDO_EXAME"] as const) {
      expect(canIssueDocument("EXAME", kind)).toBe(false);
    }
  });

  it("personalizado deixa o médico escolher entre os três", () => {
    for (const kind of ["RECEITA", "ATESTADO", "PEDIDO_EXAME"] as const) {
      expect(canIssueDocument("PERSONALIZADO", kind)).toBe(true);
    }
  });

  it("a lista devolvida é cópia — quem chama não muda a regra", () => {
    const docs = documentsForEncounter("PROCEDIMENTO");
    docs.push("RECEITA");
    expect(documentsForEncounter("PROCEDIMENTO")).toEqual(["ATESTADO"]);
  });
});

describe("validateEncounterFields", () => {
  it("exame sem resultados não passa", () => {
    const r = validateEncounterFields("EXAME", { queixaPrincipal: "Hemograma" });
    expect(r.ok).toBe(false);
    expect(r.missing).toEqual(["Resultados"]);
  });

  it("espaço em branco não conta como preenchido", () => {
    const r = validateEncounterFields("EXAME", {
      queixaPrincipal: "Hemograma",
      resultados: "   \n  ",
    });
    expect(r.ok).toBe(false);
  });

  it("procedimento passa sem próximos passos (campo opcional)", () => {
    expect(
      validateEncounterFields("PROCEDIMENTO", { queixaPrincipal: "Sutura" }).ok,
    ).toBe(true);
  });

  it("consulta não exige campo nenhum — quem preenche é a transcrição", () => {
    expect(validateEncounterFields("CONSULTA", {}).ok).toBe(true);
  });
});

describe("pickEncounterFields — o servidor não confia no formulário", () => {
  it("descarta campo que o tipo não declara", () => {
    /*
     * O ataque: mandar no corpo da requisição um campo que a tela daquele tipo
     * nunca mostrou. Sem esta poda, `prescricoes` entraria direto no
     * prontuário do paciente por um formulário de exame.
     */
    const out = pickEncounterFields("EXAME", {
      queixaPrincipal: "Hemograma",
      resultados: "Hb 13,2",
      conduta: "nao deveria entrar",
      observacoes: "nem isto",
    } as Record<string, string>);
    expect(out).toEqual({ queixaPrincipal: "Hemograma", resultados: "Hb 13,2" });
  });

  it("campo vazio sai do objeto em vez de virar string vazia", () => {
    // "" no structured renderiza como seção existente e sem conteúdo.
    const out = pickEncounterFields("PROCEDIMENTO", {
      queixaPrincipal: "Sutura",
      conduta: "  ",
    });
    expect(out).toEqual({ queixaPrincipal: "Sutura" });
    expect("conduta" in out).toBe(false);
  });

  it("consulta não aceita campo nenhum por este caminho", () => {
    const out = pickEncounterFields("CONSULTA", {
      queixaPrincipal: "tentativa",
    } as Record<string, string>);
    expect(out).toEqual({});
  });

  it("apara espaço em volta do que entra no prontuário", () => {
    const out = pickEncounterFields("PERSONALIZADO", {
      queixaPrincipal: "  Orientação por telefone  ",
      observacoes: " Paciente relata melhora. ",
    });
    expect(out.queixaPrincipal).toBe("Orientação por telefone");
    expect(out.observacoes).toBe("Paciente relata melhora.");
  });
});

describe("todo tipo é coberto pela regra", () => {
  it("nenhum tipo fica sem spec (o switch esquecido)", () => {
    const types: EncounterType[] = [
      "CONSULTA",
      "PROCEDIMENTO",
      "EXAME",
      "PERSONALIZADO",
    ];
    expect(ENCOUNTER_TYPE_ORDER.sort()).toEqual([...types].sort());
    for (const t of types) {
      expect(() => documentsForEncounter(t)).not.toThrow();
      expect(typeof encounterUsesAi(t)).toBe("boolean");
    }
  });
});
