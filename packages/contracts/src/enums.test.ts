import { describe, expect, it } from "vitest";
import { deviceRecordsCapture } from "./enums";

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
});
