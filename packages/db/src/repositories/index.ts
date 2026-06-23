import type { AuditRepository, ProntuarioRepository } from "@repo/core";
import { PrismaProntuarioRepository } from "./prontuario.repository";
import { PrismaAuditRepository } from "./audit.repository";

export { PrismaProntuarioRepository } from "./prontuario.repository";
export { PrismaAuditRepository } from "./audit.repository";

export interface TenantRepositories {
  prontuario: ProntuarioRepository;
  audit: AuditRepository;
}

/** Repositórios Prisma escopados a um tenant, prontos para injetar no service. */
export function createTenantRepositories(tenantId: string): TenantRepositories {
  return {
    prontuario: new PrismaProntuarioRepository(tenantId),
    audit: new PrismaAuditRepository(tenantId),
  };
}
