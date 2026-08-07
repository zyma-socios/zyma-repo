import "server-only";
import { after } from "next/server";
import { prisma } from "@repo/db";
import { sendEmail } from "@/lib/email";
import { supportTicketOpenedEmail } from "@/lib/email-templates";
import { captureIssue, log } from "@/lib/observability";

/**
 * AVISO INTERNO de chamado aberto — o outro lado do canal de suporte.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ISTO EXISTE
 *
 * O `/suporte` está exposto no nav do app para todos os papéis, mas a fila do
 * admin é o sprint 3 da SPEC-ADMIN-OPERACAO. Até ela existir, um chamado aberto
 * cai numa tabela que ninguém lê: não há tela, não havia e-mail. A clínica
 * escreve, espera, e nada acontece — e o pior sintoma é ela concluir que o
 * suporte não funciona, não que ele ainda não chegou.
 *
 * Este arquivo é o mínimo que fecha esse laço. Quando a fila do sprint 3
 * existir, ele continua valendo (e-mail avisa fora do horário em que alguém
 * está com o painel aberto), e o template ganha o link para a tela.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ESPELHA O `support-notify.ts`, COM UMA DIFERENÇA
 *
 * Mesma disciplina: nada aqui lança para quem chama, falha vira evento no
 * Sentry, e o envio é agendado com `after()` para não bloquear a resposta HTTP.
 *
 * A diferença é o DESTINO. O aviso de resposta vai para o usuário da clínica; o
 * de abertura vai para a Zyma. Por isso a caixa é uma env, e não uma consulta:
 * não existe "usuário da Zyma" no banco do produto.
 */

/**
 * A caixa que recebe. Sem ela, o aviso é PULADO com motivo registrado — nunca
 * lançado.
 *
 * Ausente por padrão de propósito: um deploy que não configurou a caixa não pode
 * quebrar a abertura de chamado, que é o caminho do cliente. O log é o que
 * impede o silêncio de virar "achei que estava funcionando".
 */
function caixaDoSuporte(): string | null {
  const bruto = process.env.SUPPORT_INBOX_EMAIL?.trim();
  return bruto ? bruto : null;
}

export interface AvisoDeAberturaInput {
  tenantId: string;
  ticketId: string;
  /** Enum `SupportCategory` — o único campo do chamado que viaja (D44). */
  category: string;
}

/**
 * Entrega (ou pula, com motivo) o aviso de "uma clínica abriu chamado".
 *
 * Devolve o desfecho em vez de lançar — quem chama loga e segue. O nome da
 * clínica é buscado aqui e não recebido pronto: `organization` é tabela da
 * camada de auth, fora do RLS de domínio, e a action que abre o chamado roda
 * dentro de `withTenant`, onde ela não é o cliente certo.
 */
export async function entregarAvisoDeAberturaDeChamado(
  input: AvisoDeAberturaInput,
): Promise<"enviado" | "sem_caixa_configurada" | "falhou"> {
  const contexto = { ticketId: input.ticketId, tenantId: input.tenantId };

  const para = caixaDoSuporte();
  if (!para) {
    /*
     * A chave é `reason`, em inglês, e não `motivo`: o scrub de PHI
     * (`SAFE_CONTEXT_KEYS`) é uma allowlist, e chave fora dela sai como
     * "[removido]" — o log ficaria sem o porquê, que é a informação inteira.
     * Mesma lição do `support-notify.ts`.
     */
    log.suporte.info("aviso de abertura sem e-mail", {
      ...contexto,
      reason: "sem_caixa_configurada",
    });
    return "sem_caixa_configurada";
  }

  try {
    const org = await prisma.organization.findUnique({
      where: { id: input.tenantId },
      select: { name: true },
    });

    const conteudo = supportTicketOpenedEmail({
      ticketId: input.ticketId,
      category: input.category,
      clinicName: org?.name ?? null,
    });

    await sendEmail({
      to: para,
      subject: conteudo.subject,
      text: conteudo.text,
      html: conteudo.html,
    });
    return "enviado";
  } catch (erro) {
    /*
     * Sentry, não console. Este e-mail falha CALADO por natureza: ninguém do
     * lado da Zyma sente falta de um aviso que nunca chegou — só a clínica, do
     * outro lado, esperando resposta. O contexto vai sem assunto e sem corpo:
     * o melhor jeito de não vazar texto do usuário é não passá-lo.
     */
    await captureIssue(
      log.suporte,
      "Aviso interno de chamado aberto não foi entregue",
      erro,
      contexto,
    );
    return "falhou";
  }
}

/**
 * Agenda o envio para DEPOIS da resposta HTTP (`after()` do Next).
 *
 * Fora de um contexto de request — um script, um teste, um job — o `after()`
 * lança; nesse caso a entrega é AGUARDADA inline. O que não existe em nenhum
 * dos dois caminhos é promessa solta: em serverless, `void fn()` sem `after()`
 * morre quando a função congela, e o aviso some sem rastro.
 *
 * Mesmo desenho de `agendarEnvioDoAviso` em `support-service.ts`.
 */
export async function agendarAvisoDeAbertura(input: AvisoDeAberturaInput): Promise<void> {
  const entregar = async () => {
    try {
      await entregarAvisoDeAberturaDeChamado(input);
    } catch (erro) {
      // A função acima não lança por contrato; se lançar, o problema é a
      // fiação — e mesmo assim não pode derrubar a abertura do chamado.
      log.suporte.error("entrega do aviso de abertura falhou fora do contrato", erro, {
        ticketId: input.ticketId,
      });
    }
  };
  try {
    after(entregar);
  } catch {
    await entregar();
  }
}
