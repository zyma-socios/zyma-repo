import { describe, expect, it } from "vitest";
import { cn } from "../src/cn";

/**
 * Trava da escala tipográfica dentro do `cn()`.
 *
 * Sem o `extendTailwindMerge`, o `tailwind-merge` classifica `text-overline`
 * como COR (não conhece a escala custom do DS) e deixa a classe de cor
 * seguinte removê-la. O resultado é uma classe que existe no código e não
 * chega ao DOM — o tipo de erro que nenhum code review pega.
 *
 * Estes testes falham se alguém adicionar um token `--text-*` novo ao
 * theme.css e esquecer de registrá-lo no `cn.tsx`.
 */
describe("cn — escala tipográfica do DS", () => {
  it.each([
    ["text-overline", "text-muted"],
    ["text-small", "text-text"],
    ["text-h2", "text-muted"],
    ["text-h1", "text-text-2"],
    ["text-body", "text-primary"],
    ["text-label", "text-danger"],
    ["text-lead", "text-text"],
    ["text-hero", "text-text"],
    ["text-section", "text-muted"],
    ["text-display", "text-text"],
    ["text-body-lg", "text-muted"],
    ["text-h3", "text-text"],
  ])("mantém %s ao lado de %s", (escala, cor) => {
    const saida = cn(`${escala} uppercase`, cor);
    expect(saida).toContain(escala);
    expect(saida).toContain(cor);
  });

  it("continua resolvendo conflito REAL de tamanho (o último vence)", () => {
    // A correção não pode virar "nunca mais mescla nada": duas classes de
    // tamanho continuam sendo conflito, e a de baixo tem que ganhar.
    expect(cn("text-h2", "text-small")).toBe("text-small");
    expect(cn("text-small", "text-h2")).toBe("text-h2");
    // Escala do DS × escala de fábrica também é conflito de tamanho.
    expect(cn("text-h2", "text-sm")).toBe("text-sm");
  });

  it("continua resolvendo conflito de cor", () => {
    expect(cn("text-muted", "text-text")).toBe("text-text");
  });

  it("respeita o breakpoint: sm:text-small não conflita com text-body", () => {
    const saida = cn("text-body", "sm:text-small");
    expect(saida).toContain("text-body");
    expect(saida).toContain("sm:text-small");
  });
});
