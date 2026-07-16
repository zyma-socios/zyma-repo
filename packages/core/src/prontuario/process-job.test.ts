import { describe, expect, it } from "vitest";
import type {
  JobPayload,
  LLMStructureRequest,
  LLMStructureResult,
  ProntuarioDraft,
  RecordAuditInput,
} from "@repo/contracts";
import { JobPayloadSchema } from "@repo/contracts";
import { ASRError, InvalidTransitionError, NotFoundError } from "../errors";
import type { ASRPort } from "../ports/asr";
import type { LLMPort } from "../ports/llm";
import { StubLLMAdapter } from "../adapters/stub-llm";
import type { AuditRepository, ProntuarioRepository } from "./repository";
import { ProntuarioService } from "./service";
import { processJob } from "./process-job";

function makeDraft(overrides: Partial<ProntuarioDraft> = {}): ProntuarioDraft {
  return {
    id: "draft-1",
    tenantId: "tenant-1",
    appointmentId: "appt-1",
    state: "TRANSCREVENDO",
    audioKey: null,
    transcript: "Médico: bom dia. Paciente: estou com dor de cabeça há cinco dias.",
    structured: null,
    createdAt: new Date("2026-07-13T10:00:00Z"),
    updatedAt: new Date("2026-07-13T10:00:00Z"),
    ...overrides,
  };
}

/** Repo in-memory: só os métodos que o worker exercita fazem algo. */
function makeFakeRepo(seed: ProntuarioDraft[]): ProntuarioRepository {
  const rows = new Map(seed.map((draft) => [draft.id, { ...draft }]));
  return {
    async createDraft() {
      throw new Error("createDraft não é usado pelo worker");
    },
    async getDraft(draftId) {
      const row = rows.get(draftId);
      return row ? { ...row } : null;
    },
    async getDraftByAppointment() {
      throw new Error("getDraftByAppointment não é usado pelo worker");
    },
    async updateDraft(draftId, data) {
      const row = rows.get(draftId);
      if (!row) throw new Error(`updateDraft: draft inexistente ${draftId}`);
      const updated = { ...row, ...data, updatedAt: new Date() };
      rows.set(draftId, updated);
      return { ...updated };
    },
    async createEntry() {
      throw new Error("createEntry não é usado pelo worker");
    },
  };
}

function makeFakeAudit(): { audit: AuditRepository; records: RecordAuditInput[] } {
  const records: RecordAuditInput[] = [];
  return {
    audit: {
      async record(input) {
        records.push(input);
      },
    },
    records,
  };
}

/** LLM que captura o request e delega ao stub determinístico. */
function makeCapturingLLM(): { llm: LLMPort; requests: LLMStructureRequest[] } {
  const stub = new StubLLMAdapter();
  const requests: LLMStructureRequest[] = [];
  return {
    llm: {
      async structure(request): Promise<LLMStructureResult> {
        requests.push(request);
        return stub.structure();
      },
    },
    requests,
  };
}

/** O worker de estruturação nunca transcreve (streaming na captação). */
const neverASR: ASRPort = {
  async transcribe() {
    throw new ASRError("worker de estruturação não transcreve");
  },
};

function makeHarness(seed: ProntuarioDraft[]) {
  const repo = makeFakeRepo(seed);
  const { audit, records } = makeFakeAudit();
  const { llm, requests } = makeCapturingLLM();
  const service = new ProntuarioService({ repo, audit, asr: neverASR, llm });
  return { repo, deps: { repo, service }, auditRecords: records, llmRequests: requests };
}

const payload: JobPayload = { draftId: "draft-1", tenantId: "tenant-1" };

