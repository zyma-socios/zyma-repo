import {
  AdminReplySupportTicketSchema,
  nextLastMessageAt,
  nextStatusAfterAdminReply,
  type SupportStatus,
} from "@repo/contracts";
import {
  entregarAvisoDeResposta,
  supportReplyEmail,
  type MotivoSemEmail,
  type ResultadoEntrega,
} from "@repo/core";
import { prisma } from "./client";
import { withTenant } from "./tenant";

/**
 * RESPOSTA DO SUPORTE PELA ZYMA — a transação, e só ela.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE MÓDULO EXISTE AQUI (decisão do dono, 07/08/2026)
 *
 * A função nasceu em `apps/web/lib/support-service.ts`, como "porta do painel
 * admin". Quando o painel foi construído (SPEC-ADMIN-OPERACAO sprint 3), ele
 * precisou escrever `Notification` e `AuditLog` — que são tabelas DO TENANT e
 * NÃO estão no `MODELS_PERMITIDOS` do guard do admin, de propósito.
 *
 * Três caminhos foram pesados; o dono escolheu o terceiro:
 *
 *   1. DUPLICAR no admin (pondo `notification`/`auditLog` no allowlist) — põe
 *      uma transação de cinco escritas em dois lugares. Um dia o web muda
 *      `nextStatusAfterAdminReply` e o admin não acompanha, e o desencontro cai
 *      na trilha de auditoria, que é justamente o registro que precisa estar
 *      certo.
 *   2. ADMIN CHAMA O WEB POR HTTP — o mais fiel à invariante, mas troca uma
 *      transação atômica por um pedido de rede. Resposta perdida no caminho = o
 *      admin não sabe se a resposta chegou. Inaceitável numa tela de suporte.
 *   3. MOVER PARA `packages/db`, num módulo estreito. ✅
 *
 * ⚠️ A RESSALVA DA DECISÃO, e por que este cabeçalho é longo: o guard só varre
 * `apps/admin`, então mover o código faz esta capacidade SUMIR do allowlist que
 * alguém audita depois. As duas mitigações são obrigatórias e estão cumpridas:
 *
 *   • este módulo faz SÓ a resposta de suporte. Nada genérico, nada que aceite
 *     "escreva qualquer Notification": a assinatura é
 *     `{ tenantId, ticketId, adminUserId, body }` e o corpo da transação é
 *     fixo. Não há parâmetro que escolha tabela, tipo de aviso ou ação de
 *     auditoria;
 *   • `apps/admin/scripts/check-admin-access.mjs` tem um comentário no
 *     `MODELS_PERMITIDOS` registrando que a resposta de suporte escreve
 *     `Notification` e `AuditLog` do tenant por AQUI, e por quê.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE NUNCA APARECE EM LOG, MÉTRICA OU E-MAIL DAQUI
 *
 * O corpo das mensagens. Ele pode conter dado de paciente mesmo com o aviso na
 * tela — o teto de 5.000 caracteres e o aviso são mitigação, não garantia.
 */

/* ── Portas de infraestrutura ─────────────────────────────────────────────── */

/**
 * O que este módulo NÃO pode ter dentro, e por isso recebe de quem chama.
 *
 * `packages/db` é o pacote de dados: arrastar o SDK do Resend e o `after()` do
 * Next para dentro dele acoplaria o acesso ao banco a um provedor de e-mail e a
 * um framework — e o `apps/site`, que importa `@repo/db` só para o formulário,
 * pagaria por isso no bundle. As portas são estreitas de propósito: um envio de
 * e-mail já montado, um agendador e dois registradores.
 *
 * TODAS são opcionais. Sem elas a resposta é gravada do mesmo jeito e o e-mail
 * simplesmente não sai — que é o comportamento correto num script ou num seed,
 * onde não há provedor configurado e ninguém espera e-mail.
 */
export interface AdminSupportReplyPorts {
  /** Envio real, já com o template montado. Pode lançar: o retry é aqui dentro. */
  enviarEmail?: (mensagem: {
    to: string;
    subject: string;
    text: string;
    html: string;
  }) => Promise<void>;
  /**
   * Agenda a entrega para DEPOIS da resposta HTTP — o `after()` do Next.
   *
   * Fora de um contexto de request (script, job) o `after()` LANÇA; quem passa a
   * porta não precisa saber disso: se ela lançar, a entrega é aguardada inline.
   * O que não existe em nenhum dos dois caminhos é promessa solta — em
   * serverless, `void fn()` sem `after()` morre quando a função congela e o
   * aviso some sem rastro.
   */
  agendar?: (fn: () => Promise<void>) => void;
  /** Registra POR QUE o e-mail não saiu (a SPEC exige o motivo no log). */
  aoPular?: (motivo: MotivoSemEmail, contexto: { ticketId: string; tenantId: string }) => void;
  /** Escala a falha definitiva do provedor (Sentry no chamador). */
  aoFalhar?: (
    erro: unknown,
    contexto: { ticketId: string; tenantId: string; tentativas: number },
  ) => Promise<void> | void;
}

