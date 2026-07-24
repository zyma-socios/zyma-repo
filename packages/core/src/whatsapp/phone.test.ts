import { describe, expect, it } from "vitest";
import {
  isMobileBR,
  matchesWaId,
  parseBrazilianPhone,
  toE164BR,
  waIdCandidates,
} from "./phone";

describe("parseBrazilianPhone", () => {
  it("aceita as formas que o app produz e as que a Meta manda", () => {
    // O PhoneSchema de @repo/contracts guarda assim.
    expect(parseBrazilianPhone("11987654321")).toEqual({
      areaCode: "11",
      subscriber: "987654321",
      mobile: true,
    });
    // Máscara digitada no formulário.
    expect(parseBrazilianPhone("(11) 98765-4321")?.subscriber).toBe("987654321");
    // E.164 vindo do webhook.
    expect(parseBrazilianPhone("+55 11 98765-4321")?.subscriber).toBe("987654321");
    expect(parseBrazilianPhone("5511987654321")?.subscriber).toBe("987654321");
  });

  it("rejeita o que não é telefone brasileiro plausível", () => {
    expect(parseBrazilianPhone("")).toBeNull();
    expect(parseBrazilianPhone(null)).toBeNull();
    expect(parseBrazilianPhone(undefined)).toBeNull();
    expect(parseBrazilianPhone("123")).toBeNull();
    expect(parseBrazilianPhone("119876543210000")).toBeNull();
    // Não existe DDD abaixo de 11.
    expect(parseBrazilianPhone("1012345678")).toBeNull();
    // Assinante de 9 dígitos que não começa com 9 é lixo, não celular.
    expect(parseBrazilianPhone("11812345678")).toBeNull();
  });
});

describe("isMobileBR — gate antes de queimar mensagem paga", () => {
  it("celular com 9º dígito é móvel", () => {
    expect(isMobileBR("11987654321")).toBe(true);
  });

  it("celular antigo de 8 dígitos ainda é móvel", () => {
    expect(isMobileBR("1187654321")).toBe(true);
  });

  it("fixo NÃO é móvel — nunca receberia o lembrete", () => {
    expect(isMobileBR("1133334444")).toBe(false);
    expect(isMobileBR("1122223333")).toBe(false);
    expect(isMobileBR("1155556666")).toBe(false);
  });

  it("entrada inválida é tratada como não-móvel (fail-closed)", () => {
    expect(isMobileBR(null)).toBe(false);
    expect(isMobileBR("abc")).toBe(false);
  });
});

describe("toE164BR — forma canônica de envio", () => {
  it("normaliza qualquer entrada para +55DDD9XXXXXXXX", () => {
    expect(toE164BR("11987654321")).toBe("+5511987654321");
    expect(toE164BR("(11) 98765-4321")).toBe("+5511987654321");
    expect(toE164BR("+55 (11) 98765-4321")).toBe("+5511987654321");
  });

  it("adiciona o 9º dígito em celular cadastrado na forma antiga", () => {
    expect(toE164BR("1187654321")).toBe("+5511987654321");
  });

  it("não inventa 9º dígito em fixo", () => {
    expect(toE164BR("1133334444")).toBe("+551133334444");
  });

  it("devolve null em vez de string inválida", () => {
    expect(toE164BR("123")).toBeNull();
    expect(toE164BR(null)).toBeNull();
  });
});

describe("waIdCandidates — as duas formas do 9º dígito", () => {
  it("celular gera a forma com e sem o 9", () => {
    expect(waIdCandidates("11987654321")).toEqual(["5511987654321", "551187654321"]);
    expect(waIdCandidates("1187654321")).toEqual(["5511987654321", "551187654321"]);
  });

  it("fixo gera uma forma só", () => {
    expect(waIdCandidates("1133334444")).toEqual(["551133334444"]);
  });

  it("entrada inválida gera lista vazia (nunca casa com ninguém)", () => {
    expect(waIdCandidates("xx")).toEqual([]);
  });
});

describe("matchesWaId — o casamento que o webhook precisa", () => {
  it("casa quando a Meta devolve o wa_id SEM o 9º dígito", () => {
    expect(matchesWaId("11987654321", "551187654321")).toBe(true);
  });

  it("casa quando o cadastro está sem o 9 e a Meta manda com", () => {
    expect(matchesWaId("1187654321", "5511987654321")).toBe(true);
  });

  it("casa na forma idêntica", () => {
    expect(matchesWaId("11987654321", "5511987654321")).toBe(true);
  });

  it("não casa telefone de outro paciente", () => {
    expect(matchesWaId("11987654321", "5511912345678")).toBe(false);
  });

  it("não casa quando muda o DDD", () => {
    expect(matchesWaId("11987654321", "5521987654321")).toBe(false);
  });

  it("wa_id vazio nunca casa", () => {
    expect(matchesWaId("11987654321", "")).toBe(false);
  });
});
