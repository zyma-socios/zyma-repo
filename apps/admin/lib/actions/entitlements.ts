"use server";

import {
  ENTITLEMENT_OVERRIDE_MAX,
  ENTITLEMENT_OVERRIDE_MIN,
  SetEntitlementOverrideSchema,
} from "@repo/contracts";
import { requireAdminContext } from "@/lib/admin-context";
import {
  EntitlementTenantNotFoundError,
  writeEntitlementOverride,
  type WrittenEntitlementOverride,
} from "@/lib/business-data-access";
import type { AdminActionResult } from "./clients";

/**
 * Server Action de escrita de exceção de entitlement (US5, Feature 5.1) — a
 * PRIMEIRA escrita comercial do Admin.
 *
 * A camada de ação é fina, no mesmo molde de `clients.ts`: `requireAdminContext()`
 * resolve a identidade (redireciona para /login sem sessão/2FA — 401-equivalente),
 * o Zod valida a FORMA na borda (400) e a gravação vai TODA por
 * `business-data-access.ts` (D5, atômica com a auditoria). Este arquivo NUNCA
 * importa `@repo/db` nem toca `prisma.` — o guard `check-admin-access.mjs` falha
 * o lint se tocar.
 *
 * ⚠️ `requireAdminContext()` fica FORA do try/catch: sinaliza ausência de sessão
 * com `redirect()`, uma exceção de controle do Next — engoli-la num catch
 * transformaria "sem sessão" em "erro interno".
 *
 * Separação dos erros que a SPEC distingue:
 *   - 400 (`validation`) — forma errada: motivo vazio, texto/fração em campo
 *     numérico, chave fora do catálogo. Recusado pelo Zod, antes de tocar o banco.
 *   - 422 (`unprocessable`) — forma certa, valor implausível: número negativo ou
 *     acima do teto de sanidade. Recusado aqui, antes de tocar o banco.
 *   - 404 (`not_found`) — clínica não existe (checada na transação).
 *   - 500 (`internal`) — falha inesperada (logada, sem stack para o client).
 */

export type SetEntitlementOverrideData = WrittenEntitlementOverride;

export async function setEntitlementOverride(
  input: unknown,
): Promise<AdminActionResult<SetEntitlementOverrideData>> {
  const ctx = await requireAdminContext();

  // 400 — forma. `.trim()` no schema já barra motivo só com espaços.
  const parsed = SetEntitlementOverrideSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Dados inválidos.",
    };
  }
  const { tenantId, key, value, reason } = parsed.data;

  // 422 — faixa. Só o valor NUMÉRICO tem faixa; "unlimited"/null passam direto.
  if (
    typeof value === "number" &&
    (value < ENTITLEMENT_OVERRIDE_MIN || value > ENTITLEMENT_OVERRIDE_MAX)
  ) {
    return {
      ok: false,
      code: "unprocessable",
      error: `Valor fora da faixa plausível (${ENTITLEMENT_OVERRIDE_MIN} a ${ENTITLEMENT_OVERRIDE_MAX}).`,
    };
  }

  try {
    const override = await writeEntitlementOverride({
      adminUserId: ctx.adminUserId,
      tenantId,
      key,
      value,
      reason,
    });
    return { ok: true, data: override };
  } catch (error) {
    // 404 — clínica inexistente/anonimizada (erro de negócio tipado da camada
    // de dados), distinto do 500 genérico.
    if (error instanceof EntitlementTenantNotFoundError) {
      return {
        ok: false,
        code: "not_found",
        error: "Este cliente não existe mais.",
      };
    }
    console.error("[admin] setEntitlementOverride falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível salvar a exceção agora. Tente de novo.",
    };
  }
}
