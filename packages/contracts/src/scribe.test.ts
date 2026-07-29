import { describe, expect, it } from "vitest";
import { CANONICAL_FIELDS, noteTemplateCoverage, SaveNoteTemplateSchema } from "./scribe";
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
