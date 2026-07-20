import "server-only";
import type { SignaturePort } from "@repo/core";
import { BrySignatureAdapter, MockSignatureAdapter } from "@repo/core/adapters";

/**
 * Composição do SignaturePort (Épico 5, padrão de scribe-services.ts):
 * SIGNATURE_ADAPTER=bry usa a Integra BRy (exige BRY_CLIENT_ID/SECRET;
 * BRY_ENV=hom|prod); qualquer outro valor (ou ausência) usa o mock — que
 * assina com tarja "SEM VALIDADE" e mantém o fluxo 100% funcional em dev.
 * Produção com adapter=bry sem credenciais é ERRO, nunca fallback silencioso.
 */

const isProd = process.env.NODE_ENV === "production";

export const signatureProviders = {
  bry:
    process.env.SIGNATURE_ADAPTER === "bry" &&
    !!process.env.BRY_CLIENT_ID &&
    !!process.env.BRY_CLIENT_SECRET,
};

export function buildSignature(): SignaturePort {
  if (process.env.SIGNATURE_ADAPTER === "bry") {
    if (!process.env.BRY_CLIENT_ID || !process.env.BRY_CLIENT_SECRET) {
      throw new Error(
        "SIGNATURE_ADAPTER=bry sem BRY_CLIENT_ID/BRY_CLIENT_SECRET configurados.",
      );
    }
    return new BrySignatureAdapter({
      clientId: process.env.BRY_CLIENT_ID,
      clientSecret: process.env.BRY_CLIENT_SECRET,
      env: process.env.BRY_ENV === "prod" ? "prod" : "hom",
    });
  }
  if (isProd && process.env.SIGNATURE_ADAPTER !== "mock") {
    // Produção deve ESCOLHER explicitamente (mock nunca é default silencioso lá).
    throw new Error(
      "Assinatura digital sem adapter configurado em produção (SIGNATURE_ADAPTER=bry|mock).",
    );
  }
  return new MockSignatureAdapter();
}

/** Vida útil da sessão "modo plantão" (segundos) — 8h de plantão típico. */
export const SIGNATURE_SESSION_LIFETIME_SEC = 8 * 3600;
