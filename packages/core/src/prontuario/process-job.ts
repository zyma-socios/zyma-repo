/**
 * Etapa assíncrona do scribe (worker da fila): TRANSCREVENDO → ESTRUTURANDO →
 * AGUARDANDO_REVISAO. Camada de serviço agnóstica de HTTP/fila (CLAUDE.md
 * §5.3): quem monta as deps é o composition root do app — os repositories de
 * @repo/db já setam app.current_tenant (RLS) a partir do tenantId do payload
 * em cada query (CLAUDE.md §5.1), e o AuditLog das transições vem do service.
 */
import type { DraftState, JobPayload } from "@repo/contracts";
import { NotFoundError } from "../errors";
import type { ProntuarioRepository } from "./repository";
import type { ProntuarioService } from "./service";
import { assertTransition } from "./state-machine";

export interface ProcessJobDeps {
  /** Leitura do estado atual (idempotência) — o MESMO repo injetado no service. */
  repo: ProntuarioRepository;
  /** Transições + AuditLog ("draft.transitioned") vêm do service. */
  service: ProntuarioService;
}

export interface ProcessJobResult {
  draftId: string;
  skipped: boolean;
  state: DraftState;
}

/**
 * Idempotência (CLAUDE.md §5.6): o QStash entrega ao-menos-uma-vez. Draft já
 * em AGUARDANDO_REVISAO/APROVADO → skip sem efeito colateral. Draft em
 * ESTRUTURANDO é tentativa anterior que morreu DEPOIS de estruturar —
 * structureDraft persiste state + structured no MESMO updateDraft (invariante:
 * é o único escritor de ESTRUTURANDO) — então basta promover para revisão sem
 * re-chamar o LLM. Isolamento por tenant é do RLS: draft de outra clínica é
 * invisível e cai no NotFoundError (falha fechada).
 */
export async function processJob(
  payload: JobPayload,
  { repo, service }: ProcessJobDeps,
): Promise<ProcessJobResult> {
  const { draftId } = payload;

  const draft = await repo.getDraft(draftId);
  if (!draft) {
    throw new NotFoundError("ProntuarioDraft", draftId);
  }

  if (draft.state === "AGUARDANDO_REVISAO" || draft.state === "APROVADO") {
    return { draftId, skipped: true, state: draft.state };
  }

  if (draft.state !== "ESTRUTURANDO") {
    // Valida a transição ANTES de delegar: em GRAVANDO o service checaria o
    // transcript primeiro e mascararia a causa real com ASRError.
    assertTransition(draft.state, "ESTRUTURANDO");
    await service.structureDraft(draftId, payload.mode ? { mode: payload.mode } : {});
  }

  const updated = await service.submitForReview(draftId);
  return { draftId, skipped: false, state: updated.state };
}
