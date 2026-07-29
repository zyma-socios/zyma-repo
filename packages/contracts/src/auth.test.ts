import { describe, expect, it } from "vitest";
import { SESSION_EXPIRES_IN_SECONDS, SESSION_UPDATE_AGE_SECONDS } from "./auth";

/**
 * Guarda contra regredir a duração da sessão (B30). O relato foi "sou deslogado
 * cedo demais"; o teste fixa o piso (a sessão precisa cobrir bem mais que uma
 * semana de navegação) para que ninguém volte a baixar isso sem querer.
 */
describe("duração da sessão (B30)", () => {
  it("sobrevive a 8 dias de navegação (janela bem maior que 8 dias)", () => {
    expect(SESSION_EXPIRES_IN_SECONDS).toBeGreaterThanOrEqual(8 * 24 * 60 * 60);
  });

  it("desliza em passos de no máximo 1 dia", () => {
    expect(SESSION_UPDATE_AGE_SECONDS).toBeLessThanOrEqual(24 * 60 * 60);
  });
});
