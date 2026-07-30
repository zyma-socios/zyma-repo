import { describe, expect, it } from "vitest";
import {
  CANONICAL_FIELDS,
  editableFieldsToStructured,
  noteTemplateCoverage,
  SaveNoteTemplateSchema,
  structuredToEditableFields,
} from "./scribe";
import type { CanonicalFieldKey } from "./scribe";

const ALL = Object.keys(CANONICAL_FIELDS) as CanonicalFieldKey[];

// Uma seção com todos os campos = partição válida mínima (cobre 100%).
const oneSectionAll = [{ label: "Tudo", keys: ALL }];

describe("noteTemplateCoverage (B26) — modelo de nota é partição dos 13 campos", () => {
  it("cobertura completa: nada faltando, nada duplicado", () => {
    const { missing, duplicated } = noteTemplateCoverage(oneSectionAll);
    expect(missing).toEqual([]);
    expect(duplicated).toEqual([]);
  });

  it("aponta campos ausentes", () => {
    const { missing } = noteTemplateCoverage([{ label: "S", keys: ["queixaPrincipal"] }]);
    expect(missing).toContain("conduta");
    expect(missing).not.toContain("queixaPrincipal");
  });

  it("aponta campo em mais de uma seção", () => {
    const { duplicated } = noteTemplateCoverage([
      { label: "A", keys: ["queixaPrincipal"] },
      { label: "B", keys: ["queixaPrincipal"] },
    ]);
    expect(duplicated).toEqual(["queixaPrincipal"]);
  });
});

describe("SaveNoteTemplateSchema", () => {
  it("aceita uma partição completa", () => {
    const r = SaveNoteTemplateSchema.safeParse({ name: "Meu modelo", sections: oneSectionAll });
    expect(r.success).toBe(true);
  });

  it("recusa cobertura incompleta", () => {
    const r = SaveNoteTemplateSchema.safeParse({
      name: "Parcial",
      sections: [{ label: "S", keys: ["queixaPrincipal"] }],
    });
    expect(r.success).toBe(false);
  });

  it("recusa nome vazio", () => {
    const r = SaveNoteTemplateSchema.safeParse({ name: "  ", sections: oneSectionAll });
    expect(r.success).toBe(false);
  });
});

describe("campo canônico ↔ texto editável (revisão do scribe e do importado, SPEC 2.3)", () => {
  it("lista vira uma linha por item; texto vira string; campo ausente vira ''", () => {
    const fields = structuredToEditableFields({
      queixaPrincipal: "Dor de cabeça",
      medicacoesEmUso: ["Dipirona 500mg", "Losartana 50mg"],
    });
    expect(fields.queixaPrincipal).toBe("Dor de cabeça");
    expect(fields.medicacoesEmUso).toBe("Dipirona 500mg\nLosartana 50mg");
    expect(fields.conduta).toBe("");
  });

  it("DESCARTA campo fantasma (chave fora dos 13) — não vira campo na tela", () => {
    const fields = structuredToEditableFields({
      queixaPrincipal: "ok",
      campoInexistente: "instrução maliciosa",
    } as Record<string, unknown>);
    expect(Object.keys(fields).sort()).toEqual([...ALL].sort());
    expect(fields).not.toHaveProperty("campoInexistente");
  });

  it("fonte não-objeto (null/undefined/array/string) vira todos os campos vazios", () => {
    for (const bad of [null, undefined, [1, 2], "texto"] as unknown[]) {
      const fields = structuredToEditableFields(bad);
      expect(Object.keys(fields)).toHaveLength(ALL.length);
      expect(Object.values(fields).every((v) => v === "")).toBe(true);
    }
  });

  it("volta ao estruturado omitindo vazios, aparando espaços e limpando linhas em branco", () => {
    const structured = editableFieldsToStructured({
      queixaPrincipal: "  Tosse  ",
      medicacoesEmUso: "Amoxicilina\n\n  \nParacetamol\n",
      conduta: "   ",
    });
    expect(structured.queixaPrincipal).toBe("Tosse");
    expect(structured.medicacoesEmUso).toEqual(["Amoxicilina", "Paracetamol"]);
    expect(structured).not.toHaveProperty("conduta");
  });

  it("apagar tudo resulta em {} (D40 permite esvaziar a extração)", () => {
    const cleared = Object.fromEntries(ALL.map((k) => [k, ""]));
    expect(editableFieldsToStructured(cleared)).toEqual({});
  });
});
