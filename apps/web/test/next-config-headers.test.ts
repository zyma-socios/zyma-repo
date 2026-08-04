import { describe, it, expect } from "vitest";
import { securityHeaders, buildContentSecurityPolicy } from "../next.config";

/**
 * Regressão do B39 — o `apps/web` não emitia NENHUM security header. Este teste
 * trava o CONTRATO dos headers (não sobe servidor: o Next só lê o `export
 * default`, mas os montadores são exportados de propósito para caírem aqui).
 * A prova de que a Vercel/Next REALMENTE emite os headers é a evidência de
 * browser do PR; aqui garantimos que ninguém apaga uma diretiva sem quebrar CI.
 */

function headerValue(key: string): string | undefined {
  return securityHeaders.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value;
}

describe("B39 · Camada 1 — headers estáticos (enforced)", () => {
  it("HSTS com 2 anos, includeSubDomains e preload", () => {
    expect(headerValue("Strict-Transport-Security")).toBe(
      "max-age=63072000; includeSubDomains; preload",
    );
  });

  it("nosniff, anti-frame e referrer conservador", () => {
    expect(headerValue("X-Content-Type-Options")).toBe("nosniff");
    expect(headerValue("X-Frame-Options")).toBe("DENY");
    expect(headerValue("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  });

  it("Permissions-Policy libera só o microfone (scribe) e desliga o resto", () => {
    const pp = headerValue("Permissions-Policy") ?? "";
    // O scribe grava por getUserMedia({audio:true}) — microfone precisa de self.
    expect(pp).toContain("microphone=(self)");
    // Foto do acervo é <input type=file>, não getUserMedia — câmera fechada.
    expect(pp).toContain("camera=()");
    expect(pp).toContain("geolocation=()");
    expect(pp).toContain("payment=()");
  });
});

describe("B39 · Camada 2 — CSP (report-only)", () => {
  const csp = buildContentSecurityPolicy();

  it("tranca a base: default-src self, sem object, sem enquadramento", () => {
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
  });

  it("connect-src cobre S3 (upload/GET presignado) e o ingest do Sentry", () => {
    const connect = csp.split(";").find((d) => d.trim().startsWith("connect-src")) ?? "";
    expect(connect).toContain("'self'");
    expect(connect).toContain("s3.amazonaws.com");
    expect(connect).toContain("ingest");
  });

  it("img/frame/media cobrem o acervo servido por signed URL do S3", () => {
    const dir = (name: string) =>
      csp.split(";").find((d) => d.trim().startsWith(name)) ?? "";
    expect(dir("img-src")).toContain("data:"); // QR em dataURL
    expect(dir("img-src")).toContain("blob:"); // previews createObjectURL
    expect(dir("img-src")).toContain("s3.amazonaws.com");
    expect(dir("media-src")).toContain("s3.amazonaws.com");
    expect(dir("frame-src")).toContain("s3.amazonaws.com"); // PDF em <iframe>
  });

  it("fontes são auto-hospedadas (next/font) — nada de gstatic", () => {
    const font = csp.split(";").find((d) => d.trim().startsWith("font-src")) ?? "";
    expect(font).toContain("'self'");
    expect(font).not.toContain("gstatic");
  });

  it("report-uri aponta para o endpoint de coleta (follow-up do B39)", () => {
    const report = csp.split(";").find((d) => d.trim().startsWith("report-uri")) ?? "";
    expect(report.trim()).toBe("report-uri /api/csp-report");
  });
});
