import { describe, expect, it } from "vitest";
import type { WhatsAppCredentialsPort } from "../ports/whatsapp-credentials";
import {
  NoWhatsAppCredentialsAdapter,
  StaticWhatsAppCredentialsAdapter,
} from "./static-credentials";

/**
 * CRITÉRIO DE ACEITE da fase: "WhatsAppPort envia usando a credencial certa
 * por tenant — testar com 2 clínicas, 2 contas diferentes". Este é o teste que
 * prova a resolução; o do envio propriamente dito vive em meta-whatsapp.test.ts.
 */

const CLINICA_A = {
  accessToken: "token-da-clinica-a",
  phoneNumberId: "1111111111",
  wabaId: "waba-a",
};

const CLINICA_B = {
  accessToken: "token-da-clinica-b",
  phoneNumberId: "2222222222",
  wabaId: "waba-b",
};

const resolver: WhatsAppCredentialsPort = new StaticWhatsAppCredentialsAdapter({
  "tenant-a": CLINICA_A,
  "tenant-b": CLINICA_B,
});

describe("StaticWhatsAppCredentialsAdapter", () => {
  it("duas clínicas recebem contas DIFERENTES", async () => {
    const a = await resolver.resolve("tenant-a");
    const b = await resolver.resolve("tenant-b");

    expect(a).toEqual(CLINICA_A);
    expect(b).toEqual(CLINICA_B);
    expect(a?.accessToken).not.toBe(b?.accessToken);
    expect(a?.phoneNumberId).not.toBe(b?.phoneNumberId);
    expect(a?.wabaId).not.toBe(b?.wabaId);
  });

  it("clínica sem conta própria devolve null — é o gatilho do fallback, não erro", async () => {
    expect(await resolver.resolve("tenant-sem-conexao")).toBeNull();
  });

  it("credencial malformada falha na construção, não na hora de mandar mensagem", () => {
    expect(
      () =>
        new StaticWhatsAppCredentialsAdapter({
          "tenant-x": { accessToken: "", phoneNumberId: "1", wabaId: "w" },
        }),
    ).toThrow();
  });

  it("aceita sobrescrever a versão da Graph API por clínica", async () => {
    const comVersao = new StaticWhatsAppCredentialsAdapter({
      "tenant-a": { ...CLINICA_A, graphVersion: "v22.0" },
    });
    expect((await comVersao.resolve("tenant-a"))?.graphVersion).toBe("v22.0");
  });
});

describe("NoWhatsAppCredentialsAdapter", () => {
  it("manda todo mundo para o fallback do número único", async () => {
    const nenhum: WhatsAppCredentialsPort = new NoWhatsAppCredentialsAdapter();
    expect(await nenhum.resolve("tenant-a")).toBeNull();
    expect(await nenhum.resolve("qualquer-outro")).toBeNull();
  });
});
