import { describe, expect, it } from "vitest";
import { IntentExtractionResultSchema, type IntentExtractionRequest } from "@repo/contracts";
import type { IntentPort } from "../ports/intent";
import { StubIntentAdapter } from "./stub-intent";

const ask = (message: string): IntentExtractionRequest => ({
  message,
  today: "2026-07-21",
  now: "14:30",
  appointmentDate: "2026-07-22",
  appointmentTime: "09:00",
});

const port: IntentPort = new StubIntentAdapter();

describe("StubIntentAdapter", () => {
  it("implementa o IntentPort e respeita o contrato", async () => {
    const result = await port.extract(ask("sim"));
    expect(() => IntentExtractionResultSchema.parse(result)).not.toThrow();
  });

  it("reconhece confirmação e cancelamento puros", async () => {
    expect((await port.extract(ask("sim"))).intent).toBe("CONFIRMAR");
    expect((await port.extract(ask("confirmo"))).intent).toBe("CONFIRMAR");
    expect((await port.extract(ask("não posso"))).intent).toBe("CANCELAR");
    expect((await port.extract(ask("cancelar"))).intent).toBe("CANCELAR");
  });

  it("extrai hora explícita como remarcação", async () => {
    const result = await port.extract(ask("pode ser às 16?"));
    expect(result.intent).toBe("REMARCAR");
    expect(result.time).toBe("16:00");
    expect(result.ambiguous).toBe(false);
  });

  it("extrai período quando não há hora exata", async () => {
    const result = await port.extract(ask("dá pra mudar pra de manhã?"));
    expect(result.intent).toBe("REMARCAR");
    expect(result.period).toBe("MANHA");
    expect(result.time).toBeNull();
  });

  it('"sim, mas às 16" é REMARCAR e não confirmação', async () => {
    const result = await port.extract(ask("sim, mas às 16"));
    expect(result.intent).toBe("REMARCAR");
    expect(result.time).toBe("16:00");
  });

  it("pedido sem horário sai ambíguo — o fluxo pergunta de volta", async () => {
    const result = await port.extract(ask("preciso remarcar"));
    expect(result.intent).toBe("REMARCAR");
    expect(result.ambiguous).toBe(true);
    expect(result.date).toBeNull();
    expect(result.time).toBeNull();
  });

  it("mensagem fora do assunto é OUTRO e ambígua (nunca supõe)", async () => {
    const result = await port.extract(ask("o doutor atende convênio?"));
    expect(result.intent).toBe("OUTRO");
    expect(result.ambiguous).toBe(true);
  });

  it("nunca inventa data — o stub não resolve 'quinta'", async () => {
    const result = await port.extract(ask("pode mudar pra quinta de manhã?"));
    expect(result.date).toBeNull();
    expect(result.period).toBe("MANHA");
  });

  it("é determinístico", async () => {
    const a = await port.extract(ask("pode ser às 16?"));
    const b = await port.extract(ask("pode ser às 16?"));
    expect(a).toEqual(b);
  });
});
