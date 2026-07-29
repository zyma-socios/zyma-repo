import { describe, expect, it } from "vitest";
import { deviceRecordsCapture, scribeModeForCapture } from "./enums";

describe("deviceRecordsCapture (B5) — reconstrói 'quem grava' do método persistido", () => {
  it("COMPUTADOR grava neste aparelho mesmo após F5 (não cai no WaitingCard)", () => {
    expect(deviceRecordsCapture("COMPUTADOR", false)).toBe(true);
    expect(deviceRecordsCapture("COMPUTADOR", true)).toBe(true);
  });

  it("CELULAR grava só no aparelho pareado por QR", () => {
    expect(deviceRecordsCapture("CELULAR", true)).toBe(true);
    // Desktop que escolheu 'pelo celular': espera (WaitingCard COM saída).
    expect(deviceRecordsCapture("CELULAR", false)).toBe(false);
  });

  it("sem método escolhido, nenhum aparelho grava", () => {
    expect(deviceRecordsCapture(null, false)).toBe(false);
    expect(deviceRecordsCapture(null, true)).toBe(false);
  });

  it("MANUAL nunca chega à captura, e não grava por áudio", () => {
    expect(deviceRecordsCapture("MANUAL", true)).toBe(false);
  });

  it("DITADO grava neste aparelho, como o COMPUTADOR (B27)", () => {
    expect(deviceRecordsCapture("DITADO", false)).toBe(true);
    expect(deviceRecordsCapture("DITADO", true)).toBe(true);
  });
});

describe("scribeModeForCapture (B27) — modo do LLM a partir da captura", () => {
  it("DITADO usa o prompt de ditado", () => {
    expect(scribeModeForCapture("DITADO")).toBe("DITADO");
  });

  it("demais métodos gravados = AMBIENTE (undefined, o default do LLM)", () => {
    expect(scribeModeForCapture("COMPUTADOR")).toBeUndefined();
    expect(scribeModeForCapture("CELULAR")).toBeUndefined();
    expect(scribeModeForCapture("MANUAL")).toBeUndefined();
    expect(scribeModeForCapture(null)).toBeUndefined();
  });
});
