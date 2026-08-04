import { describe, expect, it } from "vitest";
import {
  CONTACT_TOKEN_MAX_AGE_MS,
  MIN_CONTACT_FILL_MS,
  signContactToken,
  verifyContactToken,
} from "./contact-token";

const SECRET = "segredo-de-teste-nao-usar-em-producao";

describe("signContactToken / verifyContactToken", () => {
  it("aceita um token válido preenchido em tempo humano (ok)", () => {
    const issuedAt = 1_000_000_000_000;
    const now = issuedAt + 5_000; // 5s depois: humano plausível
    const token = signContactToken(issuedAt, SECRET);
    expect(verifyContactToken(token, SECRET, now).status).toBe("ok");
  });

  it("recusa assinatura adulterada (forged)", () => {
    const issuedAt = 1_000_000_000_000;
    const now = issuedAt + 5_000;
    const token = signContactToken(issuedAt, SECRET);
    // Vira o último caractere hex da assinatura.
    const last = token.at(-1) === "0" ? "1" : "0";
    const tampered = token.slice(0, -1) + last;
    expect(verifyContactToken(tampered, SECRET, now).status).toBe("forged");
  });

  it("recusa token assinado com outro segredo (forged)", () => {
    const issuedAt = 1_000_000_000_000;
    const now = issuedAt + 5_000;
    const token = signContactToken(issuedAt, "outro-segredo");
    expect(verifyContactToken(token, SECRET, now).status).toBe("forged");
  });

  it("trata token ausente/vazio/malformado como forged", () => {
    const now = 1_000_000_000_000;
    expect(verifyContactToken(undefined, SECRET, now).status).toBe("forged");
    expect(verifyContactToken(null, SECRET, now).status).toBe("forged");
    expect(verifyContactToken("", SECRET, now).status).toBe("forged");
    expect(verifyContactToken("semponto", SECRET, now).status).toBe("forged");
    expect(verifyContactToken("1e3.abcd", SECRET, now).status).toBe("forged");
    expect(verifyContactToken(".abcd", SECRET, now).status).toBe("forged");
  });

  it("recusa envio rápido demais (too_fast)", () => {
    const issuedAt = 1_000_000_000_000;
    const now = issuedAt + (MIN_CONTACT_FILL_MS - 1); // logo abaixo do piso
    const token = signContactToken(issuedAt, SECRET);
    expect(verifyContactToken(token, SECRET, now).status).toBe("too_fast");
  });

  it("trata submit instantâneo (issuedAt = agora) como too_fast", () => {
    const now = 1_000_000_000_000;
    const token = signContactToken(now, SECRET);
    expect(verifyContactToken(token, SECRET, now).status).toBe("too_fast");
  });

  it("recusa token velho demais (expired)", () => {
    const issuedAt = 1_000_000_000_000;
    const now = issuedAt + CONTACT_TOKEN_MAX_AGE_MS + 1; // logo acima do teto
    const token = signContactToken(issuedAt, SECRET);
    expect(verifyContactToken(token, SECRET, now).status).toBe("expired");
  });

  it("valida assinatura antes do tempo: token velho E forjado é forged", () => {
    const issuedAt = 1_000_000_000_000;
    const now = issuedAt + CONTACT_TOKEN_MAX_AGE_MS + 1;
    const tampered = `${issuedAt}.${"0".repeat(64)}`;
    expect(verifyContactToken(tampered, SECRET, now).status).toBe("forged");
  });
});
