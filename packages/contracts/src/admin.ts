import { z } from "zod";
import { TenantIdSchema } from "./common";
import { SubscriptionStatusSchema } from "./billing";
import { ENTITLEMENT_KEYS } from "./entitlements";

/**
 * Contratos de fronteira do Zyma Admin (`apps/admin`).
 *
 * Só Zod, como o resto de `@repo/contracts` — nada de Prisma nem Next. Estes
 * schemas validam o INPUT das Server Actions do Admin na borda, antes de tocar
 * a camada de dados (`business-data-access.ts`). O `statusFilter` reusa o
 * `SubscriptionStatusSchema` já existente (billing) em vez de redeclarar o enum:
 * uma segunda lista de status divergiria da primeira no primeiro `git blame`.
 */

/* ── Lista de clientes (US2, Feature 4.1) ─────────────────────────────────── */

/**
 * Input de `listClients()`.
 *
 * - `page` — 1-based, default 1. Página fora da faixa não é erro aqui; a camada
 *   de dados clampa (URL montada na mão nunca deve dar 400 por paginação).
 * - `pageSize` — default 50, teto DURO de 200. Acima de 200 é recusado na borda
 *   (400) em vez de clampado: o único chamador real (a tela) fixa 50, então um
 *   valor > 200 só chega por engano de integração — e falhar alto é melhor do
 *   que devolver silenciosamente menos linhas do que o cliente pediu.
 * - `statusFilter` — filtra por status de assinatura; vazio/ausente = todas as
 *   clínicas (inclusive as sem assinatura, que só aparecem SEM filtro).
 */
export const ListClientsSchema = z.object({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(200).default(50),
  statusFilter: z.array(SubscriptionStatusSchema).optional(),
});
export type ListClientsInput = z.infer<typeof ListClientsSchema>;

/* ── Detalhe do cliente (US3, Feature 4.3) ────────────────────────────────── */

/**
 * Input de `getClientDetail()`.
 *
 * `tenantId` é validado como STRING NÃO-VAZIA (via `TenantIdSchema`), não como
 * cuid: `organization.id` é gerado pelo Better Auth (não é `@default(cuid())` no
 * schema), então uma checagem de cuid rejeitaria ids reais e quebraria o detalhe
 * de toda clínica. É a mesma política deliberada de `common.ts` — validar a
 * fronteira sem acoplar ao formato do id.
 */
export const GetClientDetailSchema = z.object({
  tenantId: TenantIdSchema,
});
export type GetClientDetailInput = z.infer<typeof GetClientDetailSchema>;

/* ── Exceção de entitlement por tenant (US5, Feature 5.1) ─────────────────── */

/**
 * Chave de capacidade, validada contra o catálogo (`ENTITLEMENT_KEYS`). Reusa a
 * ÚNICA fonte de verdade das chaves em vez de redeclarar a lista — uma segunda
 * cópia divergiria de `entitlements.ts` no primeiro `git blame`, exatamente o
 * problema que o catálogo veio matar.
 */
export const EntitlementKeySchema = z.enum(ENTITLEMENT_KEYS);

/**
 * Faixa de sanidade para o valor NUMÉRICO de um override. NÃO é regra de produto
 * por chave (o teto plausível de "consultas/mês" ≠ o de "centavos do adicional")
 * — isso o founder afina depois. É uma cerca grossa contra dedo-gordo/overflow e
 * contra número NEGATIVO, que não faz sentido para nenhuma chave (médicos,
 * secretárias, consultas, centavos: todos ≥ 0). Fora dela → 422 (faixa), não 400
 * (forma). O teto é generoso de propósito: R$ 100.000/mês em centavos ainda
 * cabe, então nenhum valor legítimo bate no limite; só absurdo/erro de digitação.
 */
export const ENTITLEMENT_OVERRIDE_MIN = 0;
export const ENTITLEMENT_OVERRIDE_MAX = 10_000_000;

/**
 * Valor de um override: inteiro | `"unlimited"` | `null` (herdar do plano).
 *
 * ⚠️ Difere de propósito do `EntitlementValueSchema` de `entitlements.ts`, que
 * tem `.min(0)`. Aqui o número NÃO tem piso — para que o negativo PASSE a forma
 * e seja recusado como 422 (faixa plausível) na action, separando "texto em
 * campo numérico" (400, Zod) de "número implausível" (422). O `.int()` fica na
 * forma: fração de médico/consulta é malformação, não implausibilidade → 400.
 *
 * A forma é uniforme para TODA chave (não amarra `"unlimited"` só a certas
 * chaves): espelha como `readEntitlements`/`decodeEntitlementValue` já tratam
 * qualquer chave, e preserva a latitude que o override existe para dar
 * (exceção comercial). Coerência fina por chave é refinamento futuro do founder.
 */
export const EntitlementOverrideValueSchema = z.union([
  z.number().int(),
  z.literal("unlimited"),
  z.null(),
]);
export type EntitlementOverrideValue = z.infer<typeof EntitlementOverrideValueSchema>;

/**
 * Input de `setEntitlementOverride()`.
 *
 * - `tenantId` — string não-vazia (mesma política de `GetClientDetailSchema`:
 *   id do Better Auth, não cuid).
 * - `key` — precisa estar no catálogo; chave desconhecida → 400.
 * - `value` — forma acima; faixa checada na action (422).
 * - `reason` — OBRIGATÓRIO. `.trim()` antes do `.min(1)`: motivo só com espaços
 *   vira "" e é recusado (400). Exceção sem motivo vira mistério comercial seis
 *   meses depois — por isso é campo, não opcional (US5, J2).
 */
export const SetEntitlementOverrideSchema = z.object({
  tenantId: TenantIdSchema,
  key: EntitlementKeySchema,
  value: EntitlementOverrideValueSchema,
  reason: z
    .string()
    .trim()
    .min(1, "Informe o motivo da exceção.")
    .max(500, "Motivo muito longo (máximo de 500 caracteres)."),
});
export type SetEntitlementOverrideInput = z.infer<typeof SetEntitlementOverrideSchema>;
