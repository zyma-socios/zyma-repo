import type {
  DraftState,
  ProntuarioDraft,
  ProntuarioEntry,
  RecordAuditInput,
  StructuredProntuario,
} from "@repo/contracts";

/**
 * Repositório de prontuário — fronteira de persistência do domínio.
 * Implementado em @repo/db (Prisma + RLS). Cada instância já é escopada a um
 * tenant (o `tenantId` é injetado na construção do repositório), então o
 * service não precisa conhecer multi-tenancy.
 */
export interface ProntuarioRepository {
  createDraft(input: {
    appointmentId: string;
    audioKey?: string;
    templateId?: string;
  }): Promise<ProntuarioDraft>;
  getDraft(draftId: string): Promise<ProntuarioDraft | null>;
  getDraftByAppointment(appointmentId: string): Promise<ProntuarioDraft | null>;
  updateDraft(
    draftId: string,
    data: Partial<{
      state: DraftState;
      /** null = áudio descartado (efêmero pós-ASR). */
      audioKey: string | null;
      transcript: string;
      structured: StructuredProntuario;
      templateId: string;
      editedFields: string[];
      errorMessage: string | null;
    }>,
  ): Promise<ProntuarioDraft>;
  /** Cria o ProntuarioEntry imutável a partir do rascunho aprovado. */
  createEntry(input: {
    draftId: string;
    content: StructuredProntuario;
    contentHash?: string;
    approvedBy?: string;
  }): Promise<ProntuarioEntry>;
}

/** Trilha de auditoria (LGPD). Também escopada por tenant na implementação. */
export interface AuditRepository {
  record(input: RecordAuditInput): Promise<void>;
}
