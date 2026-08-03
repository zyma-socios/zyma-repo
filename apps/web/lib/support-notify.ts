import "server-only";
import { prisma } from "@repo/db";
import {
  entregarAvisoDeResposta,
  type ResultadoEntrega,
  type MotivoSemEmail,
} from "@repo/core";
import { sendEmail } from "@/lib/email";
import { supportReplyEmail } from "@/lib/email-templates";
import { captureIssue, log } from "@/lib/observability";

/**
 * FIAÇÃO do aviso de resposta do suporte (SPEC-WEB-SITE 4.3).
 *
 * A REGRA (agrupar, tentar de novo no 429, desistir com prazo) mora em
 * `@repo/core/support/reply-delivery`, sem Prisma e sem Resend, para ser testada
 * sem banco e sem provedor. Aqui fica só o que depende de infraestrutura:
 * descobrir o destinatário, montar o template branded e escalar a falha.
 *
 * Nada neste arquivo pode lançar para quem chama: a resposta do admin e a
 * notificação in-app já estão gravadas quando isto roda. E-mail que falha vira
 * evento no Sentry, nunca erro na cara de quem respondeu.
 */

export interface AvisoDeRespostaInput {
  tenantId: string;
  ticketId: string;
  /** Enum SupportCategory — único campo do chamado que vai no e-mail (D44/4.3). */
  category: string;
  /** Autor do chamado: quem recebe o aviso. */
  destinatarioUserId: string;
  /**
   * Já havia notificação NÃO LIDA deste chamado antes desta resposta. Vem da
   * transação que gravou a resposta — é lá que o estado anterior ainda existe.
   */
  avisoNaoLidoPendente: boolean;
}

/** Espera do backoff. Isolada para o teste do domínio não dormir de verdade. */
function dormir(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Destinatário do e-mail — ou o motivo de não haver um.
 *
 * "Autor removido da clínica" é caso alternativo explícito da SPEC: o chamado
 * PERMANECE (o histórico é da conta, não do vínculo), mas o aviso não sai. O
 * vínculo é consultado com o cliente BASE porque `member`/`user` são tabelas da
 * camada de auth, fora do RLS de domínio.
 */
async function resolverDestinatario(
  input: AvisoDeRespostaInput,
): Promise<{ email: string; clinicName: string | null } | null> {
  const [membership, usuario, org] = await Promise.all([
    prisma.member.findFirst({
      where: { userId: input.destinatarioUserId, organizationId: input.tenantId },
      select: { id: true },
    }),
    prisma.user.findUnique({
      where: { id: input.destinatarioUserId },
      select: { email: true },
    }),
    prisma.organization.findUnique({
      where: { id: input.tenantId },
      select: { name: true },
    }),
  ]);
  if (!membership || !usuario?.email) return null;
  return { email: usuario.email, clinicName: org?.name ?? null };
}

/**
 * Entrega (ou pula, com motivo registrado) o e-mail de "o suporte respondeu".
 *
 * Devolve o resultado em vez de lançar — quem chama loga e segue. `tentativas`
 * e `motivo` existem para o teste e para o log: "não saiu" sem o porquê é a
 * mesma falha silenciosa que o B1 corrigiu no resto dos e-mails.
 */
export async function entregarAvisoDeRespostaDoSuporte(
  input: AvisoDeRespostaInput,
): Promise<ResultadoEntrega> {
  const destinatario = await resolverDestinatario(input);
  const contexto = { ticketId: input.ticketId, tenantId: input.tenantId };

  /*
   * A chave é `reason`, em inglês, e NÃO `motivo`: o scrub de PHI
   * (`SAFE_CONTEXT_KEYS` em packages/core/src/observability/scrub.ts) é uma
   * allowlist, então chave fora dela sai como "[removido]". Com `motivo` o log
   * saía sem o porquê — que é exatamente o AC "autor fora da clínica: não
   * enviar, e registrar o motivo" deixando de valer na prática, e a mesma falha
   * silenciosa que o B1 corrigiu. Vale para `attempt` logo abaixo.
   */
  const registrarPulo = (motivo: MotivoSemEmail): void => {
    log.suporte.info("aviso de resposta sem e-mail", { ...contexto, reason: motivo });
  };

  return entregarAvisoDeResposta(
    {
      autorAindaNaClinica: destinatario !== null,
      avisoNaoLidoPendente: input.avisoNaoLidoPendente,
    },
    {
      enviar: async () => {
        // Guarda de tipo, não regra: sem destinatário a decisão do domínio já
        // teria pulado com `autor_fora_da_clinica` e isto nunca rodaria.
        if (!destinatario) return;
        const conteudo = supportReplyEmail({
          ticketId: input.ticketId,
          category: input.category,
          clinicName: destinatario.clinicName,
        });
        await sendEmail({
          to: destinatario.email,
          subject: conteudo.subject,
          text: conteudo.text,
          html: conteudo.html,
        });
      },
      esperar: dormir,
      aoPular: registrarPulo,
      aoFalhar: async (erro, { tentativas }) => {
        /*
         * Sentry, não console. Este e-mail falha CALADO por natureza: ninguém
         * reclama de um aviso que não chegou — a pessoa só acha que o suporte
         * sumiu. O contexto vai sem e-mail e sem corpo (o scrub do captureIssue
         * cobre PII, mas o melhor jeito de não vazar corpo é não passar corpo).
         */
        await captureIssue(
          log.suporte,
          "E-mail de resposta do suporte não foi entregue",
          erro,
          { ...contexto, attempt: tentativas },
        );
      },
    },
  );
}
