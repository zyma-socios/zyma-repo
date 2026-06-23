import { Prisma } from "@prisma/client";
import { RecordAuditSchema, type RecordAuditInput } from "@repo/contracts";
import type { AuditRepository } from "@repo/core";
import { forTenant, type TenantPrismaClient } from "../tenant";

/** Implementação Prisma do AuditRepository, escopada a um tenant (RLS). */
export class PrismaAuditRepository implements AuditRepository {
  private readonly db: TenantPrismaClient;

  constructor(private readonly tenantId: string) {
    this.db = forTenant(tenantId);
  }

  async record(input: RecordAuditInput): Promise<void> {
    const data = RecordAuditSchema.parse(input);
    await this.db.auditLog.create({
      data: {
        tenantId: this.tenantId,
        action: data.action,
        ...(data.userId ? { userId: data.userId } : {}),
        ...(data.metadata
          ? { metadata: data.metadata as unknown as Prisma.InputJsonValue }
          : {}),
      },
    });
  }
}
