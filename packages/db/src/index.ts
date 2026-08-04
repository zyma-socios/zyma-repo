/**
 * @repo/db — Prisma client + schema + isolamento multi-tenant (RLS).
 *
 * Regra de ouro: para dados de domínio use SEMPRE `forTenant(tenantId)` ou os
 * repositórios escopados (`createTenantRepositories`). O `prisma` base só para
 * a camada de auth (Better Auth) e tarefas de sistema.
 */
export { prisma } from "./client";
export { forTenant, withTenant, withFeedToken, withShareToken, type TenantPrismaClient } from "./tenant";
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