export interface AdminSupportReplyResult {
  ok: boolean;
  /** `nao_encontrado` | `entrada_invalida` quando `ok` é false. */
  error?: "nao_encontrado" | "entrada_invalida";
  data?: {
    messageId: string;
    status: SupportStatus;
    /** O aviso in-app FOI gravado (na mesma transação da resposta). */
    avisoCriado: boolean;
    /** Havia aviso não lido antes desta resposta → e-mail agrupado. */
    avisoJaPendente: boolean;
  };
}

/**
 * Grava a resposta do suporte e avisa quem abriu o chamado.
 *
 * Assinatura estável, chamada pelos DOIS apps:
 *
 *     recordAdminSupportReply(input: AdminReplySupportTicketInput, ports)
 *       → Promise<AdminSupportReplyResult>
 *
 *     input = { tenantId, ticketId, adminUserId, body }
 *
 * `tenantId` é EXIGIDO porque o `apps/web` conecta como `zyma_app`, com RLS
 * FORÇADA: ele não consegue descobrir de que clínica é um `ticketId`. O admin
 * conecta com papel BYPASSRLS e já tem esse dado na fila. Passar o tenant errado
 * não é brecha — o RLS simplesmente não acha o chamado e a resposta é
 * `nao_encontrado`.
 *
 * O que acontece numa transação só (ou tudo, ou nada):
 *   mensagem ADMIN · `lastMessageAt` por COMPARAÇÃO · status → RESPONDIDO ·
 *   `Notification` do tipo `suporte_respondido` para o autor · AuditLog.
 *
 * O e-mail fica FORA da transação, e de propósito: provedor lento ou fora do ar
 * não pode segurar (nem desfazer) uma resposta já escrita.
 */
export async function recordAdminSupportReply(
  input: unknown,
  ports: AdminSupportReplyPorts = {},
): Promise<AdminSupportReplyResult> {
  const parsed = AdminReplySupportTicketSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "entrada_invalida" };
  const { tenantId, ticketId, adminUserId, body } = parsed.data;

  const gravado = await withTenant(tenantId, async (tx) => {
    const ticket = await tx.supportTicket.findUnique({
      where: { id: ticketId },
      select: {
        id: true,
        status: true,
        category: true,
        openedByUserId: true,
        lastMessageAt: true,
      },
    });
    if (!ticket) return null;

    const mensagem = await tx.supportMessage.create({
      data: { ticketId, authorType: "ADMIN", authorId: adminUserId, body },
    });

    const status = nextStatusAfterAdminReply();
    await tx.supportTicket.update({
      where: { id: ticketId },
      data: {
        status,
        // COMPARAÇÃO, nunca sobrescrita cega: duas mensagens quase simultâneas
        // podem ser gravadas fora de ordem, e a thread não pode andar para trás.
        lastMessageAt: nextLastMessageAt(ticket.lastMessageAt, mensagem.createdAt),
      },
    });

    /*
     * AVISO IN-APP — a garantia. É gravado AQUI dentro, com a resposta: o e-mail
     * é que é best-effort.
     *
     * Uma linha por chamado (`dedupeKey`), recriada a cada resposta em vez de
     * atualizada: `Notification` não tem `updatedAt` e o sino ordena por
     * `createdAt`, então reaproveitar a linha antiga deixaria o aviso novo
     * enterrado no meio da lista. Apagar e recriar mantém um aviso por chamado,
     * sempre no topo, sem empilhar cinco avisos iguais.
     *
     * O estado ANTERIOR (havia aviso não lido?) é lido antes de mexer: é ele que
     * agrupa o e-mail lá fora.
     */
    const dedupeKey = `suporte_respondido|${ticketId}`;
    const anterior = await tx.notification.findUnique({
      where: {
        tenantId_userId_dedupeKey: {
          tenantId,
          userId: ticket.openedByUserId,
          dedupeKey,
        },
      },
      select: { id: true, readAt: true },
    });
    const avisoJaPendente = anterior !== null && anterior.readAt === null;
    if (anterior) await tx.notification.delete({ where: { id: anterior.id } });
    await tx.notification.create({
      data: {
        tenantId,
        userId: ticket.openedByUserId,
        type: "suporte_respondido",
        title: "O suporte respondeu seu chamado",
        // Sem trecho da resposta: o corpo pode ter dado de paciente, e o sino
        // aparece em tela compartilhada na recepção.
        body: "A resposta está no seu chamado. Abra para ler e continuar a conversa.",
        href: `/suporte/${ticketId}`,
        dedupeKey,
      },
    });

    await tx.auditLog.create({
      data: {
        tenantId,
        // Sem `userId`: quem agiu é um admin da Zyma, que não é membro da
        // clínica. A auditoria do lado do admin é a do próprio painel.
        action: "support.admin_replied",
        metadata: { ticketId, adminUserId, status },
      },
    });

    return {
      messageId: mensagem.id,
      status,
      avisoJaPendente,
      category: ticket.category,
      openedByUserId: ticket.openedByUserId,
    };
  });

  if (!gravado) return { ok: false, error: "nao_encontrado" };

  await agendarEnvioDoAviso(ports, {
    tenantId,
    ticketId,
    category: gravado.category,
    destinatarioUserId: gravado.openedByUserId,
    avisoNaoLidoPendente: gravado.avisoJaPendente,
  });

  return {
    ok: true,
    data: {
      messageId: gravado.messageId,
      status: gravado.status,
      avisoCriado: true,
      avisoJaPendente: gravado.avisoJaPendente,
    },
  };
}

