import { describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { MockSignatureAdapter } from "./mock-signature";
import { BrySignatureAdapter } from "./bry-signature";
import {
  SignatureAuthExpiredError,
  SignatureNoCreditsError,
  SignatureRejectedError,
} from "../errors";
import type { PscCredential } from "@repo/contracts";

async function blankPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  return doc.save();
}

const credential: PscCredential = {
  uuidCert: "cert-1",
  url: "https://kms.psc",
  token: "tok",
  expiresAt: new Date(Date.now() + 3600_000),
  subjectName: "DR TESTE",
  cpf: null,
};

describe("MockSignatureAdapter", () => {
  it("auth instantânea: o link volta ao callback com o state", async () => {
    const adapter = new MockSignatureAdapter();
    const { url } = await adapter.createAuthLink({
      pscName: "BIRDID",
      redirectUri: "http://localhost:3000/api/assinatura/callback",
      state: "abc123",
      lifetimeSec: 3600,
    });
    const parsed = new URL(url);
    expect(parsed.pathname).toBe("/api/assinatura/callback");
    expect(parsed.searchParams.get("state")).toBe("abc123");
    expect(parsed.searchParams.get("mock")).toBe("1");
  });

  it("completeAuth devolve credencial de teste com expiração futura", async () => {
    const adapter = new MockSignatureAdapter();
    const { credential: cred } = await adapter.completeAuth({ callbackParams: {} });
    expect(cred.uuidCert).toMatch(/^mock-cert-/);
    expect(cred.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("signPdf devolve um PDF válido e um signatureId de mock", async () => {
    const adapter = new MockSignatureAdapter();
    const result = await adapter.signPdf({
      pdf: await blankPdf(),
      credential,
      profile: "ADRB",
      visual: { signerName: "Dra. Ana", crm: "CRM/SP 1", signedAtLabel: "20/07/2026" },
      docType: "RECEITA",
    });
    expect(result.signatureId).toMatch(/^mock-sig-/);
    expect(result.signedPdf.length).toBeGreaterThan(0);
    // O PDF resultante continua carregável (tarja desenhada, não corrompido).
    await expect(PDFDocument.load(result.signedPdf)).resolves.toBeTruthy();
  });
});

describe("BrySignatureAdapter", () => {
  const tokenResponse = {
    ok: true,
    status: 200,
    json: async () => ({ access_token: "app-jwt", expires_in: 300 }),
    text: async () => "",
  } as Response;

  function makeAdapter(handler: (url: string, init?: RequestInit) => Promise<Response>) {
    const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/token-service/jwt")) return tokenResponse;
      return handler(url, init);
    }) as unknown as typeof fetch;
    return {
      adapter: new BrySignatureAdapter({
        clientId: "id",
        clientSecret: "secret",
        env: "hom",
        fetchFn,
      }),
      fetchFn: fetchFn as unknown as ReturnType<typeof vi.fn>,
    };
  }

  it("usa os hosts de homologação e envia o vínculo PSC", async () => {
    const { adapter, fetchFn } = makeAdapter(async (url) => {
      expect(url).toBe("https://integra.hom.bry.com.br/api/service/psc/link");
      return {
        ok: true,
        status: 200,
        json: async () => ({ url: "https://psc.example/authorize?x=1" }),
        text: async () => "",
      } as Response;
    });
    const { url } = await adapter.createAuthLink({
      pscName: "BIRDID",
      redirectUri: "http://localhost:3000/api/assinatura/callback",
      state: "s1",
      lifetimeSec: 8 * 3600,
    });
    expect(url).toContain("psc.example/authorize");
    // 1ª chamada = token de app (cloud-hom).
    expect(String(fetchFn.mock.calls[0]![0])).toContain("cloud-hom.bry.com.br");
  });

  it("completeAuth normaliza a credencial (uuid_cert/url/token)", async () => {
    const { adapter } = makeAdapter(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        uuid_cert: "u1",
        url: "https://kms.bry",
        token: "t1",
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
        subjectName: "DR X",
        cpf: "00000000000",
      }),
      text: async () => "",
    }) as Response);
    const { credential: cred } = await adapter.completeAuth({
      callbackParams: { code: "c1", state: "s1" },
    });
    expect(cred.uuidCert).toBe("u1");
    expect(cred.token).toBe("t1");
  });

  it("mapeia erros de assinatura: 401 expirada, 402 sem créditos, 422 negada", async () => {
    for (const [status, err] of [
      [401, SignatureAuthExpiredError],
      [402, SignatureNoCreditsError],
      [422, SignatureRejectedError],
    ] as const) {
      const { adapter } = makeAdapter(async () => ({
        ok: false,
        status,
        json: async () => ({}),
        text: async () => "erro",
      }) as Response);
      await expect(
        adapter.signPdf({
          pdf: await blankPdf(),
          credential,
          profile: "ADRB",
          visual: { signerName: "A", crm: "CRM 1", signedAtLabel: "x" },
          docType: "RECEITA",
        }),
      ).rejects.toBeInstanceOf(err);
    }
  });

  it("credencial local expirada falha ANTES de chamar a BRy", async () => {
    const { adapter, fetchFn } = makeAdapter(async () => {
      throw new Error("não deveria chamar");
    });
    await expect(
      adapter.signPdf({
        pdf: await blankPdf(),
        credential: { ...credential, expiresAt: new Date(Date.now() - 1000) },
        profile: "ADRB",
        visual: { signerName: "A", crm: "CRM 1", signedAtLabel: "x" },
        docType: "RECEITA",
      }),
    ).rejects.toBeInstanceOf(SignatureAuthExpiredError);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("assinatura ok: decodifica o BASE64 devolvido", async () => {
    const pdfBytes = await blankPdf();
    const { adapter } = makeAdapter(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        documentos: [
          { documento: Buffer.from(pdfBytes).toString("base64"), nonce: "sig-1" },
        ],
      }),
      text: async () => "",
    }) as Response);
    const result = await adapter.signPdf({
      pdf: pdfBytes,
      credential,
      profile: "ADRT",
      visual: { signerName: "A", crm: "CRM 1", signedAtLabel: "x" },
      docType: "PRONTUARIO",
    });
    expect(result.signatureId).toBe("sig-1");
    expect(result.signedPdf.length).toBe(pdfBytes.length);
  });
});
