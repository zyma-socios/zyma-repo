import { describe, expect, it } from "vitest";
import { canHardDeletePatient, type PatientLinkCounts } from "./patient";

const ZERO: PatientLinkCounts = {
  appointments: 0,
  consultationSessions: 0,
  documents: 0,
  shareLinks: 0,
  consents: 0,
  financeTransactions: 0,
  whatsAppThreads: 0,
  exportJobs: 0,
  importedRecords: 0,
};

describe("canHardDeletePatient — excluir só quando nada está vinculado (B24)", () => {
  it("paciente sem NENHUM vínculo → pode excluir", () => {
    expect(canHardDeletePatient(ZERO)).toBe(true);
  });

  it("qualquer vínculo veta o hard delete (só arquivar)", () => {
    const campos: (keyof PatientLinkCounts)[] = [
      "appointments",
      "consultationSessions",
      "documents",
      "shareLinks",
      "consents",
      "financeTransactions",
      "whatsAppThreads",
      "exportJobs",
      "importedRecords",
    ];
    for (const campo of campos) {
      expect(canHardDeletePatient({ ...ZERO, [campo]: 1 })).toBe(false);
    }
  });

  it("uma consulta agendada já basta para vetar", () => {
    expect(canHardDeletePatient({ ...ZERO, appointments: 1 })).toBe(false);
  });
});
