import { describe, expect, it } from "vitest";
import { WhatsAppConnectionResultSchema } from "@repo/contracts";
import type { WhatsAppConnectionPort } from "../ports/whatsapp-connection";
import { WhatsAppError } from "../errors";
import { StubWhatsAppConnectionAdapter } from "./stub-connection";

const port: WhatsAppConnectionPort = new StubWhatsAppConnectionAdapter();

describe("StubWhatsAppConnectionAdapter", () => {
  it("conforma ao contrato de resultado", async () => {
    const result = await port.completeSignup({ tenantId: "tenant-a", code: "ok" });
    expect(() => WhatsAppConnectionResultSchema.parse(result)).not.toThrow();
  });

  it("identificadores são estáveis — reconectar não gera número novo", async () => {
    const a = await port.completeSignup({ tenantId: "tenant-a", code: "ok" });
    const b = await port.completeSignup({ tenantId: "tenant-a", code: "outro-codigo" });
    expect(a).toEqual(b);
  });

  it("clínicas diferentes recebem phoneNumberId diferente (é chave única)", async () => {
    const a = await port.completeSignup({ tenantId: "tenant-a", code: "ok" });
    const b = await port.completeSignup({ tenantId: "tenant-b", code: "ok" });
    expect(a.phoneNumberId).not.toBe(b.phoneNumberId);
    expect(a.wabaId).not.toBe(b.wabaId);
  });

  it("NUNCA devolve credencial persistível — a custódia ainda não foi decidida", async () => {
    const result = await port.completeSignup({ tenantId: "tenant-a", code: "ok" });
    expect(result.credentialRef).toBeNull();
    expect(JSON.stringify(result)).not.toMatch(/token|secret|senha/i);
  });

  it("código vazio é recusado", async () => {
    await expect(port.completeSignup({ tenantId: "tenant-a", code: "" })).rejects.toThrow(
      WhatsAppError,
    );
  });

  it("startSignup identifica o provedor para auditoria", async () => {
    expect(port.provider).toBe("stub");
    expect((await port.startSignup({ tenantId: "tenant-a" })).kind).toBe("stub");
  });
});
