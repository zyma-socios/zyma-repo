import { Prisma } from "@prisma/client";
import type {
  DraftState,
  ProntuarioDraft,
  ProntuarioEntry,
  StructuredProntuario,
} from "@repo/contracts";
import type { ProntuarioRepository } from "@repo/core";
import { forTenant, type TenantPrismaClient } from "../tenant";

type DraftRow = {
  id: string;
  tenantId: string;
  appointmentId: string;
  state: DraftState;
  audioKey: string | null;
  transcript: string | null;
  structured: Prisma.JsonValue | null;
  createdAt: Date;
  updatedAt: Date;
};

type EntryRow = {
  id: string;
  tenantId: string;
  draftId: string;
  content: Prisma.JsonValue;
  signedAt: Date;
};

function toDraft(row: DraftRow): ProntuarioDraft {
  return {
    id: row.id,
    tenantId: row.tenantId,
    appointmentId: row.appointmentId,
    state: row.state,
    audioKey: row.audioKey,
    transcript: row.transcript,
    structured: (row.structured as unknown as StructuredProntuario | null) ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toEntry(row: EntryRow): ProntuarioEntry {
  return {
    id: row.id,
    tenantId: row.tenantId,
    draftId: row.draftId,
    content: row.content as unknown as StructuredProntuario,
    signedAt: row.signedAt,
  };
}

/**
 * Implementação Prisma do ProntuarioRepository, escopada a um tenant. O cliente
 * `forTenant(tenantId)` seta `app.current_tenant` em cada query (RLS), e o
 * `tenantId` também vai na coluna em cada insert (satisfaz o WITH CHECK).
 */
export class PrismaProntuarioRepository implements ProntuarioRepository {
  private readonly db: TenantPrismaClient;

  constructor(private readonly tenantId: string) {
    this.db = forTenant(tenantId);
  }

  async createDraft(input: {
    appointmentId: string;
    audioKey?: string;
    templateId?: string;
  }): Promise<ProntuarioDraft> {
    const row = await this.db.prontuarioDraft.create({
      data: {
        tenantId: this.tenantId,
        appointmentId: input.appointmentId,
        ...(input.audioKey ? { audioKey: input.audioKey } : {}),
        ...(input.templateId ? { templateId: input.templateId } : {}),
      },
    });
    return toDraft(row);
  }

  async getDraft(draftId: string): Promise<ProntuarioDraft | null> {
    const row = await this.db.prontuarioDraft.findUnique({ where: { id: draftId } });
    return row ? toDraft(row) : null;
  }

  async getDraftByAppointment(appointmentId: string): Promise<ProntuarioDraft | null> {
    const row = await this.db.prontuarioDraft.findUnique({ where: { appointmentId } });
    return row ? toDraft(row) : null;
  }

  async updateDraft(
    draftId: string,
    data: Partial<{
      state: DraftState;
      audioKey: string | null;
      transcript: string;
      structured: StructuredProntuario;
      templateId: string;
      editedFields: string[];
      errorMessage: string | null;
    }>,
  ): Promise<ProntuarioDraft> {
    const row = await this.db.prontuarioDraft.update({
      where: { id: draftId },
      data: {
        ...(data.state ? { state: data.state } : {}),
        ...(data.audioKey !== undefined ? { audioKey: data.audioKey } : {}),
        ...(data.transcript !== undefined ? { transcript: data.transcript } : {}),
        ...(data.structured !== undefined
          ? { structured: data.structured as unknown as Prisma.InputJsonValue }
          : {}),
        ...(data.templateId !== undefined ? { templateId: data.templateId } : {}),
        ...(data.editedFields !== undefined
          ? { editedFields: data.editedFields as unknown as Prisma.InputJsonValue }
          : {}),
        ...(data.errorMessage !== undefined ? { errorMessage: data.errorMessage } : {}),
      },
    });
    return toDraft(row);
  }

  async createEntry(input: {
    draftId: string;
    content: StructuredProntuario;
    contentHash?: string;
    approvedBy?: string;
  }): Promise<ProntuarioEntry> {
    const row = await this.db.prontuarioEntry.create({
      data: {
        tenantId: this.tenantId,
        draftId: input.draftId,
        content: input.content as unknown as Prisma.InputJsonValue,
        ...(input.contentHash ? { contentHash: input.contentHash } : {}),
        ...(input.approvedBy ? { approvedBy: input.approvedBy } : {}),
      },
    });
    return toEntry(row);
  }
}
