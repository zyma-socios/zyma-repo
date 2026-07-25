import { z } from "zod";
import { TenantIdSchema } from "./common";
import { SubscriptionStatusSchema } from "./billing";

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