describe("processJob (worker de estruturação)", () => {
  it("estrutura um draft TRANSCREVENDO e o leva a AGUARDANDO_REVISAO", async () => {
    const h = makeHarness([makeDraft()]);
    const result = await processJob(payload, h.deps);
    expect(result).toEqual({
      draftId: "draft-1",
      skipped: false,
      state: "AGUARDANDO_REVISAO",
    });
    const draft = await h.repo.getDraft("draft-1");
    expect(draft?.state).toBe("AGUARDANDO_REVISAO");
    expect(draft?.structured).not.toBeNull();
    expect(h.llmRequests).toHaveLength(1);
  });

  it("audita as duas transições via service (draft.transitioned)", async () => {
    const h = makeHarness([makeDraft()]);
    await processJob(payload, h.deps);
    const transitions = h.auditRecords
      .filter((r) => r.action === "draft.transitioned")
      .map((r) => r.metadata);
    expect(transitions).toEqual([
      { draftId: "draft-1", from: "TRANSCREVENDO", to: "ESTRUTURANDO" },
      { draftId: "draft-1", from: "ESTRUTURANDO", to: "AGUARDANDO_REVISAO" },
    ]);
  });

  it("reentrega com draft AGUARDANDO_REVISAO é no-op (idempotência §5.6)", async () => {
    const h = makeHarness([makeDraft({ state: "AGUARDANDO_REVISAO" })]);
    const result = await processJob(payload, h.deps);
    expect(result).toEqual({
      draftId: "draft-1",
      skipped: true,
      state: "AGUARDANDO_REVISAO",
    });
    expect(h.llmRequests).toHaveLength(0);
    expect(h.auditRecords).toHaveLength(0);
  });

  it("reentrega com draft APROVADO é no-op", async () => {
    const h = makeHarness([makeDraft({ state: "APROVADO" })]);
    const result = await processJob(payload, h.deps);
    expect(result.skipped).toBe(true);
    expect(result.state).toBe("APROVADO");
    expect(h.llmRequests).toHaveLength(0);
  });

  it("recupera draft ESTRUTURANDO (tentativa que morreu): promove sem re-chamar o LLM", async () => {
    const structured = await new StubLLMAdapter().structure();
    const h = makeHarness([makeDraft({ state: "ESTRUTURANDO", structured })]);
    const result = await processJob(payload, h.deps);
    expect(result).toEqual({
      draftId: "draft-1",
      skipped: false,
      state: "AGUARDANDO_REVISAO",
    });
    expect(h.llmRequests).toHaveLength(0);
  });

  it("draft GRAVANDO (transcript não fechou) → InvalidTransitionError, não ASRError", async () => {
    const h = makeHarness([makeDraft({ state: "GRAVANDO", transcript: null })]);
    await expect(processJob(payload, h.deps)).rejects.toBeInstanceOf(InvalidTransitionError);
  });

  it("TRANSCREVENDO sem transcript → ASRError", async () => {
    const h = makeHarness([makeDraft({ transcript: null })]);
    await expect(processJob(payload, h.deps)).rejects.toBeInstanceOf(ASRError);
  });

  it("draft inexistente (ou de outro tenant, invisível sob RLS) → NotFoundError", async () => {
    const h = makeHarness([]);
    await expect(processJob(payload, h.deps)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("mode DITADO do payload chega ao LLMPort", async () => {
    const h = makeHarness([makeDraft()]);
    await processJob({ ...payload, mode: "DITADO" }, h.deps);
    expect(h.llmRequests[0]?.mode).toBe("DITADO");
  });

  it("sem mode no payload → request sem mode (diálogo padrão)", async () => {
    const h = makeHarness([makeDraft()]);
    await processJob(payload, h.deps);
    expect(h.llmRequests[0]?.mode).toBeUndefined();
  });
});

describe("JobPayloadSchema (Zod na fronteira)", () => {
  it("aceita payload mínimo e com mode válido", () => {
    expect(JobPayloadSchema.parse({ draftId: "d", tenantId: "t" }).mode).toBeUndefined();
    expect(
      JobPayloadSchema.parse({ draftId: "d", tenantId: "t", mode: "AMBIENTE" }).mode,
    ).toBe("AMBIENTE");
  });

  it("rejeita draftId vazio e mode desconhecido (MANUAL nunca enfileira)", () => {
    expect(() => JobPayloadSchema.parse({ draftId: "", tenantId: "t" })).toThrow();
    expect(() =>
      JobPayloadSchema.parse({ draftId: "d", tenantId: "t", mode: "MANUAL" }),
    ).toThrow();
  });
});
