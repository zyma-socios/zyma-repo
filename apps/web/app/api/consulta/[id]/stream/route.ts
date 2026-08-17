import type { NextRequest } from "next/server";
import { withTenant } from "@repo/db";
import { CLINICAL_ACCESS_METADATA_ONLY, readDraft } from "@/lib/clinical-access";
import { AI_QUOTA_DRAFT_FAILURE, can } from "@repo/contracts";
import { apiForbidden, getApiContext } from "@/lib/app-context";
import { assertActiveSubscriptionApi } from "@/lib/billing";

export const dynamic = "force-dynamic";

/**
 * SSE da sessão de consulta: o desktop (e a tela de processamento) assinam
 * este stream para saber quando o celular pareou, quando o rascunho ficou
 * PRONTO ou FALHOU. Implementação por polling do banco (1,5s) — simples e
 * suficiente; troca por pub/sub sem mudar o cliente.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getApiContext();
  if (!auth.ok) return auth.response;
  const { tenantId } = auth.ctx;
  // Este stream expõe estado do rascunho e a mensagem de erro do pipeline de
  // transcrição — é conteúdo de prontuário, exige o papel no SERVIDOR (Bloco 1.3).
  if (!can(auth.ctx.memberRole, "prontuario", "read_content")) return apiForbidden();
  const blocked = await assertActiveSubscriptionApi(tenantId);
  if (blocked) return blocked;
  const { id: sessionId } = await params;

  // Autoria (Épico 15, Bloco 1.2): papel + tenant não bastam. Sem isto qualquer
  // MEDICO da clínica assina o SSE de QUALQUER sessão e lê o estado do rascunho
  // e o errorMessage do pipeline de uma consulta conduzida por outra pessoa.
  // Mesma regra do assertSessionAuthor das actions do scribe.
  const owned = await withTenant(tenantId, (tx) =>
    tx.consultationSession.findUnique({
      where: { id: sessionId },
      select: { professionalId: true },
    }),
  );
  if (!owned || owned.professionalId !== auth.ctx.userId) {
    return apiForbidden();
  }

  const encoder = new TextEncoder();
  let closed = false;
  req.signal.addEventListener("abort", () => (closed = true));

  const stream = new ReadableStream({
    async start(controller) {
      let last = "";
      const started = Date.now();
      const send = (data: unknown) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));

      while (!closed && Date.now() - started < 15 * 60_000) {
        try {
          const row = await withTenant(tenantId, async (tx) => {
            const s = await tx.consultationSession.findUnique({
              where: { id: sessionId },
              select: { state: true, draftId: true, pairingUsedAt: true, captureMethod: true },
            });
            if (!s) return null;
            // O stream só publica ESTADO e erro de processamento — metadado.
            // Nenhum conteúdo clínico trafega por aqui, e o helper garante isso
            // por construção em vez de por atenção de quem escreveu o select.
            const draft = s.draftId
              ? await readDraft(tx, CLINICAL_ACCESS_METADATA_ONLY, s.draftId)
              : null;
            return {
              state: s.state,
              paired: !!s.pairingUsedAt,
              captureMethod: s.captureMethod,
              draftState: draft?.state ?? null,
              error: draft?.errorMessage ?? null,
              /*
               * ESTA FALHA FOI POR FRANQUIA? (D78, critério 9.)
               *
               * A tela de FALHOU oferecia "Tentar novamente" em qualquer falha —
               * inclusive na recusa por franquia, que é definitiva até virar o
               * mês. Tentar de novo ali só repete a negativa.
               *
               * ⚠️ Não basta o `aiQuota.exhausted` renderizado no servidor: a
               * página é montada ANTES da gravação, e o estouro pode acontecer
               * durante ela (outro médico da clínica consome os últimos créditos
               * enquanto esta consulta é gravada). O prop chegaria `false` e a
               * tela ofereceria o botão que não pode funcionar. Por isso o sinal
               * vem daqui, junto do estado — que é o que o cliente re-lê.
               *
               * A comparação é com a CONSTANTE que o worker gravou, não com um
               * trecho de frase (ver `AI_QUOTA_DRAFT_FAILURE`).
               */
              aiQuotaBlocked: draft?.errorMessage === AI_QUOTA_DRAFT_FAILURE,
            };
          });
          if (!row) {
            send({ error: "not_found" });
            break;
          }
          const payload = JSON.stringify(row);
          if (payload !== last) {
            last = payload;
            send(row);
          } else {
            controller.enqueue(encoder.encode(": ping\n\n")); // keep-alive
          }
        } catch {
          /* transiente: tenta de novo no próximo tick */
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
