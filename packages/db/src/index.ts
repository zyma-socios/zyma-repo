/**
 * @repo/db — Prisma client + schema + isolamento multi-tenant (RLS).
 *
 * Regra de ouro: para dados de domínio use SEMPRE `forTenant(tenantId)` ou os
 * repositórios escopados (`createTenantRepositories`). O `prisma` base só para
 * a camada de auth (Better Auth) e tarefas de sistema.
 */
export { prisma } from "./client";
export { forTenant, withTenant, withFeedToken, withShareToken, type TenantPrismaClient } from "./tenant";
// Normalização da busca (D58): a chave gravada e o termo do usuário precisam
// passar pela MESMA régua, e quem compara os dois é o `apps/admin`.
export {
  buildSearchKey,
  normalizeText,
  onlyDigits,
  searchTermVariants,
  type OrganizationSearchParts,
} from "./search-key";
export * from "./repositories/index";

// Tipos e enums do Prisma reexportados para consumidores (web, worker).
export {
  Prisma,
  PrismaClient,
  AppointmentStatus,
  DraftState,
  SubscriptionStatus,
} from "@prisma/client";
export type {
  Subscription,
  StripeEvent,
  Patient,
  PatientStage,
  Appointment,
  ProntuarioDraft as ProntuarioDraftRow,
  ProntuarioEntry as ProntuarioEntryRow,
  AuditLog,
  Consent,
  user as User,
  session as Session,
  account as Account,
  organization as Organization,
  member as Member,
  invitation as Invitation,
} from "@prisma/client";
