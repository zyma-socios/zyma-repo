import { describe, expect, it } from "vitest";
import {
  CspReportDeduper,
  blockedOrigin,
  dedupeKey,
  isExtensionNoise,
  parseCspReport,
} from "@/lib/csp-report";

/** Um corpo `application/csp-report` como o navegador manda. */
function reportBody(over: Record<string, unknown> = {}) {
  return {
    "csp-report": {
      "document-uri": "https://dashboard.zymaclinic.com.br/agenda",
      "violated-directive": "script-src",
      "effective-directive": "script-src",
      "blocked-uri": "https://evil.example.com/x.js",
      "source-file": "https://dashboard.zymaclinic.com.br/agenda",
      ...over,
    },
  };
}

describe("csp-report — parsing", () => {
  it("extrai diretiva e blocked-uri do formato csp-report", () => {
    const r = parseCspReport(reportBody());
    expect(r?.violation).toEqual({
      directive: "script-src",
      blockedUri: "https://evil.example.com/x.js",
    });
  });

  it("usa effective-directive, caindo em violated-directive", () => {
    const semEffective = parseCspReport(reportBody({ "effective-directive": undefined }));
    expect(semEffective?.violation.directive).toBe("script-src");
  });

  it("devolve null para corpo sem csp-report ou sem diretiva", () => {
    expect(parseCspReport({})).toBeNull();
    expect(parseCspReport(null)).toBeNull();
    expect(parseCspReport("nope")).toBeNull();
    expect(parseCspReport({ "csp-report": { "blocked-uri": "x" } })).toBeNull();
  });
});

describe("csp-report — ruído de extensão", () => {
  it("descarta violação com blocked-uri de extensão", () => {
    for (const scheme of [
      "chrome-extension://abc/inject.js",
      "moz-extension://abc/inject.js",
      "safari-web-extension://abc/x.js",
      "about:blank",
    ]) {
      const r = parseCspReport(reportBody({ "blocked-uri": scheme }))!;
      expect(isExtensionNoise(r.violation, r.sourceFile)).toBe(true);
    }
  });

  it("descarta quando o source-file é de extensão (blocked-uri limpo)", () => {
    const r = parseCspReport(
      reportBody({ "blocked-uri": "inline", "source-file": "chrome-extension://abc/c.js" }),
    )!;
    expect(isExtensionNoise(r.violation, r.sourceFile)).toBe(true);
  });

  it("NÃO descarta violação legítima do próprio app", () => {
    const r = parseCspReport(reportBody())!;
    expect(isExtensionNoise(r.violation, r.sourceFile)).toBe(false);
  });
});

describe("csp-report — dedupe", () => {
  it("chave usa diretiva + ORIGEM (ignora path/query)", () => {
    const a = dedupeKey({ directive: "img-src", blockedUri: "https://x.com/a?b=1" });
    const b = dedupeKey({ directive: "img-src", blockedUri: "https://x.com/c?d=2" });
    expect(a).toBe(b);
    expect(a).toBe("img-src|https://x.com");
  });

  it("keyword do CSP (inline/eval) fica intacta na origem", () => {
    expect(blockedOrigin("inline")).toBe("inline");
    expect(blockedOrigin("eval")).toBe("eval");
    expect(blockedOrigin("")).toBe("");
  });

  it("loga a primeira ocorrência e cala as repetições dentro da janela", () => {
    const d = new CspReportDeduper(1000, 100);
    const key = "script-src|https://evil.example.com";
    expect(d.shouldLog(key, 0)).toBe(true); // 1ª vez
    expect(d.shouldLog(key, 100)).toBe(false); // repetição na janela
    expect(d.shouldLog(key, 500)).toBe(false);
    expect(d.shouldLog(key, 1200)).toBe(true); // janela expirou → loga de novo
  });

  it("chaves diferentes não se deduplicam entre si", () => {
    const d = new CspReportDeduper();
    expect(d.shouldLog("a", 0)).toBe(true);
    expect(d.shouldLog("b", 0)).toBe(true);
  });
});
