import {
  ApproveDraftSchema,
  CreateDraftSchema,
  type ApproveDraftInput,
  type CreateDraftInput,
  type DraftState,
  type LLMStructureRequest,
  type ProntuarioDraft,
  type ProntuarioEntry,
} from "@repo/contracts";
import type { ASRPort } from "../ports/asr";
import type { LLMPort } from "../ports/llm";
import type { StoragePort } from "../ports/storage";
import type { AuditRepository, ProntuarioRepository } from "./repository";
import { assertTransition } from "./state-machine";
import { ASRError, NotFoundError } from "../errors";

export interface ProntuarioServiceDeps {
  repo: ProntuarioRepository;
  audit: AuditRepository;
  asr: ASRPort;
  llm: LLMPort;
  /** Opcional: resolve a URL de download do áudio a partir do audioKey (S3). */
  storage?: StoragePort;
}

/**
 * Orquestra a máquina de estados do ProntuarioDraft consumindo os ports.
 * Cada transição é validada (state-machine) e registrada no AuditLog. É o
 * ponto que o worker do JV consome para levar áudio → rascunho → revisão.
 *
 * As dependências (repo/audit) já vêm escopadas a um tenant — o service não
 * conhece multi-tenancy; o isolamento é garantido pelo RLS na camada @repo/db.
 */
export class ProntuarioService {
  constructor(private readonly deps: ProntuarioServiceDeps) {}

  /** Cria o rascunho (estado inicial GRAVANDO). */
  async createDraft(input: CreateDraftInput): Promise<ProntuarioDraft> {
    const data = CreateDraftSchema.parse(input);
    const draft = await this.deps.repo.createDraft(data);
    await this.deps.audit.record({
      action: "draft.created",
      metadata: { draftId: draft.id, appointmentId: draft.appointmentId },
    });
    return draft;
  }

  /** GRAVANDO → TRANSCREVENDO: transcreve o áudio (ASRPort) e salva o texto. */
  async transcribeDraft(
    draftId: string,
    options: { audioUrl?: string } = {},
  ): Promise<ProntuarioDraft> {
    const draft = await this.requireDraft(draftId);
    assertTransition(draft.state, "TRANSCREVENDO");

    const audioUrl = await this.resolveAudioUrl(draft, options.audioUrl);
    const { transcript } = await this.deps.asr.transcribe({ audioUrl, language: "pt-BR" });

    return this.transition(draft, "TRANSCREVENDO", { transcript });
  }

  /** TRANSCREVENDO → ESTRUTURANDO: estrutura a transcrição (LLMPort). */
  async structureDraft(
    draftId: string,
    options: { mode?: LLMStructureRequest["mode"] } = {},
  ): Promise<ProntuarioDraft> {
    const draft = await this.requireDraft(draftId);
    if (!draft.transcript) {
      throw new ASRError("Rascunho sem transcrição para estruturar.");
    }
    assertTransition(draft.state, "ESTRUTURANDO");

    const structured = await this.deps.llm.structure({
      transcript: draft.transcript,
      ...(options.mode ? { mode: options.mode } : {}),
    });
    return this.transition(draft, "ESTRUTURANDO", { structured });
  }

  /** ESTRUTURANDO → AGUARDANDO_REVISAO: pronto para o médico revisar. */
  async submitForReview(draftId: string): Promise<ProntuarioDraft> {
    const draft = await this.requireDraft(draftId);
    return this.transition(draft, "AGUARDANDO_REVISAO");
  }

  /**
   * Pipeline do worker: transcreve → estrutura → aguarda revisão.
   * Conveniência para o JV: uma chamada leva GRAVANDO até AGUARDANDO_REVISAO.
   */
  async processDraft(draftId: string, options: { audioUrl?: string } = {}): Promise<ProntuarioDraft> {
    await this.transcribeDraft(draftId, options);
    await this.structureDraft(draftId);
    return this.submitForReview(draftId);
  }

  /**
   * AGUARDANDO_REVISAO → APROVADO (ação humana do médico).
   * Gera o ProntuarioEntry imutável. Só este passo cria o registro final.
   */
  async approveDraft(
    input: ApproveDraftInput,
    options: { userId?: string } = {},
  ): Promise<{ draft: ProntuarioDraft; entry: ProntuarioEntry }> {
    const { draftId, content } = ApproveDraftSchema.parse(input);
    const draft = await this.requireDraft(draftId);
    assertTransition(draft.state, "APROVADO");

    const approved = await this.transition(draft, "APROVADO", undefined, options.userId);
    const entry = await this.deps.repo.createEntry({ draftId, content });
    await this.deps.audit.record({
      action: "entry.created",
      userId: options.userId,
      metadata: { draftId, entryId: entry.id },
    });
    return { draft: approved, entry };
  }

  /* --------------------------------- internals -------------------------------- */

  private async requireDraft(draftId: string): Promise<ProntuarioDraft> {
    const draft = await this.deps.repo.getDraft(draftId);
    if (!draft) throw new NotFoundError("ProntuarioDraft", draftId);
    return draft;
  }

  private async transition(
    draft: ProntuarioDraft,
    to: DraftState,
    extra?: Partial<{ transcript: string; structured: ProntuarioDraft["structured"]; audioKey: string }>,
    userId?: string,
  ): Promise<ProntuarioDraft> {
    assertTransition(draft.state, to);
    const updated = await this.deps.repo.updateDraft(draft.id, {
      state: to,
      ...(extra?.transcript !== undefined ? { transcript: extra.transcript } : {}),
      ...(extra?.structured != null ? { structured: extra.structured } : {}),
      ...(extra?.audioKey !== undefined ? { audioKey: extra.audioKey } : {}),
    });
    await this.deps.audit.record({
      action: "draft.transitioned",
      userId,
      metadata: { draftId: draft.id, from: draft.state, to },
    });
    return updated;
  }

  private async resolveAudioUrl(draft: ProntuarioDraft, explicitUrl?: string): Promise<string> {
    if (explicitUrl) return explicitUrl;
    if (draft.audioKey && this.deps.storage) {
      const { url } = await this.deps.storage.getDownloadUrl(draft.audioKey);
      return url;
    }
    throw new ASRError("Sem áudio para transcrever (audioKey/audioUrl ausentes).");
  }
}
