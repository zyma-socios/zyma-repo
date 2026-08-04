import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/csp-report/route";
import { CSP_REPORT_MAX_BYTES } from "@/lib/csp-report";
import { log } from "@/lib/observability";

/**
 * Teste do ENDPOINT (não só da lógica pura): recusa corpo grande, descarta
 * extensão sem logar, e deduplica repetição. Espiona `log.csp.info` porque a
 * garantia é "loga uma vez / não loga", não só o status.
 *
 * Cada teste usa uma ORIGEM única na blocked-uri: o deduper é um singleton do
 * módulo da rota, então origens distintas evitam contaminação entre casos.
 */
function post(body: unknown, ip = "1.2.3.4") {
  return POST(
    new Request("https://x/api/csp-report", {
      method: "POST",
      headers: { "content-type": "application/csp-report", "x-forwarded-for": ip },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

function report(blockedUri: string, sourceFile = "https://app/agenda") {
  return {
    "csp-report": {
      "effective-directive": "script-src",
      "blocked-uri": blockedUri,
      "source-file": sourceFile,
    },
  };
}

let spy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  spy = vi.spyOn(log.csp, "info").mockImplementation(() => {});
});
afterEach(() => spy.mockRestore());

describe("POST /api/csp-report", () => {
  it("recusa corpo grande com 413, sem parsear", async () => {
    const grande = "x".repeat(CSP_REPORT_MAX_BYTES + 1);
    const res = await post(grande);
    expect(res.status).toBe(413);
    expect(spy).not.toHaveBeenCalled();
  });

  it("400 para JSON inválido", async () => {
    const res = await post("{ not json");
    expect(res.status).toBe(400);
  });

  it("descarta ruído de extensão (204) e NÃO loga", async () => {
    const res = await post(report("chrome-extension://abc/inject.js"));
    expect(res.status).toBe(204);
    expect(spy).not.toHaveBeenCalled();
  });

  it("204 e não loga para corpo sem csp-report", async () => {
    const res = await post({ foo: "bar" });
    expect(res.status).toBe(204);
    expect(spy).not.toHaveBeenCalled();
  });

  it("loga violação legítima UMA vez e dedupe a repetição", async () => {
    const origem = "https://uniq-legit-1.example.com/a.js";
    expect((await post(report(origem))).status).toBe(204);
    expect((await post(report(origem + "?v=2"))).status).toBe(204); // mesma origem
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(
      "violação de csp (report-only)",
      expect.objectContaining({ directive: "script-src" }),
    );
  });
});
