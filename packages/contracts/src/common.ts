import { z } from "zod";

/**
 * Identificadores. Usamos cuid no banco (`@default(cuid())`), mas validamos
 * apenas como string não-vazia para não acoplar as fronteiras ao formato do id
 * (pode mudar para cuid2/uuid no futuro sem quebrar contratos).
 */
export const IdSchema = z.string().min(1, "id obrigatório");

/** O `tenantId` é a raiz do isolamento multi-tenant (referência a Clinic). */
export const TenantIdSchema = IdSchema;

export const EmailSchema = z.string().email().toLowerCase();

/** Paginação por cursor — padrão para todas as listagens. */
export const PaginationSchema = z.object({
  cursor: IdSchema.optional(),
  limit: z.number().int().min(1).max(100).default(20),
});
export type Pagination = z.infer<typeof PaginationSchema>;

/** Envelope de erro de domínio serializável nas fronteiras. */
export const DomainErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type DomainError = z.infer<typeof DomainErrorSchema>;
