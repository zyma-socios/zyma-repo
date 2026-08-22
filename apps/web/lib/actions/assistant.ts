"use server";

import { can, findAssistantTool, isWriteTool, type Resource } from "@repo/contracts";
import {
  lerProposta,
  marcarExecutada,
  marcarRejeitada,
  tomarPropostaPendente,
  withTenant,
} from "@repo/db";
import { requireAppContext } from "@/lib/app-context";
import { EXECUTORES_DE_ESCRITA } from "@/lib/assistant/executores";
import { log } from "@/lib/observability";

/**
 * A CONFIRMAÇÃO — o único caminho pelo qual o assistente escreve (Sprint 5,
 * feature 5.2 — D102/D104).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE ARQUIVO É O ÚNICO IMPORTADOR LEGÍTIMO DE `executores.ts`
 *
 * Do outro lado da porta está o clique de uma pessoa. Do lado de cá, a ordem
 * importa e cada passo existe por um motivo medido:
 *
 *   1. `requireAppContext` — sessão, assento, suspensão, gate de assinatura;
 *   2. LEITURA da proposta, para saber QUAL ferramenta é sem confiar no cliente;
 *   3. `can()` DE NOVO, com o papel de agora (D102) — e ANTES de tomar, senão
 *      uma recusa de permissão consumiria a proposta de quem tinha direito a ela;
 *   4. TOMADA condicional no UPDATE — a corrida fecha aqui, não no `if`;
 *   5. a action de PRODUÇÃO, com os argumentos que vieram do BANCO;
 *   6. o carimbo do resultado e a linha de auditoria da IA.
 *
 * ⚠️ A ASSINATURA TEM UM PARÂMETRO SÓ, e isso é a feature (AC-5.2.3): não há por
 * onde o cliente injetar argumento. Um `pacienteId` trocado no devtools entre a
 * proposta e o clique não muda nada do que é executado — os argumentos moram na
 * linha, e a linha foi escrita quando o modelo propôs.
 */

type Confirmada = {
  readonly ok: true;
  readonly href: string | null;
  readonly resumo: string;
};

type Recusada = {
  readonly ok: false;
  /**
   * O código que a porta devolveria — 403 sem permissão, 404 sumida, 409 já
   * decidida, 410 vencida, 422 recusada pela action. Server action não tem
   * status HTTP; o número está aqui para a interface e a trilha falarem a mesma
   * língua do resto da API.
   */
  readonly status: 403 | 404 | 409 | 410 | 422;
  readonly error: string;
};

export type ResultadoDaConfirmacao = Confirmada | Recusada;

const RECUSA: Record<"nao_encontrada" | "ja_decidida" | "expirada", Recusada> = {
  nao_encontrada: {
    ok: false,
    status: 404,
    /* "Não encontrei" e não "sem permissão": a segunda CONFIRMA que a proposta
       existe, e proposta de outra clínica não pode ser confirmada nem por
       omissão. Mesmo desenho do `null` da `ficha_do_paciente`. */
    error: "Não encontrei essa proposta.",
  },
  ja_decidida: {
    ok: false,
    status: 409,
    error: "Essa proposta já foi confirmada.",
  },
  expirada: {
    ok: false,
    status: 410,
    error: "Essa proposta venceu. Peça de novo à assistente.",
  },
};

export async function confirmAssistantProposal(
  proposalId: string,
): Promise<ResultadoDaConfirmacao> {
  const ctx = await requireAppContext();
  const agora = new Date();

  const proposta = await lerProposta(ctx.tenantId, proposalId, agora);
  if (!proposta) return RECUSA.nao_encontrada;
  if (proposta.estado === "EXPIRED") return RECUSA.expirada;
  if (proposta.estado !== "PENDING") return RECUSA.ja_decidida;

  const definicao = isWriteTool(proposta.tool) ? findAssistantTool(proposta.tool) : undefined;
  if (!definicao) {
    /* Ferramenta que saiu do catálogo depois de a proposta nascer. Recusa, e
       nunca executa por nome: a lista fechada da D105 é quem autoriza. */
    return { ok: false, status: 422, error: "Essa ação não existe mais." };
  }

  /*
   * ☠️ O `can()` DE NOVO (D102). A permissão de ontem não autoriza a escrita de
   * hoje: entre propor e confirmar o papel pode ter sido rebaixado, e a proposta
   * guardada não carrega autoridade nenhuma — só intenção.
   */
  if (!can(ctx.memberRole, definicao.resource as Resource, definicao.action as never)) {
    return { ok: false, status: 403, error: "Você não tem permissão para isso." };
  }

  const tomada = await tomarPropostaPendente(ctx.tenantId, proposalId, agora);
  if (!tomada.ok) return RECUSA[tomada.motivo];

  const executor = EXECUTORES_DE_ESCRITA[definicao.name as keyof typeof EXECUTORES_DE_ESCRITA];
  const resultado = await executor((tomada.proposta.args ?? {}) as Record<string, unknown>);

  if (!resultado.ok) {
    /* A recusa da action, com as palavras dela, fica gravada COM a proposta
       (AC-5.2.7) — o cartão mostra o motivo e não um genérico. */
    await marcarRejeitada(ctx.tenantId, proposalId, resultado.error, agora);
    return { ok: false, status: 422, error: resultado.error };
  }

  await marcarExecutada(ctx.tenantId, proposalId, resultado.href, agora);

  /*
   * ☠️ A SEGUNDA LINHA DE AUDITORIA, e ela não é redundante com a da action
   * (AC-5.2.5). A da action diz que uma consulta foi criada; esta diz que **uma
   * pessoa autorizou a IA a criá-la**. Sem as duas, a trilha não distingue o que
   * alguém FEZ do que alguém DEIXOU a assistente fazer — e seis meses depois é
   * essa a única pergunta que se faz.
   *
   * ⚠️ O `resumo` entra porque é o que a pessoa LEU antes de clicar. Os
   * argumentos crus não: eles já estão na proposta, e repeti-los aqui espalharia
   * dado de paciente por mais uma tabela sem necessidade.
   */
  await withTenant(ctx.tenantId, (tx) =>
    tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "assistant.proposal.confirmed",
        metadata: {
          via: "assistant",
          proposalId,
          tool: definicao.name,
          resumo: tomada.proposta.resumo,
        },
      },
    }),
  );

  log.assistant.info?.("proposta do assistente confirmada", {
    tenantId: ctx.tenantId,
    ferramenta: definicao.name,
  });

  return { ok: true, href: resultado.href, resumo: tomada.proposta.resumo };
}