/* ── Entrega do aviso por e-mail (best-effort, fora da transação) ─────────── */

interface AvisoDeRespostaInput {
  tenantId: string;
  ticketId: string;
  /** Enum SupportCategory — único campo do chamado que vai no e-mail (D44/4.3). */
  category: string;
  /** Autor do chamado: quem recebe o aviso. */
  destinatarioUserId: string;
  /** Já havia notificação NÃO LIDA deste chamado antes desta resposta. */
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
 * A REGRA (agrupar, tentar de novo no 429, desistir com prazo) mora em
 * `@repo/core/support/reply-delivery`, sem Prisma e sem Resend, para ser testada
 * sem banco e sem provedor. Aqui fica só o que depende de dados: descobrir o
 * destinatário e montar o template.
 *
 * Devolve o resultado em vez de lançar — "não saiu" sem o porquê é a mesma falha
 * silenciosa que o B1 corrigiu no resto dos e-mails.
 */
export async function entregarAvisoDeRespostaDoSuporte(
  input: AvisoDeRespostaInput,
  ports: AdminSupportReplyPorts,
): Promise<ResultadoEntrega> {
  const contexto = { ticketId: input.ticketId, tenantId: input.tenantId };
  const enviarEmail = ports.enviarEmail;
  const destinatario = enviarEmail ? await resolverDestinatario(input) : null;

  return entregarAvisoDeResposta(
    {
      // Sem porta de envio não há e-mail possível, e o motivo mais honesto
      // disponível é o mesmo de "não há para quem mandar": o resultado é
      // idêntico (nada sai) e o log continua nomeando um porquê.
      autorAindaNaClinica: destinatario !== null,
      avisoNaoLidoPendente: input.avisoNaoLidoPendente,
    },
    {
      enviar: async () => {
        // Guarda de tipo, não regra: sem destinatário a decisão do domínio já
        // teria pulado com `autor_fora_da_clinica` e isto nunca rodaria.
        if (!destinatario || !enviarEmail) return;
        const conteudo = supportReplyEmail({
          ticketId: input.ticketId,
          category: input.category,
          clinicName: destinatario.clinicName,
        });
        await enviarEmail({
          to: destinatario.email,
          subject: conteudo.subject,
          text: conteudo.text,
          html: conteudo.html,
        });
      },
      esperar: dormir,
      aoPular: (motivo) => ports.aoPular?.(motivo, contexto),
      aoFalhar: async (erro, { tentativas }) => {
        await ports.aoFalhar?.(erro, { ...contexto, tentativas });
      },
    },
  );
}

/**
 * Agenda o e-mail para DEPOIS da resposta HTTP (a porta `agendar`, que os apps
 * preenchem com o `after()` do Next).
 *
 * Sem agendador — script, job, seed, teste — a entrega é AGUARDADA inline (o
 * prazo do provedor já é limitado pelo domínio). O que não existe em nenhum dos
 * dois caminhos é promessa solta: em serverless, `void fn()` sem `after()` morre
 * quando a função congela, e o aviso some sem rastro.
 *
 * Nada aqui pode lançar para quem chama: a resposta do admin e a notificação
 * in-app já estão gravadas quando isto roda. E-mail que falha vira evento no
 * Sentry, nunca erro na cara de quem respondeu.
 */
async function agendarEnvioDoAviso(
  ports: AdminSupportReplyPorts,
  input: AvisoDeRespostaInput,
): Promise<void> {
  const entregar = async () => {
    try {
      await entregarAvisoDeRespostaDoSuporte(input, ports);
    } catch (erro) {
      // `entregarAvisoDeResposta` não lança por contrato; se lançar, o problema
      // é a fiação — e mesmo assim não pode derrubar nada.
      await ports.aoFalhar?.(erro, {
        ticketId: input.ticketId,
        tenantId: input.tenantId,
        tentativas: 0,
      });
    }
  };

  if (!ports.agendar) {
    await entregar();
    return;
  }
  try {
    ports.agendar(entregar);
  } catch {
    await entregar();
  }
}
