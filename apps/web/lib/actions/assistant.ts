"use server";

import { can, findAssistantTool, isWriteTool, type Resource } from "@repo/contracts";
import {
  lerProposta,
  marcarExecutada,
  marcarRejeitada,
  rejeitarPropostaPendente,
  tomarPropostaPendente,
  withTenant,
} from "@repo/db";
import { requireAppContext } from "@/lib/app-context";
import { EXECUTORES_DE_ESCRITA } from "@/lib/assistant/executores";
import { captureIssue, log } from "@/lib/observability";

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

  /*
   * ☠️ DAQUI PARA BAIXO O MUNDO JÁ MUDOU, E É POR ISSO QUE ESTE BLOCO NÃO PODE
   * DERRUBAR A RESPOSTA — achado do gate `testar-sistema:falhas`.
   *
   * A sabotagem foi derrubar o `marcarExecutada` DEPOIS de a consulta nascer. A
   * exceção subia pela server action, o cartão ficava em "Confirmando…" **para
   * sempre**, e a pessoa clicava de novo — levando 409, porque a tomada já
   * tinha acontecido. Ela concluiria que não funcionou, com a consulta na
   * agenda. ⚠️ *"Não sei o que aconteceu"* é pior que *"deu erro"*.
   *
   * Então o carimbo e a auditoria são **melhor-esforço**: falharam, a operação
   * fica sabendo pelo Sentry e a PESSOA continua sabendo que deu certo — porque
   * deu. ☠️ E a linha fica detectável: `state = CONFIRMED` com `executedAt`
   * nulo é exatamente a queda entre a escrita e o carimbo, que é o motivo de
   * aquela coluna existir.
   */
  try {
    await marcarExecutada(ctx.tenantId, proposalId, resultado.href, agora);

    /*
     * ☠️ A SEGUNDA LINHA DE AUDITORIA, e ela não é redundante com a da action
     * (AC-5.2.5). A da action diz que uma consulta foi criada; esta diz que
     * **uma pessoa autorizou a IA a criá-la**. Sem as duas, a trilha não
     * distingue o que alguém FEZ do que alguém DEIXOU a assistente fazer — e
     * seis meses depois é essa a única pergunta que se faz.
     *
     * ⚠️ O `resumo` entra porque é o que a pessoa LEU antes de clicar. Os
     * argumentos crus não: eles já estão na proposta, e repeti-los aqui
     * espalharia dado de paciente por mais uma tabela sem necessidade.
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
  } catch (erro) {
    /*
     * ⚠️ `captureIssue` e não `log.warn`: a única pessoa que saberia desta falha
     * é a que estava olhando a tela — e ela não abre chamado sobre uma ação que
     * deu certo. Sem isto, a trilha perde a linha `via:'assistant'` em silêncio.
     * ⛔ Nenhum argumento vai no payload: o que identifica é o id da proposta.
     */
    void captureIssue(
      log.assistant,
      "assistente: a escrita foi feita e o carimbo/auditoria NÃO",
      erro,
      { tenantId: ctx.tenantId, proposalId, ferramenta: definicao.name },
    );
  }

  return { ok: true, href: resultado.href, resumo: tomada.proposta.resumo };
}

/**
 * O motivo gravado quando quem rejeita é a PESSOA, e não a action.
 *
 * ⚠️ A coluna `motivo` guarda as duas coisas, e o cartão as mostra do mesmo
 * jeito — o que muda é quem escreveu. Deixar a rejeição humana sem motivo faria
 * a trilha ter uma linha REJECTED muda, indistinguível de erro do sistema.
 *
 * ⛔ NÃO EXPORTAR (B423). Este arquivo é `"use server"`, e ali só função async
 * pode ser exportada — o Next transforma cada export num endpoint RPC, e uma
 * string não é chamável. O `export` daqui deixava `pnpm build` VERMELHO, e o
 * `check-types` não pega: a regra é do bundler, não do compilador. Quem
 * precisar desta constante fora daqui, mova-a para um módulo sem
 * `"use server"` (ela não é segredo) — nunca reexporte deste arquivo.
 */
const MOTIVO_REJEITADA_PELA_PESSOA = "Você rejeitou esta ação.";

/**
 * A pessoa disse NÃO — o outro botão do cartão (AC-5.3.3).
 *
 * ☠️ Rejeitar é tão importante quanto confirmar, e por uma razão que não é
 * simetria: sem ele, a única saída de uma proposta errada é esperar dez minutos
 * ou fechar o painel — e as duas deixam a linha PENDING viva, alcançável por
 * outra aba. Dizer não tem de FECHAR a proposta.
 *
 * ⚠️ Uma proposta que já venceu não é rejeitável: o `where` exige `PENDING` e
 * prazo vivo. Não é rigor à toa — a rejeição de uma proposta vencida gravaria
 * uma decisão sobre algo que já estava decidido pelo relógio.
 */
export async function rejectAssistantProposal(
  proposalId: string,
): Promise<ResultadoDaConfirmacao> {
  const ctx = await requireAppContext();
  const agora = new Date();

  const proposta = await lerProposta(ctx.tenantId, proposalId, agora);
  if (!proposta) return RECUSA.nao_encontrada;
  if (proposta.estado === "EXPIRED") return RECUSA.expirada;
  if (proposta.estado !== "PENDING") return RECUSA.ja_decidida;

  const r = await rejeitarPropostaPendente(
    ctx.tenantId,
    proposalId,
    MOTIVO_REJEITADA_PELA_PESSOA,
    agora,
  );
  /* Corrida com uma confirmação em outra aba: quem chegou primeiro decidiu. */
  if (!r.ok) return RECUSA.ja_decidida;

  /*
   * ⚠️ UMA linha de auditoria aqui, e não duas: não houve action de produção
   * para gravar a dela. O que se registra é a decisão da pessoa — que é
   * exatamente o que faltaria saber depois ("por que essa consulta não existe?").
   */
  await withTenant(ctx.tenantId, (tx) =>
    tx.auditLog.create({
      data: {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "assistant.proposal.rejected",
        metadata: { via: "assistant", proposalId, tool: proposta.tool },
      },
    }),
  );

  return { ok: true, href: null, resumo: proposta.resumo };
}
