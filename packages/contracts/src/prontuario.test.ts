import { describe, expect, it } from "vitest";
import { DEMO_MARKER, hasDemoMarker } from "./prontuario";

describe("hasDemoMarker (B8) — bloqueio de conteúdo demo na aprovação", () => {
  it("detecta o marcador em campo de texto", () => {
    expect(hasDemoMarker({ queixaPrincipal: `${DEMO_MARKER} Cefaleia` })).toBe(true);
  });

  it("detecta em item de array aninhado", () => {
    expect(hasDemoMarker({ prescricoes: [`${DEMO_MARKER} Paracetamol`] })).toBe(true);
  });

  it("false quando nenhum campo tem o marcador", () => {
    expect(
      hasDemoMarker({
        queixaPrincipal: "Cefaleia",
        prescricoes: ["Paracetamol"],
        alergias: [],
      }),
    ).toBe(false);
  });

  it("robusto a null/undefined/números", () => {
    expect(hasDemoMarker(null)).toBe(false);
    expect(hasDemoMarker({ a: undefined, b: 3, c: "ok" })).toBe(false);
  });
});
