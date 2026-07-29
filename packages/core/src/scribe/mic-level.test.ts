import { describe, expect, it } from "vitest";
import { isMicHearing, micLevelFromTimeDomain } from "./mic-level";

describe("micLevelFromTimeDomain (B13)", () => {
  it("silêncio (tudo 128) → 0", () => {
    expect(micLevelFromTimeDomain(new Uint8Array(64).fill(128))).toBe(0);
  });
  it("buffer vazio → 0 (não divide por zero)", () => {
    expect(micLevelFromTimeDomain(new Uint8Array(0))).toBe(0);
  });
  it("oscilação de amplitude máxima (0/255) → ~1", () => {
    const data = Uint8Array.from({ length: 64 }, (_, i) => (i % 2 === 0 ? 0 : 255));
    expect(micLevelFromTimeDomain(data)).toBeGreaterThan(0.98);
  });
  it("sinal fraco → nível baixo, mas > silêncio", () => {
    const data = Uint8Array.from({ length: 64 }, (_, i) => (i % 2 === 0 ? 126 : 130));
    const level = micLevelFromTimeDomain(data);
    expect(level).toBeGreaterThan(0);
    expect(level).toBeLessThan(0.05);
  });
});

describe("isMicHearing (B13)", () => {
  it("silêncio não conta como captação", () => {
    expect(isMicHearing(micLevelFromTimeDomain(new Uint8Array(64).fill(128)))).toBe(false);
    expect(isMicHearing(0)).toBe(false);
  });
  it("som real conta como captação", () => {
    const data = Uint8Array.from({ length: 64 }, (_, i) => (i % 2 === 0 ? 40 : 216));
    expect(isMicHearing(micLevelFromTimeDomain(data))).toBe(true);
  });
});
